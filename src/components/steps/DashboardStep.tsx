import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Filter,
  Globe2,
  Info,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AnalysisTier,
  ColumnProfile,
  DashboardChartConfig,
  DataIssue,
  DataRowRecord,
  UserProfile,
} from '../../types/data';
import { GlobalFilters } from '../../store/useWorkbookStore';
import { PlanEntitlements } from '../../utils/entitlements';
import {
  computeDomainKpis,
  splitMultiValueTokens,
} from '../../utils/analysisEngine';
import {
  BestChartRecommendation,
  buildChartDetails,
  buildChartOption,
  buildColumnMetadataForCrawler,
  buildDetailedChartExplanation,
  buildExecutiveDashboardCharts,
  ChartCandidateSummary,
  CrawledGuideSummary,
  getEChartsSeriesDisplay,
  proposeChartForColumns,
  renderChartConfigToPng,
  selectBestChartLocally,
} from '../../utils/chartGenerator';
import { getCachedDateColumn } from '../../utils/columnCache';
import { getCountryCurrency } from '../../utils/currencies';
import { isAdditiveMeasureRole } from '../../utils/dataEngine';
import { detectDatasetDomain } from '../../utils/fileDescription';
import { parseNumericValue } from '../../utils/formulaSafety';
import { useIsDarkTheme } from '../../lib/useIsDarkTheme';
import { CraftCoursePanel } from '../CraftCoursePanel';
import { EChartBox } from '../EChartBox';

interface DashboardStepProps {
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
  issues: DataIssue[];
  charts: DashboardChartConfig[];
  savedCharts: DashboardChartConfig[];
  filters: GlobalFilters;
  countryCode: string;
  userAnalysisGoal: string;
  sheetName?: string;
  userProfile?: UserProfile | null;
  analysisTier: AnalysisTier;
  entitlements: PlanEntitlements;
  onOpenPlans?: () => void;
  onSwitchToIntermediate?: () => void;
  onUpdateCharts: (charts: DashboardChartConfig[]) => void;
  onAddSavedChart: (chart: DashboardChartConfig) => void;
  onRemoveSavedChart: (id: string) => void;
  onUpdateFilters: (patch: Partial<GlobalFilters>) => void;
  onResetFilters: () => void;
  onChartImageCaptured: (chartId: string, title: string, dataUrl: string, explanation?: string) => void;
  onContinue: () => void;
}

interface RecommendApiResponse {
  recommendation?: {
    type: DashboardChartConfig['type'];
    echartsSeries?: string;
    categoryColumn: string;
    valueColumn: string;
    title: string;
    rationale: string;
    sourceLabel: string;
    mode: 'web-grounded' | 'web-crawled' | 'best-practice';
    confidence?: number;
    crawledAt?: string;
    sources?: { title: string; url: string }[];
    crawledGuides?: CrawledGuideSummary[];
    candidates?: ChartCandidateSummary[];
  } | null;
}

interface DescribeChartApiResponse {
  bestTitle?: string;
  detailedExplanation?: string;
  namingSource?: string;
}

function safeHttpsHref(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

const CHART_TYPE_LABELS: Record<DashboardChartConfig['type'], string> = {
  scatter: 'Scatter + Trend Line (Relationship)',
  line: 'Line (Change over time)',
  bar: 'Bar (Vertical columns)',
  horizontal_bar: 'Bar (Horizontal ranked)',
  pie: 'Pie / Donut (Share)',
  histogram: 'Histogram (Value groups)',
  treemap: 'Treemap (Block sizes)',
};

export function DashboardStep({
  headers,
  rows,
  profiles,
  savedCharts,
  filters,
  countryCode,
  userAnalysisGoal,
  sheetName = '',
  analysisTier,
  entitlements,
  onOpenPlans,
  onSwitchToIntermediate,
  onAddSavedChart,
  onRemoveSavedChart,
  onUpdateFilters,
  onResetFilters,
  onChartImageCaptured,
  onContinue,
}: DashboardStepProps) {
  const isDark = useIsDarkTheme();
  const currency = useMemo(() => getCountryCurrency(countryCode), [countryCode]);
  const canRenderCharts = entitlements.canUseGraphsInWorkspace && analysisTier !== 'simple';
  const hasCrawlerAccess = entitlements.canUseLiveCrawler && canRenderCharts;
  const canBuildCustom = entitlements.canBuildCustomGraphs && canRenderCharts;

  const domainInfo = useMemo(
    () => detectDatasetDomain(headers, sheetName),
    [headers, sheetName],
  );

  // Determine top 2 Slicer dimensions + Date Timeline column
  const slicerCandidates = useMemo(
    () =>
      [...profiles]
        .filter((p) => p.role === 'category' && p.uniqueCount >= 2 && p.uniqueCount <= 40)
        .sort((a, b) => {
          const aPref = /\b(region|category|type|country|department|major|placed|rating|status|channel|segment)\b/i.test(a.name) ? 0 : 1;
          const bPref = /\b(region|category|type|country|department|major|placed|rating|status|channel|segment)\b/i.test(b.name) ? 0 : 1;
          if (aPref !== bPref) return aPref - bPref;
          return a.uniqueCount - b.uniqueCount;
        }),
    [profiles],
  );
  const slicer1Prof = useMemo(() => {
    if (filters.slicerCol1) {
      const found = slicerCandidates.find((p) => p.name === filters.slicerCol1);
      if (found) return found;
    }
    return slicerCandidates[0] ?? null;
  }, [filters.slicerCol1, slicerCandidates]);

  const slicer2Prof = useMemo(() => {
    if (filters.slicerCol2) {
      const found = slicerCandidates.find((p) => p.name === filters.slicerCol2);
      if (found) return found;
    }
    return slicerCandidates.find((p) => p.name !== slicer1Prof?.name) ?? null;
  }, [filters.slicerCol2, slicerCandidates, slicer1Prof?.name]);

  const dateCol = useMemo(
    () => profiles.find((p) => p.role === 'date' || p.type === 'date')?.name ?? null,
    [profiles],
  );

  const slicer1Options = useMemo(() => {
    if (!slicer1Prof) return [] as string[];
    const counts = new Map<string, number>();
    const scanLimit = Math.min(rows.length, 15000);
    for (let i = 0; i < scanLimit; i++) {
      const raw = (rows[i]?.values[slicer1Prof.name] ?? '').trim();
      if (!raw) continue;
      if (slicer1Prof.multiValueCount > 0) {
        for (const t of splitMultiValueTokens(raw)) counts.set(t, (counts.get(t) ?? 0) + 1);
      } else {
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([val]) => val);
  }, [slicer1Prof, rows]);

  const slicer2Options = useMemo(() => {
    if (!slicer2Prof) return [] as string[];
    const counts = new Map<string, number>();
    const scanLimit = Math.min(rows.length, 15000);
    for (let i = 0; i < scanLimit; i++) {
      const raw = (rows[i]?.values[slicer2Prof.name] ?? '').trim();
      if (!raw) continue;
      if (slicer2Prof.multiValueCount > 0) {
        for (const t of splitMultiValueTokens(raw)) counts.set(t, (counts.get(t) ?? 0) + 1);
      } else {
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 25)
      .map(([val]) => val);
  }, [slicer2Prof, rows]);

  const deferredFilters = useDeferredValue(filters);

  // Filter rows live across Slicers + Date Timeline + Search
  const filteredRows = useMemo(() => {
    const hasSlicer1 = Boolean(slicer1Prof && deferredFilters.slicerVal1 && deferredFilters.slicerVal1 !== 'all');
    const hasSlicer2 = Boolean(slicer2Prof && deferredFilters.slicerVal2 && deferredFilters.slicerVal2 !== 'all');
    const hasDate = Boolean(dateCol && (deferredFilters.dateFrom || deferredFilters.dateTo));
    const q = deferredFilters.search.trim().toLowerCase();
    const hasFilter = hasSlicer1 || hasSlicer2 || hasDate || Boolean(q);
    if (!hasFilter) return rows;

    const cachedIso = hasDate && dateCol ? getCachedDateColumn(rows, dateCol).iso : null;
    const s1Name = slicer1Prof?.name ?? '';
    const s1Multi = Boolean(slicer1Prof && slicer1Prof.multiValueCount > 0);
    const s1Val = deferredFilters.slicerVal1;
    const s2Name = slicer2Prof?.name ?? '';
    const s2Multi = Boolean(slicer2Prof && slicer2Prof.multiValueCount > 0);
    const s2Val = deferredFilters.slicerVal2;
    const dateFrom = deferredFilters.dateFrom;
    const dateTo = deferredFilters.dateTo;

    const out: DataRowRecord[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      if (hasSlicer1) {
        const raw = (row.values[s1Name] ?? '').trim();
        if (s1Multi) {
          if (!splitMultiValueTokens(raw).includes(s1Val)) continue;
        } else if (raw !== s1Val) {
          continue;
        }
      }
      if (hasSlicer2) {
        const raw = (row.values[s2Name] ?? '').trim();
        if (s2Multi) {
          if (!splitMultiValueTokens(raw).includes(s2Val)) continue;
        } else if (raw !== s2Val) {
          continue;
        }
      }
      if (cachedIso) {
        const iso = cachedIso[i];
        if (!iso) continue;
        if (dateFrom && iso < dateFrom) continue;
        if (dateTo && iso > dateTo) continue;
      }
      if (q) {
        let hit = false;
        for (let hIdx = 0; hIdx < headers.length; hIdx++) {
          if ((row.values[headers[hIdx]] ?? '').toLowerCase().includes(q)) {
            hit = true;
            break;
          }
        }
        if (!hit) continue;
      }
      out.push(row);
    }
    return out;
  }, [rows, headers, deferredFilters, slicer1Prof, slicer2Prof, dateCol]);

  const deferredRows = useDeferredValue(filteredRows);

  const domainKpis = useMemo(
    () => computeDomainKpis(deferredRows, profiles, domainInfo.key, currency),
    [deferredRows, profiles, domainInfo.key, currency],
  );

  const executiveCharts = useMemo(
    () => buildExecutiveDashboardCharts(headers, deferredRows, profiles, domainInfo.key, currency),
    [headers, deferredRows, profiles, domainInfo.key, currency],
  );

  const localBest = useMemo(
    () => selectBestChartLocally(headers, profiles),
    [headers, profiles],
  );

  // Allow any strict numeric measure/score column as Y value (never sum protected IDs/years)
  const numericColumns = useMemo(() => {
    const sampleLimit = Math.min(rows.length, 200);
    return profiles
      .filter((p) => {
        if (isAdditiveMeasureRole(p) || p.role === 'score') return true;
        if (p.isProtectedText || p.role === 'id' || p.role === 'year' || p.type === 'date' || p.type === 'email' || p.type === 'phone') {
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
        return nonEmpty > 0 && numeric / nonEmpty >= 0.4;
      })
      .map((p) => p.name);
  }, [profiles, rows]);

  const xAxisOptions = useMemo(
    () => profiles.filter((p) => !p.isProtectedText && p.role !== 'id').map((p) => p.name),
    [profiles],
  );

  const [recommendation, setRecommendation] = useState<BestChartRecommendation | null>(localBest);
  const [researching, setResearching] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const [mode, setMode] = useState<'recommended' | 'custom'>('recommended');
  const [customX, setCustomX] = useState<string>(
    () => localBest?.chart.categoryColumn ?? xAxisOptions[0] ?? '__distribution__',
  );
  const [customY, setCustomY] = useState<string>(
    () => localBest?.chart.valueColumn ?? numericColumns[0] ?? '',
  );
  const [customTypeOverride, setCustomTypeOverride] = useState<DashboardChartConfig['type'] | 'auto'>('auto');

  const [draftCharts, setDraftCharts] = useState<DashboardChartConfig[]>([]);
  const [namingBusy, setNamingBusy] = useState(false);
  const [builderNotice, setBuilderNotice] = useState<string | null>(null);

  const columnsSignature = useMemo(
    () => profiles.map((p) => `${p.name}:${p.type}:${p.role}:${p.uniqueCount}`).join('|'),
    [profiles],
  );

  const logicalPairings = useMemo(() => {
    const pairs: { x: string; y: string; label: string }[] = [];
    const dateCol = profiles.find((p) => p.type === 'date' || p.role === 'date')?.name;
    const catCols = profiles.filter((p) => p.role === 'category');
    const numCols = numericColumns;

    if (dateCol && numCols[0]) {
      pairs.push({ x: dateCol, y: numCols[0], label: `${dateCol} vs ${numCols[0]} (Timeline)` });
    }
    for (const cat of catCols.slice(0, 3)) {
      for (const num of numCols.slice(0, 2)) {
        if (cat.name !== num) {
          pairs.push({ x: cat.name, y: num, label: `${cat.name} vs ${num}` });
        }
      }
    }
    if (numCols.length >= 2) {
      const isQtyPrice =
        /^(quantity|qty|units|order.?qty|items?)$/i.test(numCols[0].trim()) &&
        /(unit.?price|price|rate|unit.?cost|cost)/i.test(numCols[1].trim());
      pairs.push({
        x: numCols[0],
        y: numCols[1],
        label: isQtyPrice
          ? `${numCols[0]} vs ${numCols[1]} (Avg Comparison)`
          : `${numCols[0]} vs ${numCols[1]} (Correlation)`,
      });
    }
    return pairs;
  }, [profiles, numericColumns]);

  const runOnlineRecommendation = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      if (!hasCrawlerAccess) {
        return;
      }
      if (profiles.length === 0) return;
      setResearching(true);
      const columnMeta = buildColumnMetadataForCrawler(profiles, rows);

      try {
        const res = await fetch('/api/charts/recommend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            rowCount: rows.length,
            forceRefresh,
            userGoal: entitlements.canUseGoalPrompt ? userAnalysisGoal.trim() || undefined : undefined,
            columns: columnMeta,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as RecommendApiResponse;
        const r = data?.recommendation;
        if (!r || signal?.aborted) return;
        const bestCfg: DashboardChartConfig = {
          id: 'best_recommended_chart',
          title: r.title,
          type: r.type,
          categoryColumn: r.categoryColumn,
          valueColumn: r.valueColumn,
          secondaryColumn: r.type === 'scatter' ? r.categoryColumn : undefined,
          visible: true,
        };
        bestCfg.explanation = buildDetailedChartExplanation(bestCfg, rows, profiles, currency);
        bestCfg.nameSource = r.sourceLabel;

        setRecommendation({
          chart: bestCfg,
          echartsSeries: r.echartsSeries ?? getEChartsSeriesDisplay(r.type),
          rationale: r.rationale,
          sourceLabel: r.sourceLabel,
          mode: r.mode,
          confidence: r.confidence ?? 88,
          crawledAt: r.crawledAt,
          sources: r.sources ?? [],
          crawledGuides: r.crawledGuides ?? [],
          candidates: r.candidates ?? [],
        });
      } catch {
        // Keep local recommendation if offline
      } finally {
        if (!signal?.aborted) setResearching(false);
      }
    },
    [hasCrawlerAccess, entitlements.canUseGoalPrompt, profiles, rows, userAnalysisGoal, currency],
  );

  useEffect(() => {
    setRecommendation(localBest);
    setMode('recommended');
    setCustomTypeOverride('auto');
    if (localBest) {
      setCustomX(localBest.chart.categoryColumn || '__distribution__');
      setCustomY(localBest.chart.valueColumn || numericColumns[0] || '');
    } else {
      setCustomX(xAxisOptions[0] ?? '__distribution__');
      setCustomY(numericColumns[0] ?? '');
    }

    if (!localBest || profiles.length === 0 || !hasCrawlerAccess) return;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9500);
    runOnlineRecommendation(false, controller.signal).finally(() => clearTimeout(timer));

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columnsSignature, rows.length, userAnalysisGoal, hasCrawlerAccess]);

  const customProposal = useMemo(
    () => (customY ? proposeChartForColumns(customX, customY, profiles) : null),
    [customX, customY, profiles],
  );

  // Strict best-only graph types suited to this What-vs-What pair
  const bestTypeOptions = useMemo(() => {
    if (!customProposal) return [] as DashboardChartConfig['type'][];
    return Array.from(new Set([customProposal.proposedType, ...customProposal.alternatives]));
  }, [customProposal]);

  const customCfg: DashboardChartConfig | null = useMemo(() => {
    if (!customY || !customProposal) return null;
    const type =
      customTypeOverride !== 'auto' && bestTypeOptions.includes(customTypeOverride)
        ? customTypeOverride
        : customProposal.proposedType;
    const isDist = !customX || customX === '__distribution__' || customX === customY;
    const categoryColumn = isDist ? customY : customX;
    const title =
      customTypeOverride === 'auto'
        ? customProposal.title
        : isDist
          ? `${customY} Breakdown (${CHART_TYPE_LABELS[type].split(' (')[0]})`
          : `${customY} by ${customX} (${CHART_TYPE_LABELS[type].split(' (')[0]})`;
    return {
      id: `custom_${type}_${categoryColumn}_${customY}`.replace(/[^a-zA-Z0-9_]/g, '_'),
      title,
      type,
      categoryColumn,
      secondaryColumn: type === 'scatter' ? categoryColumn : undefined,
      valueColumn: customY,
      metric: customProposal.metric,
      visible: true,
    };
  }, [customX, customY, customProposal, customTypeOverride, bestTypeOptions]);

  const enrichChartWithWebNameAndStory = useCallback(
    async (baseCfg: DashboardChartConfig): Promise<DashboardChartConfig> => {
      const localStory = buildDetailedChartExplanation(baseCfg, rows, profiles, currency);
      const details = buildChartDetails(baseCfg, rows, profiles, currency);
      const statsSummary = details.map((d) => `${d.label}: ${d.value}`).join(', ');

      try {
        const res = await fetch('/api/charts/describe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: baseCfg.type,
            categoryColumn: baseCfg.categoryColumn,
            valueColumn: baseCfg.valueColumn,
            secondaryColumn: baseCfg.secondaryColumn,
            statsSummary: statsSummary.slice(0, 580),
            userGoal: userAnalysisGoal.trim().slice(0, 580) || undefined,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as DescribeChartApiResponse;
          return {
            ...baseCfg,
            id: `saved_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            title: data.bestTitle?.trim() || baseCfg.title,
            explanation: data.detailedExplanation?.trim()
              ? `${data.detailedExplanation.trim()} ${localStory}`.trim()
              : localStory,
            nameSource: data.namingSource || 'Web crawler + chart rules',
          };
        }
      } catch {
        // Offline fallback uses clear local title and story
      }

      return {
        ...baseCfg,
        id: `saved_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        explanation: localStory,
        nameSource: 'Best-practice chart namer',
      };
    },
    [rows, profiles, currency, userAnalysisGoal],
  );

  // Queue another graph into draft list using web crawler best title + story
  const handleAddToDraft = async () => {
    const sourceCfg = mode === 'custom' && customCfg ? customCfg : recommendation?.chart;
    if (!sourceCfg || namingBusy) return;
    setNamingBusy(true);
    setBuilderNotice('Searching web visualization guides for the best name and story...');
    try {
      const enriched = await enrichChartWithWebNameAndStory(sourceCfg);
      setDraftCharts((prev) => [...prev, enriched]);
      setBuilderNotice(
        `Added "${enriched.title}" to your draft queue (${draftCharts.length + 1} waiting). Click Save to add to Dashboard & PDF.`,
      );
    } finally {
      setNamingBusy(false);
    }
  };

  // Commit draft queue (or current preview graph if queue is empty) into Saved Dashboard & PDF Graphs
  const handleSaveToDashboardAndPdf = async () => {
    if (namingBusy) return;
    setNamingBusy(true);
    setBuilderNotice('Naming and saving your graph(s) for Dashboard & PDF...');

    try {
      let toSave = [...draftCharts];
      if (toSave.length === 0) {
        const sourceCfg = mode === 'custom' && customCfg ? customCfg : recommendation?.chart;
        if (sourceCfg) {
          toSave = [await enrichChartWithWebNameAndStory(sourceCfg)];
        }
      }

      for (const cfg of toSave) {
        onAddSavedChart(cfg);
        const png = await renderChartConfigToPng(cfg, rows, profiles, isDark, currency);
        if (png) {
          onChartImageCaptured(cfg.id, cfg.title, png, cfg.explanation);
        }
      }

      setDraftCharts([]);
      setBuilderNotice(
        `Saved ${toSave.length} graph${toSave.length === 1 ? '' : 's'}! They now appear below and will automatically be included in your Excel Dashboard & PDF report.`,
      );
    } finally {
      setNamingBusy(false);
    }
  };

  const activeCfg = mode === 'custom' && customCfg ? customCfg : recommendation?.chart ?? null;
  const activeSeriesLabel =
    mode === 'custom' && activeCfg
      ? getEChartsSeriesDisplay(activeCfg.type)
      : recommendation?.echartsSeries ?? '';
  const activeRationale =
    mode === 'custom' && customProposal
      ? customTypeOverride === 'auto'
        ? customProposal.rationale
        : `Custom choice (${CHART_TYPE_LABELS[customTypeOverride]}). Recommended pick: ${customProposal.proposedSeries}.`
      : recommendation?.rationale ?? '';

  const valProfile = useMemo(
    () => (activeCfg ? profiles.find((p) => p.name === activeCfg.valueColumn) : undefined),
    [profiles, activeCfg],
  );
  const details = useMemo(
    () => (activeCfg ? buildChartDetails(activeCfg, deferredRows, profiles, currency) : []),
    [activeCfg, deferredRows, profiles, currency],
  );
  const activeExplanation = useMemo(
    () => (activeCfg ? buildDetailedChartExplanation(activeCfg, deferredRows, profiles, currency) : ''),
    [activeCfg, deferredRows, profiles, currency],
  );
  const activeChartOption = useMemo(
    () =>
      activeCfg
        ? buildChartOption(activeCfg, deferredRows, isDark, {
            isCurrency: valProfile?.type === 'currency',
            currency,
          })
        : null,
    [activeCfg, deferredRows, isDark, valProfile?.type, currency],
  );

  const executiveCardEntries = useMemo(
    () =>
      executiveCharts.map((cfg) => {
        const cfgValProf = profiles.find((p) => p.name === cfg.valueColumn);
        return {
          cfg,
          story: buildDetailedChartExplanation(cfg, deferredRows, profiles, currency),
          option: buildChartOption(cfg, deferredRows, isDark, {
            isCurrency: cfgValProf?.type === 'currency',
            currency,
          }),
        };
      }),
    [executiveCharts, profiles, deferredRows, currency, isDark],
  );

  const savedCardEntries = useMemo(
    () =>
      savedCharts.map((cfg) => {
        const cfgValProfile = profiles.find((p) => p.name === cfg.valueColumn);
        return {
          cfg,
          story: cfg.explanation || buildDetailedChartExplanation(cfg, deferredRows, profiles, currency),
          details: buildChartDetails(cfg, deferredRows, profiles, currency),
          option: buildChartOption(cfg, deferredRows, isDark, {
            isCurrency: cfgValProfile?.type === 'currency',
            currency,
          }),
        };
      }),
    [savedCharts, profiles, deferredRows, currency, isDark],
  );

  const chartHeight =
    activeCfg?.type === 'horizontal_bar' || activeCfg?.type === 'treemap' ? 420 : 380;

  const filtersActive =
    filters.slicerVal1 !== 'all' ||
    filters.slicerVal2 !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    Boolean(filters.search.trim());

  return (
    <div className="max-w-[1260px] mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            05. {domainInfo.domain} Dashboard
          </h1>
          <p className="text-sm text-[var(--muted)]">
            {!canRenderCharts
              ? 'Interactive Slicers and Key Figures (all graphs stripped in Simple / Free view).'
              : canBuildCustom
                ? 'Interactive Slicers, domain KPIs, Top-10 ranked charts, and your custom multi-graph builder.'
                : 'Interactive Slicers, domain KPIs, and visual Key Charts at a Glance.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onContinue}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
        >
          Go to Download
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Live Slicers & Date Timeline Strip */}
      <section
        aria-label="Interactive Dashboard Slicers and Timeline"
        className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-[var(--text)]">
            <Filter className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Interactive Slicers &amp; Timeline</span>
            <span className="font-mono text-[var(--muted)] font-normal tabular-nums">
              Showing {filteredRows.length.toLocaleString()} of {rows.length.toLocaleString()} records
            </span>
          </div>
          {filtersActive && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold text-[var(--text)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)]"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset slicers
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {slicer1Prof && (
            <label className="flex flex-col gap-2">
              <span className="font-semibold text-[var(--muted)]">Slicer 1 · {slicer1Prof.name}</span>
              <select
                aria-label={`Filter by ${slicer1Prof.name}`}
                value={filters.slicerVal1 || 'all'}
                onChange={(e) =>
                  onUpdateFilters({ slicerCol1: slicer1Prof.name, slicerVal1: e.target.value })
                }
                className="w-full px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
              >
                <option value="all">All {slicer1Prof.name} ({slicer1Options.length})</option>
                {slicer1Options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          )}

          {slicer2Prof && (
            <label className="flex flex-col gap-2">
              <span className="font-semibold text-[var(--muted)]">Slicer 2 · {slicer2Prof.name}</span>
              <select
                aria-label={`Filter by ${slicer2Prof.name}`}
                value={filters.slicerVal2 || 'all'}
                onChange={(e) =>
                  onUpdateFilters({ slicerCol2: slicer2Prof.name, slicerVal2: e.target.value })
                }
                className="w-full px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
              >
                <option value="all">All {slicer2Prof.name} ({slicer2Options.length})</option>
                {slicer2Options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          )}

          {dateCol && (
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-2">
                <span className="font-semibold text-[var(--muted)]">Timeline from</span>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => onUpdateFilters({ dateFrom: e.target.value })}
                  className="w-full px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-semibold text-[var(--muted)]">Timeline to</span>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => onUpdateFilters({ dateTo: e.target.value })}
                  className="w-full px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
                />
              </label>
            </div>
          )}

          <label className="flex flex-col gap-2">
            <span className="font-semibold text-[var(--muted)]">Search records</span>
            <input
              type="text"
              placeholder="Keyword across columns..."
              value={filters.search}
              onChange={(e) => onUpdateFilters({ search: e.target.value })}
              className="w-full px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
            />
          </label>
        </div>
      </section>

      {/* One-Screen 4–6 Domain KPIs */}
      {domainKpis.length > 0 && (
        <section aria-label="Executive KPI Cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {domainKpis.map((kpi) => (
            <div
              key={kpi.id}
              className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--muted)] truncate" title={kpi.title}>
                  {kpi.title}
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-[var(--text)] leading-tight break-words">
                  {kpi.value}
                </div>
                {kpi.comparison && (
                  <div className="text-xs font-medium font-mono tabular-nums text-[#2A78D6] dark:text-[#5BA0F2]">
                    {kpi.comparison}
                  </div>
                )}
              </div>
              <div className="space-y-0.5 pt-1.5 border-t border-[var(--border)]/60">
                <p className="text-xs text-[var(--muted)] leading-snug line-clamp-2" title={kpi.definition}>
                  {kpi.definition}
                </p>
                <div className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                  N = {kpi.recordCount.toLocaleString()} / {kpi.totalRows.toLocaleString()}
                </div>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Simple View / Free Plan Notice (No graphs rendered anywhere here) */}
      {!canRenderCharts && (
        <section
          aria-label="Graphs disabled in Simple View"
          className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 flex flex-wrap items-center justify-between gap-4 text-xs"
        >
          <div className="flex items-start gap-3 min-w-0">
            <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[var(--text)]">
                {analysisTier === 'simple' && entitlements.canSelectIntermediateView
                  ? 'Simple View Active — Visual Graphs Hidden'
                  : entitlements.mode === 'starter'
                    ? 'Starter Intermediate Quota Reached (10/10 used)'
                    : 'Visual Graphs Require Starter Plan or Higher'}
              </h2>
              <p className="text-[var(--muted)]">
                {analysisTier === 'simple' && entitlements.canSelectIntermediateView
                  ? 'You selected Simple View, which strips away all graphs cleanly. Switch back to Intermediate View if you want charts included.'
                  : 'Your plan currently shows summary KPIs and Slicers only. Upgrade to unlock Intermediate visual graphs and PDF reports.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {analysisTier === 'simple' && entitlements.canSelectIntermediateView && onSwitchToIntermediate && (
              <button
                type="button"
                onClick={onSwitchToIntermediate}
                className="px-3.5 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
              >
                Switch to Intermediate View
              </button>
            )}
            {(!entitlements.canSelectIntermediateView || entitlements.mode === 'starter') && onOpenPlans && (
              <button
                type="button"
                onClick={onOpenPlans}
                className="px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-[var(--primary)]"
              >
                View Plans
              </button>
            )}
          </div>
        </section>
      )}

      {/* One-Screen Executive Portfolio Charts Grid (4–6 Domain Charts) */}
      {canRenderCharts && executiveCharts.length > 0 && (
        <section aria-label="Executive Portfolio Charts" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[var(--text)]">
                Key Charts at a Glance
              </h2>
              <p className="text-sm text-[var(--muted)]">
                Main findings are highlighted in blue, top categories appear first, and every chart updates live with your filters.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {executiveCardEntries.map(({ cfg, story, option }, idx) => (
              <article
                key={cfg.id}
                className={`rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5 ${
                  executiveCardEntries.length % 2 === 1 && idx === executiveCardEntries.length - 1
                    ? 'lg:col-span-2'
                    : ''
                }`}
              >
                <h3 className="text-base font-bold text-[var(--text)] leading-snug">{cfg.title}</h3>
                <EChartBox
                  option={option}
                  title={cfg.title}
                  height={300}
                  onImageReady={(url) => onChartImageCaptured(cfg.id, cfg.title, url, story)}
                />
                <p className="text-[13px] text-[var(--muted)] leading-relaxed">
                  <strong className="text-[var(--text)]">What this means:</strong> {story}
                </p>
              </article>
            ))}
          </div>

          <div className="rounded-[10px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] px-4 py-3 flex items-start gap-2.5 text-xs text-[var(--muted)]">
            <Info className="w-4 h-4 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              <strong className="text-[var(--text)]">Excel PivotTable &amp; Slicer note:</strong> Interactive Slicers work live here on the web Dashboard. Browser Excel (.xlsx) exports include formula-driven <strong className="text-[var(--text)]">COUNTIF/SUMIF/AVERAGEIF</strong> tables on <em>Pivot Analysis</em> and PNG snapshots on <em>Dashboard</em>; use the 6-Stage Guide below to convert <em>CleanDataTable</em> into native desktop Excel PivotTables &amp; Slicers (<span className="font-mono">Alt+N+V</span>).
            </p>
          </div>
        </section>
      )}

      {canRenderCharts && (!activeCfg || !recommendation ? (
        <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--muted)]">
          No numeric or category columns found yet to build charts.
        </div>
      ) : (
        <section
          aria-label={activeCfg.title}
          className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-[var(--accent-blue)]">
                  {researching && mode === 'recommended' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {mode === 'custom'
                      ? 'Your Custom Graph Preview'
                      : researching
                        ? 'Checking online chart guides…'
                        : recommendation.sourceLabel}
                  </span>
                </span>
                <span className="text-[var(--border)]" aria-hidden="true">
                  |
                </span>
                <span className="text-[var(--primary)] font-mono">{activeSeriesLabel}</span>
                {mode === 'recommended' && (
                  <span className="text-[var(--muted)] font-normal tabular-nums">
                    {recommendation.confidence}% match
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[var(--text)]">{activeCfg.title}</h2>
              <p className="text-xs text-[var(--muted)] max-w-2xl leading-relaxed">{activeRationale}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {currency.currencyCode && valProfile?.type === 'currency' && (
                <span className="px-2.5 py-1 rounded-[6px] border border-[var(--primary)]/40 bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-mono font-semibold whitespace-nowrap">
                  {currency.countryName.replace(/\s*\(.*?\)\s*/, '')} · {currency.currencyCode}
                </span>
              )}
              {mode === 'custom' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('recommended');
                    setCustomTypeOverride('auto');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-xs font-semibold text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20 transition-colors whitespace-nowrap shrink-0"
                >
                  Back to Best Pick
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode('recommended');
                  runOnlineRecommendation(true);
                }}
                disabled={researching}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent-blue)] text-xs font-medium text-[var(--text)] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
                title="Check online chart guides again"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[var(--accent-blue)] ${researching ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Check online again</span>
              </button>
            </div>
          </div>

          {/* Multi-Graph Custom Builder (Master Plan & Guest Trial ONLY; locked on Starter & Medium) */}
          {canBuildCustom ? (
            <div className="rounded-[10px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--accent-blue)]">
                    Build Custom Graphs (Compare What vs What)
                  </h3>
                  <p className="text-[11px] text-[var(--muted)]">
                    Pick two columns below. Only graph types that make clean, clear charts for your choice are shown. Click <strong className="text-[var(--text)]">Add</strong> to queue multiple graphs, then <strong className="text-[var(--text)]">Save</strong> to place them on your Dashboard &amp; PDF.
                  </p>
                </div>
                {entitlements.canUseGoalPrompt && userAnalysisGoal.trim() && (
                  <span className="text-[11px] text-[var(--muted)] max-w-sm truncate" title={userAnalysisGoal}>
                    Your goal: <strong className="text-[var(--text)]">{userAnalysisGoal}</strong>
                  </span>
                )}
              </div>

            {logicalPairings.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-bold text-[var(--text)]">Logical pairings suggested by AI crawler:</span>
                <div className="flex flex-wrap gap-1.5">
                  {logicalPairings.map((p) => {
                    const isSelected = mode === 'custom' && customX === p.x && customY === p.y;
                    return (
                      <button
                        key={`${p.x}:${p.y}`}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => {
                          setCustomX(p.x);
                          setCustomY(p.y);
                          setCustomTypeOverride('auto');
                          setMode('custom');
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold transition-colors ${
                          isSelected
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)] shadow-sm'
                            : 'border-[var(--accent-blue)]/40 bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20'
                        }`}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <label className="flex flex-col gap-2">
                <span className="font-semibold text-[var(--text)]">What (Group or horizontal axis)</span>
                <select
                  aria-label="What X-axis or group column"
                  value={customX}
                  onChange={(e) => {
                    setCustomX(e.target.value);
                    setCustomTypeOverride('auto');
                    setMode('custom');
                  }}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="__distribution__">Single column spread</option>
                  {xAxisOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-2">
                <span className="font-semibold text-[var(--text)]">vs What (Number to measure)</span>
                <select
                  aria-label="vs What Y-axis numeric column"
                  value={customY}
                  onChange={(e) => {
                    setCustomY(e.target.value);
                    setCustomTypeOverride('auto');
                    setMode('custom');
                  }}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                >
                  {numericColumns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-2">
                <span className="font-semibold text-[var(--text)]">Best graph choices</span>
                <select
                  aria-label="Custom graph type selector"
                  value={
                    customTypeOverride === 'auto' || bestTypeOptions.includes(customTypeOverride)
                      ? customTypeOverride
                      : 'auto'
                  }
                  onChange={(e) => {
                    setCustomTypeOverride(e.target.value as DashboardChartConfig['type'] | 'auto');
                    setMode('custom');
                  }}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                >
                  <option value="auto">
                    {customProposal
                      ? `Best pick: ${CHART_TYPE_LABELS[customProposal.proposedType].split(' (')[0]}`
                      : 'Best pick (Auto)'}
                  </option>
                  {bestTypeOptions.map((t) => (
                    <option key={t} value={t}>
                      {CHART_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {customProposal && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[var(--muted)]">
                <div>
                  <span className="font-semibold text-[var(--primary)]">Suggested fit:</span>{' '}
                  <strong className="text-[var(--text)]">{customProposal.proposedSeries}</strong> —{' '}
                  {customProposal.rationale}
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  {mode !== 'custom' && (
                    <button
                      type="button"
                      onClick={() => setMode('custom')}
                      className="w-full sm:w-auto px-3 py-2 rounded-[7px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold hover:border-[var(--accent-blue)] text-center"
                    >
                      Preview selection
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={namingBusy || !activeCfg}
                    onClick={handleAddToDraft}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-[7px] border border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)] font-semibold hover:bg-[var(--accent-blue)]/20 disabled:opacity-50"
                  >
                    {namingBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" /> : <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                    <span>Add graph</span>
                  </button>
                  <button
                    type="button"
                    disabled={namingBusy || (!activeCfg && draftCharts.length === 0)}
                    onClick={handleSaveToDashboardAndPdf}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-[7px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold hover:opacity-90 disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {draftCharts.length > 0 ? `Save (${draftCharts.length}) to Dashboard & PDF` : 'Save to Dashboard & PDF'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Pending Draft Graphs Queue */}
            {draftCharts.length > 0 && (
              <div className="rounded-[8px] border border-[var(--accent-blue)]/35 bg-[var(--surface)] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--text)]">
                    Graphs ready to save ({draftCharts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setDraftCharts([])}
                    className="text-[11px] text-[var(--muted)] hover:text-[var(--accent-red)]"
                  >
                    Clear queue
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {draftCharts.map((d) => (
                    <div
                      key={d.id}
                      className="rounded-[7px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-[var(--text)] truncate">{d.title}</div>
                        <div className="text-[11px] text-[var(--muted)]">
                          {d.nameSource ?? 'Web-named graph'} · {d.categoryColumn} vs {d.valueColumn}
                        </div>
                      </div>
                      <button
                        type="button"
                        aria-label={`Remove queued graph ${d.title}`}
                        onClick={() => setDraftCharts((prev) => prev.filter((item) => item.id !== d.id))}
                        className="text-[var(--muted)] hover:text-[var(--accent-red)] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {builderNotice && (
              <p role="status" className="text-xs font-medium text-[var(--primary)]">
                {builderNotice}
              </p>
            )}
          </div>
          ) : (
            <div className="rounded-[10px] border border-[var(--warning)]/60 bg-[var(--warning-bg)] p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5 min-w-0">
                <Lock className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-0.5">
                  <div className="font-bold text-[var(--text)]">
                    Custom Graph Builder (Compare What vs What) — Master Plan 🔒
                  </div>
                  <p className="text-[var(--muted)]">
                    Starter and Medium plans include automatic portfolio charts and Best Pick visual analysis. Upgrade to Master to build and save unlimited custom What-vs-What graphs.
                  </p>
                </div>
              </div>
              {onOpenPlans && (
                <button
                  type="button"
                  onClick={onOpenPlans}
                  className="px-3.5 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 shrink-0"
                >
                  Upgrade to Master
                </button>
              )}
            </div>
          )}

          {/* Key numeric details for the active preview chart */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 tabular-nums">
            {details.map((item) => (
              <div
                key={item.label}
                className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5"
              >
                <div className="text-[11px] text-[var(--muted)]">{item.label}</div>
                <div className="text-[13px] font-bold font-mono text-[var(--text)] mt-0.5 leading-snug break-words">
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {/* Active Interactive Chart Preview */}
          {activeChartOption && (
            <EChartBox
              option={activeChartOption}
              title={activeCfg.title}
              height={chartHeight}
              onImageReady={(url) =>
                onChartImageCaptured(activeCfg.id, activeCfg.title, url, activeExplanation)
              }
            />
          )}

          {/* Plain-English Story for the Active Preview Graph */}
          <div className="rounded-[10px] border border-[var(--accent-red)]/30 bg-[var(--bg)] p-4 text-xs space-y-1">
            <div className="font-bold text-[var(--accent-red)] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>What is happening in this graph</span>
            </div>
            <p className="text-[var(--text)] leading-relaxed">{activeExplanation}</p>
          </div>

          {/* Online references & expandable score breakdown */}
          <div className="pt-3 border-t border-[var(--border)] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>Trusted guides checked:</span>
                {recommendation.sources.slice(0, 3).map((src) => {
                  const href = safeHttpsHref(src.url);
                  if (!href) return null;
                  return (
                    <a
                      key={href}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[var(--accent-blue)] hover:underline"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
                    </a>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                aria-expanded={showDetails}
                className="inline-flex items-center gap-1 font-semibold text-[var(--text)] hover:text-[var(--accent-blue)] transition-colors"
              >
                <span>Why this chart won</span>
                {showDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {showDetails && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
                  <div className="text-xs font-bold text-[var(--text)]">Chart options compared</div>
                  <div className="space-y-2.5">
                    {(recommendation.candidates.length > 0
                      ? recommendation.candidates
                      : [
                          {
                            type: activeCfg.type,
                            label: activeCfg.title,
                            echartsSeries: recommendation.echartsSeries,
                            categoryColumn: activeCfg.categoryColumn,
                            valueColumn: activeCfg.valueColumn,
                            score: recommendation.confidence,
                            reason: recommendation.rationale,
                          },
                        ]
                    ).map((cand, idx) => (
                      <div key={`${cand.type}-${cand.categoryColumn}-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className={idx === 0 ? 'font-bold text-[var(--primary)]' : 'text-[var(--text)]'}>
                            {cand.echartsSeries}
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[var(--muted)]">
                            {cand.score}/100
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden border border-[var(--border)]">
                          <div
                            className={`h-full rounded-full ${idx === 0 ? 'bg-[var(--primary)]' : 'bg-[var(--accent-blue)]/65'}`}
                            style={{ width: `${Math.min(100, Math.max(8, cand.score))}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-[var(--muted)] leading-snug">
                          {cand.categoryColumn} → {cand.valueColumn} · {cand.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--text)]">Online chart guides read</span>
                    <span className="text-[10px] font-mono text-[var(--muted)]">
                      {recommendation.mode === 'web-grounded'
                        ? 'Search + Live read'
                        : recommendation.mode === 'web-crawled'
                          ? 'Live read'
                          : 'Built-in rules'}
                    </span>
                  </div>
                  {recommendation.crawledGuides.length === 0 ? (
                    <p className="text-xs text-[var(--muted)]">
                      Using built-in clarity rules while online check finishes.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {recommendation.crawledGuides.map((guide) => {
                        const href = safeHttpsHref(guide.url);
                        return (
                          <div
                            key={guide.url}
                            className="rounded-[6px] border border-[var(--border)] bg-[var(--surface)] p-2.5 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              {href ? (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[var(--accent-blue)] hover:underline truncate"
                                >
                                  {guide.title}
                                </a>
                              ) : (
                                <span className="font-semibold text-[var(--text)] truncate">
                                  {guide.title}
                                </span>
                              )}
                              <span
                                className={`text-[10px] font-mono shrink-0 ${
                                  guide.status === 'crawled'
                                    ? 'text-[var(--primary)]'
                                    : guide.status === 'cached'
                                      ? 'text-[var(--accent-blue)]'
                                      : 'text-[var(--warning)]'
                                }`}
                              >
                                {guide.status === 'crawled'
                                  ? 'Live'
                                  : guide.status === 'cached'
                                    ? 'Cached'
                                    : 'Local'}
                              </span>
                            </div>
                            <p className="text-[11px] text-[var(--muted)] line-clamp-2 leading-snug">
                              {guide.excerpt}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      ))}

      {/* ── SAVED DASHBOARD & PDF GRAPHS GALLERY ──────────────────────────── */}
      {canBuildCustom && (
      <section aria-label="Saved graphs for Dashboard and PDF" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--text)] flex items-center gap-2">
              <BookmarkCheck className="w-5 h-5 text-[var(--accent-red)]" aria-hidden="true" />
              <span>Saved Graphs for Dashboard &amp; PDF ({savedCharts.length})</span>
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Every graph saved here appears on your Dashboard, in your downloaded Excel Dashboard tab, and inside your PDF report with its own plain-English story.
            </p>
          </div>
        </div>

        {savedCharts.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[var(--border)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--muted)]">
            No extra graphs saved yet. Use the builder above — click <strong>Add graph</strong> for multiple charts and <strong>Save to Dashboard &amp; PDF</strong> when ready.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6">
            {savedCardEntries.map(({ cfg, story, details: cfgDetails, option }, idx) => (
              <article
                key={cfg.id}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span className="text-[var(--accent-red)]">Saved Graph #{idx + 1}</span>
                      <span className="text-[var(--border)]">|</span>
                      <span className="text-[var(--accent-blue)]">
                        {cfg.nameSource ?? 'Web-named chart'}
                      </span>
                      <span className="text-[var(--border)]">|</span>
                      <span className="text-[var(--primary)] font-mono">
                        {getEChartsSeriesDisplay(cfg.type)}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[var(--text)]">{cfg.title}</h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveSavedChart(cfg.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold text-[var(--muted)] hover:border-[var(--accent-red)] hover:text-[var(--accent-red)] whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs tabular-nums">
                  {cfgDetails.map((d) => (
                    <div
                      key={d.label}
                      className="rounded-[8px] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-2"
                    >
                      <div className="text-[10px] text-[var(--muted)]">{d.label}</div>
                      <div className="font-bold font-mono text-[var(--text)] mt-0.5 truncate">
                        {d.value}
                      </div>
                    </div>
                  ))}
                </div>

                <EChartBox
                  option={option}
                  title={cfg.title}
                  height={360}
                  onImageReady={(url) => onChartImageCaptured(cfg.id, cfg.title, url, story)}
                />

                <div className="rounded-[10px] border border-[var(--accent-blue)]/30 bg-[var(--bg)] p-4 text-xs space-y-1">
                  <div className="font-bold text-[var(--accent-blue)]">
                    What is happening in this graph:
                  </div>
                  <p className="text-[var(--text)] leading-relaxed">{story}</p>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Collapsible 6-Stage Chandoo Excel Workflow Walkthrough */}
      {canRenderCharts && (
        <CraftCoursePanel
          headers={headers}
          profiles={profiles}
          domainKey={domainInfo.key}
          rowCount={rows.length}
        />
      )}
    </div>
  );
}
