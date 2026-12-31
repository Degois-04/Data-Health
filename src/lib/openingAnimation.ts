export const OPENING_ANIMATION_HOLD_MS = 1350;
export const OPENING_ANIMATION_FADE_MS = 350;
export const OPENING_ANIMATION_TOTAL_MS = OPENING_ANIMATION_HOLD_MS + OPENING_ANIMATION_FADE_MS;

export const REDUCED_MOTION_HOLD_MS = 350;
export const REDUCED_MOTION_FADE_MS = 250;

export interface OpeningTimings {
  holdMs: number;
  fadeMs: number;
  totalMs: number;
}

export function getOpeningTimings(reducedMotion: boolean): OpeningTimings {
  if (reducedMotion) {
    return {
      holdMs: REDUCED_MOTION_HOLD_MS,
      fadeMs: REDUCED_MOTION_FADE_MS,
      totalMs: REDUCED_MOTION_HOLD_MS + REDUCED_MOTION_FADE_MS,
    };
  }
  return {
    holdMs: OPENING_ANIMATION_HOLD_MS,
    fadeMs: OPENING_ANIMATION_FADE_MS,
    totalMs: OPENING_ANIMATION_TOTAL_MS,
  };
}

export function shouldSkipOpeningAnimation(search: string): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search);
    return params.get('autostart') === '1';
  } catch {
    return false;
  }
}
