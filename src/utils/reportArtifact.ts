import {
  BusinessContextOverride,
  ChangeLogEntry,
  ColumnProfile,
  DataIssue,
  DataRowRecord,
  DomainKpiCard,
  FinalCheckItem,
  HealthScoreBreakdown,
  RowReconciliation,
  WorkbookSource,
} from '../types/data';
import {
  computeColumnSummary,
  computeCorrelation,
  computeDomainKpis,
  computeGroupBy,
  computeMonthlyGrowth,
  evaluateFinalChecks,
  generateExecutiveAdvice,
  GrowthPoint,
  TraceableInsight,
} from './analysisEngine';
import { computeAdvancedStats, computeForecastSeries } from './advancedAnalytics';
import { CountryCurrencyOption, getCountryCurrency } from './currencies';
import {
  computeColumnQualityScorecards,
  isAdditiveMeasureRole,
  isMissingValue,
  parseDateInfo,
} from './dataEngine';
import { generateFileDescription } from './fileDescription';
import { parseNumericValue } from './formulaSafety';

export interface ArtifactKpiRow {
  kpi: string;
  value: string;
  numericValue: number | null;
  unit: string;
  benchmark: string;
  delta: string;
  deltaPct: string;
  direction: 'Up' | 'Down' | 'Neutral';
  rag: 'GREEN' | 'AMBER' | 'RED';
  target: string;
  definition: string;
  source: string;
  recordCount: number;
  totalRows: number;
}

export interface ArtifactDictionaryRow {
  column: string;
  sheet: string;
  position: number;
  inferredType: string;
  role: string;
  businessMeaning: string;
  nonNullCount: number;
  nonNullPct: number;
  missingCount: number;
  missingPct: number;
  unreliable: boolean;
  distinctCount: number;
  isConstant: boolean;
  min: string;
  max: string;
  top3Values: string;
  example: string;
  piiFlag: string;
  isAdditive: boolean;
  notes: string;
}

export interface ArtifactQualitySubScore {
  dimension: 'Completeness' | 'Uniqueness' | 'Validity' | 'Consistency' | 'Timeliness';
  score: number;
  weight: number;
  notes: string;
}

export interface ArtifactNumericStatRow {
  column: string;
  role: string;
  isAdditive: boolean;
  n: number;
  missing: number;
  sum: number | null;
  mean: number;
  median: number;
  mode: string;
  std: number;
  variance: number;
  min: number;
  p5: number;
  p25: number;
  p50: number;
  p75: number;
  p95: number;
  max: number;
  iqr: number;
  skew: number;
  kurtosis: number;
  cv: number | null;
}

export interface ArtifactCategoricalStatRow {
  column: string;
  nonNull: number;
  missing: number;
  cardinality: number;
  entropy: number;
  topValues: { value: string; count: number; pct: number; cumPct: number }[];
}

export interface ArtifactDistributionBlock {
  column: string;
  kind: 'numeric' | 'categorical';
  bins: { label: string; binLo: string; binHi: string; count: number; pct: number; cumPct: number }[];
}

export interface ArtifactCorrelationPair {
  colA: string;
  colB: string;
  pearson: number;
  spearman: number;
  n: number;
  strength: 'Strong' | 'Moderate' | 'Weak' | 'Negligible';
  multicollinear: boolean;
}

export interface ArtifactSegmentRow {
  dimension: string;
  segment: string;
  count: number;
  pctOfTotal: number;
  metric: string;
  mean: number | null;
  sum: number | null;
  median: number | null;
}

export interface ArtifactOutlierRow {
  column: string;
  method: string;
  threshold: string;
  rowId: string;
  originalRowNumber: number;
  value: number;
  score: number;
  decision: 'Flag' | 'Keep' | 'Remove';
  reason: string;
}

export interface ArtifactFindingRow {
  index: number;
  finding: string;
  evidence: string;
  hypothesis: string;
  implication: string;
  confidence: 'High' | 'Medium' | 'Low';
  impact: 'High' | 'Medium' | 'Low';
  recommendation: string;
  effort: 'High' | 'Medium' | 'Low';
  owner: string;
  kpiToTrack: string;
}

export interface ArtifactRecommendationRow {
  priority: string;
  action: string;
  rationale: string;
  effort: 'High' | 'Medium' | 'Low';
  impact: 'High' | 'Medium' | 'Low';
  owner: string;
  kpiToTrack: string;
}

export interface AnalysisReportArtifact {
  generatedAtIso: string;
  generatedDate: string;
  toolName: string;
  toolVersion: string;
  confidentiality: string;
  workbookFileName: string;
  sheetName: string;
  sha256: string;
  periodCovered: string;
  currency: CountryCurrencyOption;
  activeFiltersSummary: string;
  domain: string;
  domainKey: ReturnType<typeof generateFileDescription>['domainKey'];
  rowRepresents: string;
  reportAudience: string;
  businessQuestions: string[];
  hasRevenueColumn: boolean;
  reconciliation: RowReconciliation;
  rowCountOriginal: number;
  rowCountClean: number;
  rowCountRemoved: number;
  columnCount: number;
  overallQualityScore: number;
  qualityFormula: string;
  qualitySubScores: ArtifactQualitySubScore[];
  duplicateRowsCount: number;
  constantColumns: string[];
  unreliableColumns: string[];
  fixedIssuesCount: number;
  openIssuesCount: number;
  scorecards: ReturnType<typeof computeColumnQualityScorecards>;
  kpis: ArtifactKpiRow[];
  dictionary: ArtifactDictionaryRow[];
  numericStats: ArtifactNumericStatRow[];
  categoricalStats: ArtifactCategoricalStatRow[];
  distributions: ArtifactDistributionBlock[];
  correlationColumns: string[];
  pearsonMatrix: (number | null)[][];
  spearmanMatrix: (number | null)[][];
  topCorrelationPairs: ArtifactCorrelationPair[];
  segments: ArtifactSegmentRow[];
  outliers: ArtifactOutlierRow[];
  outlierMethodSummary: string;
  growthSeries: GrowthPoint[];
  forecastSeries: ReturnType<typeof computeForecastSeries>;
  trendNotApplicableReason: string | null;
  findings: ArtifactFindingRow[];
  recommendations: ArtifactRecommendationRow[];
  risksAndLimitations: { category: string; detail: string }[];
  glossary: { term: string; definition: string; formula: string }[];
  finalChecks: FinalCheckItem[];
  executiveStatements: string[];
  rawSampleHeaders: string[];
  rawSampleRows: string[][];
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeRankArray(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) j++;
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[indexed[k].i] = avgRank;
    i = j + 1;
  }
  return ranks;
}

function pearsonFromArrays(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3 || n !== ys.length) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const mx = sumX / n;
  const my = sumY / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - mx;
    const b = ys[i] - my;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  if (den === 0) return null;
  return num / den;
}

function detectPiiLabel(name: string, type: ColumnProfile['type']): string {
  if (type === 'email' || /email|e-mail/i.test(name)) return 'Yes — Email';
  if (type === 'phone' || /phone|mobile|tel|whatsapp/i.test(name)) return 'Yes — Phone';
  if (/ssn|social\s*sec|passport|national.?id|tin|tax.?id|iban|card.?num/i.test(name)) return 'Yes — Sensitive ID';
  if (/address|street|zip|postal|dob|birth|full.?name|first.?name|last.?name|customer.?name|student.?name|employee.?name/i.test(name)) {
    return 'Review — Personal identifier';
  }
  return 'No';
}

function inferStrength(r: number): ArtifactCorrelationPair['strength'] {
  const a = Math.abs(r);
  if (a >= 0.7) return 'Strong';
  if (a >= 0.4) return 'Moderate';
  if (a >= 0.2) return 'Weak';
  return 'Negligible';
}

function inferOwnerFromAction(text: string): string {
  if (/quality|blank|missing|duplicate|format|date|outlier|clean/i.test(text)) return 'Data Steward / Ops';
  if (/revenue|sales|margin|pricing|customer|cohort|retention/i.test(text)) return 'Commercial Lead';
  if (/salary|placement|student|hr|hire|staff|agent|call/i.test(text)) return 'Operations Manager';
  return 'Analytics Lead';
}

function inferKpiFromAction(text: string, fallback: string): string {
  if (/duplicate/i.test(text)) return 'Duplicate Row Rate (%)';
  if (/blank|missing/i.test(text)) return 'Completeness Score (/100)';
  if (/outlier|anomaly/i.test(text)) return 'Outlier Rate (%)';
  if (/revenue|sales/i.test(text)) return 'Total Revenue';
  if (/date|trend|period/i.test(text)) return 'Period-over-Period Growth (%)';
  return fallback;
}

export interface BuildArtifactInput {
  workbook: WorkbookSource;
  sheetName: string;
  headers: string[];
  originalRows: DataRowRecord[];
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  issues: DataIssue[];
  changeLog: ChangeLogEntry[];
  profiles: ColumnProfile[];
  health: HealthScoreBreakdown;
  reconciliation: RowReconciliation;
  insights: TraceableInsight[];
  activeFiltersSummary: string;
  domainKpis?: DomainKpiCard[];
  businessContextOverride?: BusinessContextOverride;
  countryCode?: string;
}

export function buildAnalysisReportArtifact(input: BuildArtifactInput): AnalysisReportArtifact {
  const generatedAtIso = new Date().toISOString();
  const generatedDate = generatedAtIso.slice(0, 10);
  const currency = getCountryCurrency(input.countryCode ?? input.workbook.countryCode);
  const desc = generateFileDescription(
    input.workbook,
    input.headers,
    input.cleanRows,
    input.profiles,
    input.issues,
    input.businessContextOverride,
  );
  const executive = generateExecutiveAdvice(
    input.cleanRows,
    input.profiles,
    input.issues,
    input.health.score,
    input.reconciliation.balanced,
  );
  const domainKpis =
    input.domainKpis && input.domainKpis.length > 0
      ? input.domainKpis
      : computeDomainKpis(input.cleanRows, input.profiles, desc.domainKey, currency);
  const scorecards = computeColumnQualityScorecards(input.headers, input.cleanRows, input.profiles, input.issues);

  const rowCountClean = input.cleanRows.length;
  const rowCountOriginal = input.originalRows.length;
  const rowCountRemoved = input.excludedRows.length;
  const totalCellsClean = Math.max(1, rowCountClean * Math.max(1, input.headers.length));

  // Column dictionary + missingness + constant detection
  const dictionary: ArtifactDictionaryRow[] = [];
  const unreliableColumns: string[] = [];
  const constantColumns: string[] = [];
  let minDateIso: string | null = null;
  let maxDateIso: string | null = null;

  input.profiles.forEach((p, idx) => {
    const counts = new Map<string, number>();
    let nonNull = 0;
    let example = '';
    const numValues: number[] = [];

    for (let r = 0; r < rowCountClean; r++) {
      const raw = (input.cleanRows[r].values[p.name] ?? '').trim();
      if (!isMissingValue(raw)) {
        nonNull++;
        if (!example) example = raw.slice(0, 60);
        if (counts.size < 200 || counts.has(raw)) {
          counts.set(raw, (counts.get(raw) ?? 0) + 1);
        }
        if (p.type === 'number' || p.type === 'currency' || p.role === 'measure' || p.role === 'score' || p.role === 'year') {
          const n = parseNumericValue(raw);
          if (n !== null) numValues.push(n);
        } else if (p.type === 'date') {
          const d = parseDateInfo(raw);
          if (d.valid && d.iso) {
            if (!minDateIso || d.iso < minDateIso) minDateIso = d.iso;
            if (!maxDateIso || d.iso > maxDateIso) maxDateIso = d.iso;
          }
        }
      }
    }

    const missing = Math.max(0, rowCountClean - nonNull);
    const nonNullPct = rowCountClean > 0 ? round2((nonNull / rowCountClean) * 100) : 0;
    const missingPct = rowCountClean > 0 ? round2((missing / rowCountClean) * 100) : 0;
    const unreliable = missingPct > 20;
    const isConstant = p.uniqueCount <= 1 && nonNull > 0;
    if (unreliable) unreliableColumns.push(p.name);
    if (isConstant) constantColumns.push(p.name);

    const top3 = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([v, c]) => `${v.slice(0, 24)} (${c})`)
      .join('; ');

    let minStr = '—';
    let maxStr = '—';
    if (numValues.length > 0) {
      let lo = numValues[0];
      let hi = numValues[0];
      for (let i = 1; i < numValues.length; i++) {
        if (numValues[i] < lo) lo = numValues[i];
        if (numValues[i] > hi) hi = numValues[i];
      }
      minStr = String(round2(lo));
      maxStr = String(round2(hi));
    } else if (p.type === 'date' && minDateIso && maxDateIso) {
      minStr = minDateIso;
      maxStr = maxDateIso;
    }

    const roleMeta = desc.columnRolesSummary.find((c) => c.column === p.name);
    const notesParts: string[] = [];
    if (unreliable) notesParts.push(`UNRELIABLE (>20% missing: ${missingPct}%)`);
    if (isConstant) notesParts.push('Constant column (no variance)');
    if (!isAdditiveMeasureRole(p) && (p.type === 'number' || p.role === 'score' || p.role === 'year')) {
      notesParts.push(`Non-additive ${p.role} — SUM blocked`);
    }

    dictionary.push({
      column: p.name,
      sheet: input.sheetName,
      position: idx + 1,
      inferredType: p.type,
      role: p.role,
      businessMeaning: roleMeta?.note ?? `${p.type} field (${p.role})`,
      nonNullCount: nonNull,
      nonNullPct,
      missingCount: missing,
      missingPct,
      unreliable,
      distinctCount: p.uniqueCount,
      isConstant,
      min: minStr,
      max: maxStr,
      top3Values: top3 || '—',
      example: example || '—',
      piiFlag: detectPiiLabel(p.name, p.type),
      isAdditive: isAdditiveMeasureRole(p),
      notes: notesParts.join(' · ') || 'OK',
    });
  });

  const periodCovered =
    minDateIso && maxDateIso
      ? `${minDateIso} to ${maxDateIso}`
      : 'Not applicable — no valid date column detected';

  // Data quality 5 sub-scores
  const totalMissing = dictionary.reduce((s, d) => s + d.missingCount, 0);
  const completenessScore = Math.max(0, Math.min(100, round2(100 - (totalMissing / totalCellsClean) * 100)));
  const duplicateRowsCount = input.issues.filter((i) => i.category === 'duplicate').length;
  const uniquenessScore = Math.max(0, Math.min(100, round2(rowCountOriginal > 0 ? 100 - (duplicateRowsCount / rowCountOriginal) * 100 : 100)));
  const invalidIssuesCount = input.issues.filter((i) => i.category === 'invalid').length;
  const validityScore = Math.max(0, Math.min(100, round2(100 - (invalidIssuesCount / totalCellsClean) * 100 * 3)));
  const consistencyIssuesCount = input.issues.filter((i) => i.category === 'inconsistent').length;
  const consistencyScore = Math.max(0, Math.min(100, round2(100 - (consistencyIssuesCount / totalCellsClean) * 100 * 2)));
  const hasDates = Boolean(minDateIso && maxDateIso);
  const invalidDateIssues = input.issues.filter((i) => i.category === 'invalid' && /date/i.test(`${i.rule} ${i.explanation}`)).length;
  const timelinessScore = hasDates
    ? Math.max(0, Math.min(100, round2(100 - (invalidDateIssues / Math.max(1, rowCountClean)) * 100)))
    : 100;

  const qualitySubScores: ArtifactQualitySubScore[] = [
    {
      dimension: 'Completeness',
      score: completenessScore,
      weight: 0.3,
      notes: `${totalMissing.toLocaleString()} blank cells across ${totalCellsClean.toLocaleString()} cells (${unreliableColumns.length} column(s) >20% missing).`,
    },
    {
      dimension: 'Uniqueness',
      score: uniquenessScore,
      weight: 0.2,
      notes: `${duplicateRowsCount.toLocaleString()} duplicate row flag(s) detected against ${rowCountOriginal.toLocaleString()} original rows.`,
    },
    {
      dimension: 'Validity',
      score: validityScore,
      weight: 0.25,
      notes: `${invalidIssuesCount.toLocaleString()} invalid/error/formula/type issue(s) flagged.`,
    },
    {
      dimension: 'Consistency',
      score: consistencyScore,
      weight: 0.15,
      notes: `${consistencyIssuesCount.toLocaleString()} formatting/casing/whitespace/wrong-column/multi-value issue(s).`,
    },
    {
      dimension: 'Timeliness',
      score: timelinessScore,
      weight: 0.1,
      notes: hasDates ? `Date span covered: ${periodCovered}.` : 'Not applicable — no valid date column (neutral 100 weight).',
    },
  ];

  // Full Descriptive Statistics (Numeric — capped at 25 columns for performance & readability)
  const numericProfiles = input.profiles
    .filter((p) => p.type === 'number' || p.type === 'currency' || p.role === 'measure' || p.role === 'score' || p.role === 'year')
    .slice(0, 25);

  const numericStats: ArtifactNumericStatRow[] = [];
  const distributions: ArtifactDistributionBlock[] = [];
  const numericColumnVectors = new Map<string, Map<number, number>>();
  const outliers: ArtifactOutlierRow[] = [];

  for (const p of numericProfiles) {
    const vals: number[] = [];
    const rowValueMap = new Map<number, number>();
    const freqMap = new Map<number, number>();

    for (let r = 0; r < rowCountClean; r++) {
      const rec = input.cleanRows[r];
      const raw = (rec.values[p.name] ?? '').trim();
      if (isMissingValue(raw)) continue;
      const n = parseNumericValue(raw);
      if (n !== null && Number.isFinite(n)) {
        vals.push(n);
        rowValueMap.set(r, n);
        if (freqMap.size < 500 || freqMap.has(n)) {
          freqMap.set(n, (freqMap.get(n) ?? 0) + 1);
        }
      }
    }
    numericColumnVectors.set(p.name, rowValueMap);

    const n = vals.length;
    if (n === 0) continue;

    const sorted = [...vals].sort((a, b) => a - b);
    const sumRaw = sorted.reduce((a, b) => a + b, 0);
    const mean = sumRaw / n;
    const median = quantile(sorted, 0.5);
    const p5 = quantile(sorted, 0.05);
    const p25 = quantile(sorted, 0.25);
    const p50 = median;
    const p75 = quantile(sorted, 0.75);
    const p95 = quantile(sorted, 0.95);
    const min = sorted[0];
    const max = sorted[n - 1];
    const iqr = p75 - p25;

    let m2 = 0;
    let m3 = 0;
    let m4 = 0;
    for (let i = 0; i < n; i++) {
      const d = sorted[i] - mean;
      const d2 = d * d;
      m2 += d2;
      m3 += d2 * d;
      m4 += d2 * d2;
    }
    const variance = n > 1 ? m2 / (n - 1) : 0;
    const std = Math.sqrt(variance);
    const skew = std > 0 && n >= 3 ? (n / ((n - 1) * (n - 2))) * (m3 / (std ** 3)) : 0;
    const kurtosis =
      std > 0 && n >= 4
        ? ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * (m4 / (std ** 4)) -
          (3 * (n - 1) ** 2) / ((n - 2) * (n - 3))
        : 0;
    const cv = mean !== 0 ? round2((std / Math.abs(mean)) * 100) : null;

    let modeStr = '—';
    let bestModeCount = 1;
    for (const [val, cnt] of freqMap.entries()) {
      if (cnt > bestModeCount) {
        bestModeCount = cnt;
        modeStr = String(round2(val));
      }
    }

    const additive = isAdditiveMeasureRole(p);
    numericStats.push({
      column: p.name,
      role: p.role,
      isAdditive: additive,
      n,
      missing: Math.max(0, rowCountClean - n),
      sum: additive ? round2(sumRaw) : null,
      mean: round2(mean),
      median: round2(median),
      mode: modeStr,
      std: round2(std),
      variance: round2(variance),
      min: round2(min),
      p5: round2(p5),
      p25: round2(p25),
      p50: round2(p50),
      p75: round2(p75),
      p95: round2(p95),
      max: round2(max),
      iqr: round2(iqr),
      skew: round4(skew),
      kurtosis: round4(kurtosis),
      cv,
    });

    // Histogram distribution (up to 10 numeric columns)
    if (distributions.filter((d) => d.kind === 'numeric').length < 10) {
      const adv = computeAdvancedStats(input.cleanRows, p.name);
      if (adv && adv.histogram.length > 0) {
        let cum = 0;
        distributions.push({
          column: p.name,
          kind: 'numeric',
          bins: adv.histogram.map((b) => {
            const pct = n > 0 ? round2((b.count / n) * 100) : 0;
            cum = Math.min(100, round2(cum + pct));
            return {
              label: b.label,
              binLo: String(round2(b.min)),
              binHi: String(round2(b.max)),
              count: b.count,
              pct,
              cumPct: cum,
            };
          }),
        });
      }
    }

    // Outlier detection (strictly on measures and scores — never IDs/years)
    if ((p.role === 'measure' || p.role === 'score') && n >= 4 && (iqr > 0 || std > 0)) {
      const loFence = p25 - 1.5 * iqr;
      const hiFence = p75 + 1.5 * iqr;
      const colOutliers: ArtifactOutlierRow[] = [];
      for (const [rIdx, val] of rowValueMap.entries()) {
        const z = std > 0 ? (val - mean) / std : 0;
        const iqrFlag = iqr > 0 && (val < loFence || val > hiFence);
        const zFlag = Math.abs(z) > 3;
        if (iqrFlag || zFlag) {
          const rec = input.cleanRows[rIdx];
          colOutliers.push({
            column: p.name,
            method: iqrFlag && zFlag ? 'IQR + z-score' : iqrFlag ? 'Tukey 1.5×IQR' : 'z-score (|z|>3)',
            threshold: iqrFlag ? `[${round2(loFence)}, ${round2(hiFence)}]` : '|z| > 3',
            rowId: rec.rowId,
            originalRowNumber: rec.originalRowNumber,
            value: round2(val),
            score: round2(Math.abs(z)),
            decision: 'Flag',
            reason:
              iqrFlag && val > hiFence
                ? `Above upper IQR fence (${round2(hiFence)})`
                : iqrFlag
                  ? `Below lower IQR fence (${round2(loFence)})`
                  : `Extreme z-score (${round2(z)})`,
          });
        }
      }
      colOutliers
        .sort((a, b) => b.score - a.score)
        .slice(0, 40)
        .forEach((o) => outliers.push(o));
    }
  }

  // Categorical stats & distributions
  const categoricalProfiles = input.profiles
    .filter((p) => p.type === 'text' && p.role !== 'id' && p.uniqueCount >= 1 && p.uniqueCount <= 50)
    .slice(0, 12);

  const categoricalStats: ArtifactCategoricalStatRow[] = [];
  for (const p of categoricalProfiles) {
    const counts = new Map<string, number>();
    let nonNull = 0;
    for (let r = 0; r < rowCountClean; r++) {
      const raw = (input.cleanRows[r].values[p.name] ?? '').trim();
      if (!isMissingValue(raw)) {
        nonNull++;
        counts.set(raw, (counts.get(raw) ?? 0) + 1);
      }
    }
    if (nonNull === 0) continue;
    const sortedEntries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    let entropy = 0;
    for (const [, c] of sortedEntries) {
      const prob = c / nonNull;
      if (prob > 0) entropy -= prob * Math.log2(prob);
    }
    let cum = 0;
    const topValues = sortedEntries.slice(0, 10).map(([val, c]) => {
      const pct = round2((c / nonNull) * 100);
      cum = Math.min(100, round2(cum + pct));
      return { value: val, count: c, pct, cumPct: cum };
    });
    categoricalStats.push({
      column: p.name,
      nonNull,
      missing: Math.max(0, rowCountClean - nonNull),
      cardinality: sortedEntries.length,
      entropy: round4(entropy),
      topValues,
    });
    if (distributions.filter((d) => d.kind === 'categorical').length < 6) {
      distributions.push({
        column: p.name,
        kind: 'categorical',
        bins: topValues.map((tv) => ({
          label: tv.value,
          binLo: tv.value,
          binHi: tv.value,
          count: tv.count,
          pct: tv.pct,
          cumPct: tv.cumPct,
        })),
      });
    }
  }

  // Correlations: Pearson & Spearman matrices (capped at 10 numeric/score cols)
  const corrCols = numericStats
    .filter((s) => s.role === 'measure' || s.role === 'score' || (s.role !== 'id' && s.role !== 'year' && s.n >= 3))
    .slice(0, 10)
    .map((s) => s.column);

  const pearsonMatrix: (number | null)[][] = corrCols.map(() => corrCols.map(() => null));
  const spearmanMatrix: (number | null)[][] = corrCols.map(() => corrCols.map(() => null));
  const topCorrelationPairs: ArtifactCorrelationPair[] = [];

  for (let i = 0; i < corrCols.length; i++) {
    pearsonMatrix[i][i] = 1;
    spearmanMatrix[i][i] = 1;
    const vecA = numericColumnVectors.get(corrCols[i]);
    if (!vecA) continue;
    for (let j = i + 1; j < corrCols.length; j++) {
      const vecB = numericColumnVectors.get(corrCols[j]);
      if (!vecB) continue;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [rIdx, va] of vecA.entries()) {
        const vb = vecB.get(rIdx);
        if (vb !== undefined) {
          xs.push(va);
          ys.push(vb);
        }
      }
      if (xs.length >= 3) {
        const pRes = computeCorrelation(input.cleanRows, corrCols[i], corrCols[j]);
        const pVal = pRes.r !== null ? round4(pRes.r) : null;
        const sValRaw = pearsonFromArrays(computeRankArray(xs), computeRankArray(ys));
        const sVal = sValRaw !== null ? round4(sValRaw) : null;
        pearsonMatrix[i][j] = pVal;
        pearsonMatrix[j][i] = pVal;
        spearmanMatrix[i][j] = sVal;
        spearmanMatrix[j][i] = sVal;
        if (pVal !== null) {
          topCorrelationPairs.push({
            colA: corrCols[i],
            colB: corrCols[j],
            pearson: pVal,
            spearman: sVal ?? pVal,
            n: xs.length,
            strength: inferStrength(pVal),
            multicollinear: Math.abs(pVal) > 0.8,
          });
        }
      }
    }
  }
  topCorrelationPairs.sort((a, b) => Math.abs(b.pearson) - Math.abs(a.pearson));

  // Segments / Group Analysis (flat pivot-ready blocks)
  const segments: ArtifactSegmentRow[] = [];
  const primaryMetricProfile =
    input.profiles.find((p) => (p.role === 'measure' && isAdditiveMeasureRole(p)) || p.type === 'currency') ??
    input.profiles.find((p) => p.role === 'score');
  const segmentDims = categoricalProfiles.slice(0, 3);
  if (primaryMetricProfile && segmentDims.length > 0) {
    const metricAdditive = isAdditiveMeasureRole(primaryMetricProfile);
    for (const dim of segmentDims) {
      const grp = computeGroupBy(input.cleanRows, dim.name, primaryMetricProfile.name, {
        metric: metricAdditive ? 'sum' : 'avg',
      });
      grp.slice(0, 12).forEach((g) => {
        const summaryForGroup = rowCountClean > 0 ? round2((g.count / rowCountClean) * 100) : 0;
        segments.push({
          dimension: dim.name,
          segment: g.group,
          count: g.count,
          pctOfTotal: summaryForGroup,
          metric: primaryMetricProfile.name,
          mean: Number.isFinite(g.average) ? round2(g.average) : null,
          sum: metricAdditive && Number.isFinite(g.sum) ? round2(g.sum) : null,
          median: null,
        });
      });
    }
  }

  // Time trend & forecast
  const dateProfile = input.profiles.find((p) => p.type === 'date');
  const growthSeries =
    dateProfile && primaryMetricProfile
      ? computeMonthlyGrowth(
          input.cleanRows,
          dateProfile.name,
          primaryMetricProfile.name,
          isAdditiveMeasureRole(primaryMetricProfile) ? 'sum' : 'avg',
        )
      : [];
  const forecastSeries = growthSeries.length >= 2 ? computeForecastSeries(growthSeries, 3) : [];
  const trendNotApplicableReason = !dateProfile
    ? 'Not applicable — no valid date column found in this dataset.'
    : !primaryMetricProfile
      ? 'Not applicable — no numeric measure or score column available for trend aggregation.'
      : growthSeries.length < 2
        ? `Not applicable — only ${growthSeries.length} monthly period(s) detected; at least 2 periods are required for trend & forecast.`
        : null;

  // Build standardized KPI rows (4-8 KPIs)
  const kpis: ArtifactKpiRow[] = domainKpis.slice(0, 8).map((k) => {
    const isQuality = /health|quality|score|completeness/i.test(k.title);
    const numParsed = parseNumericValue(k.value);
    const rag: ArtifactKpiRow['rag'] = isQuality
      ? (input.health.score >= 85 ? 'GREEN' : input.health.score >= 65 ? 'AMBER' : 'RED')
      : k.recordCount === 0
        ? 'RED'
        : k.recordCount < k.totalRows * 0.8
          ? 'AMBER'
          : 'GREEN';
    return {
      kpi: k.title,
      value: k.value,
      numericValue: numParsed,
      unit: /%/.test(k.value) ? '%' : currency.currencyCode || 'Units',
      benchmark: isQuality ? '85 / 100' : 'Dataset baseline',
      delta: isQuality ? `${input.health.score - 85 >= 0 ? '+' : ''}${input.health.score - 85}` : `${k.recordCount.toLocaleString()} of ${k.totalRows.toLocaleString()}`,
      deltaPct: k.totalRows > 0 ? `${round2((k.recordCount / k.totalRows) * 100)}%` : '0%',
      direction: rag === 'GREEN' ? 'Up' : rag === 'RED' ? 'Down' : 'Neutral',
      rag,
      target: isQuality ? '>= 85 / 100' : 'Monitor & maintain coverage',
      definition: k.definition,
      source: 'Cleaned_Data',
      recordCount: k.recordCount,
      totalRows: k.totalRows,
    };
  });

  // Ensure Row Reconciliation KPI is present
  kpis.push({
    kpi: 'Row Reconciliation',
    value: input.reconciliation.balanced ? 'Balanced' : 'Check Variance',
    numericValue: input.reconciliation.inputRows,
    unit: 'Rows',
    benchmark: `${rowCountOriginal.toLocaleString()} input rows`,
    delta: `${rowCountClean.toLocaleString()} clean + ${rowCountRemoved.toLocaleString()} removed`,
    deltaPct: rowCountOriginal > 0 ? `${round2(((rowCountClean + rowCountRemoved) / rowCountOriginal) * 100)}%` : '100%',
    direction: input.reconciliation.balanced ? 'Up' : 'Down',
    rag: input.reconciliation.balanced ? 'GREEN' : 'RED',
    target: '100% accounted (zero lost rows)',
    definition: 'Verifies Original Rows = Clean Rows + Removed Rows.',
    source: 'Clean Data + Removed_Rows',
    recordCount: rowCountClean + rowCountRemoved,
    totalRows: rowCountOriginal,
  });

  // Findings (tied 1:1 between Excel Findings sheet & PDF Key Findings)
  const findings: ArtifactFindingRow[] = [];
  executive.statements.forEach((stmt, idx) => {
    const matchingAdv = executive.advice[idx];
    const matchingPlan = executive.actionPlan[idx];
    findings.push({
      index: idx + 1,
      finding: matchingAdv?.heading ?? `Key Finding ${idx + 1}`,
      evidence: stmt,
      hypothesis: `Hypothesis — observed pattern may reflect underlying operational, seasonal, or recording factors; correlation does not prove causation.`,
      implication: matchingPlan?.expectedImpact ?? 'Impacts analytical accuracy and decision confidence.',
      confidence: unreliableColumns.length > 0 && idx === 0 ? 'Medium' : 'High',
      impact: /high|critical|p1/i.test(matchingPlan?.priority ?? '') ? 'High' : idx < 2 ? 'High' : 'Medium',
      recommendation: matchingPlan?.action ?? matchingAdv?.detail ?? 'Review data quality flags and monitor this metric.',
      effort: idx === 0 ? 'Low' : 'Medium',
      owner: inferOwnerFromAction(matchingPlan?.action ?? stmt),
      kpiToTrack: inferKpiFromAction(stmt, kpis[0]?.kpi ?? 'Health Score'),
    });
  });

  if (topCorrelationPairs.length > 0 && findings.length < 6) {
    const top = topCorrelationPairs[0];
    findings.push({
      index: findings.length + 1,
      finding: `${top.strength} ${top.pearson >= 0 ? 'positive' : 'negative'} correlation: ${top.colA} vs ${top.colB}`,
      evidence: `Pearson r = ${top.pearson}, Spearman ρ = ${top.spearman} (n = ${top.n.toLocaleString()} pairs)${top.multicollinear ? ' — MULTICOLLINEAR (|r| > 0.8)' : ''}.`,
      hypothesis: `Hypothesis — these two variables move together in this sample, which may stem from a shared driver or formula link (correlation ≠ causation).`,
      implication: top.multicollinear
        ? 'Avoid using both columns simultaneously in linear regression without regularization.'
        : 'Useful candidate relationship for further segmentation or modeling.',
      confidence: top.n >= 30 ? 'High' : 'Medium',
      impact: top.multicollinear ? 'High' : 'Medium',
      recommendation: top.multicollinear
        ? `Check whether ${top.colA} and ${top.colB} measure the same quantity; retain one for modeling.`
        : `Segment ${top.colA} vs ${top.colB} across key categories before acting.`,
      effort: 'Low',
      owner: 'Analytics Lead',
      kpiToTrack: `Pairwise correlation (${top.colA} / ${top.colB})`,
    });
  }

  const recommendations: ArtifactRecommendationRow[] = executive.actionPlan.map((p, i) => ({
    priority: p.priority,
    action: p.action,
    rationale: executive.advice[i]?.detail ?? p.expectedImpact,
    effort: /p1|immediate/i.test(p.priority) ? 'Low' : 'Medium',
    impact: /p1|high|critical/i.test(p.priority) ? 'High' : 'Medium',
    owner: inferOwnerFromAction(p.action),
    kpiToTrack: inferKpiFromAction(p.action, kpis[0]?.kpi ?? 'Health Score'),
  }));

  const risksAndLimitations: { category: string; detail: string }[] = [
    {
      category: 'Correlation ≠ Causation',
      detail: 'All correlations and group comparisons measure statistical association in the provided sample only. Controlled tests or domain verification are required before claiming causality.',
    },
    {
      category: 'Missingness & Unreliable Columns',
      detail:
        unreliableColumns.length > 0
          ? `${unreliableColumns.length} column(s) exceed 20% missing values and are flagged UNRELIABLE: ${unreliableColumns.join(', ')}. Values are never fabricated.`
          : 'No column exceeds the 20% missingness threshold. Minor blanks remain flagged transparently without silent imputation.',
    },
    {
      category: 'Sampling & Representativeness',
      detail: `Results apply strictly to the ${rowCountClean.toLocaleString()} cleaned record(s) from "${input.sheetName}" (${input.activeFiltersSummary}). Verify whether external populations or excluded periods differ.`,
    },
    {
      category: 'Data Freshness & Period',
      detail: hasDates
        ? `Observed date range: ${periodCovered}. Verify whether recent periods are still incomplete before drawing trend conclusions.`
        : 'No valid date column was detected; temporal freshness and seasonality cannot be verified.',
    },
    {
      category: 'Placeholder & Non-Additive Guard',
      detail: 'IDs, years, ages, and scores are blocked from SUM aggregation. Placeholder zeros on compensation/salary fields are flagged separately as Not Applicable (N/A).',
    },
  ];

  const glossary: { term: string; definition: string; formula: string }[] = [
    { term: 'Health Score', definition: 'Weighted composite data quality score from 0 to 100.', formula: input.health.formula },
    { term: 'Completeness', definition: 'Percentage of non-blank cells across the cleaned dataset.', formula: '(1 - BlankCells / TotalCells) * 100' },
    { term: 'IQR (Interquartile Range)', definition: 'Spread of the middle 50% of values.', formula: 'Q3 - Q1' },
    { term: 'Tukey Outlier Fence', definition: 'Standard non-parametric rule for flagging unusual values.', formula: '[Q1 - 1.5*IQR, Q3 + 1.5*IQR]' },
    { term: 'z-score', definition: 'Distance from the mean measured in standard deviations.', formula: '(x - Mean) / StdDev' },
    { term: 'Coefficient of Variation (CV)', definition: 'Relative dispersion expressed as a percentage of the mean.', formula: '(StdDev / |Mean|) * 100' },
    { term: 'Pearson r', definition: 'Linear correlation between two numeric columns (-1 to +1).', formula: 'cov(X, Y) / (std(X) * std(Y))' },
    { term: 'Spearman ρ', definition: 'Rank-order monotonic correlation resistant to outliers.', formula: 'Pearson(rank(X), rank(Y))' },
    { term: 'Multicollinearity Flag', definition: 'Flagged when |r| > 0.8 between two predictor columns.', formula: '|r| > 0.8' },
    { term: 'Entropy (bits)', definition: 'Diversity/uncertainty of a categorical column (Shannon entropy).', formula: '-sum(p_i * log2(p_i))' },
    { term: 'Non-Additive Column', definition: 'Identifiers, years, ages, and scores that must never be summed.', formula: 'Mean / Median / Min / Max only' },
    { term: 'Row Reconciliation', definition: 'Zero-loss accounting confirming every original row is retained.', formula: 'Original = Clean + Removed' },
  ];

  const { checks: finalChecks } = evaluateFinalChecks({
    reconciliation: input.reconciliation,
    profiles: input.profiles,
    issues: input.issues,
    cleanRows: input.cleanRows,
    originalRows: input.originalRows,
    hasRevenueColumn: desc.hasRevenueColumn,
    statementsText: executive.statements.join(' '),
    chartsCount: 1,
    kpisCount: kpis.length,
  });

  // Fixed vs Open issue counts
  const fixedIssuesCount = input.changeLog.length;
  const openIssuesCount = input.issues.length;

  // 10-row raw sample (for PDF appendix)
  const rawSampleHeaders = input.headers.slice(0, 8);
  const rawSampleRows = input.originalRows.slice(0, 10).map((r) =>
    rawSampleHeaders.map((h) => String(r.values[h] ?? '').slice(0, 28)),
  );

  // Keep reference to computeColumnSummary for additive note check consistency
  void computeColumnSummary;

  return {
    generatedAtIso,
    generatedDate,
    toolName: 'Data Health Analytics Platform',
    toolVersion: '2.0',
    confidentiality: 'CONFIDENTIAL — INTERNAL ANALYTICS USE',
    workbookFileName: input.workbook.fileName,
    sheetName: input.sheetName,
    sha256: input.workbook.sha256,
    periodCovered,
    currency,
    activeFiltersSummary: input.activeFiltersSummary,
    domain: desc.detectedDomain,
    domainKey: desc.domainKey,
    rowRepresents: desc.rowRepresents,
    reportAudience: desc.reportAudience,
    businessQuestions: desc.businessQuestions,
    hasRevenueColumn: desc.hasRevenueColumn,
    reconciliation: input.reconciliation,
    rowCountOriginal,
    rowCountClean,
    rowCountRemoved,
    columnCount: input.headers.length,
    overallQualityScore: input.health.score,
    qualityFormula: input.health.formula,
    qualitySubScores,
    duplicateRowsCount,
    constantColumns,
    unreliableColumns,
    fixedIssuesCount,
    openIssuesCount,
    scorecards,
    kpis,
    dictionary,
    numericStats,
    categoricalStats,
    distributions,
    correlationColumns: corrCols,
    pearsonMatrix,
    spearmanMatrix,
    topCorrelationPairs,
    segments,
    outliers,
    outlierMethodSummary: 'Tukey 1.5×IQR and standardized z-score (|z| > 3), applied strictly to numeric measures and scores.',
    growthSeries,
    forecastSeries,
    trendNotApplicableReason,
    findings,
    recommendations,
    risksAndLimitations,
    glossary,
    finalChecks,
    executiveStatements: executive.statements,
    rawSampleHeaders,
    rawSampleRows,
  };
}
