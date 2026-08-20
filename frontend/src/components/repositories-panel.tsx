'use client';

import { useEffect, useState } from 'react';
import {
  getGithubAccess,
  startAnalysis,
  type GithubAccess,
  type LanguageFilter as LanguageValue,
  type Repo,
  type User,
} from '@/lib/api';
import { useRepositoryCache } from '@/hooks/use-repository-cache';
import {
  filterRepos,
  filtersEqual,
  reconcileLanguages,
  type RepoFilterState,
} from '@/lib/repo-filters';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { RepoCard } from './repo-card';
import { LanguageFilter } from './language-filter';
import { PrivateAnalysisConsent } from './private-analysis-consent';
import {
  RepoIcon,
  StarFilledIcon,
  CodeIcon,
  ClockIcon,
  CalendarIcon,
} from './icons';

export interface RepositoriesPanelProps {
  onAnalysisStarted: (jobId: string) => void;
  selectedJobId: string | null;
  user: User;
}

interface FilterModel {
  available: LanguageValue[];
  draft: RepoFilterState;
  applied: RepoFilterState;
  removed: LanguageValue[];
}

function languagesFor(repos: Repo[]): LanguageValue[] {
  const known = [
    ...new Set(
      repos
        .map((repo) => repo.language)
        .filter((language): language is string => language !== null),
    ),
  ].sort((a, b) => a.localeCompare(b));
  return repos.some((repo) => repo.language === null)
    ? [...known, null]
    : known;
}

function sameLanguages(
  left: LanguageValue[],
  right: LanguageValue[],
): boolean {
  return (
    left.length === right.length &&
    left.every((language, index) => language === right[index])
  );
}

function messageFor(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function RepositoriesPanel({
  onAnalysisStarted,
  selectedJobId,
  user,
}: RepositoriesPanelProps) {
  const { notify } = useToast();
  const {
    repos,
    sync,
    loading,
    refreshing,
    blockingError,
    refreshError,
    refresh,
  } = useRepositoryCache();
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [access, setAccess] = useState<GithubAccess | null>(null);
  const [privateAnalysisEnabled, setPrivateAnalysisEnabled] = useState(false);
  const [today] = useState(() => new Date());
  const [filters, setFilters] = useState<FilterModel>({
    available: [],
    draft: { languages: new Set(), since: '' },
    applied: { languages: new Set(), since: '' },
    removed: [],
  });
  const availableLanguages = languagesFor(repos);

  if (!sameLanguages(filters.available, availableLanguages)) {
    const draft = reconcileLanguages(
      filters.draft.languages,
      filters.available,
      availableLanguages,
    );
    const applied = reconcileLanguages(
      filters.applied.languages,
      filters.available,
      availableLanguages,
    );
    setFilters({
      available: availableLanguages,
      draft: { ...filters.draft, languages: draft.selected },
      applied: { ...filters.applied, languages: applied.selected },
      removed: [...new Set([...draft.removed, ...applied.removed])],
    });
  }

  useEffect(() => {
    let cancelled = false;
    void getGithubAccess()
      .then((nextAccess) => {
        if (!cancelled) setAccess(nextAccess);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleRepos = filterRepos(repos, filters.applied);
  const eligibleRepos = visibleRepos.filter(
    (repo) => !repo.private || privateAnalysisEnabled,
  );
  const privateExcludedCount = visibleRepos.filter(
    (repo) => repo.private && !privateAnalysisEnabled,
  ).length;
  const dirty = !filtersEqual(filters.draft, filters.applied);
  const totalStars = visibleRepos.reduce(
    (sum, repo) => sum + repo.stargazersCount,
    0,
  );
  const langCounts: Record<string, number> = {};
  for (const repo of visibleRepos) {
    if (repo.language) {
      langCounts[repo.language] = (langCounts[repo.language] ?? 0) + 1;
    }
  }
  const topLang =
    Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
  const referenceTime = today.getTime();
  const recentCount = visibleRepos.filter((repo) => {
    if (!repo.pushedAt) return false;
    return referenceTime - new Date(repo.pushedAt).getTime() < 7 * 86400000;
  }).length;

  async function handleAnalyze() {
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const { jobId } = await startAnalysis({
        since: filters.applied.since || undefined,
        languages: [...filters.applied.languages],
        ...(privateAnalysisEnabled ? { includePrivate: true } : {}),
      });
      onAnalysisStarted(jobId);
    } catch (error: unknown) {
      const message = messageFor(error, 'Failed to start analysis');
      setAnalysisError(message);
      notify(message);
    } finally {
      setAnalyzing(false);
    }
  }

  const todayLabel = today.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const matchLabel = `${visibleRepos.length} ${
    visibleRepos.length === 1 ? 'repo matches' : 'repos match'
  }`;

  return (
    <PanelShell
      title={`Hello, ${user.username}`}
      subtitle={`${repos.length} repos cached`}
      headerRight={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs text-muted shadow-sm dark:border dark:border-border dark:shadow-none">
          <CalendarIcon className="h-3.5 w-3.5" />
          {todayLabel}
        </span>
      }
      loading={loading}
      error={blockingError}
      empty={false}
      emptyMessage="No repositories are available. Refresh from GitHub to sync them."
      onRetry={refresh}
    >
      {access && access.selection !== 'all' && (
        <div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-fg">
          <p className="font-medium">
            {access.selection === 'selected'
              ? 'GitHub access is limited to selected repositories.'
              : 'No GitHub App installation was found for this connection.'}
          </p>
          <p className="mt-1 text-xs text-muted">
            Private repositories only appear when the GitHub App installation
            includes them.
          </p>
          {access.installationUrl && (
            <a
              href={access.installationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex text-xs font-semibold text-accent hover:underline"
            >
              {access.selection === 'missing'
                ? 'Install GitHub App'
                : 'Change GitHub access'}
            </a>
          )}
        </div>
      )}

      {refreshError && (
        <div className="mb-6 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-fg">
          {refreshError}
        </div>
      )}
      {analysisError && (
        <div className="mb-6 rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          {analysisError}
        </div>
      )}
      {filters.removed.length > 0 && (
        <div className="mb-6 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-muted">
          Removed unavailable languages:{' '}
          {filters.removed.map((language) => language ?? 'Unknown').join(', ')}
        </div>
      )}

      <PrivateAnalysisConsent
        excludedCount={privateExcludedCount}
        onChange={setPrivateAnalysisEnabled}
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">
          {sync?.stale ? 'Cached data is stale' : 'Repository cache is fresh'}
          {sync?.lastSyncedAt
            ? ` · Synced ${new Date(sync.lastSyncedAt).toLocaleString()}`
            : ''}
        </p>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={refreshing}
          className="rounded-lg border border-border px-4 py-2 text-sm text-muted transition-colors hover:bg-border disabled:opacity-50"
        >
          {refreshing ? 'Refreshing...' : 'Refresh from GitHub'}
        </button>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          icon={<RepoIcon />}
          label="Matching repos"
          value={visibleRepos.length}
        />
        <StatTile
          icon={<StarFilledIcon />}
          label="Total stars"
          value={totalStars}
        />
        <StatTile icon={<CodeIcon />} label="Top language" value={topLang} />
        <StatTile
          icon={<ClockIcon />}
          label="Recent pushes"
          value={recentCount}
        />
      </div>

      <form
        className="mb-6"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters((current) => ({
            ...current,
            applied: {
              languages: new Set(current.draft.languages),
              since: current.draft.since,
            },
            removed: [],
          }));
        }}
      >
        <LanguageFilter
          languages={availableLanguages}
          selected={filters.draft.languages}
          onChange={(languages) =>
            setFilters((current) => ({
              ...current,
              draft: { ...current.draft, languages },
            }))
          }
        />
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex-1">
            <label
              htmlFor="oldest-push-date"
              className="mb-1 block text-xs text-muted"
            >
              Oldest push date (optional)
            </label>
            <input
              id="oldest-push-date"
              type="date"
              value={filters.draft.since}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  draft: {
                    ...current.draft,
                    since: event.target.value,
                  },
                }))
              }
              className="w-full max-w-xs rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>
          {dirty && (
            <span className="text-xs font-medium text-warning">
              Unapplied changes
            </span>
          )}
          <button
            type="submit"
            className="rounded-lg border border-border px-4 py-2 text-sm text-fg transition-colors hover:bg-border"
          >
            Apply filters
          </button>
        </div>
      </form>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <p className="text-sm font-medium text-fg">{matchLabel}</p>
        <span className="text-xs text-muted">
          {eligibleRepos.length} repos eligible
          {privateExcludedCount > 0
            ? ` · ${privateExcludedCount} private excluded`
            : ''}
        </span>
        <button
          type="button"
          onClick={() => void handleAnalyze()}
          disabled={
            analyzing ||
            dirty ||
            visibleRepos.length === 0 ||
            filters.applied.languages.size === 0
          }
          className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:brightness-110 disabled:opacity-50"
        >
          {analyzing ? 'Starting...' : 'Analyze selected repos'}
        </button>
        {selectedJobId && (
          <p className="w-full text-xs text-muted">
            Latest job: {selectedJobId.slice(0, 8)}...
          </p>
        )}
      </div>

      {visibleRepos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
          {repos.length === 0
            ? 'No repositories are available. Refresh from GitHub to sync them.'
            : 'No repositories match the applied filters.'}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visibleRepos.map((repo) => (
            <RepoCard
              key={repo.githubId}
              repo={repo}
              privateExcluded={repo.private && !privateAnalysisEnabled}
            />
          ))}
        </div>
      )}
    </PanelShell>
  );
}
