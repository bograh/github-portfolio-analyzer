import type { ReactNode } from 'react';

export interface PanelShellProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
  children: ReactNode;
}

export function PanelShell({
  title,
  subtitle,
  headerRight,
  loading,
  error,
  empty,
  emptyMessage = 'Nothing to show yet.',
  onRetry,
  children,
}: PanelShellProps) {
  return (
    <div className="flex flex-1 flex-col p-6 lg:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {headerRight && <div className="shrink-0">{headerRight}</div>}
      </div>

      {loading && (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
            <p className="text-sm text-muted">Loading...</p>
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-danger">{error}</p>
            {onRetry && (
              <button onClick={onRetry} className="rounded-lg bg-surface px-4 py-2 text-sm border border-border hover:bg-border transition-colors">
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !error && empty && (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-muted">{emptyMessage}</p>
        </div>
      )}

      {!loading && !error && !empty && children}
    </div>
  );
}
