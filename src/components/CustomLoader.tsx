import { useEffect, useId, useState, type CSSProperties } from 'react';
import { getOpeningTimings } from '../lib/openingAnimation';

export function CustomLoader({ onFinished }: { onFinished: () => void }) {
  const [fadingOut, setFadingOut] = useState(false);
  const uid = useId();
  const sheetBgId = `dh-open-bg-${uid}`;
  const pulseGradId = `dh-open-pulse-${uid}`;

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const { holdMs, fadeMs } = getOpeningTimings(prefersReducedMotion);

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, holdMs);

    const finishTimer = window.setTimeout(() => {
      onFinished();
    }, holdMs + fadeMs);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(finishTimer);
    };
  }, [onFinished]);

  const handleDismiss = () => {
    if (fadingOut) return;
    setFadingOut(true);
    window.setTimeout(onFinished, 200);
  };

  return (
    <div
      role="presentation"
      aria-label="Opening Data Health"
      data-testid="opening-animation"
      data-state={fadingOut ? 'fading' : 'playing'}
      onClick={handleDismiss}
      className={`fixed inset-0 z-[60] flex items-center justify-center bg-[var(--bg)] px-6 transition-all duration-[350ms] ease-out ${
        fadingOut ? 'opacity-0 scale-[1.015] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <div className="w-full max-w-md flex flex-col items-center text-center select-none">
        {/* Animated Spreadsheet-to-Signal Brand Stage */}
        <div className="animate-dh-sheet-enter relative flex items-center justify-center mb-8">
          <div
            aria-hidden="true"
            className="animate-dh-aura-expand absolute inset-0 rounded-[28px] border border-[var(--primary)]/25"
          />
          <div className="relative w-36 h-36 sm:w-40 sm:h-40 rounded-[26px] border border-[var(--border)] bg-[var(--surface)] shadow-sm flex items-center justify-center overflow-hidden">
            {/* Subtle structural grid lines inside tile */}
            <div
              aria-hidden="true"
              className="absolute inset-0 opacity-45"
              style={{
                backgroundImage:
                  'linear-gradient(to right, var(--border) 1px, transparent 1px), linear-gradient(to bottom, var(--border) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            />

            {/* Animated SVG: spreadsheet rows aligning + health waveform tracing */}
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 96 96"
              fill="none"
              aria-hidden="true"
              className="relative w-24 h-24"
            >
              <defs>
                <linearGradient id={sheetBgId} x1="12" y1="12" x2="84" y2="84" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#0F1F21" />
                  <stop offset="100%" stopColor="#1E3A8A" />
                </linearGradient>
                <linearGradient id={pulseGradId} x1="20" y1="58" x2="76" y2="34" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#60A5FA" />
                </linearGradient>
              </defs>

              {/* Sheet Card Frame */}
              <rect
                x="10"
                y="10"
                width="76"
                height="76"
                rx="18"
                fill={`url(#${sheetBgId})`}
                stroke="#334155"
                strokeWidth="1.5"
              />

              {/* Inner Spreadsheet Grid */}
              <rect
                x="22"
                y="22"
                width="52"
                height="52"
                rx="7"
                stroke="#FFFFFF"
                strokeOpacity="0.28"
                strokeWidth="1.6"
              />
              <line x1="22" y1="39" x2="74" y2="39" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1.4" />
              <line x1="39" y1="22" x2="39" y2="74" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1.4" />

              {/* Row 1: Cell blocks gently aligning into column slots */}
              <g
                className="animate-dh-row-align"
                style={{ '--row-offset-x': '-14px', '--row-mid-x': '2px', animationDelay: '80ms' } as CSSProperties}
              >
                <rect x="25.5" y="25.5" width="10" height="10" rx="2.2" fill="#34D399" fillOpacity="0.82" />
                <rect x="43" y="28" width="13" height="5" rx="2" fill="#FFFFFF" fillOpacity="0.45" />
                <rect x="59" y="28" width="11" height="5" rx="2" fill="#60A5FA" fillOpacity="0.65" />
              </g>

              {/* Row 2 */}
              <g
                className="animate-dh-row-align"
                style={{ '--row-offset-x': '16px', '--row-mid-x': '-2px', animationDelay: '160ms' } as CSSProperties}
              >
                <rect x="25.5" y="44" width="10" height="5" rx="2" fill="#FFFFFF" fillOpacity="0.42" />
                <rect
                  x="43"
                  y="44"
                  width="15"
                  height="5"
                  rx="2"
                  fill="#34D399"
                  fillOpacity="0.55"
                  className="animate-dh-cell-verify"
                  style={{ animationDelay: '220ms' }}
                />
                <rect x="61" y="44" width="9" height="5" rx="2" fill="#FFFFFF" fillOpacity="0.32" />
              </g>

              {/* Row 3 */}
              <g
                className="animate-dh-row-align"
                style={{ '--row-offset-x': '-10px', '--row-mid-x': '1px', animationDelay: '240ms' } as CSSProperties}
              >
                <rect x="25.5" y="62" width="10" height="5" rx="2" fill="#FFFFFF" fillOpacity="0.38" />
                <rect x="43" y="62" width="11" height="5" rx="2" fill="#FFFFFF" fillOpacity="0.32" />
                <rect
                  x="57"
                  y="62"
                  width="13"
                  height="5"
                  rx="2"
                  fill="#60A5FA"
                  fillOpacity="0.68"
                  className="animate-dh-cell-verify"
                  style={{ animationDelay: '300ms' }}
                />
              </g>

              {/* Smooth Health Signal Trace across the aligned cells */}
              <path
                d="M23 56.5H34.5L42.2 38L52.8 64L61.5 47.5H73"
                stroke={`url(#${pulseGradId})`}
                strokeWidth="5.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="animate-dh-pulse-trace"
              />
            </svg>
          </div>
        </div>

        {/* Wordmark reveal */}
        <h1 className="animate-dh-wordmark-rise text-3xl sm:text-4xl font-extrabold tracking-tight text-[var(--text)]">
          Data <span className="text-[var(--primary)]">Health</span>
          <span className="text-[var(--accent-red)]">.</span>
        </h1>

        {/* Expanding 3-tone brand hairline */}
        <div className="animate-dh-hairline-expand mt-4 h-[3px] w-44 rounded-full overflow-hidden flex">
          <div className="flex-1 bg-[var(--primary)]" />
          <div className="flex-1 bg-[var(--accent-blue)]" />
          <div className="w-7 bg-[var(--accent-red)]" />
        </div>

        <p className="animate-dh-subtitle-rise mt-3.5 text-xs sm:text-sm font-medium text-[var(--muted)]">
          Audited spreadsheet clarity
        </p>
      </div>
    </div>
  );
}
