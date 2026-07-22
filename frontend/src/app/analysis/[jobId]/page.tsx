'use client';

import { use, useEffect, useState } from 'react';
import { getJob, type AnalysisJob } from '@/lib/api';

const POLL_INTERVAL_MS = 3000;

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued…',
  pass1_started: 'Scoring repositories…',
  pass1_complete: 'Candidate pool ready',
  pass2_started: 'Running deep AI analysis…',
  pass2_complete: 'Analysis complete',
  failed: 'Analysis failed',
};

const TERMINAL_STATUSES = ['pass1_complete', 'pass2_complete', 'failed'];

export default function AnalysisProgressPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = use(params);
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const data = await getJob(jobId);
        if (cancelled) return;
        setJob(data);
        if (!TERMINAL_STATUSES.includes(data.status)) {
          timer = setTimeout(poll, POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load job');
      }
    }

    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [jobId]);

  const isDone = job?.status === 'pass1_complete';
  const isFailed = job?.status === 'failed';
  const inProgress = job != null && !TERMINAL_STATUSES.includes(job.status);

  return (
    <main className="flex min-h-screen flex-col items-center gap-6 p-8">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold mb-1">
          Analyzing your repositories
        </h1>
        <p className="text-xs text-zinc-400 mb-6">Job: {jobId}</p>

        {error && <p className="text-red-500">{error}</p>}

        {!error && !job && <p className="text-zinc-500">Loading…</p>}

        {job && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              {inProgress && (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-white" />
              )}
              <p
                className={
                  isFailed
                    ? 'text-red-500 font-medium'
                    : 'text-zinc-800 dark:text-zinc-200 font-medium'
                }
              >
                {STATUS_LABELS[job.status] ?? job.status}
              </p>
            </div>

            {job.totalRepos > 0 && (
              <p className="text-sm text-zinc-500">
                Scored {job.totalRepos} repositories, selected{' '}
                <strong>{job.candidateCount}</strong> candidates.
              </p>
            )}

            {isDone && (
              <a
                href={`/results/${jobId}`}
                className="mt-2 inline-block w-fit rounded-lg bg-zinc-900 px-5 py-2.5 text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                View candidate pool →
              </a>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
