'use client';

import { useEffect, useState, useCallback } from 'react';
import { listRepos, startAnalysis, type Repo, type User } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { RepoCard } from './repo-card';
import { RepoIcon, StarFilledIcon, CodeIcon, ClockIcon, CalendarIcon } from './icons';

export interface RepositoriesPanelProps {
  onAnalysisStarted: (jobId: string) => void;
  selectedJobId: string | null;
  user: User;
}

export function RepositoriesPanel({ onAnalysisStarted, selectedJobId, user }: RepositoriesPanelProps) {
  const { notify } = useToast();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [since, setSince] = useState('');

  const totalStars = repos.reduce((sum, r) => sum + r.stargazersCount, 0);
  const langCounts: Record<string, number> = {};
  repos.forEach((r) => {
    if (r.language) langCounts[r.language] = (langCounts[r.language] ?? 0) + 1;
  });
  const topLang = Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
  const recentCount = repos.filter((r) => {
    if (!r.pushedAt) return false;
    return Date.now() - new Date(r.pushedAt).getTime() < 7 * 86400000;
  }).length;

  const fetchRepos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listRepos(1, 100, since || undefined);
      setRepos(data.repos);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load repos';
      setError(msg);
      notify(msg);
    } finally {
      setLoading(false);
    }
  }, [since, notify]);

  useEffect(() => {
    fetchRepos();
  }, [fetchRepos]);

  async function handleAnalyze() {
    setAnalyzing(true);
    setError(null);
    try {
      const { jobId } = await startAnalysis(since || undefined);
      onAnalysisStarted(jobId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start analysis';
      setError(msg);
      notify(msg);
    } finally {
      setAnalyzing(false);
    }
  }

  const today = new Date().toLocaleDateString('en-US', {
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
          {today}
        </span>
      }
      loading={loading}
      error={error}
      empty={repos.length === 0}
      emptyMessage="No repositories found. Connect your GitHub account to get started."
      onRetry={fetchRepos}
    >
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={<RepoIcon />} label="Total repos" value={repos.length} />
        <StatTile icon={<StarFilledIcon />} label="Total stars" value={totalStars} />
        <StatTile icon={<CodeIcon />} label="Top language" value={topLang} />
        <StatTile icon={<ClockIcon />} label="Recent pushes" value={recentCount} />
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
          onClick={fetchRepos}
          className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:bg-border transition-colors"
        >
          Filter
        </button>
        <button
          onClick={handleAnalyze}
          disabled={analyzing || repos.length === 0}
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
