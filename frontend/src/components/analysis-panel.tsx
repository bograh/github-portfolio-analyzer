'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import {
  getJob,
  runPass2,
  cancelJob,
  retryJob,
  getQueueStats,
  listJobs,
  type AnalysisJob,
  type QueueStats,
  type JobListItem,
} from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { StatusBadge } from './status-badge';
import { PhaseIndicator } from './phase-indicator';
import { RepoIcon, CodeIcon, CheckIcon, XIcon, ClockIcon, ActivityIcon } from './icons';

export interface AnalysisPanelProps {
  jobId: string | null;
  onJobCompleted: (jobId: string) => void;
  onSelectJob: (jobId: string) => void;
}

export function AnalysisPanel({ jobId, onJobCompleted, onSelectJob }: AnalysisPanelProps) {
  const { notify } = useToast();
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pass2Triggered = useRef(false);

  const isRunning = job && (job.status === 'pass1_complete' || job.status === 'pass2_started');

  const fetchJobs = useCallback(async () => {
    try {
      const data = await listJobs(undefined, 1, 20);
      setJobs(data.jobs);
    } catch {
      // non-critical
    }
  }, []);

  const fetchJob = useCallback(async () => {
    if (!jobId) { setLoading(false); return; }
    try {
      const j = await getJob(jobId);
      setJob(j);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load job');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    setLoading(true);
    setPass2TriggeredVal(false);
    fetchJob();
    fetchJobs();
  }, [jobId, fetchJob, fetchJobs]);

  useEffect(() => {
    if (!job || job.status !== 'pass1_complete') return;
    if (pass2Triggered.current) return;
    pass2Triggered.current = true;
    runPass2(job.id).catch(() => {});
  }, [job]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(fetchJob, 3000);
    return () => clearInterval(timer);
  }, [fetchJob, isRunning]);

  useEffect(() => {
    if (!isRunning) { setQueueStats(null); return; }
    const timer = setInterval(async () => {
      try { setQueueStats(await getQueueStats()); } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(timer);
  }, [isRunning]);

  useEffect(() => {
    if (job?.status === 'pass2_complete') {
      onJobCompleted(job.id);
    }
  }, [job?.status, job?.id, onJobCompleted]);

  async function handleCancel() {
    if (!job) return;
    setCancelling(true);
    try {
      await cancelJob(job.id);
      await fetchJob();
      notify('Analysis cancelled');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setCancelling(false);
    }
  }

  async function handleRetry() {
    if (!job) return;
    setRetrying(true);
    try {
      await retryJob(job.id);
      await fetchJob();
      setPass2TriggeredVal(false);
      notify('Job reset for retry');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  }

  function setPass2TriggeredVal(v: boolean) {
    pass2Triggered.current = v;
  }

  const phaseName =
    job?.status === 'queued' ? 'Queued' :
    job?.status === 'pass2_started' ? 'Analyzing repositories' :
    job?.status === 'pass2_complete' ? 'Complete' :
    job?.status === 'failed' ? 'Failed' :
    job?.status === 'cancelled' ? 'Cancelled' :
    'Ready';

  const progress =
    job?.status === 'pass2_complete' ? 1 :
    job && job.candidateCount > 0
      ? (job.completedCount + job.failedCount) / job.candidateCount
      : 0;

  const progressLabel =
    job?.status === 'pass2_started'
      ? `${job.completedCount + job.failedCount} / ${job.candidateCount} repos`
      : '';

  return (
    <PanelShell
      title="Analysis"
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
      emptyMessage="Start an analysis from the Repositories panel."
      onRetry={fetchJob}
    >
      {job && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <StatusBadge status={job.status} />
            {isRunning && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="rounded-lg border border-danger/30 px-3 py-1.5 text-xs text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Cancel'}
              </button>
            )}
            {(job.status === 'failed' || job.status === 'cancelled') && (
              <button
                onClick={handleRetry}
                disabled={retrying}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-fg hover:bg-border transition-colors disabled:opacity-50"
              >
                {retrying ? 'Retrying...' : 'Retry'}
              </button>
            )}
            {job.status === 'pass2_complete' && (
              <button
                onClick={() => onSelectJob(job.id)}
                className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:brightness-110 transition-colors"
              >
                View results
              </button>
            )}
          </div>

          <div className="mb-8">
            <PhaseIndicator phase={phaseName} progress={progress} label={progressLabel} />
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={<RepoIcon />} label="Total repos" value={job.totalRepos} />
            <StatTile icon={<CodeIcon />} label="Candidates" value={job.candidateCount} />
            <StatTile icon={<CheckIcon />} label="Completed" value={job.completedCount} />
            <StatTile icon={<XIcon />} label="Failed" value={job.failedCount} />
          </div>

          {queueStats && (
            <div className="rounded-2xl bg-surface p-4 shadow-sm dark:border dark:border-border dark:shadow-none">
              <h3 className="mb-3 text-sm font-medium text-muted">Queue stats</h3>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <StatTile icon={<ClockIcon />} label="Waiting" value={queueStats.waiting} />
                <StatTile icon={<ActivityIcon />} label="Active" value={queueStats.active} />
                <StatTile icon={<ClockIcon />} label="Delayed" value={queueStats.delayed} />
                <StatTile icon={<CheckIcon />} label="Done" value={queueStats.completed} />
                <StatTile icon={<XIcon />} label="Failed" value={queueStats.failed} />
              </div>
            </div>
          )}

          <div className="mt-6">
            <h3 className="mb-3 text-sm font-medium text-muted">Recent jobs</h3>
            <div className="space-y-1">
              {jobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => onSelectJob(j.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm transition-colors hover:bg-border/60 ${
                    j.id === jobId ? 'bg-border/60' : ''
                  }`}
                >
                  <span className="text-muted">{j.id.slice(0, 8)}...</span>
                  <StatusBadge status={j.status} />
                  <span className="rounded-full bg-border px-2.5 py-0.5 text-xs text-muted">
                    {new Date(j.createdAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
              {jobs.length === 0 && (
                <p className="text-xs text-muted px-3 py-2">No previous jobs</p>
              )}
            </div>
          </div>
        </>
      )}
    </PanelShell>
  );
}
