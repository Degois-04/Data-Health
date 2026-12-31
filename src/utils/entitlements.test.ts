import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getDefaultTierForEntitlements,
  GUEST_FREE_TRIAL_MAX,
  resolveEffectiveTier,
  resolvePlanEntitlements,
  STARTER_INTERMEDIATE_MAX,
} from './entitlements';
import type { PlanTier, UserProfile } from '../types/data';

function makeProfile(plan: PlanTier, planStatus: 'active' | 'canceled' = 'active'): UserProfile {
  return {
    uid: `user_${plan}`,
    email: `${plan}@example.com`,
    displayName: `${plan} user`,
    role: 'user',
    plan,
    billingCycle: 'monthly',
    planStatus,
    ageConfirmed: true,
    marketingOptIn: false,
  };
}

test('Guest free trial grants full Master-level access for up to 3 trials without an account', () => {
  for (let count = 0; count < GUEST_FREE_TRIAL_MAX; count++) {
    const ent = resolvePlanEntitlements({ userProfile: null, guestTrialCount: count, activeGuestTrial: false });
    assert.equal(ent.mode, 'guest_trial');
    assert.equal(ent.canStartNewGuestTrial, true);
    assert.equal(ent.canUseGoalPrompt, true);
    assert.equal(ent.canSelectIntermediateView, true);
    assert.equal(ent.canSelectAdvancedView, true);
    assert.equal(ent.canUseFormulaColumns, true);
    assert.equal(ent.canBuildCustomGraphs, true);
    assert.deepEqual(ent.allowedExportModes, ['excel', 'pdf', 'both']);
  }

  // Trial #3 in progress keeps access until user attempts a 4th upload
  const activeThird = resolvePlanEntitlements({
    userProfile: null,
    guestTrialCount: 3,
    activeGuestTrial: true,
  });
  assert.equal(activeThird.mode, 'guest_trial');
  assert.equal(activeThird.canStartNewGuestTrial, false);
  assert.equal(activeThird.canSelectAdvancedView, true);
  assert.equal(activeThird.canBuildCustomGraphs, true);

  // Exceeded without an active session
  const exhausted = resolvePlanEntitlements({
    userProfile: null,
    guestTrialCount: 3,
    activeGuestTrial: false,
  });
  assert.equal(exhausted.mode, 'guest_exhausted');
  assert.equal(exhausted.canStartNewGuestTrial, false);
  assert.equal(exhausted.canSelectIntermediateView, false);
});

test('Signed-in Free plan only gets Simple view (no graphs), no goal prompt, no custom columns, and Excel-only export', () => {
  const ent = resolvePlanEntitlements({ userProfile: makeProfile('free') });
  assert.equal(ent.mode, 'free');
  assert.equal(ent.canSelectSimpleView, true);
  assert.equal(ent.canSelectIntermediateView, false);
  assert.equal(ent.canSelectAdvancedView, false);
  assert.equal(ent.canUseGoalPrompt, false);
  assert.equal(ent.canUseFormulaColumns, false);
  assert.equal(ent.canUseGraphsInWorkspace, false);
  assert.equal(ent.canBuildCustomGraphs, false);
  assert.deepEqual(ent.allowedExportModes, ['excel']);
  assert.equal(getDefaultTierForEntitlements(ent), 'simple');
  assert.equal(resolveEffectiveTier('advanced', ent), 'simple');
  assert.equal(resolveEffectiveTier('intermediate', ent), 'simple');
});

test('Starter plan includes formula columns, Intermediate view with graphs up to 10 uses, and Excel+PDF exports, without goal prompt or custom graphs', () => {
  const underLimit = resolvePlanEntitlements({
    userProfile: makeProfile('starter'),
    starterIntermediateUsed: 4,
  });
  assert.equal(underLimit.mode, 'starter');
  assert.equal(underLimit.canSelectIntermediateView, true);
  assert.equal(underLimit.starterIntermediateRemaining, 6);
  assert.equal(underLimit.canUseFormulaColumns, true);
  assert.equal(underLimit.canUseGraphsInWorkspace, true);
  assert.equal(underLimit.canUseGoalPrompt, false);
  assert.equal(underLimit.canSelectAdvancedView, false);
  assert.equal(underLimit.canBuildCustomGraphs, false);
  assert.deepEqual(underLimit.allowedExportModes, ['excel', 'pdf', 'both']);

  // At 10 uses without current session granted -> Intermediate locked
  const atLimit = resolvePlanEntitlements({
    userProfile: makeProfile('starter'),
    starterIntermediateUsed: STARTER_INTERMEDIATE_MAX,
    currentSessionGrantedIntermediate: false,
  });
  assert.equal(atLimit.canSelectIntermediateView, false);
  assert.equal(atLimit.starterIntermediateRemaining, 0);
  assert.equal(resolveEffectiveTier('intermediate', atLimit), 'simple');

  // At 10 uses while finishing the 10th session -> stays unlocked for current session
  const tenthSessionActive = resolvePlanEntitlements({
    userProfile: makeProfile('starter'),
    starterIntermediateUsed: STARTER_INTERMEDIATE_MAX,
    currentSessionGrantedIntermediate: true,
  });
  assert.equal(tenthSessionActive.canSelectIntermediateView, true);
});

test('Medium plan gets unlimited Intermediate + goal prompt + formula columns + both exports, without Advanced or Custom Graph Builder', () => {
  const ent = resolvePlanEntitlements({ userProfile: makeProfile('medium') });
  assert.equal(ent.mode, 'medium');
  assert.equal(ent.canSelectIntermediateView, true);
  assert.equal(ent.starterIntermediateLimit, null);
  assert.equal(ent.canUseGoalPrompt, true);
  assert.equal(ent.canUseFormulaColumns, true);
  assert.equal(ent.canUseGraphsInWorkspace, true);
  assert.equal(ent.canSelectAdvancedView, false);
  assert.equal(ent.canBuildCustomGraphs, false);
  assert.deepEqual(ent.allowedExportModes, ['excel', 'pdf', 'both']);
  assert.equal(resolveEffectiveTier('advanced', ent), 'intermediate');
});

test('Master plan unlocks everything including Advanced view and Custom Graph Builder', () => {
  const ent = resolvePlanEntitlements({ userProfile: makeProfile('master') });
  assert.equal(ent.mode, 'master');
  assert.equal(ent.canSelectIntermediateView, true);
  assert.equal(ent.canSelectAdvancedView, true);
  assert.equal(ent.canUseGoalPrompt, true);
  assert.equal(ent.canUseFormulaColumns, true);
  assert.equal(ent.canUseGraphsInWorkspace, true);
  assert.equal(ent.canBuildCustomGraphs, true);
  assert.deepEqual(ent.allowedExportModes, ['excel', 'pdf', 'both']);
  assert.equal(resolveEffectiveTier('advanced', ent), 'advanced');
});

test('Canceled paid plan falls back cleanly to Free entitlements', () => {
  const ent = resolvePlanEntitlements({ userProfile: makeProfile('master', 'canceled') });
  assert.equal(ent.mode, 'free');
  assert.equal(ent.canSelectIntermediateView, false);
  assert.equal(ent.canSelectAdvancedView, false);
  assert.deepEqual(ent.allowedExportModes, ['excel']);
});
