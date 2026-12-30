/**
 * Safe spreadsheet escaping and expression parsing helpers.
 * Never uses eval(), new Function(), or shell execution.
 */

const FORMULA_TRIGGER_CHARS = new Set(['=', '+', '@', '\t', '\r']);

/**
 * Iterative min/max helper safe for very large arrays (never throws RangeError
 * from spreading 100k+ items into Math.min(...arr) / Math.max(...arr)).
 */
export function arrayMinMax(values: number[]): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  let found = false;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    found = true;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return found ? { min, max } : null;
}

/**
 * Checks whether a raw string represents a genuine finite numeric literal,
 * including negative numbers like "-42.50" or "-100".
 */
export function isPlainNumericLiteral(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;
  // Preserve leading-zero identifiers like "00123" as text, not plain numeric literals
  if (/^-?0\d+$/.test(trimmed)) return false;
  return /^-?\d+(\.\d+)?$/.test(trimmed);
}

/**
 * Prevents spreadsheet formula injection (CSV/Excel DDE) while preserving real
 * negative numbers and regular text intact.
 */
export function sanitizeCellForExport(value: string | number | null | undefined): string | number {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  const str = String(value);
  if (str === '') return '';
  if (isPlainNumericLiteral(str)) {
    return Number(str.trim());
  }
  const firstChar = str[0];
  if (FORMULA_TRIGGER_CHARS.has(firstChar) || firstChar === '-') {
    return `'${str}`;
  }
  return str;
}

/**
 * Always returns a safely prefixed string for CSV export or text-only columns
 * (such as IDs, phone numbers, account codes, or leading-zero strings).
 */
export function sanitizeTextCellForExport(value: string | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str === '') return '';
  const firstChar = str[0];
  if (FORMULA_TRIGGER_CHARS.has(firstChar) || firstChar === '-') {
    return `'${str}`;
  }
  return str;
}

/**
 * Strips path separators, control characters, and script-like tokens from filenames.
 */
export function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'spreadsheet';
  return cleaned.length > 180 ? cleaned.slice(0, 180) : cleaned;
}

/**
 * Sanitizes Excel sheet tab names (max 31 chars, removes forbidden characters).
 */
export function sanitizeSheetName(name: string): string {
  const cleaned = name
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/[\u0000-\u001F]/g, '')
    .trim();
  if (!cleaned) return 'Sheet1';
  return cleaned.slice(0, 31);
}

/**
 * Converts a 0-based column index to Excel column letters (0 -> A, 25 -> Z, 26 -> AA).
 */
export function columnIndexToLetter(index: number): string {
  let n = index + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

/**
 * Safe recursive-descent arithmetic expression evaluator for calculated columns
 * and Goal Seek. Supports: numbers, [Column Name] references, +, -, *, /, ^,
 * parentheses, and safe functions: ABS, ROUND, MIN, MAX, IF_POS.
 */
export interface FormulaEvaluationResult {
  value: number | null;
  error: string | null;
}

const SAFE_FUNCTIONS = new Set([
  'ABS',
  'ROUND',
  'MIN',
  'MAX',
  'SUM',
  'AVG',
  'AVERAGE',
  'SQRT',
  'FLOOR',
  'CEIL',
  'LOG',
  'LN',
  'POW',
  'EXP',
  'PCT_CHANGE',
  'MARGIN',
]);

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' }
  | { type: 'ident'; value: string };

export function extractFormulaColumns(formula: string): string[] {
  const cols: string[] = [];
  const regex = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(formula)) !== null) {
    const col = match[1].trim();
    if (col && !cols.includes(col)) cols.push(col);
  }
  return cols;
}

const FORMULA_MISSING_TOKENS = new Set([
  'n/a',
  'na',
  'null',
  'none',
  '-',
  '--',
  'nil',
  'missing',
  'tbd',
  'nan',
]);

const PREFIX_CURRENCY_RE =
  /^(CA\$|A\$|S\$|MX\$|R\$|GH₵|KSh|FCFA|XAF|XOF|CFA|USD|EUR|GBP|CAD|AUD|NGN|GHS|KES|ZAR|CHF|INR|CNY|JPY|AED|BRL|MXN|SGD|KRW|[$€£¥₦₹₩])\s*/i;
const SUFFIX_CURRENCY_RE =
  /\s*(FCFA|XAF|XOF|CFA|USD|EUR|GBP|CAD|AUD|NGN|GHS|KES|ZAR|CHF|INR|CNY|JPY|AED|BRL|MXN|SGD|KRW|GH₵|KSh|[$€£¥₦₹₩])$/i;
const SPACE_THOUSANDS_RE = /^-?\d{1,3}( \d{3})+(\.\d+)?$/;
const TRAILING_UNITS_RE =
  /\s+(min|mins|minute|minutes|sec|secs|second|seconds|hr|hrs|hour|hours|day|days|wk|wks|week|weeks|mo|mos|month|months|yr|yrs|year|years|season|seasons|episode|episodes|kg|kgs|g|mg|lb|lbs|oz|km|mi|m|cm|mm|ft|sqft|pts|points|pt|stars|star|units|unit|items|item|pcs|pc|%|percent)\.?$/i;
const KM_SUFFIX_RE = /^(-?\d+(?:\.\d+)?)\s*([km])$/i;
const PLAIN_NUMBER_RE = /^-?\d+(\.\d+)?$/;

function tryParsePlainAsciiNumber(trimmed: string): number | null | undefined {
  const len = trimmed.length;
  if (len === 0) return null;
  let i = 0;
  if (trimmed.charCodeAt(0) === 45 /* '-' */) {
    if (len === 1) return undefined;
    i = 1;
  }
  let digitsBeforeDot = 0;
  let sawDot = false;
  let digitsAfterDot = 0;
  for (; i < len; i++) {
    const code = trimmed.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      if (sawDot) digitsAfterDot++;
      else digitsBeforeDot++;
    } else if (code === 46 /* '.' */) {
      if (sawDot || digitsBeforeDot === 0) return undefined;
      sawDot = true;
    } else {
      return undefined; // Contains currency, space, unit, comma, or letter -> use full parser
    }
  }
  if (digitsBeforeDot === 0 || (sawDot && digitsAfterDot === 0)) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseNumericValue(raw: string | undefined): number | null {
  if (raw === undefined || raw === null) return null;
  const str = typeof raw === 'string' ? raw : String(raw);
  if (str.length === 0) return null;

  const trimmed = str.indexOf('\u00A0') !== -1 ? str.replace(/\u00A0/g, ' ').trim() : str.trim();
  if (trimmed.length === 0) return null;

  // Ultra-fast path for plain numbers ("42", "123.45", "-9.5")
  const fast = tryParsePlainAsciiNumber(trimmed);
  if (fast !== undefined) return fast;

  if (trimmed.charCodeAt(0) === 35 /* '#' */) return null;
  if (trimmed.length <= 8 && FORMULA_MISSING_TOKENS.has(trimmed.toLowerCase())) return null;

  // Handle accounting negatives like (123.45) and leading minus signs before currency symbols (e.g. -$120, -FCFA 500)
  let negative = false;
  let body = trimmed.replace(/\u2212/g, '-');
  if (body.charCodeAt(0) === 40 && body.charCodeAt(body.length - 1) === 41) {
    negative = true;
    body = body.slice(1, -1).trim();
  }
  if (body.charCodeAt(0) === 45 /* '-' */) {
    negative = !negative;
    body = body.slice(1).trim();
  }

  // Strip common world currency symbols and codes (prefix or suffix)
  body = body.replace(PREFIX_CURRENCY_RE, '').replace(SUFFIX_CURRENCY_RE, '').trim();
  if (body.charCodeAt(0) === 45 /* '-' */) {
    negative = !negative;
    body = body.slice(1).trim();
  }

  // Handle space-separated thousands like "45 000" or "1 250 000.50"
  if (SPACE_THOUSANDS_RE.test(body)) {
    body = body.replace(/ /g, '');
  }

  if (body.indexOf(',') !== -1) body = body.replace(/,/g, '');
  if (body.endsWith('%')) body = body.slice(0, -1);
  body = body.trim();

  // Strip common trailing measurement units (e.g., "90 min", "2 Seasons", "14.5 kg")
  // without ever misparsing calendar dates or arbitrary text sentences.
  if (body.indexOf(' ') !== -1) {
    body = body.replace(TRAILING_UNITS_RE, '').trim();
  }

  // Handle k/m salary & financial shorthand like "45k" or "1.2M"
  let multiplier = 1;
  const suffixMatch = KM_SUFFIX_RE.exec(body);
  if (suffixMatch) {
    body = suffixMatch[1];
    multiplier = suffixMatch[2].toLowerCase() === 'm' ? 1_000_000 : 1_000;
  }

  if (!PLAIN_NUMBER_RE.test(body)) return null;
  const parsed = Number(body) * multiplier;
  if (!Number.isFinite(parsed)) return null;
  return negative ? -Math.abs(parsed) : parsed;
}

type CompiledToken = Token | { type: 'col'; colName: string };

function tokenizeWithCols(expr: string): CompiledToken[] {
  const tokens: CompiledToken[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '[') {
      const closeIdx = expr.indexOf(']', i + 1);
      if (closeIdx === -1) throw new Error('Unclosed "[" in column reference');
      const colName = expr.slice(i + 1, closeIdx).trim();
      if (!colName) throw new Error('Empty column reference "[]"');
      tokens.push({ type: 'col', colName });
      i = closeIdx + 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        numStr += expr[i++];
      }
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid number "${numStr}"`);
      }
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if ('+-*/^'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i++];
      }
      const upper = ident.toUpperCase();
      if (!SAFE_FUNCTIONS.has(upper)) {
        throw new Error(`Unsupported keyword "${ident}". Use [Column Name] for columns.`);
      }
      tokens.push({ type: 'ident', value: upper });
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in formula`);
  }
  return tokens;
}

/**
 * Compiles a safe formula string once so applying it across 100k+ rows avoids re-tokenizing.
 */
export function compileSafeFormula(
  formula: string,
): (rowValues: Record<string, string>, variableOverrides?: Record<string, number>) => FormulaEvaluationResult {
  const trimmed = formula.trim().replace(/^=/, '');
  if (!trimmed) return () => ({ value: null, error: 'Formula is empty' });
  if (trimmed.length > 300) return () => ({ value: null, error: 'Formula is too long (max 300 chars)' });

  let compiledTokens: CompiledToken[];
  try {
    compiledTokens = tokenizeWithCols(trimmed);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to parse formula';
    return () => ({ value: null, error: message });
  }

  return (rowValues, variableOverrides) => {
    try {
      const tokens = compiledTokens;
      let pos = 0;

      const peek = () => tokens[pos];
      const consume = () => tokens[pos++];

      const parseExpression = (): number => {
        let left = parseTerm();
        while (peek()?.type === 'op') {
          const opVal = (peek() as { value: string }).value;
          if (opVal !== '+' && opVal !== '-') break;
          consume();
          const right = parseTerm();
          left = opVal === '+' ? left + right : left - right;
        }
        return left;
      };

      const parseTerm = (): number => {
        let left = parsePower();
        while (peek()?.type === 'op') {
          const opVal = (peek() as { value: string }).value;
          if (opVal !== '*' && opVal !== '/') break;
          consume();
          const right = parsePower();
          if (opVal === '/') {
            if (right === 0) throw new Error('Division by zero');
            left = left / right;
          } else {
            left = left * right;
          }
        }
        return left;
      };

      const parsePower = (): number => {
        let base = parseUnary();
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
          consume();
          const exp = parsePower();
          base = Math.pow(base, exp);
        }
        return base;
      };

      const parseUnary = (): number => {
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
          consume();
          return -parseUnary();
        }
        if (peek()?.type === 'op' && (peek() as { value: string }).value === '+') {
          consume();
          return parseUnary();
        }
        return parsePrimary();
      };

      const parsePrimary = (): number => {
        const tok = peek();
        if (!tok) throw new Error('Unexpected end of formula');
        if (tok.type === 'num') {
          consume();
          return tok.value;
        }
        if (tok.type === 'col') {
          consume();
          const colName = tok.colName;
          if (variableOverrides && colName in variableOverrides) {
            const val = variableOverrides[colName];
            if (!Number.isFinite(val)) throw new Error(`Invalid override for "${colName}"`);
            return val;
          }
          if (!(colName in rowValues)) {
            throw new Error(`Column "${colName}" not found`);
          }
          const parsed = parseNumericValue(rowValues[colName]);
          if (parsed === null) {
            throw new Error(`Missing or non-numeric value in "${colName}"`);
          }
          return parsed;
        }
        if (tok.type === 'paren' && tok.value === '(') {
          consume();
          const val = parseExpression();
          if (peek()?.type !== 'paren' || (peek() as { value: string }).value !== ')') {
            throw new Error('Missing closing parenthesis');
          }
          consume();
          return val;
        }
        if (tok.type === 'ident') {
          const fn = (consume() as { value: string }).value;
          if (peek()?.type !== 'paren' || (peek() as { value: string }).value !== '(') {
            throw new Error(`Expected "(" after ${fn}`);
          }
          consume();
          const args: number[] = [];
          if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
            args.push(parseExpression());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseExpression());
            }
          }
          if (peek()?.type !== 'paren' || (peek() as { value: string }).value !== ')') {
            throw new Error(`Missing ")" after ${fn} arguments`);
          }
          consume();
          switch (fn) {
            case 'ABS':
              if (args.length !== 1) throw new Error('ABS expects 1 argument');
              return Math.abs(args[0]);
            case 'SQRT':
              if (args.length !== 1 || args[0] < 0) throw new Error('SQRT expects 1 non-negative number');
              return Math.sqrt(args[0]);
            case 'FLOOR':
              if (args.length !== 1) throw new Error('FLOOR expects 1 argument');
              return Math.floor(args[0]);
            case 'CEIL':
              if (args.length !== 1) throw new Error('CEIL expects 1 argument');
              return Math.ceil(args[0]);
            case 'ROUND': {
              if (args.length < 1 || args.length > 2) throw new Error('ROUND expects 1 or 2 arguments');
              const factor = Math.pow(10, args[1] ?? 0);
              return Math.round(args[0] * factor) / factor;
            }
            case 'MIN':
              if (args.length === 0) throw new Error('MIN expects at least 1 argument');
              return arrayMinMax(args)?.min ?? 0;
            case 'MAX':
              if (args.length === 0) throw new Error('MAX expects at least 1 argument');
              return arrayMinMax(args)?.max ?? 0;
            case 'SUM':
              if (args.length === 0) throw new Error('SUM expects at least 1 argument');
              return args.reduce((acc, v) => acc + v, 0);
            case 'AVG':
            case 'AVERAGE':
              if (args.length === 0) throw new Error(`${fn} expects at least 1 argument`);
              return args.reduce((acc, v) => acc + v, 0) / args.length;
            case 'LOG':
              if (args.length !== 1 || args[0] <= 0) throw new Error('LOG expects 1 positive number (> 0)');
              return Math.log10(args[0]);
            case 'LN':
              if (args.length !== 1 || args[0] <= 0) throw new Error('LN expects 1 positive number (> 0)');
              return Math.log(args[0]);
            case 'EXP':
              if (args.length !== 1) throw new Error('EXP expects 1 argument');
              return Math.exp(args[0]);
            case 'POW':
              if (args.length !== 2) throw new Error('POW expects 2 arguments: POW(base, exponent)');
              return Math.pow(args[0], args[1]);
            case 'PCT_CHANGE':
              if (args.length !== 2 || args[0] === 0) {
                throw new Error('PCT_CHANGE expects 2 numbers with non-zero starting value');
              }
              return ((args[1] - args[0]) / Math.abs(args[0])) * 100;
            case 'MARGIN':
              if (args.length !== 2 || args[0] === 0) {
                throw new Error('MARGIN expects Revenue and Cost with non-zero Revenue');
              }
              return ((args[0] - args[1]) / args[0]) * 100;
            default:
              throw new Error(`Unsupported function "${fn}"`);
          }
        }
        throw new Error('Invalid syntax in formula');
      };

      const result = parseExpression();
      if (pos < tokens.length) {
        throw new Error('Unexpected trailing token in formula');
      }
      if (!Number.isFinite(result)) {
        return { value: null, error: 'Formula produced a non-finite result' };
      }
      return { value: result, error: null };
    } catch (err) {
      return {
        value: null,
        error: err instanceof Error ? err.message : 'Unable to evaluate formula',
      };
    }
  };
}

export function evaluateSafeFormula(
  formula: string,
  rowValues: Record<string, string>,
  variableOverrides?: Record<string, number>,
): FormulaEvaluationResult {
  return compileSafeFormula(formula)(rowValues, variableOverrides);
}

/**
 * Generates a deterministic SHA-256 hex digest in both browser and Node runtimes.
 */
export async function computeSha256Hex(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
