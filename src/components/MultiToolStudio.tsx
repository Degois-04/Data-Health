import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  BrainCircuit,
  Check,
  Code2,
  Copy,
  FileCode2,
  LayoutGrid,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { ColumnProfile, DataRowRecord } from '../types/data';
import {
  buildInBrowserPythonSummary,
  buildInBrowserRSummary,
  buildMlReadinessPlan,
  generatePythonAnalysisScript,
  generateRAnalysisScript,
  generateTableauGuideMarkdown,
} from '../utils/advancedAnalytics';

interface MultiToolStudioProps {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
}

type StudioTab = 'python' | 'r' | 'tableau';

export function MultiToolStudio({
  fileName,
  sheetName,
  headers,
  rows,
  profiles,
}: MultiToolStudioProps) {
  const [tab, setTab] = useState<StudioTab>('python');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const mlTargetOptions = useMemo(
    () =>
      profiles
        .filter(
          (p) =>
            !p.isProtectedText &&
            (p.type === 'number' ||
              p.type === 'currency' ||
              (p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 25)),
        )
        .map((p) => p.name),
    [profiles],
  );

  const [targetColumn, setTargetColumn] = useState<string>('');

  const input = useMemo(
    () => ({ fileName, sheetName, headers, rows, profiles }),
    [fileName, sheetName, headers, rows, profiles],
  );

  const mlPlan = useMemo(
    () => buildMlReadinessPlan(input, targetColumn || undefined),
    [input, targetColumn],
  );

  useEffect(() => {
    if (!targetColumn && mlPlan.targetColumn) {
      setTargetColumn(mlPlan.targetColumn);
    }
  }, [mlPlan.targetColumn, targetColumn]);

  const activeTarget = useDeferredValue(targetColumn || mlPlan.targetColumn || '');
  const resolvedTarget = activeTarget || undefined;
  const pySummary = useMemo(
    () => (tab === 'python' ? buildInBrowserPythonSummary(input, resolvedTarget) : ''),
    [tab, input, resolvedTarget],
  );
  const pyScript = useMemo(
    () => (tab === 'python' ? generatePythonAnalysisScript(input, resolvedTarget) : ''),
    [tab, input, resolvedTarget],
  );
  const rSummary = useMemo(
    () => (tab === 'r' ? buildInBrowserRSummary(input, resolvedTarget) : ''),
    [tab, input, resolvedTarget],
  );
  const rScript = useMemo(
    () => (tab === 'r' ? generateRAnalysisScript(input, resolvedTarget) : ''),
    [tab, input, resolvedTarget],
  );
  const tableauGuide = useMemo(
    () => (tab === 'tableau' ? generateTableauGuideMarkdown(input) : ''),
    [tab, input],
  );

  const dimensions = useMemo(
    () => profiles.filter((p) => p.type !== 'number' && p.type !== 'currency').map((p) => p.name),
    [profiles],
  );
  const measures = useMemo(
    () => profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name),
    [profiles],
  );

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section
      aria-label="Machine Learning Ready Python, R, and Tableau Studio"
      className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
    >
      <div className="px-5 py-4 border-b border-[var(--border)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0 max-w-xl">
            <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
              <Terminal className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
              <span>Machine Learning Ready — Python, R &amp; Tableau</span>
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Prepares your cleaned data for machine learning models automatically in Python (scikit-learn) and R (tidymodels) — nothing extra is added to your Excel download.
            </p>
          </div>

          <div
            className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0"
            role="tablist"
            aria-label="Machine learning languages and tools"
          >
            {[
              { id: 'python' as const, label: 'Python (ML Ready)', icon: Code2 },
              { id: 'r' as const, label: 'R (ML Ready)', icon: FileCode2 },
              { id: 'tableau' as const, label: 'Tableau Guide', icon: LayoutGrid },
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
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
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
      </div>

      {/* Interactive Machine Learning Preparation Summary */}
      <div className="px-5 py-4 border-b border-[var(--border)] bg-[var(--bg)]/70 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <BrainCircuit className="w-5 h-5 text-[var(--accent-red)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-[var(--text)]">ML Readiness Score:</span>
                <span className="font-mono font-extrabold text-[var(--primary)] tabular-nums">
                  {mlPlan.readinessScore} / 100
                </span>
                <span className="text-[var(--muted)]">· {mlPlan.readinessLabel}</span>
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                Task: <strong className="text-[var(--text)]">{mlPlan.problemType}</strong> · Train/Test split:{' '}
                <strong className="text-[var(--text)]">
                  {mlPlan.trainRows.toLocaleString()} train / {mlPlan.testRows.toLocaleString()} test rows
                </strong>
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs shrink-0">
            <span className="font-semibold text-[var(--text)] whitespace-nowrap">What to predict:</span>
            <select
              aria-label="Choose target column for machine learning"
              value={activeTarget ?? ''}
              onChange={(e) => setTargetColumn(e.target.value)}
              className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] min-w-[160px]"
            >
              {mlTargetOptions.length === 0 ? (
                <option value="">No target column yet</option>
              ) : (
                mlTargetOptions.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))
              )}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
          {mlPlan.stepsSummary.map((line) => (
            <div
              key={line}
              className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex items-start gap-2 text-[var(--muted)] leading-snug"
            >
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{line}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Python Tab */}
      {tab === 'python' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
            <div className="text-xs font-bold text-[var(--text)]">
              Live Python &amp; ML preparation preview (runs in browser)
            </div>
            <pre className="overflow-auto max-h-[300px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
              {pySummary}
            </pre>
          </div>
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text)]">
                Copyable Python + scikit-learn ML pipeline
              </span>
              <button
                type="button"
                onClick={() => handleCopy('py_code', pyScript)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--accent-blue)] whitespace-nowrap shrink-0"
              >
                {copiedId === 'py_code' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                )}
                {copiedId === 'py_code' ? 'Copied' : 'Copy Python'}
              </button>
            </div>
            <pre className="overflow-auto max-h-[300px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
              {pyScript}
            </pre>
          </div>
        </div>
      )}

      {/* R Tab */}
      {tab === 'r' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
            <div className="text-xs font-bold text-[var(--text)]">
              Live R &amp; ML preparation preview (runs in browser)
            </div>
            <pre className="overflow-auto max-h-[300px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
              {rSummary}
            </pre>
          </div>
          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[var(--text)]">
                Copyable R (tidyverse + tidymodels) ML script
              </span>
              <button
                type="button"
                onClick={() => handleCopy('r_code', rScript)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--accent-blue)] whitespace-nowrap shrink-0"
              >
                {copiedId === 'r_code' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                )}
                {copiedId === 'r_code' ? 'Copied' : 'Copy R'}
              </button>
            </div>
            <pre className="overflow-auto max-h-[300px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
              {rScript}
            </pre>
          </div>
        </div>
      )}

      {/* Tableau Tab */}
      {tab === 'tableau' && (
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3 text-xs">
            <div className="font-bold text-[var(--text)]">How columns map in Tableau</div>
            <div className="space-y-1.5">
              <div className="font-semibold text-[var(--accent-blue)]">
                Groups &amp; labels ({dimensions.length})
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                {dimensions.length > 0 ? dimensions.join(', ') : 'None found'}
              </p>
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[var(--border)]">
              <div className="font-semibold text-[var(--primary)]">
                Numbers to measure ({measures.length})
              </div>
              <p className="text-[var(--muted)] leading-relaxed">
                {measures.length > 0 ? measures.join(', ') : 'None found'}
              </p>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--text)]">
              <span>Ready-to-copy formulas &amp; chart setup</span>
              <button
                type="button"
                onClick={() => handleCopy('tableau_md', tableauGuide)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] font-semibold hover:border-[var(--accent-blue)] whitespace-nowrap shrink-0"
              >
                {copiedId === 'tableau_md' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
                )}
                {copiedId === 'tableau_md' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-auto max-h-[260px] rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 text-[11px] font-mono text-[var(--text)] leading-relaxed whitespace-pre">
              {tableauGuide}
            </pre>
          </div>
        </div>
      )}
    </section>
  );
}
