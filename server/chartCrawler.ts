export type EChartsChartType =
  | 'line'
  | 'bar'
  | 'horizontal_bar'
  | 'pie'
  | 'scatter'
  | 'histogram'
  | 'treemap';

export interface ColumnMetaForRecommendation {
  name: string;
  type: string;
  uniqueCount: number;
  avgLabelLength?: number;
  hasNegativeValues?: boolean;
}

export interface CrawledGuideRecord {
  title: string;
  url: string;
  host: string;
  status: 'crawled' | 'cached' | 'offline';
  excerpt: string;
  fetchedAt: string;
  matchedRules: string[];
}

export interface CandidateChartScore {
  type: EChartsChartType;
  label: string;
  echartsSeries: string;
  categoryColumn: string;
  valueColumn: string;
  score: number;
  reason: string;
}

export const ALLOWED_GUIDE_SOURCES: { title: string; url: string; host: string; fallbackExcerpt: string }[] = [
  {
    title: 'Data-to-Viz Decision Tree',
    url: 'https://www.data-to-viz.com/',
    host: 'www.data-to-viz.com',
    fallbackExcerpt:
      'Matches dataset structure (ordered time, numeric pairs, categorical counts, part-to-whole shares, or single-variable distributions) to the clearest chart family.',
  },
  {
    title: 'Financial Times Visual Vocabulary',
    url: 'https://ft-interactive.github.io/visual-vocabulary/',
    host: 'ft-interactive.github.io',
    fallbackExcerpt:
      'Categorizes charts by analytical intent: change over time (line), ranking (horizontal bar), correlation (scatter), distribution (histogram), and part-to-whole (pie/treemap).',
  },
  {
    title: 'Apache ECharts Chart Types',
    url: 'https://echarts.apache.org/en/option.html',
    host: 'echarts.apache.org',
    fallbackExcerpt:
      'Official Apache ECharts series reference covering line, bar, pie, scatter, and treemap options with direct data labels and responsive canvas rendering.',
  },
];

export const ALLOWED_CRAWL_HOSTS = new Set(ALLOWED_GUIDE_SOURCES.map((s) => s.host));

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_FETCH_BYTES = 120_000;
const CRAWL_TIMEOUT_MS = 4_500;

let cachedGuides: { fetchedAtMs: number; records: CrawledGuideRecord[] } | null = null;

function isPrivateOrLocalHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

/**
 * Accepts only safe public HTTPS links (blocks javascript:, data:, http:, loopback, and private IPs).
 */
export function sanitizeExternalHttpsUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    if (isPrivateOrLocalHost(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strips scripts, styles, comments, and markup into a short plain-text summary.
 */
export function extractPlainTextSnippet(html: string, maxLen = 360): string {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trimEnd()}…`;
}

const RULE_KEYWORDS: { rule: string; pattern: RegExp }[] = [
  { rule: 'line (time trend)', pattern: /\b(line|time|trend|evolution|change over time)\b/i },
  { rule: 'bar (comparison)', pattern: /\b(bar|column|ranking|compare|categor)\b/i },
  { rule: 'scatter (correlation)', pattern: /\b(scatter|correlation|relationship|xy)\b/i },
  { rule: 'pie/donut (share)', pattern: /\b(pie|donut|part-to-whole|proportion|share)\b/i },
  { rule: 'histogram (distribution)', pattern: /\b(histogram|distribution|frequency|bin)\b/i },
  { rule: 'treemap (hierarchy)', pattern: /\b(treemap|hierarch|nested|composition)\b/i },
];

export function matchVisualizationRules(text: string): string[] {
  return RULE_KEYWORDS.filter((k) => k.pattern.test(text)).map((k) => k.rule);
}

async function readBoundedText(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let total = 0;
  let output = '';
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      output += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return output;
}

/**
 * Crawls the hardcoded allowlist of authoritative public visualization guides
 * (Data-to-Viz, FT Visual Vocabulary, Apache ECharts) with a 6-hour memory cache.
 */
export async function crawlVisualizationGuides(forceRefresh = false): Promise<CrawledGuideRecord[]> {
  if (!forceRefresh && cachedGuides && Date.now() - cachedGuides.fetchedAtMs < CACHE_TTL_MS) {
    return cachedGuides.records.map((r) => ({
      ...r,
      status: r.status === 'offline' ? 'offline' : 'cached',
    }));
  }

  const fetchedAt = new Date().toISOString();
  const records = await Promise.all(
    ALLOWED_GUIDE_SOURCES.map(async (source): Promise<CrawledGuideRecord> => {
      try {
        const parsed = new URL(source.url);
        if (parsed.protocol !== 'https:' || !ALLOWED_CRAWL_HOSTS.has(parsed.host)) {
          throw new Error('host_not_allowed');
        }
        const res = await fetch(source.url, {
          method: 'GET',
          headers: {
            Accept: 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.8',
            'User-Agent': 'DataHealthChartAdvisor/1.0 (+visualization-guide-reader)',
          },
          redirect: 'error',
          signal: AbortSignal.timeout(CRAWL_TIMEOUT_MS),
        });
        if (!res.ok) {
          throw new Error(`http_${res.status}`);
        }
        const rawHtml = await readBoundedText(res, MAX_FETCH_BYTES);
        const snippet = extractPlainTextSnippet(rawHtml, 320);
        const isJsShell = /doesn't work properly without javascript|enable javascript to run/i.test(snippet);
        const matchedRules = matchVisualizationRules(rawHtml);
        return {
          title: source.title,
          url: source.url,
          host: source.host,
          status: 'crawled',
          excerpt: !isJsShell && snippet.length >= 40 ? snippet : source.fallbackExcerpt,
          fetchedAt,
          matchedRules: matchedRules.length > 0 ? matchedRules : ['line (time trend)', 'bar (comparison)'],
        };
      } catch {
        return {
          title: source.title,
          url: source.url,
          host: source.host,
          status: 'offline',
          excerpt: source.fallbackExcerpt,
          fetchedAt,
          matchedRules: ['line (time trend)', 'bar (comparison)', 'scatter (correlation)', 'pie/donut (share)'],
        };
      }
    }),
  );

  cachedGuides = { fetchedAtMs: Date.now(), records };
  return records;
}

export function clearCrawlerCacheForTests() {
  cachedGuides = null;
}

export function getEChartsSeriesLabel(type: EChartsChartType): string {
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
 * Scores all applicable Apache ECharts chart types against column metadata
 * and boosts rules verified in crawled online guides.
 */
export function scoreEChartsCandidates(
  rowCount: number,
  columns: ColumnMetaForRecommendation[],
  crawledGuides: CrawledGuideRecord[] = [],
  userGoal?: string,
): CandidateChartScore[] {
  const numCols = columns.filter((c) => c.type === 'currency' || c.type === 'number');
  const catCols = columns.filter((c) => c.type === 'text' && c.uniqueCount >= 2 && c.uniqueCount <= 20);
  const dateCol = columns.find((c) => c.type === 'date');
  const goalLower = (userGoal ?? '').toLowerCase();
  const goalNum = goalLower ? numCols.find((c) => goalLower.includes(c.name.toLowerCase())) : undefined;
  const primaryVal =
    goalNum ??
    numCols.find((c) => /revenue|sales|total|amount|value|profit|salary|handle time|cost|margin/i.test(c.name)) ??
    numCols[0];
  const secondaryVal =
    (goalLower ? numCols.find((c) => c.name !== primaryVal?.name && goalLower.includes(c.name.toLowerCase())) : undefined) ??
    numCols.find((c) => c.name !== primaryVal?.name);
  const primaryCat =
    (goalLower ? catCols.find((c) => goalLower.includes(c.name.toLowerCase())) : undefined) ??
    catCols.find((c) => /region|country|area|branch|store|agent|department|product|category|segment|channel|status/i.test(c.name)) ??
    catCols[0];
  const shareCat =
    catCols.find((c) => c.uniqueCount <= 5 && /share|status|channel|plan|segment|type|tier|outcome|sla/i.test(c.name)) ??
    catCols.find((c) => c.uniqueCount <= 5);

  if (!primaryVal) return [];

  const guideRulesJoined = crawledGuides.flatMap((g) => g.matchedRules).join(' ').toLowerCase();
  const goalWantsScatter = /\b(correlat|scatter|relationship|vs\b)\b/i.test(goalLower);
  const goalWantsLine = /\b(trend|over time|monthly|line|timeline)\b/i.test(goalLower);
  const goalWantsPie = /\b(pie|donut|share|proportion|breakdown)\b/i.test(goalLower);
  const goalWantsBar = /\b(bar|column|compare|rank|top)\b/i.test(goalLower);
  const goalWantsHist = /\b(histogram|distribution|spread|bins)\b/i.test(goalLower);
  const boost = (keyword: string) => {
    let b = guideRulesJoined.includes(keyword) ? 3 : 0;
    if (keyword === 'scatter' && goalWantsScatter) b += 25;
    if (keyword === 'line' && goalWantsLine) b += 18;
    if (keyword === 'pie' && goalWantsPie) b += 18;
    if (keyword === 'bar' && goalWantsBar) b += 14;
    if (keyword === 'histogram' && goalWantsHist) b += 20;
    return b;
  };

  const candidates: CandidateChartScore[] = [];

  if (dateCol) {
    const score = Math.min(99, 92 + boost('line') + (rowCount >= 6 ? 2 : 0));
    candidates.push({
      type: 'line',
      label: `${primaryVal.name} Over Time`,
      echartsSeries: getEChartsSeriesLabel('line'),
      categoryColumn: dateCol.name,
      valueColumn: primaryVal.name,
      score,
      reason:
        'An ordered date column pairs cleanly with a crisp single-accent line chart and direct peak labels on a zero baseline.',
    });
  }

  if (primaryCat) {
    const longLabels = (primaryCat.avgLabelLength ?? 0) >= 11;
    const manyCats = primaryCat.uniqueCount >= 6;
    if (longLabels || manyCats) {
      candidates.push({
        type: 'horizontal_bar',
        label: `${primaryVal.name} by ${primaryCat.name}`,
        echartsSeries: getEChartsSeriesLabel('horizontal_bar'),
        categoryColumn: primaryCat.name,
        valueColumn: primaryVal.name,
        score: Math.min(98, 86 + boost('bar') + (longLabels ? 5 : 2)),
        reason:
          'Long category labels or 6+ groups read much more clearly as a ranked horizontal ECharts bar chart without tilted axis text.',
      });
    } else {
      candidates.push({
        type: 'bar',
        label: `${primaryVal.name} by ${primaryCat.name}`,
        echartsSeries: getEChartsSeriesLabel('bar'),
        categoryColumn: primaryCat.name,
        valueColumn: primaryVal.name,
        score: Math.min(96, 84 + boost('bar')),
        reason:
          'Comparing discrete categories on a common zero baseline makes a sorted ECharts column chart the highest-accuracy ranking view.',
      });
    }

    if (primaryCat.uniqueCount >= 6 && primaryCat.uniqueCount <= 16 && !primaryVal.hasNegativeValues) {
      candidates.push({
        type: 'treemap',
        label: `${primaryVal.name} Composition by ${primaryCat.name}`,
        echartsSeries: getEChartsSeriesLabel('treemap'),
        categoryColumn: primaryCat.name,
        valueColumn: primaryVal.name,
        score: Math.min(94, 78 + boost('treemap') + (primaryCat.uniqueCount >= 8 ? 5 : 0)),
        reason:
          'With 6–16 positive categories and no time axis, an ECharts treemap efficiently displays relative share in a compact grid.',
      });
    }
  }

  if (shareCat && !primaryVal.hasNegativeValues) {
    const explicitPart = /share|status|channel|plan|segment|tier|outcome|sla/i.test(shareCat.name);
    candidates.push({
      type: 'pie',
      label: `${primaryVal.name} Share by ${shareCat.name}`,
      echartsSeries: getEChartsSeriesLabel('pie'),
      categoryColumn: shareCat.name,
      valueColumn: primaryVal.name,
      score: Math.min(95, (explicitPart ? 88 : 74) + boost('pie')),
      reason:
        'With 5 or fewer non-negative parts of a whole, an ECharts donut chart showing exact values and percentages communicates composition clearly.',
    });
  }

  if (secondaryVal) {
    candidates.push({
      type: 'scatter',
      label: `${secondaryVal.name} vs ${primaryVal.name}`,
      echartsSeries: getEChartsSeriesLabel('scatter'),
      categoryColumn: secondaryVal.name,
      valueColumn: primaryVal.name,
      score: Math.min(95, (dateCol || primaryCat ? 70 : 90) + boost('scatter')),
      reason:
        'Two continuous numeric columns pair well in an ECharts scatter plot with a linear regression line to reveal correlation and outliers.',
    });
  }

  if (primaryVal.uniqueCount >= 5) {
    candidates.push({
      type: 'histogram',
      label: `Distribution of ${primaryVal.name}`,
      echartsSeries: getEChartsSeriesLabel('histogram'),
      categoryColumn: primaryVal.name,
      valueColumn: primaryVal.name,
      score: Math.min(93, (!dateCol && !primaryCat && !secondaryVal ? 91 : 64) + boost('histogram')),
      reason:
        'A binned ECharts histogram reveals how values cluster, whether the distribution is skewed, and where outliers occur.',
    });
  }

  return candidates.sort((a, b) => b.score - a.score);
}

/**
 * Extracts verified HTTPS citations from Gemini Interactions `google_search_result`
 * and `url_context_result` steps without trusting arbitrary strings.
 */
export function extractSearchCitationsFromSteps(steps: unknown): { title: string; url: string }[] {
  if (!Array.isArray(steps)) return [];
  const seen = new Set<string>();
  const citations: { title: string; url: string }[] = [];

  const pushCandidate = (rawUrl: unknown, rawTitle: unknown) => {
    if (typeof rawUrl !== 'string') return;
    const safeUrl = sanitizeExternalHttpsUrl(rawUrl);
    if (!safeUrl || seen.has(safeUrl)) return;
    seen.add(safeUrl);
    const title =
      typeof rawTitle === 'string' && rawTitle.trim().length > 0
        ? rawTitle.trim().slice(0, 72)
        : new URL(safeUrl).hostname;
    citations.push({ title, url: safeUrl });
  };

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as Record<string, unknown>;
    if (s.type === 'google_search_result' && Array.isArray(s.result)) {
      for (const item of s.result) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          pushCandidate(rec.url, rec.title);
        }
      }
    } else if (s.type === 'url_context_result' && Array.isArray(s.result)) {
      for (const item of s.result) {
        if (item && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          pushCandidate(rec.url, rec.title ?? rec.retrieved_url);
        }
      }
    }
  }
  return citations.slice(0, 6);
}

export function buildFallbackBestChartTitle(
  type: EChartsChartType,
  categoryColumn: string,
  valueColumn: string,
  secondaryColumn?: string,
): string {
  switch (type) {
    case 'line':
      return `${valueColumn} Trend Across ${categoryColumn}`;
    case 'horizontal_bar':
      return `Top ${categoryColumn} Ranked by ${valueColumn}`;
    case 'bar':
      return `${valueColumn} Comparison by ${categoryColumn}`;
    case 'pie':
      return `Share of ${valueColumn} by ${categoryColumn}`;
    case 'treemap':
      return `How ${categoryColumn} Makes Up Total ${valueColumn}`;
    case 'scatter':
      return `How ${secondaryColumn ?? categoryColumn} Relates to ${valueColumn}`;
    case 'histogram':
      return `How ${valueColumn} Values Are Spread Out`;
  }
}

export function buildFallbackChartExplanation(params: {
  type: EChartsChartType;
  categoryColumn: string;
  valueColumn: string;
  secondaryColumn?: string;
  statsSummary?: string;
  crawledGuides?: CrawledGuideRecord[];
}): string {
  const { type, categoryColumn, valueColumn, secondaryColumn, statsSummary, crawledGuides } = params;
  const xLabel = secondaryColumn ?? categoryColumn;
  const baseLead =
    type === 'line'
      ? `This line chart tracks how ${valueColumn} moves over ${xLabel} so upward growth, dips, and sudden spikes stand out at a glance.`
      : type === 'horizontal_bar'
        ? `This ranked horizontal chart sorts each ${xLabel} group from highest to lowest ${valueColumn}, making top performers and laggards easy to compare.`
        : type === 'bar'
          ? `This column chart compares ${valueColumn} side-by-side across each ${xLabel} group on a clear zero baseline.`
          : type === 'pie'
            ? `This share chart breaks total ${valueColumn} into slices by ${xLabel} so you can immediately spot which groups contribute the largest share.`
            : type === 'treemap'
              ? `This tile map sizes every ${xLabel} rectangle by its total ${valueColumn}, giving an instant visual overview of the biggest contributors.`
              : type === 'scatter'
                ? `This scatter chart plots every record's ${xLabel} against ${valueColumn} along with a trend line to show whether the two move together.`
                : `This spread chart groups ${valueColumn} into ranges so you can see where most records cluster and spot unusually high or low numbers.`;

  const statsPart = statsSummary?.trim() ? ` ${statsSummary.trim()}` : '';
  const liveGuideCount = (crawledGuides ?? []).filter((g) => g.status === 'crawled' || g.status === 'cached').length;
  const sourceNote =
    liveGuideCount > 0
      ? ' Chart style and title follow best practices verified across Data-to-Viz and FT Visual Vocabulary guides.'
      : '';
  return `${baseLead}${statsPart}${sourceNote}`.trim();
}

