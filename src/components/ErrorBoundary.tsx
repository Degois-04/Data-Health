import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected display error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6 bg-[var(--bg)] text-[var(--text)]">
          <div className="max-w-lg w-full rounded-[12px] border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4">
            <div className="flex items-center gap-3 text-[var(--error)]">
              <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-bold">Something interrupted this view</h1>
            </div>
            <p className="text-sm text-[var(--muted)] leading-relaxed break-words">
              Your original file and any saved local changes are still safe. You can reload this view without losing your workspace draft.
            </p>
            <p className="text-xs font-mono p-3 rounded-[8px] bg-[var(--surface-subtle)] border border-[var(--border)] text-[var(--muted)] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[8px] text-sm font-semibold bg-[var(--primary)] text-[var(--on-primary)] hover:opacity-90 transition-opacity"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload safely
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
