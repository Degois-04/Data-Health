import { ColumnProfile, DataRowRecord } from '../types/data';
import { computeCorrelation, computeGroupBy, GrowthPoint } from './analysisEngine';
import {
  getCachedAdvancedStats,
  getCachedNumericColumn,
  getSortedNumericValues,
  setCachedAdvancedStats,
} from './columnCache';
import { sanitizeTextCellForExport } from './formulaSafety';

export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
}

export interface AdvancedColumnStats {
  column: string;
  count: number;
  mean: number;
  median: number;
  stdDev: number;
  variance: number;
  q1: number;
  q3: number;
  iqr: number;
  min: number;
  max: number;
  skewness: number;
  distributionShape: 'Symmetric' | 'Right-skewed' | 'Left-skewed';
  outlierCount: number;
  histogram: HistogramBin[];
}

export interface LinearRegressionResult {
  slope: number | null;
  intercept: number | null;
  rSquared: number | null;
  equation: string;
  n: number;
}

export interface ForecastPoint {
  period: string;
  actual: number | null;
  forecast: number | null;
}

export interface MultiToolInput {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: DataRowRecord[];
  profiles: ColumnProfile[];
}

export interface MlReadinessPlan {
  readinessScore: number;
  readinessLabel: 'Ready for ML' | 'Nearly ready (1-2 tweaks)' | 'Needs more clean rows';
  problemType: 'Predict a number (Regression)' | 'Predict a category (Classification)' | 'Group similar records (Clustering)';
  targetColumn: string | null;
  numericFeatures: string[];
  categoricalFeatures: string[];
  excludedColumns: string[];
  trainRows: number;
  testRows: number;
  stepsSummary: string[];
}

export function buildMlReadinessPlan(input: MultiToolInput, targetOverride?: string): MlReadinessPlan {
  const numericCols = input.profiles
    .filter((p) => !p.isProtectedText && (p.type === 'number' || p.type === 'currency'))
    .map((p) => p.name);
  const categoricalCols = input.profiles
    .filter((p) => !p.isProtectedText && p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 30)
    .map((p) => p.name);
  const excludedCols = input.profiles
    .filter((p) => p.isProtectedText || p.type === 'id' || p.type === 'email' || p.type === 'phone' || (p.type === 'text' && p.uniqueCount > 30))
    .map((p) => p.name);

  const chosenTarget =
    targetOverride && input.headers.includes(targetOverride)
      ? targetOverride
      : numericCols.find((c) => /revenue|sales|profit|salary|price|score|rating|amount|total|duration/i.test(c)) ??
        numericCols[0] ??
        categoricalCols[0] ??
        null;

  const targetProfile = input.profiles.find((p) => p.name === chosenTarget);
  const isNumTarget = targetProfile ? targetProfile.type === 'number' || targetProfile.type === 'currency' : false;
  const problemType: MlReadinessPlan['problemType'] = !chosenTarget
    ? 'Group similar records (Clustering)'
    : isNumTarget
      ? 'Predict a number (Regression)'
      : 'Predict a category (Classification)';

  const numericFeatures = numericCols.filter((c) => c !== chosenTarget);
  const categoricalFeatures = categoricalCols.filter((c) => c !== chosenTarget);
  const totalFeatures = numericFeatures.length + categoricalFeatures.length;
  const totalRows = input.rows.length;
  const trainRows = Math.round(totalRows * 0.8);
  const testRows = Math.max(0, totalRows - trainRows);

  const avgFilledPct =
    input.profiles.length > 0
      ? input.profiles.reduce((sum, p) => sum + p.filledPct, 0) / input.profiles.length
      : 0;
  let score = 40;
  if (totalRows >= 50) score += 20;
  else if (totalRows >= 20) score += 10;
  if (totalFeatures >= 2) score += 20;
  else if (totalFeatures === 1) score += 10;
  score += Math.round((avgFilledPct / 100) * 20);
  score = Math.min(100, Math.max(15, score));

  const readinessLabel: MlReadinessPlan['readinessLabel'] =
    score >= 80 ? 'Ready for ML' : score >= 55 ? 'Nearly ready (1-2 tweaks)' : 'Needs more clean rows';

  const stepsSummary: string[] = [
    chosenTarget
      ? `Goal picked: predict "${chosenTarget}" using ${totalFeatures} useful input column${totalFeatures === 1 ? '' : 's'}.`
      : 'Goal picked: group similar rows together automatically (no target column chosen).',
    numericFeatures.length > 0
      ? `Number columns (${numericFeatures.join(', ')}): blank spots filled with the middle value and scaled evenly.`
      : 'No extra number input columns needed scaling.',
    categoricalFeatures.length > 0
      ? `Category columns (${categoricalFeatures.join(', ')}): converted into Yes/No switches so models can read them.`
      : 'No category columns needed Yes/No encoding.',
    excludedCols.length > 0
      ? `IDs & private/free-text columns held back (${excludedCols.slice(0, 5).join(', ')}${excludedCols.length > 5 ? ', ...' : ''}) so the model learns real patterns instead of memorizing IDs.`
      : 'No ID or leakage columns needed removal.',
    `Data split cleanly into ${trainRows.toLocaleString()} training rows (80%) and ${testRows.toLocaleString()} test rows (20%) to check real accuracy.`,
  ];

  return {
    readinessScore: score,
    readinessLabel,
    problemType,
    targetColumn: chosenTarget,
    numericFeatures,
    categoricalFeatures,
    excludedColumns: excludedCols,
    trainRows,
    testRows,
    stepsSummary,
  };
}

function quantileTyped(sorted: Float64Array, p: number): number {
  if (sorted.length === 0) return 0;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeAdvancedStats(rows: DataRowRecord[], column: string): AdvancedColumnStats | null {
  const cached = getCachedAdvancedStats<AdvancedColumnStats | null>(rows, column);
  if (cached !== undefined) return cached;

  const sorted = getSortedNumericValues(rows, column);
  const n = sorted.length;
  if (n < 2) {
    setCachedAdvancedStats(rows, column, null);
    return null;
  }

  const numCache = getCachedNumericColumn(rows, column);
  const mean = numCache.sum / n;
  const median = quantileTyped(sorted, 0.5);
  const q1 = quantileTyped(sorted, 0.25);
  const q3 = quantileTyped(sorted, 0.75);
  const iqr = q3 - q1;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  const min = sorted[0];
  const max = sorted[n - 1];
  const binCount = Math.min(8, Math.max(4, Math.ceil(Math.sqrt(n))));
  const span = max - min || 1;
  const step = span / binCount;
  const binCounts = new Int32Array(binCount);

  let sumSq = 0;
  let sumCubed = 0;
  let outlierCount = 0;
  let binIdx = 0;
  let nextEdge = min + step;

  for (let i = 0; i < n; i++) {
    const x = sorted[i];
    const diff = x - mean;
    const diffSq = diff * diff;
    sumSq += diffSq;
    sumCubed += diffSq * diff;
    if (x < lowerFence || x > upperFence) outlierCount++;

    while (binIdx < binCount - 1 && x >= nextEdge) {
      binIdx++;
      nextEdge = min + (binIdx + 1) * step;
    }
    binCounts[binIdx]++;
  }

  const variance = sumSq / (n - 1);
  const stdDev = Math.sqrt(variance);
  const skewness =
    stdDev > 0 && n >= 3
      ? (n / ((n - 1) * (n - 2))) * (sumCubed / (stdDev * stdDev * stdDev))
      : 0;

  const histogram: HistogramBin[] = Array.from({ length: binCount }, (_, i) => {
    const bMin = min + i * step;
    const bMax = i === binCount - 1 ? max : min + (i + 1) * step;
    return {
      label: `${Math.round(bMin * 10) / 10}–${Math.round(bMax * 10) / 10}`,
      min: bMin,
      max: bMax,
      count: binCounts[i],
    };
  });

  const result: AdvancedColumnStats = {
    column,
    count: n,
    mean,
    median,
    stdDev,
    variance,
    q1,
    q3,
    iqr,
    min,
    max,
    skewness,
    distributionShape: skewness > 0.45 ? 'Right-skewed' : skewness < -0.45 ? 'Left-skewed' : 'Symmetric',
    outlierCount,
    histogram,
  };
  setCachedAdvancedStats(rows, column, result);
  return result;
}

export function computeLinearRegression(
  rows: DataRowRecord[],
  colX: string,
  colY: string,
): LinearRegressionResult {
  const corr = computeCorrelation(rows, colX, colY);
  if (corr.includedPairs < 2) {
    return { slope: null, intercept: null, rSquared: null, equation: 'Insufficient numeric pairs', n: corr.includedPairs };
  }
  if (corr.slope === null || corr.slope === undefined || corr.intercept === null || corr.intercept === undefined) {
    return { slope: null, intercept: null, rSquared: null, equation: 'Zero variance in X', n: corr.includedPairs };
  }
  const rSquared = corr.r !== null ? corr.r ** 2 : null;
  const sign = corr.intercept >= 0 ? '+' : '−';
  return {
    slope: corr.slope,
    intercept: corr.intercept,
    rSquared,
    equation: `y = ${corr.slope.toFixed(3)}x ${sign} ${Math.abs(corr.intercept).toFixed(2)}`,
    n: corr.includedPairs,
  };
}

export function computeForecastSeries(growth: GrowthPoint[], periodsAhead = 3): ForecastPoint[] {
  if (growth.length === 0) return [];
  const results: ForecastPoint[] = growth.map((pt) => ({
    period: pt.period,
    actual: pt.value,
    forecast: null,
  }));

  if (growth.length < 2) return results;

  // Ordinary least squares trend over period index 0..n-1
  const n = growth.length;
  const meanX = (n - 1) / 2;
  const meanY = growth.reduce((a, g) => a + g.value, 0) / n;
  let num = 0;
  let den = 0;
  growth.forEach((g, idx) => {
    num += (idx - meanX) * (g.value - meanY);
    den += (idx - meanX) ** 2;
  });
  const slope = den !== 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;

  const last = growth[growth.length - 1].period;
  const [yrStr, moStr] = last.split('-');
  let yr = Number(yrStr) || 2026;
  let mo = Number(moStr) || 1;

  for (let i = 1; i <= periodsAhead; i++) {
    mo++;
    if (mo > 12) {
      mo = 1;
      yr++;
    }
    const nextPeriod = `${yr}-${String(mo).padStart(2, '0')}`;
    const pred = Math.max(0, Math.round((intercept + slope * (n - 1 + i)) * 100) / 100);
    results.push({ period: nextPeriod, actual: null, forecast: pred });
  }
  return results;
}

function pyStr(s: string): string {
  return JSON.stringify(s);
}

function getCoreColumns(input: MultiToolInput) {
  const numericCols = input.profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);
  const textCols = input.profiles.filter((p) => p.type === 'text' && p.uniqueCount >= 2 && p.uniqueCount <= 25).map((p) => p.name);
  const dateCol = input.profiles.find((p) => p.type === 'date')?.name ?? null;
  const protectedCols = input.profiles.filter((p) => p.isProtectedText).map((p) => p.name);
  const primaryNum = numericCols.find((c) => /revenue|sales|total|amount|handle|salary|cost/i.test(c)) ?? numericCols[0] ?? null;
  const secondaryNum = numericCols.find((c) => c !== primaryNum) ?? null;
  const primaryCat = textCols.find((c) => /department|region|category|team|topic/i.test(c)) ?? textCols[0] ?? null;
  return { numericCols, textCols, dateCol, protectedCols, primaryNum, secondaryNum, primaryCat };
}

export function buildInBrowserPythonSummary(input: MultiToolInput, targetOverride?: string): string {
  const { numericCols, primaryCat } = getCoreColumns(input);
  const ml = buildMlReadinessPlan(input, targetOverride);
  const lines: string[] = [
    `<class 'pandas.core.frame.DataFrame'>`,
    `RangeIndex: ${input.rows.length} entries, 0 to ${Math.max(0, input.rows.length - 1)}`,
    `Data columns (total ${input.headers.length} columns):`,
    ...input.profiles.slice(0, 12).map((p, idx) => {
      const dtype = p.isProtectedText
        ? 'object (text)'
        : p.type === 'currency' || p.type === 'number'
          ? 'float64'
          : p.type === 'date'
            ? 'datetime64[ns]'
            : 'object';
      return ` #${idx.toString().padStart(2, ' ')}  ${p.name.slice(0, 22).padEnd(23, ' ')} ${p.filledCount} non-null   ${dtype}`;
    }),
  ];

  if (numericCols[0]) {
    const s = computeAdvancedStats(input.rows, numericCols[0]);
    if (s) {
      lines.push(
        '',
        `>>> df[${pyStr(numericCols[0])}].describe()`,
        `count    ${s.count.toFixed(1)}`,
        `mean     ${s.mean.toFixed(2)}`,
        `std      ${s.stdDev.toFixed(2)}`,
        `min      ${s.min.toFixed(2)}`,
        `25%      ${s.q1.toFixed(2)}`,
        `50%      ${s.median.toFixed(2)}`,
        `75%      ${s.q3.toFixed(2)}`,
        `max      ${s.max.toFixed(2)}`,
        `outliers ${s.outlierCount}  (${s.distributionShape})`,
      );
    }
  }

  if (primaryCat && numericCols[0]) {
    const grouped = computeGroupBy(input.rows, primaryCat, numericCols[0]).slice(0, 5);
    lines.push(
      '',
      `>>> df.groupby(${pyStr(primaryCat)})[${pyStr(numericCols[0])}].sum().head()`,
      ...grouped.map((g) => `${g.group.slice(0, 22).padEnd(24, ' ')} ${g.sum.toFixed(2)}`),
    );
  }

  lines.push(
    '',
    `>>> # Machine Learning Readiness (${ml.readinessScore}/100 - ${ml.readinessLabel})`,
    `Task: ${ml.problemType} | Target: ${ml.targetColumn ?? 'Unsupervised'}`,
    `Numeric features scaled (median fill): ${ml.numericFeatures.join(', ') || 'None'}`,
    `Category features one-hot encoded:     ${ml.categoricalFeatures.join(', ') || 'None'}`,
    `Split: ${ml.trainRows} train rows (80%) / ${ml.testRows} test rows (20%)`,
  );

  return lines.join('\n');
}

export function generatePythonAnalysisScript(input: MultiToolInput, targetOverride?: string): string {
  const { numericCols, protectedCols, primaryNum, secondaryNum, primaryCat, dateCol } = getCoreColumns(input);
  const ml = buildMlReadinessPlan(input, targetOverride);
  const dtypeMap = protectedCols.map((c) => `${pyStr(c)}: str`).join(', ');
  const isCsv = /\.csv$/i.test(input.fileName);
  const isRegression = ml.problemType === 'Predict a number (Regression)';
  const modelImport = isRegression ? 'RandomForestRegressor' : 'RandomForestClassifier';
  const metricImport = isRegression ? 'r2_score, mean_absolute_error' : 'accuracy_score, classification_report';

  const lines = [
    `# Data Health — Python (pandas + scikit-learn ML Ready) Script`,
    `# File: ${input.fileName} | Sheet: ${input.sheetName}`,
    `import pandas as pd`,
    `import numpy as np`,
    `import matplotlib.pyplot as plt`,
    `from sklearn.model_selection import train_test_split`,
    `from sklearn.compose import ColumnTransformer`,
    `from sklearn.pipeline import Pipeline`,
    `from sklearn.impute import SimpleImputer`,
    `from sklearn.preprocessing import StandardScaler, OneHotEncoder`,
    `from sklearn.ensemble import ${modelImport}`,
    `from sklearn.metrics import ${metricImport}`,
    ``,
    `# 1. Load clean data while protecting IDs & leading zeros as text`,
    isCsv
      ? `df = pd.read_csv(${pyStr(input.fileName)}${dtypeMap ? `, dtype={${dtypeMap}}` : ''})`
      : `df = pd.read_excel(${pyStr(input.fileName)}, sheet_name=${pyStr(input.sheetName)}${dtypeMap ? `, dtype={${dtypeMap}}` : ''})`,
    ``,
    `# 2. Quick inspection`,
    `print("Shape:", df.shape)`,
    `print(df.info())`,
    `print("\\nMissing values per column:\\n", df.isna().sum())`,
    ``,
    `# 3. Clean whitespace & inspect duplicates`,
    `for col in df.select_dtypes(include="object").columns:`,
    `    df[col] = df[col].astype(str).str.strip()`,
    `print("\\nExact duplicate rows:", df.duplicated().sum())`,
    `print("\\nNumeric summary:\\n", df.describe())`,
  ];

  if (primaryCat) {
    lines.push(
      ``,
      `# 4. Category counts`,
      `print("\\nCategory breakdown:\\n", df[${pyStr(primaryCat)}].value_counts())`,
    );
  }

  if (primaryCat && primaryNum) {
    lines.push(
      ``,
      `# 5. Group summary & visual chart`,
      `summary = df.groupby(${pyStr(primaryCat)}, dropna=False)[${pyStr(primaryNum)}].agg(["count", "sum", "mean", "median"]).sort_values("sum", ascending=False)`,
      `print("\\nGroup summary:\\n", summary)`,
      `summary["sum"].plot(kind="bar", color="#2563EB", figsize=(8, 4), title=${pyStr(`${primaryNum} by ${primaryCat}`)})`,
      `plt.tight_layout()`,
      `plt.savefig("summary_chart.png", dpi=150)`,
    );
  }

  if (primaryNum && secondaryNum) {
    lines.push(
      ``,
      `# 6. Correlation & outlier scan`,
      `print("\\nCorrelation matrix:\\n", df[${JSON.stringify(numericCols.slice(0, 6))}].corr(numeric_only=True))`,
    );
  }

  if (dateCol && primaryNum) {
    lines.push(
      ``,
      `# 7. Monthly trend`,
      `df[${pyStr(dateCol)}] = pd.to_datetime(df[${pyStr(dateCol)}], errors="coerce")`,
      `monthly = df.dropna(subset=[${pyStr(dateCol)}]).set_index(${pyStr(dateCol)}).resample("ME")[${pyStr(primaryNum)}].sum()`,
      `print("\\nMonthly totals:\\n", monthly)`,
    );
  }

  if (ml.targetColumn && (ml.numericFeatures.length > 0 || ml.categoricalFeatures.length > 0)) {
    lines.push(
      ``,
      `# 8. Machine-Learning Preparation Pipeline (scikit-learn)`,
      `target_col = ${pyStr(ml.targetColumn)}`,
      `numeric_features = ${JSON.stringify(ml.numericFeatures)}`,
      `categorical_features = ${JSON.stringify(ml.categoricalFeatures)}`,
      ``,
      `ml_df = df.dropna(subset=[target_col]).copy()`,
      `X = ml_df[numeric_features + categorical_features]`,
      `y = ml_df[target_col]`,
      ``,
      `preprocessor = ColumnTransformer([`,
      `    ("num", Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())]), numeric_features),`,
      `    ("cat", Pipeline([("impute", SimpleImputer(strategy="most_frequent")), ("onehot", OneHotEncoder(handle_unknown="ignore"))]), categorical_features),`,
      `])`,
      ``,
      `model = Pipeline([`,
      `    ("prep", preprocessor),`,
      `    ("clf", ${modelImport}(n_estimators=200, random_state=42)),`,
      `])`,
      ``,
      `X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)`,
      `model.fit(X_train, y_train)`,
      `preds = model.predict(X_test)`,
      isRegression
        ? `print(f"ML Test R2 Score: {r2_score(y_test, preds):.3f} | Avg Error: {mean_absolute_error(y_test, preds):.2f}")`
        : `print(f"ML Test Accuracy: {accuracy_score(y_test, preds):.3f}")\nprint(classification_report(y_test, preds))`,
    );
  }

  return lines.join('\n');
}

export function generateJupyterNotebookJson(input: MultiToolInput): string {
  const script = generatePythonAnalysisScript(input);
  const sections = script.split(/\n(?=# \d+\.)/);
  const cells = [
    {
      cell_type: 'markdown',
      metadata: {},
      source: [
        `# Data Health — Python Analysis Notebook\n`,
        `Auto-generated for **${input.fileName}** (Sheet: \`${input.sheetName}\`).`,
      ],
    },
    ...sections.map((block) => ({
      cell_type: 'code',
      execution_count: null,
      metadata: {},
      outputs: [],
      source: block.split('\n').map((line, i, arr) => (i < arr.length - 1 ? `${line}\n` : line)),
    })),
  ];

  return JSON.stringify(
    {
      cells,
      metadata: {
        kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' },
        language_info: { name: 'python', version: '3.11' },
      },
      nbformat: 4,
      nbformat_minor: 5,
    },
    null,
    2,
  );
}

export function buildInBrowserRSummary(input: MultiToolInput, targetOverride?: string): string {
  const { numericCols, primaryCat } = getCoreColumns(input);
  const ml = buildMlReadinessPlan(input, targetOverride);
  const lines = [
    `tibble [${input.rows.length} × ${input.headers.length}] (S3: tbl_df/tbl/data.frame)`,
    ...input.profiles.slice(0, 10).map((p) => {
      const rType = p.isProtectedText
        ? '<chr>'
        : p.type === 'number' || p.type === 'currency'
          ? '<dbl>'
          : p.type === 'date'
            ? '<date>'
            : '<chr>';
      const preview = p.sampleValues.slice(0, 3).map((v) => `"${v}"`).join(', ');
      return `$ ${p.name.padEnd(20, ' ')} ${rType} ${preview}`;
    }),
  ];

  if (numericCols[0]) {
    const s = computeAdvancedStats(input.rows, numericCols[0]);
    if (s) {
      lines.push(
        '',
        `> summary(df[["${numericCols[0]}"]])`,
        `   Min.  1st Qu.   Median     Mean  3rd Qu.     Max.`,
        ` ${s.min.toFixed(2).padStart(6)} ${s.q1.toFixed(2).padStart(8)} ${s.median.toFixed(2).padStart(8)} ${s.mean.toFixed(2).padStart(8)} ${s.q3.toFixed(2).padStart(8)} ${s.max.toFixed(2).padStart(8)}`,
      );
    }
  }

  if (primaryCat) {
    lines.push('', `> df %>% count(\`${primaryCat}\`, sort = TRUE) %>% head(5)`);
    const grouped = computeGroupBy(input.rows, primaryCat, primaryCat, { metric: 'count' }).slice(0, 5);
    grouped.forEach((g) => lines.push(`  ${g.group.slice(0, 22).padEnd(24, ' ')} ${g.count}`));
  }

  lines.push(
    '',
    `> # tidymodels ML Recipe (${ml.readinessScore}/100 - ${ml.readinessLabel})`,
    `Target: ${ml.targetColumn ?? 'None'} | Mode: ${ml.problemType}`,
    `Steps: step_impute_median() + step_normalize() + step_dummy()`,
    `Split: ${ml.trainRows} training / ${ml.testRows} testing`,
  );

  return lines.join('\n');
}

export function generateRAnalysisScript(input: MultiToolInput, targetOverride?: string): string {
  const { primaryNum, secondaryNum, primaryCat, dateCol } = getCoreColumns(input);
  const ml = buildMlReadinessPlan(input, targetOverride);
  const isCsv = /\.csv$/i.test(input.fileName);
  const isRegression = ml.problemType === 'Predict a number (Regression)';
  const rMode = isRegression ? 'regression' : 'classification';

  const lines = [
    `# Data Health — R (tidyverse + tidymodels ML Ready) Script`,
    `# File: ${input.fileName} | Sheet: ${input.sheetName}`,
    `library(tidyverse)`,
    `library(readxl)`,
    `library(tidymodels)`,
    ``,
    `# 1. Import data safely`,
    isCsv
      ? `df <- read_csv(${pyStr(input.fileName)})`
      : `df <- read_excel(${pyStr(input.fileName)}, sheet = ${pyStr(input.sheetName)})`,
    ``,
    `# 2. Structure & summary statistics`,
    `glimpse(df)`,
    `summary(df)`,
    `colSums(is.na(df))`,
    ``,
    `# 3. Clean whitespace across text columns`,
    `df <- df %>% mutate(across(where(is.character), str_squish))`,
  ];

  if (primaryCat && primaryNum) {
    lines.push(
      ``,
      `# 4. Group summary (dplyr)`,
      `seg_summary <- df %>%`,
      `  group_by(\`${primaryCat}\`) %>%`,
      `  summarise(n = n(), total = sum(\`${primaryNum}\`, na.rm = TRUE), avg = mean(\`${primaryNum}\`, na.rm = TRUE), med = median(\`${primaryNum}\`, na.rm = TRUE)) %>%`,
      `  arrange(desc(total))`,
      `print(seg_summary)`,
      ``,
      `# 5. Bar chart (ggplot2)`,
      `ggplot(seg_summary, aes(x = reorder(\`${primaryCat}\`, total), y = total)) +`,
      `  geom_col(fill = "#047857") +`,
      `  coord_flip() +`,
      `  labs(title = ${pyStr(`${primaryNum} by ${primaryCat}`)}, x = ${pyStr(primaryCat)}, y = ${pyStr(primaryNum)}) +`,
      `  theme_minimal()`,
    );
  }

  if (primaryNum && secondaryNum) {
    lines.push(
      ``,
      `# 6. Correlation & Simple Linear Model`,
      `cor(df$\`${secondaryNum}\`, df$\`${primaryNum}\`, use = "complete.obs")`,
      `model <- lm(\`${primaryNum}\` ~ \`${secondaryNum}\`, data = df)`,
      `summary(model)`,
    );
  }

  if (dateCol && primaryNum) {
    lines.push(
      ``,
      `# 7. Time trend`,
      `df %>% mutate(month = lubridate::floor_date(as.Date(\`${dateCol}\`), "month")) %>%`,
      `  group_by(month) %>% summarise(total = sum(\`${primaryNum}\`, na.rm = TRUE))`,
    );
  }

  if (ml.targetColumn && (ml.numericFeatures.length > 0 || ml.categoricalFeatures.length > 0)) {
    const selectedCols = [ml.targetColumn, ...ml.numericFeatures, ...ml.categoricalFeatures]
      .map((c) => `\`${c}\``)
      .join(', ');
    lines.push(
      ``,
      `# 8. Machine-Learning Preparation Workflow (tidymodels)`,
      `set.seed(42)`,
      `ml_df <- df %>% select(${selectedCols}) %>% drop_na(\`${ml.targetColumn}\`)`,
      `split_data <- initial_split(ml_df, prop = 0.80)`,
      `train_data <- training(split_data)`,
      `test_data  <- testing(split_data)`,
      ``,
      `ml_recipe <- recipe(\`${ml.targetColumn}\` ~ ., data = train_data) %>%`,
      `  step_impute_median(all_numeric_predictors()) %>%`,
      `  step_normalize(all_numeric_predictors()) %>%`,
      `  step_dummy(all_nominal_predictors())`,
      ``,
      `rf_spec <- rand_forest(trees = 200) %>% set_engine("ranger") %>% set_mode(${pyStr(rMode)})`,
      `ml_fit <- workflow() %>% add_recipe(ml_recipe) %>% add_model(rf_spec) %>% fit(data = train_data)`,
      `predict(ml_fit, test_data) %>% bind_cols(test_data) %>% metrics(truth = \`${ml.targetColumn}\`, estimate = .pred)`,
    );
  }

  return lines.join('\n');
}

export function generateTableauReadyCsv(headers: string[], rows: DataRowRecord[]): string {
  const esc = (v: string) => `"${sanitizeTextCellForExport(v).replace(/"/g, '""')}"`;
  return [
    headers.map(esc).join(','),
    ...rows.map((r) => headers.map((h) => esc(r.values[h] ?? '')).join(',')),
  ].join('\r\n');
}

export function generateTableauGuideMarkdown(input: MultiToolInput): string {
  const { primaryNum, primaryCat, dateCol } = getCoreColumns(input);
  const dimensions = input.profiles.filter((p) => p.type !== 'number' && p.type !== 'currency').map((p) => p.name);
  const measures = input.profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);

  return [
    `# Tableau Prep & Calculated Fields — ${input.fileName}`,
    ``,
    `> Load the companion \`*_Tableau_Ready.csv\` into **Tableau Public / Desktop → Connect → Text File**.`,
    ``,
    `## Field Classification`,
    `- **Dimensions (Blue Pills):** ${dimensions.join(', ') || 'None'}`,
    `- **Measures (Green Pills):** ${measures.join(', ') || 'None'}`,
    ``,
    `## Recommended Calculated Fields`,
    primaryNum ? `- **% of Total ${primaryNum}:** \`SUM([${primaryNum}]) / TOTAL(SUM([${primaryNum}]))\`` : '',
    primaryCat && primaryNum ? `- **LOD Segment Total:** \`{ FIXED [${primaryCat}] : SUM([${primaryNum}]) }\`` : '',
    dateCol && primaryNum ? `- **MoM Growth %:** \`(ZN(SUM([${primaryNum}])) - LOOKUP(ZN(SUM([${primaryNum}])), -1)) / ABS(LOOKUP(ZN(SUM([${primaryNum}])), -1))\`` : '',
    `- **Running Total:** \`RUNNING_SUM(SUM([${primaryNum ?? 'Value'}]))\``,
    ``,
    `## Suggested Dashboard Sheets`,
    `1. **Trend Line:** Drag \`${dateCol ?? 'Date'}\` (Month) to Columns, \`${primaryNum ?? 'Measure'}\` to Rows.`,
    `2. **Segment Bar:** Drag \`${primaryCat ?? 'Category'}\` to Rows, \`${primaryNum ?? 'Measure'}\` to Columns, sort descending.`,
    `3. **KPI Cards:** Show total, average, and record count with a shared interactive Filter action.`,
  ]
    .filter(Boolean)
    .join('\n');
}
