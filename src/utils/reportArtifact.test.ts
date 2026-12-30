import test from 'node:test';
import assert from 'node:assert/strict';
import { profileColumns, verifyReconciliation } from './dataEngine';
import { buildAnalysisReportArtifact } from './reportArtifact';
import { generateExcelBlob, generatePdfBlob } from './exporters';
import { DataRowRecord } from '../types/data';

function makeFixture() {
  const headers = ['Order_ID', 'Category', 'Units', 'Revenue', 'Cost', 'Score'];
  const rows: DataRowRecord[] = [
    { rowId: 'r2', originalRowNumber: 2, values: { Order_ID: '001', Category: 'Cloud', Units: '10', Revenue: '1000', Cost: '400', Score: '80' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { Order_ID: '002', Category: 'Cloud', Units: '20', Revenue: '2000', Cost: '800', Score: '85' }, filledCells: {} },
    { rowId: 'r4', originalRowNumber: 4, values: { Order_ID: '003', Category: 'Support', Units: '30', Revenue: '3000', Cost: '1200', Score: '' }, filledCells: {} },
    { rowId: 'r5', originalRowNumber: 5, values: { Order_ID: '004', Category: 'Support', Units: '40', Revenue: '4000', Cost: '1600', Score: '' }, filledCells: {} },
    { rowId: 'r6', originalRowNumber: 6, values: { Order_ID: '005', Category: 'Training', Units: '50', Revenue: '5000', Cost: '2000', Score: '95' }, filledCells: {} },
  ];
  const removed: DataRowRecord[] = [
    { rowId: 'r7', originalRowNumber: 7, values: { Order_ID: '005', Category: 'Training', Units: '50', Revenue: '5000', Cost: '2000', Score: '95' }, filledCells: {}, excludedReason: 'Exact duplicate row' },
  ];
  const profiles = profileColumns(headers, rows);
  const reconciliation = verifyReconciliation(rows.length + removed.length, rows.length, removed.length);
  const health = {
    score: 88,
    formula: '100 - blanks - critical - warnings',
    totalCells: rows.length * headers.length,
    blankCount: 2,
    criticalCount: 0,
    warningCount: 0,
    infoCount: 0,
    deductionBlanks: 12,
    deductionCritical: 0,
    deductionWarning: 0,
    deductionInfo: 0,
  };
  return {
    workbook: {
      fileName: 'sales_audit.xlsx',
      fileSizeBytes: 12000,
      sha256: 'a'.repeat(64),
      uploadedAt: '2026-12-27T12:00:00Z',
      sheets: [{ name: 'Orders', rawRows: [headers] }],
      selectedSheetIndex: 0,
      headerRowIndex: 0,
      countryCode: 'US',
    },
    sheetName: 'Orders',
    headers,
    originalRows: [...rows, ...removed],
    cleanRows: rows,
    excludedRows: removed,
    issues: [],
    changeLog: [
      {
        id: 'c1',
        sheet: 'Orders',
        rowNumber: 7,
        column: 'Order_ID',
        oldValue: 'Order_ID=005 duplicate',
        newValue: 'Moved to Removed_Rows',
        rule: 'User approved duplicate removal',
        timestamp: '2026-12-27T12:01:00Z',
        actionType: 'exclude_row' as const,
      },
    ],
    profiles,
    health,
    reconciliation,
    insights: [],
    activeFiltersSummary: 'None',
    pdfTheme: 'light' as const,
    pdfPageSize: 'a4' as const,
    chartImages: [],
    includeOriginalInZip: false,
    countryCode: 'US',
  };
}

test('buildAnalysisReportArtifact computes 5 sub-scores, >20% unreliable flag, multicollinearity, entropy, and non-additive protection', () => {
  const fixture = makeFixture();
  const artifact = buildAnalysisReportArtifact(fixture);

  // 5 Data Quality sub-scores
  assert.equal(artifact.qualitySubScores.length, 5);
  assert.deepEqual(
    artifact.qualitySubScores.map((s) => s.dimension),
    ['Completeness', 'Uniqueness', 'Validity', 'Consistency', 'Timeliness'],
  );

  // Score has 2/5 = 40% missing -> MUST be flagged unreliable (>20%)
  assert.ok(artifact.unreliableColumns.includes('Score'), 'Score with 40% missing must be flagged UNRELIABLE');

  // Non-additive protection: Score & Order_ID must NOT have numeric sum
  const scoreStat = artifact.numericStats.find((s) => s.column === 'Score');
  assert.ok(scoreStat, 'Score stats should exist');
  assert.equal(scoreStat.sum, null, 'Score role must not be summed');
  const revStat = artifact.numericStats.find((s) => s.column === 'Revenue');
  assert.ok(revStat && revStat.sum === 15000 && revStat.median === 3000 && revStat.p50 === 3000);

  // Perfect correlation Revenue vs Cost -> |r| > 0.8 multicollinear flag
  const pair = artifact.topCorrelationPairs.find(
    (p) => (p.colA === 'Revenue' && p.colB === 'Cost') || (p.colA === 'Cost' && p.colB === 'Revenue'),
  );
  assert.ok(pair, 'Revenue vs Cost correlation pair should exist');
  assert.equal(pair.pearson, 1);
  assert.equal(pair.spearman, 1);
  assert.equal(pair.multicollinear, true);

  // Categorical entropy computed
  const catStat = artifact.categoricalStats.find((c) => c.column === 'Category');
  assert.ok(catStat && catStat.entropy > 1, 'Category entropy should be positive');

  // No date column -> explicit Not applicable reason
  assert.ok(artifact.trendNotApplicableReason?.startsWith('Not applicable'));

  // Zero-loss accounting
  assert.equal(artifact.rowCountOriginal, artifact.rowCountClean + artifact.rowCountRemoved);
  assert.equal(artifact.rawSampleRows.length, 6);
});

test('generateExcelBlob produces 2-sheet pack (Dashboard & Clean Data), strips tracking cols, keeps negatives & profit/loss colors', async () => {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const { generateFullExcelBlob } = await import('./excelExporter');

  const headers = ['Original Row #', '_row_id', '_flags', 'Order_ID', 'Category', 'Profit', 'Cost'];
  const rows: DataRowRecord[] = [
    { rowId: 'r2', originalRowNumber: 2, values: { 'Original Row #': '2', _row_id: 'r2', _flags: 'ok', Order_ID: '001', Category: 'Cloud', Profit: '1000', Cost: '400' }, filledCells: {} },
    { rowId: 'r3', originalRowNumber: 3, values: { 'Original Row #': '3', _row_id: 'r3', _flags: 'loss', Order_ID: '002', Category: 'Hardware', Profit: '-$250', Cost: '900' }, filledCells: {} },
  ];
  const profiles = profileColumns(headers, rows);
  const fixture = {
    ...makeFixture(),
    headers,
    originalRows: rows,
    cleanRows: rows,
    excludedRows: [],
    profiles,
  };

  const blob = await generateFullExcelBlob(fixture, []);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());

  const sheetNames = wb.worksheets.map((w) => w.name);
  assert.deepEqual(sheetNames, ['Dashboard', 'Clean Data']);

  const cleanSheet = wb.getWorksheet('Clean Data')!;
  const headerRowVals = (cleanSheet.getRow(1).values as unknown[]).slice(1).map(String);
  assert.deepEqual(headerRowVals, ['Order_ID', 'Category', 'Profit', 'Cost']);
  assert.ok(!headerRowVals.some((h) => /original row|_row_id|_flags/i.test(h)));

  // Profit positive row 2 -> green fill (FFDCFCE7)
  const profitPosCell = cleanSheet.getRow(2).getCell(3);
  assert.equal(profitPosCell.value, 1000);
  assert.equal((profitPosCell.fill as { fgColor?: { argb?: string } })?.fgColor?.argb, 'FFDCFCE7');

  // Profit negative row 3 -> native -250 & red fill (FFFEE2E2) & minus format
  const profitNegCell = cleanSheet.getRow(3).getCell(3);
  assert.equal(profitNegCell.value, -250);
  assert.equal((profitNegCell.fill as { fgColor?: { argb?: string } })?.fgColor?.argb, 'FFFEE2E2');
  assert.ok(String(profitNegCell.numFmt).includes('-'));
});

test('Sales 2025 Excel Dashboard uses Summary of Sales Dashboard 2025, removes Key Figures Explained, and increases font sizes', async () => {
  const ExcelJSMod = await import('exceljs');
  const ExcelJS = (ExcelJSMod as unknown as { default?: typeof ExcelJSMod }).default ?? ExcelJSMod;
  const { generateFullExcelBlob } = await import('./excelExporter');

  const base = makeFixture();
  const salesFixture = {
    ...base,
    workbook: { ...base.workbook, fileName: 'Sales_Data_2025.xlsx' },
  };
  const blob = await generateFullExcelBlob(salesFixture, []);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());

  const dash = wb.getWorksheet('Dashboard')!;
  assert.ok((dash.getCell('B2').font?.size ?? 0) >= 20, 'Expected larger Dashboard title font size');
  assert.ok((dash.getCell('B7').font?.size ?? 0) >= 18, 'Expected larger Dashboard KPI font size');

  const allDashTexts: string[] = [];
  dash.eachRow((row) => {
    row.eachCell((cell) => {
      if (cell.value !== null && cell.value !== undefined) allDashTexts.push(String(cell.value));
    });
  });
  const joined = allDashTexts.join('\n');
  assert.ok(joined.includes('Summary of Sales Dashboard 2025'));
  assert.ok(!joined.includes('Summary of Answers'));
  assert.ok(!joined.includes('Key Figures Explained'), 'Excel Dashboard must remove Key Figures Explained');
  assert.ok(!/\bQ[1-6]\./.test(joined), 'Excel Dashboard must not include Q1.-Q6. questions answered');
  assert.ok(!joined.includes('(Q1–Q6)'));
});

test('generatePdfBlob omits Verification Status, includes Main Dashboard Values, removes Data Quality & Cleaning Actions, and uses larger fonts', async () => {
  const { inflateSync } = await import('node:zlib');
  const { generateFullPdfBlob } = await import('./pdfExporter');
  const base = makeFixture();
  const salesFixture = {
    ...base,
    workbook: { ...base.workbook, fileName: 'Sales_Data_2025.xlsx' },
  };
  const samplePng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const pdfBlob = await generateFullPdfBlob(salesFixture, [
    {
      title: 'Revenue by Category',
      dataUrl: samplePng,
      explanation: 'Laptops lead revenue across cleaned categories.',
    },
  ]);
  assert.ok(pdfBlob.size > 5000, 'Expected substantial PDF report blob');
  const rawBuf = Buffer.from(await pdfBlob.arrayBuffer());
  const rawLatin1 = rawBuf.toString('latin1');
  assert.ok(rawLatin1.startsWith('%PDF-'), 'Generated PDF must start with %PDF- magic header');

  // Extract & inflate compressed PDF content streams so we can inspect rendered headings & font sizes
  const streamTexts: string[] = [rawLatin1];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(rawLatin1)) !== null) {
    try {
      const startIdx = match.index + match[0].indexOf(match[1]);
      const slice = rawBuf.subarray(startIdx, startIdx + match[1].length);
      streamTexts.push(inflateSync(slice).toString('latin1'));
    } catch {
      // Non-deflate streams (e.g., images) ignored
    }
  }
  const decodedPdf = streamTexts.join('\n');
  assert.ok(decodedPdf.includes('Summary of Sales Dashboard 2025'));
  assert.ok(!decodedPdf.includes('Sales Dashboard 2025 - Summary of Answers'));
  assert.ok(!decodedPdf.includes('Data Quality Report'));
  assert.ok(!decodedPdf.includes('Cleaning Actions Taken'));
  assert.ok(!decodedPdf.includes('Verification Status'), 'PDF must omit Verification Status column');
  assert.ok(decodedPdf.includes('TOTAL REVENUE') && decodedPdf.includes('363,510,200 FCFA'));
  assert.ok(decodedPdf.includes('GROSS PROFIT') && decodedPdf.includes('72,838,000 FCFA'));
  assert.ok(decodedPdf.includes('3. Dashboard Interpretation'));
  assert.ok(!decodedPdf.includes('(Q1-Q6)'));
  assert.ok(decodedPdf.includes('/F2 18 Tf') || decodedPdf.includes('18 Tf'), 'Expected 18pt main title font');
  assert.ok(decodedPdf.includes('11 Tf'), 'Expected 11pt readable body prose font');
});

