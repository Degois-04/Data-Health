import { useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AdminSessionRecord,
  AuditEventRecord,
  DeletionRequestRecord,
  PlanTier,
  UserProfile,
  UserRole,
} from '../types/data';

interface AdminOversightPanelProps {
  users: UserProfile[];
  sessions: AdminSessionRecord[];
  auditEvents: AuditEventRecord[];
  deletionRequests: DeletionRequestRecord[];
  onRefresh: () => Promise<void>;
  onUpdateUser: (uid: string, patch: { role?: UserRole; plan?: PlanTier; planStatus?: 'active' | 'canceled' }) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onUpdateDeletionRequest: (requestId: string, status: 'pending' | 'completed') => Promise<void>;
  onDeleteDeletionRequest: (requestId: string) => Promise<void>;
}

type AdminSection = 'users' | 'sessions' | 'deletions' | 'events';

export function AdminOversightPanel({
  users,
  sessions,
  auditEvents,
  deletionRequests,
  onRefresh,
  onUpdateUser,
  onDeleteSession,
  onUpdateDeletionRequest,
  onDeleteDeletionRequest,
}: AdminOversightPanelProps) {
  const [section, setSection] = useState<AdminSection>('users');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const pendingDeletions = deletionRequests.filter((r) => r.status === 'pending').length;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-sm text-[var(--text)]">
          <Shield className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
          <span>Full User &amp; System Oversight</span>
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] font-semibold hover:border-[var(--accent-blue)] disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {/* Overview KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
        <div className="p-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
          <div className="text-[11px] text-[var(--muted)]">Users</div>
          <div className="text-base font-bold text-[var(--text)]">{users.length}</div>
        </div>
        <div className="p-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
          <div className="text-[11px] text-[var(--muted)]">Sessions</div>
          <div className="text-base font-bold text-[var(--accent-blue)]">{sessions.length}</div>
        </div>
        <div className="p-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
          <div className="text-[11px] text-[var(--muted)]">Audit events</div>
          <div className="text-base font-bold text-[var(--primary)]">{auditEvents.length}</div>
        </div>
        <div className="p-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)]">
          <div className="text-[11px] text-[var(--muted)]">Pending deletions</div>
          <div className={`text-base font-bold ${pendingDeletions > 0 ? 'text-[var(--warning)]' : 'text-[var(--text)]'}`}>
            {pendingDeletions}
          </div>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex flex-wrap gap-1.5">
        {[
          { id: 'users' as const, label: `Users (${users.length})`, icon: Users },
          { id: 'sessions' as const, label: `Files / Sessions (${sessions.length})`, icon: Database },
          { id: 'deletions' as const, label: `Deletion Queue (${deletionRequests.length})`, icon: Trash2 },
          { id: 'events' as const, label: `All Activity (${auditEvents.length})`, icon: Activity },
        ].map((t) => {
          const Icon = t.icon;
          const active = section === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSection(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border font-semibold whitespace-nowrap ${
                active
                  ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Users table */}
      {section === 'users' && (
        <div className="border border-[var(--border)] rounded-[8px] overflow-x-auto max-h-72 overflow-y-auto">
          {users.length === 0 ? (
            <p className="p-4 text-[var(--muted)]">No user records returned.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                <tr>
                  <th className="py-2 px-2.5">User</th>
                  <th className="py-2 px-2.5">Role</th>
                  <th className="py-2 px-2.5">Plan</th>
                  <th className="py-2 px-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td className="py-2 px-2.5 min-w-[160px]">
                      <div className="font-semibold text-[var(--text)] truncate">{u.displayName}</div>
                      <div className="text-[11px] text-[var(--muted)] truncate">{u.email}</div>
                    </td>
                    <td className="py-2 px-2.5">
                      <select
                        aria-label={`Role for ${u.email}`}
                        disabled={busyId === u.uid}
                        value={u.role}
                        onChange={async (e) => {
                          setBusyId(u.uid);
                          await onUpdateUser(u.uid, { role: e.target.value as UserRole });
                          setBusyId(null);
                        }}
                        className="px-2 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                      >
                        <option value="user">user</option>
                        <option value="analyst">analyst</option>
                        <option value="admin">admin</option>
                      </select>
                    </td>
                    <td className="py-2 px-2.5">
                      <select
                        aria-label={`Plan for ${u.email}`}
                        disabled={busyId === u.uid}
                        value={u.plan}
                        onChange={async (e) => {
                          setBusyId(u.uid);
                          await onUpdateUser(u.uid, { plan: e.target.value as PlanTier });
                          setBusyId(null);
                        }}
                        className="px-2 py-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)]"
                      >
                        <option value="free">free</option>
                        <option value="starter">starter</option>
                        <option value="medium">medium</option>
                        <option value="master">master</option>
                      </select>
                    </td>
                    <td className="py-2 px-2.5">
                      <button
                        type="button"
                        disabled={busyId === u.uid}
                        onClick={async () => {
                          setBusyId(u.uid);
                          await onUpdateUser(u.uid, {
                            planStatus: u.planStatus === 'active' ? 'canceled' : 'active',
                          });
                          setBusyId(null);
                        }}
                        className={`px-2 py-1 rounded-[6px] border font-semibold ${
                          u.planStatus === 'active'
                            ? 'border-[var(--primary)]/50 text-[var(--primary)]'
                            : 'border-[var(--warning)]/50 text-[var(--warning)]'
                        }`}
                      >
                        {u.planStatus}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Sessions table */}
      {section === 'sessions' && (
        <div className="border border-[var(--border)] rounded-[8px] overflow-x-auto max-h-72 overflow-y-auto">
          {sessions.length === 0 ? (
            <p className="p-4 text-[var(--muted)]">No active spreadsheet sessions found.</p>
          ) : (
            <table className="w-full text-left border-collapse tabular-nums">
              <thead className="sticky top-0 bg-[var(--surface-subtle)] border-b border-[var(--border)] text-[var(--muted)]">
                <tr>
                  <th className="py-2 px-2.5">File</th>
                  <th className="py-2 px-2.5 text-right">Rows</th>
                  <th className="py-2 px-2.5 text-right">Score</th>
                  <th className="py-2 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]/60">
                {sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2 px-2.5 min-w-[160px]">
                      <div className="font-semibold text-[var(--text)] truncate max-w-[200px]" title={s.fileName}>
                        {s.fileName}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--muted)] truncate">
                        owner: {s.ownerId.slice(0, 10)}…
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono">{s.cleanRows}/{s.inputRows}</td>
                    <td className="py-2 px-2.5 text-right font-mono text-[var(--primary)]">{s.healthScore}</td>
                    <td className="py-2 px-2.5 text-right">
                      <button
                        type="button"
                        disabled={busyId === s.id}
                        onClick={async () => {
                          setBusyId(s.id);
                          await onDeleteSession(s.id);
                          setBusyId(null);
                        }}
                        className="text-[var(--error)] hover:underline font-semibold"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Deletion Requests */}
      {section === 'deletions' && (
        <div className="border border-[var(--border)] rounded-[8px] divide-y divide-[var(--border)] max-h-72 overflow-y-auto">
          {deletionRequests.length === 0 ? (
            <p className="p-4 text-[var(--muted)]">No data deletion requests queued.</p>
          ) : (
            deletionRequests.map((r) => (
              <div key={r.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text)] truncate">{r.email}</div>
                  <div className="text-[11px] text-[var(--muted)]">{r.reason || 'Full account removal'}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {r.status === 'pending' ? (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={async () => {
                        setBusyId(r.id);
                        await onUpdateDeletionRequest(r.id, 'completed');
                        setBusyId(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[var(--primary)] text-[var(--on-primary)] font-semibold"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Complete
                    </button>
                  ) : (
                    <span className="text-[var(--primary)] font-semibold">completed</span>
                  )}
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={async () => {
                      setBusyId(r.id);
                      await onDeleteDeletionRequest(r.id);
                      setBusyId(null);
                    }}
                    className="text-[var(--error)] hover:underline font-semibold"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* All Activity */}
      {section === 'events' && (
        <div className="border border-[var(--border)] rounded-[8px] divide-y divide-[var(--border)] max-h-72 overflow-y-auto">
          {auditEvents.length === 0 ? (
            <p className="p-4 text-[var(--muted)]">No activity events recorded yet.</p>
          ) : (
            auditEvents.map((ev) => (
              <div key={ev.id} className="p-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold text-[var(--text)] truncate">
                    {ev.eventType.replace(/_/g, ' ')} · <span className="font-normal text-[var(--muted)]">{ev.actorEmail}</span>
                  </div>
                  <div className="text-[var(--muted)] break-words">{ev.summary}</div>
                </div>
                <span className="text-[11px] font-mono text-[var(--muted)] shrink-0 tabular-nums">
                  {new Date(ev.createdAt).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
