import { useState } from 'react';
import {
  ArrowRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Edit3,
  Redo2,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import {
  ChangeLogEntry,
  CleaningActionType,
  CleaningRecipe,
  ColumnProfile,
  DataRowRecord,
  SuggestedFix,
} from '../../types/data';
import { matchRecipeToHeaders } from '../../utils/dataEngine';
import { ModalShell } from '../Modals';

interface CleanStepProps {
  headers: string[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  profiles: ColumnProfile[];
  suggestedFixes: SuggestedFix[];
  changeLog: ChangeLogEntry[];
  recipes: CleaningRecipe[];
  canUndo: boolean;
  canRedo: boolean;
  onApplyFixes: (fixes: SuggestedFix[], label?: string) => void;
  onSkipFix: (fixId: string) => void;
  onManualEditCell: (rowId: string, column: string, newValue: string) => void;
  onRestoreExcludedRow: (rowId: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  onSaveRecipe: (name: string, description: string, ruleTypes: CleaningActionType[]) => Promise<void>;
  onContinue: () => void;
}

export function CleanStep({
  headers,
  cleanRows,
  suggestedFixes,
  recipes,
  canUndo,
  canRedo,
  onApplyFixes,
  onSkipFix,
  onManualEditCell,
  onUndo,
  onRedo,
  onReset,
  onSaveRecipe,
  onContinue,
}: CleanStepProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [tab, setTab] = useState<'fixes' | 'edit' | 'recipes'>('fixes');
  const [editingFix, setEditingFix] = useState<SuggestedFix | null>(null);
  const [targetCase, setTargetCase] = useState<'title' | 'upper' | 'lower'>('title');
  const [recipeName, setRecipeName] = useState('');
  const [recipeDesc, setRecipeDesc] = useState('');
  const [recipeSavedMsg, setRecipeSavedMsg] = useState<string | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [editingCell, setEditingCell] = useState<{ rowId: string; col: string; val: string } | null>(null);
  const [editPage, setEditPage] = useState(0);
  const EDIT_PAGE_SIZE = 100;

  const pendingFixes = suggestedFixes.filter((f) => f.status === 'pending');
  const appliedFixes = suggestedFixes.filter((f) => f.status === 'applied');
  const selectedFixes = pendingFixes.filter((f) => selectedIds.includes(f.id));
  const allPendingSelected = pendingFixes.length > 0 && selectedFixes.length === pendingFixes.length;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    setSelectedIds(allPendingSelected ? [] : pendingFixes.map((f) => f.id));
  };

  const handleConfirmApply = () => {
    if (selectedFixes.length === 0) return;
    onApplyFixes(selectedFixes, `Approved ${selectedFixes.length} fix(es)`);
    setSelectedIds([]);
    setConfirmOpen(false);
  };

  const handleSaveRecipe = async () => {
    const ruleTypes = Array.from(new Set(appliedFixes.map((f) => f.type)));
    if (!recipeName.trim() || ruleTypes.length === 0) return;
    await onSaveRecipe(recipeName.trim(), recipeDesc.trim() || `${ruleTypes.length} approved cleaning step(s)`, ruleTypes);
    setRecipeName('');
    setRecipeDesc('');
    setRecipeSavedMsg('Recipe saved for future spreadsheets.');
    setTimeout(() => setRecipeSavedMsg(null), 3500);
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">03. Clean with your approval</h1>
          <p className="text-sm text-[var(--muted)]">
            Nothing is pre-approved. Preview before and after, select only what you want, and undo anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-40"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Undo
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-40"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Redo
          </button>
          <button
            type="button"
            onClick={() => setResetConfirmOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--error)] hover:bg-[var(--error-bg)]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset to original
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
          >
            Continue to Analyse
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] gap-1">
          {[
            { id: 'fixes' as const, label: `Suggested Fixes (${pendingFixes.length})` },
            { id: 'edit' as const, label: 'Manual Cell Edit' },
            { id: 'recipes' as const, label: `Recipes (${recipes.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                  : 'text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'fixes' && pendingFixes.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] cursor-pointer hover:border-[var(--primary)]">
              <input
                type="checkbox"
                checked={allPendingSelected}
                onChange={toggleSelectAll}
                aria-label="Select all suggested fixes"
                className="accent-[var(--primary)]"
              />
              <span>{allPendingSelected ? 'Deselect all' : `Select all (${pendingFixes.length})`}</span>
            </label>

            {selectedFixes.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
              >
                <Check className="w-4 h-4" aria-hidden="true" />
                Apply selected ({selectedFixes.length})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Suggested Fix Cards */}
      {tab === 'fixes' && (
        <div className="space-y-4">
          {pendingFixes.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-8 text-center space-y-2">
              <CheckCircle2 className="w-7 h-7 text-[var(--primary)] mx-auto" aria-hidden="true" />
              <div className="font-bold text-sm text-[var(--text)]">No pending automatic suggestions left</div>
              <p className="text-xs text-[var(--muted)]">
                All suggestions have been applied or skipped. You can still edit cells manually or move to Analyse.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pendingFixes.map((fix) => {
                const isSelected = selectedIds.includes(fix.id);
                return (
                  <div
                    key={fix.id}
                    className={`rounded-[12px] border p-5 space-y-3 transition-colors bg-[var(--surface)] ${
                      isSelected ? 'border-[var(--primary)]' : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <label className="flex items-start gap-3 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(fix.id)}
                          aria-label={`Select fix: ${fix.title}`}
                          className="mt-1 accent-[var(--primary)] shrink-0"
                        />
                        <div className="min-w-0 space-y-1">
                          <h2 className="text-sm font-bold text-[var(--text)] leading-snug">{fix.title}</h2>
                          <p className="text-xs text-[var(--muted)] leading-relaxed">{fix.description}</p>
                        </div>
                      </label>
                      <span className="text-xs font-mono font-semibold text-[var(--primary)] whitespace-nowrap shrink-0 tabular-nums">
                        {fix.affectedCount} affected
                      </span>
                    </div>

                    {/* Before / After Preview */}
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] overflow-hidden">
                      <table className="w-full text-left text-[11px] font-mono border-collapse">
                        <thead className="border-b border-[var(--border)] text-[var(--muted)]">
                          <tr>
                            <th className="py-1.5 px-2.5">Row</th>
                            <th className="py-1.5 px-2.5">Before</th>
                            <th className="py-1.5 px-2.5">After</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border)]/50">
                          {fix.preview.map((p, idx) => (
                            <tr key={idx}>
                              <td className="py-1.5 px-2.5 text-[var(--muted)]">{p.rowNumber}</td>
                              <td className="py-1.5 px-2.5 text-[var(--error)] max-w-[140px] truncate" title={p.before}>
                                {p.before === '' ? '(blank)' : p.before}
                              </td>
                              <td className="py-1.5 px-2.5 text-[var(--primary)] max-w-[160px] truncate" title={p.after}>
                                {p.after === '' ? '(blank)' : p.after}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <p className="text-[11px] text-[var(--muted)]">{fix.plainImpact}</p>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onApplyFixes([fix], fix.title)}
                        className="px-3 py-1.5 rounded-[6px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
                      >
                        Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => onSkipFix(fix.id)}
                        className="px-3 py-1.5 rounded-[6px] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                      >
                        Skip
                      </button>
                      {fix.type === 'standardize_case' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingFix(fix);
                            setTargetCase(fix.targetCase ?? 'title');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[6px] border border-[var(--border)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {appliedFixes.length > 0 && (
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2">
              <div className="text-xs font-bold text-[var(--primary)]">
                Applied with your approval ({appliedFixes.length})
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-[var(--muted)]">
                {appliedFixes.map((f) => (
                  <span key={f.id}>✓ {f.title}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Manual Cell Editing */}
      {tab === 'edit' && (() => {
        const totalPages = Math.max(1, Math.ceil(cleanRows.length / EDIT_PAGE_SIZE));
        const safePage = Math.min(editPage, totalPages - 1);
        const pageStart = safePage * EDIT_PAGE_SIZE;
        const pageRows = cleanRows.slice(pageStart, pageStart + EDIT_PAGE_SIZE);
        return (
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <span>
              Click any cell to edit it manually. Showing rows {(cleanRows.length === 0 ? 0 : pageStart + 1).toLocaleString()}–{Math.min(pageStart + EDIT_PAGE_SIZE, cleanRows.length).toLocaleString()} of {cleanRows.length.toLocaleString()}.
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2 tabular-nums">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setEditPage((p) => Math.max(0, p - 1))}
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
                  onClick={() => setEditPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] font-semibold disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
          <div className="overflow-auto max-h-[500px]">
            <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
              <thead className="sticky top-0 bg-[var(--surface-subtle)] border-b border-[var(--border)] z-10">
                <tr>
                  <th className="py-2 px-3 text-[var(--muted)]">Row</th>
                  {headers.map((h) => (
                    <th key={h} className="py-2 px-3 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {pageRows.map((row) => (
                  <tr key={row.rowId} className="hover:bg-[var(--surface-subtle)]/40">
                    <td className="py-1.5 px-3 text-[var(--muted)]">{row.originalRowNumber}</td>
                    {headers.map((col) => {
                      const isEditing = editingCell?.rowId === row.rowId && editingCell?.col === col;
                      const isFilled = row.filledCells[col];
                      return (
                        <td
                          key={col}
                          className={`py-1 px-2 whitespace-nowrap ${
                            isFilled ? 'bg-[var(--warning-bg)]' : ''
                          }`}
                        >
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={editingCell.val}
                              onChange={(e) => setEditingCell({ ...editingCell, val: e.target.value })}
                              onBlur={() => {
                                onManualEditCell(row.rowId, col, editingCell.val);
                                setEditingCell(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  onManualEditCell(row.rowId, col, editingCell.val);
                                  setEditingCell(null);
                                } else if (e.key === 'Escape') {
                                  setEditingCell(null);
                                }
                              }}
                              className="w-full min-w-[110px] px-1.5 py-0.5 rounded border border-[var(--primary)] bg-[var(--bg)] text-[var(--text)]"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingCell({ rowId: row.rowId, col, val: row.values[col] ?? '' })
                              }
                              title="Click to edit cell"
                              className="w-full text-left px-1 py-0.5 rounded hover:bg-[var(--surface-subtle)] max-w-[180px] truncate block"
                            >
                              {row.values[col] || <span className="text-[var(--muted)]/50">(blank)</span>}
                            </button>
                          )}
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

      {/* Recipes */}
      {tab === 'recipes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3.5 text-xs">
            <h3 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
              <BookmarkPlus className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              Save approved steps as a reusable recipe
            </h3>
            <p className="text-[var(--muted)]">
              Includes the {appliedFixes.length} rule type(s) you already approved on this file.
            </p>
            <input
              type="text"
              maxLength={120}
              placeholder="Recipe name (e.g., Monthly Sales Cleanup)"
              value={recipeName}
              onChange={(e) => setRecipeName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
            />
            <input
              type="text"
              maxLength={240}
              placeholder="Short note (optional)"
              value={recipeDesc}
              onChange={(e) => setRecipeDesc(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
            />
            <button
              type="button"
              disabled={!recipeName.trim() || appliedFixes.length === 0}
              onClick={handleSaveRecipe}
              className="px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold disabled:opacity-40"
            >
              Save recipe
            </button>
            {recipeSavedMsg && <p className="text-[var(--primary)] font-medium">{recipeSavedMsg}</p>}
          </div>

          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-[var(--text)]">Saved recipes</h3>
            {recipes.length === 0 ? (
              <p className="text-[var(--muted)]">No recipes saved yet.</p>
            ) : (
              <div className="space-y-2.5">
                {recipes.map((rec) => {
                  const matching = matchRecipeToHeaders(rec.ruleTypes, suggestedFixes);
                  return (
                    <div key={rec.id} className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] space-y-1.5">
                      <div className="font-bold text-[var(--text)]">{rec.name}</div>
                      <p className="text-[var(--muted)]">{rec.description}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-[var(--muted)]">
                          {matching.length} pending fix(es) match this file
                        </span>
                        <button
                          type="button"
                          disabled={matching.length === 0}
                          onClick={() => onApplyFixes(matching, `Recipe: ${rec.name}`)}
                          className="text-[var(--primary)] font-semibold hover:underline disabled:opacity-40"
                        >
                          Apply matching
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Summary Modal */}
      {confirmOpen && (
        <ModalShell title="Confirm approved changes" onClose={() => setConfirmOpen(false)}>
          <p className="text-xs text-[var(--muted)]">
            You are approving {selectedFixes.length} change(s) on your working copy. The original file remains untouched and every edit can be undone.
          </p>
          <ul className="space-y-2 text-xs">
            {selectedFixes.map((f) => (
              <li key={f.id} className="p-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text)]">{f.title}</span>
                <span className="font-mono text-[var(--primary)] tabular-nums shrink-0">{f.affectedCount} affected</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-4 py-2 rounded-[8px] border border-[var(--border)] text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmApply}
              className="px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold"
            >
              Confirm & Apply
            </button>
          </div>
        </ModalShell>
      )}

      {/* Edit Case Fix Modal */}
      {editingFix && (
        <ModalShell title={`Customize: ${editingFix.title}`} onClose={() => setEditingFix(null)} maxWidth="max-w-md">
          <p className="text-xs text-[var(--muted)]">Choose capitalization style before applying:</p>
          <div className="flex gap-2">
            {(['title', 'upper', 'lower'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTargetCase(mode)}
                className={`flex-1 py-2 rounded-[8px] border text-xs font-semibold capitalize ${
                  targetCase === mode
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--border)]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setEditingFix(null)} className="px-3 py-2 text-xs rounded-[8px] border border-[var(--border)]">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onApplyFixes([{ ...editingFix, targetCase }], `${editingFix.title} (${targetCase})`);
                setEditingFix(null);
              }}
              className="px-4 py-2 text-xs rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold"
            >
              Apply customized fix
            </button>
          </div>
        </ModalShell>
      )}

      {/* Reset confirmation modal */}
      {resetConfirmOpen && (
        <ModalShell title="Reset to original file?" onClose={() => setResetConfirmOpen(false)} maxWidth="max-w-md">
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            This clears all approved edits, excluded rows, and calculated columns, restoring the exact untouched values as imported.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResetConfirmOpen(false)} className="px-3 py-2 text-xs rounded-[8px] border border-[var(--border)]">
              Keep working copy
            </button>
            <button
              type="button"
              onClick={() => {
                onReset();
                setResetConfirmOpen(false);
              }}
              className="px-4 py-2 text-xs rounded-[8px] bg-[var(--error)] text-white font-semibold"
            >
              Reset dataset
            </button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}
