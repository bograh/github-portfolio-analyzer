'use client';

import { useEffect, useState } from 'react';
import {
  getResults,
  type RankedRepo,
  type ResultsSort,
  type ResultsFilter,
} from '@/lib/api';

const SORT_OPTIONS: { value: ResultsSort; label: string }[] = [
  { value: 'compositeScore', label: 'Composite score' },
  { value: 'complexityScore', label: 'Complexity' },
  { value: 'resumeReadinessScore', label: 'Resume readiness' },
  { value: 'name', label: 'Name' },
];

function ScoreBadge({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center rounded-md bg-zinc-100 px-2.5 py-1 dark:bg-zinc-800">
      <span className="text-sm font-semibold tabular-nums">
        {Math.round(value * 100)}
      </span>
      <span className="text-[10px] uppercase tracking-wide text-zinc-500">
        {label}
      </span>
    </div>
  );
}

function RepoCard({ item }: { item: RankedRepo }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-zinc-400">#{item.rank}</p>
          <h3 className="font-semibold">{item.repo.name}</h3>
          <p className="text-xs text-zinc-500">{item.repo.fullName}</p>
        </div>
        <div className="flex gap-1.5">
          <ScoreBadge label="Score" value={item.compositeScore} />
        </div>
      </div>

      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        {item.analysis.summary || item.analysis.purpose || 'No summary.'}
      </p>

      {item.analysis.techStack.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {item.analysis.techStack.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="flex gap-1.5">
          <ScoreBadge
            label="Cplx"
            value={item.aiBreakdown.complexityScore}
          />
          <ScoreBadge
            label="Resume"
            value={item.aiBreakdown.resumeReadinessScore}
          />
        </div>
        <button
          disabled
          title="Available in the portfolio step"
          className="cursor-not-allowed rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-400 dark:border-zinc-700"
        >
          Pin to portfolio
        </button>
      </div>
    </div>
  );
}

function CardSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="h-4 w-1/3 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-3 w-full animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      <div className="h-3 w-2/3 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
    </div>
  );
}

export default function ResultsClient({ jobId }: { jobId: string }) {
  const [top10, setTop10] = useState<RankedRepo[]>([]);
  const [remaining, setRemaining] = useState<RankedRepo[]>([]);
  const [sort, setSort] = useState<ResultsSort>('compositeScore');
  const [filter, setFilter] = useState<ResultsFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getResults(jobId, sort, filter)
      .then((data) => {
        if (cancelled) return;
        setTop10(data.top10);
        setRemaining(data.remaining);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load results');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobId, sort, filter]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col gap-6 p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your strongest projects</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            Sort
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as ResultsSort)}
              className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
            >
              {SORT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() =>
              setFilter((f) => (f === 'all' ? 'top10' : 'all'))
            }
            className="rounded-md border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
          >
            {filter === 'all' ? 'Show top 10 only' : 'Show all'}
          </button>
          <a
            href={`/portfolio?jobId=${jobId}`}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-zinc-900"
          >
            Portfolio →
          </a>
        </div>
      </div>

      {error && <p className="text-red-500">{error}</p>}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <>
          <section className="flex flex-col gap-4">
            <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">
              Top 10
            </h2>
            {top10.length === 0 ? (
              <p className="text-zinc-500">No analyzed repositories yet.</p>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {top10.map((item) => (
                  <RepoCard key={item.analysis.id} item={item} />
                ))}
              </div>
            )}
          </section>

          {remaining.length > 0 && (
            <section className="flex flex-col gap-4">
              <h2 className="text-sm font-medium uppercase tracking-wide text-zinc-400">
                Also analyzed
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {remaining.map((item) => (
                  <RepoCard key={item.analysis.id} item={item} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
