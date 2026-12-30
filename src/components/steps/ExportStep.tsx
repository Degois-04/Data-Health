import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Lightbulb,
} from 'lucide-react';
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
  UserProfile,
  WorkbookSource,
} from '../../types/data';
import {
  computeDomainKpis,
  evaluateFinalChecks,
  generateExecutiveAdvice,
  TraceableInsight,
} from '../../utils/analysisEngine';
import { buildExecutiveDashboardCharts } from '../../utils/chartGenerator';
import { getCountryCurrency } from '../../utils/currencies';
import { runExportDownload } from '../../utils/exporters';
import { generateFileDescription } from '../../utils/fileDescription';

interface ExportStepProps {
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
  chartImages: { title: string; dataUrl: string; explanation?: string }[];
  savedCharts: DashboardChartConfig[];
  countryCode: string;
  selectedToolkitModuleIds: number[];
  businessContextOverride?: BusinessContextOverride;
  userProfile?: UserProfile | null;
  onExportCompleted: (mode: 'excel' | 'pdf' | 'both', fileName: string) => void;
}

export function ExportStep({
  workbook,
  sheetName,
  headers,
  originalRows,
  cleanRows,
  excludedRows,
  issues,
  changeLog,
  profiles,
  health,
  reconciliation,
  insights,
  activeFiltersSummary,
  chartImages,
  savedCharts,
  countryCode,
  selectedToolkitModuleIds,
  businessContextOverride,
  userProfile,
  onExportCompleted,
}: ExportStepProps) {
  const [mode, setMode] = useState<'both' | 'excel' | 'pdf'>('both');
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);


  const currency = useMemo(() => getCountryCurrency(countryCode), [countryCode]);

  const desc = useMemo(
    () => generateFileDescription(workbook, headers, cleanRows, profiles, issues, businessContextOverride),
    [workbook, headers, cleanRows, profiles, issues, businessContextOverride],
  );

  const domainKpis = useMemo<DomainKpiCard[]>(
    () => computeDomainKpis(cleanRows, profiles, desc.domainKey, currency),
    [cleanRows, profiles, desc.domainKey, currency],
  );

  const executiveCharts = useMemo(
    () => buildExecutiveDashboardCharts(headers, cleanRows, profiles, desc.domainKey, currency),
    [headers, cleanRows, profiles, desc.domainKey, currency],
  );

  const previewAdvice = useMemo(
    () => generateExecutiveAdvice(cleanRows, profiles, issues, health.score, reconciliation.balanced),
    [cleanRows, profiles, issues, health.score, reconciliation.balanced],
  );

  const finalCheckSummary = useMemo<{ checks: FinalCheckItem[]; allPassed: boolean }>(
    () =>
      evaluateFinalChecks({
        reconciliation,
        profiles,
        issues,
        cleanRows,
        originalRows,
        hasRevenueColumn: desc.hasRevenueColumn,
        statementsText: previewAdvice.statements.join(' '),
        chartsCount: Math.max(savedCharts.length + executiveCharts.length, chartImages.length, 1),
        kpisCount: domainKpis.length,
      }),
    [
      reconciliation,
      profiles,
      issues,
      cleanRows,
      originalRows,
      desc.hasRevenueColumn,
      previewAdvice.statements,
      savedCharts.length,
      executiveCharts.length,
      chartImages.length,
      domainKpis.length,
    ],
  );

  const handleGenerate = async () => {
    if (generating) return;
    setGenerating(true);
    setStatus(null);
    try {
      const result = await runExportDownload(mode, {
        workbook,
        sheetName,
        headers,
        originalRows,
        cleanRows,
        excludedRows,
        issues,
        changeLog,
        profiles,
        health,
        reconciliation,
        insights,
        activeFiltersSummary,
        pdfTheme: 'light',
        pdfPageSize: 'a4',
        chartImages,
        savedCharts,
        executiveCharts,
        domainKpis,
        finalChecks: finalCheckSummary.checks,
        businessContextOverride,
        includeOriginalInZip: false,
        countryCode,
        selectedToolkitModuleIds,
      });
      setStatus({
        type: 'ok',
        msg: `Downloaded ${result.fileName} (${(result.sizeBytes / 1024).toFixed(1)} KB).`,
      });
      onExportCompleted(mode, result.fileName);
    } catch (err) {
      setStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not build your download. Please try again.',
      });
    } finally {
      setGenerating(false);
    }
  };


  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">06. Download your files</h1>
        <p className="text-sm text-[var(--muted)]">
          Get a clean, colorful Excel file with your saved graphs plus a plain-English PDF report filled with advice and next steps.
        </p>
      </div>

      {/* Format advice banner */}
      <div className="rounded-[12px] border border-[var(--accent-blue)]/50 bg-[var(--surface)] p-4 flex items-start gap-3 text-xs text-[var(--text)]">
        <CheckCircle2 className="w-5 h-5 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          <strong>Best choice — Both together:</strong> your Excel file gives you a clean 2-sheet workbook (<strong>Dashboard</strong> with figures, explanations &amp; graphs + color-coded <strong>Clean Data</strong>); your PDF report includes the executive summary, color-coded tables, and all graphs with plain-English explanations.
        </p>
      </div>

      {/* Three format choices */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            id: 'both' as const,
            icon: Archive,
            title: 'Excel + PDF (Recommended)',
            desc: 'One ZIP folder containing your clean 2-sheet Excel workbook and your chart-enriched PDF report.',
          },
          {
            id: 'excel' as const,
            icon: FileSpreadsheet,
            title: 'Excel only',
            desc: 'Clean 2-sheet Excel workbook: Dashboard (KPI figures, plain-English explanations & visual graphs) + Clean Data (profit/loss color-coded cells, explicit minus signs, no tracking IDs or flags).',
          },
          {
            id: 'pdf' as const,
            icon: FileText,
            title: 'PDF only',
            desc: 'Large-print, print-ready PDF report featuring color-coded KPI summary, dashboard interpretation, recommendations, and all visual graphs with plain-English explanations.',
          },
        ].map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMode(opt.id)}
              aria-pressed={active}
              className={`text-left rounded-[12px] border p-5 space-y-2.5 transition-colors bg-[var(--surface)] ${
                active
                  ? 'border-[var(--accent-blue)] ring-1 ring-[var(--accent-blue)]'
                  : 'border-[var(--border)] hover:border-[var(--muted)]'
              }`}
            >
              <Icon className="w-5 h-5 text-[var(--accent-blue)]" aria-hidden="true" />
              <div className="font-bold text-sm text-[var(--text)]">{opt.title}</div>
              <p className="text-xs text-[var(--muted)] leading-relaxed">{opt.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Export summary */}
      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5 text-xs text-[var(--muted)]">
        <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
          What goes into your download
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2">
          <p>• Health Score: <strong className="text-[var(--text)]">{health.score} / 100</strong></p>
          <p>
            • 2 clean Excel sheets:{' '}
            <strong className="text-[var(--text)]">
              Dashboard (KPI figures, explanations &amp; embedded graphs) + Clean Data (no original row, row_id or _flags)
            </strong>
          </p>
          <p>
            • Cell color coding:{' '}
            <strong className="text-[var(--text)]">
              Green = Profit / Positive · Red = Loss / Negative (-) · Orange = Cost · Amber = Missing
            </strong>
          </p>
          <p>
            • Charts &amp; explanations included:{' '}
            <strong className="text-[var(--accent-red)]">
              {savedCharts.length > 0
                ? `${savedCharts.length} custom + ${executiveCharts.length} domain portfolio graph(s)`
                : `${executiveCharts.length} executive domain graph(s)`}
            </strong>
          </p>
          <p>• PDF recommendations: <strong className="text-[var(--text)]">{previewAdvice.advice.length} recommendation(s)</strong></p>
          <p>• Safety lock: <strong className="text-[var(--primary)]">Negative signs preserved explicitly · Unsafe formulas neutralized</strong></p>
        </div>
      </div>


      {/* Final Verification Checks (Pass / Review with evidence) */}
      <section
        aria-label="Final verification checks"
        className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text)]">
            Final Analyst Verification Checks ({finalCheckSummary.checks.filter((c) => c.passed).length}/{finalCheckSummary.checks.length} Passed)
          </h2>
          <span className="text-xs text-[var(--muted)]">
            Verified automatically before Excel &amp; PDF export
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {finalCheckSummary.checks.map((chk) => (
            <div
              key={chk.id}
              className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 flex items-start gap-2.5"
            >
              {chk.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="min-w-0 space-y-0.5">
                <div className="font-bold text-[var(--text)] flex items-center gap-2">
                  <span>{chk.label}</span>
                  <span className={chk.passed ? 'text-[var(--primary)] font-mono text-[11px]' : 'text-[var(--warning)] font-mono text-[11px]'}>
                    [{chk.passed ? 'PASS' : 'REVIEW'}]
                  </span>
                </div>
                <p className="text-[11px] text-[var(--muted)] leading-snug">{chk.evidence}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          disabled={generating}
          onClick={handleGenerate}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-sm font-semibold hover:opacity-90 disabled:opacity-60 min-h-[46px] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          {generating
            ? 'Preparing charts & files...'
            : mode === 'both'
              ? 'Download Excel + PDF (.zip)'
              : mode === 'excel'
                ? 'Download Excel (.xlsx)'
                : 'Download PDF (.pdf)'}
        </button>

        {status && (
          <span
            role="status"
            className={`text-xs font-semibold ${status.type === 'ok' ? 'text-[var(--primary)]' : 'text-[var(--error)]'}`}
          >
            {status.msg}
          </span>
        )}
      </div>
    </div>
  );
}
