import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

const AGE_KEY = 'datahealth-age-verified-v1';

export function AgeVerificationModal({ onVerified }: { onVerified: () => void }) {
  const [confirmed16, setConfirmed16] = useState(false);
  const [parentConsent, setParentConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = () => {
    if (!confirmed16) {
      setError('You must confirm that you are at least 16 years old (or have parental/guardian supervision) to use Data Health.');
      return;
    }
    try {
      localStorage.setItem(AGE_KEY, 'true');
    } catch {
      // ignore
    }
    onVerified();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md px-4">
      <div className="w-full max-w-lg rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-[12px] bg-[var(--accent-blue)]/15 border border-[var(--accent-blue)]/30 flex items-center justify-center text-[var(--accent-blue)] shrink-0">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-[var(--text)]">Age Verification &amp; Terms</h2>
            <p className="text-xs text-[var(--muted)]">Parental control &amp; compliance policy (Minimum age 16+)</p>
          </div>
        </div>

        <div className="space-y-3 text-xs text-[var(--text)] leading-relaxed bg-[var(--bg)] p-4 rounded-[10px] border border-[var(--border)]">
          <p>
            Welcome to <strong>Data Health</strong>. In compliance with data privacy regulations and parental control guidelines, users must be at least 16 years of age or have explicit parental/guardian supervision to analyze spreadsheets and generate business reports.
          </p>
          <p className="text-[var(--muted)]">
            We ensure all spreadsheet uploads remain strictly private, encrypted in your browser session sandbox, and automatically purged after 24 hours.
          </p>
        </div>

        <div className="space-y-3.5 text-xs">
          <label className="flex items-start gap-3.5 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={confirmed16}
              onChange={(e) => {
                setConfirmed16(e.target.checked);
                if (e.target.checked) setError(null);
              }}
              className="mt-1 accent-[var(--primary)] w-4 h-4 rounded shrink-0"
            />
            <span className="text-[var(--text)]">
              I confirm that I am at least 16 years of age, or that I am accessing this platform under parental/guardian supervision.
            </span>
          </label>

          <label className="flex items-start gap-3.5 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={parentConsent}
              onChange={(e) => setParentConsent(e.target.checked)}
              className="mt-1 accent-[var(--primary)] w-4 h-4 rounded shrink-0"
            />
            <span className="text-[var(--muted)]">
              I understand and accept the Data Health Terms of Use and Privacy Policy (optional marketing opt-in can be adjusted in settings).
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="text-xs font-semibold text-[var(--error)] bg-[var(--error-bg)] p-3 rounded-[8px]">
            {error}
          </p>
        )}

        <div className="pt-2 border-t border-[var(--border)] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleVerify}
            className="w-full sm:w-auto px-6 py-2.5 rounded-[9px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-bold hover:opacity-90 transition-opacity"
          >
            Agree &amp; Enter Data Health
          </button>
        </div>
      </div>
    </div>
  );
}
