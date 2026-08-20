import type { Repo } from '@/lib/api';
import { TechPill } from './tech-pill';
import { ProgressBar } from './progress-bar';
import { StarOutlineIcon } from './icons';

function daysAgo(dateStr: string | null): string {
  if (!dateStr) return 'never';
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export interface RepoCardProps {
  repo: Repo;
  privateExcluded?: boolean;
}

export function RepoCard({ repo, privateExcluded = false }: RepoCardProps) {
  const sizeKB = repo.size;
  const sizeBar = Math.min(1, sizeKB / 5000);

  return (
    <div className="rounded-2xl bg-surface p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border dark:border-border dark:shadow-none">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a
            href={`https://github.com/${repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate font-medium text-fg hover:text-accent transition-colors"
          >
            {repo.name}
          </a>
          <p className="truncate text-xs text-muted">{repo.fullName}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] ${
              repo.private
                ? 'bg-warning/10 text-warning'
                : 'bg-success/10 text-success'
            }`}
          >
            {repo.private ? 'Private' : 'Public'}
          </span>
          {privateExcluded && (
            <span className="rounded-full bg-muted/10 px-2 py-0.5 text-[10px] text-muted">
              Private excluded
            </span>
          )}
          {repo.fork && (
            <span className="rounded-full bg-muted/10 px-2 py-0.5 text-[10px] text-muted">
              fork
            </span>
          )}
          {repo.archived && (
            <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] text-warning">
              archived
            </span>
          )}
        </div>
      </div>

      {repo.description && (
        <p className="mb-3 line-clamp-2 text-sm text-muted">{repo.description}</p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {repo.language && <TechPill name={repo.language} />}
      </div>

      <div className="flex items-center gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1">
          <StarOutlineIcon className="h-3.5 w-3.5" />
          {repo.stargazersCount}
        </span>
        <span>{daysAgo(repo.pushedAt)}</span>
      </div>

      <div className="mt-3">
        <ProgressBar value={sizeBar} label={`${sizeKB} KB`} color="info" />
      </div>
    </div>
  );
}
