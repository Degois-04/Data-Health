import { PlanDefinition } from '../types/data';

export const PLAN_DEFINITIONS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    audience: 'For personal checks with Simple View',
    monthlyPrice: 0,
    annualPrice: 0,
    maxFileMb: 0,
    maxRows: 'Unlimited file size',
    exportsPerMonth: 'Excel (.xlsx) downloads only',
    features: [
      'Read-only original with SHA-256 checksum',
      'Full health report, Select-All cleaning & undo/redo',
      'Simple View analysis (no graphs)',
      'Excel (.xlsx) export only (no PDF or custom columns)',
    ],
  },
  {
    id: 'starter',
    name: 'Starter',
    audience: 'For freelancers and small offices',
    monthlyPrice: 19,
    annualPrice: 15,
    maxFileMb: 0,
    maxRows: 'Unlimited file size',
    exportsPerMonth: 'Excel (.xlsx) & PDF dashboard exports',
    features: [
      'Everything in Free',
      'Intermediate View with graphs (up to 10 analyses)',
      'Add your own formula columns & saved cleaning recipes',
      'Download both Excel (.xlsx) and PDF reports',
    ],
  },
  {
    id: 'medium',
    name: 'Medium',
    audience: 'For growing finance and ops teams',
    monthlyPrice: 49,
    annualPrice: 39,
    maxFileMb: 0,
    maxRows: 'Unlimited file size',
    exportsPerMonth: 'Unlimited Excel & PDF exports',
    features: [
      'Everything in Starter with unlimited Intermediate analyses',
      '"What do you want & which graphs?" guided goal prompt',
      'Portfolio Dashboard charts & Excel + PDF ZIP bundles',
      'Add your own formula columns & unlimited recipes',
    ],
  },
  {
    id: 'master',
    name: 'Master',
    audience: 'For analysts, teams, and auditors',
    monthlyPrice: 129,
    annualPrice: 99,
    maxFileMb: 0,
    maxRows: 'Unlimited file size + multi-sheet audit',
    exportsPerMonth: 'Unlimited audited Excel + PDF exports',
    features: [
      'Everything in Medium',
      'Unlocked Advanced View (outliers, regression & 3-month forecast)',
      'Build Custom Graphs (What vs What) & save to Dashboard & PDF',
      'Full compliance log, deletion tracking & multi-sheet audits',
    ],
  },
];

export const BUSINESS_DETAILS = {
  legalName: 'Data Health Analytics Ltd.',
  registrationNumber: 'Operator registration placeholder — update before launch',
  address: '42 Harbor Terrace, Suite 300, Dublin D02, Ireland',
  supportEmail: 'support@datahealth.example',
  privacyEmail: 'privacy@datahealth.example',
  retentionPolicy: 'Uploaded spreadsheets are scheduled for deletion after 24 hours. You can click "Delete now" at any time.',
  fontLicense: 'Montserrat & IBM Plex Mono — licensed under the SIL Open Font License 1.1 via Google Fonts.',
  iconLicense: 'Lucide Icons — licensed under the ISC License.',
};
