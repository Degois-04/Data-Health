import { DataRowRecord } from '../types/data';
import { parseNumericValue } from './formulaSafety';

export interface CachedNumericColumn {
  /** Contiguous Float64Array aligned with `rows`; `Number.isNaN(values[i])` means missing or non-numeric. */
  values: Float64Array;
  validCount: number;
  missingOrInvalidCount: number;
  sum: number;
  min: number;
  max: number;
  zeroCount: number;
  nonZeroMin: number | null;
  sortedValid: Float64Array | null;
}

export interface CachedDateEntry {
  valid: boolean;
  iso: string | null;
  ambiguous: boolean;
  format: 'iso' | 'slash' | 'dash' | 'other' | null;
}

export interface CachedDateColumn {
  iso: (string | null)[];
  period: (string | null)[];
  validCount: number;
}

interface RowCacheBucket {
  numericCols: Map<string, CachedNumericColumn>;
  dateCols: Map<string, CachedDateColumn>;
  groupBy: Map<string, unknown>;
  monthlyGrowth: Map<string, unknown>;
  correlation: Map<string, unknown>;
  advancedStats: Map<string, unknown>;
}

const ROW_CACHE = new WeakMap<DataRowRecord[], RowCacheBucket>();

function getBucket(rows: DataRowRecord[]): RowCacheBucket {
  let bucket = ROW_CACHE.get(rows);
  if (!bucket) {
    bucket = {
      numericCols: new Map(),
      dateCols: new Map(),
      groupBy: new Map(),
      monthlyGrowth: new Map(),
      correlation: new Map(),
      advancedStats: new Map(),
    };
    ROW_CACHE.set(rows, bucket);
  }
  return bucket;
}

/**
 * Parses and caches a column's numeric values into a packed Float64Array (using NaN for missing/invalid)
 * keyed weakly by the exact `rows` array identity. Eliminates repeated regex parsing across passes.
 */
export function getCachedNumericColumn(rows: DataRowRecord[], column: string): CachedNumericColumn {
  const bucket = getBucket(rows);
  const existing = bucket.numericCols.get(column);
  if (existing && existing.values.length === rows.length) {
    return existing;
  }

  const len = rows.length;
  const values = new Float64Array(len);
  let validCount = 0;
  let missingOrInvalidCount = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  let zeroCount = 0;
  let nonZeroMin = Infinity;

  for (let i = 0; i < len; i++) {
    const raw = rows[i].values[column];
    const n = parseNumericValue(raw);
    if (n === null) {
      values[i] = Number.NaN;
      missingOrInvalidCount++;
    } else {
      values[i] = n;
      validCount++;
      sum += n;
      if (n < min) min = n;
      if (n > max) max = n;
      if (n === 0) zeroCount++;
      else if (n > 0 && n < nonZeroMin) nonZeroMin = n;
    }
  }

  const cached: CachedNumericColumn = {
    values,
    validCount,
    missingOrInvalidCount,
    sum,
    min: validCount > 0 ? min : 0,
    max: validCount > 0 ? max : 0,
    zeroCount,
    nonZeroMin: Number.isFinite(nonZeroMin) ? nonZeroMin : null,
    sortedValid: null,
  };
  bucket.numericCols.set(column, cached);
  return cached;
}

/**
 * Returns a cached ascending-sorted Float64Array of valid numbers in a column.
 * Native Float64Array.prototype.sort is dramatically faster than JS array numeric comparator sort.
 */
export function getSortedNumericValues(rows: DataRowRecord[], column: string): Float64Array {
  const cached = getCachedNumericColumn(rows, column);
  if (cached.sortedValid) return cached.sortedValid;

  const sorted = new Float64Array(cached.validCount);
  const vals = cached.values;
  let idx = 0;
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    if (!Number.isNaN(v)) {
      sorted[idx++] = v;
    }
  }
  sorted.sort();
  cached.sortedValid = sorted;
  return sorted;
}

/**
 * Fast trimmed date parser without excessive regex allocations on common YYYY-MM-DD / MM/DD/YYYY strings.
 */
export function parseDateFast(value: string): CachedDateEntry {
  const s = value.trim();
  const len = s.length;
  if (len === 0) return { valid: false, iso: null, ambiguous: false, format: null };
  // Quick reject: calendar dates start with a digit and are 6..10 chars
  const c0 = s.charCodeAt(0);
  if (c0 < 48 || c0 > 57 || len < 6 || len > 10) {
    return { valid: false, iso: null, ambiguous: false, format: 'other' };
  }

  // ISO YYYY-MM-DD
  if (len >= 8 && s.charCodeAt(4) === 45 /* '-' */) {
    const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = Number(isoMatch[2]);
      const d = Number(isoMatch[3]);
      if (m < 1 || m > 12 || d < 1 || d > 31) {
        return { valid: false, iso: null, ambiguous: false, format: 'iso' };
      }
      const dt = new Date(Date.UTC(y, m - 1, d));
      const ok = dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
      if (!ok) return { valid: false, iso: null, ambiguous: false, format: 'iso' };
      return {
        valid: true,
        iso: `${y}-${m < 10 ? '0' + m : m}-${d < 10 ? '0' + d : d}`,
        ambiguous: false,
        format: 'iso',
      };
    }
  }

  // Slash or dash numeric dates: MM/DD/YYYY, DD/MM/YYYY, MM/DD/YY, or DD/MM/YY
  const slashMatch = /^(\d{1,2})([/-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(s);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const sep = slashMatch[2];
    const b = Number(slashMatch[3]);
    const rawYear = slashMatch[4];
    const y = rawYear.length === 2 ? (Number(rawYear) <= 49 ? 2000 + Number(rawYear) : 1900 + Number(rawYear)) : Number(rawYear);
    const format = sep === '/' ? 'slash' : 'dash';
    const validMDY = a >= 1 && a <= 12 && b >= 1 && b <= 31;
    const validDMY = b >= 1 && b <= 12 && a >= 1 && a <= 31;
    if (!validMDY && !validDMY) {
      return { valid: false, iso: null, ambiguous: false, format };
    }
    const ambiguous = validMDY && validDMY && a !== b;
    const m = validMDY ? a : b;
    const d = validMDY ? b : a;
    const dt = new Date(Date.UTC(y, m - 1, d));
    const ok = dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
    if (!ok) return { valid: false, iso: null, ambiguous: false, format };
    return {
      valid: true,
      iso: `${y}-${m < 10 ? '0' + m : m}-${d < 10 ? '0' + d : d}`,
      ambiguous,
      format,
    };
  }

  return { valid: false, iso: null, ambiguous: false, format: 'other' };
}

export function getCachedDateColumn(rows: DataRowRecord[], column: string): CachedDateColumn {
  const bucket = getBucket(rows);
  const existing = bucket.dateCols.get(column);
  if (existing && existing.iso.length === rows.length) {
    return existing;
  }

  const len = rows.length;
  const iso = new Array<string | null>(len);
  const period = new Array<string | null>(len);
  let validCount = 0;

  for (let i = 0; i < len; i++) {
    const raw = rows[i].values[column] ?? '';
    const trimmed = raw.trim();
    if (!trimmed) {
      iso[i] = null;
      period[i] = null;
      continue;
    }
    let resolved: string | null = parseDateFast(trimmed).iso;
    if (!resolved && trimmed.length === 4 && /^\d{4}$/.test(trimmed)) {
      resolved = trimmed;
    }
    iso[i] = resolved;
    if (resolved) {
      validCount++;
      period[i] = resolved.length === 4 ? resolved : resolved.slice(0, 7);
    } else {
      period[i] = null;
    }
  }

  const cached: CachedDateColumn = { iso, period, validCount };
  bucket.dateCols.set(column, cached);
  return cached;
}

export function getCachedGroupBy<T>(rows: DataRowRecord[], key: string): T | undefined {
  return ROW_CACHE.get(rows)?.groupBy.get(key) as T | undefined;
}
export function setCachedGroupBy<T>(rows: DataRowRecord[], key: string, value: T): void {
  getBucket(rows).groupBy.set(key, value);
}

export function getCachedMonthlyGrowth<T>(rows: DataRowRecord[], key: string): T | undefined {
  return ROW_CACHE.get(rows)?.monthlyGrowth.get(key) as T | undefined;
}
export function setCachedMonthlyGrowth<T>(rows: DataRowRecord[], key: string, value: T): void {
  getBucket(rows).monthlyGrowth.set(key, value);
}

export function getCachedCorrelation<T>(rows: DataRowRecord[], key: string): T | undefined {
  return ROW_CACHE.get(rows)?.correlation.get(key) as T | undefined;
}
export function setCachedCorrelation<T>(rows: DataRowRecord[], key: string, value: T): void {
  getBucket(rows).correlation.set(key, value);
}

export function getCachedAdvancedStats<T>(rows: DataRowRecord[], column: string): T | undefined {
  return ROW_CACHE.get(rows)?.advancedStats.get(column) as T | undefined;
}
export function setCachedAdvancedStats<T>(rows: DataRowRecord[], column: string, value: T): void {
  getBucket(rows).advancedStats.set(column, value);
}
