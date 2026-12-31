import { useState } from 'react';
import {
  ArrowRight,
  CreditCard,
  FileCheck2,
  FileText,
  History,
  Lock,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from 'lucide-react';
import { WorkflowStep } from '../types/data';
import { BUSINESS_DETAILS } from '../utils/plans';
import { BrandLogoIcon } from './BrandLogoIcon';

interface LandingHeroProps {
  onStartUpload: () => void;
  onTrySample: () => void;
  onNavigatePage: (page: WorkflowStep) => void;
  onOpenLegalPage: (tab: 'privacy' | 'terms' | 'refund' | 'cookies' | 'business') => void;
  loadingSample: boolean;
}

const BEFORE_ROWS = [
  ['00101', '  claire dupont ', 'N/A', '01/07/2026', '$140.00'],
  ['00104', 'Liam O’Connor', '-3', '2026-01-15', '#DIV/0!'],
  ['00104', 'Liam O’Connor', '-3', '2026-01-15', '#DIV/0!'],
  ['00108', 'Café München', '25', '2026-02-31', 'EUR 80'],
  ['', '', '', '', ''],
  ['00119', '<script>x</script>', '7', '2026-04-16', '840'],
];

const AFTER_ROWS = [
  ['00101', 'Claire Dupont', '(blank)', '2026-01-07', '140.00'],
  ['00104', 'Liam O’Connor', '-3 (check)', '2026-01-15', '(flagged)'],
  ['00104', 'Moved to Excluded', 'Duplicate', 'Reason noted', 'Kept safe'],
  ['00108', 'Café München', '25', 'Check date', '80.00'],
  ['—', 'Moved to Excluded', 'Blank row', 'Reason noted', 'Kept safe'],
  ['00119', 'Safe plain text', '7', '2026-04-16', '840.00'],
];

export function LandingHero({
  onStartUpload,
  onTrySample,
  onNavigatePage,
  onOpenLegalPage,
  loadingSample,
}: LandingHeroProps) {
  const [sliderPct, setSliderPct] = useState(48);

  return (
    <div className="space-y-16 pb-16">
      {/* Hero with interactive Before / After comparison */}
      <section className="pt-10 sm:pt-14 px-4 sm:px-6 max-w-[1320px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center space-y-6">
            <p className="text-xs font-semibold tracking-wider text-[var(--accent-blue)]">
              Original file protected · Smart charts & advice · Executive PDF reports
            </p>
            <h1 className="text-3xl sm:text-5xl font-bold tracking-[-0.025em] leading-[1.12] text-[var(--text)] text-balance">
              Turn messy spreadsheets into clear answers you can trust.
            </h1>
            <p className="text-base text-[var(--muted)] leading-relaxed max-w-[54ch]">
              Check any Excel or CSV file for mistakes, pick only the fixes you want, explore patterns and insights, and download crisp graphs and plain-English PDF reports.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onStartUpload}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap min-h-[44px]"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                Upload spreadsheet
              </button>
              <button
                type="button"
                onClick={onTrySample}
                disabled={loadingSample}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm font-semibold hover:bg-[var(--surface-subtle)] transition-colors whitespace-nowrap min-h-[44px] disabled:opacity-60"
              >
                <Sparkles className="w-4 h-4 text-[var(--accent-red)]" aria-hidden="true" />
                {loadingSample ? 'Loading sample...' : 'Try sample file'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-xs text-[var(--muted)] border-t border-[var(--border)]">
              <span>.xlsx, .xls, .csv · no file size limit</span>
              <span aria-hidden="true">·</span>
              <span>Original file lock</span>
              <span aria-hidden="true">·</span>
              <span>24-hour auto-cleanup</span>
            </div>
          </div>

          {/* Interactive Before / After Slider */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[var(--text)]">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                  <span>Slide to compare: Before vs After approved cleaning</span>
                </div>
                <span className="text-[var(--muted)] tabular-nums">
                  {sliderPct}% cleaned preview
                </span>
              </div>

              <div className="relative overflow-hidden rounded-[8px] border border-[var(--border)] select-none min-h-[290px]">
                {/* BEFORE (full base layer) */}
                <div className="w-full h-full bg-[var(--surface-subtle)] p-3 sm:p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--accent-red)] mb-2">
                    <span className="truncate">Before · Your Uploaded File (untouched)</span>
                    <span className="font-mono shrink-0">6 rows · 5 mistakes</span>
                  </div>
                  <div className="overflow-hidden">
                    <table className="w-full table-fixed text-left text-[11px] sm:text-xs font-mono tabular-nums border-collapse">
                      <colgroup>
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '34%' }} />
                        <col style={{ width: '16%' }} />
                        <col style={{ width: '20%' }} />
                        <col style={{ width: '18%' }} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                          <th className="py-1.5 pr-2 truncate">ID</th>
                          <th className="py-1.5 pr-2 truncate">Customer</th>
                          <th className="py-1.5 pr-2 truncate">Units</th>
                          <th className="py-1.5 pr-2 truncate">Date</th>
                          <th className="py-1.5 truncate">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {BEFORE_ROWS.map((r, i) => (
                          <tr key={i} className="border-b border-[var(--border)]/60">
                            {r.map((c, j) => (
                              <td
                                key={j}
                                className={`py-2 pr-2 truncate ${
                                  c === '#DIV/0!' || c === '2026-02-31' || c.includes('<script>')
                                    ? 'text-[var(--error)] font-semibold'
                                    : c === 'N/A' || c === '-3' || c === ''
                                      ? 'text-[var(--warning)]'
                                      : 'text-[var(--muted)]'
                                }`}
                              >
                                {c === '' ? '(blank)' : c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* AFTER (clipped overlay controlled by slider) */}
                <div
                  className="absolute inset-0 bg-[var(--surface)] p-3 sm:p-4 overflow-hidden"
                  style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[var(--primary)] mb-2">
                    <span className="truncate">After · Approved Fixes Only</span>
                    <span className="font-mono shrink-0">6 = 4 clean + 2 separated</span>
                  </div>
                  <div className="overflow-hidden">
                    <table className="w-full table-fixed text-left text-[11px] sm:text-xs font-mono tabular-nums border-collapse">
                      <colgroup>
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '34%' }} />
                        <col style={{ width: '16%' }} />
                        <col style={{ width: '20%' }} />
                        <col style={{ width: '18%' }} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                          <th className="py-1.5 pr-2 truncate">ID</th>
                          <th className="py-1.5 pr-2 truncate">Customer</th>
                          <th className="py-1.5 pr-2 truncate">Units</th>
                          <th className="py-1.5 pr-2 truncate">Date</th>
                          <th className="py-1.5 truncate">Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {AFTER_ROWS.map((r, i) => (
                          <tr key={i} className="border-b border-[var(--border)]/60">
                            {r.map((c, j) => (
                              <td
                                key={j}
                                className={`py-2 pr-2 truncate ${
                                  c.includes('Excluded')
                                    ? 'text-[var(--primary)] font-semibold'
                                    : c.includes('check') || c.includes('flagged')
                                      ? 'text-[var(--warning)]'
                                      : 'text-[var(--text)]'
                                }`}
                              >
                                {c}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Divider handle */}
                <div
                  className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[var(--primary)]"
                  style={{ left: `${sliderPct}%` }}
                >
                  <div className="w-6 h-6 rounded-full bg-[var(--primary)] text-[var(--on-primary)] flex items-center justify-center absolute top-1/2 -translate-y-1/2 -translate-x-1/2 text-[10px] font-bold">
                    ↔
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="sr-only">Compare before and after spreadsheet cleaning</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sliderPct}
                  onChange={(e) => setSliderPct(Number(e.target.value))}
                  aria-label="Before and after comparison slider"
                  className="w-full accent-[var(--primary)] cursor-pointer"
                />
              </label>

              <p className="text-[11px] text-[var(--muted)]">
                Quick preview showing how cleaning works. Nothing ever changes in your file until you click Apply.
              </p>
            </div>
          </div>
        </div>

        {/* 4 Data Guarantee Strip (full-width below split hero) */}
        <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: Lock,
              color: 'text-[var(--primary)]',
              title: 'Original file stays safe',
              desc: 'We keep a locked read-only copy of your upload from the very start.',
            },
            {
              icon: FileCheck2,
              color: 'text-[var(--accent-blue)]',
              title: 'You approve every fix',
              desc: 'Nothing changes behind your back—not even extra spaces.',
            },
            {
              icon: History,
              color: 'text-[var(--accent-red)]',
              title: 'Zero lost rows',
              desc: 'Every removed duplicate stays recoverable, and you can undo anytime.',
            },
            {
              icon: Shield,
              color: 'text-[var(--primary)]',
              title: 'Leading zeros protected',
              desc: 'ID codes and phone numbers keep their zeros; unsafe formulas are blocked.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2"
              >
                <Icon className={`w-5 h-5 ${item.color}`} aria-hidden="true" />
                <h2 className="text-sm font-bold text-[var(--text)]">{item.title}</h2>
                <p className="text-xs text-[var(--muted)] leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 6-step overview */}
      <section className="px-4 sm:px-6 max-w-[1320px] mx-auto space-y-6">
        <div className="max-w-2xl space-y-2">
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            Six simple steps from raw spreadsheet to clear report
          </h2>
          <p className="text-sm text-[var(--muted)]">
            Every step uses plain everyday language so anyone on your team can follow along easily.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            { num: '01', title: 'Upload', desc: 'Open any .xlsx, .xls, or .csv file, pick your country currency, and check what is inside first.' },
            { num: '02', title: 'Check', desc: 'See a clear health score out of 100 and spot blank cells, wrong dates, and spelling typos.' },
            { num: '03', title: 'Clean', desc: 'Look at before-and-after previews, click Apply only on fixes you want, and undo anytime.' },
            { num: '04', title: 'Analyse', desc: 'Watch step-by-step smart thinking, add new calculated columns, and explore statistical summaries.' },
            { num: '05', title: 'Dashboard', desc: 'Build multiple colorful graphs, get clear web-guided chart titles, and save them with full stories.' },
            { num: '06', title: 'Export', desc: 'Download a colorful Excel workbook and a plain-English PDF report with your charts and company advice.' },
          ].map((s, idx) => (
            <div key={s.num} className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2">
              <span
                className={`text-xs font-mono font-semibold ${
                  idx % 3 === 0
                    ? 'text-[var(--primary)]'
                    : idx % 3 === 1
                      ? 'text-[var(--accent-blue)]'
                      : 'text-[var(--accent-red)]'
                }`}
              >
                {s.num}.
              </span>
              <h3 className="text-base font-bold text-[var(--text)]">{s.title}</h3>
              <p className="text-xs text-[var(--muted)] leading-relaxed">{s.desc}</p>
            </div>
          ))}
        </div>

        {/* Dedicated page links strip */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2">
          <button
            type="button"
            onClick={() => onNavigatePage('plans')}
            className="flex flex-col items-start justify-between gap-2 w-full min-w-0 text-left rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--accent-blue)] transition-colors"
          >
            <div className="flex items-center gap-1.5 w-full text-xs font-semibold text-[var(--accent-blue)]">
              <CreditCard className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Plans</span>
            </div>
            <div className="flex items-start justify-between gap-2 w-full text-sm font-bold text-[var(--text)] leading-snug">
              <span className="min-w-0">Compare Free, Starter, Medium &amp; Master</span>
              <ArrowRight className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent-blue)]" aria-hidden="true" />
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed w-full">
              Transparent pricing on its own dedicated page.
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('security')}
            className="flex flex-col items-start justify-between gap-2 w-full min-w-0 text-left rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--accent-red)] transition-colors"
          >
            <div className="flex items-center gap-1.5 w-full text-xs font-semibold text-[var(--accent-red)]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Security</span>
            </div>
            <div className="flex items-start justify-between gap-2 w-full text-sm font-bold text-[var(--text)] leading-snug">
              <span className="min-w-0">See how your spreadsheets stay safe</span>
              <ArrowRight className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent-red)]" aria-hidden="true" />
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed w-full">
              Full safety checks, zero lost rows, and 24h cleanup.
            </p>
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('policies')}
            className="flex flex-col items-start justify-between gap-2 w-full min-w-0 text-left rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-5 hover:border-[var(--primary)] transition-colors"
          >
            <div className="flex items-center gap-1.5 w-full text-xs font-semibold text-[var(--primary)]">
              <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Policies</span>
            </div>
            <div className="flex items-start justify-between gap-2 w-full text-sm font-bold text-[var(--text)] leading-snug">
              <span className="min-w-0">Privacy, terms, refunds &amp; company details</span>
              <ArrowRight className="w-4 h-4 shrink-0 mt-0.5 text-[var(--primary)]" aria-hidden="true" />
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed w-full">
              Written clearly in everyday language without fine print.
            </p>
          </button>
        </div>
      </section>

      {/* Honest Footer with Legal & Business Details */}
      <footer className="border-t border-[var(--border)] px-4 sm:px-6 pt-10 max-w-[1320px] mx-auto">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs text-[var(--muted)] pb-8">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                onNavigatePage('landing');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-label="Data Health home"
              title="Go to homepage"
              className="inline-flex items-center gap-2 font-bold text-sm text-[var(--text)] cursor-pointer hover:opacity-85 transition-opacity"
            >
              <BrandLogoIcon className="w-5 h-5 shrink-0" />
              <span>Data <span className="text-[var(--primary)]">Health</span><span className="text-[var(--accent-red)]">.</span></span>
            </button>
            <p className="leading-relaxed">{BUSINESS_DETAILS.legalName}</p>
            <p className="leading-relaxed">{BUSINESS_DETAILS.address}</p>
            <p>{BUSINESS_DETAILS.supportEmail}</p>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-[var(--text)]">Policies</div>
            <ul className="space-y-1.5">
              <li><button type="button" onClick={() => onOpenLegalPage('privacy')} className="hover:text-[var(--primary)]">Privacy Policy</button></li>
              <li><button type="button" onClick={() => onOpenLegalPage('terms')} className="hover:text-[var(--primary)]">Terms of Use</button></li>
              <li><button type="button" onClick={() => onOpenLegalPage('refund')} className="hover:text-[var(--primary)]">Refunds & Canceling</button></li>
              <li><button type="button" onClick={() => onOpenLegalPage('cookies')} className="hover:text-[var(--primary)]">Cookies & Storage</button></li>
            </ul>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-[var(--text)]">Commitments</div>
            <ul className="space-y-1.5">
              <li><button type="button" onClick={() => onOpenLegalPage('business')} className="hover:text-[var(--primary)]">Company Details & Licenses</button></li>
              <li>24-hour file auto-cleanup</li>
              <li>Account deletion honored anytime</li>
              <li>One-click email unsubscribe</li>
            </ul>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-[var(--text)]">Open Licenses</div>
            <p className="leading-relaxed">{BUSINESS_DETAILS.fontLicense}</p>
            <p className="leading-relaxed">{BUSINESS_DETAILS.iconLicense}</p>
          </div>
        </div>
        <div className="border-t border-[var(--border)] pt-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[var(--muted)]">
          <span>© {new Date().getFullYear()} {BUSINESS_DETAILS.legalName}</span>
          <span>No fake reviews · No hidden fees · Plain everyday language</span>
        </div>
      </footer>
    </div>
  );
}
