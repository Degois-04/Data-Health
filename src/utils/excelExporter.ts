import type { Worksheet } from 'exceljs';
import { ColumnProfile } from '../types/data';
import {
  buildAnalysisReportArtifact,
  AnalysisReportArtifact,
} from './reportArtifact';
import { isAdditiveMeasureRole, parseDateInfo } from './dataEngine';
import {
  columnIndexToLetter,
  parseNumericValue,
  sanitizeCellForExport,
  sanitizeSheetName,
  sanitizeTextCellForExport,
} from './formulaSafety';
import type { ExportBundleInput } from './exporters';

const EXCEL_MAX_DATA_ROWS = 1048570;
const EXCEL_TABLE_ROW_LIMIT = 100000;
const RICH_STYLE_ROW_LIMIT = 8000;
const RICH_STYLE_CELL_LIMIT = 120000;
const EXPORT_YIELD_CHUNK = 5000;

function yieldExportLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function toExcelNativeValue(
  raw: string,
  profile: ColumnProfile | undefined,
): string | number | Date {
  if (!profile) return sanitizeCellForExport(raw);
  if (
    profile.isProtectedText ||
    profile.role === 'id' ||
    profile.type === 'email' ||
    profile.type === 'phone'
  ) {
    return sanitizeTextCellForExport(raw);
  }
  if (profile.type === 'date') {
    const info = parseDateInfo(raw);
    if (info.valid && info.iso) {
      const [y, m, d] = info.iso.split('-').map(Number);
      return new Date(Date.UTC(y, m - 1, d));
    }
    return sanitizeTextCellForExport(raw);
  }
  if (
    profile.type === 'currency' ||
    profile.type === 'number' ||
    profile.role === 'measure' ||
    profile.role === 'score' ||
    profile.role === 'year'
  ) {
    const num = parseNumericValue(raw);
    if (num !== null) return num;
    return sanitizeTextCellForExport(raw);
  }
  return sanitizeTextCellForExport(raw);
}

// Family tab colors (ARGB hex)
const TAB_COLORS = {
  META: 'FFCBD5E1',     // Light grey
  OUTPUT: 'FFD97706',   // Gold / Amber
  ANALYSIS: 'FF2563EB', // Blue
  CLEAN: 'FF047857',    // Dark emerald green
  INPUT: 'FF475569',    // Slate grey
};

const FILLS = {
  header: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF065F46' } },
  subHeader: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF047857' } },
  zebra: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF0FDF4' } },
  white: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFFFFF' } },
  greenSoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDCFCE7' } },
  redSoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEE2E2' } },
  orangeSoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFEDD5' } },
  yellowSoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEF3C7' } },
  blueSoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDBEAFE' } },
  greySoft: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF1F5F9' } },
};

const THIN_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
};

const FONT_NAME = 'Calibri';
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' }, name: FONT_NAME, size: 10 };
const TITLE_FONT = { bold: true, color: { argb: 'FF065F46' }, name: FONT_NAME, size: 15 };
const SECTION_FONT = { bold: true, color: { argb: 'FF047857' }, name: FONT_NAME, size: 11 };
const BODY_FONT = { name: FONT_NAME, size: 10, color: { argb: 'FF0F1F21' } };
const BOLD_FONT = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF0F1F21' } };
const MUTED_FONT = { name: FONT_NAME, size: 9, color: { argb: 'FF475569' } };
const LINK_FONT = { name: FONT_NAME, size: 10, bold: true, underline: true, color: { argb: 'FF047857' } };

function applyPrintSetup(ws: Worksheet, title: string, landscape = true) {
  ws.pageSetup = {
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    orientation: landscape ? 'landscape' : 'portrait',
    margins: { left: 0.4, right: 0.4, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
  };
  ws.headerFooter = {
    oddHeader: `&L${sanitizeTextCellForExport(title)}&RData Health Analysis Pack`,
    oddFooter: '&LCONFIDENTIAL — Internal Analytics Use&RPage &P of &N',
  };
}

function styleHeaderRow(
  ws: Worksheet,
  rowNumber: number,
  colCount: number,
  comments: string[] = [],
  withAutoFilter = true,
  freezeX = 0,
) {
  const row = ws.getRow(rowNumber);
  row.height = 28;
  for (let i = 1; i <= colCount; i++) {
    const cell = row.getCell(i);
    cell.fill = FILLS.header;
    cell.font = HEADER_FONT;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    if (comments[i - 1]) {
      cell.note = comments[i - 1];
    }
  }
  ws.views = [{ state: 'frozen', ySplit: rowNumber, xSplit: freezeX }];
  if (withAutoFilter && colCount > 0) {
    ws.autoFilter = {
      from: { row: rowNumber, column: 1 },
      to: { row: rowNumber, column: colCount },
    };
  }
}

function autoSizeColumns(
  ws: Worksheet,
  headers: string[],
  sampleRows: unknown[][],
  minW = 12,
  maxW = 46,
) {
  headers.forEach((h, idx) => {
    let maxLen = h.length + 4;
    for (const r of sampleRows.slice(0, 60)) {
      const len = String(r[idx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    ws.getColumn(idx + 1).width = Math.min(maxW, Math.max(minW, maxLen + 2));
  });
}

function writeNotApplicableBanner(ws: Worksheet, reason: string) {
  ws.getCell('A2').value = `Not applicable — ${reason}`;
  ws.getCell('A2').font = { ...BOLD_FONT, color: { argb: 'FF92400E' } };
  ws.getCell('A2').fill = FILLS.yellowSoft;
  ws.getCell('A2').border = THIN_BORDER;
  ws.getCell('A2').alignment = { vertical: 'middle', wrapText: true };
  ws.getRow(2).height = 26;
  ws.getColumn(1).width = 76;
}

function protectReadOnlySheet(ws: Worksheet, allowFilter = true) {
  void ws.protect('', {
    selectLockedCells: true,
    selectUnlockedCells: true,
    autoFilter: allowFilter,
    sort: false,
    formatCells: false,
    insertRows: false,
    deleteRows: false,
    insertColumns: false,
    deleteColumns: false,
  });
}

function safeTableRef(sheetName: string): string {
  return `'${sheetName.replace(/'/g, "''")}'`;
}

export async function generateFullExcelBlob(
  input: ExportBundleInput,
  charts: { title: string; dataUrl: string; explanation?: string }[],
  precomputedArtifact?: AnalysisReportArtifact,
): Promise<Blob> {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();

  const artifact =
    precomputedArtifact ??
    buildAnalysisReportArtifact({
      workbook: input.workbook,
      sheetName: input.sheetName,
      headers: input.headers,
      originalRows: input.originalRows,
      cleanRows: input.cleanRows,
      excludedRows: input.excludedRows,
      issues: input.issues,
      changeLog: input.changeLog,
      profiles: input.profiles,
      health: input.health,
      reconciliation: input.reconciliation,
      insights: input.insights,
      activeFiltersSummary: input.activeFiltersSummary,
      domainKpis: input.domainKpis,
      businessContextOverride: input.businessContextOverride,
      countryCode: input.countryCode,
    });

  // Document properties
  wb.title = `${artifact.workbookFileName} — Analysis Pack`;
  wb.subject = `${artifact.domain} Audited Data Analysis`;
  wb.creator = 'Data Health Analytics Platform';
  wb.company = 'Data Health Analytics Ltd.';
  wb.keywords = `data analysis, ${artifact.domain}, data quality, KPI, audit, statistics`;
  wb.category = 'Executive Data Analysis Pack';
  wb.created = new Date(artifact.generatedAtIso);
  wb.modified = new Date(artifact.generatedAtIso);

  const currency = artifact.currency;
  const profileMap = new Map(input.profiles.map((p) => [p.name, p]));
  const numFmtForCol = (colName: string) => {
    const p = profileMap.get(colName);
    if (!p) return '#,##0.00;(#,##0.00);"-"';
    if (p.type === 'currency') return currency.excelNumFmt;
    if (p.role === 'year') return '0';
    if (p.type === 'date') return 'yyyy-mm-dd';
    return '#,##0.00;[Red](#,##0.00);"-"';
  };

  // Track nav items for the Index sheet (built first, populated last)
  const navEntries: { sheet: string; family: string; desc: string; rows: number }[] = [];
  const registerNav = (sheet: string, family: string, desc: string, rows: number) => {
    navEntries.push({ sheet, family, desc, rows });
  };

  // Create sheets in strict analytical order across the 5 families:
  // META: Index, README
  // OUTPUT: KPI_Summary, Dashboard, Findings, Charts
  // ANALYSIS: Data_Dictionary, Data_Quality, Calculations, Descriptive_Stats, Distributions, Correlations, Segments, Outliers, Issues
  // CLEAN: Clean Data, Removed_Rows
  // META: Change_Log, Parameters, Glossary
  // INPUT: Raw_Data
  const indexWs = wb.addWorksheet(sanitizeSheetName('Index'), {
    properties: { tabColor: { argb: TAB_COLORS.META } },
    views: [{ showGridLines: false }],
  });
  const readmeWs = wb.addWorksheet(sanitizeSheetName('README'), {
    properties: { tabColor: { argb: TAB_COLORS.META } },
    views: [{ showGridLines: false }],
  });
  const kpiWs = wb.addWorksheet(sanitizeSheetName('KPI_Summary'), {
    properties: { tabColor: { argb: TAB_COLORS.OUTPUT } },
  });
  const dashWs = wb.addWorksheet(sanitizeSheetName('Dashboard'), {
    properties: { tabColor: { argb: TAB_COLORS.OUTPUT } },
    views: [{ showGridLines: false }],
  });
  const findingsWs = wb.addWorksheet(sanitizeSheetName('Findings'), {
    properties: { tabColor: { argb: TAB_COLORS.OUTPUT } },
  });
  const chartsWs = wb.addWorksheet(sanitizeSheetName('Charts'), {
    properties: { tabColor: { argb: TAB_COLORS.OUTPUT } },
    views: [{ showGridLines: false }],
  });
  const dictWs = wb.addWorksheet(sanitizeSheetName('Data_Dictionary'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const qualityWs = wb.addWorksheet(sanitizeSheetName('Data_Quality'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const calcWs = wb.addWorksheet(sanitizeSheetName('Calculations'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const statsWs = wb.addWorksheet(sanitizeSheetName('Descriptive_Stats'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const distWs = wb.addWorksheet(sanitizeSheetName('Distributions'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const corrWs = wb.addWorksheet(sanitizeSheetName('Correlations'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const segWs = wb.addWorksheet(sanitizeSheetName('Segments'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const outWs = wb.addWorksheet(sanitizeSheetName('Outliers'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });
  const issuesWs = wb.addWorksheet(sanitizeSheetName('Issues'), {
    properties: { tabColor: { argb: TAB_COLORS.ANALYSIS } },
  });

  // Clean Data (may chunk past 1M rows)
  const cleanChunks = Math.max(1, Math.ceil(input.cleanRows.length / EXCEL_MAX_DATA_ROWS));
  const cleanSheets: Worksheet[] = [];
  for (let ch = 0; ch < cleanChunks; ch++) {
    const tabName = cleanChunks === 1 ? 'Clean Data' : `Clean Data ${ch + 1}`;
    cleanSheets.push(
      wb.addWorksheet(sanitizeSheetName(tabName), {
        properties: { tabColor: { argb: TAB_COLORS.CLEAN } },
      }),
    );
  }
  const removedWs = wb.addWorksheet(sanitizeSheetName('Removed_Rows'), {
    properties: { tabColor: { argb: TAB_COLORS.CLEAN } },
  });
  const changeWs = wb.addWorksheet(sanitizeSheetName('Change_Log'), {
    properties: { tabColor: { argb: TAB_COLORS.META } },
  });
  const paramsWs = wb.addWorksheet(sanitizeSheetName('Parameters'), {
    properties: { tabColor: { argb: TAB_COLORS.INPUT } },
  });
  const glossaryWs = wb.addWorksheet(sanitizeSheetName('Glossary'), {
    properties: { tabColor: { argb: TAB_COLORS.META } },
  });
  const rawWs = wb.addWorksheet(sanitizeSheetName('Raw_Data'), {
    properties: { tabColor: { argb: TAB_COLORS.INPUT } },
  });

  const lastCleanDataRow = Math.max(2, input.cleanRows.length + 1);
  const titleLabel = `${artifact.domain} — ${artifact.workbookFileName}`;

  // =========================================================================
  // README (Metadata, SHA-256, Colour Legend, How to Refresh)
  // =========================================================================
  applyPrintSetup(readmeWs, titleLabel, false);
  readmeWs.getColumn(1).width = 26;
  readmeWs.getColumn(2).width = 64;
  readmeWs.getColumn(3).width = 28;
  readmeWs.mergeCells('A1:C1');
  const rmTitle = readmeWs.getCell('A1');
  rmTitle.value = sanitizeTextCellForExport(`Data Health Analysis Pack — ${artifact.workbookFileName}`);
  rmTitle.font = { name: FONT_NAME, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  rmTitle.fill = FILLS.header;
  rmTitle.alignment = { vertical: 'middle', horizontal: 'left' };
  readmeWs.getRow(1).height = 32;

  const metaRows: [string, string][] = [
    ['Dataset / Source File', artifact.workbookFileName],
    ['Worksheet Analysed', artifact.sheetName],
    ['Detected Domain', artifact.domain],
    ['File SHA-256 Fingerprint', artifact.sha256],
    ['Period Covered', artifact.periodCovered],
    ['Original Rows / Columns', `${artifact.rowCountOriginal.toLocaleString()} rows × ${artifact.columnCount} columns`],
    ['Clean Rows / Removed Rows', `${artifact.rowCountClean.toLocaleString()} clean + ${artifact.rowCountRemoved.toLocaleString()} removed (Balanced: ${artifact.reconciliation.balanced ? 'YES' : 'CHECK'})`],
    ['Overall Quality Score', `${artifact.overallQualityScore} / 100 (${artifact.qualityFormula})`],
    ['Country / Currency', `${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode} ${currency.symbol})` : ''}`],
    ['Active Filters Applied', artifact.activeFiltersSummary],
    ['Generated Timestamp (UTC)', artifact.generatedAtIso],
    ['Tool & Version', `${artifact.toolName} v${artifact.toolVersion}`],
    ['Confidentiality Label', artifact.confidentiality],
    ['Contact', 'support@datahealth.example'],
    ['How to Refresh', 'Re-upload the updated source file in Data Health, review suggested fixes, and re-export. All live Excel formulas recalculate automatically on open (Ctrl+Alt+F9).'],
  ];
  metaRows.forEach(([k, v], i) => {
    const r = readmeWs.getRow(3 + i);
    r.height = 20;
    r.getCell(1).value = k;
    r.getCell(1).font = BOLD_FONT;
    r.getCell(1).fill = FILLS.greySoft;
    r.getCell(1).border = THIN_BORDER;
    readmeWs.mergeCells(3 + i, 2, 3 + i, 3);
    r.getCell(2).value = sanitizeTextCellForExport(v);
    r.getCell(2).font = BODY_FONT;
    r.getCell(2).border = THIN_BORDER;
    r.getCell(2).alignment = { wrapText: true, vertical: 'middle' };
  });

  const legStart = 3 + metaRows.length + 2;
  readmeWs.getCell(legStart, 1).value = 'Colour Legend (with Text Labels — never colour alone)';
  readmeWs.getCell(legStart, 1).font = SECTION_FONT;
  const legendRows: [string, string, keyof typeof FILLS][] = [
    ['RED — INVALID / CRITICAL', 'Invalid entry, formula error, or failing check requiring action', 'redSoft'],
    ['ORANGE — MISSING', 'Missing / blank value or column exceeding 20% missing (UNRELIABLE)', 'orangeSoft'],
    ['YELLOW — UNUSUAL / REVIEW', 'Outlier, warning, or item flagged for human review', 'yellowSoft'],
    ['GREEN — VALID / CLEAN', 'Clean verified record, passing check, or approved fill', 'greenSoft'],
    ['BLUE — USER-APPROVED FILL', 'Cell filled/standardized with explicit user consent', 'blueSoft'],
  ];
  legendRows.forEach(([label, meaning, fillKey], i) => {
    const r = readmeWs.getRow(legStart + 1 + i);
    r.height = 20;
    r.getCell(1).value = label;
    r.getCell(1).fill = FILLS[fillKey];
    r.getCell(1).font = BOLD_FONT;
    r.getCell(1).border = THIN_BORDER;
    readmeWs.mergeCells(legStart + 1 + i, 2, legStart + 1 + i, 3);
    r.getCell(2).value = meaning;
    r.getCell(2).font = BODY_FONT;
    r.getCell(2).border = THIN_BORDER;
  });

  const famStart = legStart + 1 + legendRows.length + 2;
  readmeWs.getCell(famStart, 1).value = 'Sheet Tab Family Colour Key';
  readmeWs.getCell(famStart, 1).font = SECTION_FONT;
  const famRows = [
    ['Light Grey Tabs (META)', 'Index, README, Change_Log, Glossary'],
    ['Gold Tabs (OUTPUT)', 'KPI_Summary, Dashboard, Findings, Charts'],
    ['Blue Tabs (ANALYSIS)', 'Data_Dictionary, Data_Quality, Calculations, Descriptive_Stats, Distributions, Correlations, Segments, Outliers, Issues'],
    ['Green Tabs (CLEAN)', 'Clean Data, Removed_Rows'],
    ['Dark Grey Tabs (INPUT)', 'Parameters, Raw_Data (protected read-only source copy)'],
  ];
  famRows.forEach(([f, list], i) => {
    const r = readmeWs.getRow(famStart + 1 + i);
    r.getCell(1).value = f;
    r.getCell(1).font = BOLD_FONT;
    r.getCell(1).border = THIN_BORDER;
    readmeWs.mergeCells(famStart + 1 + i, 2, famStart + 1 + i, 3);
    r.getCell(2).value = list;
    r.getCell(2).font = BODY_FONT;
    r.getCell(2).border = THIN_BORDER;
  });
  registerNav('README', 'META', 'Dataset overview, SHA-256 lock, colour legend, and refresh guide', metaRows.length);

  // =========================================================================
  // KPI_Summary (OUTPUT — Real Excel Table tbl_KPIs)
  // =========================================================================
  applyPrintSetup(kpiWs, titleLabel, true);
  const kpiHeaders = ['KPI', 'Value', 'Unit', 'Benchmark', 'Delta', 'Delta %', 'Direction', 'RAG Status', 'Target', 'Definition', 'Source'];
  const kpiRows = artifact.kpis.map((k) => [
    sanitizeTextCellForExport(k.kpi),
    sanitizeTextCellForExport(k.value),
    k.unit,
    k.benchmark,
    k.delta,
    k.deltaPct,
    k.direction,
    k.rag,
    k.target,
    sanitizeTextCellForExport(k.definition),
    k.source,
  ]);
  kpiWs.addTable({
    name: 'tbl_KPIs',
    ref: 'A1',
    headerRow: true,
    totalsRow: false,
    style: { theme: 'TableStyleMedium7', showRowStripes: true },
    columns: kpiHeaders.map((h) => ({ name: h, filterButton: true })),
    rows: kpiRows.length > 0 ? kpiRows : [['Not applicable', '—', '—', '—', '—', '—', 'Neutral', 'AMBER', '—', 'No KPIs computed', '—']],
  });
  styleHeaderRow(
    kpiWs,
    1,
    kpiHeaders.length,
    kpiHeaders.map((h) => `Metric column: ${h}`),
    false,
    1,
  );
  kpiRows.forEach((rowArr, i) => {
    const rag = String(rowArr[7]);
    const cell = kpiWs.getCell(i + 2, 8);
    cell.fill = rag === 'GREEN' ? FILLS.greenSoft : rag === 'RED' ? FILLS.redSoft : FILLS.yellowSoft;
    cell.font = { ...BOLD_FONT, color: { argb: rag === 'GREEN' ? 'FF065F46' : rag === 'RED' ? 'FF991B1B' : 'FF92400E' } };
  });
  kpiWs.addConditionalFormatting({
    ref: `H2:H${Math.max(2, kpiRows.length + 1)}`,
    rules: [
      { type: 'containsText', priority: 1, operator: 'containsText', text: 'GREEN', style: { fill: FILLS.greenSoft } },
      { type: 'containsText', priority: 2, operator: 'containsText', text: 'AMBER', style: { fill: FILLS.yellowSoft } },
      { type: 'containsText', priority: 3, operator: 'containsText', text: 'RED', style: { fill: FILLS.redSoft } },
    ],
  });
  autoSizeColumns(kpiWs, kpiHeaders, kpiRows, 12, 42);
  protectReadOnlySheet(kpiWs);
  registerNav('KPI_Summary', 'OUTPUT', 'KPI scorecard with benchmark, delta, direction, RAG status & target', kpiRows.length);

  // =========================================================================
  // Dashboard (OUTPUT — One-screen KPI cards, Top 3 findings, charts)
  // =========================================================================
  applyPrintSetup(dashWs, titleLabel, true);
  dashWs.getColumn(1).width = 3;
  dashWs.getColumn(2).width = 28;
  dashWs.getColumn(3).width = 24;
  dashWs.getColumn(4).width = 48;
  dashWs.getColumn(5).width = 18;
  for (let c = 6; c <= 14; c++) dashWs.getColumn(c).width = 11;

  dashWs.getCell('B2').value = sanitizeTextCellForExport(`${artifact.domain} Executive Dashboard — ${artifact.workbookFileName}`);
  dashWs.getCell('B2').font = TITLE_FONT;
  dashWs.getCell('B3').value = sanitizeTextCellForExport(
    `Period: ${artifact.periodCovered} · Currency: ${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode})` : ''} · Filters: ${artifact.activeFiltersSummary}`,
  );
  dashWs.getCell('B3').font = MUTED_FONT;

  const dashKpiHead = dashWs.getRow(5);
  ['KPI', 'Value', 'Definition', 'Records (N) / RAG'].forEach((h, i) => {
    const cell = dashKpiHead.getCell(i + 2);
    cell.value = h;
    cell.fill = FILLS.header;
    cell.font = HEADER_FONT;
    cell.border = THIN_BORDER;
  });
  dashKpiHead.height = 24;
  artifact.kpis.slice(0, 6).forEach((k, idx) => {
    const r = dashWs.getRow(6 + idx);
    r.height = 22;
    r.getCell(2).value = sanitizeTextCellForExport(k.kpi);
    r.getCell(3).value = sanitizeTextCellForExport(k.value);
    r.getCell(4).value = sanitizeTextCellForExport(k.definition);
    r.getCell(5).value = `${k.recordCount.toLocaleString()} / ${k.totalRows.toLocaleString()} [${k.rag}]`;
    [2, 3, 4, 5].forEach((c) => {
      const cell = r.getCell(c);
      cell.border = THIN_BORDER;
      cell.font = c === 3 ? BOLD_FONT : BODY_FONT;
      cell.alignment = { wrapText: true, vertical: 'middle' };
      if (idx % 2 === 1) cell.fill = FILLS.zebra;
    });
    r.getCell(5).fill = k.rag === 'GREEN' ? FILLS.greenSoft : k.rag === 'RED' ? FILLS.redSoft : FILLS.yellowSoft;
  });

  // Top 3 Key Findings directly on Dashboard
  const fStart = 6 + Math.min(6, artifact.kpis.length) + 2;
  dashWs.getCell(fStart, 2).value = 'Top 3 Key Findings';
  dashWs.getCell(fStart, 2).font = SECTION_FONT;
  artifact.findings.slice(0, 3).forEach((f, idx) => {
    const rowNum = fStart + 1 + idx;
    dashWs.getCell(rowNum, 2).value = `${idx + 1}. ${sanitizeTextCellForExport(f.finding)}`;
    dashWs.getCell(rowNum, 2).font = BOLD_FONT;
    dashWs.mergeCells(rowNum, 3, rowNum, 5);
    dashWs.getCell(rowNum, 3).value = sanitizeTextCellForExport(f.evidence);
    dashWs.getCell(rowNum, 3).font = BODY_FONT;
    dashWs.getCell(rowNum, 3).alignment = { wrapText: true, vertical: 'middle' };
    dashWs.getRow(rowNum).height = 28;
    [2, 3, 4, 5].forEach((c) => {
      dashWs.getCell(rowNum, c).border = THIN_BORDER;
      dashWs.getCell(rowNum, c).fill = idx % 2 === 1 ? FILLS.zebra : FILLS.white;
    });
  });

  const chartDashStart = fStart + 5;
  charts.slice(0, 4).forEach((chartItem, idx) => {
    const startRow = chartDashStart + idx * 22;
    const labelCell = dashWs.getCell(startRow, 2);
    labelCell.value = sanitizeTextCellForExport(`Figure ${idx + 1}: ${chartItem.title}`);
    labelCell.font = SECTION_FONT;
    if (chartItem.explanation) {
      dashWs.mergeCells(startRow + 1, 2, startRow + 1, 5);
      const expCell = dashWs.getCell(startRow + 1, 2);
      expCell.value = sanitizeTextCellForExport(`What this shows: ${chartItem.explanation}`);
      expCell.font = MUTED_FONT;
      expCell.alignment = { wrapText: true, vertical: 'top' };
      dashWs.getRow(startRow + 1).height = 34;
    }
    const rawBase64 = chartItem.dataUrl.replace(/^data:image\/png;base64,/, '');
    if (rawBase64) {
      const imageId = wb.addImage({ base64: rawBase64, extension: 'png' });
      dashWs.addImage(imageId, {
        tl: { col: 1, row: startRow + 2 },
        ext: { width: 720, height: 320 },
      });
    }
  });
  registerNav('Dashboard', 'OUTPUT', 'Executive dashboard with KPI cards, top 3 findings & key charts', Math.min(6, artifact.kpis.length));

  // =========================================================================
  // Findings (OUTPUT — Tied 1:1 with PDF, dropdowns for Impact & Effort)
  // =========================================================================
  applyPrintSetup(findingsWs, titleLabel, true);
  const fHeaders = ['#', 'Finding', 'Evidence (metric + value)', 'Likely Reason (Hypothesis)', 'Confidence', 'Impact', 'Recommendation', 'Effort', 'Owner', 'KPI to Track'];
  const fRows = artifact.findings.map((f) => [
    f.index,
    sanitizeTextCellForExport(f.finding),
    sanitizeTextCellForExport(f.evidence),
    sanitizeTextCellForExport(f.hypothesis),
    f.confidence,
    f.impact,
    sanitizeTextCellForExport(f.recommendation),
    f.effort,
    f.owner,
    sanitizeTextCellForExport(f.kpiToTrack),
  ]);
  if (fRows.length > 0) {
    findingsWs.addTable({
      name: 'tbl_Findings',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium7', showRowStripes: true },
      columns: fHeaders.map((h) => ({ name: h, filterButton: true })),
      rows: fRows,
    });
    styleHeaderRow(findingsWs, 1, fHeaders.length, fHeaders.map((h) => `Findings column: ${h}`), false, 1);
    for (let i = 0; i < fRows.length; i++) {
      const rowNum = i + 2;
      findingsWs.getRow(rowNum).height = 40;
      for (let c = 1; c <= fHeaders.length; c++) {
        findingsWs.getCell(rowNum, c).alignment = { wrapText: true, vertical: 'top' };
      }
      findingsWs.getCell(rowNum, 6).dataValidation = { type: 'list', allowBlank: false, formulae: ['"High,Medium,Low"'] };
      findingsWs.getCell(rowNum, 8).dataValidation = { type: 'list', allowBlank: false, formulae: ['"High,Medium,Low"'] };
      findingsWs.getCell(rowNum, 5).dataValidation = { type: 'list', allowBlank: false, formulae: ['"High,Medium,Low"'] };
    }
    autoSizeColumns(findingsWs, fHeaders, fRows, 12, 42);
  } else {
    findingsWs.addRow(fHeaders);
    styleHeaderRow(findingsWs, 1, fHeaders.length);
    writeNotApplicableBanner(findingsWs, 'No statistically notable findings could be generated from this dataset.');
  }
  registerNav('Findings', 'OUTPUT', 'Insights, hypotheses, prioritized actions (Impact/Effort dropdowns)', fRows.length);

  // =========================================================================
  // Charts (OUTPUT — Embedded high-DPI chart snapshots + alt-text + source)
  // =========================================================================
  applyPrintSetup(chartsWs, titleLabel, true);
  chartsWs.getColumn(1).width = 3;
  chartsWs.getColumn(2).width = 96;
  chartsWs.getCell('B1').value = 'Visual Chart Gallery (Embedded High-DPI Charts with Source Notes & Alt Text)';
  chartsWs.getCell('B1').font = TITLE_FONT;
  chartsWs.getCell('B2').value = 'Note: Charts are embedded as high-DPI PNG images rendered directly from verified Distributions & Segments tables. To build interactive native Excel PivotCharts, click Clean Data → Insert → PivotTable (Alt+N+V).';
  chartsWs.getCell('B2').font = MUTED_FONT;
  if (charts.length === 0) {
    chartsWs.getCell('B4').value = 'Not applicable — no charts could be rendered for this dataset configuration.';
    chartsWs.getCell('B4').font = BOLD_FONT;
  } else {
    charts.forEach((c, idx) => {
      const r = 4 + idx * 23;
      chartsWs.getCell(r, 2).value = `Figure ${idx + 1}: ${sanitizeTextCellForExport(c.title)}  |  Source: Clean Data (${artifact.workbookFileName})`;
      chartsWs.getCell(r, 2).font = SECTION_FONT;
      const altText = `Alt Text: ${c.title}. ${c.explanation ?? 'Generated from verified dataset values.'}`;
      chartsWs.getCell(r + 1, 2).value = sanitizeTextCellForExport(altText);
      chartsWs.getCell(r + 1, 2).font = MUTED_FONT;
      chartsWs.getRow(r + 1).height = 28;
      const rawBase64 = c.dataUrl.replace(/^data:image\/png;base64,/, '');
      if (rawBase64) {
        const imageId = wb.addImage({ base64: rawBase64, extension: 'png' });
        chartsWs.addImage(imageId, {
          tl: { col: 1, row: r + 2 },
          ext: { width: 760, height: 340 },
        });
      }
    });
  }
  registerNav('Charts', 'OUTPUT', 'Chart gallery with Figure IDs, source notes, explanations & alt text', charts.length);

  // =========================================================================
  // Data_Dictionary (ANALYSIS — Real Excel Table tbl_DataDictionary)
  // =========================================================================
  applyPrintSetup(dictWs, titleLabel, true);
  const dHeaders = ['Column', 'Sheet', 'Position', 'Inferred Type', 'Role', 'Business Meaning', 'Non-Null %', 'Missing %', 'Distinct Count', 'Min', 'Max', 'Top 3 Values', 'Example', 'PII Flag', 'Additive SUM?', 'Notes'];
  const dRows = artifact.dictionary.map((d) => [
    sanitizeTextCellForExport(d.column),
    d.sheet,
    d.position,
    d.inferredType,
    d.role,
    sanitizeTextCellForExport(d.businessMeaning),
    d.nonNullPct / 100,
    d.missingPct / 100,
    d.distinctCount,
    d.min,
    d.max,
    sanitizeTextCellForExport(d.top3Values),
    sanitizeTextCellForExport(d.example),
    d.piiFlag,
    d.isAdditive ? 'Yes' : 'No',
    sanitizeTextCellForExport(d.notes),
  ]);
  if (dRows.length > 0) {
    dictWs.addTable({
      name: 'tbl_DataDictionary',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: dHeaders.map((h) => ({ name: h, filterButton: true })),
      rows: dRows,
    });
    styleHeaderRow(dictWs, 1, dHeaders.length, dHeaders.map((h) => `Schema field: ${h}`), false, 1);
    dictWs.getColumn(7).numFmt = '0.0%';
    dictWs.getColumn(8).numFmt = '0.0%';
    artifact.dictionary.forEach((d, idx) => {
      if (d.unreliable) {
        const cell = dictWs.getCell(idx + 2, 8);
        cell.fill = FILLS.orangeSoft;
        cell.font = { ...BOLD_FONT, color: { argb: 'FF9A3412' } };
      }
      if (d.piiFlag.startsWith('Yes')) {
        dictWs.getCell(idx + 2, 14).fill = FILLS.yellowSoft;
      }
    });
    autoSizeColumns(dictWs, dHeaders, dRows, 11, 38);
  }
  protectReadOnlySheet(dictWs);
  registerNav('Data_Dictionary', 'ANALYSIS', 'Column definitions, types, non-null %, distinct, min/max & PII flags', dRows.length);

  // =========================================================================
  // Data_Quality (ANALYSIS — Scorecard + 5 Sub-scores + Missingness + Dups)
  // =========================================================================
  applyPrintSetup(qualityWs, titleLabel, true);
  qualityWs.getCell('A1').value = `OVERALL DATA QUALITY SCORE: ${artifact.overallQualityScore} / 100`;
  qualityWs.getCell('A1').font = { name: FONT_NAME, size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  qualityWs.getCell('A1').fill = FILLS.header;
  qualityWs.getCell('B1').value = artifact.overallQualityScore;
  qualityWs.getCell('B1').numFmt = '0" / 100"';
  qualityWs.getCell('B1').font = { name: FONT_NAME, size: 14, bold: true, color: { argb: artifact.overallQualityScore >= 85 ? 'FF065F46' : artifact.overallQualityScore >= 65 ? 'FF92400E' : 'FF991B1B' } };
  qualityWs.getCell('B1').fill = artifact.overallQualityScore >= 85 ? FILLS.greenSoft : artifact.overallQualityScore >= 65 ? FILLS.yellowSoft : FILLS.redSoft;
  qualityWs.getRow(1).height = 30;
  qualityWs.addConditionalFormatting({
    ref: 'B1:B1',
    rules: [{ type: 'dataBar', priority: 1, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }] }],
  });

  qualityWs.getCell('A2').value = `Formula: ${artifact.qualityFormula}`;
  qualityWs.getCell('A2').font = MUTED_FONT;

  // Block A: 5 Quality Sub-Scores
  const subHeaders = ['Dimension', 'Score / 100', 'Weight', 'Status Label', 'Notes'];
  qualityWs.getRow(4).values = subHeaders;
  styleHeaderRow(qualityWs, 4, subHeaders.length, [], false);
  artifact.qualitySubScores.forEach((s, i) => {
    const r = qualityWs.getRow(5 + i);
    const statusLabel = s.score >= 85 ? 'GOOD' : s.score >= 65 ? 'REVIEW' : 'ACTION NEEDED';
    r.values = [s.dimension, s.score, s.weight, statusLabel, s.notes];
    r.getCell(2).numFmt = '0.0';
    r.getCell(3).numFmt = '0%';
    for (let c = 1; c <= 5; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = BODY_FONT;
    }
    r.getCell(4).fill = s.score >= 85 ? FILLS.greenSoft : s.score >= 65 ? FILLS.yellowSoft : FILLS.redSoft;
    r.getCell(4).font = BOLD_FONT;
  });

  // Block B: Per-column missingness & anomalies
  const bStart = 12;
  qualityWs.getCell(bStart - 1, 1).value = 'Column Missingness & Anomaly Breakdown (Columns >20% missing are flagged UNRELIABLE)';
  qualityWs.getCell(bStart - 1, 1).font = SECTION_FONT;
  const scHeaders = ['Column', 'Role', 'Blanks', 'Missing %', 'Unreliable (>20%)?', 'Invalid', 'Duplicates', 'Wrong Col', 'Multi-Val', 'Outliers'];
  qualityWs.getRow(bStart).values = scHeaders;
  for (let c = 1; c <= scHeaders.length; c++) {
    const cell = qualityWs.getCell(bStart, c);
    cell.fill = FILLS.subHeader;
    cell.font = HEADER_FONT;
    cell.border = THIN_BORDER;
  }
  artifact.scorecards.forEach((s, i) => {
    const d = artifact.dictionary.find((x) => x.column === s.column);
    const missPct = d ? d.missingPct / 100 : 0;
    const r = qualityWs.getRow(bStart + 1 + i);
    r.values = [
      sanitizeTextCellForExport(s.column),
      s.role,
      s.blankCount,
      missPct,
      d?.unreliable ? 'UNRELIABLE' : 'OK',
      s.invalidCount,
      s.duplicateCount,
      s.wrongColumnCount,
      s.multiValueCount,
      s.outlierCount,
    ];
    r.getCell(4).numFmt = '0.0%';
    for (let c = 1; c <= scHeaders.length; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = BODY_FONT;
    }
    if (d?.unreliable) {
      r.getCell(5).fill = FILLS.orangeSoft;
      r.getCell(5).font = { ...BOLD_FONT, color: { argb: 'FF9A3412' } };
    }
    if (s.invalidCount > 0) r.getCell(6).fill = FILLS.redSoft;
    if (s.outlierCount > 0) r.getCell(10).fill = FILLS.yellowSoft;
  });

  // Block C: Duplicate & Constant summary
  const cStart = bStart + artifact.scorecards.length + 3;
  qualityWs.getCell(cStart, 1).value = 'Summary: Duplicates, Constant Columns & Remediation';
  qualityWs.getCell(cStart, 1).font = SECTION_FONT;
  [
    ['Duplicate rows flagged', String(artifact.duplicateRowsCount)],
    ['Constant columns (no variance)', artifact.constantColumns.length > 0 ? artifact.constantColumns.join(', ') : 'None detected'],
    ['Columns >20% missing (UNRELIABLE)', artifact.unreliableColumns.length > 0 ? artifact.unreliableColumns.join(', ') : 'None detected'],
    ['Remediation — Approved changes applied', String(artifact.fixedIssuesCount)],
    ['Remediation — Open issues remaining', String(artifact.openIssuesCount)],
  ].forEach(([k, v], i) => {
    qualityWs.getCell(cStart + 1 + i, 1).value = k;
    qualityWs.getCell(cStart + 1 + i, 1).font = BOLD_FONT;
    qualityWs.getCell(cStart + 1 + i, 2).value = v;
    qualityWs.getCell(cStart + 1 + i, 2).font = BODY_FONT;
  });
  autoSizeColumns(qualityWs, scHeaders, artifact.scorecards.map((s) => [s.column, s.role, s.blankCount, '0%', 'OK', s.invalidCount, s.duplicateCount, s.wrongColumnCount, s.multiValueCount, s.outlierCount]), 12, 34);
  qualityWs.getColumn(1).width = 34;
  protectReadOnlySheet(qualityWs);
  registerNav('Data_Quality', 'ANALYSIS', 'Overall /100 quality score, 5 sub-scores, missingness & anomalies', artifact.scorecards.length);

  // =========================================================================
  // Calculations (ANALYSIS — Live Excel Formulas referencing 'Clean Data')
  // =========================================================================
  applyPrintSetup(calcWs, titleLabel, true);
  const calcHeaders = ['Column', 'Role', 'Valid Count (Excel)', 'Excluded / Missing', 'Sum (Excel Formula)', 'Average (Excel Formula)', 'Median', 'Min', 'Max', 'Analytical Note'];
  calcWs.addRow(calcHeaders);
  styleHeaderRow(calcWs, 1, calcHeaders.length, calcHeaders.map((h) => `Live calculation: ${h}`));
  const numericOrScoreStats = artifact.numericStats;
  numericOrScoreStats.forEach((s, rIdx) => {
    const colIdxInClean = input.headers.indexOf(s.column) + 2;
    const colLetter = columnIndexToLetter(colIdxInClean);
    const rangeRef = `${safeTableRef('Clean Data')}!${colLetter}2:${colLetter}${lastCleanDataRow}`;
    const row = calcWs.addRow([
      sanitizeTextCellForExport(s.column),
      s.role,
      cleanChunks === 1 ? { formula: `COUNT(${rangeRef})`, result: s.n } : s.n,
      s.missing,
      !s.isAdditive
        ? `N/A (${s.role} role — never summed)`
        : cleanChunks === 1 && s.sum !== null
          ? { formula: `SUM(${rangeRef})`, result: s.sum }
          : s.sum ?? '',
      cleanChunks === 1 ? { formula: `AVERAGE(${rangeRef})`, result: s.mean } : s.mean,
      s.median,
      s.min,
      s.max,
      s.isAdditive ? 'Additive measure OK (live Excel formula)' : `Non-additive ${s.role}: SUM blocked; Mean/Median/Min/Max only`,
    ]);
    row.font = BODY_FONT;
    row.height = 22;
    const colFmt = numFmtForCol(s.column);
    for (let c = 1; c <= calcHeaders.length; c++) {
      row.getCell(c).border = THIN_BORDER;
      if (rIdx % 2 === 1) row.getCell(c).fill = FILLS.zebra;
    }
    row.getCell(1).font = BOLD_FONT;
    if (s.isAdditive) row.getCell(5).numFmt = colFmt;
    else row.getCell(5).font = MUTED_FONT;
    row.getCell(6).numFmt = colFmt;
    row.getCell(7).numFmt = colFmt;
    row.getCell(8).numFmt = colFmt;
    row.getCell(9).numFmt = colFmt;
  });
  if (numericOrScoreStats.length === 0) {
    writeNotApplicableBanner(calcWs, 'No numeric measure or score columns found for live formula aggregation.');
  }
  autoSizeColumns(calcWs, calcHeaders, numericOrScoreStats.map((s) => [s.column, s.role, s.n, s.missing, 0, 0, 0, 0, 0, 'OK']), 13, 40);
  protectReadOnlySheet(calcWs);
  registerNav('Calculations', 'ANALYSIS', 'Live Excel COUNT/SUM/AVERAGE formulas with non-additive protection', numericOrScoreStats.length);

  // =========================================================================
  // Descriptive_Stats (ANALYSIS — Real Excel Table tbl_Stats)
  // =========================================================================
  applyPrintSetup(statsWs, titleLabel, true);
  const stHeaders = ['Column', 'n', 'Missing', 'Mean', 'Median', 'Mode', 'Std', 'Var', 'Min', 'P5', 'P25', 'P50', 'P75', 'P95', 'Max', 'IQR', 'Skew', 'Kurtosis', 'CV (%)'];
  const stRows = artifact.numericStats.map((s) => [
    sanitizeTextCellForExport(s.column),
    s.n,
    s.missing,
    s.mean,
    s.median,
    s.mode,
    s.std,
    s.variance,
    s.min,
    s.p5,
    s.p25,
    s.p50,
    s.p75,
    s.p95,
    s.max,
    s.iqr,
    s.skew,
    s.kurtosis,
    s.cv ?? 'N/A',
  ]);
  if (stRows.length > 0) {
    statsWs.addTable({
      name: 'tbl_Stats',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: stHeaders.map((h) => ({ name: h, filterButton: true })),
      rows: stRows,
    });
    styleHeaderRow(statsWs, 1, stHeaders.length, stHeaders.map((h) => `Statistic: ${h}`), false, 1);
    [4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19].forEach((colIdx) => {
      statsWs.getColumn(colIdx).numFmt = '#,##0.00;[Red](#,##0.00);"-"';
    });
    statsWs.getColumn(17).numFmt = '0.000';
    statsWs.getColumn(18).numFmt = '0.000';
  } else {
    statsWs.addRow(stHeaders);
    styleHeaderRow(statsWs, 1, stHeaders.length);
    writeNotApplicableBanner(statsWs, 'No numeric columns available for descriptive statistics.');
  }

  // Categorical stats block below
  const catStart = Math.max(4, stRows.length + 4);
  statsWs.getCell(catStart, 1).value = 'Categorical Column Statistics (Cardinality & Shannon Entropy)';
  statsWs.getCell(catStart, 1).font = SECTION_FONT;
  const cHeaders = ['Column', 'Non-Null', 'Missing', 'Cardinality', 'Entropy (bits)', 'Top 3 Values'];
  statsWs.getRow(catStart + 1).values = cHeaders;
  for (let c = 1; c <= cHeaders.length; c++) {
    const cell = statsWs.getCell(catStart + 1, c);
    cell.fill = FILLS.subHeader;
    cell.font = HEADER_FONT;
    cell.border = THIN_BORDER;
  }
  artifact.categoricalStats.forEach((cs, idx) => {
    const r = statsWs.getRow(catStart + 2 + idx);
    r.values = [
      sanitizeTextCellForExport(cs.column),
      cs.nonNull,
      cs.missing,
      cs.cardinality,
      cs.entropy,
      cs.topValues.slice(0, 3).map((t) => `${t.value} (${t.count}, ${t.pct}%)`).join('; '),
    ];
    r.getCell(5).numFmt = '0.000';
    for (let c = 1; c <= cHeaders.length; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = BODY_FONT;
    }
  });
  autoSizeColumns(statsWs, stHeaders, stRows, 10, 28);
  statsWs.getColumn(1).width = 24;
  protectReadOnlySheet(statsWs);
  registerNav('Descriptive_Stats', 'ANALYSIS', '19-metric numeric statistics + categorical cardinality & entropy', stRows.length + artifact.categoricalStats.length);

  // =========================================================================
  // Distributions (ANALYSIS — Histogram bins & categorical distributions)
  // =========================================================================
  applyPrintSetup(distWs, titleLabel, false);
  const distHeaders = ['Column', 'Kind', 'Bin / Value Label', 'bin_lo', 'bin_hi', 'Count', '% of Total', 'Cumulative %'];
  distWs.addRow(distHeaders);
  styleHeaderRow(distWs, 1, distHeaders.length);
  let distRowCount = 0;
  artifact.distributions.forEach((blk) => {
    blk.bins.forEach((b) => {
      const r = distWs.addRow([
        sanitizeTextCellForExport(blk.column),
        blk.kind,
        sanitizeTextCellForExport(b.label),
        b.binLo,
        b.binHi,
        b.count,
        b.pct / 100,
        b.cumPct / 100,
      ]);
      r.getCell(7).numFmt = '0.0%';
      r.getCell(8).numFmt = '0.0%';
      for (let c = 1; c <= 8; c++) {
        r.getCell(c).border = THIN_BORDER;
        r.getCell(c).font = BODY_FONT;
        if (distRowCount % 2 === 1) r.getCell(c).fill = FILLS.zebra;
      }
      distRowCount++;
    });
  });
  if (distRowCount === 0) writeNotApplicableBanner(distWs, 'No distribution bins available.');
  autoSizeColumns(distWs, distHeaders, [], 12, 32);
  protectReadOnlySheet(distWs);
  registerNav('Distributions', 'ANALYSIS', 'Histogram bins & categorical frequency tables with cumulative %', distRowCount);

  // =========================================================================
  // Correlations (ANALYSIS — Pearson + Spearman matrices + Top Pairs)
  // =========================================================================
  applyPrintSetup(corrWs, titleLabel, true);
  if (artifact.correlationColumns.length < 2) {
    corrWs.getCell('A1').value = 'Correlation & Relationships';
    corrWs.getCell('A1').font = TITLE_FONT;
    writeNotApplicableBanner(corrWs, 'At least 2 numeric columns with 3+ overlapping pairs are required for correlation analysis.');
  } else {
    const cols = artifact.correlationColumns;
    corrWs.getCell('A1').value = 'Pearson Correlation Matrix (Linear Association — Correlation ≠ Causation)';
    corrWs.getCell('A1').font = SECTION_FONT;
    corrWs.getRow(2).values = ['Variable', ...cols];
    for (let c = 1; c <= cols.length + 1; c++) {
      const cell = corrWs.getCell(2, c);
      cell.fill = FILLS.header;
      cell.font = HEADER_FONT;
      cell.border = THIN_BORDER;
    }
    cols.forEach((col, i) => {
      const r = corrWs.getRow(3 + i);
      r.getCell(1).value = col;
      r.getCell(1).font = BOLD_FONT;
      r.getCell(1).fill = FILLS.greySoft;
      r.getCell(1).border = THIN_BORDER;
      cols.forEach((_, j) => {
        const val = artifact.pearsonMatrix[i][j];
        const cell = r.getCell(2 + j);
        cell.value = val ?? '';
        cell.numFmt = '0.000';
        cell.border = THIN_BORDER;
        cell.alignment = { horizontal: 'center' };
      });
    });
    const lastCorrCol = columnIndexToLetter(cols.length + 1);
    corrWs.addConditionalFormatting({
      ref: `B3:${lastCorrCol}${2 + cols.length}`,
      rules: [
        {
          type: 'colorScale',
          priority: 1,
          cfvo: [{ type: 'num', value: -1 }, { type: 'num', value: 0 }, { type: 'num', value: 1 }],
          color: [{ argb: 'FFFCA5A5' }, { argb: 'FFFFFFFF' }, { argb: 'FF6EE7B7' }],
        },
      ],
    });

    const spStart = 4 + cols.length + 1;
    corrWs.getCell(spStart, 1).value = 'Spearman Rank Correlation Matrix (Monotonic Association)';
    corrWs.getCell(spStart, 1).font = SECTION_FONT;
    corrWs.getRow(spStart + 1).values = ['Variable', ...cols];
    for (let c = 1; c <= cols.length + 1; c++) {
      const cell = corrWs.getCell(spStart + 1, c);
      cell.fill = FILLS.subHeader;
      cell.font = HEADER_FONT;
      cell.border = THIN_BORDER;
    }
    cols.forEach((col, i) => {
      const r = corrWs.getRow(spStart + 2 + i);
      r.getCell(1).value = col;
      r.getCell(1).font = BOLD_FONT;
      r.getCell(1).fill = FILLS.greySoft;
      r.getCell(1).border = THIN_BORDER;
      cols.forEach((_, j) => {
        const val = artifact.spearmanMatrix[i][j];
        const cell = r.getCell(2 + j);
        cell.value = val ?? '';
        cell.numFmt = '0.000';
        cell.border = THIN_BORDER;
        cell.alignment = { horizontal: 'center' };
      });
    });
    corrWs.addConditionalFormatting({
      ref: `B${spStart + 2}:${lastCorrCol}${spStart + 1 + cols.length}`,
      rules: [
        {
          type: 'colorScale',
          priority: 2,
          cfvo: [{ type: 'num', value: -1 }, { type: 'num', value: 0 }, { type: 'num', value: 1 }],
          color: [{ argb: 'FFFCA5A5' }, { argb: 'FFFFFFFF' }, { argb: 'FF93C5FD' }],
        },
      ],
    });

    // Top Pairs table with multicollinearity flag
    const tpStart = spStart + cols.length + 4;
    corrWs.getCell(tpStart, 1).value = 'Top Correlated Pairs (|r| > 0.8 flagged MULTICOLLINEAR)';
    corrWs.getCell(tpStart, 1).font = SECTION_FONT;
    const tpHeaders = ['Column A', 'Column B', 'Pearson r', 'Spearman ρ', 'n Pairs', 'Strength', 'Multicollinear?'];
    corrWs.getRow(tpStart + 1).values = tpHeaders;
    for (let c = 1; c <= tpHeaders.length; c++) {
      const cell = corrWs.getCell(tpStart + 1, c);
      cell.fill = FILLS.header;
      cell.font = HEADER_FONT;
      cell.border = THIN_BORDER;
    }
    artifact.topCorrelationPairs.slice(0, 20).forEach((p, idx) => {
      const r = corrWs.getRow(tpStart + 2 + idx);
      r.values = [p.colA, p.colB, p.pearson, p.spearman, p.n, p.strength, p.multicollinear ? 'YES (|r| > 0.8)' : 'No'];
      r.getCell(3).numFmt = '0.000';
      r.getCell(4).numFmt = '0.000';
      for (let c = 1; c <= tpHeaders.length; c++) {
        r.getCell(c).border = THIN_BORDER;
        r.getCell(c).font = BODY_FONT;
      }
      if (p.multicollinear) {
        r.getCell(7).fill = FILLS.redSoft;
        r.getCell(7).font = BOLD_FONT;
      }
    });
    autoSizeColumns(corrWs, ['Variable', ...cols], [], 13, 24);
    corrWs.getColumn(1).width = 24;
  }
  protectReadOnlySheet(corrWs);
  registerNav('Correlations', 'ANALYSIS', 'Pearson & Spearman matrices + Top Pairs + |r|>0.8 multicollinearity', artifact.topCorrelationPairs.length);

  // =========================================================================
  // Segments (ANALYSIS — Pivot-ready flat group-by blocks)
  // =========================================================================
  applyPrintSetup(segWs, titleLabel, true);
  const segHeaders = ['Dimension', 'Segment', 'Count', '% of Total', 'Metric', 'Mean', 'Sum (if additive)'];
  const segRows = artifact.segments.map((s) => [
    sanitizeTextCellForExport(s.dimension),
    sanitizeTextCellForExport(s.segment),
    s.count,
    s.pctOfTotal / 100,
    sanitizeTextCellForExport(s.metric),
    s.mean ?? '',
    s.sum ?? 'N/A (non-additive)',
  ]);
  segWs.addRow(segHeaders);
  styleHeaderRow(segWs, 1, segHeaders.length);
  segRows.forEach((vals, idx) => {
    const r = segWs.addRow(vals);
    r.getCell(4).numFmt = '0.0%';
    r.getCell(6).numFmt = '#,##0.00';
    if (typeof vals[6] === 'number') r.getCell(7).numFmt = '#,##0.00';
    for (let c = 1; c <= segHeaders.length; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = BODY_FONT;
      if (idx % 2 === 1) r.getCell(c).fill = FILLS.zebra;
    }
  });
  if (segRows.length === 0) writeNotApplicableBanner(segWs, 'No categorical dimension + numeric measure combination available for segmentation.');
  autoSizeColumns(segWs, segHeaders, segRows, 13, 30);
  protectReadOnlySheet(segWs);
  registerNav('Segments', 'ANALYSIS', 'Flat pivot-ready group-by blocks across key dimensions', segRows.length);

  // =========================================================================
  // Outliers (ANALYSIS — Real Excel Table tbl_Outliers + Decision dropdown)
  // =========================================================================
  applyPrintSetup(outWs, titleLabel, true);
  const oHeaders = ['Column', 'Method', 'Threshold', 'Row ID', 'Source Row', 'Value', '|z-score|', 'Decision', 'Reason'];
  const oRows = artifact.outliers.map((o) => [
    sanitizeTextCellForExport(o.column),
    o.method,
    o.threshold,
    o.rowId,
    o.originalRowNumber,
    o.value,
    o.score,
    o.decision,
    sanitizeTextCellForExport(o.reason),
  ]);
  if (oRows.length > 0) {
    outWs.addTable({
      name: 'tbl_Outliers',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: oHeaders.map((h) => ({ name: h, filterButton: true })),
      rows: oRows,
    });
    styleHeaderRow(outWs, 1, oHeaders.length, oHeaders.map((h) => `Outlier field: ${h}`), false, 1);
    outWs.getColumn(6).numFmt = '#,##0.00';
    outWs.getColumn(7).numFmt = '0.00';
    for (let i = 0; i < oRows.length; i++) {
      const cell = outWs.getCell(i + 2, 8);
      cell.fill = FILLS.yellowSoft;
      cell.font = BOLD_FONT;
      cell.dataValidation = { type: 'list', allowBlank: false, formulae: ['"Flag,Keep,Remove"'] };
    }
    autoSizeColumns(outWs, oHeaders, oRows, 11, 34);
  } else {
    outWs.addRow(oHeaders);
    styleHeaderRow(outWs, 1, oHeaders.length);
    writeNotApplicableBanner(outWs, 'No statistical outliers exceeded Tukey 1.5×IQR or |z| > 3 on measure/score columns.');
  }
  registerNav('Outliers', 'ANALYSIS', 'Flagged IQR/z-score outliers with Keep/Flag/Remove dropdown', oRows.length);

  // =========================================================================
  // Issues (ANALYSIS — Every flagged data quality issue)
  // =========================================================================
  applyPrintSetup(issuesWs, titleLabel, true);
  const issHeaders = ['Sheet', 'Row', 'Column', 'Cell', 'Category', 'Severity', 'Current Value', 'Problem', 'Suggested Fix', 'Status'];
  const issRows = input.issues.slice(0, 2000).map((i) => [
    sanitizeTextCellForExport(i.sheet),
    i.rowNumber,
    sanitizeTextCellForExport(i.column),
    i.cellAddress,
    i.category,
    i.severity.toUpperCase(),
    sanitizeTextCellForExport(i.currentValue),
    sanitizeTextCellForExport(i.explanation),
    sanitizeTextCellForExport(i.suggestedFix),
    'OPEN',
  ]);
  if (issRows.length > 0) {
    issuesWs.addTable({
      name: 'tbl_Issues',
      ref: 'A1',
      headerRow: true,
      totalsRow: false,
      style: { theme: 'TableStyleMedium2', showRowStripes: true },
      columns: issHeaders.map((h) => ({ name: h, filterButton: true })),
      rows: issRows,
    });
    styleHeaderRow(issuesWs, 1, issHeaders.length, [], false, 1);
    issRows.forEach((r, idx) => {
      const sevCell = issuesWs.getCell(idx + 2, 6);
      sevCell.fill = r[5] === 'CRITICAL' ? FILLS.redSoft : r[5] === 'WARNING' ? FILLS.orangeSoft : FILLS.yellowSoft;
      sevCell.font = BOLD_FONT;
    });
    autoSizeColumns(issuesWs, issHeaders, issRows, 10, 38);
  } else {
    issuesWs.addRow(issHeaders);
    styleHeaderRow(issuesWs, 1, issHeaders.length);
    writeNotApplicableBanner(issuesWs, 'No open data quality issues remain in the cleaned dataset.');
  }
  protectReadOnlySheet(issuesWs);
  registerNav('Issues', 'ANALYSIS', 'Cell-by-cell data quality problems with severity & suggested fixes', issRows.length);

  // =========================================================================
  // Clean Data (CLEAN — Real Excel Table tbl_CleanedData, NO TOTAL row)
  // =========================================================================
  const outlierRowSet = new Set(artifact.outliers.map((o) => o.rowId));
  const totalCleanCells = input.cleanRows.length * Math.max(1, input.headers.length + 1);
  const useRichCleanStyle =
    input.cleanRows.length <= RICH_STYLE_ROW_LIMIT && totalCleanCells <= RICH_STYLE_CELL_LIMIT;

  for (let ch = 0; ch < cleanChunks; ch++) {
    const cleanSheet = cleanSheets[ch];
    applyPrintSetup(cleanSheet, `${titleLabel} — Clean Data`, true);
    const cleanHeaders = ['Original Row #', ...input.headers, '_row_id', '_flags'];
    const sliceStart = ch * EXCEL_MAX_DATA_ROWS;
    const sliceEnd = Math.min(input.cleanRows.length, (ch + 1) * EXCEL_MAX_DATA_ROWS);
    const sliceLen = sliceEnd - sliceStart;

    const useNativeExcelTable = ch === 0 && sliceLen > 0 && sliceLen <= EXCEL_TABLE_ROW_LIMIT;
    const buildFlags = (rec: typeof input.cleanRows[number]) => {
      const flags: string[] = [];
      if (outlierRowSet.has(rec.rowId)) flags.push('OUTLIER');
      if (Object.keys(rec.filledCells).length > 0) flags.push('USER_FILLED');
      return flags.join('|') || 'CLEAN';
    };

    if (useNativeExcelTable) {
      const tableRows = input.cleanRows.slice(sliceStart, sliceEnd).map((rec) => [
        rec.originalRowNumber,
        ...input.headers.map((h) => toExcelNativeValue(rec.values[h] ?? '', profileMap.get(h))),
        rec.rowId,
        buildFlags(rec),
      ]);
      cleanSheet.addTable({
        name: 'tbl_CleanedData',
        ref: 'A1',
        headerRow: true,
        totalsRow: false,
        style: { theme: 'TableStyleMedium7', showRowStripes: true },
        columns: cleanHeaders.map((h) => ({ name: sanitizeTextCellForExport(h), filterButton: true })),
        rows: tableRows,
      });
      styleHeaderRow(cleanSheet, 1, cleanHeaders.length, [], false, 1);
      input.headers.forEach((h, idx) => {
        const p = profileMap.get(h);
        if (p && (p.type === 'currency' || p.type === 'number' || p.type === 'date' || p.role === 'year')) {
          cleanSheet.getColumn(idx + 2).numFmt = numFmtForCol(h);
        }
      });
      if (useRichCleanStyle) {
        for (let rIdx = 0; rIdx < sliceLen; rIdx++) {
          const rec = input.cleanRows[sliceStart + rIdx];
          const row = cleanSheet.getRow(rIdx + 2);
          row.font = BODY_FONT;
          row.height = 20;
          input.headers.forEach((h, idx) => {
            const cell = row.getCell(idx + 2);
            cell.border = THIN_BORDER;
            cell.alignment = { vertical: 'middle', wrapText: (rec.values[h] ?? '').length > 42 };
            if (rec.filledCells[h]) {
              cell.fill = FILLS.blueSoft;
              cell.font = { ...BOLD_FONT, color: { argb: 'FF1E3A8A' } };
              cell.note = 'Filled with user approval';
            }
          });
        }
      }
    } else {
      cleanSheet.addRow(cleanHeaders.map((h) => sanitizeTextCellForExport(h)));
      styleHeaderRow(cleanSheet, 1, cleanHeaders.length, [], true, 1);
      input.headers.forEach((h, idx) => {
        const p = profileMap.get(h);
        if (p && (p.type === 'currency' || p.type === 'number' || p.type === 'date' || p.role === 'year')) {
          cleanSheet.getColumn(idx + 2).numFmt = numFmtForCol(h);
        }
      });
      for (let rIdx = 0; rIdx < sliceLen; rIdx++) {
        const rec = input.cleanRows[sliceStart + rIdx];
        cleanSheet.addRow([
          rec.originalRowNumber,
          ...input.headers.map((h) => toExcelNativeValue(rec.values[h] ?? '', profileMap.get(h))),
          rec.rowId,
          buildFlags(rec),
        ]);
        if (rIdx > 0 && rIdx % EXPORT_YIELD_CHUNK === 0) {
          await yieldExportLoop();
        }
      }
    }

    autoSizeColumns(
      cleanSheet,
      cleanHeaders,
      input.cleanRows.slice(sliceStart, sliceStart + 60).map((r) => [r.originalRowNumber, ...input.headers.map((h) => r.values[h] ?? ''), r.rowId, 'CLEAN']),
    );
    registerNav(cleanSheet.name, 'CLEAN', 'Tidy flat Excel table (NO merged cells, NO total row, audit flags)', sliceLen);
  }

  // =========================================================================
  // Removed_Rows (CLEAN — Every dropped row preserved with reason)
  // =========================================================================
  applyPrintSetup(removedWs, titleLabel, true);
  const remHeaders = ['_source_row', '_removal_reason', ...input.headers];
  removedWs.addRow(remHeaders.map((h) => sanitizeTextCellForExport(h)));
  styleHeaderRow(removedWs, 1, remHeaders.length, [], true, 1);
  if (input.excludedRows.length === 0) {
    writeNotApplicableBanner(removedWs, '0 rows were removed — 100% of original rows remain in Clean Data.');
  } else {
    for (let i = 0; i < input.excludedRows.length; i++) {
      const rec = input.excludedRows[i];
      removedWs.addRow([
        rec.originalRowNumber,
        sanitizeTextCellForExport(rec.excludedReason ?? 'Removed with user approval'),
        ...input.headers.map((h) => sanitizeTextCellForExport(rec.values[h] ?? '')),
      ]);
      if (i > 0 && i % EXPORT_YIELD_CHUNK === 0) await yieldExportLoop();
    }
  }
  autoSizeColumns(removedWs, remHeaders, [], 12, 34);
  protectReadOnlySheet(removedWs);
  registerNav('Removed_Rows', 'CLEAN', 'All excluded/duplicate rows preserved for zero-loss audit', input.excludedRows.length);

  // =========================================================================
  // Change_Log (META — Remediation Log: old, new, reason, approval)
  // =========================================================================
  applyPrintSetup(changeWs, titleLabel, true);
  const clHeaders = ['Timestamp', 'Step / Action', 'Sheet / Target', 'Old Value', 'New Value', 'Row #', 'Reason / Rule', 'Approval', 'Reversible?'];
  const clRows = input.changeLog.map((c) => [
    c.timestamp,
    c.actionType,
    `${c.sheet} · ${c.column}`,
    sanitizeTextCellForExport(c.oldValue || '—'),
    sanitizeTextCellForExport(c.newValue || '—'),
    c.rowNumber,
    sanitizeTextCellForExport(c.rule),
    'User Approved',
    'Yes (Undo supported)',
  ]);
  changeWs.addRow(clHeaders);
  styleHeaderRow(changeWs, 1, clHeaders.length);
  if (clRows.length === 0) {
    writeNotApplicableBanner(changeWs, 'No cleaning changes were applied — dataset exported verbatim.');
  } else {
    clRows.forEach((vals, idx) => {
      const r = changeWs.addRow(vals);
      for (let c = 1; c <= clHeaders.length; c++) {
        r.getCell(c).border = THIN_BORDER;
        r.getCell(c).font = BODY_FONT;
        if (idx % 2 === 1) r.getCell(c).fill = FILLS.zebra;
      }
    });
  }
  autoSizeColumns(changeWs, clHeaders, clRows, 12, 38);
  protectReadOnlySheet(changeWs);
  registerNav('Change_Log', 'META', 'Immutable remediation log accounting for every approved change', clRows.length);

  // =========================================================================
  // Parameters (INPUT — Protected reproducibility config + named ranges)
  // =========================================================================
  applyPrintSetup(paramsWs, titleLabel, false);
  const pHeaders = ['Parameter', 'Value', 'Description'];
  paramsWs.addRow(pHeaders);
  styleHeaderRow(paramsWs, 1, 3);
  const pRows: [string, string | number, string][] = [
    ['ReportDate', artifact.generatedDate, 'ISO 8601 generation date'],
    ['SourceFileName', artifact.workbookFileName, 'Original uploaded file name'],
    ['SourceSheet', artifact.sheetName, 'Worksheet selected for analysis'],
    ['FileSHA256', artifact.sha256, 'Cryptographic hash proving original file integrity'],
    ['TotalRows', artifact.rowCountOriginal, 'Original input data row count'],
    ['CleanRows', artifact.rowCountClean, 'Clean Data row count'],
    ['RemovedRows', artifact.rowCountRemoved, 'Removed_Rows count'],
    ['QualityScore', artifact.overallQualityScore, 'Overall data quality score (0-100)'],
    ['Currency', `${currency.countryName} (${currency.currencyCode || 'None'})`, 'Display & formatting currency'],
    ['OutlierMethod', 'Tukey 1.5×IQR & z-score (|z| > 3)', 'Applied strictly to measures and scores'],
    ['MissingThreshold', '20%', 'Columns above 20% missing are flagged UNRELIABLE'],
    ['ActiveFilters', artifact.activeFiltersSummary, 'Filters active at export time'],
    ['Encoding', 'UTF-8 / OOXML (.xlsx, no macros)', 'Cross-platform compatible Excel/LibreOffice/Sheets'],
    ['NonAdditiveRule', 'IDs, years, ages, scores blocked from SUM', 'Prevents misleading totals'],
  ];
  pRows.forEach(([k, v, desc], idx) => {
    const r = paramsWs.addRow([k, v, desc]);
    for (let c = 1; c <= 3; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = c === 1 ? BOLD_FONT : BODY_FONT;
      if (idx % 2 === 1) r.getCell(c).fill = FILLS.greySoft;
    }
  });
  wb.definedNames.add(`'Parameters'!$B$2`, 'ReportDate');
  wb.definedNames.add(`'Parameters'!$B$6`, 'TotalRows');
  wb.definedNames.add(`'Parameters'!$B$7`, 'CleanRows');
  wb.definedNames.add(`'Parameters'!$B$8`, 'RemovedRows');
  wb.definedNames.add(`'Parameters'!$B$9`, 'QualityScore');
  autoSizeColumns(paramsWs, pHeaders, pRows, 18, 48);
  protectReadOnlySheet(paramsWs);
  registerNav('Parameters', 'INPUT', 'Reproducibility settings, SHA-256, thresholds & named ranges', pRows.length);

  // =========================================================================
  // Glossary (META — Terms, Definitions & Formulas as text)
  // =========================================================================
  applyPrintSetup(glossaryWs, titleLabel, false);
  const gHeaders = ['Term', 'Definition', 'Formula (Text)'];
  glossaryWs.addRow(gHeaders);
  styleHeaderRow(glossaryWs, 1, 3);
  artifact.glossary.forEach((g, idx) => {
    const r = glossaryWs.addRow([g.term, g.definition, g.formula]);
    for (let c = 1; c <= 3; c++) {
      r.getCell(c).border = THIN_BORDER;
      r.getCell(c).font = c === 1 ? BOLD_FONT : BODY_FONT;
      if (idx % 2 === 1) r.getCell(c).fill = FILLS.zebra;
    }
  });
  autoSizeColumns(glossaryWs, gHeaders, artifact.glossary.map((g) => [g.term, g.definition, g.formula]), 18, 52);
  protectReadOnlySheet(glossaryWs);
  registerNav('Glossary', 'META', 'Statistical, data quality & audit terminology with formulas', artifact.glossary.length);

  // =========================================================================
  // Raw_Data (INPUT — Exact protected copy of original rows, dark grey tab)
  // =========================================================================
  applyPrintSetup(rawWs, `${titleLabel} — Raw Data (Protected)`, true);
  const rawHeaders = ['Original Row #', ...input.headers];
  rawWs.addRow(rawHeaders.map((h) => sanitizeTextCellForExport(h)));
  styleHeaderRow(rawWs, 1, rawHeaders.length, [], true, 1);
  const rawCap = Math.min(input.originalRows.length, EXCEL_MAX_DATA_ROWS);
  for (let i = 0; i < rawCap; i++) {
    const rec = input.originalRows[i];
    rawWs.addRow([
      rec.originalRowNumber,
      ...input.headers.map((h) => sanitizeTextCellForExport(rec.values[h] ?? '')),
    ]);
    if (i > 0 && i % EXPORT_YIELD_CHUNK === 0) await yieldExportLoop();
  }
  autoSizeColumns(
    rawWs,
    rawHeaders,
    input.originalRows.slice(0, 60).map((r) => [r.originalRowNumber, ...input.headers.map((h) => r.values[h] ?? '')]),
  );
  protectReadOnlySheet(rawWs);
  registerNav('Raw_Data', 'INPUT', 'Exact untouched copy of uploaded file (protected read-only)', rawCap);

  // =========================================================================
  // Populate Index Sheet LAST (Hyperlinked nav with exact row counts)
  // =========================================================================
  applyPrintSetup(indexWs, titleLabel, true);
  indexWs.mergeCells('A1:E1');
  const idxTitle = indexWs.getCell('A1');
  idxTitle.value = sanitizeTextCellForExport(`${artifact.domain} Analysis Pack — Sheet Index`);
  idxTitle.font = { name: FONT_NAME, size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  idxTitle.fill = FILLS.header;
  idxTitle.alignment = { vertical: 'middle', horizontal: 'left' };
  indexWs.getRow(1).height = 32;

  indexWs.mergeCells('A2:E2');
  indexWs.getCell('A2').value = sanitizeTextCellForExport(
    `File: ${artifact.workbookFileName}  |  Prepared: ${artifact.generatedDate}  |  Quality Score: ${artifact.overallQualityScore}/100  |  Rows: ${artifact.rowCountOriginal.toLocaleString()} = ${artifact.rowCountClean.toLocaleString()} clean + ${artifact.rowCountRemoved.toLocaleString()} removed`,
  );
  indexWs.getCell('A2').font = MUTED_FONT;
  indexWs.getRow(2).height = 20;

  const idxHeaders = ['#', 'Sheet Name (Click to Open)', 'Family', 'Description', 'Row Count'];
  indexWs.getRow(4).values = idxHeaders;
  styleHeaderRow(indexWs, 4, 5, [], false);
  navEntries.forEach((n, i) => {
    const r = indexWs.getRow(5 + i);
    r.height = 21;
    r.getCell(1).value = i + 1;
    r.getCell(2).value = {
      text: n.sheet,
      hyperlink: `#${safeTableRef(n.sheet)}!A1`,
      tooltip: `Jump to ${n.sheet}`,
    };
    r.getCell(2).font = LINK_FONT;
    r.getCell(3).value = n.family;
    r.getCell(4).value = n.desc;
    r.getCell(5).value = n.rows;
    r.getCell(5).numFmt = '#,##0';
    for (let c = 1; c <= 5; c++) {
      r.getCell(c).border = THIN_BORDER;
      if (c !== 2) r.getCell(c).font = BODY_FONT;
      if (i % 2 === 1) r.getCell(c).fill = FILLS.zebra;
    }
  });
  indexWs.getColumn(1).width = 6;
  indexWs.getColumn(2).width = 24;
  indexWs.getColumn(3).width = 12;
  indexWs.getColumn(4).width = 60;
  indexWs.getColumn(5).width = 14;
  protectReadOnlySheet(indexWs);

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
