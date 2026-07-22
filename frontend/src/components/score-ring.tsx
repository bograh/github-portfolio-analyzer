export interface ScoreRingProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

const SIZE_MAP = {
  sm: { dim: 40, stroke: 3, fontSize: 11 },
  md: { dim: 64, stroke: 4, fontSize: 16 },
  lg: { dim: 96, stroke: 5, fontSize: 24 },
} as const;

export function ScoreRing({ score, size = 'md', label }: ScoreRingProps) {
  const { dim, stroke, fontSize } = SIZE_MAP[size];
  const r = (dim - stroke * 2) / 2;
  const circumference = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score));
  const offset = circumference * (1 - pct);
  const display = Math.round(pct * 100);

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <div className="relative inline-flex">
        <svg width={dim} height={dim} className="-rotate-90">
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-border"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-accent transition-all duration-700"
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center font-semibold tabular-nums text-fg"
          style={{ fontSize }}
        >
          {display}
        </span>
      </div>
      {label && <span className="text-xs text-muted">{label}</span>}
    </div>
  );
}
