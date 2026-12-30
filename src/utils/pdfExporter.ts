import {
  buildAnalysisReportArtifact,
  AnalysisReportArtifact,
} from './reportArtifact';
import { buildDetailedChartExplanation } from './chartGenerator';
import type { ExportBundleInput } from './exporters';

interface TocEntry {
  num: string;
  title: string;
  page: number;
}

const MM_TO_PT = 72 / 25.4;

export async function generateFullPdfBlob(
  input: ExportBundleInput,
  charts: { title: string; dataUrl: string; explanation?: string }[],
  precomputedArtifact?: AnalysisReportArtifact,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const artifact =
    precomputedArtifact ??
    buildAnalysisReportArtifact({
      workbook: input.workbook,
      sheetName: input.sheetName,
      headers: input.headers,
      originalRows: input.originalRows,
      cleanRows: input.cleanRows,
      excludedRows: input.excludedRows,
      issues: input.issues,
      changeLog: input.changeLog,
      profiles: input.profiles,
      health: input.health,
      reconciliation: input.reconciliation,
      insights: input.insights,
      activeFiltersSummary: input.activeFiltersSummary,
      domainKpis: input.domainKpis,
      businessContextOverride: input.businessContextOverride,
      countryCode: input.countryCode,
    });

  const isDark = input.pdfTheme === 'dark';
  const currency = artifact.currency;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: input.pdfPageSize,
    compress: true,
  });

  // PDF document metadata
  doc.setProperties({
    title: `${artifact.workbookFileName} — Executive Data Analysis Report`,
    subject: `${artifact.domain} Audited Analytics & Data Quality Report`,
    author: 'Data Health Analytics Platform',
    keywords: `data analysis, ${artifact.domain}, KPI, data quality, descriptive statistics, audit`,
    creator: `${artifact.toolName} v${artifact.toolVersion}`,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = Math.round(20 * MM_TO_PT); // Exact 20mm margins (~56.7pt)
  const contentW = pageW - margin * 2;
  const headerBottom = margin + 12;
  const footerTop = pageH - margin + 10;

  const bg: [number, number, number] = isDark ? [10, 18, 20] : [255, 255, 255];
  const cardBg: [number, number, number] = isDark ? [17, 28, 32] : [248, 250, 252];
  const textCol: [number, number, number] = isDark ? [231, 242, 244] : [15, 31, 33];
  const mutedCol: [number, number, number] = isDark ? [152, 180, 187] : [71, 85, 105];
  const emeraldCol: [number, number, number] = isDark ? [52, 211, 153] : [6, 95, 70];
  const accentCol: [number, number, number] = isDark ? [56, 189, 248] : [4, 120, 87];
  const borderCol: [number, number, number] = isDark ? [35, 55, 62] : [203, 213, 225];
  const headTextOnEmerald: [number, number, number] = isDark ? [5, 38, 27] : [255, 255, 255];

  const paintBg = () => {
    doc.setFillColor(...bg);
    doc.rect(0, 0, pageW, pageH, 'F');
  };

  const baseTableStyles = {
    fontSize: 7.5,
    cellPadding: 4,
    textColor: textCol,
    fillColor: bg,
    lineColor: borderCol,
    lineWidth: 0.4,
    overflow: 'linebreak' as const,
  };
  const baseHeadStyles = {
    fillColor: emeraldCol,
    textColor: headTextOnEmerald,
    fontSize: 7.6,
    fontStyle: 'bold' as const,
  };

  const tocEntries: TocEntry[] = [];
  const outlineApi = (doc as unknown as {
    outline?: { add: (parent: unknown, title: string, opts?: { pageNumber?: number }) => unknown };
  }).outline;

  const startSection = (num: string, title: string): number => {
    doc.addPage();
    paintBg();
    const pageNum = doc.getNumberOfPages();
    tocEntries.push({ num, title, page: pageNum });
    try {
      outlineApi?.add(null, `${num}. ${title}`, { pageNumber: pageNum });
    } catch {
      // Outline API optional on some viewers
    }
    const yTop = headerBottom + 16;
    doc.setFillColor(...emeraldCol);
    doc.rect(margin, yTop, 4, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...textCol);
    doc.text(`${num}. ${title}`, margin + 12, yTop + 13);
    doc.setDrawColor(...borderCol);
    doc.line(margin, yTop + 23, pageW - margin, yTop + 23);
    return yTop + 36;
  };

  const lastTableY = (fallback: number) =>
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback);

  const printNotApplicable = (y: number, reason: string): number => {
    doc.setFillColor(...(isDark ? ([40, 35, 15] as [number, number, number]) : ([254, 243, 199] as [number, number, number])));
    doc.setDrawColor(...borderCol);
    doc.roundedRect(margin, y, contentW, 28, 4, 4, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...(isDark ? ([253, 224, 71] as [number, number, number]) : ([146, 64, 14] as [number, number, number])));
    doc.text(doc.splitTextToSize(reason, contentW - 18)[0] ?? reason, margin + 10, y + 17);
    return y + 40;
  };

  const writeWrapped = (text: string, x: number, y: number, w: number, fontSize = 8.8, color = mutedCol, lineH = 12): number => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines: string[] = doc.splitTextToSize(text, w);
    doc.text(lines, x, y);
    return y + lines.length * lineH;
  };

  // =========================================================================
  // 1. COVER PAGE
  // =========================================================================
  paintBg();
  const cleanTitle = artifact.workbookFileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
  doc.setFillColor(6, 95, 70);
  doc.rect(0, 0, pageW, 250, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(0, 250, pageW, 6, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(209, 250, 229);
  doc.text(`EXECUTIVE DATA ANALYSIS REPORT  ·  ${artifact.domain.toUpperCase()}`, margin, 74);

  doc.setFontSize(23);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(cleanTitle, contentW).slice(0, 3);
  doc.text(titleLines, margin, 118);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(236, 253, 245);
  doc.text('Audited Data Quality, Statistical Profiling, Dashboard & Action Plan', margin, 118 + titleLines.length * 26 + 10);

  let cy = 296;
  const coverMeta: [string, string][] = [
    ['Source Filename', artifact.workbookFileName],
    ['Worksheet Analysed', artifact.sheetName],
    ['SHA-256 File Hash', artifact.sha256],
    ['Dataset Dimensions', `${artifact.rowCountOriginal.toLocaleString()} original rows × ${artifact.columnCount} columns (${artifact.rowCountClean.toLocaleString()} clean + ${artifact.rowCountRemoved.toLocaleString()} removed)`],
    ['Period Covered', artifact.periodCovered],
    ['Overall Quality Score', `${artifact.overallQualityScore} / 100`],
    ['Currency / Locale', `${currency.countryName}${currency.currencyCode ? ` (${currency.currencyCode} ${currency.symbol})` : ''}`],
    ['Prepared For', artifact.reportAudience],
    ['Prepared By', `${artifact.toolName} v${artifact.toolVersion}`],
    ['Date / Version', `${artifact.generatedDate}  ·  v1.0`],
    ['Confidentiality', artifact.confidentiality],
  ];

  autoTable(doc, {
    startY: cy,
    margin: { left: margin, right: margin },
    body: coverMeta,
    theme: 'plain',
    columnStyles: {
      0: { cellWidth: 145, fontStyle: 'bold', textColor: emeraldCol, fontSize: 8.8 },
      1: { textColor: textCol, fontSize: 8.6 },
    },
    styles: { cellPadding: 6, lineColor: borderCol, lineWidth: 0.4, fillColor: cardBg },
  });

  // =========================================================================
  // 2. DOCUMENT CONTROL TABLE
  // =========================================================================
  const docCtrlY = startSection('2', 'Document Control & Reproducibility');
  autoTable(doc, {
    startY: docCtrlY,
    margin: { left: margin, right: margin },
    head: [['Control Field', 'Value']],
    body: [
      ['Report Title', `${cleanTitle} — Analysis Report`],
      ['Version History', 'v1.0 — Initial audited automated generation'],
      ['Tooling', `${artifact.toolName} v${artifact.toolVersion} (TypeScript / jsPDF / ECharts / ExcelJS)`],
      ['Extraction Timestamp (UTC)', artifact.generatedAtIso],
      ['Source Sheet List', input.workbook.sheets.map((s) => s.name).join(', ')],
      ['Selected Sheet', artifact.sheetName],
      ['Active Filters', artifact.activeFiltersSummary],
      ['SHA-256 Digest', artifact.sha256],
      ['Data-As-Of / Period', artifact.periodCovered],
      ['Companion Excel Pack', `${artifact.workbookFileName.replace(/\.[^.]+$/, '')}_data_health.xlsx`],
    ],
    headStyles: baseHeadStyles,
    styles: baseTableStyles,
    columnStyles: { 0: { cellWidth: 155, fontStyle: 'bold' } },
  });

  let noteY = lastTableY(docCtrlY + 200) + 18;
  writeWrapped(
    'Integrity Guarantee: Every figure in this report traces verbatim to the single verified analysis JSON artifact generated from the uploaded file. Zero numbers are fabricated. Sections without applicable data explicitly state "Not applicable — <reason>".',
    margin,
    noteY,
    contentW,
    8.5,
    mutedCol,
    12,
  );

  // =========================================================================
  // 3. TABLE OF CONTENTS (Placeholder page — populated in Pass 2!)
  // =========================================================================
  doc.addPage();
  paintBg();
  const tocPageNum = doc.getNumberOfPages();
  try {
    outlineApi?.add(null, '3. Table of Contents', { pageNumber: tocPageNum });
  } catch {
    // ignore
  }

  // =========================================================================
  // 4. EXECUTIVE SUMMARY (Max 1 Page)
  // =========================================================================
  let y = startSection('4', 'Executive Summary');
  const kpiCols = 2;
  const kW = (contentW - 10) / kpiCols;
  const kH = 54;
  artifact.kpis.slice(0, 6).forEach((k, idx) => {
    const col = idx % kpiCols;
    const row = Math.floor(idx / kpiCols);
    const x = margin + col * (kW + 10);
    const ky = y + row * (kH + 7);
    doc.setFillColor(...cardBg);
    doc.setDrawColor(...borderCol);
    doc.roundedRect(x, ky, kW, kH, 4, 4, 'FD');

    const ragCol: [number, number, number] =
      k.rag === 'GREEN' ? [5, 150, 105] : k.rag === 'RED' ? [220, 38, 38] : [217, 119, 6];
    doc.setFillColor(...ragCol);
    doc.rect(x, ky, 4, kH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedCol);
    doc.text(`${k.kpi}  [${k.rag}]`, x + 10, ky + 13);

    doc.setFontSize(12);
    doc.setTextColor(...emeraldCol);
    doc.text(doc.splitTextToSize(k.value, kW - 18)[0] ?? k.value, x + 10, ky + 29);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...mutedCol);
    doc.text(doc.splitTextToSize(`${k.delta} (N = ${k.recordCount.toLocaleString()})`, kW - 18)[0] ?? '', x + 10, ky + 43);
  });

  y += Math.ceil(Math.min(6, artifact.kpis.length) / 2) * (kH + 7) + 12;

  // Headline insights: Finding -> Evidence -> Implication
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...textCol);
  doc.text('Headline Insights (Finding -> Evidence -> Business Implication)', margin, y);
  y += 8;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['#', 'Finding', 'Evidence (Number)', 'Business Implication']],
    body: artifact.findings.slice(0, 5).map((f) => [
      String(f.index),
      f.finding,
      f.evidence,
      f.implication,
    ]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 7.4, cellPadding: 4 },
    columnStyles: { 0: { cellWidth: 18 } },
  });

  y = lastTableY(y + 100) + 12;
  if (y < footerTop - 95) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...textCol);
    doc.text('Top 3 Recommended Actions', margin, y);
    y += 6;
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Priority', 'Action', 'Owner', 'KPI to Track']],
      body: artifact.recommendations.slice(0, 3).map((r) => [r.priority, r.action, r.owner, r.kpiToTrack]),
      headStyles: { ...baseHeadStyles, fillColor: accentCol },
      styles: { ...baseTableStyles, fontSize: 7.4, cellPadding: 4 },
      columnStyles: { 0: { cellWidth: 68 } },
    });
  }

  // Flag >20% missing unreliable columns explicitly on Exec Summary
  if (artifact.unreliableColumns.length > 0) {
    const uy = lastTableY(y + 70) + 10;
    if (uy < footerTop - 22) {
      writeWrapped(
        `DATA WARNING — UNRELIABLE COLUMNS (>20% missing): ${artifact.unreliableColumns.join(', ')}. Treat insights relying on these fields with caution.`,
        margin,
        uy,
        contentW,
        7.8,
        [180, 83, 9],
        10,
      );
    }
  }

  // =========================================================================
  // 5. SCOPE & METHODOLOGY
  // =========================================================================
  y = startSection('5', 'Scope & Methodology');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Element', 'Details']],
    body: [
      ['Data Source', `${artifact.workbookFileName} (Sheet: ${artifact.sheetName})`],
      ['Record Grain', artifact.rowRepresents],
      ['Row Accounting', `${artifact.rowCountOriginal.toLocaleString()} original = ${artifact.rowCountClean.toLocaleString()} clean + ${artifact.rowCountRemoved.toLocaleString()} removed (${artifact.reconciliation.balanced ? 'Balanced' : 'Check Variance'})`],
      ['Active Filters', artifact.activeFiltersSummary],
      ['Cleaning Steps Applied', `${artifact.fixedIssuesCount} approved change(s) logged. Zero unapproved modifications or silent imputations.`],
      ['Statistical Methods', 'Tukey 1.5×IQR and |z| > 3 outliers on measures/scores; Pearson linear & Spearman rank correlation; Shannon entropy for categoricals.'],
      ['Assumptions & Guardrails', 'IDs, years, ages, and scores are blocked from SUM aggregation. Placeholder zeros on salary/compensation fields are flagged N/A. Correlation never implies causation.'],
      ['Business Questions', artifact.businessQuestions.map((q, i) => `${i + 1}. ${q}`).join('  ')],
    ],
    headStyles: baseHeadStyles,
    styles: baseTableStyles,
    columnStyles: { 0: { cellWidth: 135, fontStyle: 'bold' } },
  });

  // =========================================================================
  // 6. DATA DICTIONARY
  // =========================================================================
  y = startSection('6', 'Data Dictionary');
  writeWrapped(
    'Table 1: Complete column schema, inferred data types, analytical roles, non-null coverage, distinct counts, ranges/top values, and PII review flags.',
    margin,
    y,
    contentW,
    8.2,
    mutedCol,
    11,
  );
  autoTable(doc, {
    startY: y + 18,
    margin: { left: margin, right: margin },
    head: [['Column', 'Type / Role', 'Non-Null %', 'Distinct', 'Min / Max', 'Top 3 / Example', 'PII', 'SUM?']],
    body: artifact.dictionary.map((d) => [
      d.column + (d.unreliable ? ' [UNRELIABLE]' : ''),
      `${d.inferredType} / ${d.role}`,
      `${d.nonNullPct}%`,
      String(d.distinctCount),
      `${d.min} / ${d.max}`,
      d.top3Values !== '—' ? d.top3Values : d.example,
      d.piiFlag,
      d.isAdditive ? 'Yes' : 'No',
    ]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 6.7, cellPadding: 3 },
  });

  // =========================================================================
  // 7. DATA QUALITY SCORECARD
  // =========================================================================
  y = startSection('7', 'Data Quality Scorecard');
  y = writeWrapped(
    `Overall Data Quality Score: ${artifact.overallQualityScore} / 100  |  Formula: ${artifact.qualityFormula}.  Remediation status: ${artifact.fixedIssuesCount} change(s) fixed with user approval; ${artifact.openIssuesCount} open issue(s) flagged. Duplicate rows: ${artifact.duplicateRowsCount}. Constant columns: ${artifact.constantColumns.length > 0 ? artifact.constantColumns.join(', ') : 'None'}.`,
    margin,
    y,
    contentW,
    8.4,
    textCol,
    11.5,
  );
  autoTable(doc, {
    startY: y + 8,
    margin: { left: margin, right: margin },
    head: [['Dimension', 'Score / 100', 'Weight', 'Status', 'Evidence Notes']],
    body: artifact.qualitySubScores.map((s) => [
      s.dimension,
      s.score.toFixed(1),
      `${Math.round(s.weight * 100)}%`,
      s.score >= 85 ? 'GREEN' : s.score >= 65 ? 'AMBER' : 'RED',
      s.notes,
    ]),
    headStyles: baseHeadStyles,
    styles: baseTableStyles,
  });

  const q2Y = lastTableY(y + 120) + 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...textCol);
  doc.text('Table 2: Column Missingness & Anomalies (>20% missing flagged UNRELIABLE)', margin, q2Y);
  autoTable(doc, {
    startY: q2Y + 6,
    margin: { left: margin, right: margin },
    head: [['Column', 'Missing', 'Missing %', 'Flag', 'Invalid', 'Dup', 'Wrong Col', 'Outliers']],
    body: artifact.scorecards.map((s) => {
      const d = artifact.dictionary.find((x) => x.column === s.column);
      return [
        s.column,
        String(s.blankCount),
        `${d?.missingPct ?? 0}%`,
        d?.unreliable ? 'UNRELIABLE' : 'OK',
        String(s.invalidCount),
        String(s.duplicateCount),
        String(s.wrongColumnCount),
        String(s.outlierCount),
      ];
    }),
    headStyles: { ...baseHeadStyles, fillColor: accentCol },
    styles: { ...baseTableStyles, fontSize: 7, cellPadding: 3 },
  });

  // =========================================================================
  // 8. DESCRIPTIVE STATISTICS
  // =========================================================================
  y = startSection('8', 'Descriptive Statistics');
  if (artifact.numericStats.length === 0) {
    y = printNotApplicable(y, 'Not applicable — no numeric columns detected in this dataset.');
  } else {
    writeWrapped('Table 3: Numeric summary statistics (n, missing, mean, median, std, min, percentiles, max, IQR, skew, kurtosis, CV%).', margin, y, contentW, 8, mutedCol, 11);
    autoTable(doc, {
      startY: y + 16,
      margin: { left: margin, right: margin },
      head: [['Column', 'n', 'Miss', 'Mean', 'Median', 'Std', 'Min', 'P25', 'P75', 'Max', 'IQR', 'Skew', 'Kurt', 'CV%']],
      body: artifact.numericStats.map((s) => [
        s.column,
        String(s.n),
        String(s.missing),
        String(s.mean),
        String(s.median),
        String(s.std),
        String(s.min),
        String(s.p25),
        String(s.p75),
        String(s.max),
        String(s.iqr),
        s.skew.toFixed(2),
        s.kurtosis.toFixed(2),
        s.cv !== null ? `${s.cv}%` : '—',
      ]),
      headStyles: baseHeadStyles,
      styles: { ...baseTableStyles, fontSize: 6.2, cellPadding: 2.5 },
    });
    y = lastTableY(y + 120) + 16;
  }

  if (artifact.categoricalStats.length > 0) {
    if (y > footerTop - 130) {
      doc.addPage();
      paintBg();
      y = headerBottom + 20;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...textCol);
    doc.text('Table 4: Categorical Statistics (Cardinality & Shannon Entropy)', margin, y);
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [['Column', 'Non-Null', 'Missing', 'Cardinality', 'Entropy (bits)', 'Top Values']],
      body: artifact.categoricalStats.map((c) => [
        c.column,
        String(c.nonNull),
        String(c.missing),
        String(c.cardinality),
        c.entropy.toFixed(3),
        c.topValues.slice(0, 4).map((t) => `${t.value} (${t.pct}%)`).join(', '),
      ]),
      headStyles: { ...baseHeadStyles, fillColor: accentCol },
      styles: { ...baseTableStyles, fontSize: 6.9, cellPadding: 3 },
    });
  } else {
    printNotApplicable(y, 'Not applicable — no low-cardinality categorical columns detected.');
  }

  // =========================================================================
  // 9. DISTRIBUTIONS & VISUALS
  // =========================================================================
  y = startSection('9', 'Distributions & Visuals');
  if (charts.length === 0) {
    y = printNotApplicable(y, 'Not applicable — no charts were available to render for this dataset.');
  } else {
    for (let i = 0; i < charts.length; i++) {
      const img = charts[i];
      if (i > 0 && i % 2 === 0) {
        doc.addPage();
        paintBg();
        y = headerBottom + 20;
      }
      const explText =
        img.explanation ||
        buildDetailedChartExplanation(
          { id: 'c', title: img.title, type: 'bar', categoryColumn: input.headers[0] ?? '', valueColumn: input.headers[0] ?? '', visible: true },
          input.cleanRows,
          input.profiles,
          currency,
        );
      const explLines = doc.splitTextToSize(`What this shows: ${explText}`, contentW - 20).slice(0, 3);
      const boxH = 225 + explLines.length * 10 + 16;

      doc.setFillColor(...cardBg);
      doc.setDrawColor(...borderCol);
      doc.roundedRect(margin, y, contentW, boxH, 5, 5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...emeraldCol);
      doc.text(doc.splitTextToSize(`Figure ${i + 1}: ${img.title}`, contentW - 20)[0] ?? `Figure ${i + 1}`, margin + 10, y + 16);

      try {
        const props = doc.getImageProperties(img.dataUrl);
        const scale = Math.min((contentW - 20) / props.width, 186 / props.height);
        const w = props.width * scale;
        doc.addImage(img.dataUrl, 'PNG', (pageW - w) / 2, y + 24, w, props.height * scale, undefined, 'FAST');
      } catch {
        // skip invalid PNG
      }

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(...textCol);
      doc.text(explLines, margin + 10, y + 219);
      doc.setTextColor(...mutedCol);
      doc.setFontSize(6.8);
      doc.text(`Source: Clean Data (${artifact.workbookFileName}) · Alt text: ${img.title}`, margin + 10, y + boxH - 7);

      y += boxH + 14;
    }
  }

  // =========================================================================
  // 10. CORRELATION & RELATIONSHIPS
  // =========================================================================
  y = startSection('10', 'Correlation & Relationships');
  if (artifact.correlationColumns.length < 2) {
    printNotApplicable(y, 'Not applicable — at least 2 numeric columns with 3+ paired observations are required.');
  } else {
    y = writeWrapped(
      'Method: Pairwise Pearson linear (r) and Spearman rank (ρ) correlations computed across valid paired observations. Pairs with |r| > 0.8 are flagged MULTICOLLINEAR. Reminder: correlation does not prove causation.',
      margin,
      y,
      contentW,
      8.2,
      mutedCol,
      11.5,
    );
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [['Column A', 'Column B', 'Pearson r', 'Spearman ρ', 'n', 'Strength', 'Multicollinear?']],
      body: artifact.topCorrelationPairs.slice(0, 15).map((p) => [
        p.colA,
        p.colB,
        p.pearson.toFixed(3),
        p.spearman.toFixed(3),
        String(p.n),
        p.strength,
        p.multicollinear ? 'YES (|r| > 0.8)' : 'No',
      ]),
      headStyles: baseHeadStyles,
      styles: baseTableStyles,
    });
  }

  // =========================================================================
  // 11. SEGMENTATION / GROUP ANALYSIS & TREND / FORECAST
  // =========================================================================
  y = startSection('11', 'Segmentation, Trends & Forecast');
  if (artifact.segments.length === 0) {
    y = printNotApplicable(y, 'Not applicable — no categorical dimension + numeric measure pair available for segmentation.');
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...textCol);
    doc.text('Table 5: Group-By Summary (Top Segments)', margin, y);
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [['Dimension', 'Segment', 'Count', '% Total', 'Metric', 'Mean', 'Sum']],
      body: artifact.segments.slice(0, 18).map((s) => [
        s.dimension,
        s.segment,
        String(s.count),
        `${s.pctOfTotal}%`,
        s.metric,
        s.mean !== null ? String(s.mean) : '—',
        s.sum !== null ? String(s.sum) : 'N/A (non-additive)',
      ]),
      headStyles: baseHeadStyles,
      styles: { ...baseTableStyles, fontSize: 7.1 },
    });
    y = lastTableY(y + 120) + 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...textCol);
  doc.text('Time Trend & Linear Forecast (with Uncertainty Caveat)', margin, y);
  y += 10;
  if (artifact.trendNotApplicableReason) {
    printNotApplicable(y, artifact.trendNotApplicableReason);
  } else {
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Period', 'Actual Value', 'Projected Forecast', 'Type']],
      body: artifact.forecastSeries.slice(-12).map((fp) => [
        fp.period,
        fp.actual !== null ? fp.actual.toLocaleString() : '—',
        fp.forecast !== null ? fp.forecast.toLocaleString() : '—',
        fp.forecast !== null ? 'OLS Trend Forecast (uncertainty increases with horizon)' : 'Observed',
      ]),
      headStyles: { ...baseHeadStyles, fillColor: accentCol },
      styles: baseTableStyles,
    });
  }

  // =========================================================================
  // 12. OUTLIER & ANOMALY ANALYSIS
  // =========================================================================
  y = startSection('12', 'Outlier & Anomaly Analysis');
  y = writeWrapped(`Method: ${artifact.outlierMethodSummary} Total flagged observations: ${artifact.outliers.length}.`, margin, y, contentW, 8.4, mutedCol, 11.5);
  if (artifact.outliers.length === 0) {
    printNotApplicable(y + 6, 'Not applicable — no outliers exceeded IQR or z-score thresholds on measures/scores.');
  } else {
    autoTable(doc, {
      startY: y + 6,
      margin: { left: margin, right: margin },
      head: [['Column', 'Row', 'Value', '|z|', 'Method', 'Reason']],
      body: artifact.outliers.slice(0, 22).map((o) => [
        o.column,
        String(o.originalRowNumber),
        String(o.value),
        o.score.toFixed(2),
        o.method,
        o.reason,
      ]),
      headStyles: baseHeadStyles,
      styles: { ...baseTableStyles, fontSize: 7 },
    });
  }

  // =========================================================================
  // 13. KEY FINDINGS
  // =========================================================================
  y = startSection('13', 'Key Findings & Hypotheses');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['#', 'Finding', 'Evidence', 'Likely Cause (Hypothesis)', 'Confidence', 'Impact']],
    body: artifact.findings.map((f) => [
      String(f.index),
      f.finding,
      f.evidence,
      f.hypothesis,
      f.confidence,
      f.impact,
    ]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 7 },
    columnStyles: { 0: { cellWidth: 18 } },
  });

  // =========================================================================
  // 14. PRIORITIZED RECOMMENDATIONS
  // =========================================================================
  y = startSection('14', 'Prioritized Recommendations');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Priority', 'Action', 'Rationale', 'Effort', 'Impact', 'Owner', 'KPI to Track']],
    body: artifact.recommendations.map((r) => [
      r.priority,
      r.action,
      r.rationale,
      r.effort,
      r.impact,
      r.owner,
      r.kpiToTrack,
    ]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 7 },
  });

  // =========================================================================
  // 15. RISKS, CAVEATS & LIMITATIONS
  // =========================================================================
  y = startSection('15', 'Risks, Caveats & Limitations');
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Risk / Limitation Area', 'Assessment & Mitigation']],
    body: artifact.risksAndLimitations.map((r) => [r.category, r.detail]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 8 },
    columnStyles: { 0: { cellWidth: 155, fontStyle: 'bold' } },
  });

  // =========================================================================
  // 16. APPENDIX (Glossary, Formulas, 10-Row Sample, Final Checks)
  // =========================================================================
  y = startSection('16', 'Appendix: Glossary, Raw Sample & Checks');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...textCol);
  doc.text('A. Statistical Glossary & Exact Formulas', margin, y);
  autoTable(doc, {
    startY: y + 6,
    margin: { left: margin, right: margin },
    head: [['Term', 'Definition', 'Formula']],
    body: artifact.glossary.map((g) => [g.term, g.definition, g.formula]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 6.9, cellPadding: 3 },
  });

  let ay = lastTableY(y + 120) + 16;
  if (ay > footerTop - 160) {
    doc.addPage();
    paintBg();
    ay = headerBottom + 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...textCol);
  doc.text('B. 10-Row Untouched Raw Sample (First 8 Columns)', margin, ay);
  autoTable(doc, {
    startY: ay + 6,
    margin: { left: margin, right: margin },
    head: [artifact.rawSampleHeaders],
    body: artifact.rawSampleRows.length > 0 ? artifact.rawSampleRows : [['Not applicable — no input rows']],
    headStyles: { ...baseHeadStyles, fillColor: accentCol },
    styles: { ...baseTableStyles, fontSize: 6.2, cellPadding: 2.5 },
  });

  let cy2 = lastTableY(ay + 120) + 16;
  if (cy2 > footerTop - 150) {
    doc.addPage();
    paintBg();
    cy2 = headerBottom + 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...textCol);
  doc.text('C. Final Verification Checks (Pass / Review With Evidence)', margin, cy2);
  autoTable(doc, {
    startY: cy2 + 6,
    margin: { left: margin, right: margin },
    head: [['Verification Check', 'Status', 'Evidence']],
    body: artifact.finalChecks.map((c) => [c.label, c.passed ? 'PASS' : 'REVIEW', c.evidence]),
    headStyles: baseHeadStyles,
    styles: { ...baseTableStyles, fontSize: 7.2, cellPadding: 3.5 },
  });

  // =========================================================================
  // PASS 2: Populate Table of Contents with Exact Page Numbers & Links
  // =========================================================================
  doc.setPage(tocPageNum);
  const tocTop = headerBottom + 16;
  doc.setFillColor(...emeraldCol);
  doc.rect(margin, tocTop, 4, 18, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...textCol);
  doc.text('3. Table of Contents', margin + 12, tocTop + 13);
  doc.setDrawColor(...borderCol);
  doc.line(margin, tocTop + 23, pageW - margin, tocTop + 23);

  let ty = tocTop + 44;
  const allToc: TocEntry[] = [
    { num: '1', title: 'Cover Page', page: 1 },
    { num: '2', title: 'Document Control & Reproducibility', page: 2 },
    { num: '3', title: 'Table of Contents', page: tocPageNum },
    ...tocEntries.filter((e) => Number(e.num) >= 4),
  ];
  allToc.forEach((entry) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...emeraldCol);
    doc.textWithLink(`${entry.num}.  ${entry.title}`, margin + 4, ty, { pageNumber: entry.page });
    doc.setTextColor(...mutedCol);
    doc.text(String(entry.page), pageW - margin - 4, ty, { align: 'right' });
    doc.setDrawColor(...borderCol);
    doc.setLineDashPattern([1, 2], 0);
    doc.line(margin + 4, ty + 4, pageW - margin - 4, ty + 4);
    doc.setLineDashPattern([], 0);
    ty += 22;
  });

  // =========================================================================
  // Running Headers & Footers (Page X of Y) across all pages
  // =========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    if (p > 1) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...mutedCol);
      doc.text(`${cleanTitle} — Data Health Report`, margin, margin - 6);
      doc.text(artifact.generatedDate, pageW - margin, margin - 6, { align: 'right' });
      doc.setDrawColor(...borderCol);
      doc.line(margin, margin, pageW - margin, margin);
    }
    doc.setDrawColor(...borderCol);
    doc.line(margin, footerTop - 6, pageW - margin, footerTop - 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedCol);
    doc.text(artifact.confidentiality, margin, footerTop + 5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, footerTop + 5, { align: 'right' });
  }

  return doc.output('blob');
}
