import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Search,
} from 'lucide-react';
import { EXCEL_TOOLKIT_MODULES, QUALITY_CHECKLIST_ITEMS } from '../data/excelToolkit';

interface ToolkitSectionProps {
  checklistStatus?: { id: string; status: 'Pass' | 'Review'; note: string }[];
  selectedModuleIds: number[];
  onChangeSelectedModuleIds: (ids: number[]) => void;
}

export function ToolkitSection({
  checklistStatus,
  selectedModuleIds,
  onChangeSelectedModuleIds,
}: ToolkitSectionProps) {
  const [activeViewModule, setActiveViewModule] = useState<number>(EXCEL_TOOLKIT_MODULES[0]?.id ?? 1);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [confirmedIds, setConfirmedIds] = useState<Record<string, boolean>>({});
  const checkAllRef = useRef<HTMLInputElement>(null);

  const toggleTool = (key: string) => {
    setExpandedTools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleModuleSelection = (moduleId: number) => {
    if (selectedModuleIds.includes(moduleId)) {
      onChangeSelectedModuleIds(selectedModuleIds.filter((id) => id !== moduleId));
    } else {
      onChangeSelectedModuleIds([...selectedModuleIds, moduleId].sort((a, b) => a - b));
    }
  };

  const statusMap = useMemo(() => {
    const map = new Map<string, { status: 'Pass' | 'Review'; note: string }>();
    for (const item of checklistStatus ?? []) {
      map.set(item.id, { status: item.status, note: item.note });
    }
    return map;
  }, [checklistStatus]);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return EXCEL_TOOLKIT_MODULES.filter((m) => m.id === activeViewModule);
    }
    return EXCEL_TOOLKIT_MODULES.map((mod) => ({
      ...mod,
      tools: mod.tools.filter(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.what.toLowerCase().includes(q) ||
          t.when.toLowerCase().includes(q) ||
          t.exercise.toLowerCase().includes(q),
      ),
    })).filter((mod) => mod.tools.length > 0);
  }, [searchQuery, activeViewModule]);

  const confirmedCount = QUALITY_CHECKLIST_ITEMS.filter((it) => confirmedIds[it.id]).length;
  const allChecked = confirmedCount === QUALITY_CHECKLIST_ITEMS.length;
  const someChecked = confirmedCount > 0 && !allChecked;

  useEffect(() => {
    if (checkAllRef.current) {
      checkAllRef.current.indeterminate = someChecked;
    }
  }, [someChecked]);

  const handleToggleAllChecklist = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    if (checked) {
      for (const item of QUALITY_CHECKLIST_ITEMS) {
        next[item.id] = true;
      }
    }
    setConfirmedIds(next);
  };

  return (
    <div className="space-y-6 pt-4 border-t border-[var(--border)]">
      {/* Quality Checklist with Check All box */}
      <section className="rounded-[12px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[var(--accent-blue)]" aria-hidden="true" />
              Final Quality Checklist
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Quick final check before you share your charts or download your files.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold text-[var(--text)] cursor-pointer hover:border-[var(--primary)]">
              <input
                ref={checkAllRef}
                type="checkbox"
                checked={allChecked}
                onChange={(e) => handleToggleAllChecklist(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              <span>Check all</span>
            </label>
            <span className="text-xs font-mono font-semibold text-[var(--accent-blue)] tabular-nums">
              {confirmedCount} / {QUALITY_CHECKLIST_ITEMS.length} checked
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {QUALITY_CHECKLIST_ITEMS.map((item) => {
            const auto = statusMap.get(item.id);
            const checked = Boolean(confirmedIds[item.id]);
            return (
              <label
                key={item.id}
                className={`flex items-start gap-3 p-3.5 rounded-[8px] border cursor-pointer transition-colors ${
                  checked
                    ? 'border-[var(--primary)] bg-[var(--surface-subtle)]'
                    : 'border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent-blue)]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) =>
                    setConfirmedIds((prev) => ({ ...prev, [item.id]: e.target.checked }))
                  }
                  className="mt-1 accent-[var(--primary)] shrink-0"
                />
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--text)]">{item.label}</span>
                    {auto && (
                      <span
                        className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${
                          auto.status === 'Pass' ? 'text-[var(--primary)]' : 'text-[var(--warning)]'
                        }`}
                      >
                        {auto.status === 'Pass' ? (
                          <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        ) : (
                          <AlertCircle className="w-3 h-3" aria-hidden="true" />
                        )}
                        {auto.status}
                      </span>
                    )}
                  </div>
                  <p className="text-[var(--muted)] leading-relaxed">{auto?.note || item.description}</p>
                </div>
              </label>
            );
          })}
        </div>
      </section>

      {/* In-App Excel Learning Guide (not included in the downloaded Excel workbook) */}
      <section className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)] flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[var(--accent-blue)]" aria-hidden="true" />
              Excel Learning Guide ({EXCEL_TOOLKIT_MODULES.length} Topics)
            </h2>
            <p className="text-xs text-[var(--muted)] max-w-2xl">
              Step-by-step Excel lessons, formulas, and practice tips to read right here in the app — kept out of your clean Excel download so your spreadsheet stays neat.
            </p>
          </div>
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Search Excel lessons</span>
            <Search
              className="w-4 h-4 text-[var(--muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tools (e.g., XLOOKUP, Pivot)"
              className="w-full pl-9 pr-3 py-2 text-xs rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
            />
          </label>
        </div>

        {/* Topic Bookmark Summary */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-[8px] border border-[var(--primary)]/35 bg-[var(--primary)]/5 text-xs">
          <span className="font-semibold text-[var(--text)] tabular-nums">
            Bookmarked topics: <strong className="text-[var(--primary)]">{selectedModuleIds.length}</strong> / {EXCEL_TOOLKIT_MODULES.length}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChangeSelectedModuleIds(EXCEL_TOOLKIT_MODULES.map((m) => m.id))}
              className="font-semibold text-[var(--accent-blue)] hover:underline"
            >
              Bookmark all
            </button>
            <button
              type="button"
              onClick={() => onChangeSelectedModuleIds([])}
              className="font-semibold text-[var(--muted)] hover:text-[var(--text)] hover:underline"
            >
              Clear bookmarks
            </button>
          </div>
        </div>

        {/* Topic Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {EXCEL_TOOLKIT_MODULES.map((mod) => {
            const isSelected = selectedModuleIds.includes(mod.id);
            const isViewing = !searchQuery.trim() && activeViewModule === mod.id;
            return (
              <div
                key={mod.id}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-[8px] border transition-colors text-xs ${
                  isSelected
                    ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                    : isViewing
                      ? 'border-[var(--accent-blue)] bg-[var(--bg)]'
                      : 'border-[var(--border)] bg-[var(--bg)]'
                }`}
              >
                <input
                  type="checkbox"
                  aria-label={`Bookmark ${mod.title}`}
                  checked={isSelected}
                  onChange={() => toggleModuleSelection(mod.id)}
                  className="accent-[var(--primary)] shrink-0 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveViewModule(mod.id);
                  }}
                  className={`flex-1 text-left truncate font-semibold ${
                    isViewing ? 'text-[var(--accent-blue)]' : 'text-[var(--text)]'
                  }`}
                  title={`${mod.id}. ${mod.title}`}
                >
                  {mod.id}. {mod.title}
                </button>
              </div>
            );
          })}
        </div>

        {/* Active Topic Tools */}
        {filteredModules.length === 0 ? (
          <p className="text-xs text-[var(--muted)] py-6 text-center">
            No lessons matched &ldquo;{searchQuery}&rdquo;. Try another keyword like PivotTable, TRIM, or Forecast.
          </p>
        ) : (
          <div className="space-y-5">
            {filteredModules.map((mod) => {
              const isSelected = selectedModuleIds.includes(mod.id);
              return (
                <div key={mod.id} className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-bold text-[var(--text)]">
                        {mod.id}. {mod.title}
                      </h3>
                      <p className="text-xs text-[var(--muted)]">{mod.summary}</p>
                    </div>
                    <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-[var(--text)] cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleModuleSelection(mod.id)}
                        className="accent-[var(--primary)]"
                      />
                      <span>{isSelected ? 'Bookmarked' : 'Bookmark topic'}</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {mod.tools.map((tool) => {
                      const key = `${mod.id}-${tool.name}`;
                      const open = expandedTools[key] ?? mod.tools.length <= 5;
                      return (
                        <div
                          key={key}
                          className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] overflow-hidden text-xs"
                        >
                          <button
                            type="button"
                            onClick={() => toggleTool(key)}
                            aria-expanded={open}
                            className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[var(--surface-subtle)] transition-colors"
                          >
                            <span className="font-bold text-[var(--text)]">{tool.name}</span>
                            {open ? (
                              <ChevronDown className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" aria-hidden="true" />
                            )}
                          </button>
                          {open && (
                            <div className="px-4 pb-4 pt-1 space-y-2 border-t border-[var(--border)]/60 leading-relaxed">
                              <div>
                                <span className="font-semibold text-[var(--text)]">What it does: </span>
                                <span className="text-[var(--muted)]">{tool.what}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-[var(--text)]">When to use it: </span>
                                <span className="text-[var(--muted)]">{tool.when}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-[var(--text)]">Where to find it: </span>
                                <span className="font-mono text-[11px] text-[var(--accent-blue)]">{tool.where}</span>
                              </div>
                              <div>
                                <span className="font-semibold text-[var(--text)]">Supported versions: </span>
                                <span className="text-[var(--muted)]">{tool.versions}</span>
                              </div>
                              <div className="p-2.5 rounded-[6px] bg-[var(--surface)] border border-[var(--border)]">
                                <span className="font-semibold text-[var(--primary)]">Try this: </span>
                                <span className="text-[var(--text)]">{tool.exercise}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
