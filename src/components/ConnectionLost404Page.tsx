import { ArrowLeft, Compass, FolderOpen, RefreshCw, ShieldCheck, WifiOff } from 'lucide-react';

interface ConnectionLost404PageProps {
  mode: 'connection_lost' | 'not_found' | 'forbidden_403';
  requestedPath?: string;
  hasWorkbook: boolean;
  workbookName?: string;
  rowCount?: number;
  checkingConnection?: boolean;
  lastCheckedAt?: string | null;
  connectionNote?: string | null;
  onRetryConnection: () => void;
  onContinueOffline?: () => void;
  onReturnHome: () => void;
  onOpenWorkspace: () => void;
}

export function ConnectionLost404Page({
  mode,
  requestedPath,
  hasWorkbook,
  workbookName,
  rowCount = 0,
  checkingConnection = false,
  lastCheckedAt,
  connectionNote,
  onRetryConnection,
  onContinueOffline,
  onReturnHome,
  onOpenWorkspace,
}: ConnectionLost404PageProps) {
  const isOfflineMode = mode === 'connection_lost';
  const isForbidden = mode === 'forbidden_403';

  return (
    <section
      aria-labelledby="status-404-heading"
      className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-16"
    >
      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[var(--muted)]">
              <span className="font-semibold text-[var(--accent-red)]">{isForbidden ? '403' : isOfflineMode ? 'NET' : '404'}</span>
              <span aria-hidden="true">·</span>
              <span>{isForbidden ? 'Forbidden access' : isOfflineMode ? 'Connection lost' : 'Page not found'}</span>
              {requestedPath && !isOfflineMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[320px]">{requestedPath}</span>
                </>
              )}
              {lastCheckedAt && isOfflineMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Last checked {lastCheckedAt}</span>
                </>
              )}
            </div>

            <h1
              id="status-404-heading"
              className="text-2xl sm:text-4xl font-bold tracking-tight text-[var(--text)] text-balance leading-tight"
            >
              {isForbidden
                ? '403 Forbidden — User ID in URL does not match your account.'
                : isOfflineMode
                  ? 'Connection lost — we cannot reach the server right now.'
                  : 'We could not find that spreadsheet page or route.'}
            </h1>

            <p className="text-sm sm:text-base text-[var(--muted)] leading-relaxed max-w-xl">
              {isForbidden
                ? 'The user ID or account reference in the URL was modified or mismatched. For security and database protection, direct access is strictly blocked.'
                : isOfflineMode
                  ? 'Your internet connection or server link dropped. Cloud sign-in, chart naming lookups, and AI explanations are paused until your connection comes back.'
                  : 'The link you opened does not match any active view in Data Health, or the URL parameter was mistyped.'}
            </p>

            {hasWorkbook && workbookName && (
              <div className="rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1 text-xs">
                  <div className="font-bold text-[var(--text)]">
                    Local spreadsheet copy stays safe ({rowCount.toLocaleString()} rows)
                  </div>
                  <p className="text-[var(--muted)] leading-relaxed">
                    <span className="font-mono text-[var(--text)]">{workbookName}</span> remains locked in browser memory. Nothing has been lost, and spreadsheet cleaning, charts, Excel export, and PDF generation still work locally offline.
                  </p>
                </div>
              </div>
            )}

            {connectionNote && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-[10px] border border-[var(--error)]/40 bg-[var(--error-bg)] px-4 py-3 text-xs text-[var(--error)] font-medium"
              >
                {connectionNote}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            {isOfflineMode ? (
              <>
                <button
                  type="button"
                  onClick={onRetryConnection}
                  disabled={checkingConnection}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${checkingConnection ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {checkingConnection ? 'Checking connection…' : 'Retry connection'}
                </button>

                {onContinueOffline && (
                  <button
                    type="button"
                    onClick={onContinueOffline}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm font-semibold hover:border-[var(--accent-blue)] transition-colors whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                    {hasWorkbook ? 'Continue offline in workspace' : 'Work offline with a file'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onReturnHome}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium text-[var(--muted)] hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Return to Home
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[8px] bg-[var(--primary)] text-[var(--on-primary)] text-sm font-semibold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  Return to Home
                </button>

                <button
                  type="button"
                  onClick={onOpenWorkspace}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] text-sm font-semibold hover:border-[var(--accent-blue)] transition-colors whitespace-nowrap shrink-0"
                >
                  <Compass className="w-4 h-4 text-[var(--accent-blue)]" aria-hidden="true" />
                  {hasWorkbook ? 'Resume open workbook' : 'Open spreadsheet workspace'}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-[10px] border border-[var(--border)] bg-[var(--surface-subtle)] p-6 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs text-[var(--muted)] font-mono">
              <span>{isOfflineMode ? 'Network Status' : 'Route Diagnostics'}</span>
              <span className="inline-flex items-center gap-1.5 text-[var(--accent-red)] font-semibold">
                <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                {isOfflineMode ? 'Disconnected' : 'HTTP 404'}
              </span>
            </div>

            {/* Domain-native clean technical diagram: disconnected telemetry link vs preserved local sheet */}
            <svg
              viewBox="0 0 360 156"
              role="img"
              aria-label={isOfflineMode ? 'Diagram showing lost server link while local spreadsheet remains safe' : 'Diagram showing unknown route fallback'}
              className="w-full h-auto rounded-[8px] border border-[var(--border)] bg-[var(--surface)]"
            >
              {/* Subtle spreadsheet grid lines */}
              <line x1="20" y1="36" x2="156" y2="36" stroke="var(--border)" strokeWidth="1" />
              <line x1="20" y1="62" x2="156" y2="62" stroke="var(--border)" strokeWidth="1" />
              <line x1="20" y1="88" x2="156" y2="88" stroke="var(--border)" strokeWidth="1" />
              <line x1="20" y1="114" x2="156" y2="114" stroke="var(--border)" strokeWidth="1" />
              <rect x="20" y="22" width="136" height="108" rx="6" fill="none" stroke="var(--primary)" strokeWidth="1.5" />
              <rect x="20" y="22" width="136" height="14" rx="4" fill="var(--primary)" fillOpacity="0.16" />
              <text x="30" y="32" fontSize="8" fontFamily="IBM Plex Mono, monospace" fill="var(--primary)" fontWeight="600">
                LOCAL COPY SAFE
              </text>
              <line x1="32" y1="49" x2="108" y2="49" stroke="var(--text)" strokeOpacity="0.45" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="32" y1="75" x2="132" y2="75" stroke="var(--text)" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />
              <line x1="32" y1="101" x2="94" y2="101" stroke="var(--text)" strokeOpacity="0.3" strokeWidth="2.5" strokeLinecap="round" />

              {/* Severed signal bridge */}
              <line x1="164" y1="76" x2="202" y2="76" stroke="var(--accent-blue)" strokeWidth="2" strokeDasharray="4 4" />
              <line x1="234" y1="76" x2="270" y2="76" stroke="var(--accent-red)" strokeWidth="2" strokeDasharray="4 4" />
              <circle cx="218" cy="76" r="14" fill="var(--error-bg)" stroke="var(--accent-red)" strokeWidth="1.5" />
              <line x1="212" y1="70" x2="224" y2="82" stroke="var(--accent-red)" strokeWidth="2" strokeLinecap="round" />
              <line x1="224" y1="70" x2="212" y2="82" stroke="var(--accent-red)" strokeWidth="2" strokeLinecap="round" />

              {/* Cloud / Endpoint block */}
              <rect x="276" y="42" width="64" height="68" rx="8" fill="none" stroke="var(--accent-red)" strokeWidth="1.5" strokeDasharray="4 3" />
              <text x="308" y="72" textAnchor="middle" fontSize="14" fontFamily="IBM Plex Mono, monospace" fill="var(--accent-red)" fontWeight="700">
                404
              </text>
              <text x="308" y="90" textAnchor="middle" fontSize="7.5" fontFamily="IBM Plex Mono, monospace" fill="var(--muted)">
                {isOfflineMode ? 'NO SIGNAL' : 'NOT FOUND'}
              </text>
            </svg>
          </div>

          <div className="divide-y divide-[var(--border)] border-t border-[var(--border)] text-xs">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Offline spreadsheet cleaning & charts</span>
              <span className="font-mono font-semibold text-[var(--primary)]">Available</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Excel (.xlsx) & PDF report exports</span>
              <span className="font-mono font-semibold text-[var(--primary)]">Available</span>
            </div>
            <div className="pt-2.5 flex items-center justify-between gap-3">
              <span className="text-[var(--muted)]">Cloud sync & live web chart crawler</span>
              <span className="font-mono font-semibold text-[var(--accent-red)]">
                {isOfflineMode ? 'Waiting for link' : 'Check route'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
