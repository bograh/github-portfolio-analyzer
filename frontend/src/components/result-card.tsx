import type { RankedRepo } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { ProgressBar } from './progress-bar';
import { TechPill } from './tech-pill';
import { StarFilledIcon, StarOutlineIcon } from './icons';

const MAX_VISIBLE_TECHS = 6;

export interface ResultCardProps {
  item: RankedRepo;
  pinned?: boolean;
  onPin: () => void;
}

export function ResultCard({ item, pinned, onPin }: ResultCardProps) {
  const techs = item.analysis.techStack ?? [];
  const visible = techs.slice(0, MAX_VISIBLE_TECHS);
  const overflow = techs.length - MAX_VISIBLE_TECHS;

  return (
    <div className="rounded-2xl bg-surface p-5 shadow-sm dark:border dark:border-border dark:shadow-none">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs font-medium text-muted tabular-nums">
              #{item.rank}
            </span>
            <a
              href={`https://github.com/${item.repo.fullName}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate font-medium text-fg hover:text-accent transition-colors"
            >
              {item.repo.name}
            </a>
          </div>

          {item.analysis.summary && (
            <p className="mb-3 line-clamp-2 text-sm text-muted">
              {item.analysis.summary}
            </p>
          )}

          <div className="mb-3 flex flex-wrap gap-1.5">
            {visible.map((t) => (
              <TechPill key={t} name={t} />
            ))}
            {overflow > 0 && (
              <TechPill name={`+${overflow} more`} />
            )}
          </div>

          <div className="space-y-2">
            <ProgressBar
              value={item.aiBreakdown.complexityScore}
              label="Complexity"
              color="success"
            />
            <ProgressBar
              value={item.aiBreakdown.resumeReadinessScore}
              label="Resume readiness"
              color="warning"
            />
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-2">
          <ScoreRing score={item.compositeScore} size="md" />
          <button
            onClick={onPin}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
              pinned
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-border text-muted hover:border-muted/30 hover:text-fg'
            }`}
          >
            {pinned ? (
              <StarFilledIcon className="h-3.5 w-3.5" />
            ) : (
              <StarOutlineIcon className="h-3.5 w-3.5" />
            )}
            {pinned ? 'Pinned' : 'Pin'}
          </button>
        </div>
      </div>
    </div>
  );
}
