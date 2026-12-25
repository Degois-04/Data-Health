import { WorkbookSource } from '../types/data';
import { computeSha256Hex, sanitizeFileName } from './formulaSafety';
import {
  LARGE_FILE_NOTICE_BYTES,
  MAX_COLS,
  MAX_ROWS,
  MAX_SHEETS,
  ParseCancelledError,
  ParseProgressCallback,
  ParseProgressMeta,
  WORKER_CHUNK_ROWS,
  WorkerResponseMessage,
  arrayBufferToBase64,
  extractSheetRowsChunked,
  validateSpreadsheetBytes,
} from './spreadsheetCore';

export {
  LARGE_FILE_NOTICE_BYTES,
  MAX_COLS,
  MAX_ROWS,
  MAX_SHEETS,
  WORKER_CHUNK_ROWS,
  type ParseProgressCallback,
  type ParseProgressMeta,
};

export interface ParsedFileResult {
  workbook?: WorkbookSource;
  error?: string;
  notice?: string;
  cancelled?: boolean;
  usedWorker?: boolean;
}

export interface ParseSpreadsheetOptions {
  signal?: AbortSignal;
  forceFallback?: boolean;
}

function yieldToUi(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function appendChunkRows(target: string[][], chunk: string[][]): void {
  for (let i = 0; i < chunk.length; i++) {
    target.push(chunk[i]);
  }
}

async function parseInFallbackThread(
  buffer: ArrayBuffer,
  fileName: string,
  fileSizeBytes: number,
  onProgress?: ParseProgressCallback,
  options?: ParseSpreadsheetOptions,
): Promise<ParsedFileResult> {
  const signal = options?.signal;
  const isCancelled = () => Boolean(signal?.aborted);
  const bytes = new Uint8Array(buffer);
  const validation = validateSpreadsheetBytes(fileName, fileSizeBytes, bytes);
  if (validation.error) return { error: validation.error };
  if (isCancelled()) return { cancelled: true, error: 'Upload cancelled.' };

  onProgress?.('Computing SHA-256 read-only checksum...', 20, { viaWorker: false });
  await yieldToUi();
  const sha256 = await computeSha256Hex(buffer);
  if (isCancelled()) return { cancelled: true, error: 'Upload cancelled.' };

  try {
    onProgress?.('Parsing workbook structure...', 38, { viaWorker: false });
    await yieldToUi();

    const XLSX = await import('xlsx');
    const wb = XLSX.read(buffer, {
      type: 'array',
      dense: true,
      raw: false,
      cellDates: false,
      cellFormula: false, // Never evaluate imported formulas
      cellNF: false,
      cellStyles: false,
      cellHTML: false,
      WTF: false,
    });

    if (isCancelled()) return { cancelled: true, error: 'Upload cancelled.' };
    if (!wb.SheetNames || wb.SheetNames.length === 0) {
      return { error: 'This workbook has no readable sheets.' };
    }
    if (wb.SheetNames.length > MAX_SHEETS) {
      return {
        error: `This workbook has ${wb.SheetNames.length} sheets, exceeding the ${MAX_SHEETS}-sheet safety limit.`,
      };
    }

    const sheets: { name: string; rawRows: string[][] }[] = [];
    const perSheetSpan = 48 / Math.max(1, wb.SheetNames.length);
    let anyData = false;

    for (let sIdx = 0; sIdx < wb.SheetNames.length; sIdx++) {
      if (isCancelled()) return { cancelled: true, error: 'Upload cancelled.' };
      const rawSheetName = wb.SheetNames[sIdx];
      const cleanName = rawSheetName.replace(/[\u0000-\u001F]/g, '').trim() || 'Sheet';
      const basePct = 46 + sIdx * perSheetSpan;
      const ws = wb.Sheets[rawSheetName] as unknown as Record<string, unknown>;
      const rawRows: string[][] = [];

      const extracted = await extractSheetRowsChunked({
        ws,
        sheetName: cleanName,
        XLSX,
        chunkSize: WORKER_CHUNK_ROWS,
        basePct,
        spanPct: perSheetSpan,
        isCancelled,
        onChunk: async (chunk, meta) => {
          appendChunkRows(rawRows, chunk);
          onProgress?.(
            `Reading "${cleanName}" (${meta.rowsProcessed.toLocaleString()} / ${meta.totalRows.toLocaleString()} rows)...`,
            meta.pct,
            {
              rowsProcessed: meta.rowsProcessed,
              totalRows: meta.totalRows,
              sheetName: cleanName,
              viaWorker: false,
            },
          );
          await yieldToUi();
        },
      });

      delete wb.Sheets[rawSheetName];
      if (extracted.hasData) anyData = true;
      sheets.push({ name: cleanName, rawRows });
    }

    if (!anyData) {
      return { error: 'This file contains no data cells.' };
    }

    onProgress?.('Preparing workspace...', 96, { viaWorker: false });
    await yieldToUi();

    const rawBytesBase64 = fileSizeBytes <= 2 * 1024 * 1024 ? arrayBufferToBase64(buffer) : undefined;
    return {
      notice: validation.notice,
      usedWorker: false,
      workbook: {
        fileName: sanitizeFileName(fileName),
        fileSizeBytes,
        sha256,
        uploadedAt: new Date().toISOString(),
        sheets,
        selectedSheetIndex: 0,
        headerRowIndex: 0,
        rawBytesBase64,
      },
    };
  } catch (err) {
    if (err instanceof ParseCancelledError || isCancelled()) {
      return { cancelled: true, error: 'Upload cancelled.' };
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(msg)) {
      return {
        error: 'This file is password-protected. Please remove the password and re-upload.',
      };
    }
    return { error: `Could not read this spreadsheet: ${msg}` };
  }
}

function parseInWebWorker(
  worker: Worker,
  buffer: ArrayBuffer,
  fileName: string,
  fileSizeBytes: number,
  onProgress?: ParseProgressCallback,
  signal?: AbortSignal,
): Promise<ParsedFileResult> {
  return new Promise<ParsedFileResult>((resolve) => {
    const jobId = `parse_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const sheets: { name: string; rawRows: string[][] }[] = [];
    let settled = false;

    const cleanup = () => {
      if (signal) signal.removeEventListener('abort', handleAbort);
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    };

    const finish = (result: ParsedFileResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleAbort = () => {
      try {
        worker.postMessage({ id: jobId, type: 'cancel' });
      } catch {
        // ignore if already terminated
      }
      finish({ cancelled: true, usedWorker: true, error: 'Upload cancelled.' });
    };

    if (signal?.aborted) {
      finish({ cancelled: true, usedWorker: true, error: 'Upload cancelled.' });
      return;
    }
    signal?.addEventListener('abort', handleAbort, { once: true });

    worker.onmessage = (event: MessageEvent<WorkerResponseMessage>) => {
      const msg = event.data;
      if (!msg || msg.id !== jobId || settled) return;

      switch (msg.type) {
        case 'progress':
          onProgress?.(msg.stage, msg.pct, {
            rowsProcessed: msg.rowsProcessed,
            totalRows: msg.totalRows,
            sheetName: msg.sheetName,
            viaWorker: true,
          });
          break;
        case 'sheet-start':
          sheets[msg.sheetIndex] = { name: msg.sheetName, rawRows: [] };
          break;
        case 'sheet-chunk': {
          const target = sheets[msg.sheetIndex];
          if (target) appendChunkRows(target.rawRows, msg.rows);
          break;
        }
        case 'sheet-done':
          break;
        case 'complete':
          onProgress?.('Preparing workspace...', 96, {
            rowsProcessed: msg.totalDataRows,
            totalRows: msg.totalDataRows,
            viaWorker: true,
          });
          finish({
            notice: msg.notice,
            usedWorker: true,
            workbook: {
              fileName: sanitizeFileName(fileName),
              fileSizeBytes,
              sha256: msg.sha256,
              uploadedAt: new Date().toISOString(),
              sheets: sheets.filter(Boolean),
              selectedSheetIndex: 0,
              headerRowIndex: 0,
              rawBytesBase64: msg.rawBytesBase64,
            },
          });
          break;
        case 'cancelled':
          finish({ cancelled: true, usedWorker: true, error: 'Upload cancelled.' });
          break;
        case 'error':
          finish({ error: msg.error, usedWorker: true });
          break;
      }
    };

    worker.onerror = (event) => {
      finish({
        error: event.message
          ? `Background parser stopped: ${event.message}`
          : 'Background parser encountered an unexpected error.',
        usedWorker: true,
      });
    };

    // Zero-copy transfer of the ArrayBuffer into the dedicated Web Worker
    worker.postMessage(
      {
        id: jobId,
        type: 'parse',
        buffer,
        fileName,
        fileSizeBytes,
      },
      [buffer],
    );
  });
}

export async function parseSpreadsheetFile(
  file: File,
  onProgress?: ParseProgressCallback,
  options?: ParseSpreadsheetOptions,
): Promise<ParsedFileResult> {
  if (!file) return { error: 'No file selected.' };
  if (file.size === 0) {
    return { error: 'This file is empty. Please choose a spreadsheet that contains data.' };
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['xlsx', 'xls', 'csv', 'zip'].includes(ext)) {
    return {
      error: `Unsupported file type ".${ext || 'unknown'}". Please upload an .xlsx, .xls, .csv, or .zip file.`,
    };
  }
  if (options?.signal?.aborted) {
    return { cancelled: true, error: 'Upload cancelled.' };
  }

  onProgress?.('Reading file bytes...', 8, { viaWorker: false });
  await yieldToUi();
  const buffer = await file.arrayBuffer();
  if (options?.signal?.aborted) {
    return { cancelled: true, error: 'Upload cancelled.' };
  }

  // If uploaded file is a ZIP archive, unpack and extract inner spreadsheets
  if (ext === 'zip') {
    onProgress?.('Unpacking ZIP archive...', 20, { viaWorker: false });
    await yieldToUi();
    try {
      const JSZip = await import('jszip');
      const zip = new JSZip.default();
      const zipContent = await zip.loadAsync(buffer);
      const allSheets: { name: string; rawRows: string[][] }[] = [];
      const XLSX = await import('xlsx');

      const innerFiles = Object.keys(zipContent.files).filter((fileName) => {
        const lower = fileName.toLowerCase();
        return (
          !fileName.startsWith('__MACOSX/') &&
          !fileName.startsWith('.') &&
          (lower.endsWith('.csv') || lower.endsWith('.xlsx') || lower.endsWith('.xls'))
        );
      });

      if (innerFiles.length === 0) {
        return { error: 'No readable .csv, .xlsx, or .xls spreadsheets found inside this ZIP archive.' };
      }

      for (let fIdx = 0; fIdx < innerFiles.length; fIdx++) {
        const innerName = innerFiles[fIdx];
        const innerObj = zipContent.files[innerName];
        if (!innerObj || innerObj.dir) continue;
        const innerBuf = await innerObj.async('arraybuffer');
        try {
          const innerWb = XLSX.read(innerBuf, {
            type: 'array',
            dense: true,
            raw: false,
            cellDates: false,
            cellFormula: false,
            cellNF: false,
            cellStyles: false,
            cellHTML: false,
            WTF: false,
          });
          const shortBaseName = innerName.split('/').pop()?.replace(/\.[^/.]+$/, '') || `File${fIdx + 1}`;
          for (const sName of innerWb.SheetNames || []) {
            const ws = innerWb.Sheets[sName] as unknown as Record<string, unknown>;
            const rawRows: string[][] = [];
            await extractSheetRowsChunked({
              ws,
              sheetName: sName,
              XLSX,
              chunkSize: WORKER_CHUNK_ROWS,
              basePct: 30 + (fIdx / innerFiles.length) * 50,
              spanPct: 50 / innerFiles.length,
              isCancelled: () => Boolean(options?.signal?.aborted),
              onChunk: async (chunk) => {
                appendChunkRows(rawRows, chunk);
              },
            });
            if (rawRows.length > 0) {
              const sheetDisplay = innerWb.SheetNames.length === 1 ? shortBaseName : `${shortBaseName}_${sName}`;
              allSheets.push({ name: sheetDisplay.slice(0, 100), rawRows });
            }
          }
        } catch {
          // skip unreadable inner file
        }
      }

      if (allSheets.length === 0) {
        return { error: 'Could not extract valid rows from spreadsheets inside the ZIP archive.' };
      }

      const sha256 = await computeSha256Hex(buffer);
      return {
        notice: `Successfully extracted ${allSheets.length} sheet(s) from ZIP archive "${file.name}".`,
        usedWorker: false,
        workbook: {
          fileName: sanitizeFileName(file.name),
          fileSizeBytes: file.size,
          sha256,
          uploadedAt: new Date().toISOString(),
          sheets: allSheets,
          selectedSheetIndex: 0,
          headerRowIndex: 0,
        },
      };
    } catch (err) {
      return { error: `Could not extract ZIP archive: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  // Prefer dedicated Web Worker in browser environments for fully responsive 100k+ row uploads
  if (typeof Worker !== 'undefined' && !options?.forceFallback) {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./spreadsheetParser.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      worker = null;
    }

    if (worker) {
      return parseInWebWorker(worker, buffer, file.name, file.size, onProgress, options?.signal);
    }
  }

  return parseInFallbackThread(buffer, file.name, file.size, onProgress, options);
}
