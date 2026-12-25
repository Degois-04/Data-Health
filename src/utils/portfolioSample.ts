import { WorkbookSource } from '../types/data';
import { computeSha256Hex } from './formulaSafety';

const CALL_CENTER_HEADERS = [
  'Call ID',
  'Call Date',
  'Agent',
  'Department',
  'Topic',
  'Channel',
  'Resolved',
  'SLA Met',
  'Handle Time (min)',
  'Wait Time (sec)',
  'CSAT Score',
];

const CALL_CENTER_ROWS: string[][] = [
  ['00401', '2026-01-03', 'Maya Lin', 'Support', 'Billing', 'Phone', 'Yes', 'Yes', '6.4', '42', '4.8'],
  ['00402', '2026-01-05', '  david brooks ', 'support', 'Technical', 'Chat', 'Yes', 'Yes', '9.2', '28', '4.6'],
  ['00403', '2026-01-08', 'Elena Gomez', 'Onboarding', 'Setup', 'Phone', 'Yes', 'Yes', '11.5', '55', '4.9'],
  ['00404', '2026-01-12', 'Samuel Osei', 'Retention', 'Renewal', 'Phone', 'No', 'No', '16.8', '145', '2.9'],
  ['00405', '2026-01-16', 'Nadia Haddad', 'Support', 'Access', 'Email', 'Yes', 'Yes', '5.1', '34', '4.7'],
  ['00406', '2026-01-20', 'Kenji Takahashi', 'Technical', 'Integration', 'Chat', 'Yes', 'Yes', '13.4', '61', '4.4'],
  ['00407', '2026-01-24', 'Maya Lin', 'Support', 'Billing', 'Phone', 'Yes', 'Yes', '5.9', '39', '4.8'],
  ['00408', '2026-01-29', 'Claire Dubois', 'Onboarding', 'Training', 'Phone', 'Yes', 'No', '14.2', '128', '3.8'],
  ['00409', '2026-02-02', 'David Brooks', 'Support', 'Technical', 'Chat', 'Yes', 'Yes', '8.7', '31', '4.5'],
  ['00409', '2026-02-02', 'David Brooks', 'Support', 'Technical', 'Chat', 'Yes', 'Yes', '8.7', '31', '4.5'],
  ['00410', '2026-02-06', 'Samuel Osei', 'Retention', 'Cancellation', 'Phone', 'No', 'No', '19.5', '172', '2.4'],
  ['00411', '2026-02-10', 'Elena Gomez', 'Onboarding', 'Setup', 'Chat', 'Yes', 'Yes', '10.1', '44', '4.7'],
  ['00412', '2026-02-14', 'Priya Nair', 'Technical', 'API Error', 'Email', 'Yes', 'No', '15.3', '118', '3.6'],
  ['00413', '2026-02-18', 'Nadia Haddad', 'Support', 'Billing', 'Phone', 'Yes', 'Yes', 'N/A', '47', '4.5'],
  ['00414', '2026-02-21', 'Kenji Takahashi', 'Technical', 'Integration', 'Chat', 'Yes', 'Yes', '12.6', '53', '4.6'],
  ['00415', '2026-02-25', 'Maya Lin', 'Support', 'Access', 'Phone', 'Yes', 'Yes', '4.8', '26', '4.9'],
  ['00416', '2026-03-02', 'Claire Dubois', 'Onboarding', 'Setup', 'Phone', 'Yes', 'Yes', '10.8', '49', '4.6'],
  ['00417', '2026-03-06', 'David Brooks', 'Support', 'Billing', 'Chat', 'Yes', 'Yes', '6.2', '35', '4.7'],
  ['00418', '2026-03-11', 'Samuel Osei', 'Retention', 'Renewal', 'Phone', 'Yes', 'No', '17.4', '136', '3.5'],
  ['00419', '2026-03-15', 'Priya Nair', 'Technical', 'API Error', 'Chat', 'No', 'No', '18.2', '154', '2.8'],
  ['00420', '2026-03-19', 'Elena Gomez', 'Onboarding', 'Training', 'Phone', 'Yes', 'Yes', '12.1', '58', '4.8'],
  ['00421', '2026-03-23', 'Nadia Haddad', 'Support', 'Technical', 'Email', 'Yes', 'Yes', '7.6', '41', '4.4'],
  ['00422', '2026-03-27', 'Kenji Takahashi', 'Technical', 'Integration', 'Phone', 'Yes', 'Yes', '11.9', '52', '4.7'],
  ['00423', '2026-04-02', 'Maya Lin', 'Support', 'Billing', 'Phone', 'Yes', 'Yes', '5.6', '32', '4.9'],
  ['00424', '2026-04-07', 'Claire Dubois', 'Onboarding', 'Training', 'Chat', 'Yes', 'Yes', '9.8', '43', '4.6'],
  ['00425', '2026-04-12', 'David Brooks', 'Support', 'Access', 'Chat', 'Yes', 'Yes', '5.4', '24', '4.8'],
  ['00426', '2026-04-16', 'Samuel Osei', 'Retention', 'Cancellation', 'Phone', 'No', 'No', '20.1', '165', '2.7'],
  ['00427', '2026-04-20', 'Priya Nair', 'Technical', 'API Error', 'Email', 'Yes', 'Yes', '12.8', '64', '4.3'],
  ['00428', '2026-04-24', 'Elena Gomez', 'Onboarding', 'Setup', 'Phone', 'Yes', 'Yes', '10.6', '46', '4.9'],
  ['00429', '2026-04-29', 'Nadia Haddad', 'Support', 'Billing', 'Phone', 'Yes', 'Yes', '6.1', '37', '4.7'],
  ['00430', '2026-05-04', 'Kenji Takahashi', 'Technical', 'Integration', 'Chat', 'Yes', 'Yes', '11.2', '48', '4.8'],
  ['00431', '2026-05-09', 'Maya Lin', 'Support', 'Technical', 'Phone', 'Yes', 'Yes', '7.3', '35', '4.9'],
  ['00432', '2026-05-14', 'Claire Dubois', 'Onboarding', 'Setup', 'Phone', 'Yes', 'Yes', '9.5', '40', '4.7'],
  ['00433', '2026-05-19', 'David Brooks', 'Support', 'Access', 'Chat', 'Yes', 'Yes', '4.9', '22', '5.0'],
  ['00434', '2026-05-24', 'Samuel Osei', 'Retention', 'Renewal', 'Phone', 'Yes', 'Yes', '14.5', '82', '4.1'],
  ['00435', '2026-05-28', 'Priya Nair', 'Technical', 'API Error', 'Chat', 'Yes', 'Yes', '11.4', '57', '4.5'],
];

const AGENT_DIRECTORY_HEADERS = ['Agent', 'Team Lead', 'Shift', 'Target SLA %', 'Target CSAT'];
const AGENT_DIRECTORY_ROWS: string[][] = [
  ['Maya Lin', 'Rachel Park', 'Morning', '92', '4.6'],
  ['David Brooks', 'Rachel Park', 'Afternoon', '90', '4.5'],
  ['Elena Gomez', 'Tom Alvarez', 'Morning', '90', '4.6'],
  ['Samuel Osei', 'Hannah Wright', 'Mid', '85', '4.0'],
  ['Nadia Haddad', 'Rachel Park', 'Morning', '92', '4.6'],
  ['Kenji Takahashi', 'Omar Farooq', 'Afternoon', '88', '4.4'],
  ['Claire Dubois', 'Tom Alvarez', 'Mid', '90', '4.5'],
  ['Priya Nair', 'Omar Farooq', 'Morning', '88', '4.4'],
];

/**
 * Call Center Analytics portfolio workbook inspired by the end-to-end
 * Power Query -> Formulas/DAX -> PivotTables -> Dashboard Excel workflow.
 */
export async function createCallCenterPortfolioWorkbook(): Promise<WorkbookSource> {
  const csvSample = [
    CALL_CENTER_HEADERS.join(','),
    ...CALL_CENTER_ROWS.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')),
  ].join('\n');
  const bytes = new TextEncoder().encode(csvSample);
  const sha256 = await computeSha256Hex(bytes);

  return {
    fileName: 'Call_Center_Portfolio_Project.xlsx',
    fileSizeBytes: bytes.byteLength,
    sha256,
    uploadedAt: new Date().toISOString(),
    selectedSheetIndex: 0,
    headerRowIndex: 0,
    sheets: [
      {
        name: 'Call Logs',
        rawRows: [CALL_CENTER_HEADERS, ...CALL_CENTER_ROWS],
      },
      {
        name: 'Agent Directory',
        rawRows: [AGENT_DIRECTORY_HEADERS, ...AGENT_DIRECTORY_ROWS],
      },
    ],
  };
}
