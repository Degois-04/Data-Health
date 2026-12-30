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
import { TraceableInsight } from './analysisEngine';
import {
  buildExecutiveDashboardCharts,
  renderChartImagesForList,
} from './chartGenerator';
import { getCountryCurrency } from './currencies';
import { generateFullExcelBlob } from './excelExporter';
import { generateFileDescription } from './fileDescription';
import { sanitizeFileName, sanitizeTextCellForExport } from './formulaSafety';
import { generateFullPdfBlob } from './pdfExporter';
import { buildAnalysisReportArtifact } from './reportArtifact';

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

function buildSharedArtifact(input: ExportBundleInput) {
  return buildAnalysisReportArtifact({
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
}

export async function generateExcelBlob(input: ExportBundleInput): Promise<Blob> {
  const artifact = buildSharedArtifact(input);
  const charts = await resolveCharts(input, artifact.domainKey, false);
  return generateFullExcelBlob(input, charts, artifact);
}

export async function generatePdfBlob(input: ExportBundleInput): Promise<Blob> {
  const artifact = buildSharedArtifact(input);
  const charts = await resolveCharts(input, artifact.domainKey, input.pdfTheme === 'dark');
  return generateFullPdfBlob(input, charts, artifact);
}

export async function generateExportZipBlob(input: ExportBundleInput): Promise<Blob> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  // Compute ONE single analysis artifact so Excel and PDF figures match identically
  const sharedArtifact = buildSharedArtifact(input);
  const [lightCharts, pdfCharts] = await Promise.all([
    resolveCharts(input, sharedArtifact.domainKey, false),
    input.pdfTheme === 'dark' ? resolveCharts(input, sharedArtifact.domainKey, true) : Promise.resolve(null),
  ]);
  const [xlsxBlob, pdfBlob] = await Promise.all([
    generateFullExcelBlob(input, lightCharts, sharedArtifact),
    generateFullPdfBlob(input, pdfCharts ?? lightCharts, sharedArtifact),
  ]);
  zip.file('DATA_HEALTH_PROFESSIONAL_ANALYSIS.xlsx', xlsxBlob);
  zip.file('DATA_HEALTH_PROFESSIONAL_ANALYTICAL_REPORT.pdf', pdfBlob);
  if (input.includeOriginalInZip && input.workbook.rawBytesBase64) {
    zip.file(`original_untouched_${input.workbook.fileName}`, base64ToUint8Array(input.workbook.rawBytesBase64));
  }
  return zip.generateAsync({ type: 'blob' });
}

export async function runExportDownload(
  mode: 'excel' | 'pdf' | 'both',
  input: ExportBundleInput,
): Promise<{ fileName: string; sizeBytes: number }> {
  if (mode === 'excel') {
    const xlsxBlob = await generateExcelBlob(input);
    const outName = 'DATA_HEALTH_PROFESSIONAL_ANALYSIS.xlsx';
    triggerDownload(xlsxBlob, outName);
    return { fileName: outName, sizeBytes: xlsxBlob.size };
  }

  if (mode === 'pdf') {
    const pdfBlob = await generatePdfBlob(input);
    const outName = 'DATA_HEALTH_PROFESSIONAL_ANALYTICAL_REPORT.pdf';
    triggerDownload(pdfBlob, outName);
    return { fileName: outName, sizeBytes: pdfBlob.size };
  }

  const zipBlob = await generateExportZipBlob(input);
  const outName = 'DATA_HEALTH_PROFESSIONAL_BUNDLE.zip';
  triggerDownload(zipBlob, outName);
  return { fileName: outName, sizeBytes: zipBlob.size };
}
