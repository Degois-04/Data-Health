export type ThemeMode = 'dark' | 'light' | 'system';

export type WorkflowStep =
  | 'landing'
  | 'upload'
  | 'check'
  | 'clean'
  | 'analyse'
  | 'dashboard'
  | 'export'
  | 'plans'
  | 'security'
  | 'policies'
  | 'admin'
  | 'account'
  | 'not_found';

export type ColumnType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'email'
  | 'phone'
  | 'id'
  | 'boolean';

export type ColumnRole = 'id' | 'category' | 'date' | 'measure' | 'score' | 'year' | 'text';

export type IssueSeverity = 'critical' | 'warning' | 'info';

export type IssueCategory =
  | 'missing'
  | 'invalid'
  | 'inconsistent'
  | 'duplicate'
  | 'outlier';

export interface SheetData {
  name: string;
  rawRows: string[][];
}

export interface BusinessContextOverride {
  rowRepresents?: string;
  reportAudience?: string;
  businessQuestions?: string[];
}

export interface WorkbookSource {
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  uploadedAt: string;
  sheets: SheetData[];
  selectedSheetIndex: number;
  headerRowIndex: number;
  countryCode?: string;
  rawBytesBase64?: string;
}

export interface DataRowRecord {
  rowId: string;
  originalRowNumber: number; // 1-based Excel row number in original sheet
  values: Record<string, string>;
  filledCells: Record<string, boolean>; // marks user-approved fills
  excludedReason?: string;
}

export interface ValidationRuleConfig {
  requiredColumns: string[];
  ranges: Record<string, { min?: number; max?: number }>;
  allowedValues: Record<string, string[]>;
  disallowNegative: string[];
}

export interface ColumnProfile {
  name: string;
  detectedType: ColumnType;
  type: ColumnType;
  detectedRole: ColumnRole;
  role: ColumnRole;
  totalRows: number;
  filledCount: number;
  filledPct: number;
  missingCount: number;
  multiValueCount: number;
  uniqueCount: number;
  min: string | null;
  max: string | null;
  sampleValues: string[];
  distribution: { label: string; count: number }[];
  isProtectedText: boolean; // IDs, phones, account codes, leading zeros
}

export interface ColumnQualityScorecardRow {
  column: string;
  role: ColumnRole;
  type: ColumnType;
  totalRows: number;
  filledPct: number;
  blankCount: number;
  invalidCount: number;
  duplicateCount: number;
  wrongColumnCount: number;
  multiValueCount: number;
  outlierCount: number;
  outlierMethod: string;
  outlierSanityNote: string;
}

export interface DataIssue {
  id: string;
  sheet: string;
  rowId: string;
  rowNumber: number;
  column: string;
  cellAddress: string;
  currentValue: string;
  severity: IssueSeverity;
  category: IssueCategory;
  rule: string;
  explanation: string;
  suggestedFix: string;
  possibleOnly?: boolean;
}

export interface HealthScoreBreakdown {
  score: number;
  formula: string;
  totalCells: number;
  blankCount: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  deductionBlanks: number;
  deductionCritical: number;
  deductionWarning: number;
  deductionInfo: number;
}

export type CleaningActionType =
  | 'trim_spaces'
  | 'strip_non_printable'
  | 'standardize_case'
  | 'standardize_missing_tokens'
  | 'normalize_dates'
  | 'normalize_currency_numbers'
  | 'standardize_variants'
  | 'exclude_exact_duplicates'
  | 'exclude_duplicate_ids'
  | 'exclude_empty_rows'
  | 'fill_column_blanks'
  | 'clear_placeholder_zeros';

export interface SuggestedFix {
  id: string;
  type: CleaningActionType;
  title: string;
  column?: string;
  description: string;
  plainImpact: string;
  affectedCount: number;
  preview: {
    rowNumber: number;
    column: string;
    before: string;
    after: string;
  }[];
  defaultFillValue?: string;
  targetCase?: 'title' | 'upper' | 'lower';
  status: 'pending' | 'applied' | 'skipped';
}

export interface ChangeLogEntry {
  id: string;
  sheet: string;
  rowNumber: number;
  column: string;
  oldValue: string;
  newValue: string;
  rule: string;
  timestamp: string;
  actionType: 'fix' | 'manual_edit' | 'exclude_row' | 'fill_blank' | 'calculated_column';
}

export interface RowReconciliation {
  inputRows: number;
  cleanRows: number;
  excludedRows: number;
  balanced: boolean;
  message: string;
}

export interface CleaningSnapshot {
  cleanRows: DataRowRecord[];
  excludedRows: DataRowRecord[];
  changeLog: ChangeLogEntry[];
  appliedFixIds: string[];
  skippedFixIds: string[];
  label: string;
  timestamp: string;
}

export interface CleaningRecipe {
  id: string;
  name: string;
  description: string;
  ruleTypes: CleaningActionType[];
  createdAt: string;
}

export interface CalculatedColumnDef {
  id: string;
  name: string;
  formula: string;
}

export interface DashboardChartConfig {
  id: string;
  title: string;
  type: 'bar' | 'horizontal_bar' | 'line' | 'scatter' | 'pie' | 'histogram' | 'treemap';
  categoryColumn: string;
  valueColumn: string;
  secondaryColumn?: string;
  metric?: 'sum' | 'avg' | 'count';
  splitMultiValue?: boolean;
  axisXLabel?: string;
  axisYLabel?: string;
  explanation?: string;
  nameSource?: string;
  visible: boolean;
}

export interface DomainKpiCard {
  id: string;
  title: string;
  value: string;
  comparison?: string;
  definition: string;
  recordCount: number;
  totalRows: number;
}

export interface FinalCheckItem {
  id: string;
  label: string;
  passed: boolean;
  evidence: string;
}

export interface AnalysisSummary {
  column: string;
  count: number;
  includedRows: number;
  excludedOrInvalidRows: number;
  sum: number | null;
  average: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  zeroCount?: number;
  nonZeroMin?: number | null;
  warning: string | null;
}

export type UserRole = 'user' | 'analyst' | 'admin';
export type PlanTier = 'free' | 'starter' | 'medium' | 'master';
export type BillingCycle = 'monthly' | 'annual';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  phoneNumber?: string;
  profilePictureUrl?: string;
  phoneVerified?: boolean;
  hasPassword?: boolean;
  passwordUpdatedAt?: string;
  role: UserRole;
  plan: PlanTier;
  billingCycle: BillingCycle;
  planStatus: 'active' | 'canceled';
  ageConfirmed: boolean;
  marketingOptIn: boolean;
  lastIdempotencyKey?: string;
  intermediateAnalysesUsed?: number;
  isDisabled?: boolean;
}

export interface TransactionRecord {
  id: string;
  userEmail: string;
  plan: PlanTier;
  billingCycle: BillingCycle;
  amountUsd: number;
  convertedAmount: number;
  currencyCode: string;
  originCountry: string;
  paymentGateway: string;
  createdAt: string;
}

export interface PlanDefinition {
  id: PlanTier;
  name: string;
  audience: string;
  monthlyPrice: number;
  annualPrice: number;
  maxFileMb: number;
  maxRows: string;
  exportsPerMonth: string;
  features: string[];
}

export interface AuditEventRecord {
  id: string;
  actorEmail: string;
  eventType:
    | 'login'
    | 'logout'
    | 'upload'
    | 'approve_change'
    | 'undo'
    | 'reset'
    | 'export'
    | 'plan_change'
    | 'delete_file'
    | 'deletion_request'
    | 'ai_consent'
    | 'profile_update';
  summary: string;
  createdAt: string;
}

export interface DeletionRequestRecord {
  id: string;
  email: string;
  reason: string;
  status: 'pending' | 'completed';
  createdAt: string;
}

export type AnalysisTier = 'simple' | 'intermediate' | 'advanced';

export interface ExtraFormatSelection {
  python: boolean;
  r: boolean;
  tableau: boolean;
}

export interface AdminSessionRecord {
  id: string;
  ownerId: string;
  fileName: string;
  sheetName: string;
  inputRows: number;
  cleanRows: number;
  excludedRows: number;
  healthScore: number;
  expiresAtIso: string;
  updatedAt: string;
}

