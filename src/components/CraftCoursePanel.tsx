import { useMemo, useState } from 'react';
import { BookOpen, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react';
import { ColumnProfile } from '../types/data';
import { isAdditiveMeasureRole } from '../utils/dataEngine';
import { DatasetDomainKey } from '../utils/fileDescription';

interface CraftCoursePanelProps {
  headers: string[];
  profiles: ColumnProfile[];
  domainKey: DatasetDomainKey;
  rowCount: number;
}

interface CraftStage {
  number: number;
  title: string;
  goal: string;
  steps: string[];
  formulaOrM: string;
  resultCheck: string;
  nextPreview: string;
}

export function CraftCoursePanel({ headers, profiles, domainKey, rowCount }: CraftCoursePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);

  const stages = useMemo<CraftStage[]>(() => {
    const firstId = profiles.find((p) => p.role === 'id')?.name ?? headers[0] ?? 'ID';
    const cat1 = profiles.find((p) => p.role === 'category')?.name ?? headers[1] ?? 'Category';
    const cat2 = profiles.filter((p) => p.role === 'category')[1]?.name ?? cat1;
    const measure = profiles.find((p) => isAdditiveMeasureRole(p))?.name ?? profiles.find((p) => p.role === 'score')?.name ?? headers[headers.length - 1] ?? 'Value';
    const dateCol = profiles.find((p) => p.role === 'date' || p.role === 'year')?.name ?? 'Date';
    const hasMultiVal = profiles.some((p) => p.multiValueCount > 0);
    const hasAdditive = profiles.some((p) => isAdditiveMeasureRole(p));

    return [
      {
        number: 1,
        title: 'Excel Basics — Clean Table & Quick Inspection',
        goal: 'Turn raw rows into a structured Excel Table, inspect blanks/duplicates, and apply restrained visual highlights.',
        steps: [
          `Open the exported "Clean Data" sheet (${rowCount.toLocaleString()} records) — it is already formatted as native Table CleanDataTable (or press Ctrl+T inside Raw Data to create one).`,
          `Enable filter dropdowns (Ctrl+Shift+L) on "${cat1}" and "${firstId}" to spot unexpected blanks or spelling variants.`,
          `Run a multi-level sort: Sort "${cat1}" A→Z, then add a level sorting "${measure}" Largest→Smallest.`,
          `Select "${measure}" and apply Conditional Formatting -> Top/Bottom Rules or Color Scales (avoid over-coloring IDs or text columns).`,
        ],
        formulaOrM: `Shortcut Checklist: Ctrl+T (Create Table) · Ctrl+Shift+L (Toggle Filter) · Alt+A+S+S (Multi-level Sort)`,
        resultCheck: `Confirm row count equals ${rowCount.toLocaleString()} records with zero TOTAL rows inside the Table body.`,
        nextPreview: 'Stage 2 automates repeatable cleaning in Power Query so future uploads refresh with one click.',
      },
      {
        number: 2,
        title: 'Power Query — Automated Cleaning & Shaping',
        goal: 'Standardize types, trim whitespace, split multi-value tags, and preserve IDs as text repeatably.',
        steps: [
          'In Excel: Data -> Get Data -> From Table/Range (while inside CleanDataTable) to open the Power Query Editor.',
          `Verify data types: lock "${firstId}" as Text, "${dateCol}" as Date, and numeric measures as Decimal/Currency.`,
          `Transform -> Format -> Trim & Clean on text fields, and Home -> Remove Rows -> Remove Blank Rows / Remove Duplicates.`,
          hasMultiVal
            ? 'For multi-value delimited columns (comma/semicolon lists), use Transform -> Split Column -> By Delimiter -> Split into Rows before pivoting.'
            : 'If new derived bands (e.g. Month or Tier) are needed, use Add Column -> Conditional Column before loading.',
        ],
        formulaOrM: `let Source = Excel.CurrentWorkbook(){[Name="CleanDataTable"]}[Content], Typed = Table.TransformColumnTypes(Source, {{"${firstId}", type text}}) in Typed`,
        resultCheck: 'Close & Load to a Table; click Data -> Refresh All and confirm the bottom row count matches Clean Data.',
        nextPreview: 'Stage 3 builds audit-safe summary formulas referencing CleanDataTable by structured column names.',
      },
      {
        number: 3,
        title: 'Formulas & Structured Excel Tables',
        goal: `Compute ${hasAdditive ? 'SUMIFS, COUNTIFS, AVERAGEIFS' : 'COUNTIFS and AVERAGEIFS'} summaries and XLOOKUP/FILTER views without brittle cell ranges.`,
        steps: [
          'In "Calculations" and "Pivot Analysis", formulas reference CleanDataTable columns directly so adding rows updates totals automatically.',
          hasAdditive
            ? `Never SUM IDs, years, scores, or ages; apply SUMIFS/AVERAGEIFS only to additive measures like "${measure}".`
            : `For ${domainKey === 'film_tv' ? 'catalogue counts' : 'scores and ratings'}, aggregate using COUNTIFS and AVERAGEIFS rather than SUM.`,
          `Use UNIQUE(CleanDataTable[${cat1}]) and SORT(...) to generate a dynamic category list without manual typing.`,
          `Wrap lookups in IFERROR(XLOOKUP(...), "Not Found") to prevent #N/A cascades in report sheets.`,
        ],
        formulaOrM: hasAdditive
          ? `=SUMIFS(CleanDataTable[${measure}], CleanDataTable[${cat1}], A2)`
          : `=COUNTIFS(CleanDataTable[${cat1}], A2)`,
        resultCheck: 'Reconcile the sum/count of your summary block against Clean Data — zero #REF!, #VALUE!, or #DIV/0! errors.',
        nextPreview: 'Stage 4 turns these dimensions into interactive PivotTables connected via shared Slicers.',
      },
      {
        number: 4,
        title: 'PivotTables, Slicers & Date Timeline (Desktop Excel)',
        goal: 'Create interactive PivotTables in desktop Excel (since browser .xlsx exports provide formula Pivots & PNG previews).',
        steps: [
          `Click any cell inside "Clean Data" (CleanDataTable) and press Alt+N+V to insert a PivotTable on "Pivot Analysis" or a new sheet.`,
          `Drag "${cat1}" to Rows${cat2 !== cat1 ? ` (or "${cat2}" to Columns)` : ''} and "${measure}" to Values (set Value Field Settings to ${hasAdditive ? 'Sum / Average' : 'Count'}).`,
          `Select a PivotTable -> PivotTable Analyze -> Insert Slicer -> check "${cat1}"${cat2 !== cat1 ? ` and "${cat2}"` : ''}; also click Insert Timeline on "${dateCol}" if real dates exist.`,
          'Right-click each Slicer -> Report Connections -> tick ALL PivotTables so every chart filters together.',
        ],
        formulaOrM: 'Shortcuts: Alt+N+V (Insert PivotTable) · Right-click Slicer -> Report Connections -> Check all Pivots',
        resultCheck: `Click one "${cat1}" button on your Slicer and verify every linked PivotTable and PivotChart updates simultaneously.`,
        nextPreview: 'Stage 5 arranges KPIs and linked charts into a crisp one-page executive dashboard.',
      },
      {
        number: 5,
        title: 'Portfolio Project — One-Page Executive Dashboard',
        goal: 'Assemble title, 4–6 KPIs with definitions & N counts, sorted Top-10 charts, and Slicers on one screen.',
        steps: [
          'Keep one clean font across sheets, hide gridlines (View -> Show -> Gridlines unchecked), and align KPI cards across the top row.',
          'Each KPI card displays exact value, plain-English definition, and exact N records counted (excluding unplaced/N/A).',
          'Sort bar charts descending, cap categories at Top 10 + "Other", cap pie/donut charts at <= 5 slices, and state findings in titles.',
          'Include the Slicer/Timeline control column on the left or top so stakeholders slice live in desktop Excel.',
        ],
        formulaOrM: 'Chart Checklist: Finding-first title · Axis labels & units · Chronological dates · Max 5 pie slices',
        resultCheck: 'Zoom to fit all dashboard panels on one 16:9 screen with zero horizontal scrolling or clipped labels.',
        nextPreview: 'Stage 6 completes final audit checks before locking and exporting your PDF & Excel deliverables.',
      },
      {
        number: 6,
        title: 'Final Verification & Executive Handover',
        goal: 'Audit every number across Raw Data, Clean Data, Pivot Analysis, Dashboard, and PDF Report.',
        steps: [
          'Verify row count reconciliation: Raw Input Rows = Clean Data Rows + Excluded Rows.',
          'Confirm zero TOTAL rows exist inside Clean Data, zero formula errors remain, and Raw Data is 100% untouched.',
          'Double-check that PDF KPIs, Excel Pivot totals, and Dashboard chart callouts report identical figures.',
          'Record any remaining limitations (missing cells, correlation != causation, N/A vs 0) inside the Data Quality & PDF notes.',
        ],
        formulaOrM: 'Audit Sign-Off: Reconciled Rows · Zero Total Row in Clean Data · Non-Additive Roles Protected · Raw SHA-256 Locked',
        resultCheck: 'Review the Final Checks panel in Step 06 (Download) — all required audit checks show PASS before sharing.',
        nextPreview: 'Course complete — click Go to Download to export your 10-sheet Excel workbook and executive PDF report.',
      },
    ];
  }, [headers, profiles, domainKey, rowCount]);

  const current = stages[stageIdx] ?? stages[0];

  return (
    <section
      aria-label="Guided Excel Data Analysis Walkthrough"
      className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-subtle)]/50 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <BookOpen className="w-5 h-5 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-sm font-bold text-[var(--text)]">
              Guided Excel Walkthrough (6 Stages: Basics · Power Query · Formulas · Pivots · Dashboard)
            </div>
            <p className="text-xs text-[var(--muted)] truncate">
              Step-by-step instructions, shortcuts, and Excel formulas tailored dynamically to this file&apos;s columns.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] shrink-0 whitespace-nowrap">
          {expanded ? 'Hide guide' : 'Open guide'}
          {expanded ? <ChevronUp className="w-4 h-4" aria-hidden="true" /> : <ChevronDown className="w-4 h-4" aria-hidden="true" />}
        </span>
      </button>

      {expanded && (
        <div className="px-5 pb-5 pt-2 border-t border-[var(--border)] space-y-4">
          {/* Stage selector strip */}
          <div className="flex flex-wrap gap-1.5">
            {stages.map((s, idx) => (
              <button
                key={s.number}
                type="button"
                onClick={() => setStageIdx(idx)}
                className={`px-3 py-1.5 rounded-[7px] border text-xs font-semibold transition-colors whitespace-nowrap ${
                  idx === stageIdx
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
                }`}
              >
                Stage {s.number}
              </button>
            ))}
          </div>

          <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3 text-xs">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
                1. Current Stage — Stage {current.number} of {stages.length}
              </div>
              <h3 className="text-base font-bold text-[var(--text)] mt-0.5">{current.title}</h3>
              <p className="text-[var(--muted)] mt-0.5">{current.goal}</p>
            </div>

            <div className="space-y-1.5">
              <div className="font-bold text-[var(--text)]">2. Exact Steps</div>
              <ol className="list-decimal list-inside space-y-1 text-[var(--muted)] leading-relaxed">
                {current.steps.map((st, idx) => (
                  <li key={idx}>{st}</li>
                ))}
              </ol>
              <div className="mt-2 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-mono text-[11px] text-[var(--accent-blue)] overflow-x-auto">
                {current.formulaOrM}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              <div className="rounded-[8px] border border-[var(--primary)]/30 bg-[var(--surface)] p-3 space-y-1">
                <div className="font-bold text-[var(--primary)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>3. Result Check</span>
                </div>
                <p className="text-[var(--muted)] leading-relaxed">{current.resultCheck}</p>
              </div>
              <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1">
                <div className="font-bold text-[var(--text)]">4. Next Step Preview</div>
                <p className="text-[var(--muted)] leading-relaxed">{current.nextPreview}</p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border)]">
              <button
                type="button"
                disabled={stageIdx === 0}
                onClick={() => setStageIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Previous stage
              </button>
              <button
                type="button"
                disabled={stageIdx >= stages.length - 1}
                onClick={() => setStageIdx((i) => Math.min(stages.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[7px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold disabled:opacity-40"
              >
                Next stage
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
