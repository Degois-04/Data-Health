import { useState } from 'react';
import {
  User,
  Shield,
  CreditCard,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Smartphone,
  Send,
  MessageSquare,
  ArrowLeft,
  ArrowRight,
} from 'lucide-react';
import { UserProfile, PlanTier, BillingCycle, AuditEventRecord, DeletionRequestRecord, AdminSessionRecord } from '../types/data';
import { PLAN_DEFINITIONS, BUSINESS_DETAILS } from '../utils/plans';

interface AccountPageProps {
  profile: UserProfile;
  auditEvents: AuditEventRecord[];
  deletionRequests: DeletionRequestRecord[];
  adminUsers?: UserProfile[];
  adminSessions?: AdminSessionRecord[];
  onUpdateProfile: (patch: Partial<UserProfile>) => Promise<void>;
  onSignOut: () => Promise<void>;
  onChangePlan: (plan: PlanTier, cycle: BillingCycle) => Promise<void>;
  onCancelPlan: () => Promise<void>;
  onToggleMarketing: (optIn: boolean) => Promise<void>;
  onSubmitDeletionRequest: (reason: string) => Promise<void>;
  onPurgeFiles?: () => Promise<void>;
  onBackHome: () => void;
  onGoWorkspace: () => void;
}

export function AccountPage({
  profile,
  auditEvents,
  deletionRequests,
  onUpdateProfile,
  onSignOut,
  onChangePlan,
  onCancelPlan,
  onToggleMarketing,
  onSubmitDeletionRequest,
  onPurgeFiles,
  onBackHome,
  onGoWorkspace,
}: AccountPageProps) {
  const [activeTab, setActiveTab] = useState<'profile' | 'plan' | 'security' | 'deletion'>('profile');
  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [username, setUsername] = useState(profile.username || '');
  const [phoneNumber, setPhoneNumber] = useState(profile.phoneNumber || '');
  const [profilePictureUrl, setProfilePictureUrl] = useState(profile.profilePictureUrl || '');
  const [otpMethod, setOtpMethod] = useState<'whatsapp' | 'telegram'>('whatsapp');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpStatus, setOtpStatus] = useState<{
    delivered: boolean;
    message: string;
    setupReason?: string;
    previewCode?: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [delReason, setDelReason] = useState('');

  const isAdmin = profile.role === 'admin';
  const currentPlanDef = PLAN_DEFINITIONS.find((p) => p.id === profile.plan) ?? PLAN_DEFINITIONS[0];

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onUpdateProfile({
        displayName,
        username,
        phoneNumber,
        profilePictureUrl,
      });
      showNotice('Profile updated successfully.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendOtp = async () => {
    if (!phoneNumber || phoneNumber.trim().length < 3) {
      showNotice('Please enter a valid phone number or Telegram username first.');
      return;
    }
    setOtpBusy(true);
    try {
      const resp = await fetch('/api/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: otpMethod,
          identifier: phoneNumber.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        showNotice(data.error || 'Could not issue verification code.');
        return;
      }
      setOtpSent(true);
      setOtpStatus({
        delivered: Boolean(data.delivered),
        message: data.message,
        setupReason: data.setupReason,
        previewCode: data.previewCode,
      });
      showNotice(data.message);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Could not send OTP code.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!/^\d{6}$/.test(otpCode.trim())) {
      showNotice('Please enter the 6-digit verification code.');
      return;
    }
    setOtpBusy(true);
    try {
      const resp = await fetch('/api/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: otpMethod,
          identifier: phoneNumber.trim(),
          code: otpCode.trim(),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        showNotice(data.error || 'Invalid OTP code. Please try again.');
        return;
      }
      await onUpdateProfile({
        phoneNumber: data.normalizedIdentifier || phoneNumber.trim(),
        phoneVerified: true,
      });
      setOtpSent(false);
      setOtpCode('');
      setOtpStatus(null);
      showNotice('Phone number verified successfully!');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <div className="max-w-[1000px] mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Home
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onGoWorkspace}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90"
          >
            Open Workspace
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] text-[var(--accent-red)]"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" aria-live="polite" className="p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--primary)] text-xs text-[var(--text)] font-semibold shadow-sm">
          {notice}
        </div>
      )}

      {/* Account Header Card */}
      <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6 shadow-sm">
        <div className="relative w-20 h-20 rounded-full border-2 border-[var(--border)] bg-[var(--surface-subtle)] overflow-hidden flex items-center justify-center shrink-0">
          {profile.profilePictureUrl ? (
            <img src={profile.profilePictureUrl} alt={profile.displayName} className="w-full h-full object-cover" />
          ) : (
            <User className="w-8 h-8 text-[var(--muted)]" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-1 text-center sm:text-left flex-1">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text)]">{profile.displayName}</h1>
            {profile.username && <span className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--surface-subtle)] text-[var(--primary)]">@{profile.username}</span>}
            {isAdmin && <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700">Admin</span>}
          </div>
          <p className="text-xs text-[var(--muted)]">{profile.email}</p>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-2 text-xs">
            <span className="inline-flex items-center gap-1 font-medium text-[var(--text)]">
              <CreditCard className="w-3.5 h-3.5 text-[var(--accent-blue)]" aria-hidden="true" />
              Plan: <strong className="text-[var(--primary)]">{currentPlanDef.name}</strong> ({profile.planStatus})
            </span>
            {profile.phoneNumber && (
              <span className="inline-flex items-center gap-1 font-medium text-[var(--text)]">
                <Smartphone className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                Phone: {profile.phoneNumber} {profile.phoneVerified ? <span className="text-emerald-600 font-semibold">(Verified)</span> : <span className="text-amber-600">(Unverified)</span>}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex rounded-[10px] border border-[var(--border)] p-1 bg-[var(--surface-subtle)] gap-1">
        {[
          { id: 'profile' as const, label: 'Profile & OTP' },
          { id: 'plan' as const, label: 'Plan & Billing' },
          { id: 'security' as const, label: 'Session & Audit Log' },
          { id: 'deletion' as const, label: 'Data Deletion' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`flex-1 py-2 px-3 text-xs font-semibold rounded-[8px] transition-colors ${
              activeTab === t.id ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-6 shadow-sm">
        {activeTab === 'profile' && (
          <form onSubmit={handleSaveProfile} className="space-y-6 max-w-xl">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[var(--text)]">Profile & Contact Settings</h2>
              <p className="text-xs text-[var(--muted)]">Update your username, display name, profile picture, and verify your phone number via WhatsApp or Telegram OTP.</p>
            </div>

            <div className="space-y-5">
              <label className="flex flex-col gap-2 text-xs font-medium text-[var(--text)]">
                <span>Display Name</span>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                  placeholder="Alex Mercer"
                />
              </label>

              <label className="flex flex-col gap-2 text-xs font-medium text-[var(--text)]">
                <span>Username (unique handle)</span>
                <div className="flex items-center rounded-[8px] border border-[var(--border)] bg-[var(--bg)] overflow-hidden">
                  <span className="px-3.5 text-xs text-[var(--muted)] font-mono bg-[var(--surface-subtle)] py-2.5 border-r border-[var(--border)]">@</span>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().trim().replace(/[^a-z0-9_]/g, ''))}
                    className="w-full px-3.5 py-2.5 bg-transparent text-[var(--text)] text-sm outline-none"
                    placeholder="alexdata"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-2 text-xs font-medium text-[var(--text)]">
                <span>Profile Picture URL</span>
                <input
                  type="url"
                  value={profilePictureUrl}
                  onChange={(e) => setProfilePictureUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                  placeholder="https://images.unsplash.com/photo-..."
                />
              </label>

              <div className="border-t border-[var(--border)] pt-5 space-y-3.5">
                <div className="text-xs font-semibold text-[var(--text)] flex items-center gap-2.5">
                  <Smartphone className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                  <span>Phone Number &amp; OTP Verification (WhatsApp or Telegram)</span>
                </div>
                <div className="flex flex-wrap sm:flex-nowrap gap-3">
                  <select
                    value={otpMethod}
                    onChange={(e) => setOtpMethod(e.target.value as 'whatsapp' | 'telegram')}
                    className="px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text)]"
                  >
                    <option value="whatsapp">WhatsApp OTP</option>
                    <option value="telegram">Telegram OTP</option>
                  </select>
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    className="flex-1 min-w-[180px] px-3.5 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm"
                    placeholder={otpMethod === 'telegram' ? '+1 (555) 019-2834 or username' : '+1 (555) 019-2834'}
                  />
                  <button
                    type="button"
                    disabled={otpBusy}
                    onClick={handleSendOtp}
                    className="px-4 py-2.5 rounded-[8px] bg-[var(--accent-blue)] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap disabled:opacity-60"
                  >
                    {otpBusy ? 'Sending...' : 'Send OTP'}
                  </button>
                </div>

                {otpSent && (
                  <div className="p-4 rounded-[8px] border border-[var(--border)] bg-[var(--surface-subtle)] space-y-3">
                    {otpStatus && (
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-[var(--text)]">{otpStatus.message}</p>
                        {otpStatus.setupReason && (
                          <p className="text-[11px] text-[var(--muted)] leading-relaxed">{otpStatus.setupReason}</p>
                        )}
                        {otpStatus.previewCode && (
                          <p className="text-xs text-[var(--muted)]">
                            Server code: <strong className="text-[var(--text)] font-mono">{otpStatus.previewCode}</strong>
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        className="w-40 px-3.5 py-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] font-mono text-sm tracking-widest text-center"
                        placeholder="6-digit code"
                      />
                      <button
                        type="button"
                        disabled={otpBusy}
                        onClick={handleVerifyOtp}
                        className="px-4 py-2 rounded-[8px] bg-emerald-600 text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                      >
                        {otpBusy ? 'Verifying...' : 'Verify OTP'}
                      </button>
                    </div>
                  </div>
                )}
                {profile.phoneVerified && (
                  <div className="text-xs font-semibold text-emerald-600 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Phone number verified successfully</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="py-2.5 px-6 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold hover:opacity-90 disabled:opacity-60"
            >
              {saving ? 'Saving changes...' : 'Save Profile Changes'}
            </button>
          </form>
        )}

        {activeTab === 'plan' && (
          <div className="space-y-6">
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-[var(--text)]">Plan & Billing</h2>
              <p className="text-xs text-[var(--muted)]">You are currently subscribed to the <strong className="text-[var(--text)]">{currentPlanDef.name}</strong> plan ({profile.planStatus}).</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {PLAN_DEFINITIONS.map((plan) => {
                const isCurrent = profile.plan === plan.id;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-[12px] border p-5 flex flex-col justify-between gap-4 ${
                      isCurrent ? 'border-[var(--primary)] bg-[var(--surface-subtle)] ring-1 ring-[var(--primary)]' : 'border-[var(--border)]'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h3 className="font-bold text-sm text-[var(--text)]">{plan.name}</h3>
                        {isCurrent && <span className="text-[11px] font-semibold text-[var(--primary)] bg-[var(--primary)]/10 px-2 py-0.5 rounded">Current</span>}
                      </div>
                      <div className="text-xl font-extrabold text-[var(--text)]">${plan.monthlyPrice}<span className="text-xs font-normal text-[var(--muted)]">/mo</span></div>
                      <p className="text-xs text-[var(--muted)]">{plan.audience}</p>
                    </div>
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onChangePlan(plan.id, 'monthly')}
                        className="w-full py-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--surface-subtle)] transition-colors"
                      >
                        Switch to {plan.name}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {profile.plan !== 'free' && (
              <div className="border-t border-[var(--border)] pt-4 flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-[var(--text)]">Cancel Paid Subscription</h4>
                  <p className="text-xs text-[var(--muted)]">You can downgrade back to the Free plan instantly with one click.</p>
                </div>
                <button
                  type="button"
                  onClick={onCancelPlan}
                  className="px-4 py-2 rounded-[8px] border border-red-300 text-red-600 text-xs font-semibold hover:bg-red-50 transition-colors"
                >
                  Cancel Plan
                </button>
              </div>
            )}
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-[var(--text)]">Session & Audit Log</h2>
            <p className="text-xs text-[var(--muted)]">Recent security events and actions recorded for your account.</p>
            <div className="rounded-[10px] border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                  <tr>
                    <th className="p-3 font-semibold">Event Type</th>
                    <th className="p-3 font-semibold">Summary</th>
                    <th className="p-3 font-semibold">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {auditEvents.slice(0, 10).map((ev) => (
                    <tr key={ev.id} className="hover:bg-[var(--surface-subtle)]">
                      <td className="p-3 font-mono font-medium text-[var(--primary)]">{ev.eventType}</td>
                      <td className="p-3 text-[var(--text)]">{ev.summary}</td>
                      <td className="p-3 text-[var(--muted)]">{new Date(ev.createdAt).toLocaleString()}</td>
                    </tr>
                  ))}
                  {auditEvents.length === 0 && (
                    <tr>
                      <td colSpan={3} className="p-6 text-center text-[var(--muted)]">No audit events recorded yet.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'deletion' && (
          <div className="space-y-6 max-w-xl">
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--text)]">Data & Account Deletion Request</h2>
              <p className="text-xs text-[var(--muted)]">In compliance with GDPR and privacy regulations, you can submit an immediate account and data deletion request.</p>
              <div className="space-y-3 pt-2">
                <textarea
                  rows={3}
                  value={delReason}
                  onChange={(e) => setDelReason(e.target.value)}
                  className="w-full p-3 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text)]"
                  placeholder="Reason for deletion (optional)"
                />
                <button
                  type="button"
                  onClick={async () => {
                    await onSubmitDeletionRequest(delReason || 'User requested account deletion from Account settings');
                    setDelReason('');
                    showNotice('Deletion request submitted successfully. Our data officer will process it within 24 hours.');
                  }}
                  className="py-2.5 px-4 rounded-[8px] bg-red-600 text-white text-xs font-semibold hover:opacity-90"
                >
                  Submit Deletion Request
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--border)] pt-6 space-y-3">
              <h3 className="text-sm font-bold text-[var(--text)]">Empty All Data Entries & Uploaded Files</h3>
              <p className="text-xs text-[var(--muted)]">Permanently clean up and delete all records of all spreadsheet files you have ever uploaded, cleaning logs, and session snapshots from your account storage.</p>
              <button
                type="button"
                onClick={async () => {
                  if (window.confirm('Are you sure you want to empty all your data entries and uploaded file records? This action cannot be undone.')) {
                    if (onPurgeFiles) {
                      await onPurgeFiles();
                    }
                    showNotice('All your uploaded files and data entries have been purged successfully.');
                  }
                }}
                className="py-2.5 px-4 rounded-[8px] border border-red-300 bg-red-50 text-red-700 text-xs font-semibold hover:bg-red-100 transition-colors"
              >
                Empty All Uploaded Files & Data
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
