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
  signInWithGoogle,
  signOutUser,
  signUpWithEmail,
  submitDeletionRequest,
  updateDeletionRequestStatusForAdmin,
  updateUserConsentPreferences,
  updateUserForAdmin,
  updateUserPlan,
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
import { StepBar } from './components/StepBar';
import { UploadStep } from './components/steps/UploadStep';
import { CheckStep } from './components/steps/CheckStep';
import { CleanStep } from './components/steps/CleanStep';
import { AnalyseStep } from './components/steps/AnalyseStep';
import { DashboardStep } from './components/steps/DashboardStep';
import { ExportStep } from './components/steps/ExportStep';
import {
  AccountModal,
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
import { AgeVerificationModal } from './components/AgeVerificationModal';
import { hasExceededFreeTrials, incrementFreeTrialCount } from './lib/deviceFingerprint';

const COOKIE_KEY = 'sheetclear-cookie-consent';

export default function App() {
  const store = useWorkbookStore();
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [auditEvents, setAuditEvents] = useState<AuditEventRecord[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequestRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminSessions, setAdminSessions] = useState<AdminSessionRecord[]>([]);
  const [pendingPlan, setPendingPlan] = useState<{ plan: PlanTier; cycle: BillingCycle } | null>(null);

  const [showCustomLoader, setShowCustomLoader] = useState(true);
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
  const chartImagesRef = useRef<Map<string, { title: string; dataUrl: string; explanation?: string }>>(new Map());
  const spotlightRef = useRef<HTMLDivElement>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }, []);

  const checkTrialAndProceed = (): boolean => {
    if (!userProfile && hasExceededFreeTrials()) {
      setShowAuth(true);
      showToast('You have reached your 3 free trial analyses. Please sign in or sign up to continue.');
      return false;
    }
    if (!userProfile) {
      incrementFreeTrialCount();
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
    const validSteps = ['landing', 'upload', 'check', 'clean', 'analyse', 'dashboard', 'export', 'plans', 'security', 'policies'];
    const urlStep = params.get('step');
    const isUnknownRoute =
      (urlPath !== '/' && urlPath !== '/index.html') ||
      (urlStep !== null && !validSteps.includes(urlStep));

    if (isUnknownRoute) {
      useWorkbookStore.getState().setStep('not_found');
    } else if (params.get('autostart') === '1' && !useWorkbookStore.getState().workbook) {
      createMessySampleWorkbook().then((wb) => {
        useWorkbookStore.getState().loadWorkbook(wb);
        useWorkbookStore.getState().setStep('check');
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        setUserProfile(null);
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

  // Derived data profiling & health calculation
  const sheetName = store.workbook
    ? store.workbook.sheets[store.workbook.selectedSheetIndex]?.name ?? 'Sheet1'
    : '';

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
    await updateUserPlan(userProfile.uid, plan, billingCycle, 'active', idempotencyKey);
    await logAuditEvent('plan_change', `Selected ${plan} (${billingCycle}) — preview billing`);
    setUserProfile((p) => (p ? { ...p, plan, billingCycle, planStatus: 'active', lastIdempotencyKey: idempotencyKey } : p));
    showToast(`Plan updated to ${plan} (preview billing, no card charged).`);
  };

  const refreshAdminLogs = async () => {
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
  };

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

        {showAgeModal && (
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
              startTransition(() => store.setStep(step));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onOpenAuth={() => setShowAuth(true)}
            onOpenAccount={() => {
              setShowAccount(true);
              refreshAdminLogs().catch(() => undefined);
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
            !['landing', 'plans', 'security', 'policies', 'not_found'].includes(store.step) && (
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
            {((offline && !offlineDismissedForOutage) || store.step === 'not_found') ? (
              <ConnectionLost404Page
                mode={offline && !offlineDismissedForOutage ? 'connection_lost' : 'not_found'}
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
                selectedToolkitModuleIds={store.selectedToolkitModuleIds}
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
                await updateUserConsentPreferences(p.uid, marketingOptIn, ageConfirmed);
                setUserProfile({ ...p, ageConfirmed, marketingOptIn });
                await logAuditEvent('login', 'Signed in via Google');
                if (pendingPlan) {
                  await handleChangePlan(pendingPlan.plan, pendingPlan.cycle);
                  setPendingPlan(null);
                }
              }
            }}
            onEmailAuth={async (mode, email, password, name, ageConfirmed, marketingOptIn) => {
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
                setUserProfile({ ...p, ageConfirmed, marketingOptIn });
                await logAuditEvent('login', `Signed ${mode === 'signup' ? 'up' : 'in'} via email`);
              }
            }}
          />
        )}

        {showAccount && userProfile && (
          <AccountModal
            profile={userProfile}
            auditEvents={auditEvents}
            deletionRequests={deletionRequests}
            adminUsers={userProfile.role === 'admin' ? adminUsers : []}
            adminSessions={userProfile.role === 'admin' ? adminSessions : []}
            onClose={() => setShowAccount(false)}
            onSignOut={async () => {
              await logAuditEvent('logout', 'Signed out');
              await signOutUser();
              setUserProfile(null);
              setAuditEvents([]);
              setDeletionRequests([]);
              setAdminUsers([]);
              setAdminSessions([]);
              showToast('Signed out cleanly.');
            }}
            onChangePlan={handleChangePlan}
            onCancelPlan={async () => {
              await updateUserPlan(userProfile.uid, 'free', 'monthly', 'canceled');
              await logAuditEvent('plan_change', 'Downgraded to Free immediately (one-click cancel)');
              setUserProfile((p) => (p ? { ...p, plan: 'free', planStatus: 'canceled' } : p));
            }}
            onToggleMarketing={async (optIn) => {
              await updateUserConsentPreferences(userProfile.uid, optIn, userProfile.ageConfirmed);
              setUserProfile((p) => (p ? { ...p, marketingOptIn: optIn } : p));
            }}
            onSubmitDeletionRequest={async (reason) => {
              await submitDeletionRequest(reason);
              await refreshAdminLogs();
            }}
            onRefreshAdminData={refreshAdminLogs}
            onAdminUpdateUser={userProfile.role === 'admin' ? handleAdminUpdateUser : undefined}
            onAdminDeleteSession={userProfile.role === 'admin' ? handleAdminDeleteSession : undefined}
            onAdminUpdateDeletionRequest={userProfile.role === 'admin' ? handleAdminUpdateDeletionRequest : undefined}
            onAdminDeleteDeletionRequest={userProfile.role === 'admin' ? handleAdminDeleteDeletionRequest : undefined}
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
