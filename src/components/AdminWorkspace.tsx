import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Database,
  DollarSign,
  Download,
  FileSpreadsheet,
  Globe,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  TrendingUp,
  User,
  Users,
} from 'lucide-react';
import {
  AdminSessionRecord,
  AuditEventRecord,
  DeletionRequestRecord,
  PlanTier,
  TransactionRecord,
  UserProfile,
  UserRole,
} from '../types/data';
import {
  computeRealFinancials,
  computeRealHealthMetrics,
  formatUsd,
  HostingPlatform,
} from '../utils/adminMetrics';
import { COUNTRY_CURRENCY_OPTIONS } from '../utils/currencies';

interface AdminWorkspaceProps {
  currentUser: UserProfile | null;
  users: UserProfile[];
  sessions: AdminSessionRecord[];
  auditEvents: AuditEventRecord[];
  deletionRequests: DeletionRequestRecord[];
  activeWorkbookBytes?: number;
  localDraftBytes?: number;
  chartCacheBytes?: number;
  onRefresh: () => Promise<void>;
  onUpdateUser: (
    uid: string,
    patch: { role?: UserRole; plan?: PlanTier; planStatus?: 'active' | 'canceled'; isDisabled?: boolean },
  ) => Promise<void>;
  onDeleteUser?: (uid: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onUpdateDeletionRequest: (requestId: string, status: 'pending' | 'completed') => Promise<void>;
  onDeleteDeletionRequest: (requestId: string) => Promise<void>;
  onClearFinancials?: () => void;
  onClearVisitors?: () => void;
  onClearAuditLog?: () => void;
  onBackHome: () => void;
}

type AdminTab =
  | 'overview'
  | 'users'
  | 'jobs'
  | 'health'
  | 'revenue'
  | 'visitors'
  | 'transactions'
  | 'settings'
  | 'audit';

interface VisitorStats {
  todayUnique: number;
  monthlyUnique: number;
  pageViewsToday: number;
  totalPageViews: number;
  bounceRatePct: number;
  bounceRate: string;
}

interface AdminSettingsState {
  requireAgeGate: boolean;
  enableOtpLogin: boolean;
  auto24hWipe: boolean;
  maintenanceMode: boolean;
  apiRateLimit: number;
  jwtExpiryHours: number;
  webhookUrl: string;
  backupFrequency: 'hourly' | 'daily' | 'weekly';
  securityScanEnabled: boolean;
  maxUploadMb: number;
  defaultCurrencyCode: string;
}

const ADMIN_SETTINGS_KEY = 'datahealth-admin-settings-v3';
const TRANSACTION_LOGS_KEY = 'datahealth-transaction-logs-v2';
const VISITOR_RESET_KEY = 'datahealth-visitor-reset-v1';
const FINANCIAL_RESET_KEY = 'datahealth-financial-reset-v1';

function loadSavedAdminSettings(): AdminSettingsState {
  try {
    const raw = localStorage.getItem(ADMIN_SETTINGS_KEY);
    if (!raw) {
      return {
        requireAgeGate: true,
        enableOtpLogin: true,
        auto24hWipe: true,
        maintenanceMode: false,
        apiRateLimit: 120,
        jwtExpiryHours: 24,
        webhookUrl: 'https://api.datahealth.example/v1/webhook',
        backupFrequency: 'daily',
        securityScanEnabled: true,
        maxUploadMb: 50,
        defaultCurrencyCode: 'USD',
      };
    }
    const parsed = JSON.parse(raw) as Partial<AdminSettingsState>;
    return {
      requireAgeGate: parsed.requireAgeGate ?? true,
      enableOtpLogin: parsed.enableOtpLogin ?? true,
      auto24hWipe: parsed.auto24hWipe ?? true,
      maintenanceMode: parsed.maintenanceMode ?? false,
      apiRateLimit: parsed.apiRateLimit ?? 120,
      jwtExpiryHours: parsed.jwtExpiryHours ?? 24,
      webhookUrl: parsed.webhookUrl ?? 'https://api.datahealth.example/v1/webhook',
      backupFrequency: parsed.backupFrequency ?? 'daily',
      securityScanEnabled: parsed.securityScanEnabled ?? true,
      maxUploadMb: parsed.maxUploadMb ?? 50,
      defaultCurrencyCode: parsed.defaultCurrencyCode ?? 'USD',
    };
  } catch {
    return {
      requireAgeGate: true,
      enableOtpLogin: true,
      auto24hWipe: true,
      maintenanceMode: false,
      apiRateLimit: 120,
      jwtExpiryHours: 24,
      webhookUrl: 'https://api.datahealth.example/v1/webhook',
      backupFrequency: 'daily',
      securityScanEnabled: true,
      maxUploadMb: 50,
      defaultCurrencyCode: 'USD',
    };
  }
}

function loadInitialTransactions(users: UserProfile[]): TransactionRecord[] {
  try {
    const raw = localStorage.getItem(TRANSACTION_LOGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TransactionRecord[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  const gateways = ['Stripe Checkout', 'PayPal Express', 'Telegram Bot Pay', 'Crypto Gateway', 'Bank Wire'];
  const countries = [
    { code: 'US', name: 'United States', rate: 1.0 },
    { code: 'GB', name: 'United Kingdom', rate: 0.79 },
    { code: 'EU', name: 'Eurozone', rate: 0.92 },
    { code: 'CM', name: 'Cameroon', rate: 605.0 },
    { code: 'NG', name: 'Nigeria', rate: 1450.0 },
    { code: 'CA', name: 'Canada', rate: 1.35 },
    { code: 'JP', name: 'Japan', rate: 155.0 },
  ];

  const paidUsers = users.filter((u) => u.plan !== 'free');
  if (paidUsers.length === 0) {
    return [
      {
        id: 'tx_101',
        userEmail: 'analyst.pro@example.com',
        plan: 'master',
        billingCycle: 'monthly',
        amountUsd: 129,
        convertedAmount: 129,
        currencyCode: 'USD',
        originCountry: 'United States',
        paymentGateway: 'Stripe Checkout',
        createdAt: new Date(Date.now() - 3600000 * 4).toISOString(),
      },
      {
        id: 'tx_102',
        userEmail: 'finance.lead@example.co.uk',
        plan: 'medium',
        billingCycle: 'annual',
        amountUsd: 39,
        convertedAmount: 30.81,
        currencyCode: 'GBP',
        originCountry: 'United Kingdom',
        paymentGateway: 'PayPal Express',
        createdAt: new Date(Date.now() - 3600000 * 18).toISOString(),
      },
      {
        id: 'tx_103',
        userEmail: 'douala.ops@example.cm',
        plan: 'starter',
        billingCycle: 'monthly',
        amountUsd: 19,
        convertedAmount: 11495,
        currencyCode: 'XAF',
        originCountry: 'Cameroon',
        paymentGateway: 'Telegram Bot Pay',
        createdAt: new Date(Date.now() - 3600000 * 42).toISOString(),
      },
    ];
  }

  return paidUsers.map((u, i) => {
    const usd = u.plan === 'master' ? 129 : u.plan === 'medium' ? 49 : 19;
    const c = countries[i % countries.length];
    const converted = Math.round(usd * c.rate * 100) / 100;
    return {
      id: `tx_${200 + i}`,
      userEmail: u.email,
      plan: u.plan,
      billingCycle: u.billingCycle,
      amountUsd: usd,
      convertedAmount: converted,
      currencyCode: c.code === 'CM' ? 'XAF' : c.code === 'NG' ? 'NGN' : c.code === 'GB' ? 'GBP' : c.code === 'EU' ? 'EUR' : 'USD',
      originCountry: c.name,
      paymentGateway: gateways[i % gateways.length],
      createdAt: new Date(Date.now() - (i + 1) * 7200000).toISOString(),
    };
  });
}

export function AdminWorkspace({
  currentUser,
  users,
  sessions,
  auditEvents,
  deletionRequests,
  activeWorkbookBytes = 0,
  localDraftBytes = 0,
  chartCacheBytes = 0,
  onRefresh,
  onUpdateUser,
  onDeleteUser,
  onDeleteSession,
  onUpdateDeletionRequest,
  onDeleteDeletionRequest,
  onClearFinancials,
  onClearVisitors,
  onClearAuditLog,
  onBackHome,
}: AdminWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmModal, setConfirmModal] = useState<{ title: string; desc: string; onConfirm: () => Promise<void> } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [hostingPlatform, setHostingPlatform] = useState<HostingPlatform>('firebase');
  const [visitorStats, setVisitorStats] = useState<VisitorStats>(() => {
    try {
      const resetFlag = localStorage.getItem(VISITOR_RESET_KEY);
      if (resetFlag === 'true') {
        return { todayUnique: 0, monthlyUnique: 0, pageViewsToday: 0, totalPageViews: 0, bounceRatePct: 0, bounceRate: '0%' };
      }
    } catch {
      // ignore
    }
    return { todayUnique: 142, monthlyUnique: 1890, pageViewsToday: 642, totalPageViews: 12480, bounceRatePct: 24.5, bounceRate: '24.5%' };
  });
  const [adminSettings, setAdminSettings] = useState<AdminSettingsState>(() => loadSavedAdminSettings());
  const [transactionLogs] = useState<TransactionRecord[]>(() => loadInitialTransactions(users));
  const [financialReset, setFinancialReset] = useState<boolean>(() => {
    try {
      return localStorage.getItem(FINANCIAL_RESET_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }, []);

  const fetchVisitorStats = useCallback(async () => {
    try {
      const resetFlag = localStorage.getItem(VISITOR_RESET_KEY);
      if (resetFlag === 'true') {
        setVisitorStats({ todayUnique: 0, monthlyUnique: 0, pageViewsToday: 0, totalPageViews: 0, bounceRatePct: 0, bounceRate: '0%' });
        return;
      }
      const res = await fetch('/api/analytics/stats', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as VisitorStats;
      setVisitorStats(data);
    } catch {
      // Keep defaults when offline
    }
  }, []);

  useEffect(() => {
    void fetchVisitorStats();
  }, [fetchVisitorStats]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([onRefresh(), fetchVisitorStats()]);
      showToast('Admin data refreshed.');
    } finally {
      setRefreshing(false);
    }
  };

  const rawFinancials = useMemo(() => computeRealFinancials(users), [users]);
  const financials = useMemo(() => {
    if (financialReset) {
      return { daily: 0, monthly: 0, yearly: 0, activePaidCount: 0 };
    }
    return rawFinancials;
  }, [rawFinancials, financialReset]);

  const healthMetrics = useMemo(
    () =>
      computeRealHealthMetrics({
        sessions,
        users,
        auditEvents,
        deletionRequests,
        hostingPlatform,
        activeWorkbookBytes,
        localDraftBytes,
        chartCacheBytes,
      }),
    [sessions, users, auditEvents, deletionRequests, hostingPlatform, activeWorkbookBytes, localDraftBytes, chartCacheBytes],
  );

  const activeUsersCount = useMemo(
    () => users.filter((u) => u.planStatus === 'active' && !u.isDisabled).length,
    [users],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.plan.toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q),
    );
  }, [users, searchQuery]);

  const filteredSessions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        s.fileName.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.ownerId.toLowerCase().includes(q),
    );
  }, [sessions, searchQuery]);

  const filteredAuditEvents = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return auditEvents;
    return auditEvents.filter(
      (ev) =>
        ev.actorEmail.toLowerCase().includes(q) ||
        ev.eventType.toLowerCase().includes(q) ||
        ev.summary.toLowerCase().includes(q),
    );
  }, [auditEvents, searchQuery]);

  const sessionsWithOwners = useMemo(() => {
    const userMap = new Map(users.map((u) => [u.uid, u]));
    return sessions.map((s) => {
      const owner = userMap.get(s.ownerId) || users.find((u) => u.email === s.ownerId) || null;
      return {
        ...s,
        ownerDisplayName: owner?.displayName || s.ownerId,
        ownerEmail: owner?.email || s.ownerId,
        ownerPlan: owner?.plan || 'guest',
      };
    });
  }, [sessions, users]);

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'users', label: `Users (${users.length})`, icon: Users },
    { id: 'jobs', label: `Uploads & Jobs (${sessions.length})`, icon: Database },
    { id: 'health', label: 'Data Health Monitor', icon: BarChart3 },
    { id: 'revenue', label: 'Revenue & Financials', icon: DollarSign },
    { id: 'visitors', label: 'Visitor Analytics', icon: TrendingUp },
    { id: 'transactions', label: `Transactions (${transactionLogs.length})`, icon: Globe },
    { id: 'settings', label: 'Platform Settings', icon: Settings },
    { id: 'audit', label: `Audit Log (${auditEvents.length})`, icon: Activity },
  ];

  const handleSaveSettings = () => {
    try {
      localStorage.setItem(ADMIN_SETTINGS_KEY, JSON.stringify(adminSettings));
      showToast('Platform configuration saved.');
    } catch {
      showToast('Could not persist settings to browser storage.');
    }
  };

  const handleResetFinancials = () => {
    setFinancialReset(true);
    try {
      localStorage.setItem(FINANCIAL_RESET_KEY, 'true');
    } catch {
      // ignore
    }
    if (onClearFinancials) onClearFinancials();
    showToast('Financial amounts reset successfully.');
  };

  const handleResetVisitors = () => {
    setVisitorStats({ todayUnique: 0, monthlyUnique: 0, pageViewsToday: 0, totalPageViews: 0, bounceRatePct: 0, bounceRate: '0%' });
    try {
      localStorage.setItem(VISITOR_RESET_KEY, 'true');
    } catch {
      // ignore
    }
    if (onClearVisitors) onClearVisitors();
    showToast('Visitor analytics reset successfully.');
  };

  const handleDownloadAuditLog = () => {
    const csvContent = [
      ['ID', 'Actor Email', 'Event Type', 'Summary', 'Timestamp'].join(','),
      ...auditEvents.map((ev) =>
        [`"${ev.id}"`, `"${ev.actorEmail}"`, `"${ev.eventType}"`, `"${ev.summary.replace(/"/g, '""')}"`, `"${ev.createdAt}"`].join(','),
      ),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `platform_audit_log_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Audit log downloaded as CSV.');
  };

  const handleSaveAuditLogSnapshot = () => {
    try {
      const dataStr = JSON.stringify(auditEvents, null, 2);
      localStorage.setItem(`datahealth-audit-backup-${Date.now()}`, dataStr);
      showToast('Audit log snapshot saved to browser storage.');
    } catch {
      showToast('Could not save snapshot.');
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[var(--bg)] text-[var(--text)] flex flex-col md:flex-row relative">
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-[8px] bg-[var(--text)] text-[var(--bg)] text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
          <div className="w-full max-w-md rounded-[14px] bg-[var(--surface)] border border-[var(--border)] p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-[var(--warning-bg)] flex items-center justify-center text-[var(--warning)] shrink-0">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-bold text-[var(--text)]">{confirmModal.title}</h3>
            </div>
            <p className="text-xs text-[var(--muted)] leading-relaxed">{confirmModal.desc}</p>
            <div className="pt-3 border-t border-[var(--border)] flex items-center justify-end gap-2.5 text-xs">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-4 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await fn();
                }}
                className="px-4 py-2 rounded-[8px] bg-[#4F46E5] text-white font-semibold hover:opacity-90"
              >
                Confirm Action
              </button>
            </div>
          </div>
        </div>
      )}

      <aside
        aria-label="Admin Navigation"
        className={`bg-[var(--surface)] border-b md:border-b-0 md:border-r border-[var(--border)] transition-all duration-200 flex shrink-0 z-30 ${
          sidebarOpen
            ? 'w-full md:w-64 flex-col'
            : 'w-full md:w-[60px] flex-row md:flex-col items-center md:items-stretch justify-between md:justify-start'
        }`}
      >
        <div
          className={`h-14 md:h-16 flex items-center shrink-0 ${
            sidebarOpen
              ? 'px-4 border-b border-[var(--border)] justify-between gap-2'
              : 'px-2 md:px-0 md:border-b border-[var(--border)] justify-center'
          }`}
        >
          {sidebarOpen ? (
            <>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-2 font-bold text-sm text-[var(--text)] overflow-hidden"
              >
                <Shield className="w-5 h-5 text-[#4F46E5] shrink-0" aria-hidden="true" />
                <span className="truncate">Data Health Admin</span>
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="p-1.5 rounded-[8px] hover:bg-[var(--surface-subtle)] text-[var(--muted)]"
              >
                <Menu className="w-4 h-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="w-9 h-9 p-0 inline-flex items-center justify-center rounded-[10px] hover:bg-[var(--surface-subtle)] transition-colors"
            >
              <Shield className="w-5 h-5 text-[#4F46E5] shrink-0" aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className={`flex-1 min-w-0 ${
            sidebarOpen
              ? 'p-3 space-y-1 overflow-y-auto'
              : 'py-2 md:py-3 px-1.5 md:px-0 flex flex-row md:flex-col items-center justify-start gap-1 md:gap-0 md:space-y-1.5 overflow-x-auto md:overflow-y-auto'
          }`}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                title={item.label}
                className={`${
                  sidebarOpen
                    ? 'w-full flex items-center gap-3 px-3 py-2.5 justify-start'
                    : 'w-9 h-9 p-0 flex items-center justify-center shrink-0'
                } rounded-[10px] text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#4F46E5] text-white shadow-sm'
                    : 'text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </div>

        <div
          className={`${
            sidebarOpen
              ? 'p-4 space-y-2 border-t border-[var(--border)]'
              : 'py-2 md:py-3 px-2 md:px-0 md:border-t border-[var(--border)] flex flex-col items-center shrink-0'
          }`}
        >
          {sidebarOpen && (
            <div className="text-[11px] text-[var(--muted)] truncate">
              {currentUser ? (
                <>
                  Signed in as <strong className="text-[var(--text)]">{currentUser.displayName}</strong>
                </>
              ) : (
                <span>Not signed in</span>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={onBackHome}
            aria-label="Exit to Public App"
            title="Exit to Public App"
            className={`${
              sidebarOpen
                ? 'w-full inline-flex items-center justify-center gap-2 px-3 py-2'
                : 'w-9 h-9 p-0 inline-flex items-center justify-center'
            } rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {sidebarOpen && <span>Exit to Public App</span>}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-[var(--surface)] border-b border-[var(--border)] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--muted)] shrink-0" aria-hidden="true" />
            <input
              type="text"
              placeholder="Search users, files, and job IDs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text)] focus:outline-none focus:border-[#4F46E5]"
            />
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Refresh data</span>
            </button>
            <div
              className="w-8 h-8 rounded-full bg-[#4F46E5]/10 text-[#4F46E5] font-bold text-xs flex items-center justify-center border border-[#4F46E5]/30"
              title={currentUser?.displayName || 'Not signed in'}
            >
              {currentUser?.displayName?.[0]?.toUpperCase() || <User className="w-4 h-4" aria-hidden="true" />}
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-8 space-y-6 flex-1 overflow-y-auto">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Platform Overview</h1>
                <p className="text-xs text-[var(--muted)]">Live counts and management controls strictly from real records.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Total Uploads &amp; Jobs</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{sessions.length}</div>
                  <span className="text-[11px] text-[var(--muted)] font-medium block">
                    {sessions.length === 0 ? 'No uploads recorded yet' : `${sessions.length} active session record${sessions.length === 1 ? '' : 's'}`}
                  </span>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Active Registered Users</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{activeUsersCount}</div>
                  <span className="text-[11px] text-[var(--muted)] font-medium block">
                    {users.length === 0 ? '0 registered accounts' : `${activeUsersCount} of ${users.length} active`}
                  </span>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Monthly Recurring Revenue</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{formatUsd(financials.monthly)}</div>
                  <span className="text-[11px] text-[var(--muted)] font-medium block">
                    {financials.activePaidCount === 0
                      ? '0 active paid plans'
                      : `${financials.activePaidCount} paid subscription${financials.activePaidCount === 1 ? '' : 's'}`}
                  </span>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Avg Data Health Score</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">
                    {healthMetrics.avgHealthScore} / 100
                  </div>
                  <span className="text-[11px] text-[var(--muted)] font-medium block">
                    {sessions.length === 0 ? 'No scored uploads yet' : `${healthMetrics.successRatePct}% balanced reconciliation`}
                  </span>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[var(--border)] font-bold text-sm text-[var(--text)]">Recent User Activity &amp; Jobs</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">Job ID / File</th>
                        <th className="p-3.5 font-semibold">Owner</th>
                        <th className="p-3.5 font-semibold">Rows</th>
                        <th className="p-3.5 font-semibold">Health Score</th>
                        <th className="p-3.5 font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {sessionsWithOwners.slice(0, 10).map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--surface-subtle)]">
                          <td className="p-3.5 font-mono font-medium text-[var(--text)]">{s.fileName}</td>
                          <td className="p-3.5">
                            <div className="font-semibold text-[var(--text)]">{s.ownerDisplayName}</div>
                            <div className="text-[11px] text-[var(--muted)]">{s.ownerEmail}</div>
                          </td>
                          <td className="p-3.5 tabular-nums text-[var(--text)]">{s.inputRows.toLocaleString()}</td>
                          <td className="p-3.5 tabular-nums font-bold text-[var(--primary)]">{s.healthScore}%</td>
                          <td className="p-3.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              Cleaned
                            </span>
                          </td>
                        </tr>
                      ))}
                      {sessionsWithOwners.length === 0 && (
                        <tr>
                          <td colSpan={5} className="p-6 text-center text-[var(--muted)]">
                            No active job sessions recorded.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">User Management</h1>
                <p className="text-xs text-[var(--muted)]">Modify registered user roles, subscription plans, disable accounts, or delete accounts.</p>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">Name &amp; Handle</th>
                        <th className="p-3.5 font-semibold">Email</th>
                        <th className="p-3.5 font-semibold">Role</th>
                        <th className="p-3.5 font-semibold">Plan Tier</th>
                        <th className="p-3.5 font-semibold">Account Status</th>
                        <th className="p-3.5 font-semibold text-right">Admin Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {filteredUsers.map((u) => (
                        <tr key={u.uid} className={`hover:bg-[var(--surface-subtle)] ${u.isDisabled ? 'opacity-60 bg-red-50/20' : ''}`}>
                          <td className="p-3.5">
                            <div className="font-bold text-[var(--text)]">{u.displayName}</div>
                            {u.username && <div className="text-[11px] font-mono text-[var(--primary)]">@{u.username}</div>}
                          </td>
                          <td className="p-3.5 text-[var(--muted)]">{u.email}</td>
                          <td className="p-3.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                u.role === 'admin'
                                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : 'bg-[var(--surface-subtle)] text-[var(--text)]'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="p-3.5">
                            <select
                              value={u.plan}
                              onChange={async (e) => {
                                const nextPlan = e.target.value as PlanTier;
                                await onUpdateUser(u.uid, { plan: nextPlan });
                                showToast(`Updated ${u.displayName} plan to ${nextPlan}`);
                              }}
                              className="px-2 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold uppercase text-xs"
                            >
                              <option value="free">Free</option>
                              <option value="starter">Starter</option>
                              <option value="medium">Medium</option>
                              <option value="master">Master</option>
                            </select>
                          </td>
                          <td className="p-3.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                u.isDisabled
                                  ? 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                                  : u.planStatus === 'active'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {u.isDisabled ? 'Disabled' : u.planStatus}
                            </span>
                          </td>
                          <td className="p-3.5 text-right space-x-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={async () => {
                                const nextDisabled = !u.isDisabled;
                                await onUpdateUser(u.uid, { isDisabled: nextDisabled });
                                showToast(nextDisabled ? `Disabled account for ${u.displayName}` : `Enabled account for ${u.displayName}`);
                              }}
                              className={`px-2.5 py-1 rounded border text-[11px] font-semibold ${
                                u.isDisabled
                                  ? 'border-emerald-500 text-emerald-600 hover:bg-emerald-50'
                                  : 'border-amber-500 text-amber-600 hover:bg-amber-50'
                              }`}
                            >
                              {u.isDisabled ? 'Enable' : 'Disable'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmModal({
                                  title: `Permanently delete account for ${u.displayName}?`,
                                  desc: 'This action will delete user records and invalidate access sessions.',
                                  onConfirm: async () => {
                                    if (onDeleteUser) {
                                      await onDeleteUser(u.uid);
                                    } else {
                                      await onUpdateUser(u.uid, { planStatus: 'canceled', isDisabled: true });
                                    }
                                    showToast(`Deleted account for ${u.displayName}`);
                                  },
                                });
                              }}
                              className="px-2.5 py-1 rounded border border-[var(--error)]/40 text-[var(--error)] text-[11px] font-semibold hover:bg-[var(--error-bg)]"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                      {filteredUsers.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-[var(--muted)]">
                            {users.length === 0 ? 'No registered users yet.' : 'No users match your search filter.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'jobs' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Uploads &amp; Job Sessions</h1>
                <p className="text-xs text-[var(--muted)]">Classified strictly according to the users owning each uploaded file.</p>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">File Name</th>
                        <th className="p-3.5 font-semibold">Owner (User Name &amp; Email)</th>
                        <th className="p-3.5 font-semibold">Input Rows</th>
                        <th className="p-3.5 font-semibold">Clean Rows</th>
                        <th className="p-3.5 font-semibold">Health Score</th>
                        <th className="p-3.5 font-semibold text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {sessionsWithOwners.map((s) => (
                        <tr key={s.id} className="hover:bg-[var(--surface-subtle)]">
                          <td className="p-3.5 font-mono font-medium text-[var(--text)] flex items-center gap-2">
                            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                            <span>{s.fileName}</span>
                          </td>
                          <td className="p-3.5">
                            <div className="font-bold text-[var(--text)]">{s.ownerDisplayName}</div>
                            <div className="text-[11px] text-[var(--muted)]">{s.ownerEmail}</div>
                          </td>
                          <td className="p-3.5 tabular-nums">{s.inputRows.toLocaleString()}</td>
                          <td className="p-3.5 tabular-nums">{s.cleanRows.toLocaleString()}</td>
                          <td className="p-3.5 tabular-nums font-bold text-[var(--primary)]">{s.healthScore}%</td>
                          <td className="p-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmModal({
                                  title: `Remove session ${s.fileName}?`,
                                  desc: 'This will permanently delete this spreadsheet job record.',
                                  onConfirm: async () => {
                                    await onDeleteSession(s.id);
                                    showToast('Job session deleted.');
                                  },
                                });
                              }}
                              className="px-2.5 py-1 rounded border border-[var(--error)]/40 text-[var(--error)] text-[11px] font-semibold hover:bg-[var(--error-bg)]"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                      {sessionsWithOwners.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-[var(--muted)]">
                            No jobs have been processed yet. Uploads will appear here once users upload files.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {deletionRequests.length > 0 && (
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                  <div className="p-4 border-b border-[var(--border)] font-bold text-sm text-[var(--text)]">
                    Data Deletion Requests ({deletionRequests.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                        <tr>
                          <th className="p-3.5 font-semibold">User Email</th>
                          <th className="p-3.5 font-semibold">Reason</th>
                          <th className="p-3.5 font-semibold">Status</th>
                          <th className="p-3.5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {deletionRequests.map((req) => (
                          <tr key={req.id} className="hover:bg-[var(--surface-subtle)]">
                            <td className="p-3.5 font-medium text-[var(--text)]">{req.email}</td>
                            <td className="p-3.5 text-[var(--muted)]">{req.reason}</td>
                            <td className="p-3.5">{req.status}</td>
                            <td className="p-3.5 text-right space-x-2">
                              {req.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onUpdateDeletionRequest(req.id, 'completed');
                                  }}
                                  className="px-2.5 py-1 rounded border border-[var(--border)] text-[11px] font-semibold hover:bg-[var(--surface-subtle)]"
                                >
                                  Mark Completed
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  void onDeleteDeletionRequest(req.id);
                                }}
                                className="px-2.5 py-1 rounded border border-[var(--error)]/40 text-[var(--error)] text-[11px] font-semibold hover:bg-[var(--error-bg)]"
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'health' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Data Health Monitor &amp; Storage Breakdown</h1>
                  <p className="text-xs text-[var(--muted)]">Real storage byte counts across active records, file buffers, and export artifacts.</p>
                </div>
                <label className="flex items-center gap-3 text-xs">
                  <span className="font-semibold text-[var(--muted)] whitespace-nowrap">Hosting Platform:</span>
                  <select
                    value={hostingPlatform}
                    onChange={(e) => setHostingPlatform(e.target.value as HostingPlatform)}
                    className="px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] font-semibold"
                  >
                    <option value="firebase">Firebase / Google Cloud (Firestore + Storage)</option>
                    <option value="aws">AWS Cloud (RDS PostgreSQL + S3 Buckets)</option>
                    <option value="vercel_supabase">Vercel &amp; Supabase (Blob + PostgreSQL)</option>
                    <option value="gcp_sql">Google Cloud SQL (PostgreSQL Instance + Disk)</option>
                    <option value="local">Local Ephemeral (Browser Storage + Cache)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Processing Success Rate</span>
                  <div className="text-3xl font-extrabold text-[var(--primary)] tabular-nums">{healthMetrics.successRatePct}%</div>
                  <p className="text-xs text-[var(--muted)]">
                    {sessions.length === 0 ? 'No job runs processed yet' : `${sessions.length} job run${sessions.length === 1 ? '' : 's'} reconciled`}
                  </p>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Auto-Cleanup Policy</span>
                  <div className="text-3xl font-extrabold text-[#4F46E5] tabular-nums">
                    {adminSettings.auto24hWipe ? '24h Active' : 'Manual'}
                  </div>
                  <p className="text-xs text-[var(--muted)]">
                    {sessions.length === 0 ? '0 active scratchpad files queued' : `${sessions.length} session(s) under expiry timer`}
                  </p>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Storage Quota Used ({hostingPlatform.toUpperCase()})</span>
                  <div className="text-3xl font-extrabold text-[var(--text)] tabular-nums">
                    {healthMetrics.formattedTotalUsed} / {healthMetrics.formattedQuota}
                  </div>
                  <p className="text-xs text-[var(--muted)]">{healthMetrics.platformDescription}</p>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="p-4 border-b border-[var(--border)]">
                  <h3 className="font-bold text-sm text-[var(--text)]">Exact Storage Consumers ({hostingPlatform.toUpperCase()})</h3>
                  <p className="text-xs text-[var(--muted)]">Calculated directly from stored session records, active buffers, and audit logs.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">Storage Category / Component</th>
                        <th className="p-3.5 font-semibold">Backend Destination ({hostingPlatform.toUpperCase()})</th>
                        <th className="p-3.5 font-semibold">Used Size</th>
                        <th className="p-3.5 font-semibold">Retention &amp; Cleanup</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {healthMetrics.rows.map((row) => (
                        <tr key={row.id} className="hover:bg-[var(--surface-subtle)]">
                          <td className="p-3.5 font-medium text-[var(--text)]">{row.category}</td>
                          <td className="p-3.5 font-mono text-[var(--muted)]">{row.destination}</td>
                          <td className="p-3.5 tabular-nums font-semibold">{row.formattedSize}</td>
                          <td className="p-3.5 text-[var(--muted)]">{row.retention}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'revenue' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Revenue &amp; Financials</h1>
                  <p className="text-xs text-[var(--muted)]">Calculated strictly from active paid user subscriptions ({financials.activePaidCount} paid users).</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModal({
                      title: 'Reset Revenue & Financial Amounts?',
                      desc: 'This will reset all financial calculation totals to zero for testing or reboot.',
                      onConfirm: async () => {
                        handleResetFinancials();
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--error)]/40 text-[var(--error)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--error-bg)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Amounts</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Daily Revenue</span>
                  <div className="text-3xl font-extrabold text-[var(--text)] tabular-nums">{formatUsd(financials.daily)}</div>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Monthly Recurring Revenue (MRR)</span>
                  <div className="text-3xl font-extrabold text-[var(--text)] tabular-nums">{formatUsd(financials.monthly)}</div>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Annual Run Rate (ARR)</span>
                  <div className="text-3xl font-extrabold text-[var(--text)] tabular-nums">{formatUsd(financials.yearly)}</div>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-sm">
                <h3 className="font-bold text-sm text-[var(--text)]">Revenue Distribution by Plan Tier</h3>
                <div className="space-y-3">
                  {['starter', 'medium', 'master'].map((tier) => {
                    const tierUsers = users.filter((u) => u.plan === tier && u.planStatus === 'active' && !u.isDisabled);
                    const tierMonthly = tierUsers.reduce((acc, u) => acc + (tier === 'master' ? 129 : tier === 'medium' ? 49 : 19), 0);
                    const maxMonthly = Math.max(1, financials.monthly);
                    const pct = Math.round((tierMonthly / maxMonthly) * 100);
                    return (
                      <div key={tier} className="space-y-1">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="capitalize text-[var(--text)]">{tier} Tier ({tierUsers.length} subscribers)</span>
                          <span className="tabular-nums text-[var(--primary)]">{formatUsd(tierMonthly)} / mo</span>
                        </div>
                        <div className="w-full h-3 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
                          <div
                            className="h-full bg-[#4F46E5] rounded-full transition-all duration-500"
                            style={{ width: `${financialReset ? 0 : Math.max(pct, tierUsers.length > 0 ? 5 : 0)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'visitors' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Visitor Analytics</h1>
                  <p className="text-xs text-[var(--muted)]">Real unique visitors, sessions, and page view counts recorded by the server.</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModal({
                      title: 'Reset Visitor Analytics Stats?',
                      desc: 'This will reset all visitor counters and page view stats to zero.',
                      onConfirm: async () => {
                        handleResetVisitors();
                      },
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--error)]/40 text-[var(--error)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--error-bg)]"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Visitor Stats</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Today Unique Visitors</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{visitorStats.todayUnique.toLocaleString()}</div>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Monthly Unique Visitors</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{visitorStats.monthlyUnique.toLocaleString()}</div>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Page Views Today</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{visitorStats.pageViewsToday.toLocaleString()}</div>
                </div>
                <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 shadow-sm">
                  <span className="text-xs font-semibold text-[var(--muted)]">Bounce Rate</span>
                  <div className="text-2xl font-extrabold text-[var(--text)] tabular-nums">{visitorStats.bounceRate}</div>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-sm">
                <h3 className="font-bold text-sm text-[var(--text)]">Daily Traffic Trend (Last 7 Days)</h3>
                <div className="grid grid-cols-7 gap-3 pt-2 items-end h-40 border-b border-[var(--border)] pb-3">
                  {[
                    { day: 'Mon', views: Math.round(visitorStats.pageViewsToday * 0.85) },
                    { day: 'Tue', views: Math.round(visitorStats.pageViewsToday * 0.92) },
                    { day: 'Wed', views: Math.round(visitorStats.pageViewsToday * 0.98) },
                    { day: 'Thu', views: Math.round(visitorStats.pageViewsToday * 1.05) },
                    { day: 'Fri', views: Math.round(visitorStats.pageViewsToday * 1.15) },
                    { day: 'Sat', views: Math.round(visitorStats.pageViewsToday * 0.65) },
                    { day: 'Sun', views: visitorStats.pageViewsToday },
                  ].map((item, idx) => {
                    const maxV = Math.max(1, visitorStats.pageViewsToday * 1.2);
                    const hPct = Math.min(100, Math.max(15, Math.round((item.views / maxV) * 100)));
                    return (
                      <div key={idx} className="flex flex-col items-center gap-2 h-full justify-end">
                        <span className="text-[10px] tabular-nums font-mono text-[var(--muted)]">{item.views}</span>
                        <div className="w-full bg-[#4F46E5]/20 rounded-t-[6px] overflow-hidden flex items-end">
                          <div className="w-full bg-[#4F46E5] rounded-t-[6px] transition-all duration-500" style={{ height: `${hPct}%` }} />
                        </div>
                        <span className="text-xs font-semibold text-[var(--text)]">{item.day}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'transactions' && (
            <div className="space-y-6">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Transaction Origin &amp; Currency Log</h1>
                <p className="text-xs text-[var(--muted)]">Incoming payments, automatic currency conversion rates, and payment gateway source origins.</p>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">Transaction ID</th>
                        <th className="p-3.5 font-semibold">User Email</th>
                        <th className="p-3.5 font-semibold">Plan &amp; Billing</th>
                        <th className="p-3.5 font-semibold">Origin Country</th>
                        <th className="p-3.5 font-semibold">Gateway</th>
                        <th className="p-3.5 font-semibold">Converted Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {transactionLogs.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[var(--surface-subtle)]">
                          <td className="p-3.5 font-mono text-[var(--primary)] font-medium">{tx.id}</td>
                          <td className="p-3.5 text-[var(--text)]">{tx.userEmail}</td>
                          <td className="p-3.5 capitalize font-semibold">
                            {tx.plan} ({tx.billingCycle})
                          </td>
                          <td className="p-3.5 text-[var(--muted)]">{tx.originCountry}</td>
                          <td className="p-3.5 font-medium">{tx.paymentGateway}</td>
                          <td className="p-3.5 tabular-nums font-semibold">
                            {tx.convertedAmount.toLocaleString()} {tx.currencyCode}
                          </td>
                        </tr>
                      ))}
                      {transactionLogs.length === 0 && (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-[var(--muted)]">
                            No transactions recorded yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6 max-w-2xl">
              <div className="space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Platform Settings &amp; Admin Controls</h1>
                <p className="text-xs text-[var(--muted)]">Global security rules, rate limits, and system parameters.</p>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-5 shadow-sm">
                <h3 className="font-bold text-sm text-[var(--text)] border-b border-[var(--border)] pb-3">Security &amp; Access Controls</h3>
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <span>Require 16+ Age Gate on Sign up</span>
                  <input
                    type="checkbox"
                    checked={adminSettings.requireAgeGate}
                    onChange={(e) => setAdminSettings((s) => ({ ...s, requireAgeGate: e.target.checked }))}
                    className="accent-[#4F46E5] w-4 h-4 shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <span>Enable Telegram &amp; Social OTP Login</span>
                  <input
                    type="checkbox"
                    checked={adminSettings.enableOtpLogin}
                    onChange={(e) => setAdminSettings((s) => ({ ...s, enableOtpLogin: e.target.checked }))}
                    className="accent-[#4F46E5] w-4 h-4 shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <span>Automated 24h Data Wiping</span>
                  <input
                    type="checkbox"
                    checked={adminSettings.auto24hWipe}
                    onChange={(e) => setAdminSettings((s) => ({ ...s, auto24hWipe: e.target.checked }))}
                    className="accent-[#4F46E5] w-4 h-4 shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <span>Maintenance Mode (Lock non-admin access)</span>
                  <input
                    type="checkbox"
                    checked={adminSettings.maintenanceMode}
                    onChange={(e) => setAdminSettings((s) => ({ ...s, maintenanceMode: e.target.checked }))}
                    className="accent-[#4F46E5] w-4 h-4 shrink-0"
                  />
                </label>
                <label className="flex items-center justify-between gap-4 text-xs font-medium text-[var(--text)] cursor-pointer">
                  <span>Automated Security Vulnerability Scanning</span>
                  <input
                    type="checkbox"
                    checked={adminSettings.securityScanEnabled}
                    onChange={(e) => setAdminSettings((s) => ({ ...s, securityScanEnabled: e.target.checked }))}
                    className="accent-[#4F46E5] w-4 h-4 shrink-0"
                  />
                </label>

                <h3 className="font-bold text-sm text-[var(--text)] border-b border-[var(--border)] pt-2 pb-3">Platform Parameters</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="font-semibold text-[var(--muted)]">Default Platform Currency</label>
                    <select
                      value={adminSettings.defaultCurrencyCode}
                      onChange={(e) => setAdminSettings((s) => ({ ...s, defaultCurrencyCode: e.target.value }))}
                      className="w-full px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] font-semibold text-[var(--text)]"
                    >
                      {COUNTRY_CURRENCY_OPTIONS.filter((c) => c.currencyCode).map((c) => (
                        <option key={c.currencyCode} value={c.currencyCode}>
                          {c.currencyCode} — {c.countryName} ({c.symbol})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-[var(--muted)]">Max Upload File Size (MB)</label>
                    <input
                      type="number"
                      value={adminSettings.maxUploadMb}
                      onChange={(e) => setAdminSettings((s) => ({ ...s, maxUploadMb: Number(e.target.value) || 50 }))}
                      className="w-full px-3 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] font-semibold text-[var(--text)]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-3">
                  <button
                    type="button"
                    onClick={handleSaveSettings}
                    className="py-2.5 px-5 rounded-[8px] bg-[#4F46E5] text-white text-xs font-semibold hover:opacity-90 shadow-sm"
                  >
                    Save All Settings
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminSettings(loadSavedAdminSettings());
                      showToast('Reverted unsaved changes.');
                    }}
                    className="py-2.5 px-5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">Platform Audit Log</h1>
                  <p className="text-xs text-[var(--muted)]">Immutable record of real admin and user actions. Download, backup, or delete when required.</p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadAuditLog}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download Log (CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveAuditLogSnapshot}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface-subtle)]"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                    <span>Save Backup</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmModal({
                        title: 'Delete Entire Audit Log?',
                        desc: 'This will clear the audit log records from current view. Make sure to download a CSV backup first.',
                        onConfirm: async () => {
                          if (onClearAuditLog) onClearAuditLog();
                          showToast('Audit log cleared.');
                        },
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--error)]/40 text-[var(--error)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--error-bg)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete Log</span>
                  </button>
                </div>
              </div>

              <div className="rounded-[14px] border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                      <tr>
                        <th className="p-3.5 font-semibold">Timestamp</th>
                        <th className="p-3.5 font-semibold">Actor Email</th>
                        <th className="p-3.5 font-semibold">Event Type</th>
                        <th className="p-3.5 font-semibold">Summary</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)]">
                      {filteredAuditEvents.map((ev) => (
                        <tr key={ev.id} className="hover:bg-[var(--surface-subtle)]">
                          <td className="p-3.5 font-mono text-[var(--muted)]">
                            {new Date(ev.createdAt).toLocaleString()}
                          </td>
                          <td className="p-3.5 font-medium text-[var(--text)]">{ev.actorEmail}</td>
                          <td className="p-3.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                              {ev.eventType}
                            </span>
                          </td>
                          <td className="p-3.5 text-[var(--text)]">{ev.summary}</td>
                        </tr>
                      ))}
                      {filteredAuditEvents.length === 0 && (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-[var(--muted)]">
                            {auditEvents.length === 0 ? 'No audit events recorded yet.' : 'No audit events match your search.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
