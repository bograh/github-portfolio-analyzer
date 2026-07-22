import type { PortfolioItem } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { TechPill } from './tech-pill';

export interface PortfolioCardProps {
  item: PortfolioItem;
  onRemove: () => void;
}

export function PortfolioCard({ item, onRemove }: PortfolioCardProps) {
  return (
    <div className="group relative rounded-xl border border-border bg-surface p-5 transition-colors hover:border-muted/30">
      <button
        onClick={onRemove}
        className="absolute right-3 top-3 rounded-lg p-1 text-muted opacity-0 transition-opacity hover:bg-border hover:text-danger group-hover:opacity-100"
        title="Remove from portfolio"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z" />
        </svg>
      </button>

      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <a
            href={`https://github.com/${item.repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium truncate hover:text-accent transition-colors"
          >
            {item.repo.name}
          </a>
          <p className="text-xs text-muted">{item.repo.fullName}</p>
        </div>
        <ScoreRing score={item.compositeScore} size="sm" />
      </div>

      {item.summary && (
        <p className="mb-3 text-sm text-muted line-clamp-3">{item.summary}</p>
      )}

      {item.resumeBullet && (
        <p className="mb-3 rounded-lg bg-surface/50 px-3 py-2 text-sm italic text-fg border border-border">
          {item.resumeBullet}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {item.techStack.map((t) => (
          <TechPill key={t} name={t} />
        ))}
      </div>
    </div>
  );
}
