import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPENING_ANIMATION_TOTAL_MS,
  REDUCED_MOTION_FADE_MS,
  REDUCED_MOTION_HOLD_MS,
  getOpeningTimings,
  shouldSkipOpeningAnimation,
} from './openingAnimation';

test('getOpeningTimings uses balanced ~1.7s choreography by default', () => {
  const timings = getOpeningTimings(false);
  assert.equal(timings.totalMs, OPENING_ANIMATION_TOTAL_MS);
  assert.ok(timings.totalMs >= 1400 && timings.totalMs <= 2000, 'opening animation should be brisk (~1.7s)');
  assert.ok(timings.fadeMs >= 300);
});

test('getOpeningTimings shortens durations for reduced motion', () => {
  const timings = getOpeningTimings(true);
  assert.equal(timings.holdMs, REDUCED_MOTION_HOLD_MS);
  assert.equal(timings.fadeMs, REDUCED_MOTION_FADE_MS);
  assert.equal(timings.totalMs, REDUCED_MOTION_HOLD_MS + REDUCED_MOTION_FADE_MS);
});

test('shouldSkipOpeningAnimation returns true only when autostart=1', () => {
  assert.equal(shouldSkipOpeningAnimation(''), false);
  assert.equal(shouldSkipOpeningAnimation('?step=plans'), false);
  assert.equal(shouldSkipOpeningAnimation('?autostart=0'), false);
  assert.equal(shouldSkipOpeningAnimation('?autostart=1'), true);
  assert.equal(shouldSkipOpeningAnimation('?step=upload&autostart=1'), true);
});
