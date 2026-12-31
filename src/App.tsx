import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ArrowUp, Headphones, WifiOff } from 'lucide-react';
import {
  AdminSessionRecord,
  AuditEventRecord,
  BillingCycle,
  CleaningActionType,
  DeletionRequestRecord,
  PlanTier,
  UserProfile,
  UserRole,
} from './types/data';
import {
  auth,
  deleteDeletionRequestForAdmin,
  deleteUserSessionRecord,
  fetchAllSessionsForAdmin,
  fetchAllUsersForAdmin,
  fetchAuditEvents,
  fetchCloudRecipes,
  fetchDeletionRequests,
  loadOrCreateUserProfile,
  logAuditEvent,
  saveCleaningRecipeToCloud,
  saveSpreadsheetSessionMeta,
  signInWithEmail,
  signInWithFacebook,
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  submitDeletionRequest,
  updateDeletionRequestStatusForAdmin,
  updateUserConsentPreferences,
  updateUserForAdmin,
  updateUserPlan,
  updateUserProfile,
  updateUserPassword,
  purgeAllUserFiles,
  incrementStarterIntermediateUsage,
} from './lib/firebase';
import { useWorkbookStore } from './store/useWorkbookStore';
import {
  calculateHealthScore,
  detectIssues,
  generateSuggestedFixes,
  profileColumns,
  verifyReconciliation,
} from './utils/dataEngine';
import { generateTraceableInsights } from './utils/analysisEngine';
import { createMessySampleWorkbook } from './utils/sampleData';
import { createCallCenterPortfolioWorkbook } from './utils/portfolioSample';
import { Header } from './components/Header';
import { LandingHero } from './components/LandingHero';
import { LegalTab, PlansPage, PoliciesPage, SecurityPage } from './components/StandalonePages';
import { AccountPage } from './components/AccountPage';
import { StepBar } from './components/StepBar';
import { UploadStep } from './components/steps/UploadStep';
import { CheckStep } from './components/steps/CheckStep';
import { CleanStep } from './components/steps/CleanStep';
import { AnalyseStep } from './components/steps/AnalyseStep';
import { DashboardStep } from './components/steps/DashboardStep';
import { ExportStep } from './components/steps/ExportStep';
import {
  AuthModal,
  CookieBanner,
  HelpModal,
  LegalModal,
} from './components/Modals';
import { SupportModal } from './components/SupportModal';
import { LiveTranslateModal } from './components/LiveTranslateModal';
import { ConnectionLost404Page } from './components/ConnectionLost404Page';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CustomLoader } from './components/CustomLoader';
import { shouldSkipOpeningAnimation } from './lib/openingAnimation';
import { AgeVerificationModal } from './components/AgeVerificationModal';
import { AdminWorkspace } from './components/AdminWorkspace';
import { getFreeTrialCount, hasExceededFreeTrials, incrementFreeTrialCount } from './lib/deviceFingerprint';
import { getDefaultTierForEntitlements, resolvePlanEntitlements } from './utils/entitlements';

const COOKIE_KEY = 'sheetclear-cookie-consent';
const SOCIAL_PROFILE_KEY = 'datahealth-social-profile-v1';

interface StarterUsageState {
  count: number;
  resetAt: number;
}

function readLocalStarterUsage(uid: string): number {
  try {
    const key = `datahealth-starter-meta-${uid}`;
    const raw = localStorage.getItem(key);
    const now = Date.now();
    const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
    if (!raw) {
      const legacy = localStorage.getItem(`datahealth-starter-intermediate-${uid}`);
      const legacyN = legacy ? Number(legacy) : 0;
      const initial = Number.isFinite(legacyN) && legacyN >= 0 ? Math.floor(legacyN) : 0;
      writeLocalStarterUsage(uid, initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as StarterUsageState;
    if (!parsed || typeof parsed.resetAt !== 'number') return 0;
    if (now - parsed.resetAt > TWO_WEEKS) {
      writeLocalStarterUsage(uid, 0);
      return 0;
    }
    return Number.isFinite(parsed.count) && parsed.count >= 0 ? Math.floor(parsed.count) : 0;
  } catch {
    return 0;
  }
}

function writeLocalStarterUsage(uid: string, count: number): void {
  try {
    const key = `datahealth-starter-meta-${uid}`;
    const raw = localStorage.getItem(key);
    let resetAt = Date.now();
    const TWO_WEEKS = 14 * 24 * 60 * 60 * 1000;
    if (raw) {
      const parsed = JSON.parse(raw) as StarterUsageState;
      if (parsed && typeof parsed.resetAt === 'number' && Date.now() - parsed.resetAt <= TWO_WEEKS) {
        resetAt = parsed.resetAt;
      }
    }
    localStorage.setItem(
      key,
      JSON.stringify({ count: Math.max(0, Math.floor(count)), resetAt }),
    );
  } catch {
    // ignore
  }
}

function readStoredSocialProfile(): UserProfile | null {
  try {
    const raw = localStorage.getItem(SOCIAL_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    return parsed?.uid ? parsed : null;
  } catch {
    return null;
  }
}

function writeStoredSocialProfile(profile: UserProfile | null): void {
  try {
    if (!profile) localStorage.removeItem(SOCIAL_PROFILE_KEY);
    else localStorage.setItem(SOCIAL_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

function getOrCreateAnonymousId(storage: Storage, key: string, prefix: string): string {
  try {
    const existing = storage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{4,80}$/.test(existing)) return existing;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
        : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    storage.setItem(key, generated);
    return generated;
  } catch {
    return `${prefix}_${Date.now().toString(36)}`;
  }
}

function measureLocalStorageBytes(): number {
  try {
    let total = 0;
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      const v = localStorage.getItem(k) ?? '';
      total += (k.length + v.length) * 2;
    }
    return total;
  } catch {
    return 0;
  }
}

export default function App() {
  const store = useWorkbookStore();
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminSessions, setAdminSessions] = useState<AdminSessionRecord[]>([]);
  const [pendingPlan, setPendingPlan] = useState<{ plan: PlanTier; cycle: BillingCycle } | null>(null);

  const [showCustomLoader, setShowCustomLoader] = useState(
    () => typeof window === 'undefined' || !shouldSkipOpeningAnimation(window.location.search),
  );
  const [showAgeModal, setShowAgeModal] = useState(() => {
    try {
      return localStorage.getItem('datahealth-age-verified-v1') !== 'true';
    } catch {
      return true;
    }
  });

  const [showAuth, setShowAuth] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [showTranslate, setShowTranslate] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [policyPageTab, setPolicyPageTab] = useState<LegalTab>('privacy');
  const [cookieChoice, setCookieChoice] = useState<string | null>(() => {
    try {
      return localStorage.getItem(COOKIE_KEY);
    } catch {
      return null;
    }
  });

  const [loadingSample, setLoadingSample] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' ? !navigator.onLine : false);
  const [offlineDismissedForOutage, setOfflineDismissedForOutage] = useState(false);
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [connectionNote, setConnectionNote] = useState<string | null>(null);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [guestTrialCount, setGuestTrialCount] = useState<number>(() => getFreeTrialCount());
  const [activeGuestTrial, setActiveGuestTrial] = useState<boolean>(
    () => getFreeTrialCount() > 0 && getFreeTrialCount() <= 3 && Boolean(useWorkbookStore.getState().workbook),
  );
  const chartImagesRef = useRef<Map<string, { title: string; dataUrl: string; explanation?: string }>>(new Map());
  const spotlightRef = useRef<HTMLDivElement>(null);
  const starterCountedRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }, []);

  const checkTrialAndProceed = (): boolean => {
    if (!userProfile && hasExceededFreeTrials()) {
      setActiveGuestTrial(false);
      setShowAuth(true);
      showToast('You have reached your 3 free trial analyses. Please sign in or sign up to continue.');
      return false;
    }
    if (!userProfile) {
      const next = incrementFreeTrialCount();
      setGuestTrialCount(next);
      setActiveGuestTrial(true);
    }
    return true;
  };

  const checkServerConnection = useCallback(async (manualTrigger = false) => {
    setCheckingConnection(true);
    setConnectionNote(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new Error('Browser reports no internet connection.');
      }
      const res = await fetch('/api/health', { cache: 'no-store', signal: controller.signal });
      if (!res.ok) throw new Error(`Server responded with status ${res.status}`);
      setOffline(false);
      setOfflineDismissedForOutage(false);
      setConnectionNote(null);
      if (manualTrigger) showToast('Connection restored.');
    } catch {
      setOffline(true);
      setLastCheckedAt(new Date().toLocaleTimeString());
      if (manualTrigger) {
        setConnectionNote('Still unable to reach the server. Check your internet connection and retry, or continue offline.');
      }
    } finally {
      clearTimeout(timer);
      setCheckingConnection(false);
    }
  }, [showToast]);

  // Hydrate saved draft once on boot + support ?autostart=1 and unknown-route 404 fallback
  useEffect(() => {
    store.hydrateFromStorage();
    const params = new URLSearchParams(window.location.search);
    const urlPath = window.location.pathname;
    const validSteps = ['landing', 'upload', 'check', 'clean', 'analyse', 'dashboard', 'export', 'plans', 'security', 'policies', 'admin'];
    const urlStep = params.get('step');
    const isUnknownRoute =
      (urlPath !== '/' && urlPath !== '/index.html') ||
      (urlStep !== null && !validSteps.includes(urlStep));

    if (isUnknownRoute) {
      useWorkbookStore.getState().setStep('not_found');
    } else if (urlStep === 'admin') {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.set('step', 'landing');
      window.history.replaceState({}, '', cleanUrl.toString());
      useWorkbookStore.getState().setStep('landing');
    } else if (params.get('autostart') === '1' && !useWorkbookStore.getState().workbook) {
      createMessySampleWorkbook().then((wb) => {
        setActiveGuestTrial(true);
        useWorkbookStore.getState().loadWorkbook(wb);
        useWorkbookStore.getState().setStep('check');
      });
    }
    if (useWorkbookStore.getState().workbook && !readStoredSocialProfile() && getFreeTrialCount() <= 3) {
      setActiveGuestTrial(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser Back / Forward moves between pages inside the app
  useEffect(() => {
    const onPopState = () => {
      const url = new URL(window.location.href);
      let step = (url.searchParams.get('step') ?? 'landing') as Parameters<typeof store.setStep>[0];
      if (step === 'admin' && userProfile?.role !== 'admin') {
        step = 'landing';
        url.searchParams.set('step', 'landing');
        window.history.replaceState({}, '', url.toString());
      }
      const { workbook, setStep } = useWorkbookStore.getState();
      if (!workbook && ['check', 'clean', 'analyse', 'dashboard', 'export'].includes(step)) {
        step = 'upload';
        url.searchParams.set('step', step);
        window.history.replaceState({}, '', url.toString());
      }
      startTransition(() => setStep(step));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile]);

  // Guard Admin Panel - strictly confidential and accessible ONLY by logged-in admin
  useEffect(() => {
    if (store.step === 'admin' && authReady && userProfile?.role !== 'admin') {
      store.setStep('landing');
      const url = new URL(window.location.href);
      if (url.searchParams.get('step') === 'admin') {
        url.searchParams.set('step', 'landing');
        window.history.replaceState({}, '', url.toString());
      }
    }
  }, [store.step, authReady, userProfile]);

  // Connection awareness (triggers 404 Connection Lost screen & auto-verifies reconnection)
  useEffect(() => {
    const goOnline = () => {
      void checkServerConnection(false);
    };
    const goOffline = () => {
      setOffline(true);
      setOfflineDismissedForOutage(false);
      setConnectionNote(null);
      setLastCheckedAt(new Date().toLocaleTimeString());
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [checkServerConnection]);

  // Warn before accidentally leaving tab with unsaved draft changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (store.hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [store.hasUnsavedChanges]);

  // Smooth scroll back-to-top button visibility
  useEffect(() => {
    const onScroll = () => setShowTopBtn(window.scrollY > 320);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Subtle cursor spotlight
  useEffect(() => {
    const el = spotlightRef.current;
    if (!el) return;
    const onMove = (e: PointerEvent) => {
      el.style.setProperty('--spot-x', `${e.clientX}px`);
      el.style.setProperty('--spot-y', `${e.clientY}px`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Auth listener & RBAC profile hydration
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setUserProfile(readStoredSocialProfile());
        setAuthReady(true);
        return;
      }
      try {
        const profile = await loadOrCreateUserProfile(
          user.uid,
          user.email ?? '',
          user.displayName ?? user.email?.split('@')[0] ?? 'User',
        );
        setUserProfile(profile);
        const cloudRecipes = await fetchCloudRecipes().catch(() => []);
        if (cloudRecipes.length > 0) {
          useWorkbookStore.getState().setRecipes(cloudRecipes);
        }
      } catch (err) {
        console.warn('Could not load user profile:', err instanceof Error ? err.message : String(err));
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  // 403 Forbidden check: if user ID in URL is changed or mismatched, display 403 forbidden page
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlUserId = params.get('userId');
    if (urlUserId && userProfile && urlUserId !== userProfile.uid) {
      store.setStep('forbidden_403' as any);
    }
  }, [userProfile, store]);

  // Derived data profiling & health calculation
  const sheetName = store.workbook
    ? store.workbook.sheets[store.workbook.selectedSheetIndex]?.name ?? 'Sheet1'
    : '';

  const starterIntermediateUsed = useMemo(() => {
    if (!userProfile) return 0;
    return Math.max(userProfile.intermediateAnalysesUsed ?? 0, readLocalStarterUsage(userProfile.uid));
  }, [userProfile]);

  const currentIntermediateSessionKey = `${store.sessionId ?? 'none'}::${sheetName}`;
  const currentSessionGrantedIntermediate = Boolean(
    store.sessionId && store.intermediateCountedSessions.includes(currentIntermediateSessionKey),
  );

  const entitlements = useMemo(
    () =>
      resolvePlanEntitlements({
        userProfile,
        activeGuestTrial,
        guestTrialCount,
        starterIntermediateUsed,
        currentSessionGrantedIntermediate,
      }),
    [userProfile, activeGuestTrial, guestTrialCount, starterIntermediateUsed, currentSessionGrantedIntermediate],
  );

  // Align analysisTier automatically when plan changes (e.g. signing in as Free switches to Simple)
  const prevEntitlementModeRef = useRef(entitlements.mode);
  useEffect(() => {
    if (prevEntitlementModeRef.current !== entitlements.mode) {
      prevEntitlementModeRef.current = entitlements.mode;
      store.setAnalysisTier(getDefaultTierForEntitlements(entitlements));
    }
  }, [entitlements, store]);

  const handleUseIntermediateQuota = useCallback(() => {
    if (!userProfile || entitlements.mode !== 'starter' || !store.sessionId) return;
    if (currentSessionGrantedIntermediate || starterCountedRef.current.has(currentIntermediateSessionKey)) {
      return;
    }
    starterCountedRef.current.add(currentIntermediateSessionKey);
    store.markIntermediateSessionCounted(currentIntermediateSessionKey);
    const nextUsed = starterIntermediateUsed + 1;
    writeLocalStarterUsage(userProfile.uid, nextUsed);
    setUserProfile((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, intermediateAnalysesUsed: nextUsed };
      if (!auth.currentUser) writeStoredSocialProfile(updated);
      return updated;
    });
    if (auth.currentUser) {
      void incrementStarterIntermediateUsage(userProfile.uid);
    }
    const remaining = Math.max(0, 10 - nextUsed);
    if (remaining <= 3) {
      showToast(
        remaining === 0
          ? 'Starter Intermediate analysis #10 of 10 active. Upgrade to Medium for unlimited Intermediate graphs.'
          : `Starter Intermediate analysis recorded (${remaining} of 10 remaining).`,
      );
    }
  }, [
    userProfile,
    entitlements.mode,
    store,
    currentSessionGrantedIntermediate,
    currentIntermediateSessionKey,
    starterIntermediateUsed,
    showToast,
  ]);

  useEffect(() => {
    if (
      store.step === 'export' &&
      store.analysisTier === 'intermediate' &&
      entitlements.mode === 'starter' &&
      store.sessionId &&
      !currentSessionGrantedIntermediate &&
      !starterCountedRef.current.has(currentIntermediateSessionKey)
    ) {
      handleUseIntermediateQuota();
    }
  }, [
    store.step,
    store.analysisTier,
    entitlements.mode,
    store.sessionId,
    currentSessionGrantedIntermediate,
    currentIntermediateSessionKey,
    handleUseIntermediateQuota,
  ]);

  const profiles = useMemo(
    () => profileColumns(store.headers, store.cleanRows, store.typeOverrides, store.roleOverrides),
    [store.headers, store.cleanRows, store.typeOverrides, store.roleOverrides],
  );

  const issues = useMemo(
    () =>
      store.workbook
        ? detectIssues(sheetName, store.headers, store.cleanRows, profiles, store.validationRules)
        : [],
    [store.workbook, sheetName, store.headers, store.cleanRows, profiles, store.validationRules],
  );

  const health = useMemo(
    () => calculateHealthScore(store.headers, store.cleanRows, issues),
    [store.headers, store.cleanRows, issues],
  );

  const reconciliation = useMemo(
    () => verifyReconciliation(store.originalRows.length, store.cleanRows.length, store.excludedRows.length),
    [store.originalRows.length, store.cleanRows.length, store.excludedRows.length],
  );

  const suggestedFixes = useMemo(
    () =>
      store.step === 'clean'
        ? generateSuggestedFixes(
            store.headers,
            store.cleanRows,
            profiles,
            store.appliedFixIds,
            store.skippedFixIds,
          )
        : [],
    [store.step, store.headers, store.cleanRows, profiles, store.appliedFixIds, store.skippedFixIds],
  );

  const insights = useMemo(
    () =>
      store.step === 'export'
        ? generateTraceableInsights(store.cleanRows, profiles, issues)
        : [],
    [store.step, store.cleanRows, profiles, issues],
  );

  // Sync session metadata (never cell values!) to Firestore when signed in
  useEffect(() => {
    if (!authReady || !userProfile || !store.workbook || !store.sessionId || !store.expiresAtIso) return;
    const timer = setTimeout(() => {
      const stepIdx = ['upload', 'check', 'clean', 'analyse', 'dashboard', 'export'].indexOf(store.step);
      saveSpreadsheetSessionMeta({
        sessionId: store.sessionId!,
        fileName: store.workbook!.fileName,
        sha256: store.workbook!.sha256,
        sheetName,
        inputRows: reconciliation.inputRows,
        cleanRows: reconciliation.cleanRows,
        excludedRows: reconciliation.excludedRows,
        approvedStepsCount: store.changeLog.length,
        healthScore: health.score,
        stepIndex: Math.max(0, stepIdx),
        expiresAtIso: store.expiresAtIso!,
      }).catch(() => undefined);
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    authReady,
    userProfile,
    store.workbook,
    store.sessionId,
    store.expiresAtIso,
    store.step,
    store.changeLog.length,
    sheetName,
    reconciliation.inputRows,
    reconciliation.cleanRows,
    reconciliation.excludedRows,
    health.score,
  ]);

  const handleTrySample = async () => {
    if (!checkTrialAndProceed()) return;
    setLoadingSample(true);
    try {
      const sample = await createMessySampleWorkbook();
      chartImagesRef.current.clear();
      store.loadWorkbook(sample, 0, 0);
      store.setStep('check');
      logAuditEvent('upload', 'Loaded built-in messy sample workbook');
      showToast('Loaded messy sample file (original copy safely locked).');
    } finally {
      setLoadingSample(false);
    }
  };

  const handleTryPortfolioSample = async () => {
    if (!checkTrialAndProceed()) return;
    setLoadingSample(true);
    try {
      const sample = await createCallCenterPortfolioWorkbook();
      chartImagesRef.current.clear();
      store.loadWorkbook(sample, 0, 0);
      store.setStep('analyse');
      logAuditEvent('upload', 'Loaded Call Center portfolio workbook');
      showToast('Loaded Call Center example project (original copy safely locked).');
    } finally {
      setLoadingSample(false);
    }
  };

  const handleChangePlan = async (plan: PlanTier, billingCycle: BillingCycle) => {
    if (!userProfile) {
      setPendingPlan({ plan, cycle: billingCycle });
      setShowAuth(true);
      return;
    }
    const idempotencyKey =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const res = await fetch('/api/plans/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan, billingCycle, idempotencyKey, userId: userProfile.uid }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      showToast(body?.error || 'Could not update plan right now.');
      return;
    }
    if (auth.currentUser) {
      try {
        await updateUserPlan(userProfile.uid, plan, billingCycle, 'active', idempotencyKey);
        await logAuditEvent('plan_change', `Selected ${plan} (${billingCycle}) — preview billing`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes('offline') && !msg.includes('local fallback')) {
          throw err;
        }
      }
    }
    setUserProfile((p) => {
      const next = p ? { ...p, plan, billingCycle, planStatus: 'active' as const, lastIdempotencyKey: idempotencyKey } : p;
      if (next && (!auth.currentUser || !navigator.onLine)) writeStoredSocialProfile(next);
      return next;
    });
    showToast(`Plan updated to ${plan} (preview billing, no card charged).`);
  };

  const refreshAdminLogs = useCallback(async () => {
    if (!userProfile) return;
    const isAdmin = userProfile.role === 'admin';
    const [events, reqs, users, sessions] = await Promise.all([
      fetchAuditEvents(isAdmin).catch(() => []),
      fetchDeletionRequests(isAdmin).catch(() => []),
      isAdmin ? fetchAllUsersForAdmin().catch(() => []) : Promise.resolve([]),
      isAdmin ? fetchAllSessionsForAdmin().catch(() => []) : Promise.resolve([]),
    ]);
    setAuditEvents(events);
    setDeletionRequests(reqs);
    if (isAdmin) {
      setAdminUsers(users);
      setAdminSessions(sessions);
    } else {
      setAdminUsers([]);
      setAdminSessions([]);
    }
  }, [userProfile]);

  useEffect(() => {
    if (store.step === 'admin' && userProfile?.role === 'admin') {
      void refreshAdminLogs();
    }
  }, [store.step, userProfile?.role, refreshAdminLogs]);

  // Record real anonymous page views for non-admin routes
  const lastTrackedStepRef = useRef<string | null>(null);
  useEffect(() => {
    if (store.step === 'admin' || store.step === 'not_found') return;
    if (lastTrackedStepRef.current === store.step) return;
    lastTrackedStepRef.current = store.step;
    const visitorId = getOrCreateAnonymousId(localStorage, 'datahealth-visitor-id-v1', 'vis');
    const sessionId = getOrCreateAnonymousId(sessionStorage, 'datahealth-visit-ses-v1', 'ses');
    fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, sessionId }),
    }).catch(() => undefined);
  }, [store.step]);

  const handleAdminUpdateUser = async (
    uid: string,
    patch: { role?: UserRole; plan?: PlanTier; planStatus?: 'active' | 'canceled' },
  ) => {
    if (!userProfile || userProfile.role !== 'admin') return;
    await updateUserForAdmin(uid, patch);
    await logAuditEvent('plan_change', `Admin updated user ${uid.slice(0, 8)} (${Object.keys(patch).join(', ')})`);
    await refreshAdminLogs();
    showToast('User account updated.');
  };

  const handleAdminDeleteSession = async (sessionId: string) => {
    if (!userProfile || userProfile.role !== 'admin') return;
    await deleteUserSessionRecord(sessionId);
    await logAuditEvent('delete_file', `Admin removed session ${sessionId.slice(0, 8)}`);
    await refreshAdminLogs();
    showToast('Session record removed.');
  };

  const handleAdminUpdateDeletionRequest = async (requestId: string, status: 'pending' | 'completed') => {
    if (!userProfile || userProfile.role !== 'admin') return;
    await updateDeletionRequestStatusForAdmin(requestId, status);
    await logAuditEvent('deletion_request', `Admin marked deletion request ${requestId.slice(0, 8)} as ${status}`);
    await refreshAdminLogs();
    showToast(`Deletion request marked ${status}.`);
  };

  const handleAdminDeleteDeletionRequest = async (requestId: string) => {
    if (!userProfile || userProfile.role !== 'admin') return;
    await deleteDeletionRequestForAdmin(requestId);
    await refreshAdminLogs();
    showToast('Deletion request removed.');
  };

  const handleOpenPoliciesPage = (tab: LegalTab) => {
    setPolicyPageTab(tab);
    store.setStep('policies');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeFiltersSummary = useMemo(() => {
    const parts: string[] = [];
    if (store.globalFilters.slicerCol1 && store.globalFilters.slicerVal1 !== 'all') {
      parts.push(`${store.globalFilters.slicerCol1}=${store.globalFilters.slicerVal1}`);
    }
    if (store.globalFilters.slicerCol2 && store.globalFilters.slicerVal2 !== 'all') {
      parts.push(`${store.globalFilters.slicerCol2}=${store.globalFilters.slicerVal2}`);
    }
    if (store.globalFilters.region !== 'all') parts.push(`Region=${store.globalFilters.region}`);
    if (store.globalFilters.category !== 'all') parts.push(`Category=${store.globalFilters.category}`);
    if (store.globalFilters.dateFrom || store.globalFilters.dateTo) {
      parts.push(`Date=${store.globalFilters.dateFrom || 'start'}..${store.globalFilters.dateTo || 'end'}`);
    }
    if (store.globalFilters.search.trim()) parts.push(`Search="${store.globalFilters.search.trim()}"`);
    return parts.length > 0 ? parts.join(', ') : 'None (all clean rows)';
  }, [store.globalFilters]);

  const handleSaveRecipe = async (name: string, description: string, ruleTypes: CleaningActionType[]) => {
    if (userProfile) {
      const saved = await saveCleaningRecipeToCloud(name, description, ruleTypes);
      store.setRecipes([saved, ...store.recipes]);
    } else {
      store.saveLocalRecipe(name, description, ruleTypes);
    }
  };

  const handleDeleteNow = async () => {
    const sid = store.sessionId;
    store.deleteNow();
    setActiveGuestTrial(false);
    chartImagesRef.current.clear();
    if (userProfile && sid) {
      await deleteUserSessionRecord(sid).catch(() => undefined);
      await logAuditEvent('delete_file', 'User clicked Delete now to remove active file session');
    }
    showToast('Uploaded file and local working copy removed.');
  };

  const activeChartImages = Array.from(chartImagesRef.current.values());

  return (
    <ErrorBoundary>
      <div className="min-h-dvh bg-[var(--bg)] text-[var(--text)] relative overflow-x-clip">
        {showCustomLoader && (
          <CustomLoader onFinished={() => setShowCustomLoader(false)} />
        )}

        {!showCustomLoader && showAgeModal && (
          <AgeVerificationModal onVerified={() => setShowAgeModal(false)} />
        )}

        {/* Subtle cursor spotlight layer */}
        <div
          ref={spotlightRef}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 cursor-spotlight-layer"
        />

        <div className="relative z-10 flex flex-col min-h-dvh">
          <Header
            step={store.step}
            userProfile={userProfile}
            hasWorkbook={Boolean(store.workbook)}
            onNavigateStep={(step) => {
              if (step === 'landing') {
                setOfflineDismissedForOutage(true);
                setShowAuth(false);
                setShowHelp(false);
                setShowSupport(false);
                setShowTranslate(false);
                setLegalTab(null);
              }
              startTransition(() => store.setStep(step));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAuth={() => setShowAuth(true)}
            onOpenAccount={() => {
              startTransition(() => store.setStep('account'));
              refreshAdminLogs().catch(() => undefined);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenHelp={() => setShowHelp(true)}
            onOpenSupport={() => setShowSupport(true)}
            onOpenLegalPage={handleOpenPoliciesPage}
          />

          {/* Offline / slow connection alert */}
          {offline && offlineDismissedForOutage && (
            <div role="alert" className="bg-[var(--warning-bg)] text-[var(--warning)] border-b border-[var(--warning)] px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-center gap-3">
              <span className="inline-flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>You appear offline. Local spreadsheet checks continue safely; cloud saves pause until reconnected.</span>
              </span>
              <button
                type="button"
                onClick={() => setOfflineDismissedForOutage(false)}
                className="underline font-bold hover:opacity-80 whitespace-nowrap"
              >
                Connection status (404)
              </button>
            </div>
          )}

          {/* Workflow step bar only on active online/offline-continued workspace screens */}
          {!(offline && !offlineDismissedForOutage) &&
            !['landing', 'plans', 'security', 'policies', 'admin', 'account', 'not_found'].includes(store.step) && (
            <StepBar
              currentStep={store.step}
              hasWorkbook={Boolean(store.workbook)}
              fileName={store.workbook?.fileName}
              sha256={store.workbook?.sha256}
              reconciliation={store.workbook ? reconciliation : undefined}
              lastSavedAt={store.lastSavedAt}
              onSelectStep={(s) => {
                startTransition(() => store.setStep(s));
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onDeleteNow={handleDeleteNow}
            />
          )}

          <main className="flex-1">
            {((offline && !offlineDismissedForOutage) || store.step === 'not_found' || store.step === ('forbidden_403' as any)) ? (
              <ConnectionLost404Page
                mode={offline && !offlineDismissedForOutage ? 'connection_lost' : store.step === ('forbidden_403' as any) ? 'forbidden_403' : 'not_found'}
                requestedPath={
                  typeof window !== 'undefined'
                    ? `${window.location.pathname}${window.location.search}`
                    : undefined
                }
                hasWorkbook={Boolean(store.workbook)}
                workbookName={store.workbook?.fileName}
                rowCount={store.cleanRows.length}
                checkingConnection={checkingConnection}
                lastCheckedAt={lastCheckedAt}
                connectionNote={connectionNote}
                onRetryConnection={() => {
                  void checkServerConnection(true);
                }}
                onContinueOffline={
                  offline
                    ? () => {
                        setOfflineDismissedForOutage(true);
                        if (store.step === 'not_found') {
                          store.setStep(store.workbook ? 'check' : 'upload');
                        }
                      }
                    : undefined
                }
                onReturnHome={() => {
                  if (offline) setOfflineDismissedForOutage(true);
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenWorkspace={() => {
                  if (offline) setOfflineDismissedForOutage(true);
                  store.setStep(store.workbook ? 'check' : 'upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            ) : (
              <>
            {store.step === 'landing' && (
              <LandingHero
                onStartUpload={() => {
                  store.setStep('upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onTrySample={handleTrySample}
                onNavigatePage={(page) => {
                  store.setStep(page);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenLegalPage={handleOpenPoliciesPage}
                loadingSample={loadingSample}
              />
            )}

            {store.step === 'plans' && (
              <PlansPage
                userProfile={userProfile}
                onSelectPlan={(plan, cycle) => {
                  handleChangePlan(plan, cycle);
                }}
                onBackHome={() => {
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onGoWorkspace={() => {
                  store.setStep(store.workbook ? 'check' : 'upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {store.step === 'security' && (
              <SecurityPage
                onOpenPolicies={handleOpenPoliciesPage}
                onOpenSupport={() => setShowSupport(true)}
                onBackHome={() => {
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onGoWorkspace={() => {
                  store.setStep(store.workbook ? 'check' : 'upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {store.step === 'policies' && (
              <PoliciesPage
                activeTab={policyPageTab}
                onChangeTab={(t) => setPolicyPageTab(t)}
                onBackHome={() => {
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onGoWorkspace={() => {
                  store.setStep(store.workbook ? 'check' : 'upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {store.step === 'account' && (
              <AccountPage
                profile={userProfile ?? { uid: 'guest', email: 'guest@example.com', displayName: 'Guest User', role: 'user', plan: 'free', billingCycle: 'monthly', planStatus: 'active', ageConfirmed: true, marketingOptIn: false }}
                auditEvents={auditEvents}
                deletionRequests={deletionRequests}
                adminUsers={userProfile?.role === 'admin' ? adminUsers : []}
                adminSessions={userProfile?.role === 'admin' ? adminSessions : []}
                onUpdateProfile={async (patch) => {
                  if (!userProfile) return;
                  const updated = { ...userProfile, ...patch };
                  setUserProfile(updated);
                  if (auth.currentUser) {
                    await updateUserProfile(auth.currentUser.uid, patch);
                    await logAuditEvent('profile_update', 'Updated profile details');
                  } else {
                    writeStoredSocialProfile(updated);
                  }
                }}
                onUpdatePassword={async (newPassword) => {
                  const nowIso = new Date().toISOString();
                  if (auth.currentUser) {
                    try {
                      await updateUserPassword(newPassword);
                    } catch (err) {
                      const msg = err instanceof Error ? err.message : String(err);
                      if (msg.includes('requires-recent-login')) {
                        throw new Error('For security, please sign out and sign in again before updating your password.');
                      }
                      throw err;
                    }
                    setUserProfile((p) => (p ? { ...p, hasPassword: true, passwordUpdatedAt: nowIso } : p));
                    await logAuditEvent('profile_update', 'Updated or configured account password');
                  } else if (userProfile) {
                    // Store only a salted SHA-256 verifier locally for OTP accounts (never plaintext)
                    const saltBytes = new Uint8Array(16);
                    crypto.getRandomValues(saltBytes);
                    const saltHex = Array.from(saltBytes)
                      .map((b) => b.toString(16).padStart(2, '0'))
                      .join('');
                    const data = new TextEncoder().encode(`${saltHex}:${newPassword}`);
                    const digest = await crypto.subtle.digest('SHA-256', data);
                    const hashHex = Array.from(new Uint8Array(digest))
                      .map((b) => b.toString(16).padStart(2, '0'))
                      .join('');
                    try {
                      localStorage.setItem(
                        `datahealth-pw-verifier-${userProfile.uid}`,
                        JSON.stringify({ salt: saltHex, hash: hashHex, updatedAt: nowIso }),
                      );
                    } catch {
                      // ignore storage quota errors
                    }
                    const updated: UserProfile = {
                      ...userProfile,
                      hasPassword: true,
                      passwordUpdatedAt: nowIso,
                    };
                    setUserProfile(updated);
                    writeStoredSocialProfile(updated);
                  }
                }}
                onSignOut={async () => {
                  if (auth.currentUser) {
                    await logAuditEvent('logout', 'Signed out');
                    await signOutUser();
                  }
                  writeStoredSocialProfile(null);
                  setUserProfile(null);
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  showToast('Signed out cleanly.');
                }}
                onChangePlan={handleChangePlan}
                onCancelPlan={async () => {
                  if (!userProfile) return;
                  if (auth.currentUser) {
                    await updateUserPlan(userProfile.uid, 'free', 'monthly', 'canceled');
                    await logAuditEvent('plan_change', 'Downgraded to Free immediately');
                  }
                  setUserProfile((p) => {
                    const next = p ? { ...p, plan: 'free' as const, planStatus: 'canceled' as const } : p;
                    if (next && !auth.currentUser) writeStoredSocialProfile(next);
                    return next;
                  });
                  showToast('Plan canceled and downgraded to Free.');
                }}
                onToggleMarketing={async (optIn) => {
                  if (!userProfile) return;
                  if (auth.currentUser) {
                    await updateUserConsentPreferences(userProfile.uid, optIn, userProfile.ageConfirmed);
                  }
                  setUserProfile((p) => {
                    const next = p ? { ...p, marketingOptIn: optIn } : p;
                    if (next && !auth.currentUser) writeStoredSocialProfile(next);
                    return next;
                  });
                }}
                onSubmitDeletionRequest={async (reason) => {
                  if (auth.currentUser) {
                    await submitDeletionRequest(reason);
                    await refreshAdminLogs();
                  } else if (userProfile) {
                    setDeletionRequests((prev) => [
                      {
                        id: `del_${Date.now()}`,
                        email: userProfile.email,
                        reason: reason || 'User requested account deletion from Account settings',
                        status: 'pending',
                        createdAt: new Date().toISOString(),
                      },
                      ...prev,
                    ]);
                  }
                }}
                onPurgeFiles={async () => {
                  if (!userProfile) return;
                  if (auth.currentUser) {
                    await purgeAllUserFiles(userProfile.uid);
                    await logAuditEvent('delete_file', 'User purged all uploaded files and session records');
                  }
                  store.deleteNow();
                  showToast('All uploaded files and data entries successfully purged.');
                }}
                onBackHome={() => {
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onGoWorkspace={() => {
                  store.setStep(store.workbook ? 'check' : 'upload');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {store.step === 'admin' && userProfile?.role === 'admin' && (
              <AdminWorkspace
                currentUser={userProfile}
                users={adminUsers.length > 0 ? adminUsers : (userProfile ? [userProfile] : [])}
                sessions={
                  adminSessions.length > 0
                    ? adminSessions
                    : store.workbook
                      ? [
                          {
                            id: store.sessionId || 'local_active_session',
                            ownerId: userProfile?.uid || 'local_session',
                            fileName: store.workbook.fileName,
                            sheetName,
                            inputRows: reconciliation.inputRows,
                            cleanRows: reconciliation.cleanRows,
                            excludedRows: reconciliation.excludedRows,
                            healthScore: health.score,
                            expiresAtIso:
                              store.expiresAtIso || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                            updatedAt: new Date().toISOString(),
                          },
                        ]
                      : []
                }
                auditEvents={auditEvents}
                deletionRequests={deletionRequests}
                activeWorkbookBytes={store.workbook?.fileSizeBytes ?? 0}
                localDraftBytes={measureLocalStorageBytes()}
                chartCacheBytes={activeChartImages.reduce((acc, img) => acc + img.dataUrl.length, 0)}
                onRefresh={refreshAdminLogs}
                onUpdateUser={handleAdminUpdateUser}
                onDeleteSession={handleAdminDeleteSession}
                onUpdateDeletionRequest={handleAdminUpdateDeletionRequest}
                onDeleteDeletionRequest={handleAdminDeleteDeletionRequest}
                onBackHome={() => {
                  store.setStep('landing');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            )}

            {store.step === 'upload' && (
              <UploadStep
                workbook={store.workbook}
                headers={store.headers}
                rows={store.cleanRows}
                profiles={profiles}
                issues={issues}
                countryCode={store.countryCode}
                userAnalysisGoal={store.userAnalysisGoal}
                businessContextOverride={store.businessContextOverride}
                entitlements={entitlements}
                onOpenAuth={() => setShowAuth(true)}
                onChangeBusinessContextOverride={(override) => store.setBusinessContextOverride(override)}
                onChangeCountryCode={(code) => {
                  chartImagesRef.current.clear();
                  store.setCountryCode(code);
                }}
                onChangeUserAnalysisGoal={(goal) => store.setUserAnalysisGoal(goal)}
                onWorkbookLoaded={(wb) => {
                  if (!checkTrialAndProceed()) return;
                  chartImagesRef.current.clear();
                  store.loadWorkbook(wb, 0, 0);
                  logAuditEvent('upload', `Loaded file (${wb.fileSizeBytes} bytes, checksum ${wb.sha256.slice(0, 10)})`);
                  showToast('Original file locked read-only with SHA-256 checksum.');
                }}
                onChangeSheetAndHeader={(sIdx, hIdx) => store.selectSheetAndHeader(sIdx, hIdx)}
                onTrySample={handleTrySample}
                onTryPortfolioSample={handleTryPortfolioSample}
                onContinue={() => startTransition(() => store.setStep('check'))}
                loadingSample={loadingSample}
              />
            )}

            {store.step === 'check' && store.workbook && (
              <CheckStep
                fileName={store.workbook.fileName}
                sheetName={sheetName}
                headers={store.headers}
                rows={store.cleanRows}
                profiles={profiles}
                issues={issues}
                health={health}
                rules={store.validationRules}
                onOverrideType={(col, type) => store.setColumnTypeOverride(col, type)}
                onOverrideRole={(col, role) => store.setColumnRoleOverride(col, role)}
                onUpdateRules={(rules) => store.setValidationRules(rules)}
                onContinue={() => startTransition(() => store.setStep('clean'))}
                onAiConsentUsed={() => logAuditEvent('ai_consent', 'User consented to send aggregated issue summary')}
              />
            )}

            {store.step === 'clean' && store.workbook && (
              <CleanStep
                headers={store.headers}
                cleanRows={store.cleanRows}
                excludedRows={store.excludedRows}
                profiles={profiles}
                suggestedFixes={suggestedFixes}
                changeLog={store.changeLog}
                recipes={store.recipes}
                canUndo={store.undoStack.length > 0}
                canRedo={store.redoStack.length > 0}
                onApplyFixes={(fixes, label) => {
                  try {
                    store.applyFixes(fixes, label);
                    logAuditEvent('approve_change', `Applied ${fixes.length} approved rule(s)`);
                    showToast(`Applied ${fixes.length} approved change(s). Row counts balanced.`);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'Reconciliation check halted operation.');
                  }
                }}
                onSkipFix={(id) => store.skipFix(id)}
                onManualEditCell={(rId, col, val) => store.manualEditCell(rId, col, val)}
                onRestoreExcludedRow={(rId) => {
                  store.restoreExcludedRow(rId);
                  showToast('Row restored to Clean Data.');
                }}
                onUndo={() => {
                  store.undo();
                  logAuditEvent('undo', 'Undid last cleaning step');
                  showToast('Last step undone.');
                }}
                onRedo={() => {
                  store.redo();
                  showToast('Step re-applied.');
                }}
                onReset={() => {
                  store.resetToOriginal();
                  logAuditEvent('reset', 'Reset dataset back to untouched original');
                  showToast('Dataset reset to untouched original.');
                }}
                onSaveRecipe={handleSaveRecipe}
                onContinue={() => startTransition(() => store.setStep('analyse'))}
              />
            )}

            {store.step === 'analyse' && store.workbook && (
              <AnalyseStep
                fileName={store.workbook.fileName}
                sheetName={sheetName}
                headers={store.headers}
                rows={store.cleanRows}
                profiles={profiles}
                issues={issues}
                healthScore={health.score}
                reconciliationBalanced={reconciliation.balanced}
                calculatedColumns={store.calculatedColumns}
                countryCode={store.countryCode}
                userAnalysisGoal={store.userAnalysisGoal}
                analysisTier={store.analysisTier}
                entitlements={entitlements}
                selectedToolkitModuleIds={store.selectedToolkitModuleIds}
                onChangeAnalysisTier={(tier) => store.setAnalysisTier(tier)}
                onOpenPlans={() => {
                  startTransition(() => store.setStep('plans'));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onOpenAuth={() => setShowAuth(true)}
                onChangeSelectedToolkitModuleIds={store.setSelectedToolkitModuleIds}
                onAddCalculatedColumn={(name, formula) => store.addCalculatedColumn(name, formula)}
                onRemoveCalculatedColumn={(id) => store.removeCalculatedColumn(id)}
                onContinue={() => startTransition(() => store.setStep('dashboard'))}
              />
            )}

            {store.step === 'dashboard' && store.workbook && (
              <DashboardStep
                headers={store.headers}
                rows={store.cleanRows}
                profiles={profiles}
                issues={issues}
                charts={store.dashboardCharts}
                savedCharts={store.savedCharts}
                filters={store.globalFilters}
                countryCode={store.countryCode}
                userAnalysisGoal={store.userAnalysisGoal}
                sheetName={sheetName}
                userProfile={userProfile}
                analysisTier={store.analysisTier}
                entitlements={entitlements}
                onOpenPlans={() => {
                  startTransition(() => store.setStep('plans'));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onSwitchToIntermediate={() => {
                  store.setAnalysisTier('intermediate');
                  startTransition(() => store.setStep('analyse'));
                }}
                onUpdateCharts={(charts) => store.setDashboardCharts(charts)}
                onAddSavedChart={(chart) => store.addSavedChart(chart)}
                onRemoveSavedChart={(id) => {
                  store.removeSavedChart(id);
                  chartImagesRef.current.delete(id);
                }}
                onUpdateFilters={(patch) => store.setGlobalFilters(patch)}
                onResetFilters={() => store.resetFilters()}
                onChartImageCaptured={(id, title, dataUrl, explanation) => {
                  chartImagesRef.current.set(id, { title, dataUrl, explanation });
                }}
                onContinue={() => startTransition(() => store.setStep('export'))}
              />
            )}

            {store.step === 'export' && store.workbook && (
              <ExportStep
                workbook={store.workbook}
                sheetName={sheetName}
                headers={store.headers}
                originalRows={store.originalRows}
                cleanRows={store.cleanRows}
                excludedRows={store.excludedRows}
                issues={issues}
                changeLog={store.changeLog}
                profiles={profiles}
                health={health}
                reconciliation={reconciliation}
                insights={insights}
                activeFiltersSummary={activeFiltersSummary}
                chartImages={activeChartImages}
                savedCharts={store.savedCharts}
                countryCode={store.countryCode}
                selectedToolkitModuleIds={store.selectedToolkitModuleIds}
                businessContextOverride={store.businessContextOverride}
                userProfile={userProfile}
                analysisTier={store.analysisTier}
                entitlements={entitlements}
                onOpenPlans={() => {
                  startTransition(() => store.setStep('plans'));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                onExportCompleted={(mode, outName) => {
                  logAuditEvent('export', `Exported ${mode} (${outName})`);
                  showToast(`Download ready: ${outName}`);
                }}
              />
            )}
              </>
            )}
          </main>
        </div>

        {/* Toast notification */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-[8px] bg-[var(--text)] text-[var(--bg)] text-xs font-semibold shadow-sm max-w-[90vw] text-center ${
              cookieChoice ? 'bottom-5' : 'bottom-20'
            }`}
          >
            {toast}
          </div>
        )}

        {/* Floating Customer Support button */}
        <button
          type="button"
          onClick={() => setShowSupport(true)}
          aria-label="Contact customer support"
          title="Customer Support"
          className={`fixed right-5 z-30 inline-flex items-center justify-center w-11 h-11 rounded-full bg-[var(--accent-blue)] text-white hover:opacity-90 shadow-md transition-all ${
            showTopBtn ? 'bottom-17' : 'bottom-5'
          }`}
        >
          <Headphones className="w-5 h-5" aria-hidden="true" />
        </button>

        {/* Back to top button */}
        {showTopBtn && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Back to top"
            className="fixed bottom-5 right-5 z-30 inline-flex items-center justify-center w-10 h-10 rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--accent-blue)] shadow-sm transition-colors"
          >
            <ArrowUp className="w-4 h-4" aria-hidden="true" />
          </button>
        )}

        {/* Cookie consent banner */}
        {!cookieChoice && (
          <CookieBanner
            onChoose={(choice) => {
              setCookieChoice(choice);
              try {
                localStorage.setItem(COOKIE_KEY, choice);
              } catch {
                // ignore
              }
            }}
          />
        )}

        {/* Modals */}
        {showAuth && (
          <AuthModal
            onClose={() => setShowAuth(false)}
            onGoogleSignIn={async (ageConfirmed, marketingOptIn) => {
              await signInWithGoogle();
              if (auth.currentUser) {
                const p = await loadOrCreateUserProfile(
                  auth.currentUser.uid,
                  auth.currentUser.email ?? '',
                  auth.currentUser.displayName ?? 'User',
                  ageConfirmed,
                  marketingOptIn,
                );
                await updateUserConsentPreferences(p.uid, marketingOptIn, ageConfirmed).catch(() => undefined);
                setUserProfile({ ...p, ageConfirmed, marketingOptIn });
                await logAuditEvent('login', 'Signed in via Google');
                if (pendingPlan) {
                  await handleChangePlan(pendingPlan.plan, pendingPlan.cycle);
                  setPendingPlan(null);
                }
              }
            }}
            onFacebookSignIn={async (ageConfirmed, marketingOptIn) => {
              await signInWithFacebook();
              if (auth.currentUser) {
                const p = await loadOrCreateUserProfile(
                  auth.currentUser.uid,
                  auth.currentUser.email ?? '',
                  auth.currentUser.displayName ?? 'Facebook User',
                  ageConfirmed,
                  marketingOptIn,
                );
                await updateUserConsentPreferences(p.uid, marketingOptIn, ageConfirmed).catch(() => undefined);
                setUserProfile({ ...p, ageConfirmed, marketingOptIn });
                await logAuditEvent('login', 'Signed in via Facebook');
                if (pendingPlan) {
                  await handleChangePlan(pendingPlan.plan, pendingPlan.cycle);
                  setPendingPlan(null);
                }
              }
            }}
            onEmailAuth={async (mode, email, password, name, username, ageConfirmed, marketingOptIn) => {
              if (mode === 'signup') {
                await signUpWithEmail(email, password, name);
              } else {
                await signInWithEmail(email, password);
              }
              if (auth.currentUser) {
                const p = await loadOrCreateUserProfile(
                  auth.currentUser.uid,
                  auth.currentUser.email ?? email,
                  name || auth.currentUser.displayName || email.split('@')[0],
                  ageConfirmed,
                  marketingOptIn,
                );
                const updated = { ...p, username: username || p.username, ageConfirmed, marketingOptIn, hasPassword: true };
                setUserProfile(updated);
                if (username) {
                  await updateUserProfile(auth.currentUser.uid, { username }).catch(() => undefined);
                }
                await logAuditEvent('login', `Signed ${mode === 'signup' ? 'up' : 'in'} via email`);
              }
            }}
            onSocialAuth={async (provider, identifier, ageConfirmed, marketingOptIn, details) => {
              const cleanSlug = identifier.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() || 'member';
              const fallbackUsername =
                details?.username?.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') ||
                (!/^\+?\d+$/.test(identifier) ? cleanSlug : `telegram_${cleanSlug.slice(-6)}`);
              const displayName =
                details?.displayName?.trim() ||
                (fallbackUsername ? fallbackUsername : 'Telegram User');
              const email = `${cleanSlug}@${provider}.auth`;
              const socialProfile: UserProfile = {
                uid: `social_${provider}_${cleanSlug}`,
                email,
                displayName,
                username: fallbackUsername,
                phoneNumber: identifier,
                phoneVerified: true,
                hasPassword: false,
                role: 'user',
                plan: 'free',
                billingCycle: 'monthly',
                planStatus: 'active',
                ageConfirmed,
                marketingOptIn,
              };
              writeStoredSocialProfile(socialProfile);
              setUserProfile(socialProfile);
              showToast(
                details?.mode === 'signup'
                  ? `Welcome, ${socialProfile.displayName}! Account created with Telegram OTP.`
                  : 'Successfully signed in with Telegram OTP!',
              );
            }}
          />
        )}

        {legalTab && <LegalModal initialTab={legalTab} onClose={() => setLegalTab(null)} />}
        {showHelp && <HelpModal onClose={() => setShowHelp(false)} />}
        {showSupport && (
          <SupportModal
            onClose={() => setShowSupport(false)}
            onOpenLiveTranslate={() => setShowTranslate(true)}
          />
        )}
        {showTranslate && <LiveTranslateModal onClose={() => setShowTranslate(false)} />}
      </div>
    </ErrorBoundary>
  );
}
