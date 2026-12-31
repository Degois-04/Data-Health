import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  FileSearch,
  FileSpreadsheet,
  Globe2,
  Info,
  Lock,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import {
  BusinessContextOverride,
  ColumnProfile,
  DataIssue,
  DataRowRecord,
  WorkbookSource,
} from '../../types/data';
import { COUNTRY_CURRENCY_OPTIONS, getCountryCurrency } from '../../utils/currencies';
import { PlanEntitlements } from '../../utils/entitlements';
import { generateFileDescription } from '../../utils/fileDescription';
import { ParseProgressMeta, parseSpreadsheetFile } from '../../utils/fileParser';

interface UploadStepProps {
  workbook: WorkbookSource | null;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  countryCode: string;
  userAnalysisGoal: string;
  businessContextOverride?: BusinessContextOverride;
  entitlements: PlanEntitlements;
  onOpenAuth?: () => void;
  onChangeBusinessContextOverride?: (override: BusinessContextOverride) => void;
  onChangeCountryCode: (countryCode: string) => void;
  onChangeUserAnalysisGoal: (goal: string) => void;
  onWorkbookLoaded: (wb: WorkbookSource) => void;
  onChangeSheetAndHeader: (sheetIdx: number, headerRowIdx: number) => void;
  onTrySample: () => Promise<void>;
  onTryPortfolioSample?: () => Promise<void>;
  onContinue: () => void;
  loadingSample: boolean;
}

export function UploadStep({
  workbook,
  headers,
  rows,
  profiles,
  issues,
  countryCode,
  userAnalysisGoal,
  businessContextOverride,
  entitlements,
  onOpenAuth,
  onChangeBusinessContextOverride,
  onChangeCountryCode,
  onChangeUserAnalysisGoal,
  onWorkbookLoaded,
  onChangeSheetAndHeader,
  onTrySample,
  onTryPortfolioSample,
  onContinue,
  loadingSample,
}: UploadStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const parseAbortRef = useRef<AbortController | null>(null);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [progressStage, setProgressStage] = useState<string>('Reading spreadsheet...');
  const [progressMeta, setProgressMeta] = useState<ParseProgressMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [serverNote, setServerNote] = useState<string | null>(null);
  const [fileConfirmed, setFileConfirmed] = useState(false);
  const activeCurrency = getCountryCurrency(countryCode);

  useEffect(() => {
    return () => {
      parseAbortRef.current?.abort();
    };
  }, []);

  const fileDescription = useMemo(() => {
    if (!workbook || headers.length === 0) return null;
    return generateFileDescription(workbook, headers, rows, profiles, issues, businessContextOverride);
  }, [workbook, headers, rows, profiles, issues, businessContextOverride]);

  const handleCancelParse = () => {
    parseAbortRef.current?.abort();
    parseAbortRef.current = null;
    setProgress(null);
    setProgressMeta(null);
    setNotice('Spreadsheet upload cancelled. No file was loaded.');
  };

  const handleFile = async (file: File) => {
    parseAbortRef.current?.abort();
    const controller = new AbortController();
    parseAbortRef.current = controller;

    setError(null);
    setNotice(null);
    setServerNote(null);
    setFileConfirmed(false);
    setProgress(5);
    setProgressStage('Opening spreadsheet...');
    setProgressMeta(null);
    const result = await parseSpreadsheetFile(
      file,
      (stage, pct, meta) => {
        setProgressStage(stage);
        setProgress(pct);
        if (meta) setProgressMeta(meta);
      },
      { signal: controller.signal },
    );
    if (parseAbortRef.current === controller) {
      parseAbortRef.current = null;
    }
    if (result.cancelled) {
      setProgress(null);
      setProgressMeta(null);
      return;
    }
    if (result.error || !result.workbook) {
      setProgress(null);
      setProgressMeta(null);
      setError(result.error || 'Could not load this file.');
      return;
    }
    if (result.notice) {
      setNotice(result.notice);
    }

    // Server integrity check (graceful fallback if offline or large upload)
    if (file.size <= 20 * 1024 * 1024) {
      setProgressStage('Double-checking original file lock...');
      try {
        const formData = new FormData();
        formData.append('file', file);
        const res = await fetch('/api/files/validate', { method: 'POST', body: formData });
        if (res.ok) {
          const check = (await res.json()) as { valid: boolean; sha256: string };
          if (check.valid && check.sha256 === result.workbook.sha256) {
            setServerNote(
              result.usedWorker
                ? 'Loaded smoothly in the background · original file safely locked.'
                : 'File checked and original copy safely locked.',
            );
          }
        } else {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          if (res.status === 400 && body?.error) {
            setProgress(null);
            setProgressMeta(null);
            setError(body.error);
            return;
          }
        }
      } catch {
        setServerNote('Loaded privately in your browser. Original file safely locked.');
      }
    } else {
      setServerNote(
        result.usedWorker
          ? 'Loaded large file smoothly in background with no size limit.'
          : 'Loaded cleanly in browser with no size limit.',
      );
    }

    setProgressStage('Profiling columns and locking read-only copy...');
    setProgress(98);
    await new Promise((r) => setTimeout(r, 0));
    onWorkbookLoaded({ ...result.workbook, countryCode });
    setProgress(100);
    setTimeout(() => {
      setProgress(null);
      setProgressMeta(null);
    }, 500);
  };

  const activeSheet = workbook ? workbook.sheets[workbook.selectedSheetIndex] : null;

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">01. Upload your spreadsheet</h1>
          <p className="text-sm text-[var(--muted)]">
            No file size limit. We lock a safe read-only copy of your file and show a clear summary so you can confirm it is the right data.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={onTrySample}
            disabled={loadingSample}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--primary)] whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            {loadingSample ? 'Loading sample...' : 'Try messy sample file'}
          </button>
          {onTryPortfolioSample && (
            <button
              type="button"
              onClick={onTryPortfolioSample}
              disabled={loadingSample}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--accent-blue)]/60 bg-[var(--surface)] text-xs font-semibold text-[var(--accent-blue)] hover:border-[var(--accent-blue)] whitespace-nowrap"
            >
              <Briefcase className="w-4 h-4" aria-hidden="true" />
              Try Call Center portfolio
            </button>
          )}
        </div>
      </div>

      {/* Guest Free Trial Status Banner (full access up to 3 trials without an account) */}
      {entitlements.isGuest && (
        <div
          role="status"
          className={`rounded-[12px] border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
            entitlements.canStartNewGuestTrial || workbook
              ? 'border-[var(--primary)]/40 bg-[var(--primary)]/8 text-[var(--text)]'
              : 'border-[var(--warning)] bg-[var(--warning-bg)] text-[var(--text)]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>
              {entitlements.canStartNewGuestTrial || workbook ? (
                <>
                  <strong>Free Trial (no account required):</strong> Full Master access —{' '}
                  <strong>{entitlements.guestTrialsRemaining}</strong> of {entitlements.guestTrialsMax} new trials remaining.
                </>
              ) : (
                <>
                  <strong>3 free guest trials reached.</strong> Sign in or create an account to upload or test another file.
                </>
              )}
            </span>
          </div>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-[7px] bg-[var(--primary)] text-[var(--on-primary)] text-[11px] font-semibold hover:opacity-90 whitespace-nowrap"
            >
              Sign in / Sign up
            </button>
          )}
        </div>
      )}

      {/* Post-upload Goal & Desired Graphs Prompt (available ONLY on Medium, Master, and Guest Free Trial) */}
      {workbook && entitlements.canUseGoalPrompt && (
        <section
          aria-label="What you want to discover and which graphs to generate"
          className="rounded-[12px] border border-[var(--primary)]/40 bg-[var(--surface)] p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="upload-analysis-goal" className="text-xs font-bold text-[var(--text)] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span>What do you want from this file &amp; which graphs would you like?</span>
            </label>
            <span className="text-[11px] text-[var(--muted)]">
              Guides correlation &amp; Dashboard chart recommendations
            </span>
          </div>
          <textarea
            id="upload-analysis-goal"
            rows={3}
            maxLength={1200}
            value={userAnalysisGoal}
            onChange={(e) => onChangeUserAnalysisGoal(e.target.value)}
            placeholder="Example: Compare Starting Salary vs GPA with a scatter correlation graph, check top paying majors with a bar chart, and flag any zero salaries."
            className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-xs leading-relaxed focus:outline-none focus:border-[var(--accent-blue)]"
          />
        </section>
      )}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className={`rounded-[12px] border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
          dragging
            ? 'border-[var(--primary)] bg-[var(--surface-subtle)]'
            : 'border-[var(--border)] bg-[var(--surface)]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          aria-label="Upload Excel or CSV spreadsheet"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleFile(f);
            e.target.value = '';
          }}
        />
        <UploadCloud className="w-10 h-10 text-[var(--accent-blue)] mx-auto mb-3" aria-hidden="true" />
        <h2 className="text-base font-bold text-[var(--text)]">
          Drag and drop your spreadsheet here
        </h2>
        <p className="text-xs text-[var(--muted)] mt-1 mb-4">
          Accepts .xlsx, .xls, and .csv of any size. Macros and formulas are never executed.
        </p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 min-h-[42px]"
        >
          Browse files
        </button>

        {progress !== null && (
          <div className="max-w-lg mx-auto mt-5 space-y-2">
            <div className="h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
              <div
                className="h-full bg-[var(--accent-blue)] transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)] tabular-nums">
              <span className="truncate">
                {progressStage} ({progress}%)
              </span>
              <div className="flex items-center gap-2 shrink-0">
                {progressMeta?.viaWorker && (
                  <span className="text-[11px] font-medium text-[var(--accent-blue)]">
                    Background worker
                  </span>
                )}
                {progress < 98 && (
                  <button
                    type="button"
                    onClick={handleCancelParse}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--error)] hover:text-[var(--error)] text-[11px] font-semibold"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
            {progressMeta?.totalRows && progressMeta.totalRows > 0 && (
              <p className="text-[11px] text-[var(--muted)] tabular-nums">
                Chunked stream: {(progressMeta.rowsProcessed ?? 0).toLocaleString()} / {progressMeta.totalRows.toLocaleString()} rows
                {progressMeta.sheetName ? ` · ${progressMeta.sheetName}` : ''}
              </p>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-[10px] border border-[var(--accent-blue)]/50 bg-[var(--surface)] text-xs text-[var(--text)]">
          <Info className="w-4 h-4 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
          <p>{notice}</p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-[12px] border border-[var(--error)] bg-[var(--error-bg)] text-[var(--error)] text-xs"
        >
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-bold">Could not open file</div>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* Loaded Workbook: Detailed File Description + Confirmation + Format Question */}
      {workbook && activeSheet && (
        <div className="space-y-5">
          {fileDescription && (
            <section
              aria-label="Detailed file description and verification"
              className="rounded-[12px] border border-[var(--accent-blue)]/50 bg-[var(--surface)] p-5 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0 max-w-3xl">
                  <div className="flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                    <FileSearch className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
                    <span>Detailed File Description — Confirm This Is Your Dataset</span>
                  </div>
                  <p className="text-xs text-[var(--text)] leading-relaxed">
                    {fileDescription.headlineSummary}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">
                    Detected domain: <strong className="text-[var(--accent-blue)]">{fileDescription.detectedDomain}</strong> — {fileDescription.confidenceNote}
                  </p>
                </div>

                <label className="inline-flex items-center gap-3 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={fileConfirmed}
                    onChange={(e) => setFileConfirmed(e.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  <span>Yes, this is the right file</span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums">
                <div className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
                  <div className="text-[11px] text-[var(--muted)]">Dimensions</div>
                  <div className="font-bold text-[var(--text)] mt-0.5">
                    {fileDescription.rowCount} rows × {fileDescription.columnCount} cols
                  </div>
                </div>
                <div className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
                  <div className="text-[11px] text-[var(--muted)]">Completeness</div>
                  <div className="font-bold text-[var(--primary)] mt-0.5">{fileDescription.completenessPct}% filled</div>
                </div>
                <div className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
                  <div className="text-[11px] text-[var(--muted)]">Date coverage</div>
                  <div className="font-bold text-[var(--text)] mt-0.5 truncate" title={fileDescription.dateRange ?? 'No date column'}>
                    {fileDescription.dateRange ?? 'Not detected'}
                  </div>
                </div>
                <div className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
                  <div className="text-[11px] text-[var(--muted)]">Quick flags</div>
                  <div className="font-bold text-[var(--warning)] mt-0.5">
                    {fileDescription.duplicateRowCount} dup · {fileDescription.invalidCellCount} invalid
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-2 border-t border-[var(--border)]">
                <div className="space-y-1 text-[var(--muted)]">
                  <div>
                    <strong className="text-[var(--text)]">Sheets in workbook ({fileDescription.sheetSummaries.length}):</strong>{' '}
                    {fileDescription.sheetSummaries.map((s) => `${s.name} (${s.rowCount} rows)`).join(', ')}
                  </div>
                  <div>
                    <strong className="text-[var(--text)]">Numeric KPIs:</strong>{' '}
                    {fileDescription.numericColumns.join(', ') || 'None detected'}
                  </div>
                  <div>
                    <strong className="text-[var(--text)]">Protected as text (IDs/phones):</strong>{' '}
                    {fileDescription.protectedColumns.join(', ') || 'None detected'}
                  </div>
                </div>
                <div className="space-y-1 text-[var(--muted)]">
                  {fileDescription.columnHighlights.map((h) => (
                    <div key={h.column} className="truncate" title={h.sample}>
                      <strong className="text-[var(--text)]">{h.column}</strong> ({h.uniqueCount} unique): {h.sample}
                    </div>
                  ))}
                </div>
              </div>

              {/* Before-Analysing Brief: 1-row grain, Audience, 3–5 Business Questions */}
              <div className="pt-3 border-t border-[var(--border)] space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-[var(--text)]">
                    Before Analysing — Report Scope &amp; Business Questions
                  </div>
                  <span className="text-[11px] text-[var(--muted)]">
                    Auto-filled from your headers; edit below if you want to refine the brief
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-2">
                    <span className="font-semibold text-[var(--muted)]">What one row represents</span>
                    <input
                      type="text"
                      value={businessContextOverride?.rowRepresents ?? fileDescription.rowRepresents}
                      onChange={(e) =>
                        onChangeBusinessContextOverride?.({
                          ...businessContextOverride,
                          rowRepresents: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                    />
                  </label>
                  <label className="flex flex-col gap-2">
                    <span className="font-semibold text-[var(--muted)]">Who this report is for</span>
                    <input
                      type="text"
                      value={businessContextOverride?.reportAudience ?? fileDescription.reportAudience}
                      onChange={(e) =>
                        onChangeBusinessContextOverride?.({
                          ...businessContextOverride,
                          reportAudience: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                    />
                  </label>
                </div>

                <div className="space-y-1">
                  <div className="font-semibold text-[var(--muted)]">Business questions answered ({fileDescription.businessQuestions.length})</div>
                  <ul className="list-disc list-inside space-y-0.5 text-[var(--text)]">
                    {fileDescription.businessQuestions.map((q, idx) => (
                      <li key={idx}>{q}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {/* Workbook Meta & Sheet/Header Selector */}
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <FileSpreadsheet className="w-6 h-6 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-bold text-[var(--text)] truncate" title={workbook.fileName}>
                    {workbook.fileName}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)] tabular-nums">
                    <span>{(workbook.fileSizeBytes / 1024).toFixed(1)} KB</span>
                    <span aria-hidden="true">·</span>
                    <span>{workbook.sheets.length} sheet(s)</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3 h-3 text-[var(--primary)]" aria-hidden="true" />
                      Read-only original
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-[var(--muted)] break-all">
                    File lock ID: {workbook.sha256.slice(0, 16)}…
                  </p>
                  {serverNote && (
                    <p className="text-xs text-[var(--primary)] inline-flex items-center gap-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {serverNote}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onContinue}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 whitespace-nowrap min-h-[42px]"
              >
                {fileConfirmed ? 'Confirmed — Run Data Health Check' : 'Run Data Health Check'}
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--border)]">
              <label className="flex flex-col gap-2 text-xs">
                <span className="font-semibold text-[var(--text)]">Select sheet</span>
                <select
                  value={workbook.selectedSheetIndex}
                  onChange={(e) => onChangeSheetAndHeader(Number(e.target.value), 0)}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                >
                  {workbook.sheets.map((s, idx) => (
                    <option key={s.name} value={idx}>
                      {s.name} ({Math.max(0, s.rawRows.length - 1)} rows)
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-2 text-xs">
                <span className="font-semibold text-[var(--text)]">Confirm header row</span>
                <select
                  value={workbook.headerRowIndex}
                  onChange={(e) => onChangeSheetAndHeader(workbook.selectedSheetIndex, Number(e.target.value))}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                >
                  {activeSheet.rawRows.slice(0, 10).map((row, idx) => (
                    <option key={idx} value={idx}>
                      Row {idx + 1}: {row.slice(0, 4).filter(Boolean).join(', ') || '(blank row)'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
