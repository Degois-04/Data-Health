import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { RowReconciliation, WorkflowStep } from '../types/data';

const WORKFLOW_STEPS: { id: WorkflowStep; label: string }[] = [
  { id: 'upload', label: 'Upload' },
  { id: 'check', label: 'Check' },
  { id: 'clean', label: 'Clean' },
  { id: 'analyse', label: 'Analyse' },
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'export', label: 'Export' },
];

interface StepBarProps {
  currentStep: WorkflowStep;
  hasWorkbook: boolean;
  fileName?: string;
  sha256?: string;
  reconciliation?: RowReconciliation;
  lastSavedAt?: string | null;
  onSelectStep: (step: WorkflowStep) => void;
  onDeleteNow: () => void;
}

export function StepBar({
  currentStep,
  hasWorkbook,
  fileName,
  sha256,
  reconciliation,
  lastSavedAt,
  onSelectStep,
  onDeleteNow,
}: StepBarProps) {
  const idx = WORKFLOW_STEPS.findIndex((s) => s.id === currentStep);
  const canBack = idx > 0;
  const canNext = idx >= 0 && idx < WORKFLOW_STEPS.length - 1 && (idx === 0 ? hasWorkbook : true);

  return (
    <div className="border-b border-[var(--border)] bg-[var(--surface)]">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-3 space-y-3">
        {/* Stepper row + Back/Next */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Workflow steps" className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {WORKFLOW_STEPS.map((s, i) => {
              const isCurrent = s.id === currentStep;
              const isCompleted = hasWorkbook && i < idx;
              const disabled = i > 0 && !hasWorkbook;
              return (
                <div key={s.id} className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={disabled}
                    aria-current={isCurrent ? 'step' : undefined}
                    onClick={() => onSelectStep(s.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-xs font-semibold transition-colors whitespace-nowrap min-h-[34px] ${
                      isCurrent
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : isCompleted
                          ? 'text-[var(--primary)] hover:bg-[var(--surface-subtle)]'
                          : disabled
                            ? 'text-[var(--muted)]/50 cursor-not-allowed'
                            : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)]'
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="font-mono text-[11px]">{i + 1}</span>
                    )}
                    <span>{s.label}</span>
                  </button>
                  {i < WORKFLOW_STEPS.length - 1 && (
                    <span className="text-[var(--muted)]/50 text-xs select-none" aria-hidden="true">
                      ›
                    </span>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={!canBack}
              onClick={() => canBack && onSelectStep(WORKFLOW_STEPS[idx - 1].id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)] disabled:opacity-40 whitespace-nowrap min-h-[36px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={() => canNext && onSelectStep(WORKFLOW_STEPS[idx + 1].id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 disabled:opacity-40 whitespace-nowrap min-h-[36px]"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Active file metadata & reconciliation bar */}
        {hasWorkbook && fileName && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--muted)]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
              <span className="font-semibold text-[var(--text)] truncate max-w-[260px]" title={fileName}>
                {fileName}
              </span>
              {sha256 && (
                <span className="font-mono" title={`Original file lock ID: ${sha256}`}>
                  File lock: {sha256.slice(0, 10)}…
                </span>
              )}
              {lastSavedAt && (
                <span className="tabular-nums">
                  Saved {new Date(lastSavedAt).toLocaleTimeString()}
                </span>
              )}
              <span>Auto-cleans in 24h</span>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {reconciliation && (
                <span
                  className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                    reconciliation.balanced ? 'text-[var(--primary)]' : 'text-[var(--error)]'
                  }`}
                >
                  {reconciliation.balanced ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {reconciliation.inputRows} = {reconciliation.cleanRows} clean + {reconciliation.excludedRows} excluded
                  </span>
                </span>
              )}
              <button
                type="button"
                onClick={onDeleteNow}
                className="inline-flex items-center gap-1 text-[var(--error)] hover:underline font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Delete now
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
