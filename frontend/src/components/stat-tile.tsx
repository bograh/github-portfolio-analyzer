import type { ReactNode } from 'react';

export interface StatTileProps {
  icon: ReactNode;
  label: string;
  value: string | number;
  trend?: 'up' | 'down';
}

export function StatTile({ icon, label, value, trend }: StatTileProps) {
  return (
    <div className="rounded-2xl bg-surface p-5 shadow-sm dark:border dark:border-border dark:shadow-none">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
          {icon}
        </span>
        <span className="text-sm text-muted">{label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {trend && (
          <span className={trend === 'up' ? 'text-success text-xs' : 'text-danger text-xs'}>
            {trend === 'up' ? '↑' : '↓'}
          </span>
        )}
      </div>
    </div>
  );
}
