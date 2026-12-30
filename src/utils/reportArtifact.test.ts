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

test('generateExcelBlob produces valid 21-sheet pack with live formulas and preserved Removed_Rows / Raw_Data', async () => {
  const XLSX = await import('xlsx');
  const fixture = makeFixture();
  const blob = await generateExcelBlob(fixture);
  const parsed = XLSX.read(await blob.arrayBuffer(), { type: 'array' });

  assert.equal(parsed.SheetNames.length, 21);
  assert.equal(parsed.SheetNames[0], 'Index');
  assert.equal(parsed.SheetNames[parsed.SheetNames.length - 1], 'Raw_Data');

  // Calculations sheet contains live SUM formula for additive Revenue
  const calcSheet = parsed.Sheets['Calculations'];
  const formulas = Object.values(calcSheet)
    .filter((c): c is { f?: string } => Boolean(c && typeof c === 'object' && 'f' in c))
    .map((c) => String(c.f ?? ''));
  assert.ok(formulas.some((f) => f.startsWith('SUM(')), 'Expected live SUM formula on Calculations sheet');
  assert.ok(formulas.some((f) => f.startsWith('AVERAGE(')), 'Expected live AVERAGE formula on Calculations sheet');

  // Removed_Rows preserves excluded row
  const remRows = XLSX.utils.sheet_to_json<string[]>(parsed.Sheets['Removed_Rows'], { header: 1 });
  assert.equal(remRows.length, 2, 'Removed_Rows must contain header + 1 excluded row');

  // Raw_Data preserves all 6 original rows
  const rawRows = XLSX.utils.sheet_to_json<string[]>(parsed.Sheets['Raw_Data'], { header: 1 });
  assert.equal(rawRows.length, 7, 'Raw_Data must contain header + 6 original rows');
});

test('generatePdfBlob produces a valid multi-section A4 PDF binary', async () => {
  const fixture = makeFixture();
  const pdfBlob = await generatePdfBlob(fixture);
  assert.ok(pdfBlob.size > 5000, 'Expected substantial PDF report blob');
  const headerBytes = new Uint8Array(await pdfBlob.slice(0, 5).arrayBuffer());
  const magic = String.fromCharCode(...headerBytes);
  assert.equal(magic, '%PDF-', 'Generated PDF must start with %PDF- magic header');
});
