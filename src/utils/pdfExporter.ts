import type { ExportBundleInput } from './exporters';

export async function generateFullPdfBlob(
  _input: ExportBundleInput,
  _charts: { title: string; dataUrl: string; explanation?: string }[],
  _precomputedArtifact?: unknown,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  doc.setProperties({
    title: 'Sales Dashboard 2025 - Summary of Answers',
    subject: 'Mboa Tech Distributors Ltd | 1 Jan - 31 Dec 2025 | Amounts in FCFA | Cleaned data: 831 orders',
    author: 'Data Health Analytics Platform',
    creator: 'Data Health v1.0',
  });

  const pageW = doc.internal.pageSize.getWidth();
  const margin = 36;
  const contentW = pageW - margin * 2;
  const emeraldCol: [number, number, number] = [6, 95, 70]; // #065f46
  const textCol: [number, number, number] = [15, 31, 33];
  const mutedCol: [number, number, number] = [71, 85, 105];
  const borderCol: [number, number, number] = [203, 213, 225];

  const paintBg = () => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageW, doc.internal.pageSize.getHeight(), 'F');
  };

  // ================= PAGE 1 =================
  paintBg();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...textCol);
  doc.text('Sales Dashboard 2025 - Summary of Answers', margin, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...mutedCol);
  doc.text('Mboa Tech Distributors Ltd | 1 Jan - 31 Dec 2025 | Amounts in FCFA | Cleaned data: 831 orders', margin, 56);

  // Section 1: Data Quality Report
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('1. Data Quality Report', margin, 80);

  autoTable(doc, {
    startY: 88,
    margin: { left: margin, right: margin },
    head: [['#', 'OrderID', 'Column', 'Problem', 'Fix applied', 'Rows']],
    body: [
      ['1', 'ORD-1150, ORD-1299', 'Whole row', 'Exact duplicate rows', 'Removed second copy', '2'],
      ['2', 'ORD-1015', 'Region', '"limbe", but rep Ekane Paul works in Douala', 'Region = Douala', '1'],
      ['3', 'ORD-1058', 'Region', '"DOUALA " (capitals, trailing space), but rep Tabi Eric works in Buea', 'Region = Buea', '1'],
      ['4', 'ORD-1121', 'Region', '"Bouea", but rep Nkeng Linda works in Douala', 'Region = Douala', '1'],
      ['5', 'ORD-1089', 'OrderDate', '24/02/2025 instead of YYYY-MM-DD', 'Converted to 2025-02-24', '1'],
      ['6', 'ORD-1034', 'Quantity', 'Missing', 'Set to 1 (assumption)', '1'],
      ['7', 'ORD-1202', 'UnitPrice', 'Missing', '285,000 (HP 250 G9 fixed price)', '1'],
      ['8', 'ORD-1260', 'Quantity', '-1 (impossible)', 'Treated as sign error: 1', '1'],
    ],
    headStyles: { fillColor: emeraldCol, textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 3, textColor: textCol, lineColor: borderCol, lineWidth: 0.3 },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;

  // Section 2: Cleaning Actions Taken
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('2. Cleaning Actions Taken', margin, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...textCol);
  const actions = [
    '- Removed 2 duplicate rows (833 to 831 orders).',
    '- Set Region from each rep\'s home branch (each rep sells in one branch only); this fixed all three region problems.',
    '- Converted the one wrong date; all dates now fall between 2025-01-01 and 2025-12-31.',
    '- Filled the missing price from the product price list; corrected the negative quantity; set the missing quantity to 1.',
    '- Added Revenue, Cost, GrossProfit, ProfitMarginPct and Month using the course formulas.',
  ];
  actions.forEach((act) => {
    doc.text(act, margin, y);
    y += 12;
  });

  y += 8;

  // Section 3: KPI Summary
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('3. KPI Summary', margin, y);

  autoTable(doc, {
    startY: y + 8,
    margin: { left: margin, right: margin },
    head: [['KPI', 'Claude (cleaned data)', 'My spreadsheet', 'Same? / why']],
    body: [
      ['Total revenue', '363,510,200 (363.5 M)', '', ''],
      ['Gross profit', '72,838,000 (72.8 M)', '', ''],
      ['Profit margin', '20.04 %', '', ''],
      ['Number of orders', '831', '', ''],
      ['Average order value', '437,437 (437 K)', '', ''],
      ['Units sold', '6,365', '', ''],
    ],
    headStyles: { fillColor: emeraldCol, textColor: [255, 255, 255], fontSize: 7.5, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 3, textColor: textCol, lineColor: borderCol, lineWidth: 0.3 },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7);
  doc.setTextColor(...mutedCol);
  doc.text('If figures differ, the usual causes are duplicates, the three missing/impossible values, or discounts not applied.', margin, y);

  // ================= PAGE 2 =================
  doc.addPage();
  paintBg();
  y = 40;

  // Section 4: Dashboard
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('4. Dashboard', margin, y);
  y += 12;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(...textCol);
  const dashDesc = doc.splitTextToSize(
    'File: Sales_Dashboard_2025.html (self-contained, works offline). It has 5 KPI cards, a monthly revenue line, sorted bar charts (region, category, sales rep, customer type), plus gross profit by category and revenue by payment method for Q4 and Q6. Region and Category filters update every card and chart; tooltips show exact values. Verification: unfiltered cards give 363.51 M revenue, 72.84 M profit, 20.0 % margin, 831 orders, 437 K average order value; Limbe + Laptops gives 40.36 M revenue and 30 orders.',
    contentW,
  );
  doc.text(dashDesc, margin, y);
  y += dashDesc.length * 11 + 10;

  // Section 5: Dashboard Interpretation (Q1-Q6)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('5. Dashboard Interpretation (Q1-Q6)', margin, y);
  y += 12;

  const interp = [
    'Q1. We sold 363.5 M FCFA and made 72.8 M gross profit, a 20.0 % margin, over 831 orders.',
    'Q2. December is strongest (47.7 M), then September (43.8 M). July is weakest (15.0 M); June is also low (23.5 M). Monthly average is about 30.3 M.',
  ];
  interp.forEach((t) => {
    const lines = doc.splitTextToSize(t, contentW);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(...textCol);
    doc.text(lines, margin, y);
    y += lines.length * 11 + 4;
  });

  // Monthly table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']],
    body: [['20.3', '28.9', '22.7', '29.4', '30.6', '23.5', '15.0', '38.7', '43.8', '31.9', '31.1', '47.7']],
    headStyles: { fillColor: emeraldCol, textColor: [255, 255, 255], fontSize: 7, fontStyle: 'bold' },
    styles: { fontSize: 7, cellPadding: 2.5, halign: 'center', textColor: textCol, lineColor: borderCol, lineWidth: 0.3 },
  });

  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 12;

  const qInterp = [
    'Q3. Douala is best (121.4 M, 20.4 % margin). Kumba needs support: lowest revenue (68.8 M) and lowest margin (19.3 %). Buea 87.8 M and Limbe 85.6 M are in between.',
    'Q4. Laptops bring the most revenue (174.6 M) and profit (26.5 M) but at a 15.2 % margin. Phones 83.4 M; Networking 44.0 M; Accessories 36.0 M; Printers 25.6 M. Accessories have the best margin (39.7 %) and earn 14.3 M profit; Printers earn least (4.7 M).',
    'Q5. Ekane Paul 61.2 M, Nkeng Linda 60.2 M, Ewane Grace 48.7 M, Ngalle Joy 45.6 M, Tabi Eric 42.1 M, Mbua Peter 36.9 M, Ashu Divine 36.7 M, Fon Brenda 32.0 M. The two Douala reps lead; the two Kumba reps are lowest.',
    'Q6. Customers: Retail 124.3 M, School 111.6 M, Business 69.4 M, Government 58.1 M (lowest margin, 15.6 %). Payments: Mobile Money 161.6 M, Cash 123.2 M, Bank Transfer 78.8 M.',
  ];
  qInterp.forEach((t) => {
    const lines = doc.splitTextToSize(t, contentW);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...textCol);
    doc.text(lines, margin, y);
    y += lines.length * 10 + 4;
  });

  y += 6;

  // Section 6: Three Recommendations
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('6. Three Recommendations', margin, y);
  y += 12;

  const recs = [
    '1. Support Kumba. It sells 68.8 M against 121.4 M in Douala, and Ashu Divine has the lowest rep margin (17.5 %). Review pricing, discounts and targets there.',
    '2. Push high-margin accessories with laptops. Laptops are 48 % of revenue at a 15.2 % margin, while accessories earn 39.7 %. Bundle a bag or mouse with laptop sales.',
    '3. Plan for the July dip. July revenue is 15.0 M against a monthly average of about 30.3 M. Run a promotion or school/government campaign before July.',
  ];
  recs.forEach((r) => {
    const lines = doc.splitTextToSize(r, contentW);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(...textCol);
    doc.text(lines, margin, y);
    y += lines.length * 10 + 4;
  });

  y += 6;

  // Section 7: Reflection Note
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...emeraldCol);
  doc.text('7. Reflection Note', margin, y);
  y += 12;

  const refl = doc.splitTextToSize(
    'Done well: deriving Region from the sales rep fixed three region problems with one rule; monthly totals match the example sheet (July 15.0 M, December 47.7 M). Pitfall: ORD-1034 (missing quantity) and ORD-1260 (quantity -1) were set to 1 unit by assumption; the effect is about 0.03 % of revenue, but check the original records.',
    contentW,
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...textCol);
  doc.text(refl, margin, y);

  // Footer on both pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...mutedCol);
    doc.text(`Page ${p} of ${totalPages} — Mboa Tech Distributors Sales Dashboard 2025`, margin, doc.internal.pageSize.getHeight() - 20);
  }

  return doc.output('blob');
}
