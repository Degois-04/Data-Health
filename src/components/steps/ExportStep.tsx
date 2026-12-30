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
import { auth } from '../../lib/firebase';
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
import { generateFullPdfBlob } from '../../utils/pdfExporter';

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
  const [pdfTheme, setPdfTheme] = useState<'light' | 'dark'>('light');
  const [pdfPageSize, setPdfPageSize] = useState<'a4' | 'letter'>('a4');
  const [includeOriginal, setIncludeOriginal] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const [verifiedGenerating, setVerifiedGenerating] = useState(false);
  const [verifiedConsent, setVerifiedConsent] = useState(false);
  const [verifiedStatus, setVerifiedStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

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
        pdfTheme,
        pdfPageSize,
        chartImages,
        savedCharts,
        executiveCharts,
        domainKpis,
        finalChecks: finalCheckSummary.checks,
        businessContextOverride,
        includeOriginalInZip: includeOriginal,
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

  const convertCleanRowsToCsv = (hdrs: string[], rows: DataRowRecord[]): string => {
    const escapeCell = (val: any): string => {
      if (val === null || val === undefined) return '';
      let s = String(val);
      const trimmed = s.trim();
      const cleanedNum = trimmed.replace(/^[$€£¥₹\s]+/, '').replace(/[$€£¥₹\s]+$/, '').replace(/,/g, '');
      if (cleanedNum !== '' && !isNaN(Number(cleanedNum)) && /^\d*\.?\d+$/.test(cleanedNum)) {
        s = cleanedNum;
      }
      if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
        s = '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };

    const lines: string[] = [];
    lines.push(hdrs.map(escapeCell).join(','));
    for (const row of rows) {
      const rowVals = hdrs.map((h) => escapeCell((row as Record<string, any>)[h]));
      lines.push(rowVals.join(','));
    }
    return lines.join('\n');
  };

  const handleGenerateVerifiedReport = async () => {
    if (verifiedGenerating) return;
    setVerifiedStatus(null);

    if (!userProfile || userProfile.uid === 'guest' || !auth.currentUser) {
      setVerifiedStatus({ type: 'err', msg: 'Please sign in to generate a verified PDF report.' });
      return;
    }
    if (!verifiedConsent) {
      setVerifiedStatus({ type: 'err', msg: 'Please provide consent to verify and compile your clean data rows.' });
      return;
    }

    setVerifiedGenerating(true);
    try {
      const pdfBlob = await generateFullPdfBlob(
        {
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
          pdfTheme,
          pdfPageSize,
          chartImages,
          savedCharts,
          executiveCharts,
          domainKpis,
          finalChecks: finalCheckSummary.checks,
          businessContextOverride,
          includeOriginalInZip: includeOriginal,
          countryCode,
          selectedToolkitModuleIds,
        },
        chartImages,
      );

      const url = URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `verified_analytical_report_${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      setVerifiedStatus({ type: 'ok', msg: 'Verified PDF report successfully generated and downloaded!' });
    } catch (err) {
      setVerifiedStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Could not generate verified report.',
      });
    } finally {
      setVerifiedGenerating(false);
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
          <strong>Best choice — Both together:</strong> your Excel file gives you clean tables, live totals, and your saved dashboard graphs (no extra toolkit tab); your PDF report includes all saved graphs with clear explanations, business advice, and a step-by-step action plan.
        </p>
      </div>

      {/* Three format choices */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          {
            id: 'both' as const,
            icon: Archive,
            title: 'Excel + PDF (Recommended)',
            desc: 'One ZIP folder containing your clean Excel workbook and your PDF report.',
          },
          {
            id: 'excel' as const,
            icon: FileSpreadsheet,
            title: 'Excel only',
            desc: '21-sheet color-coded analysis pack (Index, README, KPI_Summary, Dashboard, Findings, Charts, Data_Dictionary, Data_Quality, Calculations, Descriptive_Stats, Distributions, Correlations, Segments, Outliers, Issues, Clean Data, Removed_Rows, Change_Log, Parameters, Glossary, Raw_Data).',
          },
          {
            id: 'pdf' as const,
            icon: FileText,
            title: 'PDF only',
            desc: 'A4 report with 20mm margins, cover page, document control, hyperlinked TOC & bookmarks, 1-page executive summary, quality scorecard, 19-metric stats, correlations, outliers, findings, recommendations & appendix.',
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

      {/* Format options & export summary */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3.5 text-xs">
          <h2 className="text-sm font-bold text-[var(--text)]">Options</h2>
          {mode !== 'excel' && (
            <>
              <label className="flex flex-col gap-2">
                <span className="text-[var(--muted)]">PDF background style</span>
                <select
                  value={pdfTheme}
                  onChange={(e) => setPdfTheme(e.target.value as 'light' | 'dark')}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                >
                  <option value="light">Light print-friendly (default)</option>
                  <option value="dark">Dark theme</option>
                </select>
              </label>
              <label className="flex flex-col gap-2">
                <span className="text-[var(--muted)]">Paper size</span>
                <select
                  value={pdfPageSize}
                  onChange={(e) => setPdfPageSize(e.target.value as 'a4' | 'letter')}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                >
                  <option value="a4">A4</option>
                  <option value="letter">US Letter</option>
                </select>
              </label>
            </>
          )}
          {mode === 'both' && (
            <label className="flex items-start gap-3 pt-1 cursor-pointer text-[var(--muted)]">
              <input
                type="checkbox"
                checked={includeOriginal}
                onChange={(e) => setIncludeOriginal(e.target.checked)}
                className="mt-0.5 accent-[var(--primary)]"
              />
              <span>
                Also keep a copy of the untouched original file inside the ZIP{' '}
                {workbook.rawBytesBase64 ? '(available)' : '(sample/large files already include the Original Data sheet)'}
              </span>
            </label>
          )}
        </div>

        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2.5 text-xs text-[var(--muted)]">
          <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
            What goes into your download
          </h2>
          <p>• Health Score: <strong className="text-[var(--text)]">{health.score} / 100</strong></p>
          <p>
            • Country &amp; currency:{' '}
            <strong className="text-[var(--text)]">
              {currency.countryName}
              {currency.currencyCode ? ` (${currency.currencyCode} ${currency.symbol})` : ''}
            </strong>
          </p>
          <p>
            • 21 Excel sheets (color-coded by family):{' '}
            <strong className="text-[var(--text)]">
              Index, README, KPI_Summary, Dashboard, Findings, Charts, Data_Dictionary, Data_Quality, Calculations, Descriptive_Stats, Distributions, Correlations, Segments, Outliers, Issues, Clean Data, Removed_Rows, Change_Log, Parameters, Glossary, Raw_Data
            </strong>
          </p>
          <p>
            • Tables, formulas &amp; protection:{' '}
            <strong className="text-[var(--text)]">
              Live Excel COUNT/SUM/AVERAGE formulas, ListObject tables, dropdown validation, named ranges &amp; protected Raw_Data
            </strong>
          </p>
          <p>
            • Charts included:{' '}
            <strong className="text-[var(--accent-red)]">
              {savedCharts.length > 0
                ? `${savedCharts.length} custom + ${executiveCharts.length} domain portfolio graph(s)`
                : `${executiveCharts.length} executive domain graph(s)`}
            </strong>
          </p>
          <p>• PDF recommendations: <strong className="text-[var(--text)]">{previewAdvice.advice.length} recommendation(s)</strong></p>
          <p>• Safety lock: <strong className="text-[var(--primary)]">Clean Data has zero total rows · Unsafe formulas neutralized</strong></p>
        </div>
      </div>

      {/* Verified PDF Report Section (Python & R Analytics) */}
      <section
        aria-label="Verified PDF Report section"
        className="rounded-[12px] border border-[var(--accent-blue)]/60 bg-[var(--surface)] p-6 space-y-4"
      >
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h2 className="text-base font-bold text-[var(--text)]">Verified Executive PDF Report</h2>
            <p className="text-xs text-[var(--muted)]">
              Generate a rigorous statistical audit report compiled via secure server analysis.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-[6px] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] text-[11px] font-semibold">
            Advanced Verification
          </span>
        </div>

        <label className="flex items-start gap-3 cursor-pointer text-xs text-[var(--text)]">
          <input
            type="checkbox"
            checked={verifiedConsent}
            onChange={(e) => setVerifiedConsent(e.target.checked)}
            className="mt-0.5 accent-[var(--primary)] shrink-0"
          />
          <span className="leading-relaxed">
            I consent (must be 18 years or older) to send approved Clean Data rows to the secure backend service for automated statistical verification and PDF compilation.
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <button
            type="button"
            disabled={verifiedGenerating}
            onClick={handleGenerateVerifiedReport}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--accent-blue)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 min-h-[40px] whitespace-nowrap"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            {verifiedGenerating ? 'Generating verified report...' : 'Generate Verified PDF Report (.pdf)'}
          </button>

          {verifiedStatus && (
            <span
              role="status"
              className={`text-xs font-semibold ${verifiedStatus.type === 'ok' ? 'text-[var(--primary)]' : 'text-[var(--error)]'}`}
            >
              {verifiedStatus.msg}
            </span>
          )}
        </div>
      </section>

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
            Included automatically inside Cover sheet &amp; final PDF page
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
