import {
  ArrowRight,
  Download,
  ShieldAlert,
} from 'lucide-react';
import {
  ColumnProfile,
  ColumnRole,
  ColumnType,
  DataIssue,
  DataRowRecord,
  HealthScoreBreakdown,
  ValidationRuleConfig,
} from '../../types/data';
import { isAdditiveMeasureRole } from '../../utils/dataEngine';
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
  onOverrideType,
  onOverrideRole,
  onContinue,
}: CheckStepProps) {
  const missingCount = issues.filter((i) => i.category === 'missing').length;
  const invalidCount = issues.filter((i) => i.category === 'invalid').length;
  const dupCount = issues.filter((i) => i.category === 'duplicate').length;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header with Title and Side-by-Side Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">02. Data health report</h1>
          <p className="text-sm text-[var(--muted)]">
            Inspect every flagged issue in <strong className="text-[var(--text)]">{sheetName}</strong>. Nothing has been changed yet.
          </p>
        </div>
        <div className="flex flex-row items-center gap-3">
          <button
            type="button"
            onClick={() => exportIssuesCsv(issues, fileName)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap min-h-[40px]"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download issue report</span>
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap min-h-[40px]"
          >
            <span>Review fixes in Clean</span>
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

      {/* Column Profile Cards */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-[var(--text)]">Column profiles &amp; type overrides</h2>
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
    </div>
  );
}
