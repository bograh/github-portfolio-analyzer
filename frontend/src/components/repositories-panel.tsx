'use client';

import { useEffect, useState } from 'react';
import {
  getGithubAccess,
  listRepos,
  startAnalysis,
  type GithubAccess,
  type LanguageFilter as LanguageValue,
  type Repo,
  type User,
} from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { RepoCard } from './repo-card';
import { LanguageFilter } from './language-filter';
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

function messageFor(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function listEveryRepo(since?: string): Promise<Repo[]> {
  const repos: Repo[] = [];
  let page = 1;

  while (true) {
    const result = await listRepos(page, 100, since);
    repos.push(...result.repos);
    if (!result.hasMore) return repos;
    page += 1;
  }
}

export function RepositoriesPanel({
  onAnalysisStarted,
  selectedJobId,
  user,
}: RepositoriesPanelProps) {
  const { notify } = useToast();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [since, setSince] = useState('');
  const [selectedLanguages, setSelectedLanguages] = useState<
    Set<LanguageValue>
  >(new Set());
  const [access, setAccess] = useState<GithubAccess | null>(null);
  const [referenceTime, setReferenceTime] = useState(0);
  const [today] = useState(() => new Date());
  const availableLanguages = languagesFor(repos);

  const totalStars = repos.reduce((sum, r) => sum + r.stargazersCount, 0);
  const langCounts: Record<string, number> = {};
  repos.forEach((r) => {
    if (r.language) langCounts[r.language] = (langCounts[r.language] ?? 0) + 1;
  });
  const topLang = Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
  const recentCount = repos.filter((r) => {
    if (!r.pushedAt) return false;
    return referenceTime - new Date(r.pushedAt).getTime() < 7 * 86400000;
  }).length;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([listEveryRepo(), getGithubAccess()])
      .then(([allRepos, accessData]) => {
        if (cancelled) return;
        setRepos(allRepos);
        setSelectedLanguages(new Set(languagesFor(allRepos)));
        setAccess(accessData);
        setReferenceTime(Date.now());
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        const message = messageFor(caught, 'Failed to load repositories');
        setError(message);
        notify(message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  function handleFilter() {
    setLoading(true);
    setError(null);
    void listEveryRepo(since || undefined)
      .then((allRepos) => {
        setRepos(allRepos);
        setSelectedLanguages(new Set(languagesFor(allRepos)));
        setReferenceTime(Date.now());
      })
      .catch((caught: unknown) => {
        const message = messageFor(caught, 'Failed to load repositories');
        setError(message);
        notify(message);
      })
      .finally(() => setLoading(false));
  }

  async function handleAnalyze() {
    setAnalyzing(true);
    setError(null);
    try {
      const { jobId } = await startAnalysis({
        since: since || undefined,
        languages: [...selectedLanguages],
      });
      onAnalysisStarted(jobId);
    } catch (err: unknown) {
      const msg = messageFor(err, 'Failed to start analysis');
      setError(msg);
      notify(msg);
    } finally {
      setAnalyzing(false);
    }
  }

  const todayLabel = today.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <PanelShell
      title={`Hello, ${user.username}`}
      subtitle={`${repos.length} repos found`}
      headerRight={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs text-muted shadow-sm dark:border dark:border-border dark:shadow-none">
          <CalendarIcon className="h-3.5 w-3.5" />
          {todayLabel}
        </span>
      }
      loading={loading}
      error={error}
      empty={repos.length === 0}
      emptyMessage="No repositories found. Connect your GitHub account to get started."
      onRetry={handleFilter}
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

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={<RepoIcon />} label="Total repos" value={repos.length} />
        <StatTile icon={<StarFilledIcon />} label="Total stars" value={totalStars} />
        <StatTile icon={<CodeIcon />} label="Top language" value={topLang} />
        <StatTile icon={<ClockIcon />} label="Recent pushes" value={recentCount} />
      </div>

      <div className="mb-4">
        <LanguageFilter
          languages={availableLanguages}
          selected={selectedLanguages}
          onChange={setSelectedLanguages}
        />
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs text-muted">Oldest push date (optional)</label>
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
            className="w-full max-w-xs rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
          />
        </div>
        <button
          onClick={handleFilter}
          className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:bg-border transition-colors"
        >
          Filter
        </button>
        <button
          onClick={handleAnalyze}
          disabled={
            analyzing || repos.length === 0 || selectedLanguages.size === 0
          }
          className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:brightness-110 disabled:opacity-50"
        >
          {analyzing ? 'Starting...' : 'Analyze repos'}
        </button>
        {selectedJobId && (
          <p className="text-xs text-muted w-full">
            Latest job: {selectedJobId.slice(0, 8)}...
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {repos.map((repo) => (
          <RepoCard key={repo.githubId} repo={repo} />
        ))}
      </div>
    </PanelShell>
  );
}
