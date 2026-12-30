import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cookie,
  LogOut,
  Shield,
  Trash2,
  X,
  Globe,
  Share2,
  Send,
  Mail,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react';
import {
  AdminSessionRecord,
  AuditEventRecord,
  BillingCycle,
  DeletionRequestRecord,
  PlanTier,
  UserProfile,
  UserRole,
} from '../types/data';
import { BUSINESS_DETAILS, PLAN_DEFINITIONS } from '../utils/plans';
import { AdminOversightPanel } from './AdminOversightPanel';
import { PasswordStrengthBar } from './PasswordStrengthBar';
import { PhoneCountryInput } from './PhoneCountryInput';

interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}

export function ModalShell({ title, onClose, children, maxWidth = 'max-w-xl' }: ModalShellProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`w-full ${maxWidth} max-h-[90dvh] flex flex-col rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border)] shrink-0">
          <h2 className="text-base font-bold truncate pr-4">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-flex items-center justify-center w-8 h-8 rounded-[8px] hover:bg-[var(--surface-subtle)] text-[var(--muted)] hover:text-[var(--text)] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 space-y-4 text-sm">{children}</div>
      </div>
    </div>
  );
}

interface SocialAuthDetails {
  mode: 'signin' | 'signup';
  displayName?: string;
  username?: string;
}

interface AuthModalProps {
  onClose: () => void;
  onGoogleSignIn: (ageConfirmed: boolean, marketingOptIn: boolean) => Promise<void>;
  onFacebookSignIn?: (ageConfirmed: boolean, marketingOptIn: boolean) => Promise<void>;
  onEmailAuth: (
    mode: 'signin' | 'signup',
    email: string,
    password: string,
    displayName: string,
    username: string,
    ageConfirmed: boolean,
    marketingOptIn: boolean,
  ) => Promise<void>;
  onSocialAuth?: (
    provider: 'telegram',
    identifier: string,
    ageConfirmed: boolean,
    marketingOptIn: boolean,
    details?: SocialAuthDetails,
  ) => Promise<void>;
}

interface OtpSendResponse {
  ok?: boolean;
  delivered?: boolean;
  providerName?: string;
  normalizedIdentifier?: string;
  message?: string;
  setupReason?: string;
  previewCode?: string;
  botUsername?: string;
  deepLinkUrl?: string;
  issueCode?: string;
  error?: string;
}

interface TelegramStatusInfo {
  configured: boolean;
  tokenValid: boolean;
  botUsername?: string;
  error?: string;
}

export function AuthModal({ onClose, onGoogleSignIn, onFacebookSignIn, onEmailAuth, onSocialAuth }: AuthModalProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Social / OTP sub-modal state
  const [activeSocial, setActiveSocial] = useState<'telegram' | null>(null);
  const [tgInputMode, setTgInputMode] = useState<'phone' | 'username'>('phone');
  const [phoneCountryIso, setPhoneCountryIso] = useState('CM');
  const [socialPhone, setSocialPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpStatus, setOtpStatus] = useState<{
    delivered: boolean;
    message: string;
    setupReason?: string;
    previewCode?: string;
    normalizedIdentifier?: string;
    botUsername?: string;
    deepLinkUrl?: string;
    issueCode?: string;
  } | null>(null);
  const [tgBotStatus, setTgBotStatus] = useState<TelegramStatusInfo | null>(null);

  const handleGoogle = async () => {
    setError(null);
    if (!ageConfirmed) {
      setError('Please confirm you are 16+ (or have parental consent) before continuing.');
      return;
    }
    setLoading(true);
    try {
      await onGoogleSignIn(ageConfirmed, marketingOptIn);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Google sign-in could not be completed.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !ageConfirmed) {
      setError('Please confirm you are 16+ (or have parental consent) to create an account.');
      return;
    }
    if (password.length < 8) {
      setError('Use a password with at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      await onEmailAuth(mode, email, password, displayName, username, ageConfirmed, marketingOptIn);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setError(
          'Email/Password sign-in is not yet enabled in Firebase Console. Please use Google Sign-In, or enable Email/Password in Firebase Console.',
        );
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSocialClick = async (provider: 'facebook' | 'telegram') => {
    setError(null);
    if (!ageConfirmed) {
      setError('Please confirm you are 16+ (or have parental consent) before continuing.');
      return;
    }
    if (provider === 'telegram') {
      setActiveSocial('telegram');
      setOtpSent(false);
      setOtpCode('');
      setOtpStatus(null);
      fetch('/api/auth/otp/status')
        .then((r) => (r.ok ? r.json() : null))
        .then((info) => {
          if (info) setTgBotStatus(info as TelegramStatusInfo);
        })
        .catch(() => undefined);
      return;
    }
    // Facebook direct social sign-in
    setLoading(true);
    try {
      if (onFacebookSignIn) {
        await onFacebookSignIn(ageConfirmed, marketingOptIn);
        onClose();
      } else {
        setError('Facebook Login is not configured yet. Please enable Facebook in Meta for Developers and Firebase Console.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Facebook sign-in failed.';
      if (msg.includes('operation-not-allowed')) {
        setError('Facebook Login is not enabled in Firebase Console yet. Enable it under Authentication → Sign-in method → Facebook.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    if (activeSocial !== 'telegram') return;
    setError(null);
    if (mode === 'signup') {
      if (!displayName.trim()) {
        setError('Please enter your full name before requesting a sign-up code.');
        return;
      }
      if (!username.trim() || username.trim().length < 3) {
        setError('Please choose a username (at least 3 letters or numbers).');
        return;
      }
    }
    if (!socialPhone.trim() || socialPhone.trim().length < 3) {
      setError('Enter your Telegram phone number or Telegram username.');
      return;
    }

    setLoading(true);
    try {
      const resp = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: activeSocial,
          identifier: socialPhone.trim(),
        }),
      });
      const data = (await resp.json()) as OtpSendResponse;
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Could not issue OTP verification code.');
        return;
      }
      setOtpSent(true);
      setOtpStatus({
        delivered: Boolean(data.delivered),
        message: data.message || 'Verification code issued.',
        setupReason: data.setupReason,
        previewCode: data.previewCode,
        normalizedIdentifier: data.normalizedIdentifier,
        botUsername: data.botUsername,
        deepLinkUrl: data.deepLinkUrl,
        issueCode: data.issueCode,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error sending OTP code.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeSocial !== 'telegram') return;
    setError(null);

    if (mode === 'signup') {
      if (!displayName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!username.trim() || username.trim().length < 3) {
        setError('Please enter a username (at least 3 letters or numbers).');
        return;
      }
    }
    if (!socialPhone.trim()) {
      setError('Please enter your phone number or username.');
      return;
    }
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setError('Please enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    try {
      const verifyResp = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: activeSocial,
          identifier: socialPhone.trim(),
          code: otpCode.trim(),
        }),
      });
      const verifyData = (await verifyResp.json()) as { ok?: boolean; error?: string; normalizedIdentifier?: string };
      if (!verifyResp.ok || !verifyData.ok) {
        setError(verifyData.error || 'Verification failed. Please double-check the 6-digit code.');
        return;
      }

      if (onSocialAuth) {
        await onSocialAuth(
          activeSocial,
          verifyData.normalizedIdentifier || socialPhone.trim(),
          ageConfirmed,
          marketingOptIn,
          {
            mode,
            displayName: displayName.trim() || undefined,
            username: username.trim() || undefined,
          },
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalShell title={mode === 'signin' ? 'Sign in to Data Health' : 'Create your account'} onClose={onClose} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex rounded-[8px] border border-[var(--border)] p-1 bg-[var(--surface-subtle)] gap-1">
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-[6px] ${
              mode === 'signin' ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--muted)]'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(null); }}
            className={`flex-1 py-1.5 text-xs font-semibold rounded-[6px] ${
              mode === 'signup' ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--muted)]'
            }`}
          >
            Sign up
          </button>
        </div>

        {/* Consent Checkboxes */}
        <div className="space-y-2.5 text-xs text-[var(--muted)] bg-[var(--surface-subtle)] p-3.5 rounded-[8px] border border-[var(--border)]">
          <label className="flex items-start gap-3 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={ageConfirmed}
              onChange={(e) => setAgeConfirmed(e.target.checked)}
              className="mt-1 accent-[var(--primary)] shrink-0"
            />
            <span>I confirm I am at least 16 years old, or I have verified parent/guardian consent.</span>
          </label>
          <label className="flex items-start gap-3 cursor-pointer leading-relaxed">
            <input
              type="checkbox"
              checked={marketingOptIn}
              onChange={(e) => setMarketingOptIn(e.target.checked)}
              className="mt-1 accent-[var(--primary)] shrink-0"
            />
            <span>Optional: Send product update emails.</span>
          </label>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-[8px] border border-[var(--error)] bg-[var(--error-bg)] text-[var(--error)] text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {activeSocial === 'telegram' ? (
          <form onSubmit={handleVerifyOtpSubmit} className="space-y-4 p-4 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)]">
            <h3 className="text-xs font-bold text-[var(--text)] capitalize">
              {mode === 'signup' ? 'Sign up' : 'Sign in'} with Telegram OTP
            </h3>

            {mode === 'signup' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <label className="flex flex-col gap-2 text-xs">
                  <span className="font-medium text-[var(--text)]">Full name</span>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                    placeholder="Alex Morgan"
                  />
                </label>
                <label className="flex flex-col gap-2 text-xs">
                  <span className="font-medium text-[var(--text)]">Username</span>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().trim().replace(/[^a-z0-9_]/g, ''))}
                    className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm font-mono"
                    placeholder="alexmorgan"
                  />
                </label>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--text)]">
                  {tgInputMode === 'phone' ? 'Phone number' : 'Telegram username'}
                </span>
                <div className="inline-flex rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      if (tgInputMode !== 'phone') {
                        setTgInputMode('phone');
                        if (socialPhone && !socialPhone.startsWith('+')) setSocialPhone('');
                      }
                    }}
                    className={`px-2 py-0.5 rounded-[4px] font-semibold transition-colors ${
                      tgInputMode === 'phone'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    Phone
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (tgInputMode !== 'username') {
                        setTgInputMode('username');
                        if (socialPhone.startsWith('+')) setSocialPhone('');
                      }
                    }}
                    className={`px-2 py-0.5 rounded-[4px] font-semibold transition-colors ${
                      tgInputMode === 'username'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'text-[var(--muted)] hover:text-[var(--text)]'
                    }`}
                  >
                    @username
                  </button>
                </div>
              </div>

              {tgInputMode === 'phone' ? (
                <PhoneCountryInput
                  value={socialPhone}
                  onChange={setSocialPhone}
                  countryIso={phoneCountryIso}
                  onCountryChange={setPhoneCountryIso}
                  dropdownDirection="up"
                  required
                />
              ) : (
                <div className="flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] overflow-hidden">
                  <span className="px-3 py-2 text-xs font-mono text-[var(--muted)] bg-[var(--surface-subtle)] border-r border-[var(--border)]">
                    @
                  </span>
                  <input
                    type="text"
                    required
                    value={socialPhone.replace(/^@+/, '')}
                    onChange={(e) => setSocialPhone(`@${e.target.value.replace(/^@+/, '').replace(/\s+/g, '')}`)}
                    className="flex-1 min-w-0 px-3.5 py-2 bg-transparent text-[var(--text)] text-sm font-mono outline-none"
                    placeholder="your_username"
                  />
                </div>
              )}
            </div>

            {tgBotStatus?.tokenValid && tgBotStatus.botUsername && !otpSent && (
              <div className="p-2.5 rounded-[8px] border border-sky-200 dark:border-sky-900 bg-sky-50/70 dark:bg-sky-950/30 text-[11px] text-[var(--text)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  First time? Send <strong>/start</strong> to <strong>@{tgBotStatus.botUsername}</strong> first.
                </span>
                <a
                  href={`https://t.me/${tgBotStatus.botUsername}${socialPhone.trim() ? `?start=${encodeURIComponent(socialPhone.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64))}` : ''}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-sky-600 text-white font-semibold hover:opacity-90 shrink-0"
                >
                  <span>Open Bot</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              </div>
            )}

            {tgBotStatus && !tgBotStatus.tokenValid && tgBotStatus.error && !otpSent && (
              <div className="p-2.5 rounded-[8px] border border-amber-300 dark:border-amber-800 bg-[var(--warning-bg)] text-[11px] text-[var(--text)] leading-relaxed">
                {tgBotStatus.error}
              </div>
            )}

            {!otpSent ? (
              <button
                type="button"
                disabled={loading}
                onClick={handleSendOtp}
                className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--accent-blue)] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
              >
                {loading ? 'Sending code...' : 'Send 6-digit OTP Code'}
              </button>
            ) : (
              <div className="space-y-3">
                {otpStatus && (
                  <div
                    className={`p-3 rounded-[8px] border text-xs space-y-1.5 leading-relaxed ${
                      otpStatus.delivered
                        ? 'border-[var(--primary)] bg-[var(--surface)] text-[var(--text)]'
                        : 'border-amber-400/70 bg-[var(--warning-bg)] text-[var(--text)]'
                    }`}
                  >
                    <p className="font-semibold">{otpStatus.message}</p>
                    {otpStatus.setupReason && (
                      <p className="text-[11px] text-[var(--muted)]">{otpStatus.setupReason}</p>
                    )}
                    {!otpStatus.delivered && (otpStatus.deepLinkUrl || otpStatus.botUsername) && (
                      <a
                        href={otpStatus.deepLinkUrl || `https://t.me/${otpStatus.botUsername}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 mt-1 rounded-[6px] bg-sky-600 text-white text-[11px] font-semibold hover:opacity-90"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                        <span>
                          Open {otpStatus.botUsername ? `@${otpStatus.botUsername}` : 'Bot'} on Telegram
                        </span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    {otpStatus.previewCode && (
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px]">
                          Server code: <strong className="font-mono text-sm text-[var(--text)]">{otpStatus.previewCode}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => setOtpCode(otpStatus.previewCode || '')}
                          className="px-2.5 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[11px] font-semibold hover:border-[var(--primary)]"
                        >
                          Use code
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <label className="flex flex-col gap-2 text-xs">
                  <span className="font-medium text-[var(--text)]">6-digit verification code</span>
                  <input
                    type="text"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-center font-mono tracking-widest text-base"
                    placeholder="6-digit code"
                  />
                </label>
                <div className="flex items-center gap-2.5">
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                  >
                    {loading ? 'Verifying...' : 'Verify & Continue'}
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleSendOtp}
                    className="py-2.5 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] disabled:opacity-60"
                  >
                    Resend
                  </button>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => { setActiveSocial(null); setOtpSent(false); setOtpCode(''); setOtpStatus(null); setError(null); }}
              className="w-full text-center text-xs text-[var(--muted)] underline pt-1"
            >
              Back to all sign-in options
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleGoogle}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text)] transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"/>
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.2v3.15C3.17 21.32 7.23 24 12 24z"/>
                <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.2C.44 8.1 0 9.81 0 12s.44 3.9 1.2 5.42l4.08-3.15z"/>
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.23 0 3.17 2.68 1.2 6.58l4.08 3.15c.95-2.83 3.6-4.98 6.72-4.98z"/>
              </svg>
              <span>Continue with Google</span>
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSocialClick('facebook')}
                disabled={loading}
                className="py-2.5 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-semibold text-[var(--text)] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <svg className="w-3.5 h-3.5 shrink-0 text-[#1877F2]" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                </svg>
                <span>Facebook</span>
              </button>
              <button
                type="button"
                onClick={() => handleSocialClick('telegram')}
                disabled={loading}
                className="py-2.5 px-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)] text-xs font-semibold text-sky-600 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
                <span>Telegram OTP</span>
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[var(--muted)] py-1">
              <div className="flex-1 h-px bg-[var(--border)]" />
              <span>or with email</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <form onSubmit={handleEmail} className="space-y-3.5">
              {mode === 'signup' && (
                <>
                  <label className="flex flex-col gap-2 text-xs">
                    <span className="font-medium text-[var(--text)]">Full name</span>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                      placeholder="Alex Morgan"
                    />
                  </label>
                  <label className="flex flex-col gap-2 text-xs">
                    <span className="font-medium text-[var(--text)]">Username</span>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().trim().replace(/[^a-z0-9_]/g, ''))}
                      className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm font-mono"
                      placeholder="alexmorgan"
                    />
                  </label>
                </>
              )}
              <label className="flex flex-col gap-2 text-xs">
                <span className="font-medium text-[var(--text)]">Email address</span>
                <input
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                  placeholder="you@example.com"
                />
              </label>
              <div className="space-y-2 text-xs">
                <label className="flex flex-col gap-2">
                  <span className="font-medium text-[var(--text)]">Password (at least 8 characters)</span>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-3.5 pr-10 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                      placeholder="At least 8 characters"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-[6px] text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-subtle)] transition-colors"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                    </button>
                  </div>
                </label>
                {mode === 'signup' && <PasswordStrengthBar password={password} />}
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 disabled:opacity-60 min-h-[40px]"
              >
                {loading ? 'Working...' : mode === 'signin' ? 'Sign in with email' : 'Create free account'}
              </button>
            </form>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

interface AccountModalProps {
  profile: UserProfile;
  auditEvents: AuditEventRecord[];
  deletionRequests: DeletionRequestRecord[];
  adminUsers?: UserProfile[];
  adminSessions?: AdminSessionRecord[];
  onClose: () => void;
  onSignOut: () => Promise<void>;
  onChangePlan: (plan: PlanTier, cycle: BillingCycle) => Promise<void>;
  onCancelPlan: () => Promise<void>;
  onToggleMarketing: (optIn: boolean) => Promise<void>;
  onSubmitDeletionRequest: (reason: string) => Promise<void>;
  onRefreshAdminData: () => Promise<void>;
  onAdminUpdateUser?: (uid: string, patch: { role?: UserRole; plan?: PlanTier; planStatus?: 'active' | 'canceled' }) => Promise<void>;
  onAdminDeleteSession?: (sessionId: string) => Promise<void>;
  onAdminUpdateDeletionRequest?: (requestId: string, status: 'pending' | 'completed') => Promise<void>;
  onAdminDeleteDeletionRequest?: (requestId: string) => Promise<void>;
}

export function AccountModal({
  profile,
  auditEvents,
  deletionRequests,
  adminUsers = [],
  adminSessions = [],
  onClose,
  onSignOut,
  onChangePlan,
  onCancelPlan,
  onToggleMarketing,
  onSubmitDeletionRequest,
  onRefreshAdminData,
  onAdminUpdateUser,
  onAdminDeleteSession,
  onAdminUpdateDeletionRequest,
  onAdminDeleteDeletionRequest,
}: AccountModalProps) {
  const isAdmin = profile.role === 'admin';
  const [tab, setTab] = useState<'plan' | 'privacy' | 'security' | 'oversight'>('plan');
  const [delReason, setDelReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const currentPlanDef = PLAN_DEFINITIONS.find((p) => p.id === profile.plan) ?? PLAN_DEFINITIONS[0];

  const tabs: { id: 'plan' | 'privacy' | 'security' | 'oversight'; label: string }[] = [
    { id: 'plan', label: 'Plan & Billing' },
    { id: 'privacy', label: 'Data & Deletion' },
    { id: 'security', label: 'Session Log' },
    ...(isAdmin ? [{ id: 'oversight' as const, label: 'Admin Console' }] : []),
  ];

  return (
    <ModalShell title="Account, Plan & Compliance" onClose={onClose} maxWidth="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div className="min-w-0">
          <div className="font-bold text-[var(--text)] truncate">{profile.displayName}</div>
          <div className="text-xs text-[var(--muted)] truncate">
            {profile.email}
            {isAdmin ? (
              <>
                {' '}· Role: <span className="font-semibold text-[var(--accent-blue)]">admin</span>
              </>
            ) : null}{' '}
            · Plan: {currentPlanDef.name} ({profile.planStatus})
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await onSignOut();
            onClose();
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[var(--border)] text-xs font-semibold hover:bg-[var(--surface-subtle)] shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          Sign out
        </button>
      </div>

      <div className="flex flex-wrap gap-1 p-1 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              if (t.id === 'security' || t.id === 'privacy' || t.id === 'oversight') {
                onRefreshAdminData().catch(() => undefined);
              }
            }}
            className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-[6px] whitespace-nowrap ${
              tab === t.id ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="flex items-center gap-2 p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--primary)] text-xs text-[var(--text)]">
          <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {tab === 'plan' && (
        <div className="space-y-4">
          <div className="p-4 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] space-y-2 text-xs">
            <div className="font-semibold text-[var(--text)]">
              Current tier: {currentPlanDef.name} (${profile.billingCycle === 'monthly' ? currentPlanDef.monthlyPrice : currentPlanDef.annualPrice}/mo)
            </div>
            <p className="text-[var(--muted)]">
              Easy cancellation: downgrade to Free or cancel anytime with one click—no phone calls, no waiting periods.
            </p>
            {profile.plan !== 'free' && (
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await onCancelPlan();
                  setNotice('Plan downgraded to Free immediately. No further billing.');
                  setBusy(false);
                }}
                className="px-3 py-1.5 rounded-[8px] border border-[var(--error)] text-[var(--error)] text-xs font-semibold hover:bg-[var(--error-bg)]"
              >
                Cancel paid plan (switch to Free)
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PLAN_DEFINITIONS.map((p) => (
              <div key={p.id} className="p-3 rounded-[8px] border border-[var(--border)] space-y-2 text-xs">
                <div className="flex items-center justify-between font-bold">
                  <span>{p.name}</span>
                  <span className="tabular-nums">${p.monthlyPrice}/mo</span>
                </div>
                <p className="text-[var(--muted)]">{p.maxRows} · {p.maxFileMb > 0 ? `${p.maxFileMb} MB` : 'Unlimited'}</p>
                <button
                  type="button"
                  disabled={busy || profile.plan === p.id}
                  onClick={async () => {
                    setBusy(true);
                    await onChangePlan(p.id, profile.billingCycle);
                    setNotice(`Switched to the ${p.name} plan (preview mode, duplicate-click protected).`);
                    setBusy(false);
                  }}
                  className="w-full py-1.5 rounded-[6px] border border-[var(--border)] hover:border-[var(--primary)] font-semibold disabled:opacity-50"
                >
                  {profile.plan === p.id ? 'Active' : `Switch to ${p.name}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="space-y-4 text-xs">
          <div className="p-4 rounded-[8px] border border-[var(--border)] space-y-3">
            <h3 className="font-bold text-[var(--text)]">Email Preferences & Unsubscribe</h3>
            <label className="flex items-start gap-3 cursor-pointer text-[var(--muted)] leading-relaxed">
              <input
                type="checkbox"
                checked={profile.marketingOptIn}
                onChange={async (e) => {
                  await onToggleMarketing(e.target.checked);
                  setNotice(e.target.checked ? 'Opted in to product updates.' : 'Unsubscribed from all product emails.');
                }}
                className="mt-0.5 accent-[var(--primary)] shrink-0"
              />
              <span>Receive occasional product updates (one-click unsubscribe anytime)</span>
            </label>
          </div>

          <div className="p-4 rounded-[8px] border border-[var(--border)] space-y-3.5">
            <h3 className="font-bold text-[var(--text)] flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-[var(--error)]" aria-hidden="true" />
              Request Complete Data Deletion (GDPR / CCPA)
            </h3>
            <p className="text-[var(--muted)]">
              Submit a formal request to delete your account profile, saved recipes, and logs. Uploaded spreadsheets already auto-expire after 24 hours.
            </p>
            <textarea
              rows={2}
              maxLength={400}
              value={delReason}
              onChange={(e) => setDelReason(e.target.value)}
              placeholder="Optional note (e.g., closing account)"
              className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onSubmitDeletionRequest(delReason);
                setDelReason('');
                setNotice('Deletion request recorded and tracked in your compliance log.');
                setBusy(false);
              }}
              className="px-4 py-2 rounded-[8px] border border-[var(--error)] text-[var(--error)] font-semibold hover:bg-[var(--error-bg)]"
            >
              Submit data deletion request
            </button>

            {deletionRequests.length > 0 && (
              <div className="pt-2 space-y-1.5 border-t border-[var(--border)]">
                <div className="font-semibold text-[var(--text)]">Tracked Requests</div>
                {deletionRequests.map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-[var(--muted)]">
                    <span className="truncate pr-2">{r.email}: {r.reason || 'Full removal'}</span>
                    <span className="font-semibold text-[var(--warning)] shrink-0">{r.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'security' && (
        <div className="space-y-3 text-xs">
          <div className="flex items-center gap-2 text-[var(--muted)]">
            <Shield className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>Logs record actions only—never cell values, passwords, or API keys.</span>
          </div>
          {auditEvents.length === 0 ? (
            <p className="text-[var(--muted)] py-4">No activity events recorded yet.</p>
          ) : (
            <div className="border border-[var(--border)] rounded-[8px] divide-y divide-[var(--border)] max-h-64 overflow-y-auto">
              {auditEvents.map((ev) => (
                <div key={ev.id} className="p-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text)] truncate">{ev.eventType.replace(/_/g, ' ')}</div>
                    <div className="text-[var(--muted)] break-words">{ev.summary}</div>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--muted)] shrink-0 tabular-nums">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      {tab === 'oversight' && isAdmin && onAdminUpdateUser && onAdminDeleteSession && onAdminUpdateDeletionRequest && onAdminDeleteDeletionRequest && (
        <AdminOversightPanel
          users={adminUsers}
          sessions={adminSessions}
          auditEvents={auditEvents}
          deletionRequests={deletionRequests}
          onRefresh={onRefreshAdminData}
          onUpdateUser={onAdminUpdateUser}
          onDeleteSession={onAdminDeleteSession}
          onUpdateDeletionRequest={onAdminUpdateDeletionRequest}
          onDeleteDeletionRequest={onAdminDeleteDeletionRequest}
        />
      )}
    </ModalShell>
  );
}

interface LegalModalProps {
  initialTab: 'privacy' | 'terms' | 'refund' | 'cookies' | 'business';
  onClose: () => void;
}

export function LegalModal({ initialTab, onClose }: LegalModalProps) {
  const [tab, setTab] = useState(initialTab);
  const tabs = [
    { id: 'privacy' as const, label: 'Privacy Policy' },
    { id: 'terms' as const, label: 'Terms of Service' },
    { id: 'refund' as const, label: 'Refund Policy' },
    { id: 'cookies' as const, label: 'Cookie Policy' },
    { id: 'business' as const, label: 'Business & Licenses' },
  ];

  return (
    <ModalShell title="Policies & Compliance" onClose={onClose} maxWidth="max-w-2xl">
      <div className="flex flex-wrap gap-1 p-1 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-[6px] whitespace-nowrap ${
              tab === t.id ? 'bg-[var(--surface)] text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 text-xs leading-relaxed text-[var(--muted)]">
        {tab === 'privacy' && (
          <>
            <h3 className="text-sm font-bold text-[var(--text)]">Privacy Policy</h3>
            <p>We collect only the minimum information required to operate your account and spreadsheet workspace: your email address, display name, chosen plan tier, and optional communication preferences.</p>
            <p><strong className="text-[var(--text)]">24-hour file retention:</strong> Uploaded spreadsheets are processed safely in memory/local session storage and scheduled to expire after 24 hours. Use &ldquo;Delete now&rdquo; in the Workspace toolbar anytime for immediate removal.</p>
            <p><strong className="text-[var(--text)]">No cell contents in logs:</strong> Activity logs record actions and timestamps—never your spreadsheet cells or passwords.</p>
            <p><strong className="text-[var(--text)]">AI consent gate:</strong> No spreadsheet summary is sent unless you explicitly ask for smart suggestions.</p>
            <p><strong className="text-[var(--text)]">Age & children&apos;s data:</strong> Accounts are restricted to users aged 16+ or with verified parental consent.</p>
            <p><strong className="text-[var(--text)]">Deletion requests:</strong> Signed-in users can submit a data deletion request inside Account → Data & Deletion, or email {BUSINESS_DETAILS.privacyEmail}.</p>
          </>
        )}
        {tab === 'terms' && (
          <>
            <h3 className="text-sm font-bold text-[var(--text)]">Terms of Service</h3>
            <p>By using Data Health, you confirm you have permission to upload and process the spreadsheet files you provide. Do not upload malware, password-bypass files, or unlawful material.</p>
            <p><strong className="text-[var(--text)]">Helpful assistant:</strong> Data Health flags possible issues and applies only the edits you explicitly approve. Please verify final financial, tax, or official reports.</p>
            <p><strong className="text-[var(--text)]">No 20 MB cap:</strong> Large spreadsheets load safely inside your browser session while keeping a locked copy of your original file.</p>
          </>
        )}
        {tab === 'refund' && (
          <>
            <h3 className="text-sm font-bold text-[var(--text)]">Refund & Easy Cancellation Policy</h3>
            <p>We never lock you into hard-to-cancel subscriptions or hidden fees. You can downgrade to Free or cancel any paid plan in one click from Account → Plan & Billing.</p>
            <p><strong className="text-[var(--text)]">30-day refund window:</strong> Once live billing is enabled, any first-time paid plan charge may be refunded within 30 days by contacting {BUSINESS_DETAILS.supportEmail}.</p>
            <p><strong className="text-[var(--text)]">Double-charge protection:</strong> Checkout includes duplicate-click protection so rapid clicks or shaky Wi-Fi never create duplicate charges.</p>
          </>
        )}
        {tab === 'cookies' && (
          <>
            <h3 className="text-sm font-bold text-[var(--text)]">Cookie & Local Storage Policy</h3>
            <p><strong className="text-[var(--text)]">Essential storage only by default:</strong> We store your Light/Dark/System theme choice, cookie consent choice, and optional local draft snapshot so reloading or pressing Back does not wipe your work.</p>
            <p><strong className="text-[var(--text)]">Third-party SDK audit:</strong> Only Firebase Authentication/Firestore (for sign-in and saving recipes/logs) is loaded. No advertising trackers or cross-site marketing pixels are used.</p>
          </>
        )}
        {tab === 'business' && (
          <>
            <h3 className="text-sm font-bold text-[var(--text)]">Business Details & Open Licenses</h3>
            <p><strong className="text-[var(--text)]">Operator:</strong> {BUSINESS_DETAILS.legalName}</p>
            <p><strong className="text-[var(--text)]">Registration:</strong> {BUSINESS_DETAILS.registrationNumber}</p>
            <p><strong className="text-[var(--text)]">Address:</strong> {BUSINESS_DETAILS.address}</p>
            <p><strong className="text-[var(--text)]">Support:</strong> {BUSINESS_DETAILS.supportEmail}</p>
            <p><strong className="text-[var(--text)]">Typography:</strong> {BUSINESS_DETAILS.fontLicense}</p>
            <p><strong className="text-[var(--text)]">Icons:</strong> {BUSINESS_DETAILS.iconLicense}</p>
          </>
        )}
      </div>
    </ModalShell>
  );
}

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell title="Help & Core Data Rules" onClose={onClose}>
      <ol className="space-y-2.5 text-xs text-[var(--muted)] list-decimal list-inside leading-relaxed">
        <li><strong className="text-[var(--text)]">Original never edited:</strong> Read-only copy kept safely locked from the moment you upload.</li>
        <li><strong className="text-[var(--text)]">Zero unapproved edits:</strong> Even trimming extra spaces waits for your click on Apply.</li>
        <li><strong className="text-[var(--text)]">No lost data:</strong> Duplicate or empty rows move to Excluded Rows with the exact reason.</li>
        <li><strong className="text-[var(--text)]">No invented values:</strong> Blanks stay blank unless you choose a fill value; filled cells are highlighted and noted.</li>
        <li><strong className="text-[var(--text)]">Complete change log:</strong> Every edit logs sheet, row, column, old value, new value, rule, and time.</li>
        <li><strong className="text-[var(--text)]">Undo & Reset:</strong> Undo/redo any step or reset the entire dataset back to the untouched original.</li>
        <li><strong className="text-[var(--text)]">Leading zeros protected:</strong> IDs, phone numbers, and account codes stay text.</li>
        <li><strong className="text-[var(--text)]">Row reconciliation:</strong> Every step verifies Input rows = Clean rows + Excluded rows.</li>
      </ol>
      <p className="text-xs text-[var(--muted)] pt-2 border-t border-[var(--border)]">
        Keyboard tip: Use Tab / Shift+Tab to move across controls, Enter/Space to toggle approvals, and Esc to close dialogs.
      </p>
    </ModalShell>
  );
}

export function CookieBanner({
  onChoose,
}: {
  onChoose: (choice: 'essential' | 'all') => void;
}) {
  return (
    <div
      role="region"
      aria-label="Cookie preferences"
      className="fixed bottom-3 left-1/2 -translate-x-1/2 w-[min(94vw,760px)] z-40 rounded-[12px] border border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur-sm px-4 py-2.5 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Cookie className="w-4 h-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
          <p className="text-[var(--text)] leading-snug">
            Essential storage only to keep your theme and spreadsheet draft safe. No ad trackers.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChoose('essential')}
            className="px-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text)] font-semibold hover:border-[var(--primary)] whitespace-nowrap"
          >
            Essential only
          </button>
          <button
            type="button"
            onClick={() => onChoose('all')}
            className="px-3 py-1.5 rounded-[6px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold hover:opacity-90 whitespace-nowrap"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
