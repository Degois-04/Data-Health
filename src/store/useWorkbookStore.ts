import { create } from 'zustand';
import {
  AnalysisTier,
  BusinessContextOverride,
  CalculatedColumnDef,
  ChangeLogEntry,
  CleaningActionType,
  CleaningRecipe,
  CleaningSnapshot,
  ColumnProfile,
  ColumnRole,
  ColumnType,
  DashboardChartConfig,
  DataRowRecord,
  SuggestedFix,
  ValidationRuleConfig,
  WorkbookSource,
  WorkflowStep,
} from '../types/data';
import {
  applyApprovedFixes,
  buildRecordsFromSheet,
  profileColumns,
  verifyReconciliation,
} from '../utils/dataEngine';
import { compileSafeFormula } from '../utils/formulaSafety';
import { detectCountryCodeFromData } from '../utils/currencies';

export interface GlobalFilters {
  region: string;
  category: string;
  slicerCol1?: string;
  slicerVal1: string;
  slicerCol2?: string;
  slicerVal2: string;
  search: string;
  dateFrom: string;
  dateTo: string;
}

const DEFAULT_RULES: ValidationRuleConfig = {
  requiredColumns: [],
  ranges: {},
  allowedValues: {},
  disallowNegative: [],
};

const DEFAULT_FILTERS: GlobalFilters = {
  region: 'all',
  category: 'all',
  slicerCol1: '',
  slicerVal1: 'all',
  slicerCol2: '',
  slicerVal2: 'all',
  search: '',
  dateFrom: '',
  dateTo: '',
};

const STORAGE_KEY = 'sheetclear-workspace-v1';

interface PersistedDraft {
  step: WorkflowStep;
  workbook: WorkbookSource;
  headers: string[];
  originalRows: DataRowRecord[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  changeLog: ChangeLogEntry[];
  appliedFixIds: string[];
  skippedFixIds: string[];
  typeOverrides: Record<string, ColumnType>;
  roleOverrides?: Record<string, ColumnRole>;
  businessContextOverride?: BusinessContextOverride;
  validationRules: ValidationRuleConfig;
  calculatedColumns: CalculatedColumnDef[];
  dashboardCharts: DashboardChartConfig[];
  savedCharts: DashboardChartConfig[];
  recipes: CleaningRecipe[];
  countryCode: string;
  userAnalysisGoal: string;
  analysisTier?: AnalysisTier;
  selectedToolkitModuleIds: number[];
  lastSavedAt: string;
}

interface WorkbookState {
  step: WorkflowStep;
  sessionId: string | null;
  workbook: WorkbookSource | null;
  headers: string[];
  originalRows: DataRowRecord[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  changeLog: ChangeLogEntry[];
  appliedFixIds: string[];
  skippedFixIds: string[];
  undoStack: CleaningSnapshot[];
  redoStack: CleaningSnapshot[];
  typeOverrides: Record<string, ColumnType>;
  roleOverrides: Record<string, ColumnRole>;
  businessContextOverride: BusinessContextOverride;
  validationRules: ValidationRuleConfig;
  calculatedColumns: CalculatedColumnDef[];
  dashboardCharts: DashboardChartConfig[];
  savedCharts: DashboardChartConfig[];
  globalFilters: GlobalFilters;
  recipes: CleaningRecipe[];
  countryCode: string;
  userAnalysisGoal: string;
  analysisTier: AnalysisTier;
  selectedToolkitModuleIds: number[];
  intermediateCountedSessions: string[];
  hasUnsavedChanges: boolean;
  lastSavedAt: string | null;
  expiresAtIso: string | null;

  setStep: (step: WorkflowStep) => void;
  loadWorkbook: (wb: WorkbookSource, sheetIndex?: number, headerRowIndex?: number) => void;
  selectSheetAndHeader: (sheetIndex: number, headerRowIndex: number) => void;
  setCountryCode: (countryCode: string) => void;
  setUserAnalysisGoal: (goal: string) => void;
  setAnalysisTier: (tier: AnalysisTier) => void;
  markIntermediateSessionCounted: (sessionKey: string) => void;
  setSelectedToolkitModuleIds: (ids: number[]) => void;
  setColumnTypeOverride: (column: string, type: ColumnType) => void;
  setColumnRoleOverride: (column: string, role: ColumnRole) => void;
  setBusinessContextOverride: (override: BusinessContextOverride) => void;
  setValidationRules: (rules: ValidationRuleConfig) => void;
  applyFixes: (fixes: SuggestedFix[], label?: string) => void;
  skipFix: (fixId: string) => void;
  manualEditCell: (rowId: string, column: string, newValue: string, ruleLabel?: string) => void;
  restoreExcludedRow: (rowId: string) => void;
  undo: () => void;
  redo: () => void;
  resetToOriginal: () => void;
  addCalculatedColumn: (name: string, formula: string) => { ok: boolean; error?: string };
  removeCalculatedColumn: (id: string) => void;
  setDashboardCharts: (charts: DashboardChartConfig[]) => void;
  addSavedChart: (chart: DashboardChartConfig) => void;
  removeSavedChart: (id: string) => void;
  setSavedCharts: (charts: DashboardChartConfig[]) => void;
  clearSavedCharts: () => void;
  setGlobalFilters: (patch: Partial<GlobalFilters>) => void;
  resetFilters: () => void;
  saveLocalRecipe: (name: string, description: string, ruleTypes: CleaningActionType[]) => CleaningRecipe;
  setRecipes: (recipes: CleaningRecipe[]) => void;
  deleteNow: () => void;
  hydrateFromStorage: () => void;
}

function buildDefaultCharts(headers: string[], profiles: ColumnProfile[]): DashboardChartConfig[] {
  const numCols = profiles.filter((p) => p.type === 'currency' || p.type === 'number');
  const textCols = profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 12);
  const dateCol = profiles.find((p) => p.type === 'date')?.name;
  const primaryVal = numCols.find((p) => /revenue|sales|total|amount/i.test(p.name))?.name ?? numCols[0]?.name ?? headers[0] ?? '';
  const secondaryVal = numCols.find((p) => p.name !== primaryVal)?.name ?? primaryVal;
  const cat1 = textCols[0]?.name ?? headers[0] ?? '';
  const cat2 = textCols[1]?.name ?? cat1;

  const charts: DashboardChartConfig[] = [];
  if (dateCol && primaryVal) {
    charts.push({
      id: 'chart_trend',
      title: `${primaryVal} Over Time`,
      type: 'line',
      categoryColumn: dateCol,
      valueColumn: primaryVal,
      visible: true,
    });
  }
  if (cat1 && primaryVal) {
    charts.push({
      id: 'chart_bar',
      title: `${primaryVal} by ${cat1}`,
      type: 'bar',
      categoryColumn: cat1,
      valueColumn: primaryVal,
      visible: true,
    });
  }
  if (numCols.length >= 2) {
    charts.push({
      id: 'chart_scatter',
      title: `${secondaryVal} vs ${primaryVal}`,
      type: 'scatter',
      categoryColumn: secondaryVal,
      valueColumn: primaryVal,
      secondaryColumn: secondaryVal,
      visible: true,
    });
  }
  if (cat2 && primaryVal) {
    charts.push({
      id: 'chart_pie',
      title: `Share by ${cat2} (Top 5)`,
      type: 'pie',
      categoryColumn: cat2,
      valueColumn: primaryVal,
      visible: true,
    });
  }
  return charts;
}

const MAX_PERSIST_ROWS = 5000;
const MAX_PERSIST_CELLS = 100000;

function getMaxUndoDepth(rowCount: number): number {
  if (rowCount > 150000) return 1;
  if (rowCount > 50000) return 3;
  if (rowCount > 10000) return 8;
  return 30;
}

function persistDraft(state: WorkbookState) {
  if (!state.workbook) return;
  const totalCells = state.originalRows.length * Math.max(1, state.headers.length);
  // Skip localStorage serialization on large workbooks to avoid QuotaExceededError,
  // main-thread stalls, and silent row truncation. In-memory state stays 100% intact.
  if (state.originalRows.length > MAX_PERSIST_ROWS || totalCells > MAX_PERSIST_CELLS) {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    return;
  }
  try {
    // Strip large raw base64 bytes if > 400 KB so localStorage never silently drops the save
    const slimWorkbook: WorkbookSource = {
      ...state.workbook,
      rawBytesBase64:
        state.workbook.rawBytesBase64 && state.workbook.rawBytesBase64.length < 400000
          ? state.workbook.rawBytesBase64
          : undefined,
    };
    const draft: PersistedDraft = {
      step: state.step === 'not_found' ? 'landing' : state.step,
      workbook: slimWorkbook,
      headers: state.headers,
      originalRows: state.originalRows,
      cleanRows: state.cleanRows,
      excludedRows: state.excludedRows,
      changeLog: state.changeLog.slice(0, 1000),
      appliedFixIds: state.appliedFixIds,
      skippedFixIds: state.skippedFixIds,
      typeOverrides: state.typeOverrides,
      roleOverrides: state.roleOverrides,
      businessContextOverride: state.businessContextOverride,
      validationRules: state.validationRules,
      calculatedColumns: state.calculatedColumns,
      dashboardCharts: state.dashboardCharts,
      savedCharts: state.savedCharts,
      recipes: state.recipes,
      countryCode: state.countryCode,
      userAnalysisGoal: state.userAnalysisGoal,
      analysisTier: state.analysisTier,
      selectedToolkitModuleIds: state.selectedToolkitModuleIds,
      lastSavedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or unavailable — memory state still intact
  }
}

export const useWorkbookStore = create<WorkbookState>((set, get) => ({
  step: 'landing',
  sessionId: null,
  workbook: null,
  headers: [],
  originalRows: [],
  cleanRows: [],
  excludedRows: [],
  changeLog: [],
  appliedFixIds: [],
  skippedFixIds: [],
  undoStack: [],
  redoStack: [],
  typeOverrides: {},
  roleOverrides: {},
  businessContextOverride: {},
  validationRules: DEFAULT_RULES,
  calculatedColumns: [],
  dashboardCharts: [],
  savedCharts: [],
  globalFilters: DEFAULT_FILTERS,
  recipes: [],
  countryCode: 'US',
  userAnalysisGoal: '',
  analysisTier: 'intermediate',
  selectedToolkitModuleIds: [2, 4, 5, 7],
  intermediateCountedSessions: [],
  hasUnsavedChanges: false,
  lastSavedAt: null,
  expiresAtIso: null,

  setStep: (step) => {
    set({ step });
    persistDraft(get());
    if (typeof window !== 'undefined' && step !== 'not_found') {
      const url = new URL(window.location.href);
      url.pathname = '/';
      const isNewPage = (url.searchParams.get('step') ?? 'landing') !== step;
      url.searchParams.set('step', step);
      // A new page gets its own history entry so Back returns to the previous one
      window.history[isNewPage ? 'pushState' : 'replaceState']({}, '', url.toString());
    }
  },

  loadWorkbook: (wb, sheetIndex = 0, headerRowIndex = 0) => {
    const safeSheetIdx = Math.max(0, Math.min(sheetIndex, wb.sheets.length - 1));
    const sheet = wb.sheets[safeSheetIdx];
    const safeHeaderIdx = Math.max(0, Math.min(headerRowIndex, Math.max(0, sheet.rawRows.length - 1)));
    const { headers, records } = buildRecordsFromSheet(sheet.rawRows, safeHeaderIdx);

    // Keep immutable original rows without triple deep-cloning; applyApprovedFixes & manualEditCell
    // clone before mutating so Data Rule #1 is always enforced at 1/3 the memory cost.
    const profiles = profileColumns(headers, records);
    const autoRequired = profiles.filter((p) => p.type === 'id').map((p) => p.name);
    const autoNoNeg = headers.filter((h) => /\b(units|qty|quantity|price|cost)\b/i.test(h));
    const expiresAtIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const flatSamples = records
      .slice(0, 40)
      .flatMap((r) => headers.map((h) => r.values[h] ?? ''))
      .filter(Boolean);
    const detectedCountry = wb.countryCode ?? detectCountryCodeFromData(headers, flatSamples);

    set({
      sessionId: `ses_${wb.sha256.slice(0, 16)}`,
      workbook: {
        ...wb,
        selectedSheetIndex: safeSheetIdx,
        headerRowIndex: safeHeaderIdx,
        countryCode: detectedCountry,
      },
      headers,
      originalRows: records,
      cleanRows: records,
      excludedRows: [],
      changeLog: [],
      appliedFixIds: [],
      skippedFixIds: [],
      undoStack: [],
      redoStack: [],
      typeOverrides: {},
      roleOverrides: {},
      businessContextOverride: {},
      validationRules: {
        requiredColumns: autoRequired,
        ranges: {},
        allowedValues: {},
        disallowNegative: autoNoNeg,
      },
      calculatedColumns: [],
      dashboardCharts: buildDefaultCharts(headers, profiles),
      savedCharts: [],
      globalFilters: DEFAULT_FILTERS,
      countryCode: detectedCountry,
      userAnalysisGoal: '',
      hasUnsavedChanges: false,
      lastSavedAt: new Date().toISOString(),
      expiresAtIso,
    });
    persistDraft(get());
  },

  selectSheetAndHeader: (sheetIndex, headerRowIndex) => {
    const wb = get().workbook;
    if (!wb) return;
    get().loadWorkbook(wb, sheetIndex, headerRowIndex);
  },

  setCountryCode: (countryCode) => {
    set((s) => ({
      countryCode,
      workbook: s.workbook ? { ...s.workbook, countryCode } : null,
    }));
    persistDraft(get());
  },

  setUserAnalysisGoal: (userAnalysisGoal) => {
    set({ userAnalysisGoal: userAnalysisGoal.slice(0, 1200) });
    persistDraft(get());
  },

  setAnalysisTier: (analysisTier) => {
    set({ analysisTier });
    persistDraft(get());
  },

  markIntermediateSessionCounted: (sessionKey) => {
    set((s) => ({
      intermediateCountedSessions: s.intermediateCountedSessions.includes(sessionKey)
        ? s.intermediateCountedSessions
        : [...s.intermediateCountedSessions, sessionKey],
    }));
  },

  setSelectedToolkitModuleIds: (selectedToolkitModuleIds) => {
    const sanitized = Array.from(new Set(selectedToolkitModuleIds)).filter((id) => id >= 1 && id <= 10).sort((a, b) => a - b);
    set({ selectedToolkitModuleIds: sanitized });
    persistDraft(get());
  },

  setColumnTypeOverride: (column, type) => {
    set((s) => ({ typeOverrides: { ...s.typeOverrides, [column]: type } }));
    persistDraft(get());
  },

  setColumnRoleOverride: (column, role) => {
    set((s) => ({ roleOverrides: { ...s.roleOverrides, [column]: role } }));
    persistDraft(get());
  },

  setBusinessContextOverride: (businessContextOverride) => {
    set({ businessContextOverride });
    persistDraft(get());
  },

  setValidationRules: (validationRules) => {
    set({ validationRules });
    persistDraft(get());
  },

  applyFixes: (fixes, label) => {
    const s = get();
    if (!s.workbook || fixes.length === 0) return;
    const sheetName = s.workbook.sheets[s.workbook.selectedSheetIndex]?.name ?? 'Sheet1';

    const maxUndo = getMaxUndoDepth(s.originalRows.length);
    const snapshot: CleaningSnapshot = {
      cleanRows: s.cleanRows,
      excludedRows: s.excludedRows,
      changeLog: s.changeLog,
      appliedFixIds: s.appliedFixIds,
      skippedFixIds: s.skippedFixIds,
      label: label ?? fixes.map((f) => f.title).join(', '),
      timestamp: new Date().toISOString(),
    };

    const result = applyApprovedFixes({
      sheet: sheetName,
      headers: s.headers,
      cleanRows: s.cleanRows,
      excludedRows: s.excludedRows,
      fixes,
      inputRowCount: s.originalRows.length,
    });

    if (!result.reconciliation.balanced) {
      throw new Error(result.reconciliation.message);
    }

    const newlyApplied = fixes.map((f) => f.id);
    set({
      cleanRows: result.cleanRows,
      excludedRows: result.excludedRows,
      changeLog: [...result.newLogEntries, ...s.changeLog],
      appliedFixIds: Array.from(new Set([...s.appliedFixIds, ...newlyApplied])),
      skippedFixIds: s.skippedFixIds.filter((id) => !newlyApplied.includes(id)),
      undoStack: [snapshot, ...s.undoStack].slice(0, maxUndo),
      redoStack: [],
      hasUnsavedChanges: true,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  skipFix: (fixId) => {
    set((s) => ({
      skippedFixIds: Array.from(new Set([...s.skippedFixIds, fixId])),
    }));
    persistDraft(get());
  },

  manualEditCell: (rowId, column, newValue, ruleLabel = 'Manual edit') => {
    const s = get();
    if (!s.workbook) return;
    const sheetName = s.workbook.sheets[s.workbook.selectedSheetIndex]?.name ?? 'Sheet1';
    const target = s.cleanRows.find((r) => r.rowId === rowId);
    if (!target) return;
    const oldValue = target.values[column] ?? '';
    if (oldValue === newValue) return;

    const maxUndo = getMaxUndoDepth(s.originalRows.length);
    const snapshot: CleaningSnapshot = {
      cleanRows: s.cleanRows,
      excludedRows: s.excludedRows,
      changeLog: s.changeLog,
      appliedFixIds: s.appliedFixIds,
      skippedFixIds: s.skippedFixIds,
      label: `Edit row ${target.originalRowNumber} (${column})`,
      timestamp: new Date().toISOString(),
    };

    const nextClean = s.cleanRows.map((r) =>
      r.rowId === rowId
        ? {
            ...r,
            values: { ...r.values, [column]: newValue },
            filledCells: oldValue.trim() === '' && newValue.trim() !== '' ? { ...r.filledCells, [column]: true } : r.filledCells,
          }
        : r,
    );

    const entry: ChangeLogEntry = {
      id: `chg_${Date.now()}`,
      sheet: sheetName,
      rowNumber: target.originalRowNumber,
      column,
      oldValue,
      newValue,
      rule: ruleLabel,
      timestamp: new Date().toISOString(),
      actionType: 'manual_edit',
    };

    set({
      cleanRows: nextClean,
      changeLog: [entry, ...s.changeLog],
      undoStack: [snapshot, ...s.undoStack].slice(0, maxUndo),
      redoStack: [],
      hasUnsavedChanges: true,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  restoreExcludedRow: (rowId) => {
    const s = get();
    if (!s.workbook) return;
    const sheetName = s.workbook.sheets[s.workbook.selectedSheetIndex]?.name ?? 'Sheet1';
    const row = s.excludedRows.find((r) => r.rowId === rowId);
    if (!row) return;

    const nextExcluded = s.excludedRows.filter((r) => r.rowId !== rowId);
    const restored: DataRowRecord = { ...row, excludedReason: undefined };
    const nextClean = [...s.cleanRows, restored].sort((a, b) => a.originalRowNumber - b.originalRowNumber);
    const check = verifyReconciliation(s.originalRows.length, nextClean.length, nextExcluded.length);
    if (!check.balanced) return;

    set({
      cleanRows: nextClean,
      excludedRows: nextExcluded,
      changeLog: [
        {
          id: `chg_${Date.now()}`,
          sheet: sheetName,
          rowNumber: row.originalRowNumber,
          column: 'Row',
          oldValue: `Excluded (${row.excludedReason ?? ''})`,
          newValue: 'Restored to Clean Data',
          rule: 'Manual restore row',
          timestamp: new Date().toISOString(),
          actionType: 'manual_edit',
        },
        ...s.changeLog,
      ],
      hasUnsavedChanges: true,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  undo: () => {
    const s = get();
    if (s.undoStack.length === 0) return;
    const [prev, ...restUndo] = s.undoStack;
    const currentSnap: CleaningSnapshot = {
      cleanRows: s.cleanRows,
      excludedRows: s.excludedRows,
      changeLog: s.changeLog,
      appliedFixIds: s.appliedFixIds,
      skippedFixIds: s.skippedFixIds,
      label: prev.label,
      timestamp: new Date().toISOString(),
    };
    set({
      cleanRows: prev.cleanRows,
      excludedRows: prev.excludedRows,
      changeLog: prev.changeLog,
      appliedFixIds: prev.appliedFixIds,
      skippedFixIds: prev.skippedFixIds,
      undoStack: restUndo,
      redoStack: [currentSnap, ...s.redoStack].slice(0, 30),
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  redo: () => {
    const s = get();
    if (s.redoStack.length === 0) return;
    const [next, ...restRedo] = s.redoStack;
    const currentSnap: CleaningSnapshot = {
      cleanRows: s.cleanRows,
      excludedRows: s.excludedRows,
      changeLog: s.changeLog,
      appliedFixIds: s.appliedFixIds,
      skippedFixIds: s.skippedFixIds,
      label: next.label,
      timestamp: new Date().toISOString(),
    };
    set({
      cleanRows: next.cleanRows,
      excludedRows: next.excludedRows,
      changeLog: next.changeLog,
      appliedFixIds: next.appliedFixIds,
      skippedFixIds: next.skippedFixIds,
      undoStack: [currentSnap, ...s.undoStack].slice(0, 30),
      redoStack: restRedo,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  resetToOriginal: () => {
    const s = get();
    if (!s.workbook) return;
    set({
      cleanRows: s.originalRows,
      excludedRows: [],
      changeLog: [],
      appliedFixIds: [],
      skippedFixIds: [],
      undoStack: [],
      redoStack: [],
      calculatedColumns: [],
      headers: s.headers.filter((h) => !s.calculatedColumns.some((c) => c.name === h)),
      hasUnsavedChanges: false,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  addCalculatedColumn: (name, formula) => {
    const s = get();
    const cleanName = name.trim().slice(0, 60);
    if (!cleanName) return { ok: false, error: 'Please enter a name for the new column.' };
    if (s.headers.includes(cleanName)) return { ok: false, error: `A column named "${cleanName}" already exists.` };
    const evalFormula = compileSafeFormula(formula);
    const sampleCheck = s.cleanRows.slice(0, 100).map((r) => evalFormula(r.values));
    if (sampleCheck.length > 0 && sampleCheck.every((res) => res.error !== null)) {
      const firstErr = sampleCheck[0].error ?? 'This formula could not be calculated.';
      const structural = /(not found|Unsupported|Invalid|Expected|Unexpected|Missing closing|empty|too long)/i.test(firstErr);
      return {
        ok: false,
        error: structural ? firstErr : 'No valid numbers were found in the selected column(s) for this calculation.',
      };
    }

    const sheetName = s.workbook?.sheets[s.workbook.selectedSheetIndex]?.name ?? 'Sheet1';
    const nextClean = s.cleanRows.map((r) => {
      const evalRes = evalFormula(r.values);
      return {
        ...r,
        values: {
          ...r.values,
          [cleanName]: evalRes.value !== null ? String(Math.round(evalRes.value * 100) / 100) : '',
        },
      };
    });

    set({
      headers: [...s.headers, cleanName],
      cleanRows: nextClean,
      calculatedColumns: [...s.calculatedColumns, { id: `calc_${Date.now()}`, name: cleanName, formula }],
      changeLog: [
        {
          id: `chg_${Date.now()}`,
          sheet: sheetName,
          rowNumber: 0,
          column: cleanName,
          oldValue: '(new column)',
          newValue: `Formula: ${formula}`,
          rule: 'Safe calculated column',
          timestamp: new Date().toISOString(),
          actionType: 'calculated_column',
        },
        ...s.changeLog,
      ],
      hasUnsavedChanges: true,
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
    return { ok: true };
  },

  removeCalculatedColumn: (id) => {
    const s = get();
    const def = s.calculatedColumns.find((c) => c.id === id);
    if (!def) return;
    set({
      headers: s.headers.filter((h) => h !== def.name),
      calculatedColumns: s.calculatedColumns.filter((c) => c.id !== id),
      cleanRows: s.cleanRows.map((r) => {
        const nextVals = { ...r.values };
        delete nextVals[def.name];
        return { ...r, values: nextVals };
      }),
      lastSavedAt: new Date().toISOString(),
    });
    persistDraft(get());
  },

  setDashboardCharts: (dashboardCharts) => {
    set({ dashboardCharts });
    persistDraft(get());
  },

  addSavedChart: (chart) => {
    set((s) => {
      const exists = s.savedCharts.some((c) => c.id === chart.id);
      const next = exists
        ? s.savedCharts.map((c) => (c.id === chart.id ? chart : c))
        : [...s.savedCharts, chart];
      return { savedCharts: next, hasUnsavedChanges: true, lastSavedAt: new Date().toISOString() };
    });
    persistDraft(get());
  },

  removeSavedChart: (id) => {
    set((s) => ({
      savedCharts: s.savedCharts.filter((c) => c.id !== id),
      lastSavedAt: new Date().toISOString(),
    }));
    persistDraft(get());
  },

  setSavedCharts: (savedCharts) => {
    set({ savedCharts, hasUnsavedChanges: true, lastSavedAt: new Date().toISOString() });
    persistDraft(get());
  },

  clearSavedCharts: () => {
    set({ savedCharts: [] });
    persistDraft(get());
  },

  setGlobalFilters: (patch) => {
    set((s) => ({ globalFilters: { ...s.globalFilters, ...patch } }));
  },

  resetFilters: () => set({ globalFilters: DEFAULT_FILTERS }),

  saveLocalRecipe: (name, description, ruleTypes) => {
    const recipe: CleaningRecipe = {
      id: `rec_${Date.now()}`,
      name: name.trim().slice(0, 120),
      description: description.trim().slice(0, 400),
      ruleTypes,
      createdAt: new Date().toISOString(),
    };
    set((s) => ({ recipes: [recipe, ...s.recipes] }));
    persistDraft(get());
    return recipe;
  },

  setRecipes: (recipes) => set({ recipes }),

  deleteNow: () => {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    set({
      step: 'upload',
      sessionId: null,
      workbook: null,
      headers: [],
      originalRows: [],
      cleanRows: [],
      excludedRows: [],
      changeLog: [],
      appliedFixIds: [],
      skippedFixIds: [],
      undoStack: [],
      redoStack: [],
      typeOverrides: {},
      roleOverrides: {},
      businessContextOverride: {},
      validationRules: DEFAULT_RULES,
      calculatedColumns: [],
      dashboardCharts: [],
      savedCharts: [],
      globalFilters: DEFAULT_FILTERS,
      countryCode: 'US',
      userAnalysisGoal: '',
      hasUnsavedChanges: false,
      lastSavedAt: null,
      expiresAtIso: null,
    });
  },

  hydrateFromStorage: () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw) as PersistedDraft;
      if (!draft || !draft.workbook || !Array.isArray(draft.headers)) return;

      const urlPath = typeof window !== 'undefined' ? window.location.pathname : '/';
      const hasUnknownPath = urlPath !== '/' && urlPath !== '/index.html';
      const urlStep = typeof window !== 'undefined' ? (new URLSearchParams(window.location.search).get('step') as WorkflowStep | null) : null;
      const validSteps: WorkflowStep[] = ['landing', 'upload', 'check', 'clean', 'analyse', 'dashboard', 'export', 'plans', 'security', 'policies', 'admin'];
      const chosenStep: WorkflowStep =
        hasUnknownPath || (urlStep !== null && !validSteps.includes(urlStep))
          ? 'not_found'
          : urlStep && validSteps.includes(urlStep)
            ? urlStep
            : draft.step === 'not_found'
              ? 'landing'
              : draft.step;

      set({
        step: chosenStep,
        sessionId: `ses_${draft.workbook.sha256.slice(0, 16)}`,
        workbook: draft.workbook,
        headers: draft.headers,
        originalRows: draft.originalRows,
        cleanRows: draft.cleanRows,
        excludedRows: draft.excludedRows,
        changeLog: draft.changeLog,
        appliedFixIds: draft.appliedFixIds ?? [],
        skippedFixIds: draft.skippedFixIds ?? [],
        typeOverrides: draft.typeOverrides ?? {},
        roleOverrides: draft.roleOverrides ?? {},
        businessContextOverride: draft.businessContextOverride ?? {},
        validationRules: draft.validationRules ?? DEFAULT_RULES,
        calculatedColumns: draft.calculatedColumns ?? [],
        dashboardCharts: draft.dashboardCharts ?? [],
        savedCharts: draft.savedCharts ?? [],
        recipes: draft.recipes ?? [],
        countryCode: draft.countryCode ?? draft.workbook.countryCode ?? 'US',
        userAnalysisGoal: typeof draft.userAnalysisGoal === 'string' ? draft.userAnalysisGoal : '',
        analysisTier:
          draft.analysisTier === 'simple' || draft.analysisTier === 'intermediate' || draft.analysisTier === 'advanced'
            ? draft.analysisTier
            : 'intermediate',
        selectedToolkitModuleIds: Array.isArray(draft.selectedToolkitModuleIds)
          ? draft.selectedToolkitModuleIds.filter((id) => id >= 1 && id <= 10)
          : [2, 4, 5, 7],
        lastSavedAt: draft.lastSavedAt ?? null,
        expiresAtIso: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
      });
    } catch {
      // Ignore corrupt draft
    }
  },
}));
