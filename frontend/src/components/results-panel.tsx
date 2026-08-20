'use client';

import { useEffect, useState } from 'react';
import {
  exportUrl,
  getResults,
  togglePin,
  type RankedRepo,
  type ResultsFilter,
  type ResultsResponse,
  type ResultsSort,
} from '@/lib/api';
import { requestCache } from '@/lib/request-cache';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { ResultCard } from './result-card';

export interface ResultsPanelProps {
  jobId: string | null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Failed to load results';
}

export function ResultsPanel({ jobId }: ResultsPanelProps) {
  const { notify } = useToast();
  const [sort, setSort] = useState<ResultsSort>('compositeScore');
  const [filter, setFilter] = useState<ResultsFilter>('all');
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ResultsResponse;
  } | null>(null);
  const [loadError, setLoadError] = useState<{
    key: string;
    message: string;
  } | null>(null);
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const requestKey = `${jobId ?? 'none'}:${sort}:${filter}`;
  const data = loaded?.key === requestKey ? loaded.data : null;
  const error = loadError?.key === requestKey ? loadError.message : null;
  const loading = jobId !== null && data === null && error === null;
  const complete = data?.job.status === 'pass2_complete';

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    void requestCache
      .get(
        `analysis/${jobId}/results?sort=${sort}&filter=${filter}`,
        () => getResults(jobId, sort, filter),
      )
      .then(({ data: nextData }) => {
        if (cancelled) return;
        setLoaded({ key: requestKey, data: nextData });
        setLoadError(null);
        setPinnedIds(
          new Set(
            [...nextData.top10, ...nextData.remaining]
              .filter((item) => item.analysis.pinned)
              .map((item) => item.analysis.id),
          ),
        );
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setLoadError({ key: requestKey, message: errorMessage(caught) });
      });
    return () => {
      cancelled = true;
    };
  }, [filter, jobId, requestKey, sort]);

  async function handlePin(item: RankedRepo) {
    if (!jobId) return;
    const analysisId = item.analysis.id;
    try {
      const result = await togglePin(jobId, analysisId);
      setPinnedIds((previous) => {
        const next = new Set(previous);
        if (result.pinned) next.add(analysisId);
        else next.delete(analysisId);
        return next;
      });
    } catch (caught: unknown) {
      notify(
        caught instanceof Error ? caught.message : 'Failed to toggle pin',
      );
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
      emptyMessage="Choose a completed analysis to view its saved results."
    >
      {data && !complete && (
        <div className="mb-6 rounded-2xl border border-warning/30 bg-warning/10 p-5">
          <p className="font-medium text-fg">Analysis is still running.</p>
          <p className="mt-1 text-sm text-muted">
            Results and exports become available after the run completes.
          </p>
        </div>
      )}

      {jobId && data && complete && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <label className="sr-only" htmlFor="results-sort">
              Sort results
            </label>
            <select
              id="results-sort"
              value={sort}
              onChange={(event) =>
                setSort(event.target.value as ResultsSort)
              }
              className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            >
              <option value="compositeScore">Composite score</option>
              <option value="complexityScore">Complexity</option>
              <option value="resumeReadinessScore">Resume readiness</option>
              <option value="name">Name</option>
            </select>

            <div className="flex items-center gap-1 rounded-full border border-border bg-surface p-1">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  filter === 'all'
                    ? 'bg-accent text-white'
                    : 'text-muted hover:text-fg'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setFilter('top10')}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  filter === 'top10'
                    ? 'bg-accent text-white'
                    : 'text-muted hover:text-fg'
                }`}
              >
                Top 10
              </button>
            </div>

            <div className="ml-auto flex items-center gap-2">
              <span className="hidden text-xs text-muted sm:inline">
                Complete analysis
              </span>
              <a
                href={exportUrl(jobId, 'markdown')}
                download
                className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/40 hover:text-accent"
              >
                Download Markdown
              </a>
              <a
                href={exportUrl(jobId, 'json')}
                download
                className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-fg transition-colors hover:border-accent/40 hover:text-accent"
              >
                Download JSON
              </a>
            </div>
          </div>

          {data.top10.length === 0 && data.remaining.length === 0 && (
            <div className="rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
              This completed run has no repository results.
            </div>
          )}

          {data.top10.length > 0 && (
            <div className="mb-8">
              <h2 className="mb-3 text-sm font-medium text-muted">Top 10</h2>
              <div className="grid gap-4 lg:grid-cols-2">
                {data.top10.map((item) => (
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

          {data.remaining.length > 0 && filter === 'all' && (
            <div>
              <h2 className="mb-3 text-sm font-medium text-muted">
                Remaining
              </h2>
              <div className="space-y-3">
                {data.remaining.map((item) => (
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
        </>
      )}
    </PanelShell>
  );
}
