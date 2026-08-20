import type { PortfolioItem } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { TechPill } from './tech-pill';
import { XIcon } from './icons';

export interface PortfolioCardProps {
  item: PortfolioItem;
  onRemove: () => void;
}

export function PortfolioCard({ item, onRemove }: PortfolioCardProps) {
  return (
    <div className="group relative rounded-2xl bg-surface p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border dark:border-border dark:shadow-none">
      <button
        onClick={onRemove}
        className="absolute right-3 top-3 rounded-full p-1.5 text-muted opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
        title="Remove from portfolio"
      >
        <XIcon className="h-4 w-4" />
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
        <p className="mb-3 rounded-lg bg-accent/5 px-3 py-2 text-sm italic text-fg">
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
