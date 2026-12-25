import { useState } from 'react';
import {
  ChevronDown,
  FileSpreadsheet,
  Headphones,
  HelpCircle,
  Menu,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { UserProfile, WorkflowStep } from '../types/data';
import { ThemeToggle } from './ThemeToggle';

interface HeaderProps {
  step: WorkflowStep;
  userProfile: UserProfile | null;
  hasWorkbook: boolean;
  onNavigateStep: (step: WorkflowStep) => void;
  onOpenAuth: () => void;
  onOpenAccount: () => void;
  onOpenHelp: () => void;
  onOpenSupport: () => void;
  onOpenLegalPage: (tab: 'privacy' | 'terms' | 'refund' | 'cookies' | 'business') => void;
}

export function Header({
  step,
  userProfile,
  hasWorkbook,
  onNavigateStep,
  onOpenAuth,
  onOpenAccount,
  onOpenHelp,
  onOpenSupport,
  onOpenLegalPage,
}: HeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);

  const isWorkspaceActive = ['upload', 'check', 'clean', 'analyse', 'dashboard', 'export'].includes(step);

  return (
    <header className="sticky top-0 z-40 frosted-nav border-b border-[var(--border)]">
      {/* Subtle emerald · blue · red top brand hairline */}
      <div className="h-[3px] w-full flex">
        <div className="flex-1 bg-[var(--primary)]" />
        <div className="flex-1 bg-[var(--accent-blue)]" />
        <div className="w-16 bg-[var(--accent-red)]" />
      </div>
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigateStep('landing')}
          className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 focus-visible:outline-2"
        >
          <FileSpreadsheet className="w-5 h-5 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
          <span>Data <span className="text-[var(--primary)]">Health</span><span className="text-[var(--accent-red)]">.</span></span>
        </button>

        {/* Zone 2: Clean single-line nav links — each opens its own page */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-sm font-medium text-[var(--muted)]">
          <button
            type="button"
            onClick={() => onNavigateStep(hasWorkbook ? (isWorkspaceActive ? step : 'check') : 'upload')}
            className={`hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              isWorkspaceActive ? 'border-[var(--primary)] text-[var(--text)] font-semibold' : 'border-transparent'
            }`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => onNavigateStep('plans')}
            className={`hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              step === 'plans' ? 'border-[var(--accent-blue)] text-[var(--text)] font-semibold' : 'border-transparent hover:border-[var(--border)]'
            }`}
          >
            Plans
          </button>
          <button
            type="button"
            onClick={() => onNavigateStep('security')}
            className={`hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
              step === 'security' ? 'border-[var(--accent-red)] text-[var(--text)] font-semibold' : 'border-transparent hover:border-[var(--border)]'
            }`}
          >
            Security
          </button>

          {/* Policies dropdown -> navigates to dedicated Policies page */}
          <div
            className="relative"
            onMouseEnter={() => setResourcesOpen(true)}
            onMouseLeave={() => setResourcesOpen(false)}
          >
            <button
              type="button"
              onClick={() => {
                setResourcesOpen(false);
                onNavigateStep('policies');
              }}
              aria-expanded={resourcesOpen}
              className={`inline-flex items-center gap-1 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                step === 'policies' ? 'border-[var(--primary)] text-[var(--text)] font-semibold' : 'border-transparent'
              }`}
            >
              <span>Policies</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${resourcesOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            {resourcesOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full pt-2 w-52 z-50"
              >
                <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-sm py-1.5">
                  {[
                    { key: 'privacy' as const, label: 'Privacy Policy' },
                    { key: 'terms' as const, label: 'Terms of Use' },
                    { key: 'refund' as const, label: 'Refunds & Canceling' },
                    { key: 'cookies' as const, label: 'Cookies & Storage' },
                    { key: 'business' as const, label: 'Company Details' },
                  ].map((item) => (
                    <button
                      key={item.key}
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setResourcesOpen(false);
                        onOpenLegalPage(item.key);
                      }}
                      className="w-full text-left px-4 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] hover:text-[var(--primary)] transition-colors"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Theme, Help & Sign In / Account */}
        <div className="flex items-center gap-2 shrink-0">
          <ThemeToggle />
          <button
            type="button"
            onClick={onOpenSupport}
            aria-label="Customer support"
            title="Customer Support"
            className="inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] text-[var(--accent-blue)] hover:bg-[var(--accent-blue-soft)] transition-colors shrink-0"
          >
            <Headphones className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onOpenHelp}
            aria-label="Open help guide"
            title="Help & Data Rules"
            className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors shrink-0"
          >
            <HelpCircle className="w-4 h-4" aria-hidden="true" />
          </button>

          {userProfile ? (
            <button
              type="button"
              onClick={onOpenAccount}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[38px] max-w-[170px]"
              title={`Account: ${userProfile.displayName} (${userProfile.plan})`}
            >
              <User className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{userProfile.displayName}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 min-h-[38px]"
            >
              Sign in
            </button>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shrink-0"
          >
            {menuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep(hasWorkbook ? 'check' : 'upload');
            }}
            className="block w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('plans');
            }}
            className="block w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            Plans
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('security');
            }}
            className="inline-flex items-center gap-2 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--accent-red)]" aria-hidden="true" />
            Security
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('policies');
            }}
            className="block w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            Policies
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenSupport();
            }}
            className="inline-flex items-center gap-2 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium text-[var(--accent-blue)] hover:bg-[var(--surface-subtle)]"
          >
            <Headphones className="w-4 h-4" aria-hidden="true" />
            Customer Support
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenHelp();
            }}
            className="block w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            Help & Data Rules
          </button>
        </div>
      )}
    </header>
  );
}
