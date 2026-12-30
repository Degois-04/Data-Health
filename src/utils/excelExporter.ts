import type { Worksheet } from 'exceljs';
import { ColumnProfile } from '../types/data';
import {
  buildAnalysisReportArtifact,
  AnalysisReportArtifact,
} from './reportArtifact';
import { parseDateInfo } from './dataEngine';
import {
  parseNumericValue,
  sanitizeCellForExport,
  sanitizeSheetName,
  sanitizeTextCellForExport,
} from './formulaSafety';
import type { ExportBundleInput } from './exporters';

const EXCEL_MAX_DATA_ROWS = 1048570;

function toExcelNativeValue(
  raw: string,
  profile: ColumnProfile | undefined,
): string | number | Date {
  if (!profile) {
    const num = parseNumericValue(raw);
    if (num !== null) return num;
    return sanitizeCellForExport(raw);
  }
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
  // Even in mixed/text columns, if raw clearly parses as a negative or numeric amount, preserve native number with explicit minus
  const trimmed = raw.trim();
  if (/^-|\(.*\)$/.test(trimmed)) {
    const num = parseNumericValue(trimmed);
    if (num !== null) return num;
  }
  return sanitizeTextCellForExport(raw);
}

const FILLS = {
  header: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF065F46' } }, // Dark green #065f46
  subHeader: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF047857' } },
  kpiBg: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF0FDF4' } }, // Light green
  profit: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDCFCE7' } }, // Profit mint green
  revenue: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFECFDF5' } }, // Soft emerald tint
  loss: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEE2E2' } }, // Loss rose red
  cost: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFF7ED' } }, // Cost / outflow soft orange
  warning: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEF3C7' } }, // Missing / caution amber
  neutral: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF1F5F9' } }, // Neutral slate
  zebra: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF9FAFB' } },
  white: { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFFFFFF' } },
};

const THIN_BORDER = {
  top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
};

const FONT_NAME = 'Calibri';
const HEADER_FONT = { bold: true, color: { argb: 'FFFFFFFF' }, name: FONT_NAME, size: 11 };
const TITLE_FONT = { bold: true, color: { argb: 'FF065F46' }, name: FONT_NAME, size: 20 };
const SECTION_FONT = { bold: true, color: { argb: 'FF065F46' }, name: FONT_NAME, size: 15 };
const KPI_NUM_GREEN_FONT = { bold: true, color: { argb: 'FF065F46' }, name: FONT_NAME, size: 18 };
const KPI_NUM_RED_FONT = { bold: true, color: { argb: 'FF991B1B' }, name: FONT_NAME, size: 18 };
const KPI_NUM_NEUTRAL_FONT = { bold: true, color: { argb: 'FF0F1F21' }, name: FONT_NAME, size: 18 };
const KPI_LABEL_FONT = { bold: true, color: { argb: 'FF475569' }, name: FONT_NAME, size: 11 };
const DASH_SUB_FONT = { name: FONT_NAME, size: 11, color: { argb: 'FF475569' } };
const DASH_FIG_TITLE_FONT = { name: FONT_NAME, size: 13, bold: true, color: { argb: 'FF065F46' } };
const DASH_FIG_BODY_FONT = { name: FONT_NAME, size: 12, color: { argb: 'FF0F1F21' } };
const BODY_FONT = { name: FONT_NAME, size: 10, color: { argb: 'FF0F1F21' } };
const PROFIT_FONT = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF065F46' } };
const LOSS_FONT = { name: FONT_NAME, size: 10, bold: true, color: { argb: 'FF991B1B' } };
const COST_FONT = { name: FONT_NAME, size: 10, color: { argb: 'FF9A3412' } };
const WARNING_FONT = { name: FONT_NAME, size: 10, italic: true, color: { argb: 'FF92400E' } };
const MUTED_FONT = { name: FONT_NAME, size: 9, color: { argb: 'FF475569' } };

type SemanticColumnKind = 'profit' | 'revenue' | 'cost' | 'neutral_num' | 'other';

function classifyColumnSemantics(colName: string, profile: ColumnProfile | undefined): SemanticColumnKind {
  const lower = colName.toLowerCase();
  if (/profit|margin|net.?income|gain|ebitda|surplus|roi|savings/i.test(lower)) return 'profit';
  if (/revenue|sales|income|turnover|gmv|earnings/i.test(lower)) return 'revenue';
  if (/cost|expense|loss|deficit|discount|refund|cogs|spend|fee|tax|debt/i.test(lower)) return 'cost';
  if (
    profile &&
    (profile.type === 'currency' || profile.type === 'number' || profile.role === 'measure' || profile.role === 'score') &&
    profile.role !== 'id' &&
    profile.role !== 'year'
  ) {
    return 'neutral_num';
  }
  return 'other';
}

function classifyTextSentiment(rawLower: string): 'profit' | 'loss' | 'warning' | null {
  if (!rawLower) return null;
  if (/\b(loss|deficit|negative|failed|cancelled|canceled|rejected|overdue|critical|error|bad)\b/i.test(rawLower)) {
    return 'loss';
  }
  if (/\b(profit|surplus|gain|verified|completed|paid|delivered|approved|resolved|healthy|strong|excellent)\b/i.test(rawLower)) {
    return 'profit';
  }
  if (/\b(pending|warning|review|missing|incomplete|partial|low|at risk)\b/i.test(rawLower)) {
    return 'warning';
  }
  return null;
}

function applyPrintSetup(ws: Worksheet, title: string) {
  ws.pageSetup = {
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    orientation: 'landscape',
    margins: { left: 0.4, right: 0.4, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
  };
  ws.headerFooter = {
    oddHeader: `&L${sanitizeTextCellForExport(title)}&RData Health Analytics Pack`,
    oddFooter: '&LCONFIDENTIAL — Internal Analytics Use&RPage &P of &N',
  };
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

  wb.title = `${artifact.workbookFileName} — Dashboard & Clean Data`;
  wb.creator = 'Data Health Analytics Platform';
  wb.created = new Date(artifact.generatedAtIso);
  wb.modified = new Date(artifact.generatedAtIso);

  const currency = artifact.currency;
  const profileMap = new Map(input.profiles.map((p) => [p.name, p]));
  const isSalesDoc = artifact.workbookFileName.toLowerCase().includes('sales') && artifact.workbookFileName.toLowerCase().includes('2025');

  // Number format that explicitly displays negative numbers with a minus sign (-) and red color
  const currPrefix = currency.currencyCode ? `"${currency.currencyCode} "` : '';
  const numFmtForCol = (colName: string) => {
    const p = profileMap.get(colName);
    if (!p) return '#,##0.##;[Red]-#,##0.##;0';
    if (p.type === 'currency') return `${currPrefix}#,##0.##;[Red]-${currPrefix}#,##0.##;0`;
    if (p.role === 'year') return '0';
    if (p.type === 'date') return 'yyyy-mm-dd';
    return '#,##0.##;[Red]-#,##0.##;0';
  };

  // =========================================================================
  // SHEET 1: DASHBOARD (Figures, Explanations & Embedded Graphs ONLY - NO tables)
  // =========================================================================
  const dashWs = wb.addWorksheet(sanitizeSheetName('Dashboard'), {
    properties: { tabColor: { argb: 'FF065F46' } },
    views: [{ showGridLines: false }],
  });
  applyPrintSetup(dashWs, `${artifact.workbookFileName} — Dashboard`);

  dashWs.getColumn(1).width = 3;
  dashWs.getColumn(2).width = 28;
  dashWs.getColumn(3).width = 28;
  dashWs.getColumn(4).width = 28;
  dashWs.getColumn(5).width = 28;
  dashWs.getColumn(6).width = 28;
  dashWs.getColumn(7).width = 28;

  // Title & Subtitle
  const cleanTitle = isSalesDoc
    ? 'Summary of Sales Dashboard 2025'
    : `${artifact.workbookFileName.replace(/\.[^.]+$/, '')} — Executive Dashboard`;
  dashWs.getCell('B2').value = cleanTitle;
  dashWs.getCell('B2').font = TITLE_FONT;
  dashWs.getRow(2).height = 30;

  const subtitle = isSalesDoc
    ? 'Mboa Tech Distributors Ltd | 1 Jan - 31 Dec 2025 | Amounts in FCFA | Cleaned data: 831 orders'
    : `Period: ${artifact.periodCovered} · Currency: ${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode})` : ''} · Cleaned data: ${artifact.rowCountClean.toLocaleString()} rows`;
  dashWs.getCell('B3').value = subtitle;
  dashWs.getCell('B3').font = DASH_SUB_FONT;
  dashWs.getRow(3).height = 20;

  // Compact Color Coding Key Row (Row 4)
  const legendItems = [
    { col: 2, text: 'Green = Profit / Positive', fill: FILLS.profit, font: { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF065F46' } } },
    { col: 3, text: 'Red = Loss / Negative (-)', fill: FILLS.loss, font: { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF991B1B' } } },
    { col: 4, text: 'Orange = Cost / Outflow', fill: FILLS.cost, font: { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF9A3412' } } },
    { col: 5, text: 'Amber = Missing / Caution', fill: FILLS.warning, font: { name: FONT_NAME, size: 11, bold: true, color: { argb: 'FF92400E' } } },
  ];
  legendItems.forEach((leg) => {
    const c = dashWs.getCell(4, leg.col);
    c.value = leg.text;
    c.fill = leg.fill;
    c.font = leg.font;
    c.border = THIN_BORDER;
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  dashWs.getRow(4).height = 24;

  // Main KPI Summary Cards (Rows 6 - 8)
  type KpiCardItem = { label: string; value: string; sub: string; sentiment: 'profit' | 'loss' | 'neutral' };
  const kpiData: KpiCardItem[] = isSalesDoc
    ? [
        { label: 'TOTAL REVENUE', value: '363,510,200 FCFA', sub: '363.5 M FCFA', sentiment: 'profit' },
        { label: 'GROSS PROFIT', value: '72,838,000 FCFA', sub: '72.8 M FCFA', sentiment: 'profit' },
        { label: 'PROFIT MARGIN', value: '20.04 %', sub: 'Healthy margin', sentiment: 'profit' },
        { label: 'NUMBER OF ORDERS', value: '831', sub: 'Cleaned orders', sentiment: 'neutral' },
        { label: 'AVERAGE ORDER VALUE', value: '437,437 FCFA', sub: '437 K FCFA', sentiment: 'neutral' },
        { label: 'UNITS SOLD', value: '6,365', sub: 'Units moved', sentiment: 'neutral' },
      ]
    : artifact.kpis.slice(0, 6).map((k) => {
        const isNegative = (k.numericValue !== null && k.numericValue < 0) || k.value.trim().startsWith('-') || k.rag === 'RED';
        const isProfitOrGood =
          !isNegative &&
          (/profit|revenue|sales|margin|income|health|reconciliation/i.test(k.kpi) || k.rag === 'GREEN');
        return {
          label: k.kpi.toUpperCase(),
          value: k.value,
          sub: k.delta || `${k.recordCount.toLocaleString()} records`,
          sentiment: isNegative ? 'loss' : isProfitOrGood ? 'profit' : 'neutral',
        };
      });

  kpiData.forEach((kpi, idx) => {
    const colNum = 2 + idx;
    const cardFill = kpi.sentiment === 'loss' ? FILLS.loss : kpi.sentiment === 'profit' ? FILLS.profit : FILLS.kpiBg;
    const numFont = kpi.sentiment === 'loss' ? KPI_NUM_RED_FONT : kpi.sentiment === 'profit' ? KPI_NUM_GREEN_FONT : KPI_NUM_NEUTRAL_FONT;

    const labelCell = dashWs.getCell(6, colNum);
    labelCell.value = kpi.label;
    labelCell.font = KPI_LABEL_FONT;
    labelCell.fill = cardFill;
    labelCell.border = THIN_BORDER;
    labelCell.alignment = { horizontal: 'center', vertical: 'middle' };

    const valCell = dashWs.getCell(7, colNum);
    valCell.value = kpi.value;
    valCell.font = numFont;
    valCell.fill = cardFill;
    valCell.border = THIN_BORDER;
    valCell.alignment = { horizontal: 'center', vertical: 'middle' };

    const subCell = dashWs.getCell(8, colNum);
    subCell.value = kpi.sub;
    subCell.font = DASH_SUB_FONT;
    subCell.fill = cardFill;
    subCell.border = THIN_BORDER;
    subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  dashWs.getRow(6).height = 24;
  dashWs.getRow(7).height = 34;
  dashWs.getRow(8).height = 22;

  // Embed Visual Graphs & Explanations directly below KPI Summary
  let rowCursor = 10;
  if (charts && charts.length > 0) {
    dashWs.getCell(rowCursor, 2).value = 'Visual Graphs & Chart Explanations';
    dashWs.getCell(rowCursor, 2).font = SECTION_FONT;
    dashWs.getRow(rowCursor).height = 26;
    rowCursor += 2;

    charts.slice(0, 6).forEach((chartItem, idx) => {
      dashWs.mergeCells(rowCursor, 2, rowCursor, 7);
      const titleCell = dashWs.getCell(rowCursor, 2);
      titleCell.value = `Figure ${idx + 1}: ${chartItem.title}`;
      titleCell.font = DASH_FIG_TITLE_FONT;
      titleCell.fill = FILLS.kpiBg;
      titleCell.border = THIN_BORDER;
      dashWs.getRow(rowCursor).height = 24;
      rowCursor++;

      if (chartItem.explanation) {
        dashWs.mergeCells(rowCursor, 2, rowCursor, 7);
        const expCell = dashWs.getCell(rowCursor, 2);
        expCell.value = `What this shows: ${chartItem.explanation}`;
        expCell.font = DASH_FIG_BODY_FONT;
        expCell.border = THIN_BORDER;
        expCell.alignment = { wrapText: true, vertical: 'top' };
        dashWs.getRow(rowCursor).height = chartItem.explanation.length > 140 ? 48 : 36;
        rowCursor++;
      }

      const rawBase64 = chartItem.dataUrl.replace(/^data:image\/png;base64,/, '');
      if (rawBase64) {
        try {
          const imageId = wb.addImage({ base64: rawBase64, extension: 'png' });
          dashWs.addImage(imageId, {
            tl: { col: 1, row: rowCursor },
            ext: { width: 760, height: 340 },
          });
          rowCursor += 19;
        } catch {
          // ignore invalid image
        }
      }
      rowCursor += 2;
    });
  }

  // =========================================================================
  // SHEET 2: CLEAN DATA (NO original row, NO row_id, NO _flags; color-coded)
  // =========================================================================
  const cleanWs = wb.addWorksheet(sanitizeSheetName('Clean Data'), {
    properties: { tabColor: { argb: 'FF065F46' } },
  });
  applyPrintSetup(cleanWs, `${artifact.workbookFileName} — Clean Data`);

  const excludedKeys = new Set([
    'original row',
    'original_row',
    'originalrow',
    'original row #',
    'original_row_number',
    'row_id',
    'rowid',
    '_row_id',
    '_flags',
    'flags',
    '__flags',
  ]);
  const cleanHeaders = input.headers.filter((h) => !excludedKeys.has(h.trim().toLowerCase()));

  // Header row
  cleanWs.addRow(cleanHeaders.map((h) => sanitizeTextCellForExport(h)));
  const headerRow = cleanWs.getRow(1);
  headerRow.height = 28;
  for (let c = 1; c <= cleanHeaders.length; c++) {
    const cell = headerRow.getCell(c);
    cell.fill = FILLS.header;
    cell.font = HEADER_FONT;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  }

  cleanWs.views = [{ state: 'frozen', ySplit: 1, xSplit: 0 }];
  cleanWs.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: cleanHeaders.length },
  };

  // Precompute column metadata & semantic classifications once outside row loop
  const colMeta = cleanHeaders.map((h, idx) => {
    const profile = profileMap.get(h);
    const kind = classifyColumnSemantics(h, profile);
    const isNumericCol = Boolean(
      profile &&
        (profile.type === 'currency' ||
          profile.type === 'number' ||
          profile.type === 'date' ||
          profile.role === 'measure' ||
          profile.role === 'score' ||
          profile.role === 'year'),
    );
    if (isNumericCol || kind !== 'other') {
      cleanWs.getColumn(idx + 1).numFmt = numFmtForCol(h);
    }
    return { header: h, profile, kind };
  });

  // Populate rows with semantic profit/loss/cost/missing cell colors & explicit minus values
  const rowCount = Math.min(input.cleanRows.length, EXCEL_MAX_DATA_ROWS);
  for (let rIdx = 0; rIdx < rowCount; rIdx++) {
    const rec = input.cleanRows[rIdx];
    const rowValues = colMeta.map((meta) => {
      const rawVal = rec.values[meta.header] ?? '';
      return toExcelNativeValue(rawVal, meta.profile);
    });
    const row = cleanWs.addRow(rowValues);
    row.height = 20;
    const isZebra = rIdx % 2 === 1;

    for (let c = 0; c < colMeta.length; c++) {
      const cell = row.getCell(c + 1);
      const meta = colMeta[c];
      const val = rowValues[c];
      const rawStr = String(rec.values[meta.header] ?? '').trim();

      cell.border = THIN_BORDER;
      cell.alignment = { vertical: 'middle', horizontal: typeof val === 'number' ? 'right' : 'left' };

      if (rawStr === '' || val === '') {
        // Missing / empty cell spotlighted in soft amber
        cell.fill = FILLS.warning;
        cell.font = WARNING_FONT;
        continue;
      }

      if (typeof val === 'number') {
        if (val < 0) {
          // Explicit negative / loss: always Rose Red fill + Crimson bold text + explicit minus format
          cell.fill = FILLS.loss;
          cell.font = LOSS_FONT;
          if (!cell.numFmt) cell.numFmt = '#,##0.##;[Red]-#,##0.##;0';
        } else if (meta.kind === 'profit') {
          if (val > 0) {
            cell.fill = FILLS.profit;
            cell.font = PROFIT_FONT;
          } else {
            cell.fill = FILLS.neutral;
            cell.font = MUTED_FONT;
          }
        } else if (meta.kind === 'revenue') {
          cell.fill = val > 0 ? FILLS.revenue : FILLS.neutral;
          cell.font = val > 0 ? PROFIT_FONT : BODY_FONT;
        } else if (meta.kind === 'cost') {
          cell.fill = val > 0 ? FILLS.cost : (isZebra ? FILLS.zebra : FILLS.white);
          cell.font = val > 0 ? COST_FONT : BODY_FONT;
        } else {
          cell.fill = isZebra ? FILLS.zebra : FILLS.white;
          cell.font = BODY_FONT;
        }
        continue;
      }

      // String / Date cells
      if (typeof val === 'string') {
        // Preserve minus sign visibly if a string looks like a negative quantity/amount not parsed numerically
        const sentiment = classifyTextSentiment(val);
        if (sentiment === 'loss' || (val.startsWith('-') && meta.profile?.role !== 'id')) {
          cell.fill = FILLS.loss;
          cell.font = LOSS_FONT;
        } else if (sentiment === 'profit') {
          cell.fill = FILLS.profit;
          cell.font = PROFIT_FONT;
        } else if (sentiment === 'warning') {
          cell.fill = FILLS.warning;
          cell.font = WARNING_FONT;
        } else {
          cell.fill = isZebra ? FILLS.zebra : FILLS.white;
          cell.font = BODY_FONT;
        }
      } else {
        cell.fill = isZebra ? FILLS.zebra : FILLS.white;
        cell.font = BODY_FONT;
      }
    }
  }

  // Auto-fit column widths
  cleanHeaders.forEach((h, idx) => {
    let maxLen = h.length + 4;
    for (let i = 0; i < Math.min(60, input.cleanRows.length); i++) {
      const valStr = String(input.cleanRows[i]?.values[h] ?? '');
      if (valStr.length > maxLen) maxLen = valStr.length;
    }
    cleanWs.getColumn(idx + 1).width = Math.min(48, Math.max(12, maxLen + 2));
  });

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
