import {
  BusinessContextOverride,
  ColumnProfile,
  ColumnRole,
  DataIssue,
  DataRowRecord,
  WorkbookSource,
} from '../types/data';
import { MISSING_TOKENS, isAdditiveMeasureRole, parseDateInfo } from './dataEngine';

export type DatasetDomainKey =
  | 'film_tv'
  | 'student_career'
  | 'call_center'
  | 'sales'
  | 'inventory'
  | 'hr'
  | 'finance'
  | 'general';

export interface FileSheetSummary {
  name: string;
  rowCount: number;
  columnCount: number;
  sampleHeaders: string[];
}

export interface FileDescriptionReport {
  fileName: string;
  fileType: string;
  fileSizeLabel: string;
  activeSheetName: string;
  domainKey: DatasetDomainKey;
  detectedDomain: string;
  confidenceNote: string;
  headlineSummary: string;
  rowRepresents: string;
  reportAudience: string;
  businessQuestions: string[];
  hasRevenueColumn: boolean;
  columnRolesSummary: {
    column: string;
    role: ColumnRole;
    additive: boolean;
    note: string;
  }[];
  rowCount: number;
  columnCount: number;
  completenessPct: number;
  dateRange: string | null;
  protectedColumns: string[];
  numericColumns: string[];
  categoryColumns: string[];
  dateColumns: string[];
  blankRowCount: number;
  duplicateRowCount: number;
  invalidCellCount: number;
  sheetSummaries: FileSheetSummary[];
  columnHighlights: { column: string; sample: string; uniqueCount: number }[];
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function detectDatasetDomain(
  headers: string[],
  sheetName = '',
): { key: DatasetDomainKey; domain: string; note: string } {
  const haystack = `${sheetName} ${headers.join(' ')}`.toLowerCase();

  if (/(show_id|listed_in|release_year|director|cast|seasons|tv show|movie|netflix|imdb|tmdb)/.test(haystack)) {
    return {
      key: 'film_tv',
      domain: 'Film & TV Catalogue',
      note: 'Identified from media catalogue columns such as show_id, title, release_year, listed_in/genre, rating, or duration.',
    };
  }
  if (/(cgpa|gpa|placed|placement|internships|major|graduate|starting salary|campus|degree|skills)/.test(haystack)) {
    return {
      key: 'student_career',
      domain: 'Student Careers & Placement',
      note: 'Identified from graduate outcome columns such as placed/placement, major, CGPA/GPA, internships, skills, or starting salary.',
    };
  }
  if (/(call id|agent|csat|sla|handle time|wait time|ticket|resolved|representative)/.test(haystack)) {
    return {
      key: 'call_center',
      domain: 'Call Center & Support Operations',
      note: 'Identified from service desk metrics such as agents, SLA status, handle time, wait time, or CSAT.',
    };
  }
  if (/(order id|revenue|unit price|discount|customer|sales|invoice)/.test(haystack)) {
    return {
      key: 'sales',
      domain: 'Sales & Revenue Orders',
      note: 'Identified from commercial columns such as orders, pricing, customers, discounts, or revenue.',
    };
  }
  if (/(sku|warehouse|inventory|reorder|stock|on hand|unit cost)/.test(haystack)) {
    return {
      key: 'inventory',
      domain: 'Inventory & Warehouse Stock',
      note: 'Identified from supply-chain columns such as SKU, warehouse, stock on hand, or reorder levels.',
    };
  }
  if (/(employee|salary|department|hire|bonus|payroll|staff)/.test(haystack)) {
    return {
      key: 'hr',
      domain: 'HR & Workforce Compensation',
      note: 'Identified from people-analytics columns such as employees, salaries, departments, or bonuses.',
    };
  }
  if (/(account|debit|credit|ledger|balance|expense|profit|budget|tax)/.test(haystack)) {
    return {
      key: 'finance',
      domain: 'Financial Ledger & Accounting',
      note: 'Identified from accounting columns such as balances, expenses, budgets, or account codes.',
    };
  }
  return {
    key: 'general',
    domain: 'General Tabular Dataset',
    note: 'No narrow industry template matched strongly; columns are profiled dynamically by role and data type.',
  };
}

function buildDefaultBeforeAnalysingContext(
  domainKey: DatasetDomainKey,
  headers: string[],
  profiles: ColumnProfile[],
): {
  rowRepresents: string;
  reportAudience: string;
  businessQuestions: string[];
} {
  const catCols = profiles.filter((p) => p.role === 'category').map((p) => p.name);
  const measureCols = profiles.filter((p) => p.role === 'measure').map((p) => p.name);
  const scoreCols = profiles.filter((p) => p.role === 'score').map((p) => p.name);
  const dateCols = profiles.filter((p) => p.role === 'date' || p.role === 'year').map((p) => p.name);
  const hasRev = measureCols.some((c) => /revenue|sales|income|turnover/i.test(c));

  switch (domainKey) {
    case 'film_tv':
      return {
        rowRepresents: 'One Film or TV Show title entry in the streaming catalogue.',
        reportAudience: 'Content Acquisition, Catalogue Programming, and Licensing Strategy Leads',
        businessQuestions: [
          'What is the balance between Movies and TV Shows across the catalogue?',
          `How has catalogue growth trended by ${dateCols[0] ?? 'release/added year'}?`,
          'Which producing countries and genres dominate once multi-value cells are split?',
          'How are content ratings, movie runtimes, and TV season counts distributed?',
        ],
      };
    case 'student_career':
      return {
        rowRepresents: 'One graduating student placement and career outcome record.',
        reportAudience: 'University Career Services, Academic Deans, and Employer Relations Teams',
        businessQuestions: [
          'What is the overall placement rate across the graduating cohort?',
          'What is the median and range of starting salaries for placed students only (treating unplaced 0s as N/A)?',
          'How do placement rates and salaries vary by major, internship count, and CGPA band?',
          'Which technical or soft skills appear most frequently among placed graduates?',
        ],
      };
    case 'call_center':
      return {
        rowRepresents: 'One handled customer call or support interaction.',
        reportAudience: 'Customer Support Operations Managers, Team Leads, and QA Analysts',
        businessQuestions: [
          'What share of calls meet SLA targets and resolve on contact?',
          'Which representatives or topics drive the highest call volume and longest handle times?',
          `How do call volume${hasRev ? ', purchase amounts,' : ''} and customer satisfaction vary over time?`,
          'Do longer call durations or wait times correlate with lower satisfaction scores?',
        ],
      };
    case 'sales':
      return {
        rowRepresents: 'One customer order or commercial transaction line item.',
        reportAudience: 'Commercial Leadership, Regional Sales Directors, and Finance Controllers',
        businessQuestions: [
          `What are total and average ${measureCols[0] ?? 'order values'} across valid transactions?`,
          `Which ${catCols[0] ?? 'regions or segments'} contribute the largest share of performance?`,
          `How has performance moved month over month across ${dateCols[0] ?? 'recorded dates'}?`,
          'Are there duplicate orders, pricing outliers, or concentration risks to address?',
        ],
      };
    case 'hr':
      return {
        rowRepresents: 'One employee compensation and workforce record.',
        reportAudience: 'HR Leadership, Compensation & Benefits, and Department Heads',
        businessQuestions: [
          'What is the headcount and compensation distribution across departments?',
          'Are there pay gaps, zero/missing salary entries, or outliers within roles?',
          'How do tenure, ratings, or bonuses compare across teams?',
        ],
      };
    case 'finance':
      return {
        rowRepresents: 'One financial ledger posting or budget line item.',
        reportAudience: 'Finance Controllers, FP&A Analysts, and Budget Owners',
        businessQuestions: [
          `What are the reconciled totals and variances across ${measureCols.slice(0, 2).join(' and ') || 'amounts'}?`,
          `Which ${catCols[0] ?? 'accounts or cost centers'} drive the largest share of spending or income?`,
          'Are there invalid dates, missing categories, or extreme entries requiring audit sign-off?',
        ],
      };
    default: {
      const mLabel = measureCols[0] ?? scoreCols[0] ?? headers[headers.length - 1] ?? 'primary values';
      const cLabel = catCols[0] ?? 'key categories';
      return {
        rowRepresents: `One individual record in "${headers.slice(0, 3).join(', ') || 'the table'}".`,
        reportAudience: 'Operations Leads and Business Stakeholders',
        businessQuestions: [
          `How complete and reliable are the ${headers.length} columns before decision-making?`,
          `Which ${cLabel} groups represent the largest share of ${mLabel}?`,
          dateCols[0]
            ? `How has activity evolved chronologically along ${dateCols[0]}?`
            : `What is the typical range and spread across ${mLabel}?`,
          'Which data errors, blanks, or outliers must be reviewed first?',
        ],
      };
    }
  }
}

function roleNote(role: ColumnRole, name: string): string {
  switch (role) {
    case 'id':
      return 'Unique/lookup identifier — protected text, never summed.';
    case 'year':
      return 'Calendar/release year — used for trends/grouping, never summed.';
    case 'score':
      return /\b(age|ages)\b/i.test(name)
        ? 'Age / bounded metric — average/median/min/max only, never summed.'
        : 'Score / rating / percentage — averaged or banded, never summed.';
    case 'date':
      return 'Real calendar date — enables timelines and chronological trends.';
    case 'measure':
      return 'Additive numeric measure — safe for SUM, AVERAGE, MIN, MAX.';
    case 'category':
      return 'Grouping dimension — ideal for PivotTables, Slicers, and ranked bars.';
    case 'text':
      return 'Descriptive text — used for record labels and drill-down lookup.';
  }
}

export function generateFileDescription(
  workbook: WorkbookSource,
  headers: string[],
  rows: DataRowRecord[],
  profiles: ColumnProfile[],
  issues: DataIssue[] = [],
  contextOverride?: BusinessContextOverride,
): FileDescriptionReport {
  const activeSheet = workbook.sheets[workbook.selectedSheetIndex] ?? workbook.sheets[0];
  const ext = workbook.fileName.split('.').pop()?.toUpperCase() || 'SPREADSHEET';
  const { key: domainKey, domain, note } = detectDatasetDomain(headers, activeSheet?.name ?? '');

  const totalCells = Math.max(1, rows.length * Math.max(1, headers.length));
  let missingCells = 0;
  let blankRowCount = 0;
  for (const row of rows) {
    let filledInRow = 0;
    for (const h of headers) {
      const val = (row.values[h] ?? '').trim();
      if (MISSING_TOKENS.has(val.toLowerCase())) {
        missingCells++;
      } else {
        filledInRow++;
      }
    }
    if (filledInRow === 0) blankRowCount++;
  }
  const completenessPct = Math.round(((totalCells - missingCells) / totalCells) * 100);

  const protectedColumns = profiles.filter((p) => p.isProtectedText).map((p) => p.name);
  const numericColumns = profiles
    .filter((p) => p.role === 'measure' || p.role === 'score')
    .map((p) => p.name);
  const categoryColumns = profiles
    .filter((p) => p.role === 'category')
    .map((p) => p.name);
  const dateColumns = profiles.filter((p) => p.type === 'date').map((p) => p.name);
  const hasRevenueColumn = profiles.some(
    (p) => p.role === 'measure' && /\b(revenue|sales|turnover|gross sales|net sales)\b/i.test(p.name),
  );

  let dateRange: string | null = null;
  if (dateColumns[0]) {
    let minIso = '';
    let maxIso = '';
    const col = dateColumns[0];
    for (let i = 0; i < rows.length; i++) {
      const iso = parseDateInfo(rows[i].values[col] ?? '').iso;
      if (!iso) continue;
      if (!minIso || iso < minIso) minIso = iso;
      if (!maxIso || iso > maxIso) maxIso = iso;
    }
    if (minIso) {
      dateRange = minIso === maxIso ? minIso : `${minIso} to ${maxIso}`;
    }
  }

  const duplicateRowCount = issues.filter((i) => i.rule === 'exact_duplicate_row').length;
  const invalidCellCount = issues.filter((i) => i.category === 'invalid').length;

  const sheetSummaries: FileSheetSummary[] = workbook.sheets.map((s) => {
    const hdrRow = s.rawRows[workbook.headerRowIndex] ?? s.rawRows[0] ?? [];
    const dataRows = Math.max(0, s.rawRows.length - 1 - workbook.headerRowIndex);
    return {
      name: s.name,
      rowCount: dataRows,
      columnCount: hdrRow.length,
      sampleHeaders: hdrRow.filter(Boolean).slice(0, 5),
    };
  });

  const columnHighlights = profiles
    .filter((p) => p.sampleValues.length > 0 && (p.role === 'category' || p.role === 'id' || p.role === 'measure'))
    .slice(0, 4)
    .map((p) => ({
      column: p.name,
      sample: p.sampleValues.slice(0, 3).join(', '),
      uniqueCount: p.uniqueCount,
    }));

  const defaults = buildDefaultBeforeAnalysingContext(domainKey, headers, profiles);
  const rowRepresents = contextOverride?.rowRepresents?.trim() || defaults.rowRepresents;
  const reportAudience = contextOverride?.reportAudience?.trim() || defaults.reportAudience;
  const businessQuestions =
    contextOverride?.businessQuestions && contextOverride.businessQuestions.filter((q) => q.trim()).length > 0
      ? contextOverride.businessQuestions.filter((q) => q.trim())
      : defaults.businessQuestions;

  const columnRolesSummary = profiles.map((p) => ({
    column: p.name,
    role: p.role,
    additive: isAdditiveMeasureRole(p),
    note: roleNote(p.role, p.name),
  }));

  const metricPart =
    numericColumns.length > 0
      ? `tracks ${numericColumns.slice(0, 3).join(', ')}`
      : 'contains categorical and descriptive fields';
  const groupPart =
    categoryColumns.length > 0
      ? ` grouped across ${categoryColumns.slice(0, 2).join(' and ')}`
      : '';
  const datePart = dateRange ? ` covering ${dateRange}` : '';

  const headlineSummary = `This ${ext} workbook is identified as ${domain}. Sheet "${activeSheet?.name ?? 'Sheet1'}" holds ${rows.length.toLocaleString()} row(s) × ${headers.length} column(s) (${completenessPct}% filled), and ${metricPart}${groupPart}${datePart}.`;

  return {
    fileName: workbook.fileName,
    fileType: ext,
    fileSizeLabel: formatFileSize(workbook.fileSizeBytes),
    activeSheetName: activeSheet?.name ?? 'Sheet1',
    domainKey,
    detectedDomain: domain,
    confidenceNote: note,
    headlineSummary,
    rowRepresents,
    reportAudience,
    businessQuestions,
    hasRevenueColumn,
    columnRolesSummary,
    rowCount: rows.length,
    columnCount: headers.length,
    completenessPct,
    dateRange,
    protectedColumns,
    numericColumns,
    categoryColumns,
    dateColumns,
    blankRowCount,
    duplicateRowCount,
    invalidCellCount,
    sheetSummaries,
    columnHighlights,
  };
}
