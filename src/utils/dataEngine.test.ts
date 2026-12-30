import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyApprovedFixes,
  buildRecordsFromSheet,
  calculateHealthScore,
  computeColumnQualityScorecards,
  detectIssues,
  generateSuggestedFixes,
  parseDateInfo,
  profileColumns,
  verifyReconciliation,
} from './dataEngine';
import {
  arrayMinMax,
  computeSha256Hex,
  evaluateSafeFormula,
  parseNumericValue,
  sanitizeCellForExport,
  sanitizeFileName,
  sanitizeTextCellForExport,
} from './formulaSafety';
import {
  computeColumnSummary,
  computeCorrelation,
  computeDomainKpis,
  computeGroupBy,
  evaluateFinalChecks,
  generateExecutiveAdvice,
  solveGoalSeek,
} from './analysisEngine';
import { parseSpreadsheetFile } from './fileParser';
import { WORKER_CHUNK_ROWS, extractSheetRowsChunked } from './spreadsheetCore';
import { generateExcelBlob, generateExportZipBlob } from './exporters';
import {
  applyMax5PieSlices,
  applyTop10AndOther,
  buildAutoChartsForData,
  buildChartDetails,
  buildChartOption,
  buildDetailedChartExplanation,
  buildExecutiveDashboardCharts,
  proposeChartForColumns,
  selectBestChartLocally,
} from './chartGenerator';
import {
  buildFallbackBestChartTitle,
  buildFallbackChartExplanation,
  extractPlainTextSnippet,
  extractSearchCitationsFromSteps,
  sanitizeExternalHttpsUrl,
  scoreEChartsCandidates,
} from '../../server/chartCrawler';
import { detectCountryCodeFromData, formatCurrencyValue, getCountryCurrency } from './currencies';
import { EXCEL_TOOLKIT_MODULES, QUALITY_CHECKLIST_ITEMS } from '../data/excelToolkit';
import { createMessySampleWorkbook } from './sampleData';
import { createCallCenterPortfolioWorkbook } from './portfolioSample';
import {
  buildPowerQuerySteps,
  computeColumnQuality,
  generateDaxMeasures,
  generateExcelFormulaTemplates,
  generatePortfolioBriefMarkdown,
  generatePowerQueryM,
} from './powerQueryBuilder';
import { detectDatasetDomain, generateFileDescription } from './fileDescription';
import {
  buildInBrowserPythonSummary,
  buildInBrowserRSummary,
  buildMlReadinessPlan,
  computeAdvancedStats,
  computeForecastSeries,
  computeLinearRegression,
  generateJupyterNotebookJson,
  generatePythonAnalysisScript,
  generateRAnalysisScript,
  generateTableauGuideMarkdown,
  generateTableauReadyCsv,
} from './advancedAnalytics';
import { computeMonthlyGrowth } from './analysisEngine';

test('original file checksum remains identical and no unapproved change occurs', async () => {
  const wb = await createMessySampleWorkbook();
  const originalChecksum = wb.sha256;
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const fixes = generateSuggestedFixes(headers, records, profiles, [], []);

  assert.ok(fixes.length > 0, 'Sample messy workbook should generate suggested fixes');
  assert.ok(
    fixes.every((f) => f.status === 'pending'),
    'Every suggested fix must start unapproved (pending)',
  );

  // Applying empty approval list produces zero edits
  const result = applyApprovedFixes({
    sheet: sheet.name,
    headers,
    cleanRows: records,
    excludedRows: [],
    fixes: [],
    inputRowCount: records.length,
  });

  assert.equal(result.newLogEntries.length, 0);
  assert.equal(result.cleanRows.length, records.length);
  assert.equal(result.excludedRows.length, 0);
  assert.equal(result.reconciliation.balanced, true);
  assert.equal(wb.sha256, originalChecksum);
});

test('rows strictly reconcile after excluding empty and duplicate rows', async () => {
  const wb = await createMessySampleWorkbook();
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const fixes = generateSuggestedFixes(headers, records, profiles, [], []);
  const rowFixes = fixes.filter(
    (f) => f.type === 'exclude_empty_rows' || f.type === 'exclude_exact_duplicates',
  );

  assert.equal(rowFixes.length, 2);

  const result = applyApprovedFixes({
    sheet: sheet.name,
    headers,
    cleanRows: records,
    excludedRows: [],
    fixes: rowFixes,
    inputRowCount: records.length,
  });

  assert.equal(result.reconciliation.balanced, true);
  assert.equal(result.cleanRows.length + result.excludedRows.length, records.length);
  assert.ok(result.excludedRows.length >= 2);
  assert.ok(result.excludedRows.every((r) => Boolean(r.excludedReason)));
  assert.ok(result.newLogEntries.length >= 2);
});

test('leading zeros and ID/phone columns are protected as text', async () => {
  const wb = await createMessySampleWorkbook();
  const { headers, records } = buildRecordsFromSheet(wb.sheets[0].rawRows, 0);
  const profiles = profileColumns(headers, records);
  const orderId = profiles.find((p) => p.name === 'Order ID');
  const phone = profiles.find((p) => p.name === 'Phone');
  const acct = profiles.find((p) => p.name === 'Account Code');

  assert.equal(orderId?.isProtectedText, true);
  assert.equal(phone?.isProtectedText, true);
  assert.equal(acct?.isProtectedText, true);
  assert.equal(sanitizeTextCellForExport('00101'), '00101');
  assert.equal(sanitizeCellForExport('00101'), '00101');
});

test('formula injection guard neutralizes dangerous formulas while keeping negative numbers numeric', () => {
  assert.equal(sanitizeCellForExport('=CMD|\' /C calc\'!A0'), "'=CMD|' /C calc'!A0");
  assert.equal(sanitizeCellForExport('+1+1'), "'+1+1");
  assert.equal(sanitizeCellForExport('@SUM(A1:A5)'), "'@SUM(A1:A5)");
  assert.equal(sanitizeCellForExport('-42.50'), -42.5);
  assert.equal(sanitizeCellForExport('-100'), -100);
  assert.equal(sanitizeCellForExport('-text'), "'-text");
  assert.equal(sanitizeFileName('../../etc/passwd<script>.xlsx'), '.._.._etc_passwd_script_.xlsx');
});

test('safe expression parser evaluates formulas without eval and blocks unsafe identifiers', () => {
  const row = { Units: '10', 'Unit Price': '$25.50', 'Discount %': '10' };
  const ok = evaluateSafeFormula('[Units] * [Unit Price] * (1 - [Discount %] / 100)', row);
  assert.equal(ok.error, null);
  assert.equal(ok.value, 229.5);

  const blocked = evaluateSafeFormula('process.exit(1)', row);
  assert.equal(blocked.value, null);
  assert.ok(blocked.error && blocked.error.length > 0);
});

test('health score matches documented formula and detects key issue types', async () => {
  const wb = await createMessySampleWorkbook();
  const { headers, records } = buildRecordsFromSheet(wb.sheets[0].rawRows, 0);
  const profiles = profileColumns(headers, records);
  const issues = detectIssues(wb.sheets[0].name, headers, records, profiles, {
    requiredColumns: ['Order ID', 'Revenue'],
    ranges: {},
    allowedValues: {},
    disallowNegative: ['Units'],
  });
  const health = calculateHealthScore(headers, records, issues);

  let expected = Math.max(
    0,
    Math.min(
      100,
      100 -
        health.deductionBlanks -
        health.deductionCritical -
        health.deductionWarning -
        health.deductionInfo,
    ),
  );
  if ((health.blankCount > 0 || health.criticalCount > 0 || health.warningCount > 0) && expected >= 100) {
    expected = 99;
  }
  assert.equal(health.score, expected);
  assert.ok(health.blankCount > 0 && health.score < 100);
  assert.ok(issues.some((i) => i.rule === 'excel_error'));
  assert.ok(issues.some((i) => i.rule === 'invalid_date'));
  assert.ok(issues.some((i) => i.rule === 'exact_duplicate_row'));
  assert.ok(issues.some((i) => i.rule === 'invalid_email'));
  assert.ok(issues.some((i) => i.rule === 'statistical_outlier'));
});

test('analysis warns about missing/invalid data and goal seek solves accurately', async () => {
  const wb = await createMessySampleWorkbook();
  const { headers, records } = buildRecordsFromSheet(wb.sheets[0].rawRows, 0);
  const summary = computeColumnSummary(records, 'Revenue', []);
  assert.ok(summary.excludedOrInvalidRows >= 2);
  assert.ok(summary.warning !== null);

  const seek = solveGoalSeek({
    baseTotal: 1000,
    targetTotal: 1500,
    formula: '[Price] * 100',
    variableName: 'Price',
    low: 0,
    high: 100,
  });
  assert.equal(seek.error, null);
  assert.ok(seek.solvedInput !== null && Math.abs(seek.solvedInput - 15) < 0.01);
});

test('sha256 digest and reconciliation imbalance guard work deterministically', async () => {
  const bytes = new TextEncoder().encode('sheetclear-integrity');
  const hash = await computeSha256Hex(bytes);
  assert.equal(hash.length, 64);

  const bad = verifyReconciliation(10, 8, 1);
  assert.equal(bad.balanced, false);
  assert.ok(bad.message.includes('Mismatch'));
});

test('executive advice, best-chart selector, and 10-module Excel Toolkit are complete', async () => {
  const wb = await createMessySampleWorkbook();
  const { headers, records } = buildRecordsFromSheet(wb.sheets[0].rawRows, 0);
  const profiles = profileColumns(headers, records);
  const issues = detectIssues(wb.sheets[0].name, headers, records, profiles, {
    requiredColumns: ['Order ID', 'Revenue'],
    ranges: {},
    allowedValues: {},
    disallowNegative: ['Units'],
  });
  const health = calculateHealthScore(headers, records, issues);
  const report = generateExecutiveAdvice(records, profiles, issues, health.score, true);
  assert.ok(report.statements.length >= 2);
  assert.ok(report.advice.length >= 1);
  assert.ok(report.actionPlan.length >= 2);
  assert.equal(report.checklistStatus.length, 8);

  const charts = buildAutoChartsForData(headers, profiles);
  assert.ok(charts.length >= 3, 'Should auto-generate candidate charts from sample data');

  const best = selectBestChartLocally(headers, profiles);
  assert.ok(best !== null, 'Best chart selector should pick a single top chart');
  assert.ok(best.rationale.length > 15);
  assert.ok(best.sources.length >= 1);

  const details = buildChartDetails(best.chart, records, profiles, getCountryCurrency('CM'));
  assert.ok(details.some((d) => d.label === 'Total'));
  assert.ok(details.some((d) => d.label === 'Average'));
  assert.ok(details.some((d) => d.label === 'Records counted'));

  assert.equal(EXCEL_TOOLKIT_MODULES.length, 10);
  assert.ok(!EXCEL_TOOLKIT_MODULES.some((m) => /what-if|sharing/i.test(m.title)));
  assert.equal(QUALITY_CHECKLIST_ITEMS.length, 8);
  for (const mod of EXCEL_TOOLKIT_MODULES) {
    assert.ok(mod.tools.length >= 3, `Module ${mod.id} should teach multiple tools`);
    for (const tool of mod.tools) {
      assert.ok(tool.what && tool.when && tool.where && tool.versions && tool.exercise);
      assert.ok(!/^power query/i.test(tool.name), 'Power Query should be removed from toolkit');
      assert.ok(!/^dax measures/i.test(tool.name), 'DAX Measures should be removed from toolkit');
    }
  }
});

test('country currency auto-detection and formatting handle Cameroon, Eurozone, and US', () => {
  assert.equal(detectCountryCodeFromData(['City', 'Revenue'], ['Douala', '150000 FCFA']), 'CM');
  assert.equal(detectCountryCodeFromData(['Country', 'Total'], ['Germany', '€420.50']), 'EU');
  assert.equal(detectCountryCodeFromData(['Store', 'Sales'], ['New York', '$120.00']), 'US');

  assert.ok(formatCurrencyValue(125000, getCountryCurrency('CM')).includes('FCFA'));
  assert.ok(formatCurrencyValue(1250.5, getCountryCurrency('EU')).includes('€'));
  assert.ok(formatCurrencyValue(1250.5, getCountryCurrency('US')).includes('$'));
});

test('Power Query M script, DAX measures, Excel formulas, and Call Center portfolio work end-to-end', async () => {
  const wb = await createCallCenterPortfolioWorkbook();
  assert.equal(wb.sheets.length, 2);
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const issues = detectIssues(sheet.name, headers, records, profiles, {
    requiredColumns: ['Call ID'],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });

  // Protected leading-zero Call ID stays text
  const callIdProfile = profiles.find((p) => p.name === 'Call ID');
  assert.equal(callIdProfile?.isProtectedText, true);

  // Power Query M script & steps
  const pqInput = {
    fileName: wb.fileName,
    sheetName: sheet.name,
    headers,
    rows: records,
    profiles,
    issues,
    healthScore: 90,
    reconciliationBalanced: true,
  };
  const steps = buildPowerQuerySteps(pqInput);
  assert.ok(steps.length >= 6);
  const mScript = generatePowerQueryM(pqInput);
  assert.ok(mScript.includes('let') && mScript.includes('in'));
  assert.ok(mScript.includes('Table.TransformColumnTypes'));
  assert.ok(mScript.includes('{"Call ID", type text}'));
  assert.ok(mScript.includes('Text.Trim'));
  assert.ok(mScript.includes('Table.Distinct'));

  // Column profiling quality sums to ~100%
  const quality = computeColumnQuality(records, profiles, issues);
  assert.equal(quality.length, headers.length);
  for (const col of quality) {
    assert.equal(col.validPct + col.emptyPct + col.errorPct, 100);
  }

  // Excel formulas & Call Center-specific DAX measures
  const formulas = generateExcelFormulaTemplates(headers, profiles, sheet.name);
  assert.ok(formulas.some((f) => f.label === 'SUMIFS' && f.formula.includes('SUMIFS(')));
  assert.ok(formulas.some((f) => f.label === 'XLOOKUP' && f.formula.includes('XLOOKUP(')));
  assert.ok(formulas.some((f) => f.label === 'SORT + UNIQUE'));

  const dax = generateDaxMeasures(headers, profiles, sheet.name);
  assert.ok(dax.some((m) => m.name === 'SLA Compliance %'));
  assert.ok(dax.some((m) => m.name === 'Resolution Rate %'));
  assert.ok(dax.some((m) => m.name === 'MoM Change %'));

  // Portfolio brief & Dashboard auto-charts
  const md = generatePortfolioBriefMarkdown(pqInput);
  assert.ok(md.includes('Power Query Data Preparation Pipeline'));
  assert.ok(md.includes('DAX Measures'));
  assert.ok(md.includes('Quality Checklist Sign-Off'));

  const charts = buildAutoChartsForData(headers, profiles);
  assert.ok(charts.length >= 3, 'Call Center portfolio should auto-generate multiple dashboard charts');
  assert.ok(charts.some((c) => c.title.includes('Handle Time (min)')));
});

test('detailed file description identifies domain, completeness, protected IDs, and date range', async () => {
  const wb = await createCallCenterPortfolioWorkbook();
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const issues = detectIssues(sheet.name, headers, records, profiles, {
    requiredColumns: ['Call ID'],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });

  const desc = generateFileDescription(wb, headers, records, profiles, issues);
  assert.ok(desc.detectedDomain.toLowerCase().includes('call center') || desc.detectedDomain.toLowerCase().includes('support'));
  assert.ok(desc.completenessPct >= 0 && desc.completenessPct <= 100);
  assert.ok(desc.protectedColumns.includes('Call ID'));
  assert.ok(desc.dateRange && desc.dateRange.includes(' to '));
  assert.equal(desc.sheetSummaries.length, 2);
  assert.ok(desc.headlineSummary.length > 15);
});

test('advanced EDA stats, OLS linear regression, and 3-period forecast calculate accurately', async () => {
  const wb = await createCallCenterPortfolioWorkbook();
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const numCols = profiles.filter((p) => p.type === 'number' || p.type === 'currency').map((p) => p.name);
  assert.ok(numCols.length >= 2);

  const stats = computeAdvancedStats(records, numCols[0]);
  assert.ok(stats !== null);
  assert.ok(stats.iqr >= 0);
  assert.ok(stats.stdDev >= 0);
  const histSum = stats.histogram.reduce((acc, b) => acc + b.count, 0);
  assert.equal(histSum, stats.count);
  assert.ok(['Symmetric', 'Right-skewed', 'Left-skewed'].includes(stats.distributionShape));

  const reg = computeLinearRegression(records, numCols[0], numCols[1]);
  assert.ok(reg.n >= 2);
  assert.ok(reg.slope !== null && Number.isFinite(reg.slope));
  assert.ok(reg.equation.startsWith('y = '));

  const dateCol = profiles.find((p) => p.type === 'date')?.name ?? '';
  const growth = dateCol ? computeMonthlyGrowth(records, dateCol, numCols[0]) : [];
  const forecast = computeForecastSeries(growth, 3);
  if (growth.length >= 2) {
    assert.equal(forecast.length, growth.length + 3);
    assert.ok(forecast.slice(-3).every((p) => p.forecast !== null && p.actual === null));
  }
});

test('Python, Jupyter notebook, R, and Tableau generators produce valid artifacts', async () => {
  const wb = await createCallCenterPortfolioWorkbook();
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const input = { fileName: wb.fileName, sheetName: sheet.name, headers, rows: records, profiles };

  const pySummary = buildInBrowserPythonSummary(input);
  assert.ok(pySummary.includes("pandas.core.frame.DataFrame"));
  const pyScript = generatePythonAnalysisScript(input);
  assert.ok(pyScript.includes('import pandas as pd'));
  assert.ok(pyScript.includes('dtype='));

  const nbRaw = generateJupyterNotebookJson(input);
  const nb = JSON.parse(nbRaw);
  assert.equal(nb.nbformat, 4);
  assert.ok(Array.isArray(nb.cells) && nb.cells.length >= 3);

  const rSummary = buildInBrowserRSummary(input);
  assert.ok(rSummary.includes('tibble'));
  const rScript = generateRAnalysisScript(input);
  assert.ok(rScript.includes('library(tidyverse)'));
  assert.ok(rScript.includes('ggplot'));

  const csv = generateTableauReadyCsv(headers, records);
  assert.ok(csv.includes(headers[0]));
  const guide = generateTableauGuideMarkdown(input);
  assert.ok(guide.includes('Dimensions (Blue Pills)'));
  assert.ok(guide.includes('Measures (Green Pills)'));
});

test('online chart crawler sanitizes URLs, strips markup, and extracts verified citations', () => {
  assert.equal(sanitizeExternalHttpsUrl('https://www.data-to-viz.com/'), 'https://www.data-to-viz.com/');
  assert.equal(sanitizeExternalHttpsUrl('http://www.data-to-viz.com/'), null);
  assert.equal(sanitizeExternalHttpsUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalHttpsUrl('https://localhost/admin'), null);
  assert.equal(sanitizeExternalHttpsUrl('https://127.0.0.1/secret'), null);
  assert.equal(sanitizeExternalHttpsUrl('https://169.254.169.254/latest/meta-data'), null);
  assert.equal(sanitizeExternalHttpsUrl('https://10.0.0.1/internal'), null);
  assert.equal(sanitizeExternalHttpsUrl('https://192.168.1.5/router'), null);

  const snippet = extractPlainTextSnippet(
    '<script>evil()</script><style>.x{color:red}</style><h1>Data&nbsp;to&amp;Viz</h1><p>Choose the right chart.</p>',
    80,
  );
  assert.ok(!snippet.includes('<'));
  assert.ok(!snippet.includes('evil'));
  assert.ok(snippet.includes('Data to&Viz'));
  assert.ok(snippet.includes('Choose the right chart.'));

  const citations = extractSearchCitationsFromSteps([
    {
      type: 'google_search_result',
      result: [
        { title: 'Apache ECharts', url: 'https://echarts.apache.org/en/option.html' },
        { title: 'Bad link', url: 'javascript:alert(1)' },
        { title: 'Local', url: 'https://127.0.0.1/internal' },
      ],
    },
    {
      type: 'url_context_result',
      result: [{ title: 'FT Visual Vocabulary', url: 'https://ft-interactive.github.io/visual-vocabulary/' }],
    },
  ]);
  assert.equal(citations.length, 2);
  assert.equal(citations[0].url, 'https://echarts.apache.org/en/option.html');
  assert.equal(citations[1].url, 'https://ft-interactive.github.io/visual-vocabulary/');
});

test('ECharts recommendation scorer ranks all 7 chart types appropriately and builds valid options', async () => {
  // Time series -> line
  const ts = scoreEChartsCandidates(24, [
    { name: 'Order Date', type: 'date', uniqueCount: 20 },
    { name: 'Revenue', type: 'currency', uniqueCount: 22 },
  ]);
  assert.equal(ts[0]?.type, 'line');

  // Long category labels -> horizontal_bar
  const longCats = scoreEChartsCandidates(30, [
    { name: 'Department', type: 'text', uniqueCount: 8, avgLabelLength: 18 },
    { name: 'Budget', type: 'currency', uniqueCount: 28 },
  ]);
  assert.equal(longCats[0]?.type, 'horizontal_bar');
  assert.ok(longCats.some((c) => c.type === 'treemap'));

  // Explicit small share category -> pie
  const share = scoreEChartsCandidates(18, [
    { name: 'Channel', type: 'text', uniqueCount: 4, avgLabelLength: 6 },
    { name: 'Sales', type: 'currency', uniqueCount: 18 },
  ]);
  assert.equal(share[0]?.type, 'pie');

  // Two numeric columns only -> scatter
  const corr = scoreEChartsCandidates(40, [
    { name: 'Ad Spend', type: 'currency', uniqueCount: 35 },
    { name: 'Signups', type: 'number', uniqueCount: 30 },
  ]);
  assert.equal(corr[0]?.type, 'scatter');

  // Single numeric column only -> histogram
  const single = scoreEChartsCandidates(50, [
    { name: 'Response Time', type: 'number', uniqueCount: 42 },
  ]);
  assert.equal(single[0]?.type, 'histogram');

  // Verify buildChartOption succeeds across all 7 Apache ECharts types
  const wb = await createMessySampleWorkbook();
  const { headers, records } = buildRecordsFromSheet(wb.sheets[0].rawRows, 0);
  const allTypes = ['line', 'bar', 'horizontal_bar', 'pie', 'scatter', 'histogram', 'treemap'] as const;
  for (const type of allTypes) {
    const opt = buildChartOption(
      {
        id: `test_${type}`,
        title: `Test ${type}`,
        type,
        categoryColumn: type === 'line' ? 'Order Date' : type === 'scatter' ? 'Units' : 'Region',
        valueColumn: 'Revenue',
        secondaryColumn: type === 'scatter' ? 'Units' : undefined,
        visible: true,
      },
      records,
      false,
      { isCurrency: true, currency: getCountryCurrency('CM') },
    ) as { series?: unknown[] };
    assert.ok(Array.isArray(opt.series) && opt.series.length >= 1, `${type} should generate ECharts series`);
  }
  assert.ok(headers.length > 0);
});

test('handles 120,000 numeric rows without call stack overflow and caps issue summaries', () => {
  const count = 120_000;
  const nums = new Array<number>(count);
  const rows = new Array(count);
  for (let i = 0; i < count; i++) {
    const val = (i % 1000) + 1;
    nums[i] = val;
    rows[i] = {
      rowId: `row_${i + 2}`,
      originalRowNumber: i + 2,
      values: {
        OrderID: `00${String(i).padStart(6, '0')}`,
        Region: i % 2 === 0 ? 'Douala' : 'Yaounde',
        Amount: i % 100 === 0 ? ` ${val} ` : String(val),
        Units: String((i % 20) + 1),
      },
      filledCells: {},
    };
  }
  const headers = ['OrderID', 'Region', 'Amount', 'Units'];

  // Iterative min/max never overflows V8 stack
  const bounds = arrayMinMax(nums);
  assert.deepEqual(bounds, { min: 1, max: 1000 });

  // Profiling preserves protected leading-zero IDs and computes exact numeric bounds
  const profiles = profileColumns(headers, rows);
  const orderProf = profiles.find((p) => p.name === 'OrderID');
  const amtProf = profiles.find((p) => p.name === 'Amount');
  assert.equal(orderProf?.isProtectedText, true);
  assert.equal(amtProf?.min, '1');
  assert.equal(amtProf?.max, '1000');

  // Issue detection caps detailed entries per rule while keeping overflow summary
  const issues = detectIssues('LargeSheet', headers, rows, profiles, {
    requiredColumns: [],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });
  const extraSpaceDetails = issues.filter((i) => i.rule === 'extra_spaces');
  const extraSpaceSummary = issues.find((i) => i.rule === 'extra_spaces_summary');
  assert.ok(extraSpaceDetails.length <= 400);
  assert.ok(extraSpaceSummary, 'Expected summary entry for capped extra_spaces issues');
  assert.match(extraSpaceSummary.currentValue, /^\+800 more$/);

  // Aggregation & correlation complete cleanly in bounded memory
  const grouped = computeGroupBy(rows, 'Region', 'Amount');
  assert.equal(grouped.length, 2);
  const corr = computeCorrelation(rows, 'Units', 'Amount');
  assert.equal(corr.includedPairs, count);
  assert.ok(corr.points.length <= 1500, 'Scatter plot sample should stay capped');

  // Histogram & scatter ECharts options build cleanly without stack overflow
  const histOpt = buildChartOption(
    { id: 'h', title: 'Dist', type: 'histogram', categoryColumn: 'Amount', valueColumn: 'Amount', visible: true },
    rows,
    false,
  ) as { series?: unknown[] };
  assert.ok(Array.isArray(histOpt.series) && histOpt.series.length === 1);

  const scatOpt = buildChartOption(
    { id: 's', title: 'Rel', type: 'scatter', categoryColumn: 'Units', secondaryColumn: 'Units', valueColumn: 'Amount', visible: true },
    rows,
    false,
  ) as { series?: unknown[] };
  assert.ok(Array.isArray(scatOpt.series) && scatOpt.series.length >= 1);
});

test('parses 30,000-row .xlsx via dense mode, preserves leading zeros, and trims trailing blanks', async () => {
  const XLSX = await import('xlsx');
  const rowCount = 30_000;
  const aoa: string[][] = [['ID', 'Region', 'Revenue']];
  for (let i = 0; i < rowCount; i++) {
    aoa.push([`00${String(i + 1).padStart(5, '0')}`, i % 3 === 0 ? 'North' : 'South', String((i % 500) + 10)]);
  }
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Simulate bloated Excel !ref range with phantom trailing empty rows
  ws['!ref'] = `A1:C${rowCount + 5000}`;
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Orders');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const file = new File([out], 'large_orders.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const progressEvents: number[] = [];
  const result = await parseSpreadsheetFile(file, (_stage, pct) => progressEvents.push(pct));
  assert.equal(result.error, undefined);
  assert.ok(result.workbook);
  assert.equal(result.workbook.sheets[0].rawRows.length, rowCount + 1, 'Should trim phantom trailing blank rows');
  assert.equal(result.workbook.sheets[0].rawRows[1][0], '0000001', 'Should preserve leading zeros as text');
  assert.ok(progressEvents.length >= 3, 'Should emit progress updates during large parse');
});

test('exports 12,000-row workbook cleanly using scalable column-formatted path', async () => {
  const count = 12_000;
  const headers = ['ID', 'Region', 'Amount'];
  const rows = Array.from({ length: count }, (_, i) => ({
    rowId: `row_${i + 2}`,
    originalRowNumber: i + 2,
    values: { ID: `00${i}`, Region: i % 2 === 0 ? 'East' : 'West', Amount: String((i % 100) + 5) },
    filledCells: {},
  }));
  const profiles = profileColumns(headers, rows);
  const blob = await generateExcelBlob({
    workbook: {
      fileName: 'big_export.xlsx',
      fileSizeBytes: 500_000,
      sha256: 'abc123',
      uploadedAt: new Date().toISOString(),
      sheets: [{ name: 'Data', rawRows: [headers] }],
      selectedSheetIndex: 0,
      headerRowIndex: 0,
    },
    sheetName: 'Data',
    headers,
    originalRows: rows,
    cleanRows: rows,
    excludedRows: [],
    issues: [],
    changeLog: [],
    profiles,
    health: {
      score: 100,
      formula: 'test',
      totalCells: count * 3,
      blankCount: 0,
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
      deductionBlanks: 0,
      deductionCritical: 0,
      deductionWarning: 0,
      deductionInfo: 0,
    },
    reconciliation: verifyReconciliation(count, count, 0),
    insights: [],
    activeFiltersSummary: 'None',
    pdfTheme: 'light',
    pdfPageSize: 'a4',
    chartImages: [],
    includeOriginalInZip: false,
    countryCode: 'US',
    selectedToolkitModuleIds: [2, 4],
  });
  assert.ok(blob.size > 50_000, 'Expected substantial valid .xlsx blob');
});

test('streams 120,000 dense rows in 10,000-row chunks while trimming blanks and keeping leading zeros', async () => {
  const XLSX = await import('xlsx');
  const dataRowCount = 120_000;
  const ws: unknown[][] = new Array(dataRowCount + 2500);
  ws[0] = [{ t: 's', v: 'OrderID' }, { t: 's', v: 'Region' }, { t: 's', v: 'Revenue' }];
  for (let i = 1; i <= dataRowCount; i++) {
    ws[i] = [
      { t: 's', w: `00${String(i).padStart(6, '0')}`, v: `00${String(i).padStart(6, '0')}` },
      { t: 's', v: i % 2 === 0 ? 'Douala' : 'Yaounde' },
      { t: 'n', v: (i % 500) + 1 },
    ];
  }
  // Trailing phantom blank rows should be trimmed automatically
  for (let i = dataRowCount + 1; i < ws.length; i++) {
    ws[i] = [{ t: 's', v: '' }, { t: 's', v: '' }];
  }

  const chunkSizes: number[] = [];
  let totalStreamed = 0;
  let firstDataId = '';
  const result = await extractSheetRowsChunked({
    ws: ws as unknown as Record<string, unknown>,
    sheetName: 'HugeOrders',
    XLSX,
    chunkSize: WORKER_CHUNK_ROWS,
    onChunk: (rows) => {
      chunkSizes.push(rows.length);
      if (!firstDataId && rows.length > 1) firstDataId = rows[1][0];
      totalStreamed += rows.length;
    },
  });

  assert.equal(result.hasData, true);
  assert.equal(result.totalRows, dataRowCount + 1);
  assert.equal(totalStreamed, dataRowCount + 1);
  assert.equal(chunkSizes.length, Math.ceil((dataRowCount + 1) / WORKER_CHUNK_ROWS));
  assert.equal(chunkSizes[0], WORKER_CHUNK_ROWS);
  assert.equal(firstDataId, '00000001');
});

test('cancels in-progress spreadsheet parse cleanly via AbortSignal', async () => {
  const XLSX = await import('xlsx');
  const aoa: string[][] = [['ID', 'Val']];
  for (let i = 0; i < 15_000; i++) aoa.push([`00${i}`, String(i)]);
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  const file = new File([out], 'cancel_me.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const controller = new AbortController();
  const res = await parseSpreadsheetFile(
    file,
    (_stage, pct) => {
      if (pct >= 20) controller.abort();
    },
    { signal: controller.signal },
  );
  assert.equal(res.cancelled, true);
  assert.equal(res.workbook, undefined);
});

test('parseNumericValue handles multi-currency, spaces, k/m suffixes, and flags/clears placeholder zeros in Starting Salary', () => {
  assert.equal(parseNumericValue('$52,000'), 52000);
  assert.equal(parseNumericValue('48 500'), 48500);
  assert.equal(parseNumericValue('65k'), 65000);
  assert.equal(parseNumericValue('FCFA 450,000'), 450000);
  assert.equal(parseNumericValue('0'), 0);
  assert.equal(parseNumericValue('N/A'), null);
  assert.equal(parseNumericValue(''), null);

  const headers = ['Student', 'GPA', 'Starting Salary'];
  const records = [
    { rowId: 'r2', originalRowNumber: 2, values: { Student: 'A', GPA: '3.6', 'Starting Salary': '$52,000' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { Student: 'B', GPA: '3.8', 'Starting Salary': '65k' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 4, values: { Student: 'C', GPA: '3.4', 'Starting Salary': '48 500' }, filledCells: {} },
    { rowId: 'r5', originalRowNumber: 5, values: { Student: 'D', GPA: '3.1', 'Starting Salary': '0' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, records);
  const issues = detectIssues('Graduates', headers, records, profiles, {
    requiredColumns: [],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });
  assert.ok(issues.some((i) => i.rule === 'possible_zero_placeholder' && i.column === 'Starting Salary'));

  const before = computeColumnSummary(records, 'Starting Salary', issues);
  assert.equal(before.min, 0);
  assert.equal(before.zeroCount, 1);
  assert.equal(before.nonZeroMin, 48500);
  assert.ok(before.warning && before.warning.includes('0'));

  const detailsBefore = buildChartDetails(
    {
      id: 'd1',
      title: 'Salary vs GPA',
      type: 'scatter',
      categoryColumn: 'GPA',
      secondaryColumn: 'GPA',
      valueColumn: 'Starting Salary',
      visible: true,
    },
    records,
    profiles,
    getCountryCurrency('US'),
  );
  const minDetail = detailsBefore.find((d) => d.label.startsWith('Smallest'));
  assert.equal(minDetail?.label, 'Smallest (> 0)');
  assert.ok(minDetail?.value.includes('48,500') && minDetail?.value.includes('1 zeros'));

  const fixes = generateSuggestedFixes(headers, records, profiles, [], []);
  const zeroFix = fixes.find((f) => f.type === 'clear_placeholder_zeros');
  assert.ok(zeroFix, 'Should offer user-approved fix to clear 0 placeholders');

  const cleaned = applyApprovedFixes({
    sheet: 'Graduates',
    headers,
    cleanRows: records,
    excludedRows: [],
    fixes: [zeroFix!],
    inputRowCount: records.length,
  });
  assert.equal(cleaned.cleanRows[3].values['Starting Salary'], '');
  const after = computeColumnSummary(cleaned.cleanRows, 'Starting Salary', []);
  assert.equal(after.min, 48500);
  assert.equal(after.zeroCount, 0);
});

test('separated calculated column functions SUM, AVG, MIN, MAX and PCT_DIFF evaluate safely', () => {
  const row = { Base: '$50,000', Bonus: '10k', Allowance: '5 000' };
  assert.equal(evaluateSafeFormula('SUM([Base], [Bonus], [Allowance])', row).value, 65000);
  assert.equal(evaluateSafeFormula('AVG([Base], [Bonus])', row).value, 30000);
  assert.equal(evaluateSafeFormula('MIN([Base], [Bonus], [Allowance])', row).value, 5000);
  assert.equal(evaluateSafeFormula('MAX([Base], [Bonus], [Allowance])', row).value, 50000);
  assert.equal(evaluateSafeFormula('(([Bonus] - [Allowance]) / [Allowance]) * 100', row).value, 100);
});

test('proposeChartForColumns selects fitting ECharts types for What-vs-What combinations', () => {
  const headers = ['Hire Date', 'GPA', 'Starting Salary', 'Department Name'];
  const depts = [
    'Software Engineering',
    'Product Management',
    'Corporate Finance',
    'Business Analytics',
    'Operations Strategy',
    'Customer Experience',
    'Growth Marketing',
  ];
  const sampleRows = depts.map((dept, i) => ({
    rowId: `r${i}`,
    originalRowNumber: i + 2,
    values: {
      'Hire Date': `2024-0${(i % 9) + 1}-15`,
      GPA: String(3.1 + i * 0.1),
      'Starting Salary': `$${52000 + i * 4000}`,
      'Department Name': dept,
    },
    filledCells: {},
  }));
  const profiles = profileColumns(headers, sampleRows);

  assert.equal(proposeChartForColumns('GPA', 'Starting Salary', profiles).proposedType, 'scatter');
  assert.equal(proposeChartForColumns('Hire Date', 'Starting Salary', profiles).proposedType, 'line');
  assert.equal(proposeChartForColumns('Department Name', 'Starting Salary', profiles).proposedType, 'horizontal_bar');
  assert.equal(proposeChartForColumns('__distribution__', 'Starting Salary', profiles).proposedType, 'histogram');

  const qtyPriceHeaders = ['Quantity', 'UnitPrice'];
  const qtyPriceRows = [
    { rowId: 'q1', originalRowNumber: 2, values: { Quantity: '1', UnitPrice: '285000' }, filledCells: {} },
    { rowId: 'q2', originalRowNumber: 3, values: { Quantity: '15', UnitPrice: '15000' }, filledCells: {} },
  ];
  const qtyPriceProfiles = profileColumns(qtyPriceHeaders, qtyPriceRows);
  const qtyPriceProposal = proposeChartForColumns('Quantity', 'UnitPrice', qtyPriceProfiles);
  assert.equal(qtyPriceProposal.proposedType, 'bar');
  assert.equal(qtyPriceProposal.metric, 'avg');
});

test('generateExportZipBlob excludes CHECKSUM_SHA256.txt and original untouched Excel from downloaded ZIP archive', async () => {
  const JSZip = (await import('jszip')).default;
  const headers = ['Student', 'Starting Salary'];
  const rows = [
    { rowId: 'r2', originalRowNumber: 2, values: { Student: 'A', 'Starting Salary': '55000' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { Student: 'B', 'Starting Salary': '62000' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, rows);
  const blob = await generateExportZipBlob({
    workbook: {
      fileName: 'salaries.xlsx',
      fileSizeBytes: 1200,
      sha256: 'deadbeef',
      uploadedAt: new Date().toISOString(),
      rawBytesBase64: btoa('dummy-original-bytes'),
      sheets: [{ name: 'Sheet1', rawRows: [headers] }],
      selectedSheetIndex: 0,
      headerRowIndex: 0,
    },
    sheetName: 'Sheet1',
    headers,
    originalRows: rows,
    cleanRows: rows,
    excludedRows: [],
    issues: [],
    changeLog: [],
    profiles,
    health: {
      score: 100,
      formula: '100',
      totalCells: 4,
      blankCount: 0,
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
      deductionBlanks: 0,
      deductionCritical: 0,
      deductionWarning: 0,
      deductionInfo: 0,
    },
    reconciliation: verifyReconciliation(2, 2, 0),
    insights: [],
    activeFiltersSummary: 'None',
    pdfTheme: 'light',
    pdfPageSize: 'a4',
    chartImages: [],
    includeOriginalInZip: true,
    countryCode: 'US',
    selectedToolkitModuleIds: [4],
  });

  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  const fileNames = Object.keys(zip.files);
  assert.ok(fileNames.some((n) => n.endsWith('DATA_HEALTH_PROFESSIONAL_ANALYSIS.xlsx')));
  assert.ok(fileNames.some((n) => n.endsWith('DATA_HEALTH_PROFESSIONAL_ANALYTICAL_REPORT.pdf')));
  assert.ok(!fileNames.some((n) => /checksum/i.test(n)), 'ZIP must not include CHECKSUM_SHA256.txt');
  assert.ok(!fileNames.some((n) => /original_untouched/i.test(n)), 'ZIP must not include untouched original Excel file');
});

test('detects unit/year numeric columns like duration ("90 min") and release_year and evaluates LOG/POW/MARGIN/PCT_CHANGE', () => {
  assert.equal(parseNumericValue('90 min'), 90);
  assert.equal(parseNumericValue('2 Seasons'), 2);
  assert.equal(parseNumericValue('2021-05-04'), null);
  assert.equal(parseNumericValue('#VALUE!'), null);

  const headers = ['show_id', 'title', 'release_year', 'duration', 'rating_score', 'budget'];
  const rows = [
    { rowId: 'r2', originalRowNumber: 2, values: { show_id: '001', title: 'Alpha', release_year: '2021', duration: '95 min', rating_score: '8.2', budget: '$20,000' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { show_id: '002', title: 'Beta', release_year: '2022', duration: '110 min', rating_score: '8.8', budget: '$35,000' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 4, values: { show_id: '003', title: 'Gamma', release_year: '2020', duration: '2 Seasons', rating_score: '7.9', budget: '$15,000' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, rows);
  const yearProf = profiles.find((p) => p.name === 'release_year');
  const durProf = profiles.find((p) => p.name === 'duration');
  const scoreProf = profiles.find((p) => p.name === 'rating_score');
  const budgetProf = profiles.find((p) => p.name === 'budget');

  assert.equal(yearProf?.type, 'number');
  assert.equal(durProf?.type, 'number');
  assert.equal(scoreProf?.type, 'number');
  assert.equal(budgetProf?.type, 'currency');

  const rowVals = rows[0].values;
  assert.ok(Math.abs((evaluateSafeFormula('LOG([duration])', { duration: '100' }).value ?? 0) - 2) < 1e-6);
  assert.equal(evaluateSafeFormula('POW([rating_score], 2)', { rating_score: '4' }).value, 16);
  assert.equal(evaluateSafeFormula('MARGIN([budget], [cost])', { budget: '200', cost: '150' }).value, 25);
  assert.equal(evaluateSafeFormula('PCT_CHANGE([a], [b])', { a: '100', b: '125' }).value, 25);
  assert.equal(evaluateSafeFormula('[duration] / 60', rowVals).value, 95 / 60);
});

test('ML readiness plan and generated Python/R scripts prepare scikit-learn & tidymodels workflows', async () => {
  const wb = await createCallCenterPortfolioWorkbook();
  const sheet = wb.sheets[0];
  const { headers, records } = buildRecordsFromSheet(sheet.rawRows, 0);
  const profiles = profileColumns(headers, records);
  const input = { fileName: wb.fileName, sheetName: sheet.name, headers, rows: records, profiles };

  const ml = buildMlReadinessPlan(input);
  assert.ok(ml.readinessScore >= 40 && ml.readinessScore <= 100);
  assert.ok(ml.targetColumn !== null);
  assert.equal(ml.trainRows + ml.testRows, records.length);

  const pyScript = generatePythonAnalysisScript(input);
  assert.ok(pyScript.includes('from sklearn.model_selection import train_test_split'));
  assert.ok(pyScript.includes('RandomForest'));

  const rScript = generateRAnalysisScript(input);
  assert.ok(rScript.includes('library(tidymodels)'));
  assert.ok(rScript.includes('initial_split'));
});

test('Excel export excludes Excel Toolkit worksheet and chart explainers generate clear stories & titles', async () => {
  const XLSX = await import('xlsx');
  const headers = ['Category', 'Revenue', 'Cost'];
  const rows = [
    { rowId: 'r2', originalRowNumber: 2, values: { Category: 'Cloud', Revenue: '12000', Cost: '4000' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { Category: 'Support', Revenue: '8000', Cost: '2500' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 4, values: { Category: 'Training', Revenue: '4500', Cost: '1200' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, rows);
  const savedCharts = [
    {
      id: 'c1',
      title: 'Revenue Comparison Across Category',
      type: 'bar' as const,
      categoryColumn: 'Category',
      valueColumn: 'Revenue',
      visible: true,
      explanation: 'Cloud leads with $12,000.',
    },
  ];

  const xlsxBlob = await generateExcelBlob({
    workbook: {
      fileName: 'revenue.xlsx',
      fileSizeBytes: 2400,
      sha256: 'abc',
      uploadedAt: new Date().toISOString(),
      sheets: [{ name: 'Data', rawRows: [headers] }],
      selectedSheetIndex: 0,
      headerRowIndex: 0,
    },
    sheetName: 'Data',
    headers,
    originalRows: rows,
    cleanRows: rows,
    excludedRows: [],
    issues: [],
    changeLog: [],
    profiles,
    health: {
      score: 100,
      formula: '100',
      totalCells: 9,
      blankCount: 0,
      criticalCount: 0,
      warningCount: 0,
      infoCount: 0,
      deductionBlanks: 0,
      deductionCritical: 0,
      deductionWarning: 0,
      deductionInfo: 0,
    },
    reconciliation: verifyReconciliation(3, 3, 0),
    insights: [],
    activeFiltersSummary: 'None',
    pdfTheme: 'light',
    pdfPageSize: 'a4',
    chartImages: [],
    savedCharts,
    includeOriginalInZip: false,
    countryCode: 'US',
    selectedToolkitModuleIds: [1, 2, 3, 4],
  });

  const parsedOut = XLSX.read(await xlsxBlob.arrayBuffer(), { type: 'array' });
  assert.ok(!parsedOut.SheetNames.some((n) => /toolkit/i.test(n)), 'Excel Toolkit tab must NOT exist in exported .xlsx');
  assert.deepEqual(parsedOut.SheetNames, ['Dashboard', 'Clean Data']);

  // Verify Clean Data has records only (no TOTAL row)
  const cleanSheetRows = XLSX.utils.sheet_to_json<string[]>(parsedOut.Sheets['Clean Data'], { header: 1 });
  assert.equal(cleanSheetRows.length, rows.length + 1, 'Clean Data must have only header + record rows (no TOTAL row)');
  assert.ok(
    !cleanSheetRows.some((r) => r.some((cell) => String(cell).trim().toUpperCase() === 'TOTAL')),
    'Clean Data must not contain a TOTAL row',
  );

  const story = buildDetailedChartExplanation(savedCharts[0], rows, profiles, getCountryCurrency('US'));
  assert.ok(story.includes('Cloud') && story.includes('leads'));

  const fallbackTitle = buildFallbackBestChartTitle('bar', 'Category', 'Revenue');
  assert.ok(fallbackTitle.includes('Revenue') && fallbackTitle.includes('Category'));

  const fallbackStory = buildFallbackChartExplanation({
    type: 'scatter',
    categoryColumn: 'Cost',
    valueColumn: 'Revenue',
    statsSummary: '3 matching rows checked.',
  });
  assert.ok(fallbackStory.includes('Cost') && fallbackStory.includes('Revenue'));

  // Best-only alternatives for categorical bar exclude incompatible types like scatter & line
  const barProp = proposeChartForColumns('Category', 'Revenue', profiles);
  assert.ok(!barProp.alternatives.includes('scatter'));
  assert.ok(!barProp.alternatives.includes('line'));
});

test('non-additive roles (id, year, score, age) block SUM and blank health score is never 100%', () => {
  const headers = ['Student_ID', 'Grad_Year', 'Age', 'CGPA_Score', 'Salary'];
  const rows = [
    { rowId: 'r2', originalRowNumber: 2, values: { Student_ID: '1001', Grad_Year: '2024', Age: '22', CGPA_Score: '3.8', Salary: '60000' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { Student_ID: '1002', Grad_Year: '2024', Age: '23', CGPA_Score: '3.5', Salary: '' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 4, values: { Student_ID: '1003', Grad_Year: '2025', Age: '21', CGPA_Score: '3.9', Salary: '72000' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, rows);
  const idProf = profiles.find((p) => p.name === 'Student_ID')!;
  const yearProf = profiles.find((p) => p.name === 'Grad_Year')!;
  const scoreProf = profiles.find((p) => p.name === 'CGPA_Score')!;
  const salProf = profiles.find((p) => p.name === 'Salary')!;

  assert.equal(idProf.role, 'id');
  assert.equal(yearProf.role, 'year');
  assert.equal(scoreProf.role, 'score');
  assert.equal(salProf.role, 'measure');

  assert.equal(computeColumnSummary(rows, 'Student_ID', [], idProf).sum, null);
  assert.equal(computeColumnSummary(rows, 'Grad_Year', [], yearProf).sum, null);
  assert.equal(computeColumnSummary(rows, 'Age', [], profiles.find((p) => p.name === 'Age')).sum, null);
  assert.equal(computeColumnSummary(rows, 'CGPA_Score', [], scoreProf).sum, null);
  assert.equal(computeColumnSummary(rows, 'Salary', [], salProf).sum, 132000);

  const issues = detectIssues('Students', headers, rows, profiles, {
    requiredColumns: [],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });
  const health = calculateHealthScore(headers, rows, issues);
  assert.equal(health.blankCount, 1);
  assert.ok(health.score < 100, 'Health score must never be 100% when any cell is blank');

  const scorecard = computeColumnQualityScorecards(headers, rows, profiles, issues);
  const salRow = scorecard.find((s) => s.column === 'Salary');
  assert.equal(salRow?.blankCount, 1);
});

test('domain logic handles Film/TV multi-value splitting, Student Careers placed salary, chart slice caps, and final checks', () => {
  // 1. Film/TV domain
  const filmHeaders = ['show_id', 'type', 'title', 'country', 'listed_in', 'release_year', 'duration', 'rating'];
  const filmRows = [
    { rowId: 'f1', originalRowNumber: 2, values: { show_id: 's1', type: 'Movie', title: 'Alpha', country: 'United States, France', listed_in: 'Drama, Thriller', release_year: '2021', duration: '110 min', rating: 'PG-13' }, filledCells: {} },
    { rowId: 'f2', originalRowNumber: 3, values: { show_id: 's2', type: 'TV Show', title: 'Beta', country: 'United States', listed_in: 'Comedy', release_year: '2022', duration: '2 Seasons', rating: 'TV-MA' }, filledCells: {} },
    { rowId: 'f3', originalRowNumber: 4, values: { show_id: 's3', type: 'Movie', title: 'Gamma', country: 'France', listed_in: 'Drama', release_year: '2020', duration: '95 min', rating: 'PG-13' }, filledCells: {} },
  ];
  const filmProfiles = profileColumns(filmHeaders, filmRows);
  assert.equal(detectDatasetDomain(filmHeaders).key, 'film_tv');
  const filmKpis = computeDomainKpis(filmRows, filmProfiles, 'film_tv', getCountryCurrency('US'));
  assert.ok(filmKpis.some((k) => k.id === 'kpi_type_mix' && k.value.includes('2')));
  assert.ok(filmKpis.some((k) => k.id === 'kpi_movie_runtime'));
  const filmCharts = buildExecutiveDashboardCharts(filmHeaders, filmRows, filmProfiles, 'film_tv');
  assert.ok(filmCharts.length >= 4 && filmCharts.length <= 6);

  // 2. Student Careers domain (excludes unplaced 0 salary from placed median salary)
  const stuHeaders = ['student_id', 'major', 'cgpa', 'internships', 'placed', 'starting_salary'];
  const stuRows = [
    { rowId: 's1', originalRowNumber: 2, values: { student_id: 'ST01', major: 'CS', cgpa: '3.8', internships: '2', placed: 'Yes', starting_salary: '80000' }, filledCells: {} },
    { rowId: 's2', originalRowNumber: 3, values: { student_id: 'ST02', major: 'CS', cgpa: '3.6', internships: '1', placed: 'Yes', starting_salary: '60000' }, filledCells: {} },
    { rowId: 's3', originalRowNumber: 4, values: { student_id: 'ST03', major: 'Arts', cgpa: '3.0', internships: '0', placed: 'No', starting_salary: '0' }, filledCells: {} },
  ];
  const stuProfiles = profileColumns(stuHeaders, stuRows);
  assert.equal(detectDatasetDomain(stuHeaders).key, 'student_career');
  const stuKpis = computeDomainKpis(stuRows, stuProfiles, 'student_career', getCountryCurrency('US'));
  const placedSalKpi = stuKpis.find((k) => k.id === 'kpi_placed_salary');
  assert.ok(placedSalKpi?.value.includes('70,000'), `Placed median salary should exclude unplaced 0 (got ${placedSalKpi?.value})`);

  // 3. Top 10 + Other and max 5 pie slices
  const twelveGroups = Array.from({ length: 12 }, (_, i) => ({
    group: `Cat_${i + 1}`,
    count: 12 - i,
    includedRows: 12 - i,
    excludedRows: 0,
    sum: (12 - i) * 100,
    average: 100,
    metricValue: (12 - i) * 100,
    sharePct: 100 / 12,
  }));
  const top10Other = applyTop10AndOther(twelveGroups);
  assert.equal(top10Other.length, 11);
  assert.equal(top10Other[10].group, 'Other (2)');

  const max5 = applyMax5PieSlices(twelveGroups);
  assert.equal(max5.length, 5);
  assert.equal(max5[4].group, 'Other (8)');

  // 4. Final verification checks fail if ungrounded "revenue" claim is injected without a revenue column
  const badChecks = evaluateFinalChecks({
    reconciliation: verifyReconciliation(3, 3, 0),
    profiles: stuProfiles,
    issues: [],
    cleanRows: stuRows,
    originalRows: stuRows,
    hasRevenueColumn: false,
    statementsText: 'Total revenue increased this quarter.',
    chartsCount: 4,
    kpisCount: 5,
  });
  assert.equal(badChecks.checks.find((c) => c.id === 'chk_domain_revenue')?.passed, false);
});

test('large 120,000-row analysis pipeline caches repeated passes and invalidates cleanly on row updates', () => {
  const headers = ['Order_ID', 'Order_Date', 'Category', 'Units', 'Revenue'];
  const categories = ['Electronics', 'Software', 'Services', 'Hardware'];
  const bigRows = new Array(120000);
  for (let i = 0; i < 120000; i++) {
    const month = String((i % 12) + 1).padStart(2, '0');
    const day = String((i % 28) + 1).padStart(2, '0');
    bigRows[i] = {
      rowId: `b_${i}`,
      originalRowNumber: i + 2,
      values: {
        Order_ID: `ORD-${100000 + i}`,
        Order_Date: `2025-${month}-${day}`,
        Category: categories[i % categories.length],
        Units: String((i % 15) + 1),
        Revenue: String(((i % 250) + 10) * 12),
      },
      filledCells: {},
    };
  }

  const t0 = performance.now();
  const profiles = profileColumns(headers, bigRows);
  const issues = detectIssues('Orders', headers, bigRows, profiles, {
    requiredColumns: [],
    ranges: {},
    allowedValues: {},
    disallowNegative: [],
  });
  const health = calculateHealthScore(headers, bigRows, issues);
  const fixes = generateSuggestedFixes(headers, bigRows, profiles, [], []);
  const adv = computeAdvancedStats(bigRows, 'Revenue');
  const reg = computeLinearRegression(bigRows, 'Units', 'Revenue');
  const grp = computeGroupBy(bigRows, 'Category', 'Revenue', { metric: 'sum' });
  const growth = computeMonthlyGrowth(bigRows, 'Order_Date', 'Revenue', 'sum');
  const firstPassMs = performance.now() - t0;

  assert.equal(health.score, 100);
  assert.ok(Array.isArray(fixes));
  assert.ok(adv && adv.count === 120000);
  assert.equal(reg.n, 120000);
  assert.equal(grp.length, 4);
  assert.equal(growth.length, 12);
  assert.ok(firstPassMs < 4000, `Expected 120k first pass < 4000ms, got ${firstPassMs.toFixed(1)}ms`);

  // Second pass hits WeakMap caches in a few milliseconds
  const t1 = performance.now();
  const profilesCached = profileColumns(headers, bigRows);
  const advCached = computeAdvancedStats(bigRows, 'Revenue');
  const grpCached = computeGroupBy(bigRows, 'Category', 'Revenue', { metric: 'sum' });
  const growthCached = computeMonthlyGrowth(bigRows, 'Order_Date', 'Revenue', 'sum');
  const secondPassMs = performance.now() - t1;
  assert.equal(profilesCached, profiles);
  assert.equal(advCached, adv);
  assert.equal(grpCached, grp);
  assert.equal(growthCached, growth);
  assert.ok(secondPassMs < 100, `Expected cached pass < 100ms, got ${secondPassMs.toFixed(1)}ms`);

  // Mutated copy (simulating clean step edit) must produce a fresh cache result
  const editedRows = bigRows.slice();
  editedRows[0] = {
    ...bigRows[0],
    values: { ...bigRows[0].values, Revenue: '999999' },
  };
  const editedSummary = computeColumnSummary(editedRows, 'Revenue', []);
  assert.ok((editedSummary.max ?? 0) === 999999, 'New rows array must bypass old WeakMap numeric cache');
});

test('2-digit CSV dates parse cleanly and non-aliasing scatter sampling avoids periodic collapse', () => {
  assert.equal(parseDateInfo('5/17/25').iso, '2025-05-17');
  assert.equal(parseDateInfo('12/5/99').iso, '1999-12-05');
  assert.equal(parseDateInfo('2025-05-17').iso, '2025-05-17');

  // Construct 60,000 rows with cycles of length 18 and 40 (previously aliased to 8 points under % 40)
  const periodicRows = new Array(60000);
  for (let i = 0; i < 60000; i++) {
    const units = ((i % 18) + 1) + ((i % 5) * 0.25);
    const rev = units * 120 + (i % 7) * 15;
    periodicRows[i] = {
      rowId: `p_${i}`,
      originalRowNumber: i + 2,
      values: {
        Order_Date: `5/${(i % 28) + 1}/25`,
        Region: ['North America', 'Europe', 'Asia', 'Latin America'][i % 4],
        Units: units.toFixed(2),
        Revenue: rev.toFixed(2),
      },
      filledCells: {},
    };
  }

  const growth = computeMonthlyGrowth(periodicRows, 'Order_Date', 'Revenue', 'sum');
  assert.equal(growth.length, 1);
  assert.equal(growth[0].period, '2025-05');

  const corr = computeCorrelation(periodicRows, 'Units', 'Revenue');
  assert.equal(corr.includedPairs, 60000);
  assert.ok(corr.r !== null && corr.r > 0.95);
  assert.ok(corr.points.length >= 1000, `Expected dense scatter sample >= 1000 points, got ${corr.points.length}`);
  const uniqueX = new Set(corr.points.map((p) => p[0]));
  assert.ok(uniqueX.size >= 18, `Scatter sample must not alias to narrow subset of X values (got ${uniqueX.size})`);
});

test('buildChartOption applies grey+highlight pre-attentive palette, zero baseline, direct labels, and clean decluttering', () => {
  const rows = [
    { rowId: 'r1', originalRowNumber: 2, values: { Date: '2026-01-05', Team: 'CSNM', Enrolment: '148', Hours: '40' }, filledCells: {} },
    { rowId: 'r2', originalRowNumber: 3, values: { Date: '2026-02-05', Team: 'Electricity', Enrolment: '126', Hours: '35' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 4, values: { Date: '2026-03-05', Team: 'Mechanics', Enrolment: '94', Hours: '28' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 5, values: { Date: '2026-04-05', Team: 'Hotel', Enrolment: '83', Hours: '22' }, filledCells: {} },
  ];

  // 1. Vertical sorted bar: highlight #1 (#2A78D6), grey context (#B4B4B4), zero min, direct top labels, hidden Y ticks/grid
  const barOpt = buildChartOption(
    { id: 't1', title: 'CSNM leads', type: 'bar', categoryColumn: 'Team', valueColumn: 'Enrolment', metric: 'sum', visible: true },
    rows,
    false,
  ) as Record<string, unknown>;
  const barSeries = (barOpt.series as Array<Record<string, unknown>>)[0];
  const barData = barSeries.data as Array<{ value: number; itemStyle: { color: string } }>;
  assert.equal(barData[0].value, 148);
  assert.equal(barData[0].itemStyle.color, '#2A78D6');
  assert.equal(barData[1].itemStyle.color, '#B4B4B4');
  const barYAxis = barOpt.yAxis as { min: (v: { min: number }) => number | undefined; splitLine: { show: boolean } };
  assert.equal(barYAxis.min({ min: 83 }), 0);
  assert.equal(barYAxis.splitLine.show, false);
  assert.equal((barOpt.legend as { show: boolean }).show, false);

  // 2. Pie/Donut: legend hidden when directly labelled, starts at 12 o'clock
  const pieOpt = buildChartOption(
    { id: 't2', title: 'Share', type: 'pie', categoryColumn: 'Team', valueColumn: 'Enrolment', metric: 'sum', visible: true },
    rows,
    false,
  ) as Record<string, unknown>;
  assert.equal((pieOpt.legend as { show: boolean }).show, false);
  const pieSeries = (pieOpt.series as Array<Record<string, unknown>>)[0];
  assert.equal(pieSeries.startAngle, 90);

  // 3. Line: clean stroke without rainbow area wash
  const lineOpt = buildChartOption(
    { id: 't3', title: 'Trend', type: 'line', categoryColumn: 'Date', valueColumn: 'Enrolment', metric: 'sum', visible: true },
    rows,
    false,
  ) as Record<string, unknown>;
  const lineSeries = (lineOpt.series as Array<Record<string, unknown>>)[0];
  assert.equal(lineSeries.areaStyle, undefined);

  // 4. Histogram: contiguous bars highlighting modal bin in #2A78D6
  const histOpt = buildChartOption(
    { id: 't4', title: 'Spread', type: 'histogram', categoryColumn: 'Enrolment', valueColumn: 'Enrolment', visible: true },
    rows,
    false,
  ) as Record<string, unknown>;
  const histSeries = (histOpt.series as Array<Record<string, unknown>>)[0];
  assert.equal(histSeries.barWidth, '94%');
  const histData = histSeries.data as Array<{ itemStyle: { color: string } }>;
  assert.ok(histData.some((d) => d.itemStyle.color === '#2A78D6'));

  // 5. Scatter: two series (points in highlight blue, OLS line in warm orange #EB6834)
  const scatterOpt = buildChartOption(
    { id: 't5', title: 'Rel', type: 'scatter', categoryColumn: 'Hours', secondaryColumn: 'Hours', valueColumn: 'Enrolment', visible: true },
    rows,
    false,
  ) as Record<string, unknown>;
  const scatterSeries = scatterOpt.series as Array<Record<string, unknown>>;
  assert.equal(scatterSeries.length, 2);
  assert.equal((scatterSeries[1].lineStyle as { color: string }).color, '#EB6834');
});

