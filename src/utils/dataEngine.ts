import {
  ChangeLogEntry,
  CleaningActionType,
  ColumnProfile,
  ColumnQualityScorecardRow,
  ColumnRole,
  ColumnType,
  DataIssue,
  DataRowRecord,
  HealthScoreBreakdown,
  RowReconciliation,
  SuggestedFix,
  ValidationRuleConfig,
} from '../types/data';
import { arrayMinMax, columnIndexToLetter, parseNumericValue } from './formulaSafety';
import { getCachedNumericColumn, parseDateFast } from './columnCache';

export const MISSING_TOKENS = new Set(['', 'n/a', 'na', 'null', 'none', '-', '--', 'nil', 'tbd', 'missing', 'not applicable']);
const EXCEL_ERRORS = new Set(['#N/A', '#DIV/0!', '#REF!', '#VALUE!', '#NAME?', '#NUM!', '#NULL!']);

const PROTECTED_NAME_HINTS = /\b(id|code|sku|zip|postal|phone|tel|mobile|account|acct|iban|ssn|ref|number|no)\b|_(id|code|no)$/i;
const YEAR_NAME_HINTS = /\b(year|yr)\b|_(year|yr)$|\byear_/i;
const SCORE_NAME_HINTS = /\b(score|rating|cgpa|gpa|grade|pct|percent|percentage|rate|ratio|age|ages|csat|sla|satisfaction|index|rank|share)\b|%|_(pct|score|rate|rating)$/i;
const CATEGORY_NAME_HINTS = /\b(country|countries|genre|genres|listed_in|major|department|region|type|status|segment|channel|topic|skills|tier|placement|placed|city|area|director|rating|degree|level)\b/i;

export function buildRecordsFromSheet(
  rawRows: string[][],
  headerRowIndex: number,
): { headers: string[]; records: DataRowRecord[] } {
  if (!rawRows.length || headerRowIndex < 0 || headerRowIndex >= rawRows.length) {
    return { headers: [], records: [] };
  }
  const rawHeader = rawRows[headerRowIndex] ?? [];
  const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), rawHeader.length);
  const seen = new Map<string, number>();
  const headers: string[] = [];

  for (let c = 0; c < maxCols; c++) {
    const base = String(rawHeader[c] ?? '').replace(/[\u0000-\u001F]/g, '').trim() || `Column ${c + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    headers.push(count === 0 ? base : `${base} (${count + 1})`);
  }

  const records: DataRowRecord[] = [];
  for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
    const rowArr = rawRows[r] ?? [];
    const values: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      values[headers[c]] = rowArr[c] !== undefined && rowArr[c] !== null ? String(rowArr[c]) : '';
    }
    records.push({
      rowId: `row_${r + 1}`,
      originalRowNumber: r + 1,
      values,
      filledCells: {},
    });
  }
  return { headers, records };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_ALLOWED_RE = /^[+\d\s()./-]+$/;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isMissingTrimmed(trimmed: string): boolean {
  if (trimmed.length === 0) return true;
  if (trimmed.length > 14) return false;
  return MISSING_TOKENS.has(trimmed.toLowerCase());
}

function isExcelErrorTrimmed(trimmed: string): boolean {
  if (trimmed.length < 4 || trimmed.charCodeAt(0) !== 35 /* '#' */ || trimmed.length > 7) return false;
  return EXCEL_ERRORS.has(trimmed.toUpperCase());
}

export function isMissingValue(value: string): boolean {
  if (!value) return true;
  return isMissingTrimmed(value.trim());
}

export function isExcelError(value: string): boolean {
  if (!value) return false;
  return isExcelErrorTrimmed(value.trim());
}

export function isValidEmail(value: string): boolean {
  if (!value || value.indexOf('@') === -1) return false;
  return EMAIL_RE.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 && PHONE_ALLOWED_RE.test(value.trim());
}

export function parseDateInfo(value: string): {
  valid: boolean;
  iso: string | null;
  ambiguous: boolean;
  format: 'iso' | 'slash' | 'dash' | 'other' | null;
} {
  return parseDateFast(value);
}

export function detectColumnType(header: string, values: string[]): ColumnType {
  // Sample up to 2,000 non-missing values for speed on huge datasets
  const sampleLimit = 2000;
  const nonMissing: string[] = [];
  let hasLeadingZeros = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i].trim();
    if (isMissingValue(v) || isExcelError(v)) continue;
    if (!hasLeadingZeros && /^0\d{2,}$/.test(v)) hasLeadingZeros = true;
    if (nonMissing.length < sampleLimit) nonMissing.push(v);
    else if (hasLeadingZeros) break;
  }
  if (nonMissing.length === 0) return 'text';

  if (/\bemail\b/i.test(header)) return 'email';
  if (/\b(phone|tel|mobile)\b/i.test(header)) return 'phone';
  if (/\b(date|day|month|audit)\b/i.test(header)) return 'date';
  if (/\byear\b/i.test(header) && nonMissing.some((v) => parseDateInfo(v).iso !== null)) return 'date';
  if (PROTECTED_NAME_HINTS.test(header) || hasLeadingZeros) return 'id';

  const emailRatio = nonMissing.filter((v) => isValidEmail(v)).length / nonMissing.length;
  if (emailRatio >= 0.7) return 'email';

  const dateRatio = nonMissing.filter((v) => parseDateInfo(v).iso !== null).length / nonMissing.length;
  if (dateRatio >= 0.65) return 'date';

  const boolSet = new Set(['true', 'false', 'yes', 'no', 'y', 'n']);
  const boolRatio = nonMissing.filter((v) => boolSet.has(v.toLowerCase())).length / nonMissing.length;
  if (boolRatio >= 0.85) return 'boolean';

  const currencyHint = /\b(price|cost|revenue|amount|total|salary|fee|budget|usd|eur|gbp|xaf|xof|fcfa|cfa)\b/i.test(header);
  const hasCurrencySymbol = nonMissing.some((v) => /^[$€£¥]|\b(USD|EUR|GBP|XAF|XOF|FCFA|CFA)\b/i.test(v));
  const numRatio = nonMissing.filter((v) => parseNumericValue(v) !== null).length / nonMissing.length;
  if (numRatio >= 0.55 && (currencyHint || hasCurrencySymbol)) return 'currency';
  if (numRatio >= 0.55) return 'number';

  const phoneRatio = nonMissing.filter((v) => isValidPhone(v)).length / nonMissing.length;
  if (phoneRatio >= 0.75 && nonMissing.every((v) => v.replace(/\D/g, '').length >= 7)) return 'phone';

  return 'text';
}

export function detectColumnRole(
  header: string,
  detectedType: ColumnType,
  sampleValues: string[],
  uniqueCount: number,
  rowCount: number,
): ColumnRole {
  if (detectedType === 'id' || PROTECTED_NAME_HINTS.test(header)) return 'id';
  if (detectedType === 'date') return 'date';
  if (YEAR_NAME_HINTS.test(header)) {
    const numCount = sampleValues.filter((v) => /^\d{4}$/.test(v.trim())).length;
    if (numCount > 0 || detectedType === 'number') return 'year';
  }
  if (SCORE_NAME_HINTS.test(header)) {
    if (detectedType === 'number' || detectedType === 'currency' || sampleValues.some((v) => /%$/.test(v.trim()))) {
      return 'score';
    }
  }
  if (detectedType === 'number' || detectedType === 'currency') {
    const pctHits = sampleValues.filter((v) => /%$/.test(v.trim())).length;
    if (sampleValues.length > 0 && pctHits / sampleValues.length >= 0.5) return 'score';
    return 'measure';
  }
  if (detectedType === 'boolean') return 'category';
  if (CATEGORY_NAME_HINTS.test(header)) return 'category';
  if (
    detectedType === 'text' &&
    uniqueCount >= 2 &&
    (uniqueCount <= 35 || (rowCount > 0 && uniqueCount <= Math.floor(rowCount * 0.45)))
  ) {
    return 'category';
  }
  return 'text';
}

export function isAdditiveMeasureRole(profile: Pick<ColumnProfile, 'role' | 'name'>): boolean {
  return profile.role === 'measure';
}

const TAG_LIKE_COL_RE = /\b(country|countries|genre|genres|listed_in|skills|tags|cast|director|category|categories|languages)\b/i;

function hasPotentialMultiDelimiter(raw: string): boolean {
  return (
    raw.indexOf(',') !== -1 ||
    raw.indexOf(';') !== -1 ||
    raw.indexOf('|') !== -1 ||
    raw.indexOf('/') !== -1
  );
}

export function isMultiValueCell(raw: string, header: string, role: ColumnRole): boolean {
  if (role === 'measure' || role === 'year' || role === 'date' || role === 'id' || role === 'score') return false;
  if (!hasPotentialMultiDelimiter(raw)) return false;
  const s = raw.trim();
  if (!s || isMissingTrimmed(s) || /^https?:\/\//i.test(s)) return false;
  if (/^[=+@-]/.test(s) || /<\/?[a-z][^>]*>/i.test(s)) return false;
  if (parseNumericValue(s) !== null || parseDateFast(s).valid) return false;
  if (!/[;,|]/.test(s) && !(/\//.test(s) && !/^\d+\/\d+$/.test(s))) return false;
  // Ignore common corporate legal suffixes like "Acme, Inc." or "Widgets, Ltd."
  const cleanedSuffix = s.replace(/,\s*(Inc\.?|Ltd\.?|LLC|Co\.?|Corp\.?|PLC)$/i, '').trim();
  if (!/[;,|/]/.test(cleanedSuffix)) return false;
  const parts = cleanedSuffix
    .split(/[;,|/]/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return false;
  // Avoid flagging free-form description prose paragraphs unless column explicitly looks multi-tag or has compact labels
  const isTagLikeCol = TAG_LIKE_COL_RE.test(header);
  if (!isTagLikeCol && s.length > 90) return false;
  return true;
}

const MAX_UNIQUE_TRACK = 50000;
const PROFILE_RESULT_CACHE = new WeakMap<DataRowRecord[], Map<string, ColumnProfile[]>>();

export function profileColumns(
  headers: string[],
  rows: DataRowRecord[],
  typeOverrides: Record<string, ColumnType> = {},
  roleOverrides: Record<string, ColumnRole> = {},
): ColumnProfile[] {
  const hasTypeOv = Object.keys(typeOverrides).length > 0;
  const hasRoleOv = Object.keys(roleOverrides).length > 0;
  const cacheKey = `${headers.join('\u001F')}|${hasTypeOv ? JSON.stringify(typeOverrides) : ''}|${hasRoleOv ? JSON.stringify(roleOverrides) : ''}`;
  let rowBucket = PROFILE_RESULT_CACHE.get(rows);
  if (rowBucket) {
    const hit = rowBucket.get(cacheKey);
    if (hit) return hit;
  }

  const rowCount = rows.length;
  const profiles = headers.map((name) => {
    const detectSample: string[] = [];
    let hasLeadingZeros = false;
    const sampleStep = rowCount > 2500 ? Math.floor(rowCount / 2000) : 1;
    for (let i = 0; i < rowCount; i++) {
      const raw = rows[i].values[name] ?? '';
      if (!hasLeadingZeros && raw.length >= 3 && raw.charCodeAt(0) === 48) {
        if (/^0\d{2,}$/.test(raw.trim())) hasLeadingZeros = true;
      }
      if (i % sampleStep === 0 && detectSample.length < 2200) {
        detectSample.push(raw);
      }
    }

    const detectedType = detectColumnType(name, detectSample);
    const type = typeOverrides[name] ?? detectedType;
    const isNumType = type === 'number' || type === 'currency';
    const isDateType = type === 'date';

    let filledCount = 0;
    const uniqueCounts = new Map<string, number>();
    const sampleValues: string[] = [];
    let dateMin = '';
    let dateMax = '';
    let textMin = '';
    let textMax = '';
    const delimCandidateIndices: number[] = [];

    const cachedNum = isNumType ? getCachedNumericColumn(rows, name) : null;

    for (let i = 0; i < rowCount; i++) {
      const raw = rows[i].values[name] ?? '';
      if (!raw) continue;
      const k = raw.trim();
      if (isMissingTrimmed(k)) continue;
      filledCount++;
      if (sampleValues.length < 5) sampleValues.push(raw);

      const existing = uniqueCounts.get(k);
      if (existing !== undefined) {
        uniqueCounts.set(k, existing + 1);
      } else if (uniqueCounts.size < MAX_UNIQUE_TRACK) {
        uniqueCounts.set(k, 1);
      }

      if (!isNumType) {
        if (isDateType) {
          const iso = parseDateFast(k).iso;
          if (iso !== null) {
            if (!dateMin || iso < dateMin) dateMin = iso;
            if (!dateMax || iso > dateMax) dateMax = iso;
          }
        } else {
          if (!textMin || k < textMin) textMin = k;
          if (!textMax || k > textMax) textMax = k;
          if (hasPotentialMultiDelimiter(raw)) {
            delimCandidateIndices.push(i);
          }
        }
      }
    }

    const detectedRole = detectColumnRole(name, type, sampleValues, uniqueCounts.size, rowCount);
    const role = roleOverrides[name] ?? detectedRole;

    let multiValueCount = 0;
    if ((role === 'category' || role === 'text') && delimCandidateIndices.length > 0) {
      for (let j = 0; j < delimCandidateIndices.length; j++) {
        const raw = rows[delimCandidateIndices[j]].values[name] ?? '';
        if (isMultiValueCell(raw, name, role)) multiValueCount++;
      }
    }

    let min: string | null = null;
    let max: string | null = null;
    if (cachedNum && cachedNum.validCount > 0) {
      min = String(cachedNum.min);
      max = String(cachedNum.max);
    } else if (isDateType && dateMin) {
      min = dateMin;
      max = dateMax;
    } else if (textMin) {
      min = textMin.slice(0, 28);
      max = textMax.slice(0, 28);
    }

    const distribution = Array.from(uniqueCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label: label.slice(0, 24), count }));

    return {
      name,
      detectedType,
      type,
      detectedRole,
      role,
      totalRows: rowCount,
      filledCount,
      filledPct: rowCount === 0 ? 0 : Math.round((filledCount / rowCount) * 100),
      missingCount: rowCount - filledCount,
      multiValueCount,
      uniqueCount: uniqueCounts.size,
      min,
      max,
      sampleValues: sampleValues.slice(0, 3),
      distribution,
      isProtectedText:
        role === 'id' ||
        type === 'id' ||
        type === 'phone' ||
        PROTECTED_NAME_HINTS.test(name) ||
        hasLeadingZeros,
    };
  });

  if (!rowBucket) {
    rowBucket = new Map();
    PROFILE_RESULT_CACHE.set(rows, rowBucket);
  }
  rowBucket.set(cacheKey, profiles);
  return profiles;
}

function getQuartilesFromTyped(values: Float64Array, validCount: number): { q1: number; q3: number; iqr: number } | null {
  if (validCount < 6) return null;
  const maxSample = 10000;
  const sampleSize = Math.min(validCount, maxSample);
  const sample = new Float64Array(sampleSize);

  if (validCount <= maxSample) {
    let idx = 0;
    for (let i = 0; i < values.length; i++) {
      const v = values[i];
      if (!Number.isNaN(v)) sample[idx++] = v;
    }
  } else {
    const step = validCount / maxSample;
    let target = 0;
    let seenValid = 0;
    let outIdx = 0;
    for (let i = 0; i < values.length && outIdx < sampleSize; i++) {
      const v = values[i];
      if (Number.isNaN(v)) continue;
      if (seenValid >= target) {
        sample[outIdx++] = v;
        target += step;
      }
      seenValid++;
    }
  }

  sample.sort();
  const q1 = sample[Math.floor(sampleSize * 0.25)];
  const q3 = sample[Math.floor(sampleSize * 0.75)];
  return { q1, q3, iqr: q3 - q1 };
}

const MAX_DETAILED_ISSUES_PER_RULE = 400;

export function detectIssues(
  sheet: string,
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  rules: ValidationRuleConfig,
): DataIssue[] {
  const issues: DataIssue[] = [];
  const ruleCounts = new Map<string, number>();
  const overflowMeta = new Map<
    string,
    { extra: number; severity: DataIssue['severity']; category: DataIssue['category']; column: string }
  >();
  let seq = 1;
  const addIssue = (item: Omit<DataIssue, 'id'>) => {
    const count = ruleCounts.get(item.rule) ?? 0;
    ruleCounts.set(item.rule, count + 1);
    if (count < MAX_DETAILED_ISSUES_PER_RULE) {
      issues.push({ id: `iss_${seq++}`, ...item });
    } else {
      const ov = overflowMeta.get(item.rule);
      if (ov) {
        ov.extra += 1;
      } else {
        overflowMeta.set(item.rule, {
          extra: 1,
          severity: item.severity,
          category: item.category,
          column: item.column,
        });
      }
    }
  };

  const colCount = headers.length;
  const colLetters = headers.map((_, idx) => columnIndexToLetter(idx));
  const profileMap = new Map(profiles.map((p) => [p.name, p]));
  const colIndexMap = new Map(headers.map((h, i) => [h, i]));

  const addr = (colIdx: number, rowNum: number) => `${colLetters[colIdx] ?? 'A'}${rowNum}`;
  const addrByCol = (col: string, rowNum: number) => addr(colIndexMap.get(col) ?? 0, rowNum);

  // Empty columns check (O(1) when profile already calculated filledCount)
  for (let c = 0; c < colCount; c++) {
    const col = headers[c];
    const p = profileMap.get(col);
    const allEmpty = rows.length > 0 && (p ? p.filledCount === 0 : rows.every((r) => isMissingValue(r.values[col] ?? '')));
    if (allEmpty) {
      addIssue({
        sheet,
        rowId: 'column',
        rowNumber: 1,
        column: col,
        cellAddress: `${colLetters[c]}:${colLetters[c]}`,
        currentValue: '(all empty)',
        severity: 'warning',
        category: 'missing',
        rule: 'empty_column',
        explanation: `Column "${col}" has no values in any row.`,
        suggestedFix: 'Confirm whether this column should remain empty or be removed later.',
      });
    }
  }

  // Exact duplicate rows & empty rows
  const seenRowSignatures = new Map<string, number>();
  const rowParts = new Array<string>(colCount);
  const isEmptyRowMask = new Uint8Array(rows.length);

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const valsObj = row.values;
    let allBlank = true;
    for (let c = 0; c < colCount; c++) {
      const trimmed = (valsObj[headers[c]] ?? '').trim();
      rowParts[c] = trimmed;
      if (trimmed.length > 0) allBlank = false;
    }

    if (allBlank) {
      isEmptyRowMask[r] = 1;
      addIssue({
        sheet,
        rowId: row.rowId,
        rowNumber: row.originalRowNumber,
        column: headers[0] ?? 'Row',
        cellAddress: `Row ${row.originalRowNumber}`,
        currentValue: '(blank row)',
        severity: 'warning',
        category: 'missing',
        rule: 'empty_row',
        explanation: 'This entire row is blank.',
        suggestedFix: 'Move this blank row to Excluded Rows if approved.',
      });
      continue;
    }

    const sig = rowParts.join('\u001F');
    const prevRow = seenRowSignatures.get(sig);
    if (prevRow !== undefined) {
      addIssue({
        sheet,
        rowId: row.rowId,
        rowNumber: row.originalRowNumber,
        column: headers[0] ?? 'Row',
        cellAddress: `Row ${row.originalRowNumber}`,
        currentValue: rowParts[0] || '(row)',
        severity: 'critical',
        category: 'duplicate',
        rule: 'exact_duplicate_row',
        explanation: `Exact duplicate of row ${prevRow}.`,
        suggestedFix: 'Move duplicate row to Excluded Rows (never deleted).',
      });
    } else {
      seenRowSignatures.set(sig, row.originalRowNumber);
    }
  }

  // Column-level ID duplicates & ID sequence gaps
  const idColumn = profiles.find((p) => p.type === 'id')?.name;
  if (idColumn) {
    const seenIds = new Map<string, number>();
    const numericIds: { num: number; raw: string; row: DataRowRecord }[] = [];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const raw = (row.values[idColumn] ?? '').trim();
      if (!raw) continue;
      const firstRow = seenIds.get(raw);
      if (firstRow !== undefined) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: idColumn,
          cellAddress: addrByCol(idColumn, row.originalRowNumber),
          currentValue: raw,
          severity: 'critical',
          category: 'duplicate',
          rule: 'duplicate_id',
          explanation: `Duplicate ID "${raw}" already appeared on row ${firstRow}.`,
          suggestedFix: 'Review both rows or move the repeat entry to Excluded Rows.',
        });
      } else {
        seenIds.set(raw, row.originalRowNumber);
      }
      if (/^\d+$/.test(raw)) {
        numericIds.push({ num: Number(raw), raw, row });
      }
    }
    if (numericIds.length >= 3 && numericIds.length <= 50000) {
      const sorted = numericIds.sort((a, b) => a.num - b.num);
      for (let i = 1; i < sorted.length; i++) {
        const diff = sorted[i].num - sorted[i - 1].num;
        if (diff > 1 && diff <= 5) {
          addIssue({
            sheet,
            rowId: sorted[i].row.rowId,
            rowNumber: sorted[i].row.originalRowNumber,
            column: idColumn,
            cellAddress: addrByCol(idColumn, sorted[i].row.originalRowNumber),
            currentValue: sorted[i].raw,
            severity: 'info',
            category: 'missing',
            rule: 'possible_id_gap',
            possibleOnly: true,
            explanation: `Possible missing ID between ${sorted[i - 1].raw} and ${sorted[i].raw}. Flagged as possible, not certain.`,
            suggestedFix: 'Verify with source records before taking any action.',
          });
        }
      }
    }
  }

  // Per-column outlier bounds (via packed Float64Array) & zero-placeholder checks
  const placementStatusCol = headers.find((h) => /\b(placed|placement|hired|employed|job_offer)\b/i.test(h));
  const requiredSet = new Set(rules.requiredColumns);
  const disallowNegSet = new Set(rules.disallowNegative);
  const salaryNameRe = /\b(salary|wage|compensation|pay|stipend|income|starting|price|fee|ctc)\b/i;
  const qtyNameRe = /\b(units|qty|quantity|price|cost)\b/i;
  const currPrefixRe = /^([$€£¥₦₹₩]|USD|EUR|GBP|FCFA|XAF|XOF|CFA|NGN|GHS|KES|CAD|AUD)/i;

  const colMeta = headers.map((col, idx) => {
    const profile = profileMap.get(col);
    const isNumOrCur = Boolean(profile && (profile.type === 'number' || profile.type === 'currency'));
    const cachedNum = isNumOrCur ? getCachedNumericColumn(rows, col) : null;
    let outlierQ: { q1: number; q3: number; iqr: number; lower: number; upper: number } | null = null;
    let zeroCheck = false;

    if (profile && cachedNum && isNumOrCur) {
      if (profile.role === 'measure' || profile.role === 'score') {
        const q = getQuartilesFromTyped(cachedNum.values, cachedNum.validCount);
        if (q && q.iqr > 0) {
          outlierQ = {
            ...q,
            lower: q.q1 - 1.5 * q.iqr,
            upper: q.q3 + 1.5 * q.iqr,
          };
        }
      }
      if (cachedNum.zeroCount > 0 && salaryNameRe.test(col)) {
        let positiveCount = 0;
        const vals = cachedNum.values;
        for (let i = 0; i < vals.length; i++) {
          if (vals[i] > 0) positiveCount++;
        }
        if (positiveCount >= Math.max(2, Math.ceil(cachedNum.validCount * 0.55))) {
          zeroCheck = true;
        }
      }
    }

    const allowed = rules.allowedValues[col];
    return {
      col,
      idx,
      profile,
      isRequired: requiredSet.has(col),
      disallowNeg: disallowNegSet.has(col) || qtyNameRe.test(col),
      range: rules.ranges[col],
      allowedRaw: allowed && allowed.length > 0 ? allowed : null,
      allowedLowerSet: allowed && allowed.length > 0 ? new Set(allowed.map((a) => a.toLowerCase())) : null,
      isNumOrCur,
      isCurrency: profile?.type === 'currency',
      isDate: profile?.type === 'date',
      isEmail: profile?.type === 'email',
      isPhone: profile?.type === 'phone',
      isWrongColCheck: Boolean(
        profile && (profile.role === 'category' || profile.role === 'text') && profile.type !== 'email' && profile.type !== 'date',
      ),
      isCategoryRole: profile?.role === 'category',
      allowMultiCheck: Boolean(
        profile &&
          profile.role !== 'measure' &&
          profile.role !== 'year' &&
          profile.role !== 'date' &&
          profile.role !== 'id' &&
          profile.role !== 'score',
      ),
      checkMixedCase: Boolean(profile && profile.type === 'text' && profile.uniqueCount > 1 && profile.uniqueCount <= 15),
      cachedNumVals: cachedNum ? cachedNum.values : null,
      outlierQ,
      zeroCheck,
    };
  });

  // Track mixed date formats & currency symbols & text case variants
  const dateFormatsByCol = new Map<string, Set<string>>();
  const currencyPrefixesByCol = new Map<string, Set<string>>();
  const caseVariantsByCol = new Map<string, Map<string, Set<string>>>();

  for (let r = 0; r < rows.length; r++) {
    if (isEmptyRowMask[r]) continue;
    const row = rows[r];
    const rowVals = row.values;

    for (let c = 0; c < colCount; c++) {
      const m = colMeta[c];
      const profile = m.profile;
      if (!profile) continue;

      const col = m.col;
      const raw = rowVals[col] ?? '';
      const trimmed = raw.trim();

      // Excel errors
      if (isExcelErrorTrimmed(trimmed)) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'critical',
          category: 'invalid',
          rule: 'excel_error',
          explanation: `Contains Excel formula error "${trimmed}".`,
          suggestedFix: 'Check the original spreadsheet formula or clear this cell after approval.',
        });
        continue;
      }

      // Missing tokens & blanks
      if (isMissingTrimmed(trimmed)) {
        if (trimmed.length > 0) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: raw,
            severity: m.isRequired ? 'critical' : 'warning',
            category: 'missing',
            rule: 'missing_placeholder',
            explanation: `Placeholder text "${trimmed}" represents a missing value.`,
            suggestedFix: 'Standardize to a true blank cell (never invent values).',
          });
        } else if (m.isRequired) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: '(blank)',
            severity: 'critical',
            category: 'missing',
            rule: 'required_blank',
            explanation: `Required column "${col}" is blank.`,
            suggestedFix: 'Provide a verified value manually or choose an approved fill.',
          });
        }
        continue;
      }

      // Extra leading/trailing or repeated spaces
      if (raw !== trimmed || raw.indexOf('  ') !== -1) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'info',
          category: 'inconsistent',
          rule: 'extra_spaces',
          explanation: 'Has extra leading, trailing, or repeated spaces.',
          suggestedFix: 'Trim extra spaces (only after your approval).',
        });
      }

      // Non-printable characters
      if (CONTROL_CHAR_RE.test(raw)) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'warning',
          category: 'inconsistent',
          rule: 'non_printable',
          explanation: 'Contains hidden non-printable control characters.',
          suggestedFix: 'Remove hidden control characters while keeping readable text.',
        });
      }

      // Type-specific validation
      if (m.isNumOrCur) {
        const parsed = m.cachedNumVals ? m.cachedNumVals[r] : parseNumericValue(raw);
        if (parsed === null || Number.isNaN(parsed)) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: raw,
            severity: 'critical',
            category: 'invalid',
            rule: 'text_in_numeric',
            explanation: `Expected a number in "${col}", found "${trimmed}".`,
            suggestedFix: 'Correct manually or verify unit formatting.',
          });
        } else {
          if (m.isCurrency) {
            const sym = currPrefixRe.exec(trimmed)?.[1]?.toUpperCase() ?? 'PLAIN';
            let set = currencyPrefixesByCol.get(col);
            if (!set) {
              set = new Set<string>();
              currencyPrefixesByCol.set(col, set);
            }
            set.add(sym);
          }

          if (parsed === 0 && m.zeroCheck) {
            const placedVal = placementStatusCol ? (rowVals[placementStatusCol] ?? '').trim().toLowerCase() : '';
            const unplacedMatch = Boolean(placementStatusCol) && /^(no|false|unplaced|not placed|0|n)$/.test(placedVal);
            addIssue({
              sheet,
              rowId: row.rowId,
              rowNumber: row.originalRowNumber,
              column: col,
              cellAddress: addr(c, row.originalRowNumber),
              currentValue: raw,
              severity: 'warning',
              category: 'inconsistent',
              rule: 'possible_zero_placeholder',
              possibleOnly: true,
              explanation:
                unplacedMatch && placementStatusCol
                  ? `Zero (${trimmed}) appears where "${placementStatusCol}" is "${rowVals[placementStatusCol]}". Treat as Not Applicable separately from placed students so Min/Average salaries aren't dragged down.`
                  : `Zero (${trimmed}) recorded in "${col}" while most rows are positive. This pulls Min to 0 if it means not applicable or unreported.`,
              suggestedFix: 'Ask before changing: confirm whether 0 is genuine or convert N/A zeros to blank in Clean.',
            });
          }

          if (parsed < 0 && m.disallowNeg) {
            addIssue({
              sheet,
              rowId: row.rowId,
              rowNumber: row.originalRowNumber,
              column: col,
              cellAddress: addr(c, row.originalRowNumber),
              currentValue: raw,
              severity: 'warning',
              category: 'invalid',
              rule: 'unexpected_negative',
              explanation: `Unexpected negative value (${parsed}) in "${col}".`,
              suggestedFix: 'Confirm whether this is a refund/return or a data entry error.',
            });
          }

          const range = m.range;
          if (range) {
            if (range.min !== undefined && parsed < range.min) {
              addIssue({
                sheet,
                rowId: row.rowId,
                rowNumber: row.originalRowNumber,
                column: col,
                cellAddress: addr(c, row.originalRowNumber),
                currentValue: raw,
                severity: 'critical',
                category: 'invalid',
                rule: 'below_min_range',
                explanation: `Value ${parsed} is below allowed minimum ${range.min}.`,
                suggestedFix: `Update to a verified value >= ${range.min}.`,
              });
            }
            if (range.max !== undefined && parsed > range.max) {
              addIssue({
                sheet,
                rowId: row.rowId,
                rowNumber: row.originalRowNumber,
                column: col,
                cellAddress: addr(c, row.originalRowNumber),
                currentValue: raw,
                severity: 'critical',
                category: 'invalid',
                rule: 'above_max_range',
                explanation: `Value ${parsed} exceeds allowed maximum ${range.max}.`,
                suggestedFix: `Update to a verified value <= ${range.max}.`,
              });
            }
          }

          const q = m.outlierQ;
          if (q && (parsed > q.upper || parsed < q.lower)) {
            addIssue({
              sheet,
              rowId: row.rowId,
              rowNumber: row.originalRowNumber,
              column: col,
              cellAddress: addr(c, row.originalRowNumber),
              currentValue: raw,
              severity: 'info',
              category: 'outlier',
              rule: 'statistical_outlier',
              possibleOnly: true,
              explanation: `Unusually far from typical values (IQR range ${q.q1}–${q.q3}). Not treated as an error automatically.`,
              suggestedFix: 'Review whether this is a legitimate large order or a typo.',
            });
          }
        }
      }

      if (m.isDate) {
        const dInfo = parseDateFast(trimmed);
        if (!dInfo.valid) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: raw,
            severity: 'critical',
            category: 'invalid',
            rule: 'invalid_date',
            explanation: `"${trimmed}" is not a valid calendar date.`,
            suggestedFix: 'Correct manually to YYYY-MM-DD.',
          });
        } else {
          if (dInfo.format) {
            let set = dateFormatsByCol.get(col);
            if (!set) {
              set = new Set<string>();
              dateFormatsByCol.set(col, set);
            }
            set.add(dInfo.format);
          }
          if (dInfo.ambiguous) {
            addIssue({
              sheet,
              rowId: row.rowId,
              rowNumber: row.originalRowNumber,
              column: col,
              cellAddress: addr(c, row.originalRowNumber),
              currentValue: raw,
              severity: 'warning',
              category: 'invalid',
              rule: 'ambiguous_date',
              explanation: `"${trimmed}" could mean MM/DD or DD/MM.`,
              suggestedFix: 'Confirm the date order and standardize to YYYY-MM-DD.',
            });
          }
        }
      }

      if (m.isEmail && !isValidEmail(trimmed)) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'critical',
          category: 'invalid',
          rule: 'invalid_email',
          explanation: `"${trimmed}" is not a valid email address.`,
          suggestedFix: 'Check spelling and domain name manually.',
        });
      }

      if (m.isPhone && !isValidPhone(trimmed)) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'warning',
          category: 'invalid',
          rule: 'invalid_phone',
          explanation: `"${trimmed}" appears too short or contains unexpected characters for a phone number.`,
          suggestedFix: 'Verify phone number while keeping leading zeros as text.',
        });
      }

      if (m.allowedLowerSet && !m.allowedLowerSet.has(trimmed.toLowerCase())) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'critical',
          category: 'invalid',
          rule: 'disallowed_value',
          explanation: `"${trimmed}" is not in allowed values (${m.allowedRaw!.join(', ')}).`,
          suggestedFix: 'Update to an approved value from the allowed list.',
        });
      }

      // Wrong-column anomaly check on text / category fields
      if (m.isWrongColCheck) {
        if (trimmed.indexOf('@') !== -1 && isValidEmail(trimmed)) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: raw,
            severity: 'warning',
            category: 'invalid',
            rule: 'wrong_column',
            explanation: `Email "${trimmed}" appears in "${col}", suggesting a value shifted into the wrong column.`,
            suggestedFix: 'Verify row alignment and move this email into the proper email column.',
          });
        } else if (
          m.isCategoryRole &&
          trimmed.length >= 6 &&
          trimmed.length <= 10 &&
          trimmed.charCodeAt(0) >= 48 &&
          trimmed.charCodeAt(0) <= 57 &&
          parseDateFast(trimmed).iso !== null
        ) {
          addIssue({
            sheet,
            rowId: row.rowId,
            rowNumber: row.originalRowNumber,
            column: col,
            cellAddress: addr(c, row.originalRowNumber),
            currentValue: raw,
            severity: 'warning',
            category: 'invalid',
            rule: 'wrong_column',
            explanation: `Date "${trimmed}" appears inside category column "${col}", suggesting shifted columns.`,
            suggestedFix: 'Inspect this row for shifted cells before grouping categories.',
          });
        }
      }

      // Multi-value cell check (fast delimiter guard avoids regex on 99% of cells)
      if (m.allowMultiCheck && hasPotentialMultiDelimiter(raw) && isMultiValueCell(raw, col, profile.role)) {
        addIssue({
          sheet,
          rowId: row.rowId,
          rowNumber: row.originalRowNumber,
          column: col,
          cellAddress: addr(c, row.originalRowNumber),
          currentValue: raw,
          severity: 'info',
          category: 'inconsistent',
          rule: 'multi_value_cell',
          possibleOnly: true,
          explanation: `Multi-value cell in "${col}" ("${trimmed.slice(0, 48)}${trimmed.length > 48 ? '…' : ''}"). Split delimited items before counting categories.`,
          suggestedFix: 'Split multi-value items when analyzing or charting individual tags/genres/countries.',
        });
      }

      // Collect mixed-case variants for low-cardinality text columns
      if (m.checkMixedCase) {
        const lower = trimmed.toLowerCase();
        let colMap = caseVariantsByCol.get(col);
        if (!colMap) {
          colMap = new Map<string, Set<string>>();
          caseVariantsByCol.set(col, colMap);
        }
        let variants = colMap.get(lower);
        if (!variants) {
          variants = new Set<string>();
          colMap.set(lower, variants);
        }
        variants.add(trimmed);
      }
    }
  }

  // Flag mixed date formats
  for (const [col, formats] of dateFormatsByCol.entries()) {
    if (formats.size > 1) {
      const cIdx = colIndexMap.get(col) ?? 0;
      addIssue({
        sheet,
        rowId: 'column',
        rowNumber: 1,
        column: col,
        cellAddress: `${colLetters[cIdx]}:${colLetters[cIdx]}`,
        currentValue: Array.from(formats).join(', '),
        severity: 'warning',
        category: 'inconsistent',
        rule: 'mixed_date_formats',
        explanation: `Column "${col}" mixes date formats (${Array.from(formats).join(' and ')}).`,
        suggestedFix: 'Standardize all valid dates to ISO format (YYYY-MM-DD).',
      });
    }
  }

  // Flag mixed currencies
  for (const [col, symbols] of currencyPrefixesByCol.entries()) {
    if (symbols.size > 1) {
      const cIdx = colIndexMap.get(col) ?? 0;
      addIssue({
        sheet,
        rowId: 'column',
        rowNumber: 1,
        column: col,
        cellAddress: `${colLetters[cIdx]}:${colLetters[cIdx]}`,
        currentValue: Array.from(symbols).join(', '),
        severity: 'warning',
        category: 'inconsistent',
        rule: 'mixed_currencies',
        explanation: `Column "${col}" mixes currency symbols/formats (${Array.from(symbols).join(', ')}).`,
        suggestedFix: 'Review currency units before removing symbols.',
      });
    }
  }

  // Flag mixed case variants in category-like columns
  for (const [col, colMap] of caseVariantsByCol.entries()) {
    const cIdx = colIndexMap.get(col) ?? 0;
    for (const [lower, variants] of colMap.entries()) {
      if (variants.size > 1) {
        addIssue({
          sheet,
          rowId: 'column',
          rowNumber: 1,
          column: col,
          cellAddress: `${colLetters[cIdx]}:${colLetters[cIdx]}`,
          currentValue: Array.from(variants).join(' / '),
          severity: 'info',
          category: 'inconsistent',
          rule: 'mixed_case',
          explanation: `Inconsistent capitalization for "${lower}": ${Array.from(variants).join(', ')}.`,
          suggestedFix: 'Standardize text casing across this column.',
        });
      }
    }
  }

  // Append summary entries when rules hit the per-rule detail cap on huge datasets
  for (const [rule, ov] of overflowMeta.entries()) {
    issues.push({
      id: `iss_ov_${seq++}`,
      sheet,
      rowId: 'summary',
      rowNumber: 0,
      column: ov.column,
      cellAddress: 'Multiple',
      currentValue: `+${ov.extra.toLocaleString()} more`,
      severity: ov.severity,
      category: ov.category,
      rule: `${rule}_summary`,
      possibleOnly: ov.category === 'outlier',
      explanation: `${ov.extra.toLocaleString()} additional row(s) also matched "${rule.replace(/_/g, ' ')}". Showing the first ${MAX_DETAILED_ISSUES_PER_RULE} detailed entries for fast browsing.`,
      suggestedFix: 'Use the Clean step to review and fix all matching rows at once.',
    });
  }

  return issues;
}

export function calculateHealthScore(
  headers: string[],
  rows: DataRowRecord[],
  issues: DataIssue[],
): HealthScoreBreakdown {
  const totalCells = Math.max(1, headers.length * rows.length);
  let blankCount = 0;
  const colLen = headers.length;
  for (let r = 0; r < rows.length; r++) {
    const vals = rows[r].values;
    for (let c = 0; c < colLen; c++) {
      const raw = vals[headers[c]];
      if (!raw || raw.length === 0) {
        blankCount++;
      } else if ((raw.length <= 20 || raw.charCodeAt(0) <= 32) && isMissingValue(raw)) {
        blankCount++;
      }
    }
  }

  let criticalCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  for (let i = 0; i < issues.length; i++) {
    const iss = issues[i];
    if (iss.severity === 'critical') criticalCount++;
    else if (iss.severity === 'warning') warningCount++;
    else if (iss.severity === 'info' && iss.category !== 'outlier' && iss.rule !== 'multi_value_cell') {
      infoCount++;
    }
  }

  const deductionBlanks =
    blankCount > 0 ? Math.min(35, Math.max(1, Math.round(((blankCount * 1.5) / totalCells) * 100))) : 0;
  const deductionCritical = Math.min(40, Math.round(((criticalCount * 5) / totalCells) * 100));
  const deductionWarning = Math.min(15, Math.round(((warningCount * 2) / totalCells) * 100));
  const deductionInfo = Math.min(10, Math.round(((infoCount * 1) / totalCells) * 100));

  let score = Math.max(
    0,
    Math.min(100, 100 - deductionBlanks - deductionCritical - deductionWarning - deductionInfo),
  );
  // Strict audit guarantee: never report 100% if any cell is missing or any error/warning exists
  if ((blankCount > 0 || criticalCount > 0 || warningCount > 0) && score >= 100) {
    score = 99;
  }

  return {
    score,
    formula:
      '100 − min(35, Blanks×1.5/Cells×100) − min(40, Critical×5/Cells×100) − min(15, Warning×2/Cells×100) − min(10, Info×1/Cells×100) [max 99 if any missing or error]. Outliers & multi-value tags excluded from penalty.',
    totalCells,
    blankCount,
    criticalCount,
    warningCount,
    infoCount,
    deductionBlanks,
    deductionCritical,
    deductionWarning,
    deductionInfo,
  };
}

export function computeColumnQualityScorecards(
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  issues: DataIssue[],
): ColumnQualityScorecardRow[] {
  const profileMap = new Map(profiles.map((p) => [p.name, p]));

  return headers.map((col) => {
    const p = profileMap.get(col);
    const colIssues = issues.filter((i) => i.column === col);
    const invalidCount = colIssues.filter((i) => i.category === 'invalid' && i.rule !== 'wrong_column').length;
    const duplicateCount = colIssues.filter((i) => i.category === 'duplicate').length;
    const wrongColumnCount = colIssues.filter((i) => i.rule === 'wrong_column' || i.rule === 'text_in_numeric').length;
    const outlierCount = colIssues.filter((i) => i.rule === 'statistical_outlier').length;
    const multiValueCount = p?.multiValueCount ?? colIssues.filter((i) => i.rule === 'multi_value_cell').length;
    const blankCount = p?.missingCount ?? rows.filter((r) => isMissingValue(r.values[col] ?? '')).length;
    const role: ColumnRole = p?.role ?? 'text';
    const isOutlierChecked = role === 'measure' || role === 'score';
    const filledDenom = Math.max(1, p?.filledCount ?? rows.length - blankCount);
    const outlierPct = Math.round((outlierCount / filledDenom) * 1000) / 10;

    let outlierSanityNote = 'Not scanned (ID, date, year, or category column)';
    if (isOutlierChecked) {
      if (outlierCount === 0) {
        outlierSanityNote = '0 values outside Tukey 1.5 × IQR fences';
      } else if (outlierPct > 10) {
        outlierSanityNote = `High outlier rate (${outlierPct}% > 10%): distribution is likely skewed or multi-modal rather than all errors`;
      } else {
        outlierSanityNote = `Sensible rate (${outlierPct}% of filled rows); inspect individually before excluding`;
      }
    }

    return {
      column: col,
      role,
      type: p?.type ?? 'text',
      totalRows: p?.totalRows ?? rows.length,
      filledPct: p?.filledPct ?? 0,
      blankCount,
      invalidCount,
      duplicateCount,
      wrongColumnCount,
      multiValueCount,
      outlierCount,
      outlierMethod: isOutlierChecked ? 'Tukey 1.5 × IQR fence' : 'None (non-measure)',
      outlierSanityNote,
    };
  });
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function generateSuggestedFixes(
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  appliedIds: string[],
  skippedIds: string[],
): SuggestedFix[] {
  const fixes: SuggestedFix[] = [];
  const appliedSet = new Set(appliedIds);
  const skippedSet = new Set(skippedIds);
  const statusOf = (id: string): SuggestedFix['status'] => {
    if (appliedSet.has(id)) return 'applied';
    if (skippedSet.has(id)) return 'skipped';
    return 'pending';
  };

  const colCount = headers.length;
  const rowCount = rows.length;

  // Counters & previews accumulated in a single pass across all rows
  let trimCount = 0;
  const trimPreview: SuggestedFix['preview'] = [];
  let npCount = 0;
  const npPreview: SuggestedFix['preview'] = [];
  let missCount = 0;
  const missPreview: SuggestedFix['preview'] = [];
  let emptyRowCount = 0;
  const emptyPreview: SuggestedFix['preview'] = [];
  let dupRowCount = 0;
  const dupPreview: SuggestedFix['preview'] = [];
  const seenSig = new Map<string, number>();
  const rowParts = new Array<string>(colCount);

  const dateCols = profiles.filter((c) => c.type === 'date').map((p) => ({
    name: p.name,
    count: 0,
    preview: [] as SuggestedFix['preview'],
  }));
  const currencyCols = profiles.filter((c) => c.type === 'currency').map((p) => ({
    name: p.name,
    cachedVals: getCachedNumericColumn(rows, p.name).values,
    count: 0,
    preview: [] as SuggestedFix['preview'],
  }));
  const caseCols = profiles
    .filter((c) => c.type === 'text' && c.uniqueCount > 1 && c.uniqueCount <= 12)
    .map((p) => ({
      name: p.name,
      seenLower: new Map<string, Set<string>>(),
      count: 0,
      preview: [] as SuggestedFix['preview'],
    }));
  const regionCols = profiles.filter((c) => /region/i.test(c.name)).map((p) => ({
    name: p.name,
    count: 0,
    preview: [] as SuggestedFix['preview'],
  }));

  const dateColSet = new Set(dateCols.map((d) => d.name));
  const currencyColMap = new Map(currencyCols.map((c) => [c.name, c]));
  const caseColMap = new Map(caseCols.map((c) => [c.name, c]));
  const regionColMap = new Map(regionCols.map((c) => [c.name, c]));
  const dateColMap = new Map(dateCols.map((d) => [d.name, d]));

  for (let r = 0; r < rowCount; r++) {
    const row = rows[r];
    const rowNum = row.originalRowNumber;
    const valsObj = row.values;
    let allBlank = true;

    for (let c = 0; c < colCount; c++) {
      const h = headers[c];
      const val = valsObj[h] ?? '';
      const trimmed = val.trim();
      rowParts[c] = trimmed;
      if (trimmed.length > 0) allBlank = false;

      // 1. Trim extra spaces
      if (val !== trimmed || val.indexOf('  ') !== -1) {
        trimCount++;
        if (trimPreview.length < 4) {
          trimPreview.push({
            rowNumber: rowNum,
            column: h,
            before: val,
            after: trimmed.replace(/  +/g, ' '),
          });
        }
      }

      // 2. Strip non-printable characters
      if (CONTROL_CHAR_RE.test(val)) {
        npCount++;
        if (npPreview.length < 4) {
          npPreview.push({
            rowNumber: rowNum,
            column: h,
            before: val,
            after: val.replace(CONTROL_CHAR_GLOBAL_RE, ''),
          });
        }
      }

      // 3. Missing placeholder tokens
      if (trimmed.length > 0 && isMissingTrimmed(trimmed)) {
        missCount++;
        if (missPreview.length < 4) {
          missPreview.push({ rowNumber: rowNum, column: h, before: val, after: '(blank)' });
        }
        continue;
      }

      if (trimmed.length === 0) continue;

      // 6. Date normalization
      if (dateColSet.has(h)) {
        const dc = dateColMap.get(h)!;
        const info = parseDateFast(trimmed);
        if (info.valid && info.iso && info.iso !== trimmed) {
          dc.count++;
          if (dc.preview.length < 4) {
            dc.preview.push({ rowNumber: rowNum, column: h, before: trimmed, after: info.iso });
          }
        }
      }

      // 7. Currency normalization (using cached Float64Array values)
      const cc = currencyColMap.get(h);
      if (cc && !isExcelErrorTrimmed(trimmed)) {
        const num = cc.cachedVals[r];
        if (!Number.isNaN(num)) {
          const numStr = String(num);
          if (numStr !== trimmed) {
            cc.count++;
            if (cc.preview.length < 4) {
              cc.preview.push({ rowNumber: rowNum, column: h, before: trimmed, after: numStr });
            }
          }
        }
      }

      // 8. Low-cardinality case variants tracking
      const sc = caseColMap.get(h);
      if (sc) {
        const lower = trimmed.toLowerCase();
        let set = sc.seenLower.get(lower);
        if (!set) {
          set = new Set<string>();
          sc.seenLower.set(lower, set);
        }
        set.add(trimmed);
      }

      // 9. Region EUR shorthand
      const rc = regionColMap.get(h);
      if (rc && trimmed.length === 3 && trimmed.toUpperCase() === 'EUR') {
        rc.count++;
        if (rc.preview.length < 4) {
          rc.preview.push({ rowNumber: rowNum, column: h, before: val, after: 'Europe' });
        }
      }
    }

    // 4 & 5. Empty rows & exact duplicates
    if (allBlank) {
      emptyRowCount++;
      if (emptyPreview.length < 3) {
        emptyPreview.push({
          rowNumber: rowNum,
          column: 'Entire Row',
          before: '(blank row)',
          after: 'Moved to Excluded Rows',
        });
      }
    } else {
      const sig = rowParts.join('\u001F');
      const prev = seenSig.get(sig);
      if (prev !== undefined) {
        dupRowCount++;
        if (dupPreview.length < 3) {
          dupPreview.push({
            rowNumber: rowNum,
            column: headers[0] ?? 'Row',
            before: rowParts[0] || '(row)',
            after: `Excluded (duplicate of row ${prev})`,
          });
        }
      } else {
        seenSig.set(sig, rowNum);
      }
    }
  }

  if (trimCount > 0) {
    const id = 'fix_trim_spaces';
    fixes.push({
      id,
      type: 'trim_spaces',
      title: 'Trim extra spaces',
      description: 'Remove leading, trailing, and repeated spaces inside cells without changing words or IDs.',
      plainImpact: `Cleans spacing in ${trimCount} cell(s). Never runs unless you approve it.`,
      affectedCount: trimCount,
      preview: trimPreview,
      status: statusOf(id),
    });
  }

  if (npCount > 0) {
    const id = 'fix_non_printable';
    fixes.push({
      id,
      type: 'strip_non_printable',
      title: 'Remove hidden control characters',
      description: 'Strips invisible characters that break filters and lookups while keeping readable text.',
      plainImpact: `Updates ${npCount} cell(s).`,
      affectedCount: npCount,
      preview: npPreview,
      status: statusOf(id),
    });
  }

  if (missCount > 0) {
    const id = 'fix_missing_tokens';
    fixes.push({
      id,
      type: 'standardize_missing_tokens',
      title: 'Convert placeholder text ("N/A", "-", "null") to blank',
      description: 'Replaces missing-value placeholder words with true empty cells so averages and counts stay accurate.',
      plainImpact: `Blanks stay blank in ${missCount} cell(s). No value is invented.`,
      affectedCount: missCount,
      preview: missPreview,
      status: statusOf(id),
    });
  }

  if (emptyRowCount > 0) {
    const id = 'fix_exclude_empty_rows';
    fixes.push({
      id,
      type: 'exclude_empty_rows',
      title: 'Move completely blank rows to Excluded Rows',
      description: 'Separates fully empty rows from analysis without deleting them from the audit workbook.',
      plainImpact: `Moves ${emptyRowCount} row(s) to Excluded Rows with reason "Completely blank row".`,
      affectedCount: emptyRowCount,
      preview: emptyPreview,
      status: statusOf(id),
    });
  }

  if (dupRowCount > 0) {
    const id = 'fix_exclude_exact_dups';
    fixes.push({
      id,
      type: 'exclude_exact_duplicates',
      title: 'Move exact duplicate rows to Excluded Rows',
      description: 'Keeps the first occurrence and moves exact repeat rows to the Excluded Rows sheet with the reason.',
      plainImpact: `Moves ${dupRowCount} duplicate row(s). Input = Clean + Excluded remains balanced.`,
      affectedCount: dupRowCount,
      preview: dupPreview,
      status: statusOf(id),
    });
  }

  for (const dc of dateCols) {
    if (dc.count > 0) {
      const id = `fix_dates_${dc.name}`;
      fixes.push({
        id,
        type: 'normalize_dates',
        column: dc.name,
        title: `Standardize dates in "${dc.name}"`,
        description: 'Converts valid dates to ISO format (YYYY-MM-DD). Invalid dates remain untouched for manual review.',
        plainImpact: `Updates ${dc.count} date(s). Keeps impossible dates untouched.`,
        affectedCount: dc.count,
        preview: dc.preview,
        status: statusOf(id),
      });
    }
  }

  for (const cc of currencyCols) {
    if (cc.count > 0) {
      const id = `fix_currency_${cc.name}`;
      fixes.push({
        id,
        type: 'normalize_currency_numbers',
        column: cc.name,
        title: `Convert formatted amounts in "${cc.name}" to clean numbers`,
        description: 'Removes currency symbols and thousands commas so totals, charts, and Excel formulas work accurately.',
        plainImpact: `Converts ${cc.count} cell(s) to plain numeric values. Verify currencies match first.`,
        affectedCount: cc.count,
        preview: cc.preview,
        status: statusOf(id),
      });
    }
  }

  for (const sc of caseCols) {
    let hasMixed = false;
    for (const s of sc.seenLower.values()) {
      if (s.size > 1) {
        hasMixed = true;
        break;
      }
    }
    if (!hasMixed) continue;

    for (let r = 0; r < rowCount; r++) {
      const row = rows[r];
      const val = row.values[sc.name] ?? '';
      const trimmed = val.trim();
      if (!trimmed || isMissingTrimmed(trimmed)) continue;
      const fixed = trimmed.length <= 4 && trimmed === trimmed.toUpperCase() ? trimmed : toTitleCase(trimmed);
      if (fixed !== val) {
        sc.count++;
        if (sc.preview.length < 4) {
          sc.preview.push({ rowNumber: row.originalRowNumber, column: sc.name, before: val, after: fixed });
        }
      }
    }
    if (sc.count > 0) {
      const id = `fix_case_${sc.name}`;
      fixes.push({
        id,
        type: 'standardize_case',
        column: sc.name,
        title: `Standardize capitalization in "${sc.name}"`,
        description: 'Unifies mixed capitalization variants (such as "analytics" and "Analytics") for clean grouping.',
        plainImpact: `Updates ${sc.count} label(s).`,
        affectedCount: sc.count,
        preview: sc.preview,
        targetCase: 'title',
        status: statusOf(id),
      });
    }
  }

  for (const rc of regionCols) {
    if (rc.count > 0) {
      const id = `fix_variant_${rc.name}`;
      fixes.push({
        id,
        type: 'standardize_variants',
        column: rc.name,
        title: `Merge value variant "EUR" into "Europe" in "${rc.name}"`,
        description: 'Combines shorthand region code "EUR" with "Europe" so regional totals match accurately.',
        plainImpact: `Updates ${rc.count} row(s). Original text stays in Change Log and Original Data.`,
        affectedCount: rc.count,
        preview: rc.preview,
        status: statusOf(id),
      });
    }
  }

  // 10. Clear placeholder zeros in salary/wage/price columns (uses cached Float64Array)
  for (const p of profiles) {
    if (
      (p.type !== 'currency' && p.type !== 'number') ||
      !/\b(salary|wage|compensation|pay|stipend|income|starting|price|fee)\b/i.test(p.name)
    ) {
      continue;
    }
    const cached = getCachedNumericColumn(rows, p.name);
    if (cached.zeroCount === 0) continue;

    let positiveCount = 0;
    const vals = cached.values;
    const preview: SuggestedFix['preview'] = [];
    for (let r = 0; r < rowCount; r++) {
      const v = vals[r];
      if (Number.isNaN(v)) continue;
      if (v > 0) {
        positiveCount++;
      } else if (v === 0 && preview.length < 4) {
        preview.push({
          rowNumber: rows[r].originalRowNumber,
          column: p.name,
          before: (rows[r].values[p.name] ?? '').trim(),
          after: '(blank)',
        });
      }
    }

    if (positiveCount >= Math.max(2, Math.ceil(cached.validCount * 0.6))) {
      const id = `fix_zero_placeholder_${p.name}`;
      fixes.push({
        id,
        type: 'clear_placeholder_zeros',
        column: p.name,
        title: `Convert placeholder zeros (0) in "${p.name}" to blank`,
        description: `Replaces 0 entries in "${p.name}" with true empty cells so averages and minimum salary/price reflect active non-zero records.`,
        plainImpact: `Clears ${cached.zeroCount} zero value(s) only if approved. Never alters non-zero rows.`,
        affectedCount: cached.zeroCount,
        preview,
        status: statusOf(id),
      });
    }
  }

  return fixes;
}

export function verifyReconciliation(
  inputRows: number,
  cleanRows: number,
  excludedRows: number,
): RowReconciliation {
  const balanced = inputRows === cleanRows + excludedRows;
  return {
    inputRows,
    cleanRows,
    excludedRows,
    balanced,
    message: balanced
      ? `Balanced: ${inputRows} input = ${cleanRows} clean + ${excludedRows} excluded.`
      : `Mismatch detected! ${inputRows} input ≠ ${cleanRows} clean + ${excludedRows} excluded. Operations halted until resolved.`,
  };
}

const MAX_DETAILED_LOG_ENTRIES = 5000;

export function applyApprovedFixes(params: {
  sheet: string;
  headers: string[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  fixes: SuggestedFix[];
  inputRowCount: number;
  nowIso?: string;
}): {
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  newLogEntries: ChangeLogEntry[];
  reconciliation: RowReconciliation;
} {
  const timestamp = params.nowIso ?? new Date().toISOString();
  let currentClean = params.cleanRows.map((r) => ({
    ...r,
    values: { ...r.values },
    filledCells: { ...r.filledCells },
  }));
  const currentExcluded = params.excludedRows.map((r) => ({
    ...r,
    values: { ...r.values },
    filledCells: { ...r.filledCells },
  }));
  const newLogEntries: ChangeLogEntry[] = [];
  let suppressedLogCount = 0;
  let logSeq = Date.now();

  const recordChange = (
    rowNumber: number,
    column: string,
    oldValue: string,
    newValue: string,
    rule: string,
    actionType: ChangeLogEntry['actionType'] = 'fix',
  ) => {
    if (newLogEntries.length < MAX_DETAILED_LOG_ENTRIES) {
      newLogEntries.push({
        id: `chg_${logSeq++}`,
        sheet: params.sheet,
        rowNumber,
        column,
        oldValue,
        newValue,
        rule,
        timestamp,
        actionType,
      });
    } else {
      suppressedLogCount++;
    }
  };

  for (const fix of params.fixes) {
    switch (fix.type) {
      case 'trim_spaces': {
        for (const row of currentClean) {
          for (const h of params.headers) {
            const oldVal = row.values[h] ?? '';
            const nextVal = oldVal.trim().replace(/  +/g, ' ');
            if (nextVal !== oldVal) {
              row.values[h] = nextVal;
              recordChange(row.originalRowNumber, h, oldVal, nextVal, fix.title);
            }
          }
        }
        break;
      }
      case 'strip_non_printable': {
        for (const row of currentClean) {
          for (const h of params.headers) {
            const oldVal = row.values[h] ?? '';
            const nextVal = oldVal.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
            if (nextVal !== oldVal) {
              row.values[h] = nextVal;
              recordChange(row.originalRowNumber, h, oldVal, nextVal, fix.title);
            }
          }
        }
        break;
      }
      case 'standardize_missing_tokens': {
        for (const row of currentClean) {
          for (const h of params.headers) {
            const oldVal = row.values[h] ?? '';
            if (oldVal.trim() !== '' && isMissingValue(oldVal)) {
              row.values[h] = '';
              recordChange(row.originalRowNumber, h, oldVal, '', fix.title);
            }
          }
        }
        break;
      }
      case 'normalize_dates': {
        if (!fix.column) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          const info = parseDateInfo(oldVal);
          if (info.valid && info.iso && info.iso !== oldVal.trim()) {
            row.values[col] = info.iso;
            recordChange(row.originalRowNumber, col, oldVal, info.iso, fix.title);
          }
        }
        break;
      }
      case 'normalize_currency_numbers': {
        if (!fix.column) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          if (isMissingValue(oldVal) || isExcelError(oldVal)) continue;
          const num = parseNumericValue(oldVal);
          if (num !== null && String(num) !== oldVal) {
            row.values[col] = String(num);
            recordChange(row.originalRowNumber, col, oldVal, String(num), fix.title);
          }
        }
        break;
      }
      case 'standardize_case': {
        if (!fix.column) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          const trimmed = oldVal.trim();
          if (!trimmed || isMissingValue(trimmed)) continue;
          const nextVal =
            fix.targetCase === 'upper'
              ? trimmed.toUpperCase()
              : fix.targetCase === 'lower'
                ? trimmed.toLowerCase()
                : trimmed.length <= 4 && trimmed === trimmed.toUpperCase()
                  ? trimmed
                  : toTitleCase(trimmed);
          if (nextVal !== oldVal) {
            row.values[col] = nextVal;
            recordChange(row.originalRowNumber, col, oldVal, nextVal, fix.title);
          }
        }
        break;
      }
      case 'standardize_variants': {
        if (!fix.column) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          if (oldVal.trim().toUpperCase() === 'EUR') {
            row.values[col] = 'Europe';
            recordChange(row.originalRowNumber, col, oldVal, 'Europe', fix.title);
          }
        }
        break;
      }
      case 'exclude_empty_rows': {
        const nextClean: DataRowRecord[] = [];
        for (const row of currentClean) {
          const isEmpty = params.headers.every((h) => (row.values[h] ?? '').trim() === '');
          if (isEmpty) {
            row.excludedReason = 'Completely blank row';
            currentExcluded.push(row);
            recordChange(row.originalRowNumber, 'Row', '(blank row)', 'Excluded Rows', fix.title, 'exclude_row');
          } else {
            nextClean.push(row);
          }
        }
        currentClean = nextClean;
        break;
      }
      case 'exclude_exact_duplicates': {
        const seen = new Map<string, number>();
        const nextClean: DataRowRecord[] = [];
        for (const row of currentClean) {
          const vals = params.headers.map((h) => (row.values[h] ?? '').trim());
          if (vals.every((v) => v === '')) {
            nextClean.push(row);
            continue;
          }
          const sig = vals.join('\u001F');
          const firstRow = seen.get(sig);
          if (firstRow !== undefined) {
            row.excludedReason = `Exact duplicate of row ${firstRow}`;
            currentExcluded.push(row);
            recordChange(
              row.originalRowNumber,
              'Row',
              vals[0] || '(duplicate)',
              `Excluded Rows (${row.excludedReason})`,
              fix.title,
              'exclude_row',
            );
          } else {
            seen.set(sig, row.originalRowNumber);
            nextClean.push(row);
          }
        }
        currentClean = nextClean;
        break;
      }
      case 'exclude_duplicate_ids': {
        if (!fix.column) break;
        const col = fix.column;
        const seen = new Map<string, number>();
        const nextClean: DataRowRecord[] = [];
        for (const row of currentClean) {
          const idVal = (row.values[col] ?? '').trim();
          if (!idVal) {
            nextClean.push(row);
            continue;
          }
          const firstRow = seen.get(idVal);
          if (firstRow !== undefined) {
            row.excludedReason = `Duplicate ${col} "${idVal}" (matches row ${firstRow})`;
            currentExcluded.push(row);
            recordChange(
              row.originalRowNumber,
              col,
              idVal,
              `Excluded Rows (${row.excludedReason})`,
              fix.title,
              'exclude_row',
            );
          } else {
            seen.set(idVal, row.originalRowNumber);
            nextClean.push(row);
          }
        }
        currentClean = nextClean;
        break;
      }
      case 'fill_column_blanks': {
        if (!fix.column || fix.defaultFillValue === undefined) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          if (isMissingValue(oldVal)) {
            row.values[col] = fix.defaultFillValue;
            row.filledCells[col] = true;
            recordChange(row.originalRowNumber, col, oldVal, fix.defaultFillValue, fix.title, 'fill_blank');
          }
        }
        break;
      }
      case 'clear_placeholder_zeros': {
        if (!fix.column) break;
        const col = fix.column;
        for (const row of currentClean) {
          const oldVal = row.values[col] ?? '';
          if (!oldVal.trim() || isMissingValue(oldVal) || isExcelError(oldVal)) continue;
          const n = parseNumericValue(oldVal);
          if (n === 0) {
            row.values[col] = '';
            recordChange(row.originalRowNumber, col, oldVal, '', fix.title);
          }
        }
        break;
      }
    }
  }

  if (suppressedLogCount > 0) {
    newLogEntries.push({
      id: `chg_${logSeq++}`,
      sheet: params.sheet,
      rowNumber: 0,
      column: 'Summary',
      oldValue: '',
      newValue: `+${suppressedLogCount.toLocaleString()} additional cell change(s) applied`,
      rule: 'Large-file log cap',
      timestamp,
      actionType: 'fix',
    });
  }

  const reconciliation = verifyReconciliation(params.inputRowCount, currentClean.length, currentExcluded.length);
  return { cleanRows: currentClean, excludedRows: currentExcluded, newLogEntries, reconciliation };
}

export function matchRecipeToHeaders(
  ruleTypes: CleaningActionType[],
  availableFixes: SuggestedFix[],
): SuggestedFix[] {
  const set = new Set(ruleTypes);
  return availableFixes.filter((f) => f.status === 'pending' && set.has(f.type));
}
