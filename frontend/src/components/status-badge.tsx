const STATUS_COLORS: Record<string, string> = {
  queued: 'bg-muted',
  pass1_started: 'bg-info',
  pass1_complete: 'bg-info',
  pass2_started: 'bg-warning',
  pass2_complete: 'bg-success',
  failed: 'bg-danger',
  cancelled: 'bg-muted',
};

export interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const dot = STATUS_COLORS[status] ?? 'bg-muted';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} />
      {status.replace(/_/g, ' ')}
    </span>
  );
}
