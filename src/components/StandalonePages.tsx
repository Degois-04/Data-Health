import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileCheck2,
  Headphones,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { BillingCycle, PlanTier, UserProfile } from '../types/data';
import { BUSINESS_DETAILS, PLAN_DEFINITIONS } from '../utils/plans';
import { COUNTRY_CURRENCY_OPTIONS, convertUsdAmount, detectUserCurrency, formatCurrencyValue } from '../utils/currencies';

export type LegalTab = 'privacy' | 'terms' | 'refund' | 'cookies' | 'business';

interface StandalonePageShellProps {
  eyebrow: string;
  title: string;
  subtitle: string;
  onBackHome: () => void;
  onGoWorkspace: () => void;
  children: React.ReactNode;
}

function StandalonePageShell({
  eyebrow,
  title,
  subtitle,
  onBackHome,
  onGoWorkspace,
  children,
}: StandalonePageShellProps) {
  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Home
        </button>
        <button
          type="button"
          onClick={onGoWorkspace}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
        >
          Open Workspace
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-w-2xl space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-red)]">{eyebrow}</p>
        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--text)]">{title}</h1>
        <p className="text-sm text-[var(--muted)] leading-relaxed">{subtitle}</p>
      </div>

      {children}
    </div>
  );
}

interface PlansPageProps {
  userProfile: UserProfile | null;
  onSelectPlan: (plan: PlanTier, cycle: BillingCycle) => void;
  onBackHome: () => void;
  onGoWorkspace: () => void;
}

export function PlansPage({ userProfile, onSelectPlan, onBackHome, onGoWorkspace }: PlansPageProps) {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [selectedCurrency, setSelectedCurrency] = useState(() => detectUserCurrency());

  return (
    <StandalonePageShell
      eyebrow="Simple Pricing"
      title="Pick a plan that fits your spreadsheets"
      subtitle="No hidden fees, no surprise renewals, and you can switch to Free or cancel anytime in one click."
      onBackHome={onBackHome}
      onGoWorkspace={onGoWorkspace}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center max-w-full p-1 rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-[6px] transition-colors ${
              billingCycle === 'monthly'
                ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('annual')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-[6px] transition-colors ${
              billingCycle === 'annual'
                ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            Yearly (save about 20%)
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold text-[var(--muted)] whitespace-nowrap">Currency:</span>
          <select
            value={selectedCurrency.currencyCode}
            onChange={(e) => {
              const found = COUNTRY_CURRENCY_OPTIONS.find((c) => c.currencyCode === e.target.value);
              if (found) setSelectedCurrency(found);
            }}
            aria-label="Select currency"
            className="px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold"
          >
            {COUNTRY_CURRENCY_OPTIONS.filter((c) => c.currencyCode).map((c) => (
              <option key={c.currencyCode} value={c.currencyCode}>
                {c.currencyCode} ({c.symbol}) — {c.countryName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLAN_DEFINITIONS.map((plan) => {
          const usdPrice = billingCycle === 'monthly' ? plan.monthlyPrice : plan.annualPrice;
          const convertedPrice = convertUsdAmount(usdPrice, selectedCurrency.currencyCode);
          const formattedPrice = usdPrice === 0 ? '$0' : formatCurrencyValue(convertedPrice, selectedCurrency);
          const isCurrent = userProfile?.plan === plan.id && userProfile?.planStatus === 'active';
          return (
            <div
              key={plan.id}
              className={`min-w-0 rounded-[12px] border p-5 flex flex-col justify-between gap-5 ${
                plan.id === 'medium'
                  ? 'border-[var(--primary)] bg-[var(--surface)]'
                  : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[var(--text)]">{plan.name}</h2>
                    <p className="text-xs text-[var(--muted)] mt-0.5">{plan.audience}</p>
                  </div>
                  {plan.id === 'medium' && (
                    <span className="text-[11px] font-semibold text-[var(--accent-red)]">Popular</span>
                  )}
                </div>
                <div className="tabular-nums">
                  <span className="text-3xl font-extrabold text-[var(--text)]">{formattedPrice}</span>
                  <span className="text-xs text-[var(--muted)] ml-1">
                    {usdPrice === 0 ? 'forever' : `/ month (${billingCycle === 'monthly' ? 'monthly' : 'billed yearly'})`}
                  </span>
                </div>
                <div className="text-xs text-[var(--muted)] border-y border-[var(--border)] py-2.5 space-y-1 tabular-nums">
                  <div>File size limit: {plan.maxFileMb > 0 ? `${plan.maxFileMb} MB` : 'No file size limit'}</div>
                  <div>{plan.maxRows}</div>
                  <div>{plan.exportsPerMonth}</div>
                </div>
                <ul className="space-y-2">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-[var(--text)] leading-relaxed">
                      <Check className="w-3.5 h-3.5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => onSelectPlan(plan.id, billingCycle)}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] text-xs font-semibold transition-colors min-h-[40px] ${
                  isCurrent
                    ? 'border border-[var(--primary)] text-[var(--primary)] bg-transparent'
                    : plan.id === 'medium'
                      ? 'bg-[var(--primary)] text-[var(--on-primary)] hover:opacity-90'
                      : 'border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] hover:border-[var(--accent-blue)]'
                }`}
              >
                <span>{isCurrent ? 'Your current plan' : usdPrice === 0 ? 'Start free' : `Choose ${plan.name}`}</span>
                {!isCurrent && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-[var(--muted)]">
        Paid plans currently run in preview mode so you can test every feature without entering a card or paying anything.
      </p>
    </StandalonePageShell>
  );
}

interface SecurityPageProps {
  onOpenPolicies: (tab: LegalTab) => void;
  onOpenSupport: () => void;
  onBackHome: () => void;
  onGoWorkspace: () => void;
}

export function SecurityPage({ onOpenPolicies, onOpenSupport, onBackHome, onGoWorkspace }: SecurityPageProps) {
  const pillars = [
    {
      icon: Lock,
      title: 'Your original file stays untouched',
      body: 'As soon as you upload a file, Data Health locks a read-only copy and checks that every edit only changes the working version.',
      accent: 'text-[var(--primary)]',
    },
    {
      icon: FileCheck2,
      title: 'No surprise edits — you approve every fix',
      body: 'We show exact before-and-after previews in plain English. Nothing changes unless you press Apply, and you can undo anytime.',
      accent: 'text-[var(--accent-blue)]',
    },
    {
      icon: ShieldCheck,
      title: 'Safe file & formula protection',
      body: 'Harmful scripts, broken uploads, and dangerous spreadsheet formulas are blocked automatically, while ID numbers keep their leading zeros.',
      accent: 'text-[var(--accent-red)]',
    },
    {
      icon: Shield,
      title: 'Private by default with 24-hour auto-cleanup',
      body: 'Your spreadsheet rows are processed safely inside your browser session and deleted automatically after 24 hours—or right away with Delete now.',
      accent: 'text-[var(--primary)]',
    },
  ];

  return (
    <StandalonePageShell
      eyebrow="Safety & Trust"
      title="How Data Health keeps your files safe"
      subtitle="Clear, straightforward protection from the moment you pick a spreadsheet to the final Excel or PDF download."
      onBackHome={onBackHome}
      onGoWorkspace={onGoWorkspace}
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {pillars.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-2.5"
            >
              <Icon className={`w-5 h-5 ${item.accent}`} aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--text)]">{item.title}</h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">{item.body}</p>
            </div>
          );
        })}
      </div>

      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[var(--text)]">Want to read the full rules or ask our team?</h2>
          <p className="text-xs text-[var(--muted)]">
            Every privacy commitment and deletion promise is written clearly without confusing fine print.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onOpenPolicies('privacy')}
            className="px-4 py-2 rounded-[8px] border border-[var(--border)] text-xs font-semibold hover:border-[var(--accent-blue)]"
          >
            Read Privacy Policy
          </button>
          <button
            type="button"
            onClick={onOpenSupport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--accent-blue)] text-white text-xs font-semibold hover:opacity-90"
          >
            <Headphones className="w-3.5 h-3.5" aria-hidden="true" />
            Ask Customer Support
          </button>
        </div>
      </div>
    </StandalonePageShell>
  );
}

interface PoliciesPageProps {
  activeTab: LegalTab;
  onChangeTab: (tab: LegalTab) => void;
  onBackHome: () => void;
  onGoWorkspace: () => void;
}

export function PoliciesPage({ activeTab, onChangeTab, onBackHome, onGoWorkspace }: PoliciesPageProps) {
  const tabs: { id: LegalTab; label: string }[] = [
    { id: 'privacy', label: 'Privacy Policy' },
    { id: 'terms', label: 'Terms of Use' },
    { id: 'refund', label: 'Refunds & Canceling' },
    { id: 'cookies', label: 'Cookies & Storage' },
    { id: 'business', label: 'Company Details' },
  ];

  return (
    <StandalonePageShell
      eyebrow="Plain-Language Policies"
      title="Clear rules, privacy, and company details"
      subtitle="Written in everyday language so you always know how your data, files, and account work."
      onBackHome={onBackHome}
      onGoWorkspace={onGoWorkspace}
    >
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-[10px] bg-[var(--surface-subtle)] border border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onChangeTab(t.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-[8px] whitespace-nowrap transition-colors ${
              activeTab === t.id
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-4 text-sm leading-relaxed text-[var(--muted)] max-w-4xl">
        {activeTab === 'privacy' && (
          <>
            <h2 className="text-lg font-bold text-[var(--text)]">Privacy Policy</h2>
            <p>
              We only save what is needed to run your workspace: your name, email address, chosen plan, and optional update email choice.
            </p>
            <p>
              <strong className="text-[var(--text)]">24-hour file auto-removal:</strong> Uploaded spreadsheets stay inside your browser session and automatically expire after 24 hours. Click <strong className="text-[var(--text)]">Delete now</strong> anytime to erase a file immediately.
            </p>
            <p>
              <strong className="text-[var(--text)]">Activity history without exposing your cells:</strong> Activity logs note actions and timestamps only—never your private numbers, customer names, or passwords.
            </p>
            <p>
              <strong className="text-[var(--text)]">Optional smart helper:</strong> When suggesting better chart names, only high-level column names and totals are shared if you choose that option—never raw individual rows.
            </p>
            <p>
              <strong className="text-[var(--text)]">Full account deletion:</strong> Signed-in users can request complete account deletion inside Account → Data & Deletion, or by emailing {BUSINESS_DETAILS.privacyEmail}.
            </p>
          </>
        )}

        {activeTab === 'terms' && (
          <>
            <h2 className="text-lg font-bold text-[var(--text)]">Terms of Use</h2>
            <p>
              By using Data Health, you confirm that you have permission to work with the spreadsheet files you upload and that they do not contain harmful programs or illegal content.
            </p>
            <p>
              <strong className="text-[var(--text)]">Helpful assistant, final decision is yours:</strong> Data Health highlights possible problems and applies only the changes you approve. Please review final financial, tax, or official reports before submitting them.
            </p>
            <p>
              <strong className="text-[var(--text)]">No artificial 20 MB cap:</strong> Large spreadsheets load smoothly in small background steps inside your browser while keeping a locked copy of your original file.
            </p>
          </>
        )}

        {activeTab === 'refund' && (
          <>
            <h2 className="text-lg font-bold text-[var(--text)]">Refunds & Easy Canceling</h2>
            <p>
              We never trap anyone in hard-to-cancel plans or surprise charges. You can switch back to the Free plan anytime with one click inside Account → Plan & Billing.
            </p>
            <p>
              <strong className="text-[var(--text)]">30-day money-back promise:</strong> Once live paid plans launch, any first-time paid upgrade can be refunded within 30 days by writing to {BUSINESS_DETAILS.supportEmail}.
            </p>
            <p>
              <strong className="text-[var(--text)]">Duplicate-click protection:</strong> Plan switches include built-in duplicate-click protection so clicking twice or having slow Wi-Fi never creates a double charge.
            </p>
          </>
        )}

        {activeTab === 'cookies' && (
          <>
            <h2 className="text-lg font-bold text-[var(--text)]">Cookies & Local Browser Storage</h2>
            <p>
              <strong className="text-[var(--text)]">Essential storage only:</strong> We remember your Light/Dark mode choice, cookie banner choice, and your temporary spreadsheet draft so refreshing the page does not lose your work.
            </p>
            <p>
              <strong className="text-[var(--text)]">No ad trackers:</strong> We do not run advertising trackers, cross-site tracking pixels, or data brokers.
            </p>
          </>
        )}

        {activeTab === 'business' && (
          <>
            <h2 className="text-lg font-bold text-[var(--text)]">Company Details & Open Licenses</h2>
            <p><strong className="text-[var(--text)]">Operated by:</strong> {BUSINESS_DETAILS.legalName}</p>
            <p><strong className="text-[var(--text)]">Registration:</strong> {BUSINESS_DETAILS.registrationNumber}</p>
            <p><strong className="text-[var(--text)]">Address:</strong> {BUSINESS_DETAILS.address}</p>
            <p><strong className="text-[var(--text)]">Support email:</strong> {BUSINESS_DETAILS.supportEmail}</p>
            <p><strong className="text-[var(--text)]">Fonts used:</strong> {BUSINESS_DETAILS.fontLicense}</p>
            <p><strong className="text-[var(--text)]">Icons used:</strong> {BUSINESS_DETAILS.iconLicense}</p>
          </>
        )}
      </div>
    </StandalonePageShell>
  );
}
