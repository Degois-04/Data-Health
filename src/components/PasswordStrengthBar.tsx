import { Check, Circle, ShieldAlert, ShieldCheck } from 'lucide-react';
import { evaluatePasswordStrength, PasswordStrengthLevel } from '../utils/passwordStrength';

interface PasswordStrengthBarProps {
  password: string;
}

const LEVEL_STYLES: Record<
  PasswordStrengthLevel,
  {
    widthClass: string;
    barColorClass: string;
    textColorClass: string;
    glowClass: string;
  }
> = {
  none: {
    widthClass: 'w-0',
    barColorClass: 'bg-transparent',
    textColorClass: 'text-[var(--muted)]',
    glowClass: '',
  },
  very_weak: {
    widthClass: 'w-1/5',
    barColorClass: 'bg-red-600 dark:bg-red-500',
    textColorClass: 'text-red-600 dark:text-red-400',
    glowClass: 'shadow-[0_0_8px_rgba(220,38,38,0.35)]',
  },
  weak: {
    widthClass: 'w-2/5',
    barColorClass: 'bg-orange-500 dark:bg-orange-400',
    textColorClass: 'text-orange-600 dark:text-orange-400',
    glowClass: 'shadow-[0_0_8px_rgba(234,88,12,0.3)]',
  },
  medium: {
    widthClass: 'w-3/5',
    barColorClass: 'bg-amber-500 dark:bg-amber-400',
    textColorClass: 'text-amber-600 dark:text-amber-400',
    glowClass: 'shadow-[0_0_8px_rgba(217,119,6,0.3)]',
  },
  good: {
    widthClass: 'w-4/5',
    barColorClass: 'bg-blue-600 dark:bg-blue-400',
    textColorClass: 'text-blue-600 dark:text-blue-400',
    glowClass: 'shadow-[0_0_10px_rgba(37,99,235,0.35)]',
  },
  excellent: {
    widthClass: 'w-full',
    barColorClass: 'bg-emerald-600 dark:bg-emerald-400',
    textColorClass: 'text-emerald-600 dark:text-emerald-400',
    glowClass: 'shadow-[0_0_12px_rgba(5,150,105,0.45)]',
  },
};

export function PasswordStrengthBar({ password }: PasswordStrengthBarProps) {
  const result = evaluatePasswordStrength(password);
  const style = LEVEL_STYLES[result.level];

  const requirements = [
    { key: 'length', met: result.checks.minLength, label: '8+ characters' },
    { key: 'case', met: result.checks.hasLowerAndUpper, label: 'Upper & lowercase' },
    { key: 'number', met: result.checks.hasNumber, label: 'Number (0-9)' },
    { key: 'symbol', met: result.checks.hasSymbol, label: 'Symbol (!@#$)' },
  ];

  return (
    <div
      data-testid="password-strength-meter"
      data-strength-level={result.level}
      className="pt-0.5 space-y-1.5"
      aria-live="polite"
    >
      {/* Continuous spring-animated bar with 5-tier checkpoint notches */}
      <div
        role="progressbar"
        aria-label="Password strength"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={result.percent}
        aria-valuetext={result.label || 'Empty'}
        className="relative h-2.5 w-full rounded-full bg-[var(--surface-subtle)] border border-[var(--border)] overflow-hidden"
      >
        <div
          className={`relative h-full rounded-full transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${style.widthClass} ${style.barColorClass} ${style.glowClass} overflow-hidden`}
        >
          {result.score >= 4 && (
            <div
              key={result.level}
              aria-hidden="true"
              className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent animate-strength-shimmer"
            />
          )}
        </div>
        {/* 5-tier segment dividers */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-5">
          <div className="border-r-2 border-[var(--surface)]/80" />
          <div className="border-r-2 border-[var(--surface)]/80" />
          <div className="border-r-2 border-[var(--surface)]/80" />
          <div className="border-r-2 border-[var(--surface)]/80" />
          <div />
        </div>
      </div>

      {/* Animated level status row */}
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-[var(--muted)] font-medium">Password strength</span>
        <span
          key={result.level}
          data-testid="password-strength-label"
          className={`inline-flex items-center gap-1 font-bold animate-strength-pop ${style.textColorClass}`}
        >
          {result.score >= 4 ? (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : result.score >= 1 ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : null}
          <span>{result.label || 'Type a password'}</span>
        </span>
      </div>

      {/* Live criteria indicators */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
        {requirements.map((req) => (
          <div
            key={req.key}
            className={`inline-flex items-center gap-1.5 transition-colors duration-300 ${
              req.met ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[var(--muted)]'
            }`}
          >
            {req.met ? (
              <Check className="w-3 h-3 shrink-0 transition-transform duration-300 scale-110" aria-hidden="true" />
            ) : (
              <Circle className="w-2.5 h-2.5 shrink-0 opacity-50" aria-hidden="true" />
            )}
            <span>{req.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
