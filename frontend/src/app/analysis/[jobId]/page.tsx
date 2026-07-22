'use client';

import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { getJob, runPass2, type AnalysisJob } from '@/lib/api';

const POLL_INTERVAL_MS = 3000;

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued…',
  pass1_started: 'Scoring repositories…',
  pass1_complete: 'Candidate pool ready — starting deep analysis…',
  pass2_started: 'Running deep AI analysis…',
  pass2_complete: 'Analysis complete',
  failed: 'Analysis failed',
};

export default function AnalysisProgressPage({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = use(params);
  const router = useRouter();
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pass2Triggered = useRef(false);

  const maybeStartPass2 = useCallback(
    async (status: string) => {
      if (status === 'pass1_complete' && !pass2Triggered.current) {
        pass2Triggered.current = true;
        try {
          await runPass2(jobId);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Failed to start pass 2');
        }
      }
    },
    [jobId],
  );

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    async function poll() {
      try {
        const data = await getJob(jobId);
        if (cancelled) return;
        setJob(data);

        if (data.status === 'pass2_complete') {
          router.push(`/results/${jobId}`);
          return;
        }
        if (data.status === 'failed') return;

        await maybeStartPass2(data.status);
        timer = setTimeout(poll, POLL_INTERVAL_MS);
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
  }, [jobId, router, maybeStartPass2]);

  const isFailed = job?.status === 'failed';
  const inProgress = job != null && !isFailed;
  const pass2Active =
    job?.status === 'pass2_started' || job?.status === 'pass1_complete';
  const settled = job ? job.completedCount + job.failedCount : 0;
  const pct =
    job && job.candidateCount > 0
      ? Math.round((settled / job.candidateCount) * 100)
      : 0;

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

            {pass2Active && job.candidateCount > 0 && (
              <div className="flex flex-col gap-2">
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full bg-zinc-900 transition-all dark:bg-white"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-sm text-zinc-500">
                  {settled} / {job.candidateCount} analyzed
                  {job.failedCount > 0 && ` (${job.failedCount} failed)`}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
