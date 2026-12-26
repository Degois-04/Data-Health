import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Download,
  Info,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  ColumnProfile,
  ColumnRole,
  ColumnType,
  DataIssue,
  DataRowRecord,
  HealthScoreBreakdown,
  IssueCategory,
  IssueSeverity,
  ValidationRuleConfig,
} from '../../types/data';
import { computeColumnQualityScorecards, isAdditiveMeasureRole } from '../../utils/dataEngine';
import { exportIssuesCsv } from '../../utils/exporters';

interface CheckStepProps {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  health: HealthScoreBreakdown;
  rules: ValidationRuleConfig;
  onOverrideType: (column: string, type: ColumnType) => void;
  onOverrideRole?: (column: string, role: ColumnRole) => void;
  onUpdateRules: (rules: ValidationRuleConfig) => void;
  onContinue: () => void;
  onAiConsentUsed: () => void;
}

const COLUMN_TYPES: ColumnType[] = ['text', 'number', 'currency', 'date', 'email', 'phone', 'id', 'boolean'];
const COLUMN_ROLES: ColumnRole[] = ['id', 'category', 'date', 'measure', 'score', 'year', 'text'];

export function CheckStep({
  fileName,
  sheetName,
  headers,
  rows,
  profiles,
  issues,
  health,
  rules,
  onOverrideType,
  onOverrideRole,
  onUpdateRules,
  onContinue,
  onAiConsentUsed,
}: CheckStepProps) {
  const [categoryFilter, setCategoryFilter] = useState<IssueCategory | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<IssueSeverity | 'all'>('all');
  const [viewMode, setViewMode] = useState<'issues' | 'scorecard' | 'grid' | 'rules'>('issues');
  const [gridPage, setGridPage] = useState(0);
  const GRID_PAGE_SIZE = 100;

  const scorecards = useMemo(
    () => computeColumnQualityScorecards(headers, rows, profiles, issues),
    [headers, rows, profiles, issues],
  );

  // Consent-gated AI plain-language summary
  const [aiConsent, setAiConsent] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const filteredIssues = useMemo(
    () =>
      issues.filter((i) => {
        if (categoryFilter !== 'all' && i.category !== categoryFilter) return false;
        if (severityFilter !== 'all' && i.severity !== severityFilter) return false;
        return true;
      }),
    [issues, categoryFilter, severityFilter],
  );

  // Lookup cell -> highest severity issue for grid highlighting
  const cellIssueMap = useMemo(() => {
    const map = new Map<string, DataIssue>();
    const rank: Record<IssueSeverity, number> = { critical: 3, warning: 2, info: 1 };
    for (const iss of issues) {
      if (categoryFilter !== 'all' && iss.category !== categoryFilter) continue;
      if (severityFilter !== 'all' && iss.severity !== severityFilter) continue;
      const key = `${iss.rowId}::${iss.column}`;
      const existing = map.get(key);
      if (!existing || rank[iss.severity] > rank[existing.severity]) {
        map.set(key, iss);
      }
    }
    return map;
  }, [issues, categoryFilter, severityFilter]);

  const missingCount = issues.filter((i) => i.category === 'missing').length;
  const invalidCount = issues.filter((i) => i.category === 'invalid').length;
  const dupCount = issues.filter((i) => i.category === 'duplicate').length;

  const requestAiExplanation = async () => {
    if (!aiConsent) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const counts = new Map<string, { rule: string; severity: IssueSeverity; count: number }>();
      for (const iss of issues) {
        const key = `${iss.severity}:${iss.rule}`;
        const cur = counts.get(key) ?? { rule: iss.rule, severity: iss.severity, count: 0 };
        cur.count++;
        counts.set(key, cur);
      }
      const res = await fetch('/api/gemini/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consentConfirmed: true,
          healthScore: health.score,
          rowCount: rows.length,
          columnCount: headers.length,
          issueBreakdown: Array.from(counts.values()).slice(0, 25),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Could not reach the explanation service.');
      } else {
        setAiSummary(data.text);
        onAiConsentUsed();
      }
    } catch {
      setAiError('Connection interrupted while generating the explanation.');
    } finally {
      setAiLoading(false);
    }
  };

  const severityMeta = (sev: IssueSeverity) => {
    if (sev === 'critical') {
      return { Icon: AlertCircle, label: 'Critical', cls: 'text-[var(--error)] bg-[var(--error-bg)]' };
    }
    if (sev === 'warning') {
      return { Icon: AlertTriangle, label: 'Warning', cls: 'text-[var(--warning)] bg-[var(--warning-bg)]' };
    }
    return { Icon: Info, label: 'Info', cls: 'text-[var(--info)] bg-[var(--info-bg)]' };
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">02. Data health report</h1>
          <p className="text-sm text-[var(--muted)]">
            Inspect every flagged issue in <strong className="text-[var(--text)]">{sheetName}</strong>. Nothing has been changed yet.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => exportIssuesCsv(issues, fileName)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)]"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Download issue report
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
          >
            Review fixes in Clean
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Clear alert when data is missing or invalid */}
      {(missingCount > 0 || invalidCount > 0) && (
        <div
          role="alert"
          className="rounded-[12px] border border-[var(--warning)] bg-[var(--warning-bg)] p-4 flex items-start gap-3 text-xs text-[var(--warning)]"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <div className="font-bold">Heads up: missing or invalid values detected</div>
            <p>
              Found {missingCount} missing item(s) and {invalidCount} invalid item(s). Review them below or in Step 03 before sharing totals or charts.
            </p>
          </div>
        </div>
      )}

      {/* Health Score & Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--muted)]">Data Health Score</span>
            <span className="text-3xl font-extrabold tabular-nums text-[var(--text)]">
              {health.score}
              <span className="text-base font-medium text-[var(--muted)]"> / 100</span>
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
            <div
              className="h-full transition-all duration-300"
              style={{
                width: `${health.score}%`,
                backgroundColor:
                  health.score >= 80 ? 'var(--primary)' : health.score >= 55 ? 'var(--warning)' : 'var(--error)',
              }}
            />
          </div>
          <p className="text-[11px] text-[var(--muted)] leading-relaxed">
            Formula: <span className="font-mono">{health.formula}</span>
          </p>
          <p className="text-[11px] text-[var(--muted)] tabular-nums">
            Deductions: −{health.deductionBlanks} blanks ({health.blankCount}) · −{health.deductionCritical} critical · −{health.deductionWarning} warning · −{health.deductionInfo} info
          </p>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Rows', val: rows.length, sub: 'loaded' },
            { label: 'Columns', val: headers.length, sub: 'detected' },
            { label: 'Missing', val: missingCount, sub: 'blanks/tokens' },
            { label: 'Invalid', val: invalidCount, sub: 'format/errors' },
            { label: 'Duplicates', val: dupCount, sub: 'repeats' },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-center gap-1"
            >
              <span className="text-xs font-medium text-[var(--muted)]">{item.label}</span>
              <span className="text-2xl font-bold tabular-nums text-[var(--text)] leading-tight">{item.val}</span>
              <span className="text-[11px] text-[var(--muted)]">{item.sub}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Consent-Gated AI Explanation */}
      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--text)]">
            <Sparkles className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            Quick plain-English summary (counts only, no private cells)
          </div>
          <button
            type="button"
            disabled={!aiConsent || aiLoading}
            onClick={requestAiExplanation}
            className="px-3 py-1.5 rounded-[8px] border border-[var(--primary)] text-[var(--primary)] text-xs font-semibold hover:bg-[var(--primary)] hover:text-[var(--on-primary)] transition-colors disabled:opacity-40"
          >
            {aiLoading ? 'Generating...' : 'Explain issues'}
          </button>
        </div>
        <label className="flex items-start gap-3 text-xs text-[var(--muted)] cursor-pointer">
          <input
            type="checkbox"
            checked={aiConsent}
            onChange={(e) => setAiConsent(e.target.checked)}
            className="mt-0.5 accent-[var(--primary)]"
          />
          <span>
            I agree to send only overall issue counts (no cell values, names, or emails) to summarize the main problems in plain language.
          </span>
        </label>
        {aiError && <p className="text-xs text-[var(--error)]">{aiError}</p>}
        {aiSummary && (
          <div className="text-xs leading-relaxed text-[var(--text)] bg-[var(--surface-subtle)] border border-[var(--border)] rounded-[8px] p-3 whitespace-pre-wrap">
            {aiSummary}
          </div>
        )}
      </div>

      {/* Column Profile Cards */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-[var(--text)]">Column profiles & type overrides</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {profiles.map((p) => (
            <div key={p.name} className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
              <div className="space-y-0.5 min-h-[34px]">
                <div className="font-bold text-xs text-[var(--text)] truncate" title={p.name}>
                  {p.name}
                </div>
                <div
                  className={`text-[10px] font-semibold ${
                    !isAdditiveMeasureRole(p) ? 'text-[var(--accent-blue)]' : 'text-[var(--primary)]'
                  }`}
                >
                  {p.role === 'measure'
                    ? 'Additive measure · Safe to SUM'
                    : p.isProtectedText
                      ? 'ID / code locked safely · Never summed'
                      : `Role: ${p.role} · Never summed`}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1.5 text-[11px] text-[var(--muted)]">
                  <span>Type</span>
                  <select
                    aria-label={`Column type for ${p.name}`}
                    value={p.type}
                    onChange={(e) => onOverrideType(p.name, e.target.value as ColumnType)}
                    className="w-full px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-xs"
                  >
                    {COLUMN_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-[11px] text-[var(--muted)]">
                  <span>Role</span>
                  <select
                    aria-label={`Column role for ${p.name}`}
                    value={p.role}
                    onChange={(e) => onOverrideRole?.(p.name, e.target.value as ColumnRole)}
                    className="w-full px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-xs"
                  >
                    {COLUMN_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] tabular-nums text-[var(--muted)]">
                <span>Filled: <strong className="text-[var(--text)]">{p.filledPct}%</strong></span>
                <span>Unique: <strong className="text-[var(--text)]">{p.uniqueCount}</strong></span>
                <span className="truncate col-span-2" title={`${p.min ?? '—'} → ${p.max ?? '—'}`}>
                  Range: {p.min ?? '—'} → {p.max ?? '—'}
                </span>
              </div>

              {/* Mini distribution bars */}
              <div className="space-y-1 pt-1">
                {p.distribution.slice(0, 3).map((d) => (
                  <div key={d.label} className="flex items-center gap-2 text-[10px]">
                    <span className="truncate w-20 text-[var(--muted)]" title={d.label}>
                      {d.label}
                    </span>
                    <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--primary)]"
                        style={{ width: `${Math.max(8, (d.count / Math.max(1, p.totalRows)) * 100)}%` }}
                      />
                    </div>
                    <span className="tabular-nums text-[var(--muted)] w-5 text-right">{d.count}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* View switcher & Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="inline-flex flex-wrap p-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
          {[
            { id: 'issues' as const, label: `Issue List (${filteredIssues.length})` },
            { id: 'scorecard' as const, label: `Quality Scorecard (${scorecards.length})` },
            { id: 'grid' as const, label: 'Highlighted Table' },
            { id: 'rules' as const, label: 'Validation Rules' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewMode(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-[6px] whitespace-nowrap ${
                viewMode === tab.id
                  ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(viewMode === 'issues' || viewMode === 'grid') && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as IssueSeverity | 'all')}
              className="px-2.5 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="all">All severities</option>
              <option value="critical">Critical only</option>
              <option value="warning">Warning only</option>
              <option value="info">Info / Outliers</option>
            </select>

            <select
              aria-label="Filter by issue type"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as IssueCategory | 'all')}
              className="px-2.5 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option value="all">All issue types</option>
              <option value="missing">Missing</option>
              <option value="invalid">Invalid</option>
              <option value="inconsistent">Inconsistent</option>
              <option value="duplicate">Duplicates</option>
              <option value="outlier">Outliers (review)</option>
            </select>
          </div>
        )}
      </div>

      {/* Issues list grouped by severity */}
      {viewMode === 'issues' && (
        <div className="space-y-4">
          {filteredIssues.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--muted)]">
              No issues match the selected filter.
            </div>
          ) : (
            (['critical', 'warning', 'info'] as IssueSeverity[]).map((sev) => {
              const items = filteredIssues.filter((i) => i.severity === sev);
              if (items.length === 0) return null;
              const { Icon, label, cls } = severityMeta(sev);
              return (
                <div key={sev} className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-bold ${cls}`}>
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      {label}
                    </span>
                    <span className="text-xs text-[var(--muted)] tabular-nums">{items.length} item(s)</span>
                  </div>
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="sticky top-0 bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                        <tr>
                          <th className="py-2 px-3">Cell</th>
                          <th className="py-2 px-3">Column</th>
                          <th className="py-2 px-3">Current value</th>
                          <th className="py-2 px-3">Explanation</th>
                          <th className="py-2 px-3">Suggested action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]/60">
                        {items.slice(0, 120).map((iss) => (
                          <tr key={iss.id} className="hover:bg-[var(--surface-subtle)]/50">
                            <td className="py-2 px-3 font-mono whitespace-nowrap">{iss.cellAddress}</td>
                            <td className="py-2 px-3 font-medium max-w-[140px] truncate" title={iss.column}>
                              {iss.column}
                            </td>
                            <td className="py-2 px-3 font-mono max-w-[160px] truncate text-[var(--text)]" title={iss.currentValue}>
                              {iss.currentValue}
                            </td>
                            <td className="py-2 px-3 text-[var(--muted)] min-w-[200px]">{iss.explanation}</td>
                            <td className="py-2 px-3 text-[var(--text)] min-w-[190px]">{iss.suggestedFix}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Per-Column Quality Scorecard */}
      {viewMode === 'scorecard' && (
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[var(--text)]">Per-Column Quality Scorecard</span>
            <span className="text-[var(--muted)]">
              Outlier rule: Tukey 1.5 × IQR applied strictly to measures &amp; scores · Blanks lower the Health Score
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse tabular-nums">
              <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                <tr>
                  <th className="py-2.5 px-3">Column</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3 text-right">Blanks</th>
                  <th className="py-2.5 px-3 text-right">Invalid</th>
                  <th className="py-2.5 px-3 text-right">Dup</th>
                  <th className="py-2.5 px-3 text-right">Wrong Col</th>
                  <th className="py-2.5 px-3 text-right">Multi-Val</th>
                  <th className="py-2.5 px-3 text-right">Outliers (1.5×IQR)</th>
                  <th className="py-2.5 px-3 text-right">Filled %</th>
                  <th className="py-2.5 px-3">Outlier Sanity Check</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {scorecards.map((sc) => (
                  <tr key={sc.column} className="hover:bg-[var(--surface-subtle)]/50">
                    <td className="py-2 px-3 font-bold text-[var(--text)]">{sc.column}</td>
                    <td className="py-2 px-3 font-mono text-[var(--accent-blue)]">{sc.role}</td>
                    <td className={`py-2 px-3 text-right font-mono ${sc.blankCount > 0 ? 'text-[var(--warning)] font-bold' : ''}`}>
                      {sc.blankCount}
                    </td>
                    <td className={`py-2 px-3 text-right font-mono ${sc.invalidCount > 0 ? 'text-[var(--error)] font-bold' : ''}`}>
                      {sc.invalidCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{sc.duplicateCount}</td>
                    <td className={`py-2 px-3 text-right font-mono ${sc.wrongColumnCount > 0 ? 'text-[var(--error)] font-bold' : ''}`}>
                      {sc.wrongColumnCount}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{sc.multiValueCount}</td>
                    <td className="py-2 px-3 text-right font-mono">{sc.outlierCount}</td>
                    <td className="py-2 px-3 text-right font-mono">{sc.filledPct}%</td>
                    <td className="py-2 px-3 text-[var(--muted)] min-w-[200px]">{sc.outlierSanityNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Highlighted Data Table */}
      {viewMode === 'grid' && (() => {
        const totalPages = Math.max(1, Math.ceil(rows.length / GRID_PAGE_SIZE));
        const safePage = Math.min(gridPage, totalPages - 1);
        const pageStart = safePage * GRID_PAGE_SIZE;
        const pageRows = rows.slice(pageStart, pageStart + GRID_PAGE_SIZE);
        return (
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)] tabular-nums">
            <span>
              Showing rows {(rows.length === 0 ? 0 : pageStart + 1).toLocaleString()}–{Math.min(pageStart + GRID_PAGE_SIZE, rows.length).toLocaleString()} of {rows.length.toLocaleString()}
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setGridPage((p) => Math.max(0, p - 1))}
                  className="px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-semibold disabled:opacity-40"
                >
                  Previous
                </button>
                <span>
                  Page {safePage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setGridPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <div className="overflow-auto max-h-[480px]">
            <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
              <thead className="sticky top-0 bg-[var(--surface-subtle)] border-b border-[var(--border)] z-10">
                <tr>
                  <th className="py-2 px-3 text-[var(--muted)]">Row</th>
                  {headers.map((h) => (
                    <th key={h} className="py-2 px-3 whitespace-nowrap text-[var(--text)]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {pageRows.map((r) => (
                  <tr key={r.rowId}>
                    <td className="py-1.5 px-3 text-[var(--muted)]">{r.originalRowNumber}</td>
                    {headers.map((h) => {
                      const iss = cellIssueMap.get(`${r.rowId}::${h}`);
                      const cellStyle =
                        iss?.severity === 'critical'
                          ? 'bg-[var(--error-bg)] text-[var(--error)] font-semibold'
                          : iss?.severity === 'warning'
                            ? 'bg-[var(--warning-bg)] text-[var(--warning)] font-semibold'
                            : iss?.severity === 'info'
                              ? 'bg-[var(--info-bg)] text-[var(--info)]'
                              : 'text-[var(--text)]';
                      return (
                        <td
                          key={h}
                          title={iss ? `${iss.severity.toUpperCase()}: ${iss.explanation}` : r.values[h]}
                          className={`py-1.5 px-3 whitespace-nowrap max-w-[180px] truncate ${cellStyle}`}
                        >
                          {r.values[h] || '(blank)'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        );
      })()}

      {/* Custom Validation Rules */}
      {viewMode === 'rules' && (
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-5 text-xs">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--text)]">Custom validation rules</h3>
            <p className="text-[var(--muted)]">
              Choose required columns, allowed numeric ranges, and allowed text values. The health check updates immediately.
            </p>
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-[var(--text)]">Required columns (cannot be blank)</div>
            <div className="flex flex-wrap gap-2">
              {headers.map((h) => {
                const active = rules.requiredColumns.includes(h);
                return (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? rules.requiredColumns.filter((c) => c !== h)
                        : [...rules.requiredColumns, h];
                      onUpdateRules({ ...rules, requiredColumns: next });
                    }}
                    className={`px-3 py-1.5 rounded-[6px] border text-xs font-medium transition-colors ${
                      active
                        ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)]'
                    }`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="font-semibold text-[var(--text)]">Allowed numeric ranges & negative check</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {profiles
                .filter((p) => p.type === 'number' || p.type === 'currency')
                .map((p) => {
                  const r = rules.ranges[p.name] ?? {};
                  return (
                    <div key={p.name} className="p-3.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] space-y-2.5">
                      <div className="flex items-center justify-between gap-3 font-semibold text-[var(--text)]">
                        <span>{p.name}</span>
                        <label className="inline-flex items-center gap-2.5 font-normal text-[var(--muted)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rules.disallowNegative.includes(p.name)}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? Array.from(new Set([...rules.disallowNegative, p.name]))
                                : rules.disallowNegative.filter((c) => c !== p.name);
                              onUpdateRules({ ...rules, disallowNegative: next });
                            }}
                            className="accent-[var(--primary)]"
                          />
                          Flag negatives
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="number"
                          placeholder="Min"
                          value={r.min ?? ''}
                          onChange={(e) =>
                            onUpdateRules({
                              ...rules,
                              ranges: {
                                ...rules.ranges,
                                [p.name]: { ...r, min: e.target.value === '' ? undefined : Number(e.target.value) },
                              },
                            })
                          }
                          className="px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        />
                        <input
                          type="number"
                          placeholder="Max"
                          value={r.max ?? ''}
                          onChange={(e) =>
                            onUpdateRules({
                              ...rules,
                              ranges: {
                                ...rules.ranges,
                                [p.name]: { ...r, max: e.target.value === '' ? undefined : Number(e.target.value) },
                              },
                            })
                          }
                          className="px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--border)] pt-4">
            <div className="font-semibold text-[var(--text)]">Allowed text values (comma-separated)</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profiles
                .filter((p) => p.type === 'text' && p.uniqueCount <= 12)
                .slice(0, 4)
                .map((p) => (
                  <label key={p.name} className="flex flex-col gap-2">
                    <span className="text-[var(--muted)]">{p.name}</span>
                    <input
                      type="text"
                      placeholder="e.g., Europe, APAC, EMEA, North America, LATAM"
                      value={(rules.allowedValues[p.name] ?? []).join(', ')}
                      onChange={(e) => {
                        const list = e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean);
                        const nextAllowed = { ...rules.allowedValues };
                        if (list.length === 0) delete nextAllowed[p.name];
                        else nextAllowed[p.name] = list;
                        onUpdateRules({ ...rules, allowedValues: nextAllowed });
                      }}
                      className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                    />
                  </label>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
