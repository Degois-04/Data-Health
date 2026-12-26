import { useEffect, useState } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { BrandLogoIcon } from './BrandLogoIcon';

export function CustomLoader({ onFinished }: { onFinished: () => void }) {
  const [progress, setProgress] = useState(12);

  useEffect(() => {
    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setTimeout(onFinished, 200);
          return 100;
        }
        return prev + Math.floor(Math.random() * 22) + 12;
      });
    }, 110);
    return () => clearInterval(interval);
  }, [onFinished]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg)] px-4">
      <div className="w-full max-w-md rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-8 shadow-2xl text-center space-y-6">
        <div className="mx-auto w-16 h-16 rounded-[14px] flex items-center justify-center">
          <BrandLogoIcon className="w-14 h-14 drop-shadow-sm" />
        </div>

        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Audited Analytics &amp; Reporting</span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">Loading Data Health</h1>
          <p className="text-xs text-[var(--muted)]">
            Preparing secure spreadsheet engine, statistical models, and chart generator...
          </p>
        </div>

        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-[var(--surface-subtle)] overflow-hidden border border-[var(--border)]">
            <div
              className="h-full rounded-full bg-[var(--primary)] transition-all duration-200"
              style={{ width: `${Math.min(100, progress)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[var(--muted)]">
            <span>Secure sandbox ready</span>
            <span className="tabular-nums font-semibold text-[var(--text)]">{Math.min(100, progress)}%</span>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--muted)]">
          <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
          <span>Original file locked · Client-side encryption</span>
        </div>
      </div>
    </div>
  );
}
