import React, { useState } from 'react';
import { CheckCircle2, Copy, Headphones, Mail, Send } from 'lucide-react';
import { BUSINESS_DETAILS } from '../utils/plans';
import { ModalShell } from './Modals';

interface SupportModalProps {
  onClose: () => void;
  onOpenLiveTranslate?: () => void;
}

export function SupportModal({ onClose, onOpenLiveTranslate }: SupportModalProps) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [question, setQuestion] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(BUSINESS_DETAILS.supportEmail);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim().includes('@') || question.trim().length < 6) {
      setError('Please enter a valid email address and a brief question (at least 6 characters).');
      return;
    }
    setError(null);
    setSubmitted(true);
  };

  return (
    <ModalShell title="Customer Support" onClose={onClose} maxWidth="max-w-lg">
      <div className="space-y-4 text-xs">
        <div className="p-3.5 rounded-[8px] border border-[var(--accent-blue)]/40 bg-[var(--accent-blue-soft)] flex items-start gap-3">
          <Headphones className="w-5 h-5 text-[var(--accent-blue)] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-bold text-[var(--text)]">Questions about your spreadsheet, charts, or export?</div>
            <p className="text-[var(--muted)] leading-relaxed">
              Send us a question below or email our support inbox. Never paste sensitive passwords, card numbers, or private spreadsheet rows.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
          <div className="inline-flex items-center gap-2 font-mono text-[var(--text)]">
            <Mail className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
            <span>{BUSINESS_DETAILS.supportEmail}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyEmail}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[var(--border)] font-semibold hover:border-[var(--accent-blue)]"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            {copied ? 'Copied' : 'Copy email'}
          </button>
        </div>

        {onOpenLiveTranslate && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenLiveTranslate();
            }}
            className="w-full py-2 px-3 rounded-[8px] border border-[var(--accent-blue)] text-[var(--accent-blue)] font-semibold hover:bg-[var(--accent-blue-soft)] transition-colors"
          >
            Open Live Speech Translation
          </button>
        )}

        {submitted ? (
          <div className="p-4 rounded-[8px] border border-[var(--primary)] bg-[var(--surface-subtle)] flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-bold text-[var(--text)]">Question prepared</div>
              <p className="text-[var(--muted)] leading-relaxed">
                This preview environment does not send outbound email yet. You can copy your email to{' '}
                <strong className="text-[var(--text)]">{BUSINESS_DETAILS.supportEmail}</strong> for follow-up.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="flex flex-col gap-2">
              <span className="font-medium text-[var(--text)]">Your name (optional)</span>
              <input
                type="text"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Morgan"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="font-medium text-[var(--text)]">Email address</span>
              <input
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
              />
            </label>
            <label className="flex flex-col gap-2">
              <span className="font-medium text-[var(--text)]">How can we help?</span>
              <textarea
                rows={3}
                required
                maxLength={800}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about Excel charts, PDF recommendations, or cleaning rules..."
                className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
              />
            </label>
            {error && <p className="text-[var(--error)] font-medium">{error}</p>}
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-[8px] bg-[var(--accent-blue)] text-white font-semibold hover:opacity-90"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Send question
            </button>
          </form>
        )}

        <div className="pt-2 border-t border-[var(--border)] space-y-1.5 text-[var(--muted)]">
          <div className="font-semibold text-[var(--text)]">Quick answers</div>
          <p>• <strong className="text-[var(--text)]">Why are IDs protected as text?</strong> So leading zeros (like 00101) are never stripped during export.</p>
          <p>• <strong className="text-[var(--text)]">Where are my Excel graphs?</strong> Open the Dashboard tab inside the downloaded .xlsx file—your saved charts appear right there alongside clean summaries.</p>
        </div>
      </div>
    </ModalShell>
  );
}
