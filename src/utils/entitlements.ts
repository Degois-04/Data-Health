import { AnalysisTier, PlanTier, UserProfile } from '../types/data';

export const GUEST_FREE_TRIAL_MAX = 3;
export const STARTER_INTERMEDIATE_MAX = 10;

export type EntitlementMode = 'guest_trial' | 'guest_exhausted' | PlanTier;
export type ExportFormatOption = 'excel' | 'pdf' | 'both';

export interface PlanEntitlements {
  mode: EntitlementMode;
  isGuest: boolean;
  guestTrialsMax: number;
  guestTrialsUsed: number;
  guestTrialsRemaining: number;
  canStartNewGuestTrial: boolean;
  canUseGoalPrompt: boolean;
  canSelectSimpleView: boolean;
  canSelectIntermediateView: boolean;
  canSelectAdvancedView: boolean;
  canUseFormulaColumns: boolean;
  canUseGraphsInWorkspace: boolean;
  canBuildCustomGraphs: boolean;
  canUseLiveCrawler: boolean;
  starterIntermediateLimit: number | null;
  starterIntermediateUsed: number;
  starterIntermediateRemaining: number | null;
  allowedExportModes: ExportFormatOption[];
}

export interface EntitlementInput {
  userProfile?: UserProfile | null;
  activeGuestTrial?: boolean;
  guestTrialCount?: number;
  starterIntermediateUsed?: number;
  currentSessionGrantedIntermediate?: boolean;
}

export function resolvePlanEntitlements(input: EntitlementInput): PlanEntitlements {
  const {
    userProfile = null,
    activeGuestTrial = false,
    guestTrialCount = 0,
    starterIntermediateUsed = 0,
    currentSessionGrantedIntermediate = false,
  } = input;

  const safeGuestUsed = Math.max(0, Math.floor(guestTrialCount));
  const safeStarterUsed = Math.max(0, Math.floor(starterIntermediateUsed));
  const guestRemaining = Math.max(0, GUEST_FREE_TRIAL_MAX - safeGuestUsed);

  if (!userProfile) {
    const hasGuestAccess = activeGuestTrial || safeGuestUsed < GUEST_FREE_TRIAL_MAX;
    if (hasGuestAccess) {
      return {
        mode: 'guest_trial',
        isGuest: true,
        guestTrialsMax: GUEST_FREE_TRIAL_MAX,
        guestTrialsUsed: safeGuestUsed,
        guestTrialsRemaining: guestRemaining,
        canStartNewGuestTrial: safeGuestUsed < GUEST_FREE_TRIAL_MAX,
        canUseGoalPrompt: true,
        canSelectSimpleView: true,
        canSelectIntermediateView: true,
        canSelectAdvancedView: true,
        canUseFormulaColumns: true,
        canUseGraphsInWorkspace: true,
        canBuildCustomGraphs: true,
        canUseLiveCrawler: true,
        starterIntermediateLimit: null,
        starterIntermediateUsed: 0,
        starterIntermediateRemaining: null,
        allowedExportModes: ['excel', 'pdf', 'both'],
      };
    }

    return {
      mode: 'guest_exhausted',
      isGuest: true,
      guestTrialsMax: GUEST_FREE_TRIAL_MAX,
      guestTrialsUsed: safeGuestUsed,
      guestTrialsRemaining: 0,
      canStartNewGuestTrial: false,
      canUseGoalPrompt: false,
      canSelectSimpleView: true,
      canSelectIntermediateView: false,
      canSelectAdvancedView: false,
      canUseFormulaColumns: false,
      canUseGraphsInWorkspace: false,
      canBuildCustomGraphs: false,
      canUseLiveCrawler: false,
      starterIntermediateLimit: null,
      starterIntermediateUsed: 0,
      starterIntermediateRemaining: null,
      allowedExportModes: ['excel'],
    };
  }

  const effectivePlan: PlanTier = userProfile.planStatus === 'canceled' ? 'free' : userProfile.plan;

  if (effectivePlan === 'free') {
    return {
      mode: 'free',
      isGuest: false,
      guestTrialsMax: GUEST_FREE_TRIAL_MAX,
      guestTrialsUsed: safeGuestUsed,
      guestTrialsRemaining: guestRemaining,
      canStartNewGuestTrial: false,
      canUseGoalPrompt: false,
      canSelectSimpleView: true,
      canSelectIntermediateView: false,
      canSelectAdvancedView: false,
      canUseFormulaColumns: false,
      canUseGraphsInWorkspace: false,
      canBuildCustomGraphs: false,
      canUseLiveCrawler: false,
      starterIntermediateLimit: null,
      starterIntermediateUsed: 0,
      starterIntermediateRemaining: null,
      allowedExportModes: ['excel'],
    };
  }

  if (effectivePlan === 'starter') {
    const remaining = Math.max(0, STARTER_INTERMEDIATE_MAX - safeStarterUsed);
    const canIntermediate = currentSessionGrantedIntermediate || safeStarterUsed < STARTER_INTERMEDIATE_MAX;
    return {
      mode: 'starter',
      isGuest: false,
      guestTrialsMax: GUEST_FREE_TRIAL_MAX,
      guestTrialsUsed: safeGuestUsed,
      guestTrialsRemaining: guestRemaining,
      canStartNewGuestTrial: false,
      canUseGoalPrompt: false,
      canSelectSimpleView: true,
      canSelectIntermediateView: canIntermediate,
      canSelectAdvancedView: false,
      canUseFormulaColumns: true,
      canUseGraphsInWorkspace: canIntermediate,
      canBuildCustomGraphs: false,
      canUseLiveCrawler: canIntermediate,
      starterIntermediateLimit: STARTER_INTERMEDIATE_MAX,
      starterIntermediateUsed: safeStarterUsed,
      starterIntermediateRemaining: remaining,
      allowedExportModes: ['excel', 'pdf', 'both'],
    };
  }

  if (effectivePlan === 'medium') {
    return {
      mode: 'medium',
      isGuest: false,
      guestTrialsMax: GUEST_FREE_TRIAL_MAX,
      guestTrialsUsed: safeGuestUsed,
      guestTrialsRemaining: guestRemaining,
      canStartNewGuestTrial: false,
      canUseGoalPrompt: true,
      canSelectSimpleView: true,
      canSelectIntermediateView: true,
      canSelectAdvancedView: false,
      canUseFormulaColumns: true,
      canUseGraphsInWorkspace: true,
      canBuildCustomGraphs: false,
      canUseLiveCrawler: true,
      starterIntermediateLimit: null,
      starterIntermediateUsed: 0,
      starterIntermediateRemaining: null,
      allowedExportModes: ['excel', 'pdf', 'both'],
    };
  }

  // master
  return {
    mode: 'master',
    isGuest: false,
    guestTrialsMax: GUEST_FREE_TRIAL_MAX,
    guestTrialsUsed: safeGuestUsed,
    guestTrialsRemaining: guestRemaining,
    canStartNewGuestTrial: false,
    canUseGoalPrompt: true,
    canSelectSimpleView: true,
    canSelectIntermediateView: true,
    canSelectAdvancedView: true,
    canUseFormulaColumns: true,
    canUseGraphsInWorkspace: true,
    canBuildCustomGraphs: true,
    canUseLiveCrawler: true,
    starterIntermediateLimit: null,
    starterIntermediateUsed: 0,
    starterIntermediateRemaining: null,
    allowedExportModes: ['excel', 'pdf', 'both'],
  };
}

export function resolveEffectiveTier(
  requestedTier: AnalysisTier,
  entitlements: PlanEntitlements,
): AnalysisTier {
  if (requestedTier === 'advanced') {
    if (entitlements.canSelectAdvancedView) return 'advanced';
    if (entitlements.canSelectIntermediateView) return 'intermediate';
    return 'simple';
  }
  if (requestedTier === 'intermediate') {
    if (entitlements.canSelectIntermediateView) return 'intermediate';
    return 'simple';
  }
  return 'simple';
}

export function getDefaultTierForEntitlements(entitlements: PlanEntitlements): AnalysisTier {
  return entitlements.canSelectIntermediateView ? 'intermediate' : 'simple';
}
