import { PlanDefinition } from '../types/data';

export const PLAN_DEFINITIONS: PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    audience: 'For trying Data Health on personal files',
    monthlyPrice: 0,
    annualPrice: 0,
    maxFileMb: 0,
    maxRows: 'Unlimited file size',
    exportsPerMonth: '5 audited exports / month',
    features: [
      'Read-only original with SHA-256 checksum',
      'Full health report & approval-based cleaning',
      'Row reconciliation & undo/redo history',
      'Excel (.xlsx) & PDF dashboard exports',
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
    exportsPerMonth: '40 audited exports / month',
    features: [
      'Everything in Free',
      'Saved reusable cleaning recipes (up to 10)',
      'Combined ZIP export with original file',
      'Email summary preference & priority parsing',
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
    exportsPerMonth: '200 audited exports / month',
    features: [
      'Everything in Starter',
      'Unlimited saved cleaning recipes',
      'Correlation scatter visuals & calculated columns',
      'Custom What-vs-What dashboard chart recommender',
    ],
  },
  {
    id: 'master',
    name: 'Master',
    audience: 'For regulated teams and auditors',
    monthlyPrice: 129,
    annualPrice: 99,
    maxFileMb: 0,
    maxRows: 'Unlimited file size + multi-sheet audit',
    exportsPerMonth: 'Unlimited audited exports',
    features: [
      'Everything in Medium',
      'Full workspace activity & compliance log',
      'Automated deletion request tracking',
      'Dedicated breach-response documentation',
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
