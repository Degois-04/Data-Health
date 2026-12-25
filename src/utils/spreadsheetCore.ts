export const LARGE_FILE_NOTICE_BYTES = 25 * 1024 * 1024;
export const MAX_SHEETS = 100;
export const MAX_ROWS = 1048576; // Full Excel .xlsx worksheet row ceiling
export const MAX_COLS = 1000;
export const WORKER_CHUNK_ROWS = 10000;

export interface ParseProgressMeta {
  rowsProcessed?: number;
  totalRows?: number;
  sheetName?: string;
  viaWorker?: boolean;
}

export type ParseProgressCallback = (
  stage: string,
  pct: number,
  meta?: ParseProgressMeta,
) => void;

export interface SheetChunkMeta {
  sheetName: string;
  rowsProcessed: number;
  totalRows: number;
  pct: number;
}

export type SheetJsCell = {
  v?: unknown;
  w?: string;
  t?: string;
};

export interface WorkerParseRequest {
  id: string;
  type: 'parse';
  buffer: ArrayBuffer;
  fileName: string;
  fileSizeBytes: number;
}

export interface WorkerCancelRequest {
  id: string;
  type: 'cancel';
}

export type WorkerRequestMessage = WorkerParseRequest | WorkerCancelRequest;

export type WorkerResponseMessage =
  | {
      id: string;
      type: 'progress';
      stage: string;
      pct: number;
      rowsProcessed?: number;
      totalRows?: number;
      sheetName?: string;
    }
  | {
      id: string;
      type: 'sheet-start';
      sheetIndex: number;
      sheetName: string;
      totalRows: number;
    }
  | {
      id: string;
      type: 'sheet-chunk';
      sheetIndex: number;
      rows: string[][];
    }
  | {
      id: string;
      type: 'sheet-done';
      sheetIndex: number;
    }
  | {
      id: string;
      type: 'complete';
      sha256: string;
      rawBytesBase64?: string;
      notice?: string;
      sheetCount: number;
      totalDataRows: number;
    }
  | {
      id: string;
      type: 'cancelled';
    }
  | {
      id: string;
      type: 'error';
      error: string;
    };

export class ParseCancelledError extends Error {
  constructor(message = 'Spreadsheet upload cancelled.') {
    super(message);
    this.name = 'ParseCancelledError';
  }
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function hasMagicBytes(bytes: Uint8Array, expected: number[]): boolean {
  if (bytes.length < expected.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (bytes[i] !== expected[i]) return false;
  }
  return true;
}

export function validateSpreadsheetBytes(
  fileName: string,
  fileSizeBytes: number,
  bytes: Uint8Array,
): { error?: string; notice?: string } {
  if (fileSizeBytes === 0 || bytes.length === 0) {
    return { error: 'This file is empty. Please choose a spreadsheet that contains data.' };
  }
  const notice =
    fileSizeBytes > LARGE_FILE_NOTICE_BYTES
      ? `Large file detected (${(fileSizeBytes / (1024 * 1024)).toFixed(1)} MB). Processing in a background Web Worker so your browser stays responsive.`
      : undefined;

  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (!['xlsx', 'xls', 'csv'].includes(ext)) {
    return {
      error: `Unsupported file type ".${ext || 'unknown'}". Please upload an .xlsx, .xls, or .csv file.`,
    };
  }

  // Content magic-byte verification (never trust extension alone)
  const isZip = hasMagicBytes(bytes, [0x50, 0x4b, 0x03, 0x04]); // .xlsx
  const isOle = hasMagicBytes(bytes, [0xd0, 0xcf, 0x11, 0xe0]); // .xls or encrypted OOXML
  const looksBinaryExecutable =
    hasMagicBytes(bytes, [0x4d, 0x5a]) || hasMagicBytes(bytes, [0x7f, 0x45, 0x4c, 0x46]);

  if (looksBinaryExecutable) {
    return { error: 'Blocked: this file does not match a valid spreadsheet format.' };
  }
  if (ext === 'xlsx' && isOle) {
    return {
      error: 'This Excel file appears to be password-protected or encrypted. Remove the password in Excel and try again.',
    };
  }
  if (ext === 'xlsx' && !isZip) {
    return {
      error: 'This .xlsx file is corrupt or renamed from another format. Re-save it as a standard Excel workbook (.xlsx).',
    };
  }
  if (ext === 'xls' && !isOle && !isZip) {
    return {
      error: 'This .xls file appears corrupt or invalid. Try opening it in Excel and saving as .xlsx.',
    };
  }

  if (ext === 'csv') {
    const checkLen = Math.min(4096, bytes.length);
    let nullByteCount = 0;
    for (let i = 0; i < checkLen; i++) {
      if (bytes[i] === 0) nullByteCount++;
    }
    if (nullByteCount > 2) {
      return { error: 'This .csv file contains binary data and cannot be read safely as text.' };
    }
  }

  return { notice };
}

export function cellToText(cell: SheetJsCell | undefined | null): string {
  if (!cell) return '';
  if (typeof cell.w === 'string') return cell.w;
  const v = cell.v;
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return v.toISOString().slice(0, 10);
  }
  return String(v);
}

export function trimTrailingEmpty(row: string[]): string[] {
  let end = row.length;
  while (end > 0 && row[end - 1] === '') end--;
  return end === row.length ? row : row.slice(0, end);
}

export interface ExtractSheetChunkedOptions {
  ws: Record<string, unknown>;
  sheetName: string;
  XLSX: typeof import('xlsx');
  chunkSize?: number;
  basePct?: number;
  spanPct?: number;
  isCancelled?: () => boolean;
  onStart?: (totalRows: number) => void | Promise<void>;
  onChunk: (rows: string[][], meta: SheetChunkMeta) => void | Promise<void>;
}

/**
 * Extracts rows directly from a SheetJS worksheet in bounded chunks (default 10,000 rows),
 * supporting both dense (`Array.isArray(ws)` for SheetJS 0.18.x and `ws['!data']` for 0.19+)
 * and sparse worksheets. Trims phantom trailing blank rows caused by bloated Excel `!ref`
 * ranges (e.g. A1:XFD1048576) while keeping leading zeros and formatted IDs as text.
 */
export async function extractSheetRowsChunked(
  options: ExtractSheetChunkedOptions,
): Promise<{ totalRows: number; hasData: boolean }> {
  const {
    ws,
    sheetName,
    XLSX,
    chunkSize = WORKER_CHUNK_ROWS,
    basePct = 50,
    spanPct = 42,
    isCancelled,
    onStart,
    onChunk,
  } = options;

  const denseData = (
    Array.isArray(ws) ? ws : (ws['!data'] as (SheetJsCell | undefined)[][] | undefined)
  ) as (SheetJsCell | undefined)[][] | undefined;

  if (Array.isArray(denseData)) {
    const totalRawRows = denseData.length;
    let lastNonEmptyRow = -1;
    let maxUsedCol = 0;

    for (let r = totalRawRows - 1; r >= 0; r--) {
      if (isCancelled?.()) throw new ParseCancelledError();
      const row = denseData[r];
      if (!row || row.length === 0) continue;
      let rowHasValue = false;
      for (let c = row.length - 1; c >= 0; c--) {
        if (cellToText(row[c]).trim() !== '') {
          rowHasValue = true;
          if (c + 1 > maxUsedCol) maxUsedCol = c + 1;
          break;
        }
      }
      if (rowHasValue) {
        lastNonEmptyRow = r;
        break;
      }
    }

    if (lastNonEmptyRow < 0) {
      await onStart?.(0);
      return { totalRows: 0, hasData: false };
    }

    const rowCount = lastNonEmptyRow + 1;
    if (rowCount > MAX_ROWS) {
      throw new Error(`Sheet "${sheetName}" exceeds Excel's ${MAX_ROWS.toLocaleString()} row limit.`);
    }

    for (let r = 0; r < rowCount; r++) {
      if (isCancelled?.() && r % 20000 === 0) throw new ParseCancelledError();
      const row = denseData[r];
      if (!row) continue;
      const limit = Math.min(row.length, MAX_COLS + 1);
      for (let c = limit - 1; c >= maxUsedCol; c--) {
        if (cellToText(row[c]) !== '') {
          maxUsedCol = c + 1;
          break;
        }
      }
    }
    if (maxUsedCol > MAX_COLS) {
      throw new Error(
        `Sheet "${sheetName}" has ${maxUsedCol} used columns, exceeding the ${MAX_COLS}-column limit.`,
      );
    }

    await onStart?.(rowCount);
    let hasData = false;
    let chunk: string[][] = [];

    for (let r = 0; r < rowCount; r++) {
      if (isCancelled?.()) throw new ParseCancelledError();
      const src = denseData[r];
      if (!src || src.length === 0) {
        chunk.push([]);
      } else {
        const rowLen = Math.min(src.length, maxUsedCol);
        const out = new Array<string>(rowLen);
        for (let c = 0; c < rowLen; c++) {
          const txt = cellToText(src[c]);
          out[c] = txt;
          if (!hasData && txt.trim() !== '') hasData = true;
        }
        chunk.push(trimTrailingEmpty(out));
      }

      if (chunk.length >= chunkSize || r === rowCount - 1) {
        const processed = r + 1;
        const pct = Math.min(95, Math.round(basePct + (processed / rowCount) * spanPct));
        await onChunk(chunk, {
          sheetName,
          rowsProcessed: processed,
          totalRows: rowCount,
          pct,
        });
        chunk = [];
      }
    }

    return { totalRows: rowCount, hasData };
  }

  // Fallback for sparse worksheet objects (e.g., mocks or sparse builders)
  const ref = ws['!ref'] as string | undefined;
  if (!ref) {
    await onStart?.(0);
    return { totalRows: 0, hasData: false };
  }
  const range = XLSX.utils.decode_range(ref);
  if (range.e.r - range.s.r + 1 > MAX_ROWS) {
    throw new Error(`Sheet "${sheetName}" exceeds Excel's ${MAX_ROWS.toLocaleString()} row limit.`);
  }

  const startR = range.s.r;
  const startC = range.s.c;
  const endR = range.e.r;
  const endC = Math.min(range.e.c, startC + MAX_COLS - 1);

  if (range.e.c - range.s.c + 1 > MAX_COLS) {
    for (const addr of Object.keys(ws)) {
      if (addr[0] === '!') continue;
      const decoded = XLSX.utils.decode_cell(addr);
      if (decoded.c >= startC + MAX_COLS && cellToText(ws[addr] as SheetJsCell).trim() !== '') {
        throw new Error(`Sheet "${sheetName}" exceeds the ${MAX_COLS}-column limit.`);
      }
    }
  }

  const rawSpan = Math.max(1, endR - startR + 1);
  // Find last non-empty row in sparse mode cleanly
  let lastNonEmpty = -1;
  for (let r = endR; r >= startR; r--) {
    if (isCancelled?.()) throw new ParseCancelledError();
    let nonEmpty = false;
    for (let c = startC; c <= endC; c++) {
      if (cellToText(ws[XLSX.utils.encode_cell({ r, c })] as SheetJsCell).trim() !== '') {
        nonEmpty = true;
        break;
      }
    }
    if (nonEmpty) {
      lastNonEmpty = r;
      break;
    }
  }

  if (lastNonEmpty < startR) {
    await onStart?.(0);
    return { totalRows: 0, hasData: false };
  }

  const rowCount = lastNonEmpty - startR + 1;
  await onStart?.(rowCount);

  let hasData = false;
  let chunk: string[][] = [];
  for (let r = startR; r <= lastNonEmpty; r++) {
    if (isCancelled?.()) throw new ParseCancelledError();
    const row: string[] = [];
    for (let c = startC; c <= endC; c++) {
      const txt = cellToText(ws[XLSX.utils.encode_cell({ r, c })] as SheetJsCell);
      row.push(txt);
      if (!hasData && txt.trim() !== '') hasData = true;
    }
    chunk.push(trimTrailingEmpty(row));

    const processed = r - startR + 1;
    if (chunk.length >= chunkSize || r === lastNonEmpty) {
      const pct = Math.min(95, Math.round(basePct + (processed / Math.max(1, Math.min(rawSpan, rowCount))) * spanPct));
      await onChunk(chunk, {
        sheetName,
        rowsProcessed: processed,
        totalRows: rowCount,
        pct,
      });
      chunk = [];
    }
  }

  return { totalRows: rowCount, hasData };
}
