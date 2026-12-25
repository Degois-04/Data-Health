import { ColumnProfile, ColumnType, DataIssue, DataRowRecord } from '../types/data';
import { generateExecutiveAdvice } from './analysisEngine';
import { MISSING_TOKENS } from './dataEngine';

export interface ColumnQualityMetric {
  column: string;
  mType: string;
  detectedType: ColumnType;
  isProtectedText: boolean;
  totalRows: number;
  validCount: number;
  emptyCount: number;
  errorCount: number;
  validPct: number;
  emptyPct: number;
  errorPct: number;
  uniqueCount: number;
}

export interface PowerQueryStep {
  id: string;
  name: string;
  mFunction: string;
  description: string;
  affectedColumns: string[];
  codeSnippet: string;
}

export interface ExcelFormulaTemplate {
  id: string;
  label: string;
  category: 'Aggregation' | 'Lookup' | 'Dynamic Array' | 'Error Guard';
  formula: string;
  purpose: string;
}

export interface DaxMeasureTemplate {
  id: string;
  name: string;
  dax: string;
  formatHint: string;
  purpose: string;
}

export interface PowerQueryBuildInput {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  appliedRuleTypes?: string[];
  healthScore?: number;
  reconciliationBalanced?: boolean;
}

function escapeMString(value: string): string {
  return value.replace(/"/g, '""');
}

function mapColumnTypeToM(profile: ColumnProfile): string {
  if (profile.isProtectedText || profile.type === 'id' || profile.type === 'phone' || profile.type === 'email') {
    return 'type text';
  }
  switch (profile.type) {
    case 'currency':
      return 'Currency.Type';
    case 'number':
      return 'type number';
    case 'date':
      return 'type date';
    case 'boolean':
      return 'type logical';
    default:
      return 'type text';
  }
}

function isExcelErrorValue(val: string): boolean {
  return /^#(DIV\/0!|N\/A|VALUE!|REF!|NAME\?|NUM!|NULL!)$/i.test(val.trim());
}

export function sanitizePowerQueryTableName(name: string): string {
  const cleaned = name
    .replace(/\.(xlsx|xls|csv)$/i, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .slice(0, 28);
  if (!cleaned) return 'CleanData';
  return /^[0-9]/.test(cleaned) ? `Data${cleaned}` : cleaned;
}

export function computeColumnQuality(
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  issues: DataIssue[] = [],
): ColumnQualityMetric[] {
  const total = rows.length;
  return profiles.map((p) => {
    let emptyCount = 0;
    let errorCount = 0;

    const colInvalidRows = new Set(
      issues
        .filter((i) => i.column === p.name && i.category === 'invalid')
        .map((i) => i.rowId),
    );

    for (const row of rows) {
      const raw = row.values[p.name] ?? '';
      if (MISSING_TOKENS.has(raw.trim().toLowerCase())) {
        emptyCount++;
      } else if (isExcelErrorValue(raw) || colInvalidRows.has(row.rowId)) {
        errorCount++;
      }
    }

    const validCount = Math.max(0, total - emptyCount - errorCount);
    const denom = Math.max(1, total);
    const validPct = Math.round((validCount / denom) * 100);
    const emptyPct = Math.round((emptyCount / denom) * 100);
    const errorPct = Math.max(0, 100 - validPct - emptyPct);

    return {
      column: p.name,
      mType: mapColumnTypeToM(p),
      detectedType: p.type,
      isProtectedText: p.isProtectedText,
      totalRows: total,
      validCount,
      emptyCount,
      errorCount,
      validPct,
      emptyPct,
      errorPct,
      uniqueCount: p.uniqueCount,
    };
  });
}

export function buildPowerQuerySteps(input: PowerQueryBuildInput): PowerQueryStep[] {
  const isCsv = /\.csv$/i.test(input.fileName);
  const textCols = input.profiles
    .filter((p) => p.type === 'text' || p.isProtectedText || p.type === 'email' || p.type === 'phone')
    .map((p) => p.name);
  const protectedCols = input.profiles.filter((p) => p.isProtectedText).map((p) => p.name);
  const idCol = input.profiles.find((p) => p.type === 'id')?.name ?? input.headers[0];
  const numericCols = input.profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);

  const safeFile = escapeMString(input.fileName);
  const safeSheet = escapeMString(input.sheetName || 'Sheet1');
  const typePairs = input.profiles
    .map((p) => `{"${escapeMString(p.name)}", ${mapColumnTypeToM(p)}}`)
    .join(', ');

  const steps: PowerQueryStep[] = [
    {
      id: 'source',
      name: 'Source',
      mFunction: isCsv ? 'Csv.Document' : 'Excel.Workbook',
      description: `Connect read-only to "${input.fileName}" without modifying the raw file on disk.`,
      affectedColumns: input.headers,
      codeSnippet: isCsv
        ? `Source = Csv.Document(File.Contents("${safeFile}"), [Delimiter=",", Encoding=65001, QuoteStyle=QuoteStyle.Csv])`
        : `Source = Excel.Workbook(File.Contents("${safeFile}"), null, true)`,
    },
    {
      id: 'navigation',
      name: isCsv ? 'Promoted Headers' : 'Navigation',
      mFunction: isCsv ? 'Table.PromoteHeaders' : 'Source{[Item=...]}[Data]',
      description: isCsv
        ? 'Promote row 1 to typed column headers.'
        : `Select the "${input.sheetName}" sheet cleanly and promote its header row.`,
      affectedColumns: input.headers,
      codeSnippet: isCsv
        ? `PromotedHeaders = Table.PromoteHeaders(Source, [PromoteAllScalars=true])`
        : `SheetTable = Source{[Item="${safeSheet}",Kind="Sheet"]}[Data],\n    PromotedHeaders = Table.PromoteHeaders(SheetTable, [PromoteAllScalars=true])`,
    },
    {
      id: 'types',
      name: 'Changed Type',
      mFunction: 'Table.TransformColumnTypes',
      description:
        protectedCols.length > 0
          ? `Assign strict data types while locking ${protectedCols.join(', ')} as text so leading zeros are never lost.`
          : 'Assign explicit column data types (text, number, currency, date, logical).',
      affectedColumns: input.headers,
      codeSnippet: `ChangedType = Table.TransformColumnTypes(PromotedHeaders, {${typePairs}}, "en-US")`,
    },
  ];

  if (textCols.length > 0) {
    const trimList = textCols.map((c) => `{"${escapeMString(c)}", Text.Trim, type text}`).join(', ');
    const cleanList = textCols.map((c) => `{"${escapeMString(c)}", Text.Clean, type text}`).join(', ');
    steps.push({
      id: 'trim',
      name: 'Trimmed Text',
      mFunction: 'Table.TransformColumns (Text.Trim)',
      description: 'Remove extra leading and trailing whitespace across text and ID columns.',
      affectedColumns: textCols,
      codeSnippet: `TrimmedText = Table.TransformColumns(ChangedType, {${trimList}})`,
    });
    steps.push({
      id: 'clean',
      name: 'Cleaned Characters',
      mFunction: 'Table.TransformColumns (Text.Clean)',
      description: 'Strip invisible line breaks and non-printable characters that break lookups.',
      affectedColumns: textCols,
      codeSnippet: `CleanedChars = Table.TransformColumns(TrimmedText, {${cleanList}})`,
    });
  }

  steps.push({
    id: 'nulls',
    name: 'Standardized Blanks',
    mFunction: 'Table.ReplaceValue',
    description: 'Normalize placeholder tokens ("N/A", "null", "NULL", "-") to true null so Excel math stays accurate.',
    affectedColumns: input.headers,
    codeSnippet: `StandardizedNulls = Table.ReplaceValue(${textCols.length > 0 ? 'CleanedChars' : 'ChangedType'}, each _, each if List.Contains({"N/A", "n/a", "NULL", "null", "-"}, _) then null else _, Replacer.ReplaceValue, {${input.headers.map((h) => `"${escapeMString(h)}"`).join(', ')}})`,
  });

  if (numericCols.length > 0) {
    const errPairs = numericCols.map((c) => `{"${escapeMString(c)}", null}`).join(', ');
    steps.push({
      id: 'errors',
      name: 'Replaced Errors',
      mFunction: 'Table.ReplaceErrorValues',
      description: 'Convert spreadsheet formula/type errors into null instead of crashing downstream PivotTables.',
      affectedColumns: numericCols,
      codeSnippet: `ReplacedErrors = Table.ReplaceErrorValues(StandardizedNulls, {${errPairs}})`,
    });
  }

  steps.push({
    id: 'filter_empty',
    name: 'Removed Blank Rows',
    mFunction: 'Table.SelectRows',
    description: 'Drop completely blank separator rows before loading into the Excel Data Model.',
    affectedColumns: input.headers,
    codeSnippet: `FilteredRows = Table.SelectRows(${numericCols.length > 0 ? 'ReplacedErrors' : 'StandardizedNulls'}, each not List.IsEmpty(List.RemoveMatchingItems(Record.FieldValues(_), {"", null})))`,
  });

  if (idCol) {
    steps.push({
      id: 'dedup',
      name: 'Removed Duplicates',
      mFunction: 'Table.Distinct',
      description: `Optional approved deduplication key on "${idCol}" (comment out if keeping duplicate history).`,
      affectedColumns: [idCol],
      codeSnippet: `RemovedDuplicates = Table.Distinct(FilteredRows, {"${escapeMString(idCol)}"})`,
    });
  }

  return steps;
}

export function generatePowerQueryM(input: PowerQueryBuildInput): string {
  const steps = buildPowerQuerySteps(input);
  const lastVarMatch = steps[steps.length - 1]?.codeSnippet.match(/^([A-Za-z0-9_]+)\s*=/);
  const resultVar = lastVarMatch ? lastVarMatch[1] : 'FilteredRows';

  const bodyLines = steps.map((step, idx) => {
    const comma = idx < steps.length - 1 ? ',' : '';
    const comment = `    // Step ${idx + 1}: ${step.description}`;
    return `${comment}\n    ${step.codeSnippet}${comma}`;
  });

  return [
    `// Data Health — Generated Power Query M Pipeline`,
    `// Source file: ${input.fileName}`,
    `// Sheet: ${input.sheetName}`,
    `// Generated: ${new Date().toISOString().slice(0, 10)}`,
    `// Usage: Excel > Data > Get Data > From Other Sources > Blank Query > Advanced Editor`,
    `let`,
    ...bodyLines,
    `in`,
    `    ${resultVar}`,
  ].join('\n');
}

export function generateExcelFormulaTemplates(
  headers: string[],
  profiles: ColumnProfile[],
  rawTableName = 'CleanData',
): ExcelFormulaTemplate[] {
  const tbl = sanitizePowerQueryTableName(rawTableName);
  const numericCols = profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);
  const textCols = profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 25).map((p) => p.name);
  const idCol = profiles.find((p) => p.type === 'id')?.name ?? headers[0] ?? 'ID';

  const valCol = numericCols.find((c) => /revenue|sales|total|amount|handle|cost/i.test(c)) ?? numericCols[0] ?? headers[headers.length - 1] ?? 'Value';
  const catCol = textCols.find((c) => /department|region|category|team|topic/i.test(c)) ?? textCols[0] ?? headers[1] ?? 'Category';
  const secondCat = textCols.find((c) => c !== catCol) ?? textCols[0] ?? catCol;
  const lookupReturn = valCol !== idCol ? valCol : headers[1] ?? headers[0] ?? 'Value';

  return [
    {
      id: 'sumifs',
      label: 'SUMIFS',
      category: 'Aggregation',
      formula: `=SUMIFS(${tbl}[${valCol}], ${tbl}[${catCol}], A2)`,
      purpose: `Sum "${valCol}" for each "${catCol}" listed in cell A2.`,
    },
    {
      id: 'averageifs',
      label: 'AVERAGEIFS',
      category: 'Aggregation',
      formula: `=AVERAGEIFS(${tbl}[${valCol}], ${tbl}[${catCol}], A2)`,
      purpose: `Calculate the conditional mean of "${valCol}" per "${catCol}".`,
    },
    {
      id: 'countifs',
      label: 'COUNTIFS',
      category: 'Aggregation',
      formula: `=COUNTIFS(${tbl}[${catCol}], A2, ${tbl}[${secondCat}], B2)`,
      purpose: `Count records matching both "${catCol}" (A2) and "${secondCat}" (B2).`,
    },
    {
      id: 'xlookup',
      label: 'XLOOKUP',
      category: 'Lookup',
      formula: `=XLOOKUP(A2, ${tbl}[${idCol}], ${tbl}[${lookupReturn}], "Not found", 0)`,
      purpose: `Exact-match lookup returning "${lookupReturn}" by "${idCol}" without breaking when columns move.`,
    },
    {
      id: 'unique_sort',
      label: 'SORT + UNIQUE',
      category: 'Dynamic Array',
      formula: `=SORT(UNIQUE(${tbl}[${catCol}]))`,
      purpose: `Generate a dynamic sorted list of unique "${catCol}" values for dashboard slicers or KPI tables.`,
    },
    {
      id: 'filter',
      label: 'FILTER',
      category: 'Dynamic Array',
      formula: `=FILTER(${tbl}, ${tbl}[${catCol}]=A2, "No matching rows")`,
      purpose: `Extract a live dynamic subset of rows matching the selected "${catCol}".`,
    },
    {
      id: 'iferror',
      label: 'IFERROR',
      category: 'Error Guard',
      formula: `=IFERROR(SUMIFS(${tbl}[${valCol}], ${tbl}[${catCol}], A2) / SUM(${tbl}[${valCol}]), 0)`,
      purpose: `Safely calculate share-of-total percentage without showing #DIV/0! on empty categories.`,
    },
  ];
}

export function generateDaxMeasures(
  headers: string[],
  profiles: ColumnProfile[],
  rawTableName = 'CleanData',
): DaxMeasureTemplate[] {
  const tbl = sanitizePowerQueryTableName(rawTableName);
  const numericCols = profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);
  const textCols = profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 25).map((p) => p.name);
  const dateCol = profiles.find((p) => p.type === 'date')?.name;
  const valCol = numericCols.find((c) => /revenue|sales|total|amount|handle|csat/i.test(c)) ?? numericCols[0];
  const catCol = textCols.find((c) => /department|region|category|team/i.test(c)) ?? textCols[0];
  const slaCol = headers.find((h) => /sla/i.test(h));
  const resolvedCol = headers.find((h) => /resolved|status|closed/i.test(h));

  const measures: DaxMeasureTemplate[] = [
    {
      id: 'row_count',
      name: 'Total Records',
      dax: `Total Records := COUNTROWS('${tbl}')`,
      formatHint: '#,##0',
      purpose: 'Counts all cleaned rows loaded into the Excel Data Model (Power Pivot).',
    },
  ];

  if (valCol) {
    measures.push(
      {
        id: 'total_val',
        name: `Total ${valCol}`,
        dax: `Total ${valCol} := SUM('${tbl}'[${valCol}])`,
        formatHint: '#,##0.00',
        purpose: `Primary additive KPI summing "${valCol}" across active slicer filters.`,
      },
      {
        id: 'avg_val',
        name: `Average ${valCol}`,
        dax: `Average ${valCol} := AVERAGE('${tbl}'[${valCol}])`,
        formatHint: '#,##0.00',
        purpose: `Computes dynamic average "${valCol}" inside any PivotTable breakdown.`,
      },
    );
  }

  if (catCol && valCol) {
    measures.push({
      id: 'share_pct',
      name: `% Share of ${valCol}`,
      dax: `% Share of ${valCol} := DIVIDE([Total ${valCol}], CALCULATE([Total ${valCol}], ALL('${tbl}'[${catCol}])), 0)`,
      formatHint: '0.0%',
      purpose: `Shows each "${catCol}" segment's contribution relative to the overall total.`,
    });
  }

  if (slaCol) {
    measures.push({
      id: 'sla_rate',
      name: 'SLA Compliance %',
      dax: `SLA Compliance % := DIVIDE(CALCULATE(COUNTROWS('${tbl}'), '${tbl}'[${slaCol}] = "Yes"), COUNTROWS('${tbl}'), 0)`,
      formatHint: '0.0%',
      purpose: `Tracks the share of calls or tickets meeting the target SLA.`,
    });
  }

  if (resolvedCol) {
    measures.push({
      id: 'res_rate',
      name: 'Resolution Rate %',
      dax: `Resolution Rate % := DIVIDE(CALCULATE(COUNTROWS('${tbl}'), '${tbl}'[${resolvedCol}] = "Yes"), COUNTROWS('${tbl}'), 0)`,
      formatHint: '0.0%',
      purpose: `Measures first-contact or overall resolution efficiency.`,
    });
  }

  if (dateCol && valCol) {
    measures.push({
      id: 'mom_growth',
      name: 'MoM Change %',
      dax: `MoM Change % := VAR Prev = CALCULATE([Total ${valCol}], PREVIOUSMONTH('${tbl}'[${dateCol}])) RETURN DIVIDE([Total ${valCol}] - Prev, Prev, BLANK())`,
      formatHint: '+0.0%;-0.0%;0.0%',
      purpose: `Time-intelligence variance comparing current month to prior month.`,
    });
  }

  return measures;
}

export function generatePortfolioBriefMarkdown(input: PowerQueryBuildInput): string {
  const healthScore = input.healthScore ?? 92;
  const balanced = input.reconciliationBalanced ?? true;
  const executive = generateExecutiveAdvice(
    input.rows,
    input.profiles,
    input.issues,
    healthScore,
    balanced,
  );
  const steps = buildPowerQuerySteps(input);
  const formulas = generateExcelFormulaTemplates(input.headers, input.profiles, input.sheetName);
  const dax = generateDaxMeasures(input.headers, input.profiles, input.sheetName);
  const numericCols = input.profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);
  const catCols = input.profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 20).map((p) => p.name);

  return [
    `# Data Analysis Portfolio Case Study — ${input.fileName.replace(/\.(xlsx|xls|csv)$/i, '')}`,
    ``,
    `> Built with **Data Health** following the end-to-end Excel analytics workflow (Raw Source → Power Query → Formulas & DAX → PivotTables & Dashboard → Executive Brief).`,
    ``,
    `## 1. Business Question & Scope`,
    `- **Source file:** \`${input.fileName}\` (Sheet: \`${input.sheetName}\`)`,
    `- **Dataset size:** ${input.rows.length} clean active rows × ${input.headers.length} columns`,
    `- **Primary metrics:** ${numericCols.join(', ') || 'See column summary'}`,
    `- **Key segments:** ${catCols.join(', ') || 'Unsegmented'}`,
    `- **Data Health Score:** ${healthScore} / 100`,
    ``,
    `## 2. Power Query Data Preparation Pipeline`,
    ...steps.map((s, idx) => `${idx + 1}. **${s.name}** (\`${s.mFunction}\`) — ${s.description}`),
    ``,
    `## 3. Excel Formulas & Power Pivot DAX Measures`,
    `### Core Excel Formulas`,
    ...formulas.slice(0, 5).map((f) => `- **${f.label}:** \`${f.formula}\` — ${f.purpose}`),
    ``,
    `### DAX Measures (Data Model)`,
    ...dax.map((d) => `- \`${d.dax}\``),
    ``,
    `## 4. Key Findings`,
    ...executive.statements.map((s) => `- ${s}`),
    ``,
    `## 5. Recommendations & Action Plan`,
    ...executive.advice.map((a) => `- **${a.heading}:** ${a.detail}`),
    ``,
    `### 30 / 60 / 90-Day Roadmap`,
    ...executive.actionPlan.map((p) => `- **${p.priority}:** ${p.action} *(Impact: ${p.expectedImpact})*`),
    ``,
    `## 6. Quality Checklist Sign-Off`,
    ...executive.checklistStatus.map((c) => `- [${c.status === 'Pass' ? 'x' : ' '}] **${c.label}** — ${c.note}`),
  ].join('\n');
}
