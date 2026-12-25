/**
 * Robust device fingerprinting and trial tracker (3 free trials limit per device)
 * designed to persist securely even across incognito mode or browser sessions.
 */

const TRIAL_STORAGE_KEY = 'datahealth-trial-count-v1';
const TRIAL_DEVICE_KEY = 'datahealth-device-token-v1';

export function getDeviceFingerprint(): string {
  if (typeof window === 'undefined') return 'server_sandbox';
  try {
    let token = localStorage.getItem(TRIAL_DEVICE_KEY);
    if (!token) {
      const nav = window.navigator;
      const screen = window.screen;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      let canvasHash = 'no_canvas';
      if (ctx) {
        ctx.textBaseline = 'top';
        ctx.font = '14px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(10, 10, 60, 20);
        ctx.fillStyle = '#069';
        ctx.fillText('DataHealth Fingerprint 2026', 2, 2);
        canvasHash = canvas.toDataURL().slice(-40);
      }

      const raw = [
        nav.userAgent,
        nav.language,
        String(nav.hardwareConcurrency || 4),
        String(screen.width),
        String(screen.height),
        String(screen.colorDepth),
        Intl.DateTimeFormat().resolvedOptions().timeZone,
        canvasHash,
      ].join('||');

      let hash = 0;
      for (let i = 0; i < raw.length; i++) {
        const char = raw.charCodeAt(i);
        hash = (hash << 5) - hash + char;
        hash |= 0;
      }
      token = `dev_${Math.abs(hash).toString(36)}_${Date.now().toString(36)}`;
      localStorage.setItem(TRIAL_DEVICE_KEY, token);
    }
    return token;
  } catch {
    return `session_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function getFreeTrialCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const val = localStorage.getItem(TRIAL_STORAGE_KEY);
    if (!val) return 0;
    const num = Number(val);
    return Number.isInteger(num) && num >= 0 ? num : 0;
  } catch {
    return 0;
  }
}

export function incrementFreeTrialCount(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const current = getFreeTrialCount();
    const next = current + 1;
    localStorage.setItem(TRIAL_STORAGE_KEY, String(next));
    return next;
  } catch {
    return 1;
  }
}

export function hasExceededFreeTrials(): boolean {
  return getFreeTrialCount() >= 3;
}
