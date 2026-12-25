import * as XLSX from 'xlsx';
import { computeSha256Hex } from './formulaSafety';
import {
  MAX_SHEETS,
  ParseCancelledError,
  WORKER_CHUNK_ROWS,
  WorkerRequestMessage,
  WorkerResponseMessage,
  arrayBufferToBase64,
  extractSheetRowsChunked,
  validateSpreadsheetBytes,
} from './spreadsheetCore';

interface WorkerScopeLike {
  postMessage: (message: WorkerResponseMessage) => void;
  onmessage: ((event: MessageEvent<WorkerRequestMessage>) => void) | null;
}

const workerScope = globalThis as unknown as WorkerScopeLike;

let activeJobId: string | null = null;
const cancelledJobIds = new Set<string>();

function emit(message: WorkerResponseMessage) {
  workerScope.postMessage(message);
}

workerScope.onmessage = async (event: MessageEvent<WorkerRequestMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'cancel') {
    cancelledJobIds.add(msg.id);
    if (activeJobId === msg.id) {
      activeJobId = null;
    }
    return;
  }

  if (msg.type !== 'parse') return;

  const { id, buffer, fileName, fileSizeBytes } = msg;
  activeJobId = id;
  const isCancelled = () => cancelledJobIds.has(id);

  try {
    const bytes = new Uint8Array(buffer);
    const validation = validateSpreadsheetBytes(fileName, fileSizeBytes, bytes);
    if (validation.error) {
      emit({ id, type: 'error', error: validation.error });
      return;
    }

    if (isCancelled()) {
      emit({ id, type: 'cancelled' });
      return;
    }

    emit({
      id,
      type: 'progress',
      stage: 'Computing SHA-256 read-only checksum...',
      pct: 18,
    });
    const sha256 = await computeSha256Hex(buffer);

    if (isCancelled()) {
      emit({ id, type: 'cancelled' });
      return;
    }

    emit({
      id,
      type: 'progress',
      stage: 'Parsing workbook structure in background worker...',
      pct: 36,
    });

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

    if (isCancelled()) {
      emit({ id, type: 'cancelled' });
      return;
    }

    if (!wb.SheetNames || wb.SheetNames.length === 0) {
      emit({ id, type: 'error', error: 'This workbook has no readable sheets.' });
      return;
    }
    if (wb.SheetNames.length > MAX_SHEETS) {
      emit({
        id,
        type: 'error',
        error: `This workbook has ${wb.SheetNames.length} sheets, exceeding the ${MAX_SHEETS}-sheet safety limit.`,
      });
      return;
    }

    const perSheetSpan = 48 / Math.max(1, wb.SheetNames.length);
    let anyDataAcrossWorkbook = false;
    let totalDataRows = 0;

    for (let sIdx = 0; sIdx < wb.SheetNames.length; sIdx++) {
      if (isCancelled()) {
        emit({ id, type: 'cancelled' });
        return;
      }

      const rawSheetName = wb.SheetNames[sIdx];
      const cleanSheetName = rawSheetName.replace(/[\u0000-\u001F]/g, '').trim() || 'Sheet';
      const basePct = 46 + sIdx * perSheetSpan;
      const ws = wb.Sheets[rawSheetName] as unknown as Record<string, unknown>;

      emit({
        id,
        type: 'progress',
        stage: `Scanning "${cleanSheetName}"...`,
        pct: Math.round(basePct),
        sheetName: cleanSheetName,
      });

      const result = await extractSheetRowsChunked({
        ws,
        sheetName: cleanSheetName,
        XLSX,
        chunkSize: WORKER_CHUNK_ROWS,
        basePct,
        spanPct: perSheetSpan,
        isCancelled,
        onStart: (totalRows) => {
          emit({
            id,
            type: 'sheet-start',
            sheetIndex: sIdx,
            sheetName: cleanSheetName,
            totalRows,
          });
        },
        onChunk: (rows, meta) => {
          emit({
            id,
            type: 'sheet-chunk',
            sheetIndex: sIdx,
            rows,
          });
          emit({
            id,
            type: 'progress',
            stage: `Streaming "${cleanSheetName}" (${meta.rowsProcessed.toLocaleString()} / ${meta.totalRows.toLocaleString()} rows)...`,
            pct: meta.pct,
            rowsProcessed: meta.rowsProcessed,
            totalRows: meta.totalRows,
            sheetName: cleanSheetName,
          });
        },
      });

      // Immediately release SheetJS worksheet memory inside worker after streaming chunks
      delete wb.Sheets[rawSheetName];
      emit({ id, type: 'sheet-done', sheetIndex: sIdx });

      if (result.hasData) anyDataAcrossWorkbook = true;
      totalDataRows += Math.max(0, result.totalRows - 1);
    }

    if (!anyDataAcrossWorkbook) {
      emit({ id, type: 'error', error: 'This file contains no data cells.' });
      return;
    }

    const rawBytesBase64 = fileSizeBytes <= 2 * 1024 * 1024 ? arrayBufferToBase64(buffer) : undefined;

    emit({
      id,
      type: 'complete',
      sha256,
      rawBytesBase64,
      notice: validation.notice,
      sheetCount: wb.SheetNames.length,
      totalDataRows,
    });
  } catch (err) {
    if (err instanceof ParseCancelledError || isCancelled()) {
      emit({ id, type: 'cancelled' });
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    if (/password|encrypt/i.test(message)) {
      emit({
        id,
        type: 'error',
        error: 'This file is password-protected. Please remove the password and re-upload.',
      });
      return;
    }
    emit({
      id,
      type: 'error',
      error: `Could not read this spreadsheet: ${message}`,
    });
  } finally {
    cancelledJobIds.delete(id);
    if (activeJobId === id) {
      activeJobId = null;
    }
  }
};
