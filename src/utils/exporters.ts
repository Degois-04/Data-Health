import {
  BusinessContextOverride,
  ChangeLogEntry,
  ColumnProfile,
  DashboardChartConfig,
  DataIssue,
  DataRowRecord,
  DomainKpiCard,
  FinalCheckItem,
  HealthScoreBreakdown,
  RowReconciliation,
  WorkbookSource,
} from '../types/data';
import {
  computeColumnSummary,
  computeDomainKpis,
  computeGroupBy,
  evaluateFinalChecks,
  formatNumber,
  generateExecutiveAdvice,
  TraceableInsight,
} from './analysisEngine';
import {
  buildDetailedChartExplanation,
  buildExecutiveDashboardCharts,
  renderChartImagesForList,
} from './chartGenerator';
import { formatCurrencyValue, getCountryCurrency } from './currencies';
import {
  computeColumnQualityScorecards,
  isAdditiveMeasureRole,
  parseDateInfo,
} from './dataEngine';
import { generateFileDescription } from './fileDescription';
import {
  columnIndexToLetter,
  parseNumericValue,
  sanitizeCellForExport,
  sanitizeFileName,
  sanitizeSheetName,
  sanitizeTextCellForExport,
} from './formulaSafety';

export interface ExportBundleInput {
  workbook: WorkbookSource;
  sheetName: string;
  headers: string[];
  originalRows: DataRowRecord[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  issues: DataIssue[];
  changeLog: ChangeLogEntry[];
  profiles: ColumnProfile[];
  health: HealthScoreBreakdown;
  reconciliation: RowReconciliation;
  insights: TraceableInsight[];
  activeFiltersSummary: string;
  pdfTheme: 'light' | 'dark';
  pdfPageSize: 'a4' | 'letter';
  chartImages: { title: string; dataUrl: string; explanation?: string }[];
  savedCharts?: DashboardChartConfig[];
  executiveCharts?: DashboardChartConfig[];
  domainKpis?: DomainKpiCard[];
  finalChecks?: FinalCheckItem[];
  businessContextOverride?: BusinessContextOverride;
  includeOriginalInZip: boolean;
  countryCode?: string;
  selectedToolkitModuleIds?: number[];
}

const EXCEL_MAX_DATA_ROWS = 1048570;
const EXCEL_TABLE_ROW_LIMIT = 100000;
const RICH_STYLE_ROW_LIMIT = 8000;
const RICH_STYLE_CELL_LIMIT = 120000;
const EXPORT_YIELD_CHUNK = 5000;

function yieldExportLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFileName(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function exportIssuesCsv(issues: DataIssue[], fileName: string) {
  const cols = ['Severity', 'Category', 'Sheet', 'Cell', 'Row', 'Column', 'Current Value', 'Explanation', 'Suggested Fix'];
  const escapeCsv = (val: string) => {
    const safe = sanitizeTextCellForExport(val);
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const lines = [
    cols.join(','),
    ...issues.map((i) =>
      [
        i.severity,
        i.category,
        i.sheet,
        i.cellAddress,
        String(i.rowNumber),
        i.column,
        i.currentValue,
        i.explanation,
        i.suggestedFix,
      ]
        .map(escapeCsv)
        .join(','),
    ),
  ];
  triggerDownload(new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${fileName}_report.csv`);
}

async function resolveCharts(
  input: ExportBundleInput,
  domainKey: ReturnType<typeof generateFileDescription>['domainKey'],
  isDark = false,
): Promise<{ title: string; dataUrl: string; explanation?: string }[]> {
  const currency = getCountryCurrency(input.countryCode ?? input.workbook.countryCode);
  const combinedConfigs: DashboardChartConfig[] = [];
  const seenIds = new Set<string>();

  const autoExec =
    input.executiveCharts && input.executiveCharts.length > 0
      ? input.executiveCharts
      : buildExecutiveDashboardCharts(input.headers, input.cleanRows, input.profiles, domainKey, currency);

  for (const cfg of [...(input.savedCharts ?? []), ...autoExec]) {
    if (!seenIds.has(cfg.id)) {
      seenIds.add(cfg.id);
      combinedConfigs.push(cfg);
    }
  }

  if (combinedConfigs.length > 0) {
    const rendered = await renderChartImagesForList(
      combinedConfigs.slice(0, 8),
      input.cleanRows,
      input.profiles,
      isDark,
      currency,
    );
    if (rendered.length > 0) return rendered;
  }

  if (input.chartImages.length > 0) {
    return input.chartImages;
  }
  return [];
}

function escapeExcelQuoted(value: string): string {
  return value.replace(/"/g, '""');
}

function toExcelNativeValue(
  raw: string,
  profile: ColumnProfile | undefined,
): string | number | Date {
  if (!profile) return sanitizeCellForExport(raw);
  if (profile.isProtectedText || profile.role === 'id' || profile.type === 'email' || profile.type === 'phone') {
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
  if (profile.type === 'currency' || profile.type === 'number' || profile.role === 'measure' || profile.role === 'score' || profile.role === 'year') {
    const num = parseNumericValue(raw);
    if (num !== null) return num;
    return sanitizeTextCellForExport(raw);
  }
  return sanitizeTextCellForExport(raw);
}

/**
 * Excel workbook: Dashboard, Calculations (live formulas), Clean Data.
 */
export async function generateExcelBlob(input: ExportBundleInput): Promise<Blob> {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Data Health';
  wb.created = new Date();

  const deepGreenFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF047857' } };
  const softGreenZebra = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF0FDF4' } };
  const slateSurface = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFF8FAFC' } };
  const positiveCellFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDCFCE7' } };
  const negativeCellFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEE2E2' } };
  const amberCellFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFFEF3C7' } };
  const infoFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFDBEAFE' } };

  const thinBorder = {
    top: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin' as const, color: { argb: 'FFCBD5E1' } },
  };
  const headerFont = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Montserrat', size: 10 };
  const sectionFont = { bold: true, color: { argb: 'FF047857' }, name: 'Montserrat', size: 12 };
  const bodyFont = { name: 'Montserrat', size: 10, color: { argb: 'FF0F1F21' } };
  const boldBodyFont = { name: 'Montserrat', size: 10, bold: true, color: { argb: 'FF0F1F21' } };
  const mutedFont = { name: 'Montserrat', size: 9, color: { argb: 'FF465F63' } };

  const currency = getCountryCurrency(input.countryCode ?? input.workbook.countryCode);
  const profileMap = new Map(input.profiles.map((p) => [p.name, p]));
  const desc = generateFileDescription(
    input.workbook,
    input.headers,
    input.cleanRows,
    input.profiles,
    input.issues,
    input.businessContextOverride,
  );
  const executive = generateExecutiveAdvice(
    input.cleanRows,
    input.profiles,
    input.issues,
    input.health.score,
    input.reconciliation.balanced,
  );
  const domainKpis =
    input.domainKpis && input.domainKpis.length > 0
      ? input.domainKpis
      : computeDomainKpis(input.cleanRows, input.profiles, desc.domainKey, currency);
  const charts = await resolveCharts(input, desc.domainKey, false);
  const numFmtForCol = (colName: string) => {
    const p = profileMap.get(colName);
    if (!p) return '#,##0.00';
    if (p.type === 'currency') return currency.excelNumFmt;
    if (p.role === 'year') return '0';
    if (p.type === 'date') return 'yyyy-mm-dd';
    return '#,##0.00';
  };

  const applyReportPrintSetup = (ws: import('exceljs').Worksheet, landscape = true) => {
    ws.pageSetup = {
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      orientation: landscape ? 'landscape' : 'portrait',
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.25, footer: 0.25 },
    };
  };

  const styleTableHeaderRow = (
    ws: import('exceljs').Worksheet,
    rowNumber: number,
    colCount: number,
    withAutoFilter = true,
  ) => {
    const row = ws.getRow(rowNumber);
    row.height = 26;
    for (let i = 1; i <= colCount; i++) {
      const cell = row.getCell(i);
      cell.fill = deepGreenFill;
      cell.font = headerFont;
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    }
    ws.views = [{ state: 'frozen', ySplit: rowNumber }];
    if (withAutoFilter && colCount > 0) {
      ws.autoFilter = {
        from: { row: rowNumber, column: 1 },
        to: { row: rowNumber, column: colCount },
      };
    }
  };

  const autoSizeColumns = (ws: import('exceljs').Worksheet, headers: string[], sampleRows: unknown[][], minW = 13, maxW = 46) => {
    headers.forEach((h, idx) => {
      let maxLen = h.length + 4;
      for (const r of sampleRows.slice(0, 60)) {
        const len = String(r[idx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      ws.getColumn(idx + 1).width = Math.min(maxW, Math.max(minW, maxLen + 2));
    });
  };

  const scorecards = computeColumnQualityScorecards(input.headers, input.cleanRows, input.profiles, input.issues);
  const { checks: finalChecks } = evaluateFinalChecks({
    reconciliation: input.reconciliation,
    profiles: input.profiles,
    issues: input.issues,
    cleanRows: input.cleanRows,
    originalRows: input.originalRows,
    hasRevenueColumn: desc.hasRevenueColumn,
    statementsText: executive.statements.join(' '),
    chartsCount: Math.max(charts.length, 1),
    kpisCount: domainKpis.length,
  });

  // =========================================================================
  // 2. DASHBOARD
  // =========================================================================
  const dashSheet = wb.addWorksheet(sanitizeSheetName('Dashboard'), { views: [{ showGridLines: false }] });
  applyReportPrintSetup(dashSheet, true);
  dashSheet.getColumn(1).width = 3;
  dashSheet.getColumn(2).width = 28;
  dashSheet.getColumn(3).width = 24;
  dashSheet.getColumn(4).width = 48;
  dashSheet.getColumn(5).width = 18;
  for (let c = 6; c <= 14; c++) dashSheet.getColumn(c).width = 10;

  dashSheet.getCell('B2').value = sanitizeTextCellForExport(`${desc.detectedDomain} Executive Dashboard — ${input.workbook.fileName}`);
  dashSheet.getCell('B2').font = { name: 'Montserrat', size: 15, bold: true, color: { argb: 'FF047857' } };
  dashSheet.getCell('B3').value = sanitizeTextCellForExport(
    `Country / Currency: ${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode})` : ''} · Active Filters: ${input.activeFiltersSummary}`,
  );
  dashSheet.getCell('B3').font = mutedFont;

  const kpiHeaderRow = dashSheet.getRow(5);
  ['KPI', 'Value', 'Definition', 'Records Used (N)'].forEach((h, i) => {
    const cell = kpiHeaderRow.getCell(i + 2);
    cell.value = h;
    cell.fill = deepGreenFill;
    cell.font = headerFont;
    cell.border = thinBorder;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  kpiHeaderRow.height = 24;

  domainKpis.forEach((k, idx) => {
    const r = dashSheet.getRow(6 + idx);
    r.height = 22;
    r.getCell(2).value = sanitizeTextCellForExport(k.title);
    r.getCell(3).value = sanitizeTextCellForExport(k.value);
    r.getCell(4).value = sanitizeTextCellForExport(k.definition);
    r.getCell(5).value = `${k.recordCount.toLocaleString()} / ${k.totalRows.toLocaleString()}`;
    [2, 3, 4, 5].forEach((c) => {
      const cell = r.getCell(c);
      cell.border = thinBorder;
      cell.font = c === 3 ? boldBodyFont : bodyFont;
      cell.alignment = { wrapText: true, vertical: 'middle' };
      if (idx % 2 === 1) cell.fill = softGreenZebra;
    });
  });

  const chartStartBase = 8 + domainKpis.length;
  if (charts.length > 0) {
    charts.forEach((chartItem, idx) => {
      const startRow = chartStartBase + idx * 23;
      const labelCell = dashSheet.getCell(startRow, 2);
      labelCell.value = sanitizeTextCellForExport(`${idx + 1}. ${chartItem.title}`);
      labelCell.font = { name: 'Montserrat', size: 11, bold: true, color: { argb: 'FF047857' } };

      if (chartItem.explanation) {
        const expCell = dashSheet.getCell(startRow + 1, 2);
        expCell.value = sanitizeTextCellForExport(`What this means: ${chartItem.explanation}`);
        expCell.font = mutedFont;
        dashSheet.mergeCells(startRow + 1, 2, startRow + 1, 5);
        expCell.alignment = { wrapText: true, vertical: 'top' };
        dashSheet.getRow(startRow + 1).height = 40;
      }

      const rawBase64 = chartItem.dataUrl.replace(/^data:image\/png;base64,/, '');
      if (rawBase64) {
        const imageId = wb.addImage({ base64: rawBase64, extension: 'png' });
        dashSheet.addImage(imageId, {
          tl: { col: 1, row: startRow + 2 },
          ext: { width: 760, height: 340 },
        });
      }
    });
  }

  // =========================================================================
  // 5. CALCULATIONS (Live Formulas with Non-Additive Role Protection)
  // =========================================================================
  const cleanChunks = Math.max(1, Math.ceil(input.cleanRows.length / EXCEL_MAX_DATA_ROWS));
  const lastCleanDataRow = Math.max(2, input.cleanRows.length + 1);
  const calcSheet = wb.addWorksheet(sanitizeSheetName('Calculations'));
  applyReportPrintSetup(calcSheet, true);
  const calcHeaders = ['Column', 'Role', 'Valid Count', 'Excluded / N/A', 'Sum (Excel Formula)', 'Average (Excel Formula)', 'Median', 'Min', 'Max', 'Analytical Note'];
  calcSheet.addRow(calcHeaders);
  styleTableHeaderRow(calcSheet, 1, calcHeaders.length, true);
  const numericOrScoreCols = input.profiles.filter(
    (p) => p.type === 'number' || p.type === 'currency' || p.role === 'measure' || p.role === 'score' || p.role === 'year',
  );
  numericOrScoreCols.forEach((p, rIdx) => {
    const summary = computeColumnSummary(input.cleanRows, p.name, input.issues, p);
    const additive = isAdditiveMeasureRole(p);
    const colIdxInClean = input.headers.indexOf(p.name) + 2;
    const colLetter = columnIndexToLetter(colIdxInClean);
    const rangeRef = `'Clean Data'!${colLetter}2:${colLetter}${lastCleanDataRow}`;
    const row = calcSheet.addRow([
      sanitizeTextCellForExport(p.name),
      p.role,
      summary.includedRows,
      summary.excludedOrInvalidRows,
      !additive
        ? `N/A (${p.role} role — never summed)`
        : cleanChunks === 1 && summary.sum !== null
          ? { formula: `SUM(${rangeRef})`, result: summary.sum }
          : summary.sum ?? '',
      cleanChunks === 1 && summary.average !== null
        ? { formula: `AVERAGE(${rangeRef})`, result: summary.average }
        : summary.average ?? '',
      summary.median ?? '',
      summary.min ?? '',
      summary.max ?? '',
      sanitizeTextCellForExport(
        summary.warning ?? (additive ? 'Additive measure OK' : `Non-additive ${p.role}: Mean/Median/Min/Max only`),
      ),
    ]);
    row.font = bodyFont;
    row.height = 22;
    for (let c = 1; c <= calcHeaders.length; c++) {
      const cell = row.getCell(c);
      cell.border = thinBorder;
      if (rIdx % 2 === 1) cell.fill = softGreenZebra;
    }
    row.getCell(1).font = boldBodyFont;
    const colFmt = numFmtForCol(p.name);
    if (additive) row.getCell(5).numFmt = colFmt;
    else row.getCell(5).font = mutedFont;
    row.getCell(6).numFmt = colFmt;
    row.getCell(7).numFmt = colFmt;
    row.getCell(8).numFmt = colFmt;
    row.getCell(9).numFmt = colFmt;
    if (summary.excludedOrInvalidRows > 0) {
      row.getCell(4).fill = amberCellFill;
      row.getCell(4).font = { ...boldBodyFont, color: { argb: 'FF92400E' } };
    } else {
      row.getCell(10).fill = positiveCellFill;
      row.getCell(10).font = { ...boldBodyFont, color: { argb: 'FF065F46' } };
    }
  });
  autoSizeColumns(calcSheet, calcHeaders, numericOrScoreCols.map((p) => [p.name, p.role, 0, 0, 0, 0, 0, 0, 0, 'OK']), 13, 38);

  // =========================================================================
  // 6. CLEAN DATA (One native Excel Table, records only, NO TOTAL row)
  // =========================================================================
  const totalCleanCells = input.cleanRows.length * Math.max(1, input.headers.length + 1);
  const useRichCleanStyle =
    input.cleanRows.length <= RICH_STYLE_ROW_LIMIT && totalCleanCells <= RICH_STYLE_CELL_LIMIT;

  for (let ch = 0; ch < cleanChunks; ch++) {
    const tabName = cleanChunks === 1 ? 'Clean Data' : `Clean Data ${ch + 1}`;
    const cleanSheet = wb.addWorksheet(sanitizeSheetName(tabName));
    const cleanHeaders = ['Original Row #', ...input.headers];
    const sliceStart = ch * EXCEL_MAX_DATA_ROWS;
    const sliceEnd = Math.min(input.cleanRows.length, (ch + 1) * EXCEL_MAX_DATA_ROWS);
    const sliceLen = sliceEnd - sliceStart;

    const useNativeExcelTable = ch === 0 && sliceLen > 0 && sliceLen <= EXCEL_TABLE_ROW_LIMIT;

    if (useNativeExcelTable) {
      const tableRows = input.cleanRows.slice(sliceStart, sliceEnd).map((rec) => [
        rec.originalRowNumber,
        ...input.headers.map((h) => toExcelNativeValue(rec.values[h] ?? '', profileMap.get(h))),
      ]);
      cleanSheet.addTable({
        name: 'CleanDataTable',
        ref: 'A1',
        headerRow: true,
        totalsRow: false,
        style: { theme: 'TableStyleMedium7', showRowStripes: true },
        columns: cleanHeaders.map((h) => ({ name: sanitizeTextCellForExport(h), filterButton: true })),
        rows: tableRows,
      });
      styleTableHeaderRow(cleanSheet, 1, cleanHeaders.length, false);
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
          row.font = bodyFont;
          row.height = 20;
          input.headers.forEach((h, idx) => {
            const cell = row.getCell(idx + 2);
            cell.border = thinBorder;
            cell.alignment = { vertical: 'middle', wrapText: (rec.values[h] ?? '').length > 42 };
            if (rec.filledCells[h]) {
              cell.fill = infoFill;
              cell.font = { ...boldBodyFont, color: { argb: 'FF1E3A8A' } };
              cell.note = 'Filled with user approval';
            }
          });
        }
      }
    } else {
      cleanSheet.addRow(cleanHeaders.map((h) => sanitizeTextCellForExport(h)));
      styleTableHeaderRow(cleanSheet, 1, cleanHeaders.length, true);
      input.headers.forEach((h, idx) => {
        const p = profileMap.get(h);
        if (p && (p.type === 'currency' || p.type === 'number' || p.type === 'date' || p.role === 'year')) {
          cleanSheet.getColumn(idx + 2).numFmt = numFmtForCol(h);
        }
      });
      for (let rIdx = 0; rIdx < sliceLen; rIdx++) {
        const rec = input.cleanRows[sliceStart + rIdx];
        const vals = [
          rec.originalRowNumber,
          ...input.headers.map((h) => toExcelNativeValue(rec.values[h] ?? '', profileMap.get(h))),
        ];
        const row = cleanSheet.addRow(vals);
        if (useRichCleanStyle) {
          row.font = bodyFont;
          for (let c = 1; c <= cleanHeaders.length; c++) {
            const cell = row.getCell(c);
            cell.border = thinBorder;
            if (rIdx % 2 === 1) cell.fill = softGreenZebra;
          }
        } else if (rIdx > 0 && rIdx % EXPORT_YIELD_CHUNK === 0) {
          await yieldExportLoop();
        }
      }
    }

    autoSizeColumns(
      cleanSheet,
      cleanHeaders,
      input.cleanRows.slice(sliceStart, sliceStart + 60).map((r) => [r.originalRowNumber, ...input.headers.map((h) => r.values[h] ?? '')]),
    );
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export async function generatePdfBlob(input: ExportBundleInput): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const isDark = input.pdfTheme === 'dark';
  const currency = getCountryCurrency(input.countryCode ?? input.workbook.countryCode);
  const desc = generateFileDescription(
    input.workbook,
    input.headers,
    input.cleanRows,
    input.profiles,
    input.issues,
    input.businessContextOverride,
  );
  const charts = await resolveCharts(input, desc.domainKey, isDark);
  const executive = generateExecutiveAdvice(
    input.cleanRows,
    input.profiles,
    input.issues,
    input.health.score,
    input.reconciliation.balanced,
  );
  const domainKpis =
    input.domainKpis && input.domainKpis.length > 0
      ? input.domainKpis
      : computeDomainKpis(input.cleanRows, input.profiles, desc.domainKey, currency);
  const scorecards = computeColumnQualityScorecards(input.headers, input.cleanRows, input.profiles, input.issues);
  const { checks: finalChecks } = evaluateFinalChecks({
    reconciliation: input.reconciliation,
    profiles: input.profiles,
    issues: input.issues,
    cleanRows: input.cleanRows,
    originalRows: input.originalRows,
    hasRevenueColumn: desc.hasRevenueColumn,
    statementsText: executive.statements.join(' '),
    chartsCount: Math.max(charts.length, 1),
    kpisCount: domainKpis.length,
  });

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: input.pdfPageSize,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  const bg = isDark ? [10, 18, 20] : [244, 249, 251];
  const cardBg = isDark ? [17, 28, 32] : [255, 255, 255];
  const textCol = isDark ? [231, 242, 244] : [15, 31, 33];
  const mutedCol = isDark ? [152, 180, 187] : [70, 95, 99];
  const emeraldCol = isDark ? [52, 211, 153] : [4, 120, 87];
  const blueCol = isDark ? [56, 189, 248] : [29, 78, 216];
  const redCol = isDark ? [251, 113, 133] : [220, 38, 38];
  const borderCol = isDark ? [35, 55, 62] : [204, 221, 227];

  const paintPageBg = () => {
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.rect(0, 0, pageW, pageH, 'F');
  };

  const heading = (title: string) => {
    doc.setFillColor(emeraldCol[0], emeraldCol[1], emeraldCol[2]);
    doc.rect(margin, margin, 5, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(textCol[0], textCol[1], textCol[2]);
    doc.text(title, margin + 14, margin + 14);
    doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
    doc.line(margin, margin + 26, pageW - margin, margin + 26);
  };

  // Page 1: Cover & Scope
  paintPageBg();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(24);
  const titleLines: string[] = doc.splitTextToSize(input.workbook.fileName.replace(/\.[^.]+$/, '').replace(/_+/g, ' '), pageW - margin * 2);
  const bandH = 140 + titleLines.length * 28;
  doc.setFillColor(4, 120, 87);
  doc.rect(0, 0, pageW, bandH, 'F');
  doc.setFillColor(42, 120, 214);
  doc.rect(0, bandH, pageW, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.text(titleLines, margin, 116);
  doc.setFontSize(11);
  doc.text(`EXECUTIVE ANALYST REPORT · ${desc.detectedDomain.toUpperCase()}`, margin, 76);
  const y0 = bandH + 34;
  let y = y0;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
  doc.text(`Sheet: ${input.sheetName} · Country / Currency: ${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode})` : ''}`, margin, y);
  doc.text(`Generated: ${new Date().toLocaleString()} · Filters: ${input.activeFiltersSummary}`, margin, y + 16);
  doc.text(`Source File Lock (SHA-256): ${input.workbook.sha256.slice(0, 28)}...`, margin, y + 32);

  y += 58;
  doc.setFillColor(cardBg[0], cardBg[1], cardBg[2]);
  doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
  const qLinesList = desc.businessQuestions.map((q, idx) => doc.splitTextToSize(`${idx + 1}. ${q}`, pageW - margin * 2 - 28));
  const contextBoxH = 96 + qLinesList.reduce((s, l) => s + l.length * 13 + 4, 0);
  doc.roundedRect(margin, y, pageW - margin * 2, contextBoxH, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(textCol[0], textCol[1], textCol[2]);
  doc.text('Before Analysing — Scope & Business Questions', margin + 14, y + 22);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
  const grainLines = doc.splitTextToSize(`One row represents: ${desc.rowRepresents}`, pageW - margin * 2 - 28);
  const audLines = doc.splitTextToSize(`Prepared for: ${desc.reportAudience}`, pageW - margin * 2 - 28);
  doc.text(grainLines, margin + 14, y + 40);
  doc.text(audLines, margin + 14, y + 40 + grainLines.length * 13 + 4);

  let qy = y + 40 + (grainLines.length + audLines.length) * 13 + 12;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(textCol[0], textCol[1], textCol[2]);
  doc.text('Business Questions Answered:', margin + 14, qy);
  qy += 14;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
  qLinesList.forEach((lines) => {
    doc.text(lines, margin + 14, qy);
    qy += lines.length * 13 + 4;
  });

  // Page 2: One-Page Executive Summary & Domain KPIs (with definition + N)
  doc.addPage();
  paintPageBg();
  heading('Executive Summary');
  let exY = margin + 40;

  const kpiCols = 2;
  const kCardW = (pageW - margin * 2 - 12) / kpiCols;
  const kCardH = 74;
  domainKpis.slice(0, 6).forEach((k, idx) => {
    const col = idx % kpiCols;
    const row = Math.floor(idx / kpiCols);
    const x = margin + col * (kCardW + 12);
    const ky = exY + row * (kCardH + 10);
    doc.setFillColor(cardBg[0], cardBg[1], cardBg[2]);
    doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
    doc.roundedRect(x, ky, kCardW, kCardH, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
    doc.text(k.title, x + 12, ky + 18);

    doc.setFontSize(15);
    doc.setTextColor(emeraldCol[0], emeraldCol[1], emeraldCol[2]);
    doc.text(doc.splitTextToSize(k.value, kCardW - 24)[0] ?? k.value, x + 12, ky + 38);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
    const defLine = doc.splitTextToSize(`${k.definition} (N = ${k.recordCount.toLocaleString()})`, kCardW - 24).slice(0, 2);
    doc.text(defLine, x + 12, ky + 52);
  });

  const kRows = Math.ceil(Math.min(domainKpis.length, 6) / 2);
  exY += kRows * (kCardH + 10) + 12;

  doc.setFillColor(cardBg[0], cardBg[1], cardBg[2]);
  doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const stmtBlocks = executive.statements.map((s) => doc.splitTextToSize(`• ${s}`, pageW - margin * 2 - 28));
  const stmtBoxH = Math.min(pageH - exY - margin, Math.max(96, 36 + stmtBlocks.reduce((s, b) => s + b.length * 13 + 5, 0)));
  doc.roundedRect(margin, exY, pageW - margin * 2, stmtBoxH, 8, 8, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(textCol[0], textCol[1], textCol[2]);
  doc.text('Key Findings & Data Health Overview', margin + 14, exY + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
  let sy = exY + 40;
  for (const lines of stmtBlocks) {
    if (sy + lines.length * 13 > exY + stmtBoxH - 10) break;
    doc.text(lines, margin + 14, sy);
    sy += lines.length * 13 + 5;
  }

  // Charts Pages (2 per page with "What this means")
  if (charts.length > 0) {
    const boxW = pageW - margin * 2;
    const chartsPerPage = 2;
    for (let i = 0; i < charts.length; i += chartsPerPage) {
      doc.addPage();
      paintPageBg();
      heading(i === 0 ? 'Key Charts' : 'Key Charts (continued)');
      let cy = margin + 40;

      const slice = charts.slice(i, i + chartsPerPage);
      for (const img of slice) {
        const explText =
          img.explanation ||
          buildDetailedChartExplanation(
            { id: 'c', title: img.title, type: 'bar', categoryColumn: input.headers[0] ?? '', valueColumn: input.headers[0] ?? '', visible: true },
            input.cleanRows,
            input.profiles,
            currency,
          );
        const explLines = doc.splitTextToSize(`What this means: ${explText}`, boxW - 28).slice(0, 4);
        const explH = explLines.length * 12 + 12;
        const cardH = 250 + explH;

        doc.setFillColor(cardBg[0], cardBg[1], cardBg[2]);
        doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
        doc.roundedRect(margin, cy, boxW, cardH, 8, 8, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(emeraldCol[0], emeraldCol[1], emeraldCol[2]);
        doc.text(doc.splitTextToSize(img.title, boxW - 28)[0] ?? img.title, margin + 14, cy + 20);

        try {
          const props = doc.getImageProperties(img.dataUrl);
          const scale = Math.min((boxW - 28) / props.width, 206 / props.height);
          const w = props.width * scale;
          doc.addImage(img.dataUrl, 'PNG', (pageW - w) / 2, cy + 28, w, props.height * scale, undefined, 'FAST');
        } catch {
          // ignore invalid image
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(textCol[0], textCol[1], textCol[2]);
        doc.text(explLines, margin + 14, cy + 248);

        cy += cardH + 16;
      }
    }
  }

  // Page: Recommendations & Evidence
  doc.addPage();
  paintPageBg();
  heading('Recommendations & Action Plan');

  autoTable(doc, {
    startY: margin + 40,
    margin: { left: margin, right: margin },
    head: [['Recommendation', 'Evidence & Analytical Rationale']],
    body: executive.advice.map((a) => [a.heading, a.detail]),
    theme: 'grid',
    headStyles: { fillColor: [emeraldCol[0], emeraldCol[1], emeraldCol[2]], textColor: isDark ? [5, 38, 27] : [255, 255, 255] },
    styles: {
      fontSize: 8.8,
      cellPadding: 6,
      textColor: [textCol[0], textCol[1], textCol[2]],
      fillColor: [cardBg[0], cardBg[1], cardBg[2]],
      lineColor: [borderCol[0], borderCol[1], borderCol[2]],
    },
  });

  const afterAdviceY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 220) + 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(textCol[0], textCol[1], textCol[2]);
  doc.text('Prioritized Action Roadmap', margin, afterAdviceY);

  autoTable(doc, {
    startY: afterAdviceY + 10,
    margin: { left: margin, right: margin },
    head: [['Priority', 'Action Step', 'Expected Impact']],
    body: executive.actionPlan.map((p) => [p.priority, p.action, p.expectedImpact]),
    theme: 'grid',
    headStyles: { fillColor: [blueCol[0], blueCol[1], blueCol[2]], textColor: isDark ? [10, 18, 20] : [255, 255, 255] },
    styles: {
      fontSize: 8.8,
      cellPadding: 6,
      textColor: [textCol[0], textCol[1], textCol[2]],
      fillColor: [cardBg[0], cardBg[1], cardBg[2]],
      lineColor: [borderCol[0], borderCol[1], borderCol[2]],
    },
  });

  // Page: Data Quality Scorecard & Limitations
  doc.addPage();
  paintPageBg();
  heading('Data Quality Scorecard');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
  const qualNoteLines = doc.splitTextToSize(
    `Health Score: ${input.health.score}/100 (see the flagged items below). Outlier method: Tukey 1.5 × IQR applied strictly to measures and scores. Placeholder zeros on salaries/compensations are flagged separately as Not Applicable (N/A) and never silently altered. Correlations indicate statistical association only, never causation.`,
    pageW - margin * 2,
  );
  doc.text(qualNoteLines, margin, margin + 42);

  autoTable(doc, {
    startY: margin + 42 + qualNoteLines.length * 12 + 8,
    margin: { left: margin, right: margin },
    head: [['Column', 'Role', 'Blanks', 'Invalid', 'Dup', 'Wrong Col', 'Multi-Val', 'Outliers']],
    body: scorecards.map((s) => [
      s.column,
      s.role,
      String(s.blankCount),
      String(s.invalidCount),
      String(s.duplicateCount),
      String(s.wrongColumnCount),
      String(s.multiValueCount),
      String(s.outlierCount),
    ]),
    theme: 'grid',
    headStyles: { fillColor: [emeraldCol[0], emeraldCol[1], emeraldCol[2]], textColor: isDark ? [5, 38, 27] : [255, 255, 255] },
    styles: {
      fontSize: 8.2,
      cellPadding: 5,
      textColor: [textCol[0], textCol[1], textCol[2]],
      fillColor: [cardBg[0], cardBg[1], cardBg[2]],
      lineColor: [borderCol[0], borderCol[1], borderCol[2]],
    },
  });

  // Page: Data Dictionary & Final Verification Checks
  doc.addPage();
  paintPageBg();
  heading('Appendix: Column Definitions');

  autoTable(doc, {
    startY: margin + 40,
    margin: { left: margin, right: margin },
    head: [['Column', 'Role', 'Type', 'Additive SUM?', 'Meaning']],
    body: input.profiles.slice(0, 18).map((p) => {
      const roleMeta = desc.columnRolesSummary.find((c) => c.column === p.name);
      return [
        p.name,
        p.role,
        p.type,
        isAdditiveMeasureRole(p) ? 'Yes' : 'No',
        roleMeta?.note ?? '',
      ];
    }),
    theme: 'grid',
    headStyles: { fillColor: [blueCol[0], blueCol[1], blueCol[2]], textColor: isDark ? [10, 18, 20] : [255, 255, 255] },
    styles: {
      fontSize: 8.2,
      cellPadding: 5,
      textColor: [textCol[0], textCol[1], textCol[2]],
      fillColor: [cardBg[0], cardBg[1], cardBg[2]],
      lineColor: [borderCol[0], borderCol[1], borderCol[2]],
    },
  });

  const afterDictY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260) + 22;
  if (afterDictY > pageH - 180) {
    doc.addPage();
    paintPageBg();
  }
  const chkStartY = afterDictY > pageH - 180 ? margin + 14 : afterDictY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(textCol[0], textCol[1], textCol[2]);
  doc.text('Final Verification Checks (Pass / Fail With Evidence)', margin, chkStartY);

  autoTable(doc, {
    startY: chkStartY + 10,
    margin: { left: margin, right: margin },
    head: [['Verification Check', 'Status', 'Evidence']],
    body: finalChecks.map((c) => [c.label, c.passed ? 'PASS' : 'REVIEW', c.evidence]),
    theme: 'grid',
    headStyles: { fillColor: [emeraldCol[0], emeraldCol[1], emeraldCol[2]], textColor: isDark ? [5, 38, 27] : [255, 255, 255] },
    styles: {
      fontSize: 8.2,
      cellPadding: 5,
      textColor: [textCol[0], textCol[1], textCol[2]],
      fillColor: [cardBg[0], cardBg[1], cardBg[2]],
      lineColor: [borderCol[0], borderCol[1], borderCol[2]],
    },
  });

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(mutedCol[0], mutedCol[1], mutedCol[2]);
    doc.setDrawColor(borderCol[0], borderCol[1], borderCol[2]);
    doc.line(margin, pageH - 30, pageW - margin, pageH - 30);
    doc.text('Data Health Executive Report', margin, pageH - 18);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 18, { align: 'right' });
  }

  return doc.output('blob');
}

export async function generateExportZipBlob(input: ExportBundleInput): Promise<Blob> {
  const baseName = sanitizeFileName(input.workbook.fileName.replace(/\.(xlsx|xls|csv)$/i, ''));
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const [xlsxBlob, pdfBlob] = await Promise.all([generateExcelBlob(input), generatePdfBlob(input)]);
  zip.file(`${baseName}_data_health.xlsx`, xlsxBlob);
  zip.file(`${baseName}_data_health_report.pdf`, pdfBlob);
  if (input.includeOriginalInZip && input.workbook.rawBytesBase64) {
    zip.file(`original_untouched_${input.workbook.fileName}`, base64ToUint8Array(input.workbook.rawBytesBase64));
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function runExportDownload(
  mode: 'excel' | 'pdf' | 'both',
  input: ExportBundleInput,
): Promise<{ fileName: string; sizeBytes: number }> {
  const baseName = sanitizeFileName(input.workbook.fileName.replace(/\.(xlsx|xls|csv)$/i, ''));

  if (mode === 'excel') {
    const xlsxBlob = await generateExcelBlob(input);
    const outName = `${baseName}_data_health.xlsx`;
    triggerDownload(xlsxBlob, outName);
    return { fileName: outName, sizeBytes: xlsxBlob.size };
  }

  if (mode === 'pdf') {
    const pdfBlob = await generatePdfBlob(input);
    const outName = `${baseName}_data_health_report.pdf`;
    triggerDownload(pdfBlob, outName);
    return { fileName: outName, sizeBytes: pdfBlob.size };
  }

  const zipBlob = await generateExportZipBlob(input);
  const outName = `${baseName}_data_health_bundle.zip`;
  triggerDownload(zipBlob, outName);
  return { fileName: outName, sizeBytes: zipBlob.size };
}
