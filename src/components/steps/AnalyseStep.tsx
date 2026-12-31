import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Brain,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gauge,
  Layers,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  AnalysisTier,
  CalculatedColumnDef,
  ColumnProfile,
  DataIssue,
  DataRowRecord,
} from '../../types/data';
import { useIsDarkTheme } from '../../lib/useIsDarkTheme';
import {
  computeColumnSummary,
  computeCorrelation,
  computeMonthlyGrowth,
  formatNumber,
  generateExecutiveAdvice,
} from '../../utils/analysisEngine';
import {
  buildMlReadinessPlan,
  computeAdvancedStats,
  computeForecastSeries,
  computeLinearRegression,
} from '../../utils/advancedAnalytics';
import { buildChartOption } from '../../utils/chartGenerator';
import { formatCurrencyValue, getCountryCurrency } from '../../utils/currencies';
import { PlanEntitlements, resolveEffectiveTier } from '../../utils/entitlements';
import { parseNumericValue } from '../../utils/formulaSafety';
import { EChartBox } from '../EChartBox';

interface AnalyseStepProps {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  healthScore: number;
  reconciliationBalanced: boolean;
  calculatedColumns: CalculatedColumnDef[];
  countryCode: string;
  userAnalysisGoal: string;
  analysisTier: AnalysisTier;
  entitlements: PlanEntitlements;
  selectedToolkitModuleIds: number[];
  onChangeAnalysisTier: (tier: AnalysisTier) => void;
  onUseIntermediateQuota?: () => void;
  onOpenPlans?: () => void;
  onOpenAuth?: () => void;
  onChangeSelectedToolkitModuleIds: (ids: number[]) => void;
  onAddCalculatedColumn: (name: string, formula: string) => { ok: boolean; error?: string };
  onRemoveCalculatedColumn: (id: string) => void;
  onContinue: () => void;
}

const TIER_OPTIONS: {
  id: AnalysisTier;
  label: string;
  shortDesc: string;
  icon: typeof Gauge;
}[] = [
  {
    id: 'simple',
    label: 'Simple',
    shortDesc: 'KPI totals and plain-English takeaways only. No graphs.',
    icon: Gauge,
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    shortDesc: 'Visual relationship & trend graphs plus custom formula columns.',
    icon: BarChart3,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    shortDesc: 'Spread & outliers, linear regression, 3-month forecast & ML plan.',
    icon: Layers,
  },
];

type CalcOperationId =
  | 'SUM'
  | 'AVG'
  | 'MIN'
  | 'MAX'
  | 'SUBTRACT'
  | 'MULTIPLY'
  | 'DIVIDE'
  | 'MARGIN'
  | 'PCT_CHANGE'
  | 'RATIO_PCT'
  | 'SCALE_BY'
  | 'ADD_NUM'
  | 'SUBTRACT_NUM'
  | 'DIVIDE_BY'
  | 'POW'
  | 'ABS'
  | 'ROUND'
  | 'SQRT'
  | 'LOG'
  | 'LN'
  | 'EXP';

const CALC_OPERATIONS: {
  id: CalcOperationId;
  label: string;
  mode: 'multi' | 'binary' | 'unary' | 'unary_num';
  defaultParam?: string;
  paramLabel?: string;
  description: string;
}[] = [
  { id: 'SUM', label: 'Add columns together (SUM)', mode: 'multi', description: 'Adds two or more selected columns across each row.' },
  { id: 'AVG', label: 'Average across columns (AVERAGE)', mode: 'multi', description: 'Finds the average across the columns you check.' },
  { id: 'MIN', label: 'Lowest across columns (MIN)', mode: 'multi', description: 'Picks the smallest number across the columns you check.' },
  { id: 'MAX', label: 'Highest across columns (MAX)', mode: 'multi', description: 'Picks the largest number across the columns you check.' },
  { id: 'SUBTRACT', label: 'Subtract (Column A − Column B)', mode: 'binary', description: 'Subtracts Column B from Column A on every row.' },
  { id: 'MULTIPLY', label: 'Multiply (Column A × Column B)', mode: 'binary', description: 'Multiplies Column A by Column B (like Units × Price).' },
  { id: 'DIVIDE', label: 'Divide (Column A ÷ Column B)', mode: 'binary', description: 'Divides Column A by Column B (safely skips 0).' },
  { id: 'MARGIN', label: 'Profit Margin % ((A − B) ÷ A × 100)', mode: 'binary', description: 'Measures profit percentage from Revenue (A) and Cost (B).' },
  { id: 'PCT_CHANGE', label: 'Percent Growth ((B − A) ÷ A × 100)', mode: 'binary', description: 'Shows how much Column B grew or dropped compared to Column A.' },
  { id: 'RATIO_PCT', label: 'Share % ((A ÷ B) × 100)', mode: 'binary', description: 'Shows Column A as a percentage of Column B.' },
  { id: 'SCALE_BY', label: 'Multiply column by a number (× N)', mode: 'unary_num', defaultParam: '2', paramLabel: 'Multiply by', description: 'Multiplies any single column by a number you type (e.g. tax rate or conversion).' },
  { id: 'ADD_NUM', label: 'Add a fixed number (+ N)', mode: 'unary_num', defaultParam: '10', paramLabel: 'Number to add', description: 'Adds a fixed number to every row in one column.' },
  { id: 'SUBTRACT_NUM', label: 'Subtract a fixed number (− N)', mode: 'unary_num', defaultParam: '10', paramLabel: 'Number to subtract', description: 'Subtracts a fixed number from every row in one column.' },
  { id: 'DIVIDE_BY', label: 'Divide column by a number (÷ N)', mode: 'unary_num', defaultParam: '60', paramLabel: 'Divide by', description: 'Useful for unit conversion, like turning minutes into hours (÷ 60).' },
  { id: 'POW', label: 'Power / Exponent ([Column] ^ N)', mode: 'unary_num', defaultParam: '2', paramLabel: 'Exponent power', description: 'Raises a column to a power (2 = squared, 0.5 = square root).' },
  { id: 'ROUND', label: 'Round to 2 decimal places (ROUND)', mode: 'unary', description: 'Cleans up messy decimals to 2 places.' },
  { id: 'ABS', label: 'Make positive (ABS)', mode: 'unary', description: 'Turns negative numbers into positive numbers.' },
  { id: 'SQRT', label: 'Square root (SQRT)', mode: 'unary', description: 'Computes the square root of positive numbers.' },
  { id: 'LOG', label: 'Log base 10 (LOG)', mode: 'unary', description: 'Compresses very wide scales (only numbers above 0).' },
  { id: 'LN', label: 'Natural log (LN)', mode: 'unary', description: 'Natural logarithm for numbers greater than 0.' },
  { id: 'EXP', label: 'Exponential (EXP)', mode: 'unary', description: 'Raises e to the power of the selected column (capped for safety).' },
];

export function AnalyseStep({
  fileName,
  sheetName,
  headers,
  rows,
  profiles,
  issues,
  healthScore,
  reconciliationBalanced,
  calculatedColumns,
  countryCode,
  userAnalysisGoal,
  analysisTier,
  entitlements,
  onChangeAnalysisTier,
  onUseIntermediateQuota,
  onOpenPlans,
  onOpenAuth,
  onAddCalculatedColumn,
  onRemoveCalculatedColumn,
  onContinue,
}: AnalyseStepProps) {
  const isDark = useIsDarkTheme();
  const currency = useMemo(() => getCountryCurrency(countryCode), [countryCode]);
  const tier = resolveEffectiveTier(analysisTier, entitlements);
  const [lockedNoticeTier, setLockedNoticeTier] = useState<'intermediate' | 'advanced' | null>(null);

  // Include strict numeric/currency columns AND any non-protected column where >=25% of sample rows yield clean numbers (e.g. "90 min", "2 Seasons", "release_year").
  const calculableCols = useMemo(() => {
    const sampleLimit = Math.min(rows.length, 200);
    return profiles
      .filter((p) => {
        if (p.type === 'number' || p.type === 'currency') return true;
        if (p.isProtectedText || p.type === 'date' || p.type === 'email' || p.type === 'phone') {
          return false;
        }
        let nonEmpty = 0;
        let numeric = 0;
        for (let i = 0; i < sampleLimit; i++) {
          const raw = (rows[i]?.values[p.name] ?? '').trim();
          if (!raw) continue;
          nonEmpty++;
          if (parseNumericValue(raw) !== null) numeric++;
        }
        return nonEmpty > 0 && numeric / nonEmpty >= 0.25;
      })
      .map((p) => p.name);
  }, [profiles, rows]);

  const numericCols = useMemo(
    () => profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name),
    [profiles],
  );
  const formulaCols = calculableCols.length > 0 ? calculableCols : numericCols;

  const currencyColSet = useMemo(
    () => new Set(profiles.filter((p) => p.type === 'currency').map((p) => p.name)),
    [profiles],
  );
  const fmtCol = (colName: string, val: number | null) =>
    currencyColSet.has(colName) ? formatCurrencyValue(val, currency) : formatNumber(val);

  const dateCols = useMemo(() => profiles.filter((p) => p.type === 'date').map((p) => p.name), [profiles]);

  const mlPlan = useMemo(
    () => buildMlReadinessPlan({ fileName, sheetName, headers, rows, profiles }),
    [fileName, sheetName, headers, rows, profiles],
  );

  // Build transparent, fact-based AI thinking trace grounded in the actual workbook
  const thinkingSteps = useMemo(() => {
    const protectedCols = profiles.filter((p) => p.isProtectedText).map((p) => p.name);
    const nonNumericCount = Math.max(0, headers.length - formulaCols.length);
    const steps: { title: string; detail: string }[] = [
      {
        title: `Scanning ${rows.length.toLocaleString()} row(s) across ${headers.length} column(s) in "${sheetName}"`,
        detail: `Separating ${formulaCols.length} number/unit column(s) (${formulaCols.slice(0, 4).join(', ') || 'none'}${formulaCols.length > 4 ? ', ...' : ''}) from ${nonNumericCount} text or date column(s).`,
      },
      {
        title: 'Protecting IDs, codes, and flagged issues before doing math',
        detail:
          protectedCols.length > 0
            ? `Keeping ${protectedCols.join(', ')} safely locked as text so leading zeros are never lost. Flagging ${issues.length} issue note(s) without inventing missing values.`
            : `Checked all ${headers.length} columns for blanks, duplicate rows, and weird text errors (${issues.length} note(s) flagged).`,
      },
      {
        title: 'Measuring spread, highs, lows, and column connections',
        detail:
          formulaCols.length >= 2
            ? `Comparing ${formulaCols[0]} and ${formulaCols[1]} to check how strongly they move together and spotting extreme outliers.`
            : `Summarizing totals, averages, and middle values for ${formulaCols[0] ?? 'your active columns'}.`,
      },
      {
        title: 'Preparing Machine-Learning (Python & R) training & test plan',
        detail: mlPlan.targetColumn
          ? `Selected "${mlPlan.targetColumn}" as the target (${mlPlan.problemType}). Readiness: ${mlPlan.readinessScore}/100 with an ${mlPlan.trainRows}/${mlPlan.testRows} train-test split.`
          : `Data structured for clustering and pattern discovery (${mlPlan.readinessScore}/100 readiness).`,
      },
    ];
    if (userAnalysisGoal.trim()) {
      steps.push({
        title: 'Aligning results with what you asked for',
        detail: `Checking your goal ("${userAnalysisGoal.trim().slice(0, 100)}${userAnalysisGoal.trim().length > 100 ? '…' : ''}") to match the clearest numbers and graphs.`,
      });
    }
    return steps;
  }, [rows.length, headers.length, sheetName, formulaCols, profiles, issues.length, mlPlan, userAnalysisGoal]);

  const [isAnalyzing, setIsAnalyzing] = useState(true);
  const [stageIndex, setStageIndex] = useState(0);
  const [showThinkingTrace, setShowThinkingTrace] = useState(false);
  const timersRef = useRef<number[]>([]);

  const isTierUnlocked = (t: AnalysisTier): boolean => {
    if (t === 'simple') return entitlements.canSelectSimpleView;
    if (t === 'intermediate') return entitlements.canSelectIntermediateView;
    return entitlements.canSelectAdvancedView;
  };

  // Sync store if current plan drops below requested tier
  useEffect(() => {
    if (tier !== analysisTier) {
      onChangeAnalysisTier(tier);
    }
  }, [tier, analysisTier, onChangeAnalysisTier]);

  // Record Starter plan Intermediate quota usage when intermediate/advanced view finishes loading
  useEffect(() => {
    if (!isAnalyzing && (tier === 'intermediate' || tier === 'advanced')) {
      onUseIntermediateQuota?.();
    }
  }, [isAnalyzing, tier, onUseIntermediateQuota]);

  const runAnalysisLoader = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setIsAnalyzing(true);
    setStageIndex(0);

    const stepMs = rows.length > 5000 ? 150 : 210;
    thinkingSteps.forEach((_, idx) => {
      if (idx === 0) return;
      const t = window.setTimeout(() => setStageIndex(idx), idx * stepMs);
      timersRef.current.push(t);
    });
    const finish = window.setTimeout(() => {
      startTransition(() => {
        setStageIndex(thinkingSteps.length);
        setIsAnalyzing(false);
      });
    }, thinkingSteps.length * stepMs + 100);
    timersRef.current.push(finish);
  };

  useEffect(() => {
    runAnalysisLoader();
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileName, sheetName]);

  const handleSelectTier = (nextTier: AnalysisTier) => {
    if (!isTierUnlocked(nextTier)) {
      setLockedNoticeTier(nextTier === 'advanced' ? 'advanced' : 'intermediate');
      return;
    }
    setLockedNoticeTier(null);
    if (nextTier === tier) return;
    onChangeAnalysisTier(nextTier);
    runAnalysisLoader();
  };

  const [valCol, setValCol] = useState(
    formulaCols.find((c) => /revenue|sales|total|amount|salary|handle|duration/i.test(c)) ?? formulaCols[0] ?? '',
  );
  const [corrX, setCorrX] = useState(formulaCols[0] ?? '');
  const [corrY, setCorrY] = useState(formulaCols[1] ?? formulaCols[0] ?? '');
  const [dateCol, setDateCol] = useState(dateCols[0] ?? '');
  const [edaCol, setEdaCol] = useState(
    formulaCols.find((c) => /revenue|sales|total|amount|salary|handle|duration/i.test(c)) ?? formulaCols[0] ?? '',
  );

  // If user mentioned two columns in their goal prompt, pre-select them for Relationship graph
  useEffect(() => {
    if (!userAnalysisGoal.trim() || formulaCols.length < 2) return;
    const lowerGoal = userAnalysisGoal.toLowerCase();
    const matched = formulaCols.filter((c) => lowerGoal.includes(c.toLowerCase()));
    if (matched.length >= 2) {
      setCorrX(matched[0]);
      setCorrY(matched[1]);
    } else if (matched.length === 1) {
      const other = formulaCols.find((c) => c !== matched[0]);
      if (other) {
        setCorrX(other);
        setCorrY(matched[0]);
      }
    }
  }, [userAnalysisGoal, formulaCols]);

  useEffect(() => {
    if (!valCol && formulaCols[0]) setValCol(formulaCols[0]);
    if (!edaCol && formulaCols[0]) setEdaCol(formulaCols[0]);
    if (!corrX && formulaCols[0]) setCorrX(formulaCols[0]);
    if (!corrY && (formulaCols[1] ?? formulaCols[0])) setCorrY(formulaCols[1] ?? formulaCols[0]);
    if (!dateCol && dateCols[0]) setDateCol(dateCols[0]);
  }, [formulaCols, dateCols, valCol, edaCol, corrX, corrY, dateCol]);

  // Separated Formula Builder (pick formula + pick any detected number/unit column(s) + name new column)
  const [calcName, setCalcName] = useState('');
  const [calcOp, setCalcOp] = useState<CalcOperationId>('SUM');
  const [calcMultiCols, setCalcMultiCols] = useState<string[]>(() => formulaCols.slice(0, 2));
  const [calcColA, setCalcColA] = useState(formulaCols[0] ?? '');
  const [calcColB, setCalcColB] = useState(formulaCols[1] ?? formulaCols[0] ?? '');
  const [calcParam, setCalcParam] = useState('2');
  const [calcMsg, setCalcMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setCalcMultiCols((prev) => {
      const valid = prev.filter((c) => formulaCols.includes(c));
      return valid.length > 0 ? valid : formulaCols.slice(0, 2);
    });
    if (!calcColA || !formulaCols.includes(calcColA)) setCalcColA(formulaCols[0] ?? '');
    if (!calcColB || !formulaCols.includes(calcColB)) setCalcColB(formulaCols[1] ?? formulaCols[0] ?? '');
  }, [formulaCols, calcColA, calcColB]);

  const activeCalcOpMeta = useMemo(
    () => CALC_OPERATIONS.find((o) => o.id === calcOp) ?? CALC_OPERATIONS[0],
    [calcOp],
  );

  const generatedFormula = useMemo(() => {
    const paramNum = Number(calcParam);
    const safeParam = Number.isFinite(paramNum) ? String(paramNum) : '';

    if (activeCalcOpMeta.mode === 'multi') {
      if (calcMultiCols.length === 0) return '';
      const refs = calcMultiCols.map((c) => `[${c}]`).join(', ');
      return `${calcOp}(${refs})`;
    }
    if (activeCalcOpMeta.mode === 'unary') {
      if (!calcColA) return '';
      if (calcOp === 'ROUND') return `ROUND([${calcColA}], 2)`;
      return `${calcOp}([${calcColA}])`;
    }
    if (activeCalcOpMeta.mode === 'unary_num') {
      if (!calcColA || !safeParam) return '';
      if (calcOp === 'SCALE_BY') return `[${calcColA}] * ${safeParam}`;
      if (calcOp === 'ADD_NUM') return `[${calcColA}] + ${safeParam}`;
      if (calcOp === 'SUBTRACT_NUM') return `[${calcColA}] - ${safeParam}`;
      if (calcOp === 'DIVIDE_BY') return `[${calcColA}] / ${safeParam}`;
      if (calcOp === 'POW') return `POW([${calcColA}], ${safeParam})`;
      return '';
    }
    if (!calcColA || !calcColB) return '';
    if (calcOp === 'SUBTRACT') return `[${calcColA}] - [${calcColB}]`;
    if (calcOp === 'MULTIPLY') return `[${calcColA}] * [${calcColB}]`;
    if (calcOp === 'DIVIDE') return `[${calcColA}] / [${calcColB}]`;
    if (calcOp === 'MARGIN') return `MARGIN([${calcColA}], [${calcColB}])`;
    if (calcOp === 'PCT_CHANGE') return `PCT_CHANGE([${calcColA}], [${calcColB}])`;
    if (calcOp === 'RATIO_PCT') return `([${calcColA}] / [${calcColB}]) * 100`;
    return '';
  }, [activeCalcOpMeta.mode, calcMultiCols, calcOp, calcColA, calcColB, calcParam]);

  const deferredValCol = useDeferredValue(valCol);
  const deferredCorrX = useDeferredValue(corrX);
  const deferredCorrY = useDeferredValue(corrY);
  const deferredDateCol = useDeferredValue(dateCol);
  const deferredEdaCol = useDeferredValue(edaCol);

  const activeSummary = useMemo(
    () => (!isAnalyzing && tier === 'simple' && deferredValCol ? computeColumnSummary(rows, deferredValCol, issues) : null),
    [isAnalyzing, tier, rows, deferredValCol, issues],
  );

  const growth = useMemo(
    () =>
      !isAnalyzing && (tier === 'intermediate' || tier === 'advanced') && deferredDateCol && deferredValCol
        ? computeMonthlyGrowth(rows, deferredDateCol, deferredValCol)
        : [],
    [isAnalyzing, tier, rows, deferredDateCol, deferredValCol],
  );

  const correlation = useMemo(
    () =>
      !isAnalyzing && (tier === 'intermediate' || tier === 'advanced') && deferredCorrX && deferredCorrY
        ? computeCorrelation(rows, deferredCorrX, deferredCorrY)
        : null,
    [isAnalyzing, tier, rows, deferredCorrX, deferredCorrY],
  );

  const corrChartOption = useMemo(() => {
    if (isAnalyzing || (tier !== 'intermediate' && tier !== 'advanced') || !deferredCorrX || !deferredCorrY) {
      return null;
    }
    const isXTime = /year|date|time|period|month/i.test(deferredCorrX);
    const chartType = isXTime ? 'line' : 'scatter';
    return buildChartOption(
      {
        id: 'analyse_corr_scatter',
        title: `${deferredCorrX} vs ${deferredCorrY} (${isXTime ? 'Trend Line' : 'Correlation Scatter'})`,
        type: chartType,
        categoryColumn: deferredCorrX,
        secondaryColumn: deferredCorrX,
        valueColumn: deferredCorrY,
        visible: true,
      },
      rows,
      isDark,
      { isCurrency: currencyColSet.has(deferredCorrY), currency },
    );
  }, [isAnalyzing, tier, deferredCorrX, deferredCorrY, rows, isDark, currencyColSet, currency]);

  const advancedStats = useMemo(
    () => (!isAnalyzing && tier === 'advanced' && deferredEdaCol ? computeAdvancedStats(rows, deferredEdaCol) : null),
    [isAnalyzing, tier, rows, deferredEdaCol],
  );

  const regression = useMemo(
    () =>
      !isAnalyzing && tier === 'advanced' && deferredCorrX && deferredCorrY
        ? computeLinearRegression(rows, deferredCorrX, deferredCorrY)
        : null,
    [isAnalyzing, tier, rows, deferredCorrX, deferredCorrY],
  );

  const forecastSeries = useMemo(
    () => (!isAnalyzing && tier === 'advanced' && growth.length > 0 ? computeForecastSeries(growth, 3) : []),
    [isAnalyzing, tier, growth],
  );

  const categoryCols = useMemo(
    () =>
      profiles
        .filter((p) => (p.role === 'category' || p.type === 'text') && !p.isProtectedText && p.uniqueCount >= 2 && p.uniqueCount <= 30)
        .map((p) => p.name),
    [profiles],
  );

  const [catCol, setCatCol] = useState(categoryCols[0] ?? '');
  useEffect(() => {
    if (!catCol && categoryCols[0]) setCatCol(categoryCols[0]);
  }, [catCol, categoryCols]);

  const growthChartOption = useMemo(() => {
    if (isAnalyzing || (tier !== 'intermediate' && tier !== 'advanced') || !deferredDateCol || !deferredValCol) {
      return null;
    }
    return buildChartOption(
      {
        id: 'analyse_growth_line',
        title: `${deferredValCol} Monthly Trend`,
        type: 'line',
        categoryColumn: deferredDateCol,
        valueColumn: deferredValCol,
        visible: true,
      },
      rows,
      isDark,
      { isCurrency: currencyColSet.has(deferredValCol), currency },
    );
  }, [isAnalyzing, tier, deferredDateCol, deferredValCol, rows, isDark, currencyColSet, currency]);

  const categoryChartOption = useMemo(() => {
    if (isAnalyzing || (tier !== 'intermediate' && tier !== 'advanced') || !catCol || !deferredValCol) {
      return null;
    }
    return buildChartOption(
      {
        id: 'analyse_category_bar',
        title: `${deferredValCol} by ${catCol}`,
        type: 'bar',
        categoryColumn: catCol,
        valueColumn: deferredValCol,
        visible: true,
      },
      rows,
      isDark,
      { isCurrency: currencyColSet.has(deferredValCol), currency },
    );
  }, [isAnalyzing, tier, catCol, deferredValCol, rows, isDark, currencyColSet, currency]);

  const forecastChartOption = useMemo(() => {
    if (isAnalyzing || tier !== 'advanced' || forecastSeries.length === 0) return null;
    return {
      tooltip: { trigger: 'axis' as const },
      legend: {
        top: 0,
        textStyle: { color: isDark ? '#cbd5e1' : '#334155', fontSize: 11 },
      },
      grid: { left: 56, right: 20, top: 34, bottom: 36 },
      xAxis: {
        type: 'category' as const,
        data: forecastSeries.map((pt) => pt.period),
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
      },
      yAxis: {
        type: 'value' as const,
        axisLabel: { color: isDark ? '#94a3b8' : '#475569', fontSize: 11 },
        splitLine: { lineStyle: { color: isDark ? '#1e293b' : '#e2e8f0' } },
      },
      series: [
        {
          name: 'Actual',
          type: 'line' as const,
          smooth: true,
          data: forecastSeries.map((pt) => pt.actual),
          itemStyle: { color: '#059669' },
          lineStyle: { width: 2.5 },
        },
        {
          name: 'Forecast Estimate',
          type: 'line' as const,
          smooth: true,
          lineStyle: { type: 'dashed' as const, width: 2.5, color: '#2563eb' },
          itemStyle: { color: '#2563eb' },
          data: forecastSeries.map((pt) => pt.forecast),
        },
      ],
    };
  }, [isAnalyzing, tier, forecastSeries, isDark]);

  const executiveAdvice = useMemo(
    () => (!isAnalyzing ? generateExecutiveAdvice(rows, profiles, issues, healthScore, reconciliationBalanced) : null),
    [isAnalyzing, rows, profiles, issues, healthScore, reconciliationBalanced],
  );

  const completenessPct = useMemo(() => {
    const totalCells = Math.max(1, rows.length * headers.length);
    const filled = profiles.reduce((acc, p) => acc + p.filledCount, 0);
    return Math.round((filled / totalCells) * 100);
  }, [rows.length, headers.length, profiles]);

  const progressPct = Math.min(
    100,
    Math.round(((stageIndex + (isAnalyzing ? 0.45 : 0)) / Math.max(1, thinkingSteps.length)) * 100),
  );
  const maxBinCount = Math.max(1, ...(advancedStats?.histogram.map((b) => b.count) ?? [1]));

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">04. Understand your numbers</h1>
          <p className="text-sm text-[var(--muted)]">
            Pick Simple, Intermediate, or Advanced view. Everything is explained in everyday words.
            {currency.currencyCode ? ` Money amounts use ${currency.countryName} (${currency.currencyCode}).` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
        >
          Open Dashboard
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Analysis Level Selector (Simple / Intermediate / Advanced with Plan Locks) */}
      <div role="tablist" aria-label="How deep should the analysis go?" className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {TIER_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = tier === opt.id;
          const locked = !isTierUnlocked(opt.id);
          const badge =
            opt.id === 'advanced' && locked
              ? 'Master Plan 🔒'
              : opt.id === 'intermediate' && locked
                ? entitlements.mode === 'starter'
                  ? '10/10 limit reached 🔒'
                  : 'Starter+ 🔒'
                : opt.id === 'intermediate' && entitlements.starterIntermediateLimit !== null
                  ? `${entitlements.starterIntermediateRemaining} / ${entitlements.starterIntermediateLimit} left`
                  : null;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTier(opt.id)}
              className={`text-left rounded-[12px] border p-4 transition-all ${
                locked
                  ? 'border-[var(--border)] bg-[var(--surface-subtle)]/70 opacity-85 hover:border-[var(--warning)]'
                  : active
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/8 ring-1 ring-[var(--accent-blue)]/40'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--primary)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-[var(--text)]">
                  {locked ? (
                    <Lock className="w-4 h-4 text-[var(--warning)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Icon
                      className={`w-4 h-4 ${active ? 'text-[var(--accent-blue)]' : 'text-[var(--primary)]'}`}
                      aria-hidden="true"
                    />
                  )}
                  {opt.label} View
                </span>
                {locked ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--warning-bg)] text-[var(--warning)] text-[10px] font-bold whitespace-nowrap">
                    {badge}
                  </span>
                ) : badge ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--primary)]/10 text-[var(--primary)] text-[10px] font-bold tabular-nums whitespace-nowrap">
                    {badge}
                  </span>
                ) : (
                  active && <CheckCircle2 className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="mt-1.5 text-xs text-[var(--muted)] leading-relaxed">{opt.shortDesc}</p>
            </button>
          );
        })}
      </div>

      {/* Upgrade / Unlock prompt when clicking a locked view */}
      {lockedNoticeTier && (
        <div
          role="status"
          className="rounded-[12px] border border-[var(--warning)] bg-[var(--warning-bg)] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text)]"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-bold">
                {lockedNoticeTier === 'advanced'
                  ? 'Advanced View is locked — Master Plan required'
                  : entitlements.mode === 'starter'
                    ? 'You have used all 10 Intermediate analyses with graphs on the Starter pack'
                    : 'Intermediate View with graphs is locked on the Free account'}
              </div>
              <p className="text-[var(--muted)]">
                {lockedNoticeTier === 'advanced'
                  ? 'Upgrade to the Master plan to unlock outlier spread histograms, linear regression predictions, 3-month forecasts, and ML readiness plans.'
                  : entitlements.mode === 'starter'
                    ? 'Upgrade to Medium or Master for unlimited Intermediate analyses with graphs.'
                    : 'Upgrade to Starter (10 Intermediate analyses + formula columns) or Medium/Master for unlimited Intermediate visual analytics.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3.5 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
              >
                View Plans &amp; Upgrade
              </button>
            )}
            {entitlements.isGuest && onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:border-[var(--primary)]"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      )}

      {/* Step-by-Step AI-Thinking Loader */}
      {isAnalyzing ? (
        <section
          aria-live="polite"
          aria-busy="true"
          className="rounded-[12px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Brain className="w-5 h-5 text-[var(--accent-red)] animate-pulse shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-bold text-[var(--text)]">
                  {`Thinking through your ${tier} analysis step by step…`}
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  {thinkingSteps[Math.min(stageIndex, thinkingSteps.length - 1)]?.title}
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-[var(--accent-blue)] tabular-nums">
              {progressPct}%
            </span>
          </div>

          <div className="w-full h-2 rounded-full bg-[var(--surface-subtle)] overflow-hidden border border-[var(--border)]">
            <div
              className="h-full bg-gradient-to-r from-[var(--primary)] via-[var(--accent-blue)] to-[var(--accent-red)] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="space-y-2 text-xs">
            {thinkingSteps.map((step, idx) => {
              const done = idx < stageIndex;
              const current = idx === stageIndex;
              if (idx > stageIndex + 1) return null;
              return (
                <div
                  key={step.title}
                  className={`rounded-[8px] border px-3.5 py-2.5 space-y-1 transition-all ${
                    done
                      ? 'border-[var(--primary)]/40 bg-[var(--primary)]/5 text-[var(--text)]'
                      : current
                        ? 'border-[var(--accent-blue)]/50 bg-[var(--accent-blue)]/8 text-[var(--text)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    {done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    ) : current ? (
                      <Loader2 className="w-3.5 h-3.5 text-[var(--accent-blue)] animate-spin shrink-0" aria-hidden="true" />
                    ) : (
                      <span className="w-3.5 h-3.5 rounded-full border border-[var(--border)] shrink-0" aria-hidden="true" />
                    )}
                    <span>{step.title}</span>
                  </div>
                  <p className="pl-5.5 text-[11px] text-[var(--muted)] leading-relaxed">{step.detail}</p>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Completed banner with expandable AI thinking trace */}
          <div className="rounded-[10px] border border-[var(--primary)]/35 bg-[var(--primary)]/8 px-4 py-3 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-semibold text-[var(--text)]">
                <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                {tier === 'simple'
                  ? `Done checking ${rows.length.toLocaleString()} row(s) and ${headers.length} column(s) — Simple View ready (KPIs & summary, no graphs).`
                  : `Done checking ${rows.length.toLocaleString()} row(s) and ${headers.length} column(s) — ${tier === 'advanced' ? 'Advanced Analytics & Forecast' : 'Intermediate Visuals & Formulas'} ready.`}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowThinkingTrace((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--text)] hover:text-[var(--accent-blue)]"
                >
                  <Brain className="w-3.5 h-3.5 text-[var(--accent-red)]" aria-hidden="true" />
                  <span>{showThinkingTrace ? 'Hide steps taken' : 'See steps taken'}</span>
                  {showThinkingTrace ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
                <button
                  type="button"
                  onClick={runAnalysisLoader}
                  className="text-[var(--accent-blue)] font-semibold hover:underline"
                >
                  Re-run check
                </button>
              </div>
            </div>

            {showThinkingTrace && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[var(--border)]">
                {thinkingSteps.map((step, i) => (
                  <div key={step.title} className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-2.5 space-y-0.5">
                    <div className="font-semibold text-[var(--text)]">{i + 1}. {step.title}</div>
                    <p className="text-[11px] text-[var(--muted)] leading-snug">{step.detail}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {entitlements.canUseGoalPrompt && userAnalysisGoal.trim() && (
            <div className="rounded-[10px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] px-4 py-3 text-xs flex items-start gap-2.5">
              <Sparkles className="w-4 h-4 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-0.5">
                <div className="font-bold text-[var(--text)]">What you asked us to focus on</div>
                <p className="text-[var(--muted)] leading-relaxed">{userAnalysisGoal.trim()}</p>
              </div>
            </div>
          )}

          {/* ── SIMPLE TIER ──────────────────────────────────────────────────── */}
          {tier === 'simple' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--muted)]">Clean rows ready</div>
                  <div className="text-2xl font-bold text-[var(--text)] mt-1">{rows.length.toLocaleString()}</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">{headers.length} columns</div>
                </div>
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--muted)]">How full the sheet is</div>
                  <div className="text-2xl font-bold text-[var(--primary)] mt-1">{completenessPct}%</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">Filled boxes</div>
                </div>
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--muted)]">Health score</div>
                  <div className="text-2xl font-bold text-[var(--accent-blue)] mt-1">{healthScore}/100</div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">{issues.length} item(s) to note</div>
                </div>
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--muted)] truncate">
                    {activeSummary ? `Total ${activeSummary.column}` : 'Number columns'}
                  </div>
                  <div className="text-2xl font-bold text-[var(--text)] mt-1 font-mono">
                    {activeSummary ? fmtCol(activeSummary.column, activeSummary.sum) : formulaCols.length}
                  </div>
                  <div className="text-[11px] text-[var(--muted)] mt-0.5">
                    {activeSummary ? `Average ${fmtCol(activeSummary.column, activeSummary.average)}` : 'Found'}
                  </div>
                </div>
              </div>

              {executiveAdvice && (
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                  <h2 className="text-sm font-bold text-[var(--text)]">Clear summary of what your data shows</h2>
                  <ul className="space-y-2 text-xs text-[var(--text)] leading-relaxed">
                    {executiveAdvice.statements.map((st) => (
                      <li key={st} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{st}</span>
                      </li>
                    ))}
                    {executiveAdvice.advice.slice(0, 3).map((adv) => (
                      <li key={adv.heading} className="flex items-start gap-2 text-[var(--muted)]">
                        <Sparkles className="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          <strong className="text-[var(--text)]">{adv.heading}:</strong> {adv.detail}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* ── INTERMEDIATE & ADVANCED SHARED CORE (Formula Builder + Interactive Graphs) ── */}
          {(tier === 'intermediate' || tier === 'advanced') && entitlements.canSelectIntermediateView && (
            <>
              {/* Intermediate Visual Analytics Graphs (not shown in Simple View) */}
              <section aria-label="Intermediate visual analytics" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[var(--text)] flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                      <span>Visual Relationship &amp; Trend Graphs</span>
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Explore how two numbers move together, track month-by-month growth, and compare top categories.
                    </p>
                  </div>
                  {entitlements.starterIntermediateLimit !== null && (
                    <span className="text-xs font-mono font-semibold text-[var(--primary)]">
                      Starter Quota: {entitlements.starterIntermediateRemaining} / {entitlements.starterIntermediateLimit} Intermediate left
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Card 1: Correlation & Relationship Scatter/Trend */}
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--text)]">Column Relationship</h3>
                      {formulaCols.length >= 2 && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <select
                            aria-label="X column for relationship graph"
                            value={corrX}
                            onChange={(e) => setCorrX(e.target.value)}
                            className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                          >
                            {formulaCols.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                          <span className="text-[var(--muted)]">vs</span>
                          <select
                            aria-label="Y column for relationship graph"
                            value={corrY}
                            onChange={(e) => setCorrY(e.target.value)}
                            className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                          >
                            {formulaCols.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                    {corrChartOption ? (
                      <EChartBox option={corrChartOption} title={`${corrX} vs ${corrY}`} height={290} />
                    ) : (
                      <p className="text-xs text-[var(--muted)] py-10 text-center">
                        Need at least two number columns to draw a relationship graph.
                      </p>
                    )}
                    {correlation && (
                      <p className="text-xs text-[var(--muted)] leading-relaxed">
                        <strong className="text-[var(--text)]">
                          Correlation (
                          {correlation.r === null
                            ? 'Not enough pairs'
                            : Math.abs(correlation.r) >= 0.7
                              ? 'Strong'
                              : Math.abs(correlation.r) >= 0.4
                                ? 'Moderate'
                                : 'Weak'}
                          , r = {correlation.r !== null ? correlation.r.toFixed(2) : 'N/A'}):
                        </strong>{' '}
                        {correlation.r === null
                          ? `Only ${correlation.includedPairs} complete number pair(s) available.`
                          : correlation.r >= 0.4
                            ? `As ${corrX} increases, ${corrY} tends to increase across ${correlation.includedPairs.toLocaleString()} matched rows.`
                            : correlation.r <= -0.4
                              ? `As ${corrX} increases, ${corrY} tends to decrease across ${correlation.includedPairs.toLocaleString()} matched rows.`
                              : `Weak linear movement between ${corrX} and ${corrY} across ${correlation.includedPairs.toLocaleString()} matched rows.`}
                      </p>
                    )}
                  </div>

                  {/* Card 2: Monthly Trend OR Category Breakdown */}
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[var(--text)]">
                        {growthChartOption ? 'Month-by-Month Growth Trend' : 'Category Breakdown'}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {!growthChartOption && categoryCols.length > 0 && (
                          <select
                            aria-label="Category column for breakdown graph"
                            value={catCol}
                            onChange={(e) => setCatCol(e.target.value)}
                            className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                          >
                            {categoryCols.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        )}
                        {formulaCols.length > 0 && (
                          <select
                            aria-label="Measure column for trend or breakdown graph"
                            value={valCol}
                            onChange={(e) => setValCol(e.target.value)}
                            className="px-2.5 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                          >
                            {formulaCols.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                    {growthChartOption ? (
                      <>
                        <EChartBox option={growthChartOption} title={`${valCol} Monthly Trend`} height={290} />
                        {growth.length > 0 && (
                          <p className="text-xs text-[var(--muted)]">
                            Latest month: <strong className="text-[var(--text)]">{growth[growth.length - 1].period}</strong>{' '}
                            ({fmtCol(valCol, growth[growth.length - 1].value)}
                            {growth[growth.length - 1].growthPct !== null
                              ? `, ${growth[growth.length - 1].growthPct! >= 0 ? '+' : ''}${growth[growth.length - 1].growthPct!.toFixed(1)}% MoM`
                              : ''}
                            ).
                          </p>
                        )}
                      </>
                    ) : categoryChartOption ? (
                      <EChartBox option={categoryChartOption} title={`${valCol} by ${catCol}`} height={290} />
                    ) : (
                      <p className="text-xs text-[var(--muted)] py-10 text-center">
                        Add a date or category column to plot trends and group comparisons.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* Safe Formula Column Builder — Available as of Starter pack */}
              {entitlements.canUseFormulaColumns && (
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                      Add your own formula column
                    </h2>
                    <p className="text-[var(--muted)]">
                      1) Choose a math formula, 2) Pick the columns you want, and 3) Give the new column a name. {activeCalcOpMeta.description}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--accent-blue)]">
                    {formulaCols.length} number/unit column(s) available
                  </span>
                </div>

                {formulaCols.length === 0 ? (
                  <p className="text-[var(--muted)]">No number or unit columns were found in this sheet yet.</p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                      <label className="md:col-span-4 flex flex-col gap-2">
                        <span className="font-semibold text-[var(--text)]">1. Choose formula</span>
                        <select
                          aria-label="Select calculation function"
                          value={calcOp}
                          onChange={(e) => {
                            const nextId = e.target.value as CalcOperationId;
                            setCalcOp(nextId);
                            const meta = CALC_OPERATIONS.find((o) => o.id === nextId);
                            if (meta?.defaultParam) setCalcParam(meta.defaultParam);
                          }}
                          className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                        >
                          {CALC_OPERATIONS.map((op) => (
                            <option key={op.id} value={op.id}>
                              {op.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="md:col-span-5 flex flex-col gap-2">
                        <span className="font-semibold text-[var(--text)]">3. Name for new column</span>
                        <input
                          type="text"
                          placeholder="e.g., Hours, Margin %, or Total Cost"
                          value={calcName}
                          onChange={(e) => setCalcName(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                        />
                      </label>

                      <div className="md:col-span-3">
                        <button
                          type="button"
                          disabled={!generatedFormula || !calcName.trim()}
                          onClick={() => {
                            if (!generatedFormula) {
                              setCalcMsg({ ok: false, text: 'Please select at least one column for this formula.' });
                              return;
                            }
                            const res = onAddCalculatedColumn(calcName, generatedFormula);
                            if (res.ok) {
                              setCalcMsg({ ok: true, text: `Added new column "${calcName.trim()}" cleanly.` });
                              setCalcName('');
                            } else {
                              setCalcMsg({ ok: false, text: res.error || 'Could not create that column.' });
                            }
                          }}
                          className="w-full px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold hover:opacity-90 disabled:opacity-40 min-h-[38px]"
                        >
                          Create column
                        </button>
                      </div>
                    </div>

                    {/* 2. Column Selection */}
                    <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[var(--text)]">2. Pick column(s) to calculate with</span>
                        {generatedFormula && (
                          <span className="text-[11px] font-mono text-[var(--accent-blue)]">
                            Formula: {generatedFormula}
                          </span>
                        )}
                      </div>

                      {activeCalcOpMeta.mode === 'multi' && (
                        <div className="flex flex-wrap gap-2">
                          {formulaCols.map((col) => {
                            const checked = calcMultiCols.includes(col);
                            return (
                              <label
                                key={col}
                                className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-[6px] border cursor-pointer transition-colors ${
                                  checked
                                    ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--text)] font-semibold'
                                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setCalcMultiCols((prev) =>
                                      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col],
                                    )
                                  }
                                  className="accent-[var(--primary)]"
                                />
                                <span>{col}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {activeCalcOpMeta.mode === 'binary' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <label className="flex flex-col gap-2">
                            <span className="text-[11px] text-[var(--muted)]">Column A</span>
                            <select
                              aria-label="Select first column"
                              value={calcColA}
                              onChange={(e) => setCalcColA(e.target.value)}
                              className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                            >
                              {formulaCols.map((col) => (
                                <option key={col} value={col}>{col}</option>
                              ))}
                            </select>
                          </label>
                          <label className="flex flex-col gap-2">
                            <span className="text-[11px] text-[var(--muted)]">Column B</span>
                            <select
                              aria-label="Select second column"
                              value={calcColB}
                              onChange={(e) => setCalcColB(e.target.value)}
                              className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                            >
                              {formulaCols.map((col) => (
                                <option key={col} value={col}>{col}</option>
                              ))}
                            </select>
                          </label>
                        </div>
                      )}

                      {activeCalcOpMeta.mode === 'unary_num' && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <label className="flex flex-col gap-2">
                            <span className="text-[11px] text-[var(--muted)]">Column</span>
                            <select
                              aria-label="Select column for math formula"
                              value={calcColA}
                              onChange={(e) => setCalcColA(e.target.value)}
                              className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                            >
                              {formulaCols.map((col) => (
                                <option key={col} value={col}>{col}</option>
                              ))}
                            </select>
                          </label>
                          <label className="flex flex-col gap-2">
                            <span className="text-[11px] text-[var(--muted)]">
                              {activeCalcOpMeta.paramLabel ?? 'Number'}
                            </span>
                            <input
                              type="number"
                              step="any"
                              aria-label={activeCalcOpMeta.paramLabel ?? 'Custom number'}
                              value={calcParam}
                              onChange={(e) => setCalcParam(e.target.value)}
                              className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                            />
                          </label>
                        </div>
                      )}

                      {activeCalcOpMeta.mode === 'unary' && (
                        <label className="flex flex-col gap-2 max-w-sm">
                          <span className="text-[11px] text-[var(--muted)]">Column</span>
                          <select
                            aria-label="Select column for single-column calculation"
                            value={calcColA}
                            onChange={(e) => setCalcColA(e.target.value)}
                            className="w-full px-3 py-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                          >
                            {formulaCols.map((col) => (
                              <option key={col} value={col}>{col}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {calcMsg && (
                  <p className={calcMsg.ok ? 'text-[var(--primary)] font-medium' : 'text-[var(--error)]'}>
                    {calcMsg.text}
                  </p>
                )}
                {calculatedColumns.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border)] space-y-1.5">
                    {calculatedColumns.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2">
                        <span className="font-mono truncate">
                          <strong>{c.name}</strong> = {c.formula}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove calculated column ${c.name}`}
                          onClick={() => onRemoveCalculatedColumn(c.id)}
                          className="text-[var(--error)] hover:opacity-80"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              )}
            </>
          )}

          {/* ── ADVANCED TIER ONLY (Master Plan & Guest Trial) ───────────────── */}
          {tier === 'advanced' && entitlements.canSelectAdvancedView && (
            <div className="space-y-5">
              {/* Distribution & Extreme Value Spread */}
              <section className="rounded-[12px] border border-[var(--accent-blue)]/35 bg-[var(--surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                      How values are spread out &amp; unusual numbers
                    </h2>
                    <p className="text-xs text-[var(--muted)]">
                      Shows typical low, middle, and high ranges plus rows that jump far outside the normal pattern.
                    </p>
                  </div>
                  <select
                    aria-label="Column for spread check"
                    value={edaCol}
                    onChange={(e) => setEdaCol(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                  >
                    {formulaCols.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {!advancedStats ? (
                  <p className="text-xs text-[var(--muted)]">
                    Need at least two numbers in this column to show the spread.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
                      {[
                        { label: 'Typical swing', value: fmtCol(edaCol, advancedStats.stdDev) },
                        { label: 'Spread score', value: formatNumber(advancedStats.variance) },
                        { label: 'Bottom 25% mark', value: fmtCol(edaCol, advancedStats.q1) },
                        { label: 'Top 25% mark', value: fmtCol(edaCol, advancedStats.q3) },
                        { label: 'Middle 50% range', value: fmtCol(edaCol, advancedStats.iqr) },
                        { label: 'Tilt (skew)', value: advancedStats.skewness.toFixed(2) },
                        { label: 'Pattern shape', value: advancedStats.distributionShape },
                        { label: 'Unusual values', value: String(advancedStats.outlierCount) },
                      ].map((m) => (
                        <div key={m.label} className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3">
                          <div className="text-[11px] text-[var(--muted)]">{m.label}</div>
                          <div className="font-bold font-mono text-[var(--text)] mt-0.5 truncate">{m.value}</div>
                        </div>
                      ))}
                    </div>

                    <div className="lg:col-span-5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                      <div className="text-xs font-semibold text-[var(--text)]">
                        Value groups ({advancedStats.count} records)
                      </div>
                      <div className="space-y-1.5 text-[11px] tabular-nums">
                        {advancedStats.histogram.map((bin) => {
                          const isModal = bin.count > 0 && bin.count === maxBinCount;
                          return (
                            <div key={bin.label} className="grid grid-cols-12 items-center gap-2">
                              <span className="col-span-4 font-mono text-[var(--muted)] truncate">{bin.label}</span>
                              <div className="col-span-6 h-3 rounded-[3px] bg-[var(--surface-subtle)] overflow-hidden">
                                <div
                                  className={`h-full rounded-r-[3px] ${
                                    isModal ? 'bg-[#2A78D6] dark:bg-[#5BA0F2]' : 'bg-[#B4B4B4] dark:bg-[#64748B]'
                                  }`}
                                  style={{ width: `${Math.round((bin.count / maxBinCount) * 100)}%` }}
                                />
                              </div>
                              <span
                                className={`col-span-2 text-right font-mono ${
                                  isModal ? 'font-bold text-[#2A78D6] dark:text-[#5BA0F2]' : 'font-semibold text-[var(--text)]'
                                }`}
                              >
                                {bin.count}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </section>

              {/* Trend Line Prediction & 3-Period Forecast */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
                  <h2 className="text-sm font-bold text-[var(--text)] flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                    Straight-line prediction ({corrX || 'X'} → {corrY || 'Y'})
                  </h2>
                  {regression && regression.slope !== null ? (
                    <div className="space-y-2.5 tabular-nums">
                      <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3 font-mono text-sm font-bold text-[var(--accent-blue)]">
                        {regression.equation}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-2.5">
                          <div className="text-[10px] text-[var(--muted)]">How well it fits</div>
                          <div className="font-mono font-bold text-[var(--text)] mt-0.5">
                            {regression.rSquared !== null ? `${(regression.rSquared * 100).toFixed(1)}%` : '—'}
                          </div>
                        </div>
                        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-2.5">
                          <div className="text-[10px] text-[var(--muted)]">Change per step</div>
                          <div className="font-mono font-bold text-[var(--text)] mt-0.5">
                            {regression.slope.toFixed(3)}
                          </div>
                        </div>
                        <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-2.5">
                          <div className="text-[10px] text-[var(--muted)]">Rows used</div>
                          <div className="font-mono font-bold text-[var(--text)] mt-0.5">{regression.n}</div>
                        </div>
                      </div>
                      <p className="text-[var(--muted)]">
                        Computed linear trend prediction across available observations.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[var(--muted)]">
                      Pick two different number columns above to draw a prediction formula.
                    </p>
                  )}
                </div>

                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
                  <h2 className="text-sm font-bold text-[var(--text)]">Next 3 months estimate</h2>
                  {forecastSeries.filter((p) => p.forecast !== null).length === 0 ? (
                    <p className="text-[var(--muted)]">
                      Needs at least 2 monthly periods from a date column and a number column.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {forecastChartOption && (
                        <EChartBox option={forecastChartOption} title="3-Month Forecast Trajectory" height={210} />
                      )}
                      <div className="overflow-x-auto max-h-[210px] overflow-y-auto">
                        <table className="w-full text-left text-xs tabular-nums border-collapse">
                          <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                            <tr>
                              <th className="py-1.5 px-2">Month</th>
                              <th className="py-1.5 px-2 text-right">Actual</th>
                              <th className="py-1.5 px-2 text-right">Estimate</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border)]/50">
                            {forecastSeries.map((pt) => (
                              <tr key={pt.period} className={pt.forecast !== null ? 'bg-[var(--accent-blue)]/5' : ''}>
                                <td className="py-1.5 px-2 font-mono">{pt.period}</td>
                                <td className="py-1.5 px-2 text-right font-mono">
                                  {pt.actual !== null ? fmtCol(valCol, pt.actual) : '—'}
                                </td>
                                <td className="py-1.5 px-2 text-right font-mono font-semibold text-[var(--accent-blue)]">
                                  {pt.forecast !== null ? fmtCol(valCol, pt.forecast) : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Advanced Machine Learning Readiness Card */}
              <section className="rounded-[12px] border border-[var(--primary)]/35 bg-[var(--surface)] p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Brain className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[var(--text)]">Machine Learning Readiness &amp; Train/Test Split</h2>
                  </div>
                  <span className="font-mono font-bold text-[var(--primary)] tabular-nums">
                    Readiness: {mlPlan.readinessScore}/100
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 tabular-nums">
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="text-[11px] text-[var(--muted)]">Suggested target</div>
                    <div className="font-bold text-[var(--text)] mt-0.5 truncate">{mlPlan.targetColumn || 'Pattern / Clustering'}</div>
                    <div className="text-[11px] text-[var(--muted)]">{mlPlan.problemType}</div>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="text-[11px] text-[var(--muted)]">Recommended split</div>
                    <div className="font-bold font-mono text-[var(--text)] mt-0.5">
                      {mlPlan.trainRows.toLocaleString()} train / {mlPlan.testRows.toLocaleString()} test
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">80% training · 20% validation</div>
                  </div>
                  <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-3">
                    <div className="text-[11px] text-[var(--muted)]">Top predictor columns</div>
                    <div className="font-bold text-[var(--text)] mt-0.5 truncate">
                      {[...mlPlan.numericFeatures, ...mlPlan.categoricalFeatures].slice(0, 4).join(', ') || 'Auto-selected'}
                    </div>
                    <div className="text-[11px] text-[var(--muted)]">
                      {mlPlan.numericFeatures.length + mlPlan.categoricalFeatures.length} feature(s) ready
                    </div>
                  </div>
                </div>
              </section>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
