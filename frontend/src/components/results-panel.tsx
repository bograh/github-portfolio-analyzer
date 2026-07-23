'use client';

import { useEffect, useState, useCallback } from 'react';
import { getResults, togglePin, type RankedRepo, type ResultsSort, type ResultsFilter } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { ResultCard } from './result-card';

export interface ResultsPanelProps {
  jobId: string | null;
}

export function ResultsPanel({ jobId }: ResultsPanelProps) {
  const { notify } = useToast();
  const [top10, setTop10] = useState<RankedRepo[]>([]);
  const [remaining, setRemaining] = useState<RankedRepo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<ResultsSort>('compositeScore');
  const [filter, setFilter] = useState<ResultsFilter>('all');
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());

  const fetchResults = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getResults(jobId, sort, filter);
      setTop10(data.top10);
      setRemaining(data.remaining);
      const pinned = new Set(
        [...data.top10, ...data.remaining]
          .filter((r) => r.analysis.pinned)
          .map((r) => r.analysis.id),
      );
      setPinnedIds(pinned);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load results');
    } finally {
      setLoading(false);
    }
  }, [jobId, sort, filter]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  async function handlePin(item: RankedRepo) {
    if (!jobId) return;
    const analysisId = item.analysis.id;
    try {
      const res = await togglePin(jobId, analysisId);
      setPinnedIds((prev) => {
        const next = new Set(prev);
        if (res.pinned) next.add(analysisId);
        else next.delete(analysisId);
        return next;
      });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to toggle pin');
    }
  }

  return (
    <PanelShell
      title="Results"
      headerRight={
        jobId ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-border px-3 py-1.5 text-xs text-muted">
            Job {jobId.slice(0, 8)}...
          </span>
        ) : undefined
      }
      loading={loading}
      error={error}
      empty={!jobId}
      emptyMessage="Run an analysis to see results here."
      onRetry={fetchResults}
    >
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as ResultsSort)}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
        >
          <option value="compositeScore">Composite score</option>
          <option value="complexityScore">Complexity</option>
          <option value="resumeReadinessScore">Resume readiness</option>
          <option value="name">Name</option>
        </select>

        <div className="flex items-center gap-1 rounded-full border border-border bg-surface p-1">
          <button
            onClick={() => setFilter('all')}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              filter === 'all' ? 'bg-accent text-white' : 'text-muted hover:text-fg'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('top10')}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              filter === 'top10' ? 'bg-accent text-white' : 'text-muted hover:text-fg'
            }`}
          >
            Top 10
          </button>
        </div>
      </div>

      {top10.length > 0 && (
        <div className="mb-8">
          <h2 className="mb-3 text-sm font-medium text-muted">Top 10</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {top10.map((item) => (
              <ResultCard
                key={item.analysis.id}
                item={item}
                pinned={pinnedIds.has(item.analysis.id)}
                onPin={() => handlePin(item)}
              />
            ))}
          </div>
        </div>
      )}

      {remaining.length > 0 && filter === 'all' && (
        <div>
          <h2 className="mb-3 text-sm font-medium text-muted">Remaining</h2>
          <div className="space-y-3">
            {remaining.map((item) => (
              <ResultCard
                key={item.analysis.id}
                item={item}
                pinned={pinnedIds.has(item.analysis.id)}
                onPin={() => handlePin(item)}
              />
            ))}
          </div>
        </div>
      )}
    </PanelShell>
  );
}
