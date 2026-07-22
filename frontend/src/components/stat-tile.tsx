export interface StatTileProps {
  icon: string;
  label: string;
  value: string | number;
  trend?: 'up' | 'down';
}

export function StatTile({ icon, label, value, trend }: StatTileProps) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-lg">{icon}</span>
        <span className="text-sm text-muted">{label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {trend && (
          <span className={trend === 'up' ? 'text-success text-xs' : 'text-danger text-xs'}>
            {trend === 'up' ? '\u2191' : '\u2193'}
          </span>
        )}
      </div>
    </div>
  );
}
