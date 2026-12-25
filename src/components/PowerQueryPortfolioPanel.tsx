import { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  FileCode2,
  FolderKanban,
  Layers,
  Lock,
  Sparkles,
} from 'lucide-react';
import { ColumnProfile, DataIssue, DataRowRecord } from '../types/data';
import { generateExecutiveAdvice } from '../utils/analysisEngine';
import { sanitizeFileName } from '../utils/formulaSafety';
import {
  buildPowerQuerySteps,
  computeColumnQuality,
  generateDaxMeasures,
  generateExcelFormulaTemplates,
  generatePortfolioBriefMarkdown,
  generatePowerQueryM,
} from '../utils/powerQueryBuilder';

interface PowerQueryPortfolioPanelProps {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  healthScore: number;
  reconciliationBalanced: boolean;
  onLoadPortfolioSample?: () => Promise<void>;
  loadingPortfolio?: boolean;
}

type PanelTab = 'power_query' | 'formulas_dax' | 'portfolio';

function downloadTextFile(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFileName(filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function PowerQueryPortfolioPanel({
  fileName,
  sheetName,
  headers,
  rows,
  profiles,
  issues,
  healthScore,
  reconciliationBalanced,
  onLoadPortfolioSample,
  loadingPortfolio = false,
}: PowerQueryPortfolioPanelProps) {
  const [tab, setTab] = useState<PanelTab>('power_query');
  const [selectedStepId, setSelectedStepId] = useState<string>('source');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const buildInput = useMemo(
    () => ({
      fileName,
      sheetName,
      headers,
      rows,
      profiles,
      issues,
      healthScore,
      reconciliationBalanced,
    }),
    [fileName, sheetName, headers, rows, profiles, issues, healthScore, reconciliationBalanced],
  );

  const columnQuality = useMemo(
    () => computeColumnQuality(rows, profiles, issues),
    [rows, profiles, issues],
  );

  const steps = useMemo(() => buildPowerQuerySteps(buildInput), [buildInput]);
  const mScript = useMemo(() => generatePowerQueryM(buildInput), [buildInput]);
  const formulas = useMemo(
    () => generateExcelFormulaTemplates(headers, profiles, sheetName),
    [headers, profiles, sheetName],
  );
  const daxMeasures = useMemo(
    () => generateDaxMeasures(headers, profiles, sheetName),
    [headers, profiles, sheetName],
  );
  const portfolioMd = useMemo(() => generatePortfolioBriefMarkdown(buildInput), [buildInput]);
  const executive = useMemo(
    () => generateExecutiveAdvice(rows, profiles, issues, healthScore, reconciliationBalanced),
    [rows, profiles, issues, healthScore, reconciliationBalanced],
  );

  const activeStep = steps.find((s) => s.id === selectedStepId) ?? steps[0];
  const baseName = fileName.replace(/\.(xlsx|xls|csv)$/i, '');

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <section
      aria-label="Power Query, Formulas, DAX, and Portfolio Case Study"
      className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
    >
      {/* Header & Tabs */}
      <div className="px-5 py-4 border-b border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 min-w-0 max-w-xl">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--text)]">
              Power Query, DAX &amp; Portfolio Project
            </h2>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Generate repeatable Power Query M steps, tailored Excel formulas &amp; Data Model DAX measures, and a complete portfolio case study for <strong className="text-[var(--text)]">{fileName}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0" role="tablist" aria-label="Power Query and Portfolio tabs">
          {[
            { id: 'power_query' as const, label: 'Power Query', icon: Database },
            { id: 'formulas_dax' as const, label: 'Formulas & DAX', icon: Code2 },
            { id: 'portfolio' as const, label: 'Portfolio', icon: Briefcase },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] text-xs font-semibold border transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Power Query */}
      {tab === 'power_query' && (
        <div className="p-5 space-y-5">
          {/* Column Profiling strip */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[var(--text)]">Column profiling quality</span>
              <span className="text-[var(--muted)] tabular-nums">
                Green: Valid · Amber: Empty · Red: Error
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {columnQuality.slice(0, 12).map((col) => (
                <div
                  key={col.column}
                  className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--text)] truncate" title={col.column}>
                        {col.column}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--muted)] flex items-center gap-1">
                        {col.isProtectedText && <Lock className="w-3 h-3 text-[var(--accent-blue)]" aria-hidden="true" />}
                        {col.mType}
                      </div>
                    </div>
                    <span className="text-[11px] text-[var(--muted)] tabular-nums whitespace-nowrap">
                      {col.uniqueCount} unique
                    </span>
                  </div>

                  {/* Quality bar */}
                  <div className="h-2 rounded-full overflow-hidden flex bg-[var(--surface-subtle)]" role="img" aria-label={`${col.column}: ${col.validPct}% valid, ${col.emptyPct}% empty, ${col.errorPct}% error`}>
                    <div className="h-full bg-[var(--primary)]" style={{ width: `${col.validPct}%` }} />
                    <div className="h-full bg-[var(--warning)]" style={{ width: `${col.emptyPct}%` }} />
                    <div className="h-full bg-[var(--error)]" style={{ width: `${col.errorPct}%` }} />
                  </div>

                  <div className="flex items-center justify-between text-[11px] tabular-nums text-[var(--muted)]">
                    <span className="text-[var(--primary)] font-medium">Valid {col.validPct}%</span>
                    <span>Empty {col.emptyPct}%</span>
                    <span className={col.errorPct > 0 ? 'text-[var(--error)] font-semibold' : ''}>
                      Error {col.errorPct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Applied Steps & Live M Code */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
              <div className="text-xs font-bold text-[var(--text)]">Applied Steps (Query Editor)</div>
              <ol className="space-y-1.5">
                {steps.map((step, idx) => {
                  const selected = activeStep?.id === step.id;
                  return (
                    <li key={step.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedStepId(step.id)}
                        className={`w-full text-left px-3 py-2 rounded-[8px] border text-xs transition-colors flex items-start gap-2.5 ${
                          selected
                            ? 'border-[var(--accent-blue)] bg-[var(--surface)] text-[var(--text)]'
                            : 'border-transparent hover:border-[var(--border)] text-[var(--muted)]'
                        }`}
                      >
                        <span className="font-mono text-[11px] font-bold text-[var(--accent-blue)] mt-0.5 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold text-[var(--text)]">{step.name}</span>
                          <span className="block text-[11px] font-mono text-[var(--muted)] truncate">
                            {step.mFunction}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>

            <div className="lg:col-span-7 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
                  <FileCode2 className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                  <span>Power Query M Script (.pq)</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('m_script', mScript)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--accent-blue)]"
                  >
                    {copiedId === 'm_script' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                        Copy M script
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(mScript, `${baseName}_PowerQuery.pq`)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download .pq
                  </button>
                </div>
              </div>

              {activeStep && (
                <div className="text-xs text-[var(--muted)] border-l-2 border-[var(--accent-blue)] pl-3">
                  <strong className="text-[var(--text)]">{activeStep.name}:</strong> {activeStep.description}
                </div>
              )}

              <pre className="flex-1 overflow-auto max-h-[290px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
                {mScript}
              </pre>
              <p className="text-[11px] text-[var(--muted)]">
                In Excel: <strong>Data → Get Data → From Other Sources → Blank Query → Advanced Editor</strong>, then paste this script and update the local file path.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Formulas & DAX */}
      {tab === 'formulas_dax' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Excel Formulas */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)]">
              Ready-to-paste Excel formulas
            </h3>
            <div className="space-y-2.5">
              {formulas.map((f) => (
                <div
                  key={f.id}
                  className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text)]">
                      {f.label}{' '}
                      <span className="font-normal text-[var(--muted)]">· {f.category}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(f.id, f.formula)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-blue)] hover:underline"
                    >
                      {copiedId === f.id ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                      {copiedId === f.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block font-mono text-[11px] text-[var(--text)] bg-[var(--surface)] border border-[var(--border)] rounded-[6px] px-2.5 py-1.5 overflow-x-auto whitespace-nowrap">
                    {f.formula}
                  </code>
                  <p className="text-[11px] text-[var(--muted)]">{f.purpose}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Power Pivot DAX Measures */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[var(--text)]">
              Power Pivot / Data Model DAX measures
            </h3>
            <div className="space-y-2.5">
              {daxMeasures.map((m) => (
                <div
                  key={m.id}
                  className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text)]">
                      {m.name}{' '}
                      <span className="font-normal font-mono text-[11px] text-[var(--muted)]">({m.formatHint})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy(m.id, m.dax)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-blue)] hover:underline"
                    >
                      {copiedId === m.id ? <Check className="w-3 h-3" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                      {copiedId === m.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <code className="block font-mono text-[11px] text-[var(--text)] bg-[var(--surface)] border border-[var(--border)] rounded-[6px] px-2.5 py-1.5 overflow-x-auto whitespace-nowrap">
                    {m.dax}
                  </code>
                  <p className="text-[11px] text-[var(--muted)]">{m.purpose}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Portfolio Case Study */}
      {tab === 'portfolio' && (
        <div className="p-5 space-y-5">
          {/* End-to-end blueprint */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { step: '01', title: 'Raw Source', detail: `${rows.length} rows × ${headers.length} columns kept read-only.` },
              { step: '02', title: 'Power Query', detail: `${steps.length} repeatable M steps with column quality checks.` },
              { step: '03', title: 'Formulas & DAX', detail: `${formulas.length} Excel formulas + ${daxMeasures.length} Data Model measures.` },
              { step: '04', title: 'Dashboard', detail: 'Clean visual dashboard automatically built from your data.' },
              { step: '05', title: 'Executive Pack', detail: 'Excel workbook, PDF action plan, .pq script & case study.' },
            ].map((stage) => (
              <div key={stage.step} className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1 text-xs">
                <div className="font-mono text-[11px] font-bold text-[var(--accent-blue)]">Stage {stage.step}</div>
                <div className="font-bold text-[var(--text)]">{stage.title}</div>
                <p className="text-[11px] text-[var(--muted)] leading-relaxed">{stage.detail}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                  <FolderKanban className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                  <span>Generated Portfolio Case Study</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy('portfolio_md', portfolioMd)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--accent-blue)]"
                  >
                    {copiedId === 'portfolio_md' ? <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />}
                    {copiedId === 'portfolio_md' ? 'Copied' : 'Copy Markdown'}
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadTextFile(portfolioMd, `${baseName}_Portfolio_Case_Study.md`, 'text/markdown;charset=utf-8')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download .md
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs text-[var(--muted)] leading-relaxed">
                <div className="font-semibold text-[var(--text)]">Headline Statements</div>
                <ul className="space-y-1 list-disc pl-4">
                  {executive.statements.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2 text-xs text-[var(--muted)] leading-relaxed pt-2 border-t border-[var(--border)]">
                <div className="font-semibold text-[var(--text)]">Prioritized Actions</div>
                <ul className="space-y-1.5">
                  {executive.actionPlan.slice(0, 3).map((item, idx) => (
                    <li key={idx}>
                      <strong className="text-[var(--primary)]">{item.priority}:</strong> {item.action}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-[10px] border border-[var(--accent-blue)]/40 bg-[var(--bg)] p-4 flex flex-col justify-between gap-4 text-xs">
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-bold text-sm text-[var(--text)]">
                  <Sparkles className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                  <span>Call Center Capstone Sample</span>
                </div>
                <p className="text-[var(--muted)] leading-relaxed">
                  Practice or showcase a complete business analytics portfolio using our multi-sheet Call Center dataset (Call Logs + Agent Directory) with SLA compliance, resolution rate, handle time, wait time, and CSAT score.
                </p>
                <p className="text-[11px] text-[var(--muted)]">
                  Includes leading-zero Call IDs, intentional whitespace/casing issues, a duplicate row, and a missing handle time so Power Query and Health Check demonstrate real cleaning value.
                </p>
              </div>
              {onLoadPortfolioSample && (
                <button
                  type="button"
                  disabled={loadingPortfolio}
                  onClick={onLoadPortfolioSample}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--accent-blue)] text-[var(--accent-blue)] font-semibold hover:bg-[var(--accent-blue)] hover:text-white transition-colors disabled:opacity-50"
                >
                  <Briefcase className="w-4 h-4" aria-hidden="true" />
                  {loadingPortfolio ? 'Loading portfolio...' : 'Load Call Center portfolio'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
