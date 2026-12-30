import * as echarts from 'echarts';
import { ColumnProfile, DashboardChartConfig, DataRowRecord } from '../types/data';
import {
  computeColumnSummary,
  computeCorrelation,
  computeGroupBy,
  computeMonthlyGrowth,
  formatCompact,
  formatNumber,
  GroupByResultRow,
} from './analysisEngine';
import { getCachedNumericColumn } from './columnCache';
import { CountryCurrencyOption, formatCurrencyValue, getCountryCurrency } from './currencies';
import { isAdditiveMeasureRole } from './dataEngine';
import type { DatasetDomainKey } from './fileDescription';
import { parseNumericValue } from './formulaSafety';

export function applyTop10AndOther(groups: GroupByResultRow[]): GroupByResultRow[] {
  const clean = groups.filter((g) => g.metricValue > 0 || g.count > 0);
  if (clean.length <= 10) return clean;
  const top10 = clean.slice(0, 10);
  const rest = clean.slice(10);
  const restMetric = rest.reduce((s, r) => s + r.metricValue, 0);
  const restCount = rest.reduce((s, r) => s + r.count, 0);
  const restIncluded = rest.reduce((s, r) => s + r.includedRows, 0);
  const restExcluded = rest.reduce((s, r) => s + r.excludedRows, 0);
  const restSum = rest.reduce((s, r) => s + r.sum, 0);
  const restShare = rest.reduce((s, r) => s + r.sharePct, 0);
  return [
    ...top10,
    {
      group: `Other (${rest.length})`,
      count: restCount,
      includedRows: restIncluded,
      excludedRows: restExcluded,
      sum: restSum,
      average: restIncluded > 0 ? restSum / restIncluded : 0,
      metricValue: restMetric,
      sharePct: restShare,
    },
  ];
}

export function applyMax5PieSlices(groups: GroupByResultRow[]): GroupByResultRow[] {
  const clean = groups.filter((g) => g.metricValue > 0);
  if (clean.length <= 5) return clean;
  const top4 = clean.slice(0, 4);
  const rest = clean.slice(4);
  const restMetric = rest.reduce((s, r) => s + r.metricValue, 0);
  const restCount = rest.reduce((s, r) => s + r.count, 0);
  const restIncluded = rest.reduce((s, r) => s + r.includedRows, 0);
  const restExcluded = rest.reduce((s, r) => s + r.excludedRows, 0);
  const restSum = rest.reduce((s, r) => s + r.sum, 0);
  const restShare = rest.reduce((s, r) => s + r.sharePct, 0);
  return [
    ...top4,
    {
      group: `Other (${rest.length})`,
      count: restCount,
      includedRows: restIncluded,
      excludedRows: restExcluded,
      sum: restSum,
      average: restIncluded > 0 ? restSum / restIncluded : 0,
      metricValue: restMetric,
      sharePct: restShare,
    },
  ];
}

function parseLooseNumber(raw: string): number | null {
  return parseNumericValue(raw);
}

// Purposeful, colour-blind-safe palette: Highlight Blue (#2A78D6), Warm Orange (#EB6834), Emerald (#1BAF7A), Context Grey (#B4B4B4), Dark Slate (#333333)
export const DH_PALETTE_LIGHT = ['#2A78D6', '#EB6834', '#1BAF7A', '#B4B4B4', '#D4D8DD', '#64748B', '#333333'];
export const DH_PALETTE_DARK = ['#5BA0F2', '#FF8A5B', '#2CD194', '#64748B', '#475569', '#94A3B8', '#E7F2F4'];

interface ChartThemeTokens {
  highlight: string;
  second: string;
  third: string;
  context: string;
  contextSubtle: string;
  text: string;
  muted: string;
  split: string;
  bg: string;
  tooltipBg: string;
  tooltipBorder: string;
}

function getChartTheme(isDark: boolean): ChartThemeTokens {
  if (isDark) {
    return {
      highlight: '#5BA0F2',
      second: '#FF8A5B',
      third: '#2CD194',
      context: '#64748B',
      contextSubtle: '#475569',
      text: '#E7F2F4',
      muted: '#98B4BB',
      split: '#23373E',
      bg: '#111C20',
      tooltipBg: '#16242A',
      tooltipBorder: '#2D454E',
    };
  }
  return {
    highlight: '#2A78D6',
    second: '#EB6834',
    third: '#1BAF7A',
    context: '#B4B4B4',
    contextSubtle: '#D4D8DD',
    text: '#333333',
    muted: '#667085',
    split: '#E5E7EB',
    bg: '#FFFFFF',
    tooltipBg: '#FFFFFF',
    tooltipBorder: '#D0D7DE',
  };
}

export interface CrawledGuideSummary {
  title: string;
  url: string;
  host: string;
  status: 'crawled' | 'cached' | 'offline';
  excerpt: string;
  fetchedAt?: string;
  matchedRules: string[];
}

export interface ChartCandidateSummary {
  type: DashboardChartConfig['type'];
  label: string;
  echartsSeries: string;
  categoryColumn: string;
  valueColumn: string;
  score: number;
  reason: string;
}

export interface BestChartRecommendation {
  chart: DashboardChartConfig;
  echartsSeries: string;
  rationale: string;
  sourceLabel: string;
  mode: 'web-grounded' | 'web-crawled' | 'best-practice';
  confidence: number;
  crawledAt?: string;
  sources: { title: string; url: string }[];
  crawledGuides: CrawledGuideSummary[];
  candidates: ChartCandidateSummary[];
}

export function getEChartsSeriesDisplay(type: DashboardChartConfig['type']): string {
  switch (type) {
    case 'line':
      return 'Line chart (time trend)';
    case 'bar':
      return 'Vertical bar chart (sorted)';
    case 'horizontal_bar':
      return 'Horizontal ranked bar chart';
    case 'pie':
      return 'Donut share chart (top 5)';
    case 'scatter':
      return 'Scatter plot + trend line';
    case 'histogram':
      return 'Histogram (value distribution)';
    case 'treemap':
      return 'Treemap (proportional blocks)';
  }
}

/**
 * Extracts aggregate-only structural column metadata to send to the online crawler
 * and recommendation engine. Never transmits raw spreadsheet cell values.
 */
export function buildColumnMetadataForCrawler(profiles: ColumnProfile[], rows: DataRowRecord[]) {
  return profiles.map((p) => {
    let avgLabelLength: number | undefined;
    let hasNegativeValues = false;
    if (p.type === 'text') {
      const sample = p.sampleValues.filter(Boolean);
      if (sample.length > 0) {
        avgLabelLength = Math.round(
          (sample.reduce((sum, s) => sum + s.length, 0) / sample.length) * 10,
        ) / 10;
      }
    } else if (p.type === 'number' || p.type === 'currency') {
      if (p.min !== null && p.min !== undefined) {
        hasNegativeValues = Number(p.min) < 0;
      } else {
        const scanLimit = Math.min(rows.length, 5000);
        for (let i = 0; i < scanLimit; i++) {
          const n = parseLooseNumber(rows[i].values[p.name] ?? '');
          if (n !== null && n < 0) {
            hasNegativeValues = true;
            break;
          }
        }
      }
    }
    return {
      name: p.name,
      type: p.type,
      uniqueCount: p.uniqueCount,
      avgLabelLength,
      hasNegativeValues,
    };
  });
}

function makeFindingTitleForGroup(
  rows: DataRowRecord[],
  catCol: string,
  valCol: string,
  metric: 'sum' | 'avg' | 'count',
  splitMultiValue: boolean,
  fallback: string,
): string {
  const grouped = computeGroupBy(rows, catCol, valCol, { metric, splitMultiValue }).filter((g) => g.group !== '(Blank)');
  if (grouped.length === 0) return fallback;
  const top = grouped[0];
  if (grouped.length === 1) {
    return metric === 'count'
      ? `All ${top.count.toLocaleString()} records in ${catCol} are ${top.group}`
      : `${top.group} is the sole ${catCol} group (${formatCompact(top.metricValue)})`;
  }
  if (metric === 'count') {
    return `${top.group} leads ${catCol} at ${top.count.toLocaleString()} (${top.sharePct.toFixed(0)}%)`;
  }
  if (metric === 'avg') {
    return `${top.group} posts highest average ${valCol} (${formatCompact(top.average)})`;
  }
  return `${top.group} drives ${top.sharePct.toFixed(0)}% of ${valCol} across ${catCol}`;
}

export function buildExecutiveDashboardCharts(
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  domainKey: DatasetDomainKey = 'general',
  currency?: CountryCurrencyOption,
): DashboardChartConfig[] {
  const charts: DashboardChartConfig[] = [];
  const additiveCols = profiles.filter((p) => isAdditiveMeasureRole(p));
  const scoreCols = profiles.filter((p) => p.role === 'score');
  const categoryCols = profiles.filter((p) => p.role === 'category' && p.uniqueCount >= 2);
  const dateCol = profiles.find((p) => p.role === 'date' || p.role === 'year')?.name;
  const unitHint = currency?.currencyCode ? ` (${currency.currencyCode})` : '';

  if (domainKey === 'film_tv') {
    const typeCol = profiles.find((p) => /^(type|category|format|kind)$/i.test(p.name));
    if (typeCol) {
      charts.push({
        id: 'exec_ft_type',
        title: makeFindingTitleForGroup(rows, typeCol.name, typeCol.name, 'count', false, `Titles by ${typeCol.name}`),
        type: 'pie',
        categoryColumn: typeCol.name,
        valueColumn: typeCol.name,
        metric: 'count',
        axisXLabel: typeCol.name,
        axisYLabel: 'Titles (Count)',
        visible: true,
      });
    }
    const timeCol = profiles.find((p) => /date_added|added|release_year|year/i.test(p.name))?.name ?? dateCol;
    if (timeCol) {
      const trend = computeMonthlyGrowth(rows, timeCol, timeCol, 'count');
      const peak = trend.length > 0 ? [...trend].sort((a, b) => b.value - a.value)[0] : null;
      charts.push({
        id: 'exec_ft_trend',
        title: peak ? `Titles Peaked in ${peak.period} (${peak.value.toLocaleString()} Added)` : `Catalogue Growth by ${timeCol}`,
        type: 'line',
        categoryColumn: timeCol,
        valueColumn: timeCol,
        metric: 'count',
        axisXLabel: timeCol,
        axisYLabel: 'Titles (Count)',
        visible: true,
      });
    }
    const countryCol = profiles.find((p) => /country|countries|origin/i.test(p.name));
    if (countryCol) {
      charts.push({
        id: 'exec_ft_country',
        title: makeFindingTitleForGroup(rows, countryCol.name, countryCol.name, 'count', true, 'Top 10 Producing Countries'),
        type: 'horizontal_bar',
        categoryColumn: countryCol.name,
        valueColumn: countryCol.name,
        metric: 'count',
        splitMultiValue: true,
        axisXLabel: 'Title Appearances (Count)',
        axisYLabel: countryCol.name,
        visible: true,
      });
    }
    const genreCol = profiles.find((p) => /listed_in|genre/i.test(p.name));
    if (genreCol) {
      charts.push({
        id: 'exec_ft_genre',
        title: makeFindingTitleForGroup(rows, genreCol.name, genreCol.name, 'count', true, 'Top 10 Genres'),
        type: 'horizontal_bar',
        categoryColumn: genreCol.name,
        valueColumn: genreCol.name,
        metric: 'count',
        splitMultiValue: true,
        axisXLabel: 'Title Appearances (Count)',
        axisYLabel: genreCol.name,
        visible: true,
      });
    }
    const ratingCol = profiles.find((p) => /^(rating|maturity|age_rating)$/i.test(p.name));
    if (ratingCol) {
      charts.push({
        id: 'exec_ft_rating',
        title: makeFindingTitleForGroup(rows, ratingCol.name, ratingCol.name, 'count', false, 'Titles by Rating'),
        type: 'bar',
        categoryColumn: ratingCol.name,
        valueColumn: ratingCol.name,
        metric: 'count',
        axisXLabel: ratingCol.name,
        axisYLabel: 'Titles (Count)',
        visible: true,
      });
    }
    return charts.slice(0, 6);
  }

  if (domainKey === 'student_career') {
    const placedCol = profiles.find((p) => /placed|placement|hired|status/i.test(p.name));
    const majorCol = profiles.find((p) => /major|department|degree|branch/i.test(p.name));
    const salaryCol = profiles.find((p) => /salary|compensation|pay|package|ctc|stipend/i.test(p.name));
    const cgpaCol = profiles.find((p) => /cgpa|gpa|grade/i.test(p.name));
    const skillsCol = profiles.find((p) => /skills|skill/i.test(p.name));

    if (placedCol) {
      charts.push({
        id: 'exec_sc_placed',
        title: makeFindingTitleForGroup(rows, placedCol.name, placedCol.name, 'count', false, 'Placement Outcome Share'),
        type: 'pie',
        categoryColumn: placedCol.name,
        valueColumn: placedCol.name,
        metric: 'count',
        axisXLabel: placedCol.name,
        axisYLabel: 'Students (Count)',
        visible: true,
      });
    }
    if (majorCol && salaryCol) {
      charts.push({
        id: 'exec_sc_salary_major',
        title: makeFindingTitleForGroup(rows, majorCol.name, salaryCol.name, 'avg', false, `Avg ${salaryCol.name} by ${majorCol.name}`),
        type: 'horizontal_bar',
        categoryColumn: majorCol.name,
        valueColumn: salaryCol.name,
        metric: 'avg',
        axisXLabel: `Avg ${salaryCol.name}${salaryCol.type === 'currency' ? unitHint : ''}`,
        axisYLabel: majorCol.name,
        visible: true,
      });
    }
    if (majorCol) {
      charts.push({
        id: 'exec_sc_cohort_major',
        title: makeFindingTitleForGroup(rows, majorCol.name, majorCol.name, 'count', false, `Graduates by ${majorCol.name}`),
        type: 'bar',
        categoryColumn: majorCol.name,
        valueColumn: majorCol.name,
        metric: 'count',
        axisXLabel: majorCol.name,
        axisYLabel: 'Students (Count)',
        visible: true,
      });
    }
    if (cgpaCol && salaryCol) {
      const corr = computeCorrelation(rows, cgpaCol.name, salaryCol.name);
      charts.push({
        id: 'exec_sc_cgpa_salary',
        title: `${cgpaCol.name} vs ${salaryCol.name} (r = ${corr.r !== null ? corr.r.toFixed(2) : 'n/a'} — Correlation != Cause)`,
        type: 'scatter',
        categoryColumn: cgpaCol.name,
        secondaryColumn: cgpaCol.name,
        valueColumn: salaryCol.name,
        axisXLabel: cgpaCol.name,
        axisYLabel: `${salaryCol.name}${salaryCol.type === 'currency' ? unitHint : ''}`,
        visible: true,
      });
    }
    if (skillsCol) {
      charts.push({
        id: 'exec_sc_skills',
        title: makeFindingTitleForGroup(rows, skillsCol.name, skillsCol.name, 'count', skillsCol.multiValueCount > 0, 'Most Common Graduate Skills'),
        type: 'horizontal_bar',
        categoryColumn: skillsCol.name,
        valueColumn: skillsCol.name,
        metric: 'count',
        splitMultiValue: skillsCol.multiValueCount > 0,
        axisXLabel: 'Graduates (Count)',
        axisYLabel: skillsCol.name,
        visible: true,
      });
    }
    if (salaryCol && charts.length < 4) {
      charts.push({
        id: 'exec_sc_salary_hist',
        title: `Distribution of ${salaryCol.name}`,
        type: 'histogram',
        categoryColumn: salaryCol.name,
        valueColumn: salaryCol.name,
        axisXLabel: `${salaryCol.name}${salaryCol.type === 'currency' ? unitHint : ''}`,
        axisYLabel: 'Students (Count)',
        visible: true,
      });
    }
    return charts.slice(0, 6);
  }

  // General / Sales / Call Center / HR / Finance / Inventory (4–6 charts)
  const primaryProf =
    additiveCols.find((p) => /\b(revenue|sales|starting_?salary|salary|net_?pay|income|profit|budget)\b/i.test(p.name)) ??
    additiveCols.find((p) => /\b(total|amount|duration)\b/i.test(p.name)) ??
    additiveCols.find((p) => /price|cost/i.test(p.name)) ??
    additiveCols[0];
  const primaryVal = primaryProf?.name;
  const secondaryProf = additiveCols.find((p) => p.name !== primaryVal) ?? scoreCols[0];

  if (dateCol && primaryVal && primaryProf) {
    const trend = computeMonthlyGrowth(rows, dateCol, primaryVal, 'sum');
    const peak = trend.length > 0 ? [...trend].sort((a, b) => b.value - a.value)[0] : null;
    charts.push({
      id: 'auto_line_trend',
      title: peak
        ? `${primaryVal} Peaked in ${peak.period} (${formatCompact(peak.value)})`
        : `${primaryVal} Over Time`,
      type: 'line',
      categoryColumn: dateCol,
      valueColumn: primaryVal,
      metric: 'sum',
      axisXLabel: dateCol,
      axisYLabel: `${primaryVal}${primaryProf.type === 'currency' ? unitHint : ''}`,
      visible: true,
    });
  } else if (dateCol && categoryCols[0]) {
    charts.push({
      id: 'auto_line_count',
      title: `Record Volume Over ${dateCol}`,
      type: 'line',
      categoryColumn: dateCol,
      valueColumn: dateCol,
      metric: 'count',
      axisXLabel: dateCol,
      axisYLabel: 'Records (Count)',
      visible: true,
    });
  }

  const group1 =
    categoryCols.find((p) => /region|country|area|branch|store|representative|agent|department|major/i.test(p.name)) ??
    categoryCols[0];

  if (group1) {
    const metric = primaryVal ? 'sum' : 'count';
    const valName = primaryVal ?? group1.name;
    const avgLen =
      group1.sampleValues.length > 0
        ? group1.sampleValues.reduce((s, v) => s + v.length, 0) / group1.sampleValues.length
        : 0;
    const splitMulti = group1.multiValueCount > 0;
    charts.push({
      id: 'auto_bar_group',
      title: makeFindingTitleForGroup(rows, group1.name, valName, metric, splitMulti, `${valName} by ${group1.name}`),
      type: avgLen >= 11 || group1.uniqueCount >= 6 ? 'horizontal_bar' : 'bar',
      categoryColumn: group1.name,
      valueColumn: valName,
      metric,
      splitMultiValue: splitMulti,
      axisXLabel: avgLen >= 11 || group1.uniqueCount >= 6 ? `${primaryVal ?? 'Count'}` : group1.name,
      axisYLabel: avgLen >= 11 || group1.uniqueCount >= 6 ? group1.name : `${primaryVal ?? 'Count'}`,
      visible: true,
    });
  }

  const group2 =
    categoryCols.find((p) => p.name !== group1?.name && p.uniqueCount <= 12) ??
    group1;
  if (group2) {
    const metric = primaryVal ? 'sum' : 'count';
    const valName = primaryVal ?? group2.name;
    const splitMulti = group2.multiValueCount > 0;
    charts.push({
      id: 'auto_pie_share',
      title: makeFindingTitleForGroup(rows, group2.name, valName, metric, splitMulti, `Share by ${group2.name} (Top 5)`),
      type: 'pie',
      categoryColumn: group2.name,
      valueColumn: valName,
      metric,
      splitMultiValue: splitMulti,
      axisXLabel: group2.name,
      axisYLabel: primaryVal ?? 'Records (Count)',
      visible: true,
    });
  }

  if (group1 && scoreCols[0]) {
    charts.push({
      id: 'auto_score_avg',
      title: makeFindingTitleForGroup(rows, group1.name, scoreCols[0].name, 'avg', false, `Avg ${scoreCols[0].name} by ${group1.name}`),
      type: 'bar',
      categoryColumn: group1.name,
      valueColumn: scoreCols[0].name,
      metric: 'avg',
      axisXLabel: group1.name,
      axisYLabel: `Avg ${scoreCols[0].name}`,
      visible: true,
    });
  }

  if (primaryVal && secondaryProf && secondaryProf.name !== primaryVal) {
    const corr = computeCorrelation(rows, secondaryProf.name, primaryVal);
    charts.push({
      id: 'auto_scatter_rel',
      title: `${secondaryProf.name} vs ${primaryVal} (r = ${corr.r !== null ? corr.r.toFixed(2) : 'n/a'})`,
      type: 'scatter',
      categoryColumn: secondaryProf.name,
      secondaryColumn: secondaryProf.name,
      valueColumn: primaryVal,
      axisXLabel: secondaryProf.name,
      axisYLabel: `${primaryVal}${primaryProf?.type === 'currency' ? unitHint : ''}`,
      visible: true,
    });
  }

  if (primaryVal && (charts.length < 4 || charts.length === 5)) {
    charts.push({
      id: 'auto_histogram',
      title: `Spread of ${primaryVal} Values`,
      type: 'histogram',
      categoryColumn: primaryVal,
      valueColumn: primaryVal,
      axisXLabel: `${primaryVal}${primaryProf?.type === 'currency' ? unitHint : ''}`,
      axisYLabel: 'Records (Count)',
      visible: true,
    });
  }

  if (charts.length === 0 && headers[0]) {
    charts.push({
      id: 'auto_fallback_count',
      title: `Top Categories in ${headers[0]}`,
      type: 'horizontal_bar',
      categoryColumn: headers[0],
      valueColumn: headers[0],
      metric: 'count',
      axisXLabel: 'Records (Count)',
      axisYLabel: headers[0],
      visible: true,
    });
  }

  return charts.slice(0, 6);
}

export function buildAutoChartsForData(
  headers: string[],
  profiles: ColumnProfile[],
): DashboardChartConfig[] {
  return buildExecutiveDashboardCharts(headers, [], profiles, 'general');
}

/**
 * Picks the single best ECharts chart locally following Data-to-Viz and FT Visual Vocabulary
 * rules as an instant initial view while the online crawler fetches live guides.
 */
export function selectBestChartLocally(
  headers: string[],
  profiles: ColumnProfile[],
): BestChartRecommendation | null {
  const candidates = buildAutoChartsForData(headers, profiles);
  if (candidates.length === 0) return null;

  const dateCol = profiles.find((p) => p.type === 'date');
  const catCols = profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 20);
  const scored: ChartCandidateSummary[] = candidates.map((c, idx) => ({
    type: c.type,
    label: c.title,
    echartsSeries: getEChartsSeriesDisplay(c.type),
    categoryColumn: c.categoryColumn,
    valueColumn: c.valueColumn,
    score:
      c.type === 'line'
        ? 92
        : c.type === 'horizontal_bar'
          ? 88
          : c.type === 'pie' && catCols[0] && catCols[0].uniqueCount <= 5 && /share|status|channel|plan|segment/i.test(catCols[0].name)
            ? 89
            : c.type === 'bar'
              ? 84
              : c.type === 'scatter'
                ? dateCol || catCols.length > 0
                  ? 70
                  : 90
                : Math.max(62, 85 - idx * 8),
    reason:
      c.type === 'line'
        ? 'Ordered date column favors a smooth ECharts line chart with direct point labels to highlight trends.'
        : c.type === 'horizontal_bar'
          ? 'Long category labels or 6+ groups read cleanly in a ranked horizontal ECharts bar chart.'
          : c.type === 'pie'
            ? 'Small set of parts of a whole fits a donut chart displaying both exact totals and percentages.'
            : c.type === 'scatter'
              ? 'Two numeric measures fit a scatter plot with a regression line to show correlation and outliers.'
              : c.type === 'histogram'
                ? 'A binned histogram reveals clustering, skew, and outliers for a single numeric measure.'
                : 'A sorted vertical column chart gives high accuracy for side-by-side category comparisons.',
  }));
  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0];
  const winnerCfg = candidates.find((c) => c.type === winner.type && c.title === winner.label) ?? candidates[0];

  return {
    chart: winnerCfg,
    echartsSeries: getEChartsSeriesDisplay(winnerCfg.type),
    rationale: winner.reason,
    sourceLabel: 'Data-to-Viz & FT Visual Vocabulary',
    mode: 'best-practice',
    confidence: winner.score,
    sources: [
      { title: 'Data-to-Viz Decision Tree', url: 'https://www.data-to-viz.com/' },
      { title: 'FT Visual Vocabulary', url: 'https://ft-interactive.github.io/visual-vocabulary/' },
      { title: 'Apache ECharts Chart Types', url: 'https://echarts.apache.org/en/option.html' },
    ],
    crawledGuides: [],
    candidates: scored.slice(0, 5),
  };
}

export interface CustomGraphProposal {
  proposedType: DashboardChartConfig['type'];
  proposedSeries: string;
  title: string;
  rationale: string;
  alternatives: DashboardChartConfig['type'][];
  metric?: 'sum' | 'avg' | 'count';
}

export function proposeChartForColumns(
  xCol: string,
  yCol: string,
  profiles: ColumnProfile[],
): CustomGraphProposal {
  const xProf = profiles.find((p) => p.name === xCol);
  const yProf = profiles.find((p) => p.name === yCol);
  const isSingleVar = !xCol || xCol === '__distribution__' || xCol === yCol;

  if (isSingleVar || !xProf) {
    return {
      proposedType: 'histogram',
      proposedSeries: getEChartsSeriesDisplay('histogram'),
      title: `How ${yCol} Values Are Spread Out`,
      rationale: `Looking at "${yCol}" on its own works best with a spread bar chart (histogram) so you can see where most values sit.`,
      alternatives: ['bar'],
    };
  }

  if (xProf.type === 'date') {
    return {
      proposedType: 'line',
      proposedSeries: getEChartsSeriesDisplay('line'),
      title: `${yCol} Trend Over ${xCol}`,
      rationale: `"${xCol}" shows dates over time, so a smooth line chart reveals rises, drops, and turning points most clearly.`,
      alternatives: ['bar', 'horizontal_bar'],
    };
  }

  if (xProf.type === 'number' || xProf.type === 'currency') {
    const isDiscreteQtyVsPrice =
      /^(quantity|qty|units|order.?qty|items?)$/i.test(xCol.trim()) &&
      /(unit.?price|price|rate|unit.?cost|cost)/i.test(yCol.trim());

    if (isDiscreteQtyVsPrice) {
      return {
        proposedType: 'bar',
        proposedSeries: getEChartsSeriesDisplay('bar'),
        title: `Average ${yCol} by ${xCol} Tier`,
        rationale: `"${xCol}" represents discrete order sizes while "${yCol}" reflects item pricing, so grouping average ${yCol} by ${xCol} in a bar chart avoids overlapping horizontal dots and highlights bulk vs premium pricing clearly.`,
        alternatives: ['horizontal_bar', 'scatter', 'histogram'],
        metric: 'avg',
      };
    }

    return {
      proposedType: 'scatter',
      proposedSeries: getEChartsSeriesDisplay('scatter'),
      title: `How ${xCol} Relates to ${yCol}`,
      rationale: `Both "${xCol}" and "${yCol}" are numbers, so a scatter chart with a trend line clearly shows whether they rise or fall together.`,
      alternatives: ['bar', 'histogram'],
    };
  }

  // Categorical / text X vs Numeric Y — exclude scatter/line/oversized pie
  const avgLen =
    xProf.sampleValues.length > 0
      ? xProf.sampleValues.reduce((sum, s) => sum + s.length, 0) / xProf.sampleValues.length
      : 0;
  const hasNeg = Boolean(yProf?.min !== null && yProf?.min !== undefined && Number(yProf.min) < 0);

  if (xProf.uniqueCount >= 6 || avgLen >= 11) {
    const alts: DashboardChartConfig['type'][] = ['bar'];
    if (!hasNeg && xProf.uniqueCount <= 14 && xProf.uniqueCount >= 3) {
      alts.push('treemap');
    }
    return {
      proposedType: 'horizontal_bar',
      proposedSeries: getEChartsSeriesDisplay('horizontal_bar'),
      title: `Top ${xCol} Ranked by ${yCol}`,
      rationale: `"${xCol}" has ${xProf.uniqueCount} groups with longer names, so a ranked horizontal bar chart keeps every label easy to read.`,
      alternatives: alts,
    };
  }

  if (xProf.uniqueCount >= 2 && xProf.uniqueCount <= 5 && !hasNeg && /share|status|channel|plan|segment|tier|outcome|gender|type/i.test(xCol)) {
    return {
      proposedType: 'pie',
      proposedSeries: getEChartsSeriesDisplay('pie'),
      title: `Share of ${yCol} by ${xCol}`,
      rationale: `"${xCol}" has ${xProf.uniqueCount} clean groups with positive numbers, making a share chart or column chart very easy to read.`,
      alternatives: xProf.uniqueCount >= 3 ? ['bar', 'horizontal_bar', 'treemap'] : ['bar', 'horizontal_bar'],
    };
  }

  const barAlts: DashboardChartConfig['type'][] = ['horizontal_bar'];
  if (!hasNeg && xProf.uniqueCount >= 2 && xProf.uniqueCount <= 6) {
    barAlts.push('pie');
  }
  if (!hasNeg && xProf.uniqueCount >= 3) {
    barAlts.push('treemap');
  }

  return {
    proposedType: 'bar',
    proposedSeries: getEChartsSeriesDisplay('bar'),
    title: `${yCol} Comparison by ${xCol}`,
    rationale: `"${xCol}" has ${xProf.uniqueCount} short groups, making a vertical column chart the clearest way to compare totals.`,
    alternatives: barAlts,
  };
}

export function buildChartDetails(
  cfg: DashboardChartConfig,
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  currency?: CountryCurrencyOption,
): { label: string; value: string }[] {
  const valProfile = profiles.find((p) => p.name === cfg.valueColumn);
  const isCountMode = cfg.metric === 'count' || (valProfile && valProfile.role !== 'measure' && valProfile.role !== 'score');
  if (isCountMode) {
    const grouped = computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, {
      metric: 'count',
      splitMultiValue: cfg.splitMultiValue,
    });
    const top = grouped[0];
    return [
      { label: 'Unique groups', value: String(grouped.length) },
      { label: 'Leading group', value: top ? `${top.group} (${top.count.toLocaleString()})` : '—' },
      { label: 'Records counted', value: rows.length.toLocaleString() },
    ];
  }

  const isCurrency = valProfile?.type === 'currency';
  const fmt = (v: number | null) =>
    isCurrency && currency ? formatCurrencyValue(v, currency) : formatNumber(v);

  const summary = computeColumnSummary(rows, cfg.valueColumn, [], valProfile);
  const hasPlaceholderZeros =
    summary.min === 0 &&
    (summary.zeroCount ?? 0) > 0 &&
    summary.nonZeroMin !== null &&
    summary.nonZeroMin !== undefined;

  const items: { label: string; value: string }[] = [];
  if (summary.sum !== null) {
    items.push({ label: 'Total', value: fmt(summary.sum) });
  }
  items.push(
    { label: 'Average', value: fmt(summary.average) },
    { label: 'Middle value', value: fmt(summary.median) },
    {
      label: hasPlaceholderZeros ? 'Smallest (> 0)' : 'Smallest',
      value: hasPlaceholderZeros ? `${fmt(summary.nonZeroMin ?? null)} (${summary.zeroCount} zeros)` : fmt(summary.min),
    },
    { label: 'Largest', value: fmt(summary.max) },
    { label: 'Records counted', value: String(summary.includedRows) },
  );

  if (cfg.type === 'scatter' && (cfg.secondaryColumn || cfg.categoryColumn)) {
    const corr = computeCorrelation(rows, cfg.secondaryColumn ?? cfg.categoryColumn, cfg.valueColumn);
    items.push({
      label: 'Relationship strength',
      value: corr.r !== null ? `${corr.r.toFixed(2)} (correlation != cause)` : '—',
    });
  }
  return items;
}

/**
 * Produces a concrete 2-3 sentence plain-language explanation of what is visibly happening
 * inside the chart, citing actual leaders, totals, shifts, or relationship strength.
 */
export function buildDetailedChartExplanation(
  cfg: DashboardChartConfig,
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  currency?: CountryCurrencyOption,
): string {
  const valProfile = profiles.find((p) => p.name === cfg.valueColumn);
  const metric = cfg.metric ?? (valProfile?.role === 'score' ? 'avg' : valProfile?.role === 'measure' ? 'sum' : 'count');
  const isCurrency = metric !== 'count' && valProfile?.type === 'currency';
  const fmt = (v: number | null) =>
    metric === 'count'
      ? `${formatNumber(v, 0)} records`
      : isCurrency && currency
        ? formatCurrencyValue(v, currency)
        : formatNumber(v);
  const xName = cfg.secondaryColumn ?? cfg.categoryColumn;

  if (cfg.type === 'line') {
    const trend = computeMonthlyGrowth(rows, cfg.categoryColumn, cfg.valueColumn, metric);
    if (trend.length >= 2) {
      const first = trend[0];
      const last = trend[trend.length - 1];
      const peak = trend.reduce((a, b) => (b.value > a.value ? b : a), trend[0]);
      const low = trend.reduce((a, b) => (b.value < a.value ? b : a), trend[0]);
      const diffPct = first.value !== 0 ? Math.round(((last.value - first.value) / Math.abs(first.value)) * 1000) / 10 : null;
      const direction =
        last.value > first.value ? 'rose' : last.value < first.value ? 'dropped' : 'stayed steady';
      return `Across ${trend.length} chronological periods in ${xName}, ${metric === 'count' ? 'record count' : cfg.valueColumn} ${direction} from ${fmt(first.value)} (${first.period}) to ${fmt(last.value)} (${last.period})${diffPct !== null ? ` (${diffPct >= 0 ? '+' : ''}${diffPct}%)` : ''}. The peak occurred in ${peak.period} at ${fmt(peak.value)}, while ${low.period} recorded the lowest level (${fmt(low.value)}).`;
    }
  }

  if (cfg.type === 'scatter') {
    const corr = computeCorrelation(rows, xName, cfg.valueColumn);
    if (corr.r !== null) {
      const absR = Math.abs(corr.r);
      const strength = absR >= 0.7 ? 'strong' : absR >= 0.4 ? 'moderate' : 'weak';
      const direction =
        corr.r > 0.15
          ? `tends to rise alongside ${xName}`
          : corr.r < -0.15
            ? `tends to decline as ${xName} increases`
            : `shows little linear trend against ${xName}`;
      return `Across ${corr.points.length.toLocaleString()} matching records, ${cfg.valueColumn} shows a ${strength} statistical correlation (r = ${corr.r.toFixed(2)}) and ${direction}. Note: correlation highlights association only and does not prove cause.`;
    }
  }

  if (cfg.type === 'histogram') {
    const summary = computeColumnSummary(rows, cfg.valueColumn, [], valProfile);
    return `Most records in ${cfg.valueColumn} sit near a median of ${fmt(summary.median)} (mean ${fmt(summary.average)}). Values range from ${fmt(summary.min)} to ${fmt(summary.max)} across ${summary.includedRows.toLocaleString()} valid records.`;
  }

  const grouped = computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, {
    metric,
    splitMultiValue: cfg.splitMultiValue,
  }).filter((g) => g.group !== '(Blank)');
  if (grouped.length > 0) {
    const top = grouped[0];
    const bottom = grouped[grouped.length - 1];
    const second = grouped[1];
    return `"${top.group}" leads all ${grouped.length} ${cfg.categoryColumn} groups at ${fmt(top.metricValue)} (${top.sharePct.toFixed(1)}% share across ${top.count.toLocaleString()} records)${second ? `, followed by "${second.group}" (${fmt(second.metricValue)})` : ''}. "${bottom.group}" sits lowest at ${fmt(bottom.metricValue)}.`;
  }

  const summary = computeColumnSummary(rows, cfg.valueColumn, [], valProfile);
  return `This chart summarizes ${summary.includedRows.toLocaleString()} valid records in ${cfg.valueColumn} with average ${fmt(summary.average)} and median ${fmt(summary.median)}.`;
}

function buildHistogramBinsFromCache(rows: DataRowRecord[], column: string, targetBins = 7): { label: string; count: number; pct: number }[] {
  const numCache = getCachedNumericColumn(rows, column);
  const totalValid = numCache.validCount;
  if (totalValid === 0) return [];
  const { min, max, values } = numCache;
  if (min === max) return [{ label: formatNumber(min, 0), count: totalValid, pct: 100 }];
  const bins = Math.max(4, Math.min(targetBins, Math.ceil(Math.sqrt(totalValid))));
  const width = (max - min) / bins;
  const counts = new Int32Array(bins);
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isNaN(v)) continue;
    const idx = Math.min(bins - 1, Math.floor((v - min) / width));
    counts[idx] += 1;
  }
  const result: { label: string; count: number; pct: number }[] = [];
  for (let i = 0; i < bins; i++) {
    const lo = min + i * width;
    const hi = lo + width;
    const count = counts[i];
    result.push({
      label: `${formatNumber(lo, Math.abs(lo) < 10 ? 1 : 0)}–${formatNumber(hi, Math.abs(hi) < 10 ? 1 : 0)}`,
      count,
      pct: Math.round((count / totalValid) * 1000) / 10,
    });
  }
  return result;
}

function buildOlsSegment(
  points: [number, number][],
  exactSlope?: number | null,
  exactIntercept?: number | null,
): [number, number][] | null {
  if (points.length < 2) return null;
  let slope = exactSlope ?? null;
  let intercept = exactIntercept ?? null;
  if (slope === null || intercept === null || !Number.isFinite(slope) || !Number.isFinite(intercept)) {
    const n = points.length;
    const meanX = points.reduce((s, p) => s + p[0], 0) / n;
    const meanY = points.reduce((s, p) => s + p[1], 0) / n;
    let num = 0;
    let den = 0;
    for (const [x, y] of points) {
      num += (x - meanX) * (y - meanY);
      den += (x - meanX) ** 2;
    }
    if (den === 0) return null;
    slope = num / den;
    intercept = meanY - slope * meanX;
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const x = points[i][0];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
  }
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || minX === maxX) return null;
  return [
    [minX, Math.round((slope * minX + intercept) * 100) / 100],
    [maxX, Math.round((slope * maxX + intercept) * 100) / 100],
  ];
}

export function buildChartOption(
  cfg: DashboardChartConfig,
  rows: DataRowRecord[],
  isDark: boolean,
  options?: {
    isCurrency?: boolean;
    currency?: CountryCurrencyOption;
  },
): echarts.EChartsCoreOption {
  const theme = getChartTheme(isDark);
  const textColor = theme.text;
  const mutedColor = theme.muted;
  const splitColor = theme.split;
  const bg = theme.bg;
  const baseTextStyle = { color: textColor, fontFamily: 'Montserrat, sans-serif' };
  const baseTooltipStyle = {
    backgroundColor: theme.tooltipBg,
    borderColor: theme.tooltipBorder,
    borderWidth: 1,
    textStyle: { color: textColor, fontSize: 12, fontFamily: 'Montserrat, sans-serif' },
  };
  const currency = options?.currency ?? getCountryCurrency('US');
  const isCountMetric = cfg.metric === 'count';
  const isCurrency = Boolean(!isCountMetric && options?.isCurrency && currency.symbol);
  const metric = cfg.metric ?? 'sum';
  const splitMulti = Boolean(cfg.splitMultiValue);

  const fmtVal = (v: number) =>
    isCountMetric ? `${formatNumber(v, 0)}` : isCurrency ? formatCurrencyValue(v, currency) : formatNumber(v);

  const compactVal = (v: number) => {
    const abs = Math.abs(v);
    const num =
      abs >= 1_000_000
        ? `${(v / 1_000_000).toFixed(1)}M`
        : abs >= 10_000
          ? `${(v / 1_000).toFixed(1)}k`
          : v.toLocaleString(currency.locale, {
              minimumFractionDigits: !isCountMetric && abs < 100 && !Number.isInteger(v) ? 1 : 0,
              maximumFractionDigits: !isCountMetric && abs < 100 && !Number.isInteger(v) ? 1 : 0,
            });
    if (!isCurrency) return num;
    if (currency.countryCode === 'CM' || currency.countryCode === 'SN') return `${num} ${currency.symbol}`;
    return `${currency.symbol}${num}`;
  };

  if (cfg.type === 'line') {
    const series = computeMonthlyGrowth(rows, cfg.categoryColumn, cfg.valueColumn, metric);
    let peakIdx = 0;
    for (let i = 1; i < series.length; i++) {
      if (series[i].value > series[peakIdx].value) peakIdx = i;
    }
    const labelAll = series.length <= 8;
    const rotateX = series.length >= 8;

    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: [theme.highlight],
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        trigger: 'axis',
        valueFormatter: (val: unknown) => (typeof val === 'number' ? fmtVal(val) : String(val ?? '')),
      },
      legend: { show: false },
      grid: { left: 66, right: 32, top: 44, bottom: rotateX ? 68 : 48 },
      xAxis: {
        type: 'category',
        name: cfg.axisXLabel ?? cfg.categoryColumn,
        nameLocation: 'middle',
        nameGap: rotateX ? 50 : 30,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        data: series.map((s) => s.period),
        axisLabel: {
          color: mutedColor,
          fontSize: 11,
          rotate: rotateX ? 28 : 0,
          hideOverlap: true,
          interval: series.length > 16 ? Math.floor(series.length / 8) : 0,
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: splitColor } },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: (v: { min: number }) => (v.min >= 0 ? 0 : undefined),
        max: (v: { max: number }) => (v.max > 0 ? Math.ceil(v.max * 1.12) : undefined),
        name: cfg.axisYLabel ?? (isCountMetric ? 'Records (Count)' : cfg.valueColumn),
        nameGap: 14,
        nameTextStyle: { color: mutedColor, fontSize: 11, align: 'left' },
        axisLabel: { color: mutedColor, fontSize: 11, formatter: (val: number) => compactVal(val) },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: splitColor, type: 'dashed', opacity: 0.7 } },
      },
      series: [
        {
          name: isCountMetric ? 'Records' : cfg.valueColumn,
          type: 'line',
          smooth: 0.12,
          symbol: 'circle',
          symbolSize: series.length <= 16 ? 7 : 5,
          itemStyle: { color: theme.highlight, borderColor: bg, borderWidth: 1.5 },
          lineStyle: { width: 3, color: theme.highlight },
          data: series.map((s, idx) => {
            const rounded = Math.round(s.value * 100) / 100;
            const showPointLabel = labelAll || idx === 0 || idx === peakIdx || idx === series.length - 1;
            return {
              value: rounded,
              symbolSize: idx === peakIdx ? 9 : series.length <= 16 ? 6 : 4,
              label: {
                show: showPointLabel,
                position: 'top',
                distance: 6,
                color: idx === peakIdx ? theme.highlight : textColor,
                fontSize: 11,
                fontWeight: idx === peakIdx ? 700 : 600,
                formatter: () => compactVal(rounded),
              },
            };
          }),
        },
      ],
    };
  }

  if (cfg.type === 'horizontal_bar') {
    const rawGrouped = computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, {
      metric,
      splitMultiValue: splitMulti,
    });
    const grouped = applyTop10AndOther(rawGrouped).reverse();
    const topIndex = grouped.length - 1; // Largest bar sits at the top after reverse()

    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: [theme.highlight, theme.context],
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (val: unknown) => (typeof val === 'number' ? fmtVal(val) : String(val ?? '')),
      },
      legend: { show: false },
      grid: { left: 146, right: 88, top: 18, bottom: 32 },
      xAxis: {
        type: 'value',
        min: (v: { min: number }) => (v.min >= 0 ? 0 : undefined),
        max: (v: { max: number }) => (v.max > 0 ? v.max * 1.18 : undefined),
        name: cfg.axisXLabel ?? (isCountMetric ? 'Records (Count)' : cfg.valueColumn),
        nameLocation: 'middle',
        nameGap: 14,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        axisLabel: { show: false },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'category',
        data: grouped.map((g) => g.group),
        axisLabel: {
          color: textColor,
          width: 132,
          overflow: 'truncate',
          fontSize: 11,
          fontWeight: 500,
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: splitColor } },
        splitLine: { show: false },
      },
      series: [
        {
          name: isCountMetric ? 'Records' : cfg.valueColumn,
          type: 'bar',
          barMaxWidth: 26,
          label: {
            show: true,
            position: 'right',
            distance: 8,
            color: textColor,
            fontSize: 11,
            fontWeight: 600,
            formatter: (params: { value?: unknown }) =>
              typeof params.value === 'number' ? compactVal(params.value) : '',
          },
          data: grouped.map((g, idx) => {
            const isTop = idx === topIndex;
            const isOther = g.group.startsWith('Other (');
            return {
              value: Math.round(g.metricValue * 100) / 100,
              label: isTop ? { fontWeight: 700, color: theme.highlight } : undefined,
              itemStyle: {
                color: isTop ? theme.highlight : isOther ? theme.contextSubtle : theme.context,
                borderRadius: [0, 3, 3, 0],
              },
            };
          }),
        },
      ],
    };
  }

  if (cfg.type === 'bar') {
    const rawGrouped = computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, {
      metric,
      splitMultiValue: splitMulti,
    });
    const grouped = applyTop10AndOther(rawGrouped);
    const shouldRotate = grouped.length >= 6 || grouped.some((g) => g.group.length > 10);

    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: [theme.highlight, theme.context],
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        valueFormatter: (val: unknown) => (typeof val === 'number' ? fmtVal(val) : String(val ?? '')),
      },
      legend: { show: false },
      grid: { left: 28, right: 24, top: 36, bottom: shouldRotate ? 90 : 52 },
      xAxis: {
        type: 'category',
        name: cfg.axisXLabel ?? cfg.categoryColumn,
        nameLocation: 'middle',
        nameGap: shouldRotate ? 68 : 32,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        data: grouped.map((g) => g.group),
        axisLabel: {
          color: textColor,
          interval: 0,
          rotate: shouldRotate ? 24 : 0,
          width: shouldRotate ? 96 : 88,
          overflow: 'truncate',
          fontSize: 11,
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: splitColor } },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: (v: { min: number }) => (v.min >= 0 ? 0 : undefined),
        max: (v: { max: number }) => (v.max > 0 ? v.max * 1.16 : undefined),
        name: cfg.axisYLabel ?? (isCountMetric ? 'Records (Count)' : cfg.valueColumn),
        nameTextStyle: { color: mutedColor, fontSize: 11, align: 'left', padding: [0, 0, 4, 0] },
        axisLabel: { show: false },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      series: [
        {
          name: isCountMetric ? 'Records' : cfg.valueColumn,
          type: 'bar',
          barMaxWidth: 42,
          label: {
            show: true,
            position: 'top',
            distance: 6,
            color: textColor,
            fontSize: 11,
            fontWeight: 600,
            formatter: (params: { value?: unknown }) =>
              typeof params.value === 'number' ? compactVal(params.value) : '',
          },
          data: grouped.map((g, idx) => {
            const isTop = idx === 0;
            const isOther = g.group.startsWith('Other (');
            return {
              value: Math.round(g.metricValue * 100) / 100,
              label: isTop ? { fontWeight: 700, color: theme.highlight } : undefined,
              itemStyle: {
                color: isTop ? theme.highlight : isOther ? theme.contextSubtle : theme.context,
                borderRadius: [3, 3, 0, 0],
              },
            };
          }),
        },
      ],
    };
  }

  if (cfg.type === 'histogram') {
    const bins = buildHistogramBinsFromCache(rows, cfg.valueColumn);
    let modalIdx = 0;
    for (let i = 1; i < bins.length; i++) {
      if (bins[i].count > bins[modalIdx].count) modalIdx = i;
    }

    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: [theme.highlight, theme.context],
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params: unknown) => {
          const first = Array.isArray(params) ? params[0] : params;
          const idx = (first as { dataIndex?: number })?.dataIndex ?? 0;
          const b = bins[idx];
          return b ? `${b.label}: ${b.count.toLocaleString()} record(s) (${b.pct}%)` : '';
        },
      },
      legend: { show: false },
      grid: { left: 26, right: 24, top: 34, bottom: 64 },
      xAxis: {
        type: 'category',
        name: cfg.axisXLabel ?? cfg.valueColumn,
        nameLocation: 'middle',
        nameGap: 44,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        data: bins.map((b) => b.label),
        axisLabel: {
          color: textColor,
          interval: 0,
          rotate: bins.length >= 6 ? 18 : 0,
          fontSize: 11,
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: splitColor } },
        splitLine: { show: false },
      },
      yAxis: {
        type: 'value',
        min: 0,
        max: (v: { max: number }) => (v.max > 0 ? v.max * 1.18 : undefined),
        axisLabel: { show: false },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      series: [
        {
          name: 'Frequency',
          type: 'bar',
          barWidth: '94%',
          label: {
            show: true,
            position: 'top',
            distance: 5,
            color: textColor,
            fontSize: 11,
            fontWeight: 600,
            formatter: (params: { dataIndex?: number }) => {
              const b = bins[params.dataIndex ?? 0];
              return b ? `${b.pct}%` : '';
            },
          },
          data: bins.map((b, idx) => ({
            value: b.count,
            label: idx === modalIdx ? { fontWeight: 700, color: theme.highlight } : undefined,
            itemStyle: {
              color: idx === modalIdx ? theme.highlight : theme.context,
              borderRadius: [2, 2, 0, 0],
            },
          })),
        },
      ],
    };
  }

  if (cfg.type === 'treemap') {
    const grouped = applyTop10AndOther(
      computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, { metric, splitMultiValue: splitMulti }),
    );
    const tileColors = [
      theme.highlight,
      theme.second,
      theme.third,
      isDark ? '#475569' : '#64748B',
      isDark ? '#3B4B59' : '#94A3B8',
      theme.contextSubtle,
    ];
    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: tileColors,
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        formatter: (params: { name?: string; value?: number }) =>
          `${params.name ?? ''}: ${fmtVal(Number(params.value ?? 0))}`,
      },
      series: [
        {
          type: 'treemap',
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          itemStyle: { borderColor: bg, borderWidth: 2, gapWidth: 2 },
          label: {
            show: true,
            fontWeight: 700,
            fontSize: 12,
            formatter: (params: { name?: string; value?: number }) =>
              `${params.name ?? ''}\n${compactVal(Number(params.value ?? 0))}`,
          },
          data: grouped.map((g, idx) => {
            const tileColor = tileColors[Math.min(idx, tileColors.length - 1)];
            const darkTextTile = !isDark && idx >= 4;
            return {
              name: g.group,
              value: Math.round(g.metricValue * 100) / 100,
              itemStyle: { color: tileColor },
              label: { color: darkTextTile ? '#1E293B' : '#FFFFFF' },
            };
          }),
        },
      ],
    };
  }

  if (cfg.type === 'scatter') {
    const corr = computeCorrelation(rows, cfg.secondaryColumn ?? cfg.categoryColumn, cfg.valueColumn);
    const trend = buildOlsSegment(corr.points, corr.slope, corr.intercept);
    const dense = corr.points.length > 350;

    return {
      backgroundColor: bg,
      animationDuration: 280,
      animationDurationUpdate: 200,
      color: [theme.highlight, theme.second],
      textStyle: baseTextStyle,
      tooltip: {
        ...baseTooltipStyle,
        trigger: 'item',
        formatter: (params: { value?: unknown }) => {
          const pair = Array.isArray(params.value) ? params.value : null;
          if (!pair || typeof pair[0] !== 'number' || typeof pair[1] !== 'number') return '';
          return `${cfg.secondaryColumn ?? cfg.categoryColumn}: ${formatNumber(pair[0])}<br/>${cfg.valueColumn}: ${fmtVal(pair[1])}`;
        },
      },
      legend: { show: false },
      grid: { left: 74, right: 28, top: 28, bottom: 50 },
      xAxis: {
        type: 'value',
        scale: true,
        name: cfg.axisXLabel ?? cfg.secondaryColumn ?? cfg.categoryColumn,
        nameLocation: 'middle',
        nameGap: 30,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        axisLabel: { color: mutedColor, fontSize: 11 },
        axisLine: { lineStyle: { color: splitColor } },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: splitColor, type: 'dashed', opacity: 0.65 } },
      },
      yAxis: {
        type: 'value',
        scale: true,
        name: cfg.axisYLabel ?? cfg.valueColumn,
        nameLocation: 'middle',
        nameGap: 52,
        nameTextStyle: { color: mutedColor, fontSize: 11 },
        axisLabel: { color: mutedColor, fontSize: 11, formatter: (val: number) => compactVal(val) },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: splitColor, type: 'dashed', opacity: 0.65 } },
      },
      series: [
        {
          type: 'scatter',
          name: 'Records',
          large: corr.points.length > 600,
          symbolSize: dense ? 6 : 8,
          label: {
            show: corr.points.length <= 12,
            position: 'top',
            distance: 5,
            color: textColor,
            fontSize: 10,
            formatter: (params: { value?: unknown }) => {
              const pair = Array.isArray(params.value) ? params.value : null;
              return pair && typeof pair[1] === 'number' ? compactVal(pair[1]) : '';
            },
          },
          data: corr.points,
          itemStyle: {
            color: theme.highlight,
            opacity: dense ? 0.58 : 0.78,
            borderColor: bg,
            borderWidth: corr.points.length <= 40 ? 1 : 0,
          },
        },
        ...(trend
          ? [
              {
                name: 'Overall direction',
                type: 'line',
                data: trend,
                showSymbol: false,
                silent: true,
                lineStyle: { color: theme.second, width: 2.5, type: 'dashed' },
                tooltip: { show: false },
              },
            ]
          : []),
      ],
    };
  }

  // Pie / Donut strictly capped to <= 5 slices (Top 4 + Other), starting at 12 o'clock, direct labels (no redundant legend)
  const pieData = applyMax5PieSlices(
    computeGroupBy(rows, cfg.categoryColumn, cfg.valueColumn, { metric, splitMultiValue: splitMulti }),
  );
  const donutColors = [
    theme.highlight,
    theme.second,
    theme.third,
    isDark ? '#64748B' : '#94A3B8',
    theme.contextSubtle,
  ];
  return {
    backgroundColor: bg,
    animationDuration: 280,
    animationDurationUpdate: 200,
    color: donutColors,
    textStyle: baseTextStyle,
    tooltip: {
      ...baseTooltipStyle,
      trigger: 'item',
      formatter: (params: { name?: string; value?: number; percent?: number }) =>
        `${params.name ?? ''}: ${fmtVal(Number(params.value ?? 0))} (${params.percent ?? 0}%)`,
    },
    legend: { show: false },
    series: [
      {
        type: 'pie',
        radius: ['38%', '62%'],
        center: ['50%', '50%'],
        startAngle: 90,
        avoidLabelOverlap: true,
        itemStyle: {
          borderColor: bg,
          borderWidth: 2,
        },
        label: {
          show: true,
          color: textColor,
          fontSize: 11,
          fontWeight: 500,
          formatter: (params: { name?: string; value?: number; percent?: number }) =>
            `${params.name ?? ''} · ${Math.round(params.percent ?? 0)}%\n${compactVal(Number(params.value ?? 0))}`,
        },
        labelLine: {
          lineStyle: { color: mutedColor },
          length: 12,
          length2: 14,
        },
        data: pieData.map((d, idx) => ({
          name: d.group,
          value: Math.max(0, Math.round(d.metricValue * 100) / 100),
          label: idx === 0 ? { fontWeight: 700, color: theme.highlight } : undefined,
          itemStyle: {
            color: d.group.startsWith('Other (')
              ? theme.contextSubtle
              : donutColors[Math.min(idx, donutColors.length - 1)],
          },
        })),
      },
    ],
  };
}

export async function renderChartConfigToPng(
  cfg: DashboardChartConfig,
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  isDark = false,
  currency?: CountryCurrencyOption,
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const valProfile = profiles.find((p) => p.name === cfg.valueColumn);
  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.left = '-9999px';
  host.style.top = '0';
  host.style.width = '860px';
  host.style.height = '420px';
  document.body.appendChild(host);
  try {
    const chart = echarts.init(host, undefined, { renderer: 'canvas' });
    chart.setOption({
      ...buildChartOption(cfg, rows, isDark, {
        isCurrency: valProfile?.type === 'currency',
        currency,
      }),
      animation: false,
    });
    chart.resize();
    const dataUrl = chart.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: isDark ? '#111C20' : '#FFFFFF' });
    chart.dispose();
    if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
      return dataUrl;
    }
    return null;
  } catch {
    return null;
  } finally {
    document.body.removeChild(host);
  }
}

export async function renderChartImagesForList(
  charts: DashboardChartConfig[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  isDark = false,
  currency?: CountryCurrencyOption,
): Promise<{ title: string; dataUrl: string; explanation?: string }[]> {
  const results: { title: string; dataUrl: string; explanation?: string }[] = [];
  for (const cfg of charts) {
    const dataUrl = await renderChartConfigToPng(cfg, rows, profiles, isDark, currency);
    if (dataUrl) {
      results.push({
        title: cfg.title,
        dataUrl,
        explanation: cfg.explanation || buildDetailedChartExplanation(cfg, rows, profiles, currency),
      });
    }
  }
  return results;
}

export async function renderAutoChartImages(
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  isDark = false,
  currency?: CountryCurrencyOption,
  domainKey: DatasetDomainKey = 'general',
): Promise<{ title: string; dataUrl: string; explanation?: string }[]> {
  if (typeof document === 'undefined') return [];
  const execCharts = buildExecutiveDashboardCharts(headers, rows, profiles, domainKey, currency);
  const targetList = execCharts.length > 0 ? execCharts : (() => {
    const best = selectBestChartLocally(headers, profiles);
    return best ? [best.chart] : [];
  })();
  return renderChartImagesForList(targetList, rows, profiles, isDark, currency);
}

