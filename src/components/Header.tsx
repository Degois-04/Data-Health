import { useState } from 'react';
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  Cookie,
  CreditCard,
  FileText,
  Headphones,
  HelpCircle,
  LayoutGrid,
  Lock,
  Menu,
  Moon,
  RotateCcw,
  ScrollText,
  Shield,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react';
import { UserProfile, WorkflowStep } from '../types/data';
import { BrandLogoIcon } from './BrandLogoIcon';
import { useIsDarkTheme } from '../lib/useIsDarkTheme';
import { toggleThemeMode } from '../lib/theme';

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
  const isDarkTheme = useIsDarkTheme();

  const isWorkspaceActive = ['upload', 'check', 'clean', 'analyse', 'dashboard', 'export'].includes(step);
  const isAdminPage = step === 'admin';

  if (isAdminPage) {
    return (
      <header className="sticky top-0 z-45 frosted-nav border-b border-[var(--border)]">
        <div className="h-[3px] w-full flex">
          <div className="flex-1 bg-[var(--primary)]" />
          <div className="flex-1 bg-[var(--accent-blue)]" />
          <div className="w-16 bg-[var(--accent-red)]" />
        </div>
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => onNavigateStep('landing')}
            aria-label="Data Health home"
            title="Go to homepage"
            className="inline-flex items-center gap-1.5 sm:gap-2 text-base sm:text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap min-w-0 cursor-pointer hover:opacity-90 transition-opacity"
          >
            <BrandLogoIcon className="w-6 h-6 shrink-0" />
            <span className="truncate">Data <span className="text-[var(--primary)]">Health</span> <span className="text-[11px] sm:text-xs font-semibold px-1.5 sm:px-2 py-0.5 rounded bg-[var(--primary)] text-[var(--on-primary)] ml-0.5 sm:ml-1">Admin</span></span>
          </button>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={() => toggleThemeMode(isDarkTheme)}
              aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors shrink-0"
            >
              {isDarkTheme ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => onNavigateStep('landing')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-[var(--surface-subtle)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Exit Admin</span>
            </button>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 frosted-nav border-b border-[var(--border)]">
      {/* Subtle brand hairline */}
      <div className="h-[3px] w-full flex">
        <div className="flex-1 bg-[var(--primary)]" />
        <div className="flex-1 bg-[var(--accent-blue)]" />
        <div className="w-16 bg-[var(--accent-red)]" />
      </div>
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-3 sm:gap-4">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigateStep('landing')}
          aria-label="Data Health home"
          title="Go to homepage"
          className="inline-flex items-center gap-2 text-lg font-bold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 cursor-pointer hover:opacity-90 transition-opacity focus-visible:outline-2"
        >
          <BrandLogoIcon className="w-6 h-6 shrink-0" />
          <span>Data <span className="text-[var(--primary)]">Health</span><span className="text-[var(--accent-red)]">.</span></span>
        </button>

        {/* Zone 2 & 3 combined on right side: navbar shifted to right */}
        <div className="flex items-center gap-3 sm:gap-5 min-w-0">
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-3.5 xl:gap-5 text-sm font-medium text-[var(--muted)]">
            <button
              type="button"
              onClick={() => onNavigateStep(hasWorkbook ? (isWorkspaceActive ? step : 'check') : 'upload')}
              className={`inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                isWorkspaceActive ? 'border-[var(--primary)] text-[var(--text)] font-semibold' : 'border-transparent'
              }`}
            >
              <LayoutGrid className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
              <span>Workspace</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateStep('plans')}
              className={`inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                step === 'plans' ? 'border-[var(--accent-blue)] text-[var(--text)] font-semibold' : 'border-transparent hover:border-[var(--border)]'
              }`}
            >
              <CreditCard className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
              <span>Plans</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateStep('security')}
              className={`inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                step === 'security' ? 'border-[var(--accent-red)] text-[var(--text)] font-semibold' : 'border-transparent hover:border-[var(--border)]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 text-[var(--accent-red)] shrink-0" aria-hidden="true" />
              <span>Security</span>
            </button>
            {userProfile?.role === 'admin' && (
              <button
                type="button"
                onClick={() => onNavigateStep('admin')}
                className={`inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  isAdminPage ? 'border-[#4F46E5] text-[var(--text)] font-semibold' : 'border-transparent hover:border-[var(--border)]'
                }`}
              >
                <Shield className="w-4 h-4 text-[#4F46E5] shrink-0" aria-hidden="true" />
                <span>Admin Panel</span>
              </button>
            )}

            {/* Policies dropdown */}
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
                className={`inline-flex items-center gap-1.5 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                  step === 'policies' ? 'border-[var(--primary)] text-[var(--text)] font-semibold' : 'border-transparent'
                }`}
              >
                <FileText className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
                <span>Policies</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${resourcesOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              {resourcesOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full pt-2 w-56 z-50"
                >
                  <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] shadow-sm py-1.5">
                    {[
                      { key: 'privacy' as const, label: 'Privacy Policy', icon: Lock },
                      { key: 'terms' as const, label: 'Terms of Use', icon: ScrollText },
                      { key: 'refund' as const, label: 'Refunds & Canceling', icon: RotateCcw },
                      { key: 'cookies' as const, label: 'Cookies & Storage', icon: Cookie },
                      { key: 'business' as const, label: 'Company Details', icon: Building2 },
                    ].map((item) => {
                      const ItemIcon = item.icon;
                      return (
                        <button
                          key={item.key}
                          role="menuitem"
                          type="button"
                          onClick={() => {
                            setResourcesOpen(false);
                            onOpenLegalPage(item.key);
                          }}
                          className="w-full inline-flex items-center gap-2.5 text-left px-4 py-2 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-subtle)] hover:text-[var(--primary)] transition-colors"
                        >
                          <ItemIcon className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" aria-hidden="true" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => toggleThemeMode(isDarkTheme)}
              aria-label={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors shrink-0"
            >
              {isDarkTheme ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onOpenSupport}
              aria-label="Customer support"
              title="Customer Support"
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--accent-blue)]/40 bg-[var(--surface)] text-[var(--accent-blue)] hover:bg-[var(--accent-blue-soft)] transition-colors shrink-0"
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
                aria-label="Open profile & account"
                className={`inline-flex items-center justify-center w-9 h-9 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold hover:opacity-90 transition-opacity shrink-0 ${
                  step === 'account' ? 'ring-2 ring-[var(--accent-blue)]' : ''
                }`}
                title={`Account: ${userProfile.displayName} (${userProfile.plan})`}
              >
                {userProfile.profilePictureUrl ? (
                  <img
                    src={userProfile.profilePictureUrl}
                    alt={userProfile.displayName}
                    className="w-full h-full object-cover rounded-[8px]"
                  />
                ) : (
                  <User className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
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
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shrink-0"
            >
              {menuOpen ? <X className="w-4 h-4" aria-hidden="true" /> : <Menu className="w-4 h-4" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Menu */}
      {menuOpen && (
        <div className="lg:hidden border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 space-y-1">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep(hasWorkbook ? 'check' : 'upload');
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <LayoutGrid className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('plans');
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <CreditCard className="w-4 h-4 text-[var(--accent-blue)] shrink-0" aria-hidden="true" />
            <span>Plans</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('security');
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <ShieldCheck className="w-4 h-4 text-[var(--accent-red)] shrink-0" aria-hidden="true" />
            <span>Security</span>
          </button>
          {userProfile?.role === 'admin' && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onNavigateStep('admin');
              }}
              className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)] text-[#4F46E5]"
            >
              <Shield className="w-4 h-4 text-[#4F46E5] shrink-0" aria-hidden="true" />
              <span>Admin Panel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onNavigateStep('policies');
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <FileText className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <span>Policies</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenSupport();
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium text-[var(--accent-blue)] hover:bg-[var(--surface-subtle)]"
          >
            <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Customer Support</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenHelp();
            }}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            <HelpCircle className="w-4 h-4 text-[var(--muted)] shrink-0" aria-hidden="true" />
            <span>Help & Data Rules</span>
          </button>
          <button
            type="button"
            onClick={() => toggleThemeMode(isDarkTheme)}
            className="inline-flex items-center gap-2.5 w-full text-left px-3 py-2.5 rounded-[8px] text-sm font-medium hover:bg-[var(--surface-subtle)]"
          >
            {isDarkTheme ? (
              <Sun className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            )}
            <span>{isDarkTheme ? 'Switch to light mode' : 'Switch to dark mode'}</span>
          </button>
        </div>
      )}
    </header>
  );
}
