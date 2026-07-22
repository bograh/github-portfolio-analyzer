const COLORS = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
} as const;

export interface ProgressBarProps {
  value: number;
  label?: string;
  color?: keyof typeof COLORS;
}

export function ProgressBar({ value, label, color = 'success' }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));

  return (
    <div className="w-full">
      {(label !== undefined) && (
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-muted">{label}</span>
          <span className="tabular-nums text-fg">{pct}%</span>
        </div>
      )}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full transition-all duration-500 ${COLORS[color]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
