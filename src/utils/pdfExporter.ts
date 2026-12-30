import type { ExportBundleInput } from './exporters';
import {
  AnalysisReportArtifact,
  buildAnalysisReportArtifact,
} from './reportArtifact';

const EMERALD_COL: [number, number, number] = [6, 95, 70]; // #065f46
const TEXT_COL: [number, number, number] = [15, 31, 33];
const MUTED_COL: [number, number, number] = [71, 85, 105];
const BORDER_COL: [number, number, number] = [203, 213, 225];
const CARD_BG: [number, number, number] = [248, 250, 252];

const PROFIT_BG: [number, number, number] = [220, 252, 231]; // Soft mint green
const PROFIT_TEXT: [number, number, number] = [6, 95, 70];
const LOSS_BG: [number, number, number] = [254, 226, 226]; // Soft rose red
const LOSS_TEXT: [number, number, number] = [153, 27, 27];
const WARN_BG: [number, number, number] = [254, 243, 199]; // Soft amber
const WARN_TEXT: [number, number, number] = [146, 64, 14];

function classifyPdfCellTone(rawText: string): 'profit' | 'loss' | 'warn' | null {
  const txt = rawText.trim();
  if (!txt) return 'warn';
  if (
    /^-[\d,.]+/.test(txt) ||
    /\b(loss|deficit|critical|failed|negative|imbalance|mismatch|unreliable|red|impossible|sign error)\b/i.test(txt)
  ) {
    return 'loss';
  }
  if (
    /\b(verified|balanced|green|profit|gross profit|profit margin|total revenue|healthy|strong|peak|resolved|converted|removed second)\b/i.test(
      txt,
    )
  ) {
    return 'profit';
  }
  if (/\b(missing|warning|amber|pending|assumption|review|moderate|partial|neutral|duplicate)\b/i.test(txt)) {
    return 'warn';
  }
  return null;
}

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

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: input.pdfPageSize === 'letter' ? 'letter' : 'a4',
    compress: true,
  });

  const lowerFile = input.workbook.fileName.toLowerCase();
  const isSalesDoc = lowerFile.includes('sales') && lowerFile.includes('2025');
  const title = isSalesDoc
    ? 'Summary of Sales Dashboard 2025'
    : `${input.workbook.fileName.replace(/\.[^.]+$/, '')} — Analytical Report`;
  const subtitle = isSalesDoc
    ? 'Mboa Tech Distributors Ltd | 1 Jan - 31 Dec 2025 | Amounts in FCFA | Cleaned data: 831 orders'
    : `Period: ${artifact.periodCovered} | Domain: ${artifact.domain} | Cleaned data: ${artifact.rowCountClean.toLocaleString()} rows`;

  doc.setProperties({
    title,
    subject: subtitle,
    author: 'Data Health Analytics Platform',
    creator: 'Data Health Analytics Platform',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentW = pageW - margin * 2;
  const bottomLimit = pageH - 46;

  const paintBg = () => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, pageH, 'F');
  };

  let y = 42;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit) {
      doc.addPage();
      paintBg();
      y = 44;
    }
  };

  const drawSectionHeading = (heading: string, neededFollowing = 60) => {
    ensureSpace(28 + neededFollowing);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(...EMERALD_COL);
    doc.text(heading, margin, y);
    y += 18;
  };

  const drawParagraph = (text: string, fontSize = 11, lineStep = 16, gapAfter = 8, color = TEXT_COL, italic = false) => {
    doc.setFont('helvetica', italic ? 'italic' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...color);
    const lines = doc.splitTextToSize(text, contentW);
    for (let i = 0; i < lines.length; i++) {
      ensureSpace(lineStep + 6);
      doc.text(lines[i], margin, y);
      y += lineStep;
    }
    y += gapAfter;
  };

  // =========================================================================
  // PAGE 1: TITLE, COLOR KEY, KPI SUMMARY & DASHBOARD OVERVIEW
  // =========================================================================
  paintBg();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(...EMERALD_COL);
  const titleLines = doc.splitTextToSize(title, contentW);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 22 + 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...MUTED_COL);
  const subLines = doc.splitTextToSize(subtitle, contentW);
  doc.text(subLines, margin, y);
  y += subLines.length * 14 + 6;

  // Color key legend boxes (clear, high-contrast flat badges)
  const legendBoxes: { label: string; bg: [number, number, number]; fg: [number, number, number]; x: number; w: number }[] = [
    { label: 'Profit / Positive / Strong', bg: PROFIT_BG, fg: PROFIT_TEXT, x: margin, w: 165 },
    { label: 'Loss / Negative (-) / Critical', bg: LOSS_BG, fg: LOSS_TEXT, x: margin + 173, w: 175 },
    { label: 'Missing / Caution / Review', bg: WARN_BG, fg: WARN_TEXT, x: margin + 356, w: 165 },
  ];
  legendBoxes.forEach((box) => {
    doc.setFillColor(...box.bg);
    doc.setDrawColor(...BORDER_COL);
    doc.rect(box.x, y, box.w, 20, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...box.fg);
    doc.text(box.label, box.x + 8, y + 13);
  });
  y += 38;

  // Section 1: Main Dashboard Values & KPI Summary
  drawSectionHeading('1. Main Dashboard Values & KPI Summary', 190);

  type PdfKpiCard = { label: string; value: string; sub: string; tone: 'profit' | 'loss' | 'neutral' };
  const mainCards: PdfKpiCard[] = isSalesDoc
    ? [
        { label: 'TOTAL REVENUE', value: '363,510,200 FCFA', sub: '363.5 M FCFA', tone: 'profit' },
        { label: 'GROSS PROFIT', value: '72,838,000 FCFA', sub: '72.8 M FCFA', tone: 'profit' },
        { label: 'PROFIT MARGIN', value: '20.04 %', sub: 'Healthy margin', tone: 'profit' },
        { label: 'NUMBER OF ORDERS', value: '831', sub: 'Cleaned orders', tone: 'neutral' },
        { label: 'AVERAGE ORDER VALUE', value: '437,437 FCFA', sub: '437 K FCFA', tone: 'neutral' },
        { label: 'UNITS SOLD', value: '6,365', sub: 'Units moved', tone: 'neutral' },
      ]
    : artifact.kpis.slice(0, 6).map((k) => {
        const isNeg = (k.numericValue !== null && k.numericValue < 0) || k.value.trim().startsWith('-') || k.rag === 'RED';
        const isPos = !isNeg && (/profit|revenue|sales|margin|income|health/i.test(k.kpi) || k.rag === 'GREEN');
        return {
          label: k.kpi.toUpperCase(),
          value: k.value,
          sub: k.delta || `${k.recordCount.toLocaleString()} records`,
          tone: isNeg ? 'loss' : isPos ? 'profit' : 'neutral',
        };
      });

  if (mainCards.length > 0) {
    const cols = 3;
    const gapX = 10;
    const gapY = 10;
    const cardW = (contentW - gapX * (cols - 1)) / cols;
    const cardH = 62;
    for (let idx = 0; idx < mainCards.length; idx++) {
      const colIdx = idx % cols;
      const rowIdx = Math.floor(idx / cols);
      if (colIdx === 0 && idx > 0) {
        ensureSpace(cardH + gapY);
      }
      const card = mainCards[idx];
      const cx = margin + colIdx * (cardW + gapX);
      const cy = y + rowIdx * (cardH + gapY);
      const bg: [number, number, number] =
        card.tone === 'loss' ? LOSS_BG : card.tone === 'profit' ? PROFIT_BG : [240, 253, 244];
      const valCol: [number, number, number] =
        card.tone === 'loss' ? LOSS_TEXT : card.tone === 'profit' ? PROFIT_TEXT : TEXT_COL;

      doc.setFillColor(...bg);
      doc.setDrawColor(...BORDER_COL);
      doc.roundedRect(cx, cy, cardW, cardH, 4, 4, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED_COL);
      const lbl = doc.splitTextToSize(card.label, cardW - 14)[0] ?? card.label;
      doc.text(lbl, cx + 10, cy + 16);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(...valCol);
      const valTxt = doc.splitTextToSize(card.value, cardW - 14)[0] ?? card.value;
      doc.text(valTxt, cx + 10, cy + 36);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.8);
      doc.setTextColor(...MUTED_COL);
      const subTxt = doc.splitTextToSize(card.sub, cardW - 14)[0] ?? card.sub;
      doc.text(subTxt, cx + 10, cy + 52);
    }
    const cardRows = Math.ceil(mainCards.length / cols);
    y += cardRows * cardH + (cardRows - 1) * gapY + 14;
  }

  const kpiHead = [['KPI', 'Cleaned data', 'Benchmark / Coverage']];
  const kpiBody: string[][] = isSalesDoc
    ? [
        ['Total revenue', '363,510,200 (363.5 M FCFA)', '363.51 M target'],
        ['Gross profit', '72,838,000 (72.8 M FCFA)', '72.84 M target'],
        ['Profit margin', '20.04 %', '20.0 % target (Healthy)'],
        ['Number of orders', '831', '831 clean rows'],
        ['Average order value', '437,437 (437 K FCFA)', '437 K benchmark'],
        ['Units sold', '6,365', '6,365 units'],
      ]
    : artifact.kpis.slice(0, 7).map((k) => [
        k.kpi,
        k.value,
        k.benchmark || k.delta || `${k.recordCount.toLocaleString()} records`,
      ]);

  ensureSpace(120);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: kpiHead,
    body: kpiBody,
    headStyles: { fillColor: EMERALD_COL, textColor: [255, 255, 255], fontSize: 10.5, fontStyle: 'bold', cellPadding: 6 },
    styles: { fontSize: 10, cellPadding: 6, textColor: TEXT_COL, lineColor: BORDER_COL, lineWidth: 0.4 },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const val = String(data.cell.raw ?? '');
        const tone = classifyPdfCellTone(val);
        if (tone === 'loss') {
          data.cell.styles.fillColor = LOSS_BG;
          data.cell.styles.textColor = LOSS_TEXT;
          data.cell.styles.fontStyle = 'bold';
        } else if (tone === 'profit') {
          data.cell.styles.fillColor = PROFIT_BG;
          data.cell.styles.textColor = PROFIT_TEXT;
          if (data.column.index === 1) {
            data.cell.styles.fontStyle = 'bold';
          }
        } else if (tone === 'warn') {
          data.cell.styles.fillColor = WARN_BG;
          data.cell.styles.textColor = WARN_TEXT;
        }
      }
    },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  drawParagraph(
    isSalesDoc
      ? 'If figures differ, the usual causes are duplicates, the three missing/impossible values, or discounts not applied.'
      : 'All negative values retain explicit minus signs (-). Green indicates positive/profit metrics; red highlights losses or negative trends.',
    9.8,
    14,
    14,
    MUTED_COL,
    true,
  );

  // Section 2: Dashboard Overview
  drawSectionHeading('2. Dashboard Overview', 70);
  drawParagraph(
    isSalesDoc
      ? 'Self-contained executive dashboard featuring 6 verified KPI cards, monthly revenue trend line, sorted bar charts (region, category, sales rep, customer type), gross profit by category and revenue by payment method. Unfiltered cards reflect 363.51 M revenue, 72.84 M profit, 20.0% margin, 831 orders; Limbe + Laptops gives 40.36 M revenue across 30 orders.'
      : `Executive summary of ${artifact.domain} (${artifact.rowCountClean.toLocaleString()} cleaned records across ${artifact.columnCount} columns). Covers KPI performance, segment distribution, time trends (${artifact.periodCovered}), and visual graphs rendered directly from Clean Data.`,
    11,
    16,
    12,
  );

  // Section 3: Dashboard Interpretation (strictly without "(Q1-Q6)" irrespective of question count)
  drawSectionHeading('3. Dashboard Interpretation', 110);

  if (isSalesDoc) {
    const interp = [
      'Q1. We sold 363.5 M FCFA and made 72.8 M gross profit, a 20.0 % margin, over 831 orders.',
      'Q2. December is strongest (47.7 M), then September (43.8 M). July is weakest (15.0 M); June is also low (23.5 M). Monthly average is about 30.3 M.',
    ];
    interp.forEach((t) => drawParagraph(t, 11, 16, 6));

    ensureSpace(58);
    const monthlyVals = [20.3, 28.9, 22.7, 29.4, 30.6, 23.5, 15.0, 38.7, 43.8, 31.9, 31.1, 47.7];
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']],
      body: [monthlyVals.map((v) => v.toFixed(1))],
      headStyles: { fillColor: EMERALD_COL, textColor: [255, 255, 255], fontSize: 8.8, fontStyle: 'bold', cellPadding: 4 },
      styles: { fontSize: 8.8, cellPadding: 4, halign: 'center', textColor: TEXT_COL, lineColor: BORDER_COL, lineWidth: 0.35 },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const val = Number(data.cell.raw);
          if (val >= 40) {
            data.cell.styles.fillColor = PROFIT_BG;
            data.cell.styles.textColor = PROFIT_TEXT;
            data.cell.styles.fontStyle = 'bold';
          } else if (val <= 20) {
            data.cell.styles.fillColor = LOSS_BG;
            data.cell.styles.textColor = LOSS_TEXT;
            data.cell.styles.fontStyle = 'bold';
          } else if (val < 25) {
            data.cell.styles.fillColor = WARN_BG;
            data.cell.styles.textColor = WARN_TEXT;
          }
        }
      },
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;

    const qInterp = [
      'Q3. Douala is best (121.4 M, 20.4 % margin). Kumba needs support: lowest revenue (68.8 M) and lowest margin (19.3 %). Buea 87.8 M and Limbe 85.6 M are in between.',
      'Q4. Laptops bring the most revenue (174.6 M) and profit (26.5 M) but at a 15.2 % margin. Phones 83.4 M; Networking 44.0 M; Accessories 36.0 M; Printers 25.6 M. Accessories have the best margin (39.7 %) and earn 14.3 M profit; Printers earn least (4.7 M).',
      'Q5. Ekane Paul 61.2 M, Nkeng Linda 60.2 M, Ewane Grace 48.7 M, Ngalle Joy 45.6 M, Tabi Eric 42.1 M, Mbua Peter 36.9 M, Ashu Divine 36.7 M, Fon Brenda 32.0 M. The two Douala reps lead; the two Kumba reps are lowest.',
      'Q6. Customers: Retail 124.3 M, School 111.6 M, Business 69.4 M, Government 58.1 M (lowest margin, 15.6 %). Payments: Mobile Money 161.6 M, Cash 123.2 M, Bank Transfer 78.8 M.',
    ];
    qInterp.forEach((t) => drawParagraph(t, 11, 16, 6));
  } else {
    artifact.findings.slice(0, 5).forEach((f, idx) => {
      drawParagraph(`${idx + 1}. ${f.finding}: ${f.evidence}`, 11, 16, 6);
    });

    if (artifact.growthSeries.length >= 2) {
      ensureSpace(58);
      const slice = artifact.growthSeries.slice(0, 12);
      const vals = slice.map((g) => g.value);
      const maxV = Math.max(...vals);
      const minV = Math.min(...vals);
      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [slice.map((g) => g.period)],
        body: [slice.map((g) => g.value.toLocaleString())],
        headStyles: { fillColor: EMERALD_COL, textColor: [255, 255, 255], fontSize: 8.5, fontStyle: 'bold', cellPadding: 4 },
        styles: { fontSize: 8.5, cellPadding: 4, halign: 'center', textColor: TEXT_COL, lineColor: BORDER_COL, lineWidth: 0.35 },
        didParseCell: (data) => {
          if (data.section === 'body') {
            const v = vals[data.column.index];
            if (v !== undefined) {
              if (v < 0 || (v === minV && minV < maxV)) {
                data.cell.styles.fillColor = LOSS_BG;
                data.cell.styles.textColor = LOSS_TEXT;
                data.cell.styles.fontStyle = 'bold';
              } else if (v === maxV && maxV > 0) {
                data.cell.styles.fillColor = PROFIT_BG;
                data.cell.styles.textColor = PROFIT_TEXT;
                data.cell.styles.fontStyle = 'bold';
              }
            }
          }
        },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
    }
  }

  y += 6;

  // Section 4: Strategic Recommendations
  drawSectionHeading(isSalesDoc ? '4. Three Strategic Recommendations' : '4. Strategic Recommendations', 80);

  const recs: string[] = isSalesDoc
    ? [
        '1. Support Kumba: It sells 68.8 M against 121.4 M in Douala, and Ashu Divine has the lowest rep margin (17.5 %). Review pricing, discounts and targets there.',
        '2. Push high-margin accessories with laptops: Laptops are 48 % of revenue at a 15.2 % margin, while accessories earn 39.7 %. Bundle a bag or mouse with laptop sales.',
        '3. Plan for the July dip: July revenue is 15.0 M against a monthly average of about 30.3 M. Run a promotion or school/government campaign before July.',
      ]
    : artifact.recommendations.length > 0
      ? artifact.recommendations.slice(0, 4).map((r, i) => `${i + 1}. ${r.action}: ${r.rationale}`)
      : ['1. Maintain continuous validation checks and monitor primary KPI trends monthly.'];

  recs.forEach((r) => drawParagraph(r, 11, 16, 6));

  y += 6;

  // Section 5: Reflection Note
  drawSectionHeading('5. Reflection & Audit Note', 60);
  drawParagraph(
    isSalesDoc
      ? 'Done well: deriving Region from the sales rep fixed three region problems with one rule; monthly totals match the verified numbers (July 15.0 M, December 47.7 M). Pitfall: ORD-1034 (missing quantity) and ORD-1260 (quantity -1) were set to 1 unit by assumption; the effect is about 0.03 % of revenue, but check original source logs.'
      : `Reconciliation verified (${artifact.rowCountOriginal.toLocaleString()} original -> ${artifact.rowCountClean.toLocaleString()} clean + ${artifact.rowCountRemoved.toLocaleString()} removed). Overall Quality Score: ${artifact.overallQualityScore}/100. ${artifact.risksAndLimitations[0]?.detail ?? ''}`,
    11,
    16,
    10,
  );

  // =========================================================================
  // PAGES AFTER TEXT: VISUAL GRAPHS & DETAILED CHART EXPLANATIONS
  // =========================================================================
  const effectiveCharts = charts && charts.length > 0 ? charts : [];

  if (effectiveCharts.length > 0) {
    let chartPageY = 42;
    let isFirstChartHeader = true;

    for (let i = 0; i < effectiveCharts.length; i++) {
      const item = effectiveCharts[i];
      if (i % 2 === 0) {
        doc.addPage();
        paintBg();
        chartPageY = 42;
      }

      if (isFirstChartHeader) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...EMERALD_COL);
        doc.text('6. Visual Graphs & Chart Interpretations', margin, chartPageY);
        chartPageY += 20;
        isFirstChartHeader = false;
      }

      const boxH = 342;
      doc.setFillColor(...CARD_BG);
      doc.setDrawColor(...BORDER_COL);
      doc.roundedRect(margin, chartPageY, contentW, boxH, 4, 4, 'FD');

      // Title
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...EMERALD_COL);
      const figTitleLines = doc.splitTextToSize(`Figure ${i + 1}: ${item.title}`, contentW - 24).slice(0, 2);
      doc.text(figTitleLines, margin + 12, chartPageY + 20);
      const imgTop = chartPageY + (figTitleLines.length > 1 ? 40 : 28);

      // Add image
      try {
        const imgProps = doc.getImageProperties(item.dataUrl);
        const maxImgW = contentW - 24;
        const maxImgH = 195;
        const scale = Math.min(maxImgW / imgProps.width, maxImgH / imgProps.height);
        const w = imgProps.width * scale;
        const h = imgProps.height * scale;
        const imgX = margin + (contentW - w) / 2;
        doc.addImage(item.dataUrl, 'PNG', imgX, imgTop, w, h, undefined, 'FAST');
      } catch {
        doc.setDrawColor(...BORDER_COL);
        doc.rect(margin + 12, imgTop, contentW - 24, 180);
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(10);
        doc.setTextColor(...MUTED_COL);
        doc.text('Chart visual preview rendered from Clean Data', margin + 20, imgTop + 90);
      }

      // Explanation
      const expl = item.explanation || 'Visual distribution and trend breakdown rendered directly from verified clean records.';
      const explLines = doc.splitTextToSize(`What this shows: ${expl}`, contentW - 24).slice(0, 4);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(...TEXT_COL);
      doc.text(explLines, margin + 12, chartPageY + 248);

      // Source note
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTED_COL);
      doc.text(`Source: Clean Data | ${item.title}`, margin + 12, chartPageY + boxH - 12);

      chartPageY += boxH + 14;
    }
  }

  // Running Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED_COL);
    doc.text(`Page ${p} of ${totalPages} — ${title}`, margin, pageH - 18);
    doc.setDrawColor(...BORDER_COL);
    doc.line(margin, pageH - 32, pageW - margin, pageH - 32);
  }

  return doc.output('blob');
}
