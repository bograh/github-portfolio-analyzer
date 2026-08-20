'use client';

import { useEffect, useRef, useState } from 'react';
import {
  cancelJob,
  getJob,
  getQueueStats,
  retryJob,
  runPass2,
  type AnalysisJob,
  type JobListItem,
  type QueueStats,
} from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { StatusBadge } from './status-badge';
import { PhaseIndicator } from './phase-indicator';
import {
  RepoIcon,
  CodeIcon,
  CheckIcon,
  XIcon,
  ClockIcon,
  ActivityIcon,
} from './icons';

export interface AnalysisPanelProps {
  jobId: string | null;
  jobs: JobListItem[];
  onSelectJob: (jobId: string) => void;
  onViewResults: (jobId: string) => void;
  onHistoryChange: () => void;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function statusLabel(status: JobListItem['status']): string {
  switch (status) {
    case 'pass2_complete':
      return 'Complete';
    case 'pass2_started':
      return 'Analyzing';
    case 'pass1_complete':
      return 'Ready';
    case 'cancelled':
      return 'Cancelled';
    case 'failed':
      return 'Failed';
    default:
      return 'Queued';
  }
}

function languageLabel(languages: Array<string | null>): string {
  if (languages.length === 0) return 'Languages not recorded';
  return languages.map((language) => language ?? 'Unknown').join(', ');
}

export function AnalysisPanel({
  jobId,
  jobs,
  onSelectJob,
  onViewResults,
  onHistoryChange,
}: AnalysisPanelProps) {
  const { notify } = useToast();
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [loadedJobId, setLoadedJobId] = useState<string | null>(null);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pass2TriggeredFor = useRef<string | null>(null);
  const selectedJob = loadedJobId === jobId ? job : null;
  const loading = jobId !== null && loadedJobId !== jobId && error === null;
  const isRunning =
    selectedJob?.status === 'pass1_complete' ||
    selectedJob?.status === 'pass2_started';

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    void getJob(jobId)
      .then((nextJob) => {
        if (cancelled) return;
        setJob(nextJob);
        setLoadedJobId(jobId);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setLoadedJobId(jobId);
        setError(errorMessage(caught, 'Failed to load analysis'));
      });
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  useEffect(() => {
    if (!selectedJob || selectedJob.status !== 'pass1_complete') return;
    if (pass2TriggeredFor.current === selectedJob.id) return;
    pass2TriggeredFor.current = selectedJob.id;
    void runPass2(selectedJob.id)
      .then(() => getJob(selectedJob.id))
      .then((nextJob) => {
        setJob(nextJob);
        onHistoryChange();
      })
      .catch((caught: unknown) => {
        notify(errorMessage(caught, 'Failed to start deep analysis'));
      });
  }, [notify, onHistoryChange, selectedJob]);

  useEffect(() => {
    if (!jobId || !isRunning) return;
    const timer = window.setInterval(() => {
      void getJob(jobId).then((nextJob) => {
        setJob(nextJob);
        if (
          nextJob.status === 'pass2_complete' ||
          nextJob.status === 'failed' ||
          nextJob.status === 'cancelled'
        ) {
          onHistoryChange();
        }
      });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [isRunning, jobId, onHistoryChange]);

  useEffect(() => {
    if (!isRunning) return;
    const update = () => {
      void getQueueStats()
        .then(setQueueStats)
        .catch(() => undefined);
    };
    update();
    const timer = window.setInterval(update, 5000);
    return () => window.clearInterval(timer);
  }, [isRunning]);

  async function handleCancel() {
    if (!selectedJob) return;
    setCancelling(true);
    try {
      await cancelJob(selectedJob.id);
      setJob(await getJob(selectedJob.id));
      onHistoryChange();
      notify('Analysis cancelled', 'success');
    } catch (caught: unknown) {
      notify(errorMessage(caught, 'Cancel failed'));
    } finally {
      setCancelling(false);
    }
  }

  async function handleRetry() {
    if (!selectedJob) return;
    setRetrying(true);
    try {
      await retryJob(selectedJob.id);
      pass2TriggeredFor.current = null;
      setJob(await getJob(selectedJob.id));
      onHistoryChange();
      notify('Job reset for retry', 'success');
    } catch (caught: unknown) {
      notify(errorMessage(caught, 'Retry failed'));
    } finally {
      setRetrying(false);
    }
  }

  function chooseJob(historyJob: JobListItem) {
    if (historyJob.status === 'pass2_complete') {
      onViewResults(historyJob.id);
      return;
    }
    onSelectJob(historyJob.id);
  }

  const phaseName = selectedJob ? statusLabel(selectedJob.status) : 'Ready';
  const progress =
    selectedJob?.status === 'pass2_complete'
      ? 1
      : selectedJob && selectedJob.candidateCount > 0
        ? (selectedJob.completedCount + selectedJob.failedCount) /
          selectedJob.candidateCount
        : 0;
  const progressLabel =
    selectedJob?.status === 'pass2_started'
      ? `${selectedJob.completedCount + selectedJob.failedCount} / ${selectedJob.candidateCount} repos`
      : '';
  const failedCandidates =
    selectedJob?.candidates?.filter(
      (candidate) => candidate.status === 'failed',
    ) ?? [];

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
    >
      {loading && (
        <div className="mb-6 rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
          Loading selected analysis...
        </div>
      )}

      {error && (
        <div className="mb-6 rounded-2xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </div>
      )}

      {!jobId && (
        <div className="mb-6 rounded-2xl border border-dashed border-border p-6 text-sm text-muted">
          Start an analysis from Repositories or choose a previous run below.
        </div>
      )}

      {selectedJob && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <StatusBadge status={selectedJob.status} />
            {isRunning && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="rounded-lg border border-danger/30 px-3 py-1.5 text-xs text-danger transition-colors hover:bg-danger/10 disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Cancel'}
              </button>
            )}
            {(selectedJob.status === 'failed' ||
              selectedJob.status === 'cancelled') && (
              <button
                onClick={handleRetry}
                disabled={retrying}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-fg transition-colors hover:bg-border disabled:opacity-50"
              >
                {retrying ? 'Retrying...' : 'Retry'}
              </button>
            )}
            {selectedJob.status === 'pass2_complete' && (
              <button
                onClick={() => onViewResults(selectedJob.id)}
                className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white transition-colors hover:brightness-110"
              >
                View results
              </button>
            )}
          </div>

          <div className="mb-8">
            <PhaseIndicator
              phase={phaseName}
              progress={progress}
              label={progressLabel}
            />
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              icon={<RepoIcon />}
              label="Total repos"
              value={selectedJob.totalRepos}
            />
            <StatTile
              icon={<CodeIcon />}
              label="Candidates"
              value={selectedJob.candidateCount}
            />
            <StatTile
              icon={<CheckIcon />}
              label="Completed"
              value={selectedJob.completedCount}
            />
            <StatTile
              icon={<XIcon />}
              label="Failed"
              value={selectedJob.failedCount}
            />
          </div>

          {failedCandidates.length > 0 && (
            <section
              className="mb-6 rounded-2xl border border-danger/30 bg-danger/10 p-4"
              aria-labelledby="failed-repositories-heading"
            >
              <h2
                id="failed-repositories-heading"
                className="text-sm font-medium text-fg"
              >
                Failed repositories
              </h2>
              <p className="mt-1 text-xs text-muted">
                Retry this analysis to attempt these repositories again.
              </p>
              <ul className="mt-3 space-y-2">
                {failedCandidates.map((candidate) => (
                  <li
                    key={candidate.repoId}
                    className="rounded-xl bg-surface px-3 py-2 text-xs"
                  >
                    <p className="font-medium text-fg">{candidate.repoId}</p>
                    {candidate.failureCategory && (
                      <p className="mt-1 text-muted">
                        {candidate.failureCategory}
                      </p>
                    )}
                    {candidate.failureMessage && (
                      <p className="mt-1 text-muted">
                        {candidate.failureMessage}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {isRunning && queueStats && (
            <div className="rounded-2xl bg-surface p-4 shadow-sm dark:border dark:border-border dark:shadow-none">
              <h3 className="mb-3 text-sm font-medium text-muted">
                Queue stats
              </h3>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <StatTile
                  icon={<ClockIcon />}
                  label="Waiting"
                  value={queueStats.waiting}
                />
                <StatTile
                  icon={<ActivityIcon />}
                  label="Active"
                  value={queueStats.active}
                />
                <StatTile
                  icon={<ClockIcon />}
                  label="Delayed"
                  value={queueStats.delayed}
                />
                <StatTile
                  icon={<CheckIcon />}
                  label="Done"
                  value={queueStats.completed}
                />
                <StatTile
                  icon={<XIcon />}
                  label="Failed"
                  value={queueStats.failed}
                />
              </div>
            </div>
          )}
        </>
      )}

      <section className="mt-6" aria-labelledby="recent-jobs-heading">
        <h2
          id="recent-jobs-heading"
          className="mb-3 text-sm font-medium text-muted"
        >
          Recent jobs
        </h2>
        <div className="space-y-2">
          {jobs.map((historyJob) => (
            <button
              key={historyJob.id}
              type="button"
              aria-label={`${historyJob.id} ${statusLabel(historyJob.status)}`}
              onClick={() => chooseJob(historyJob)}
              className={`grid w-full gap-2 rounded-xl px-4 py-3 text-left text-sm transition-colors hover:bg-border/60 sm:grid-cols-[1fr_auto_auto] sm:items-center ${
                historyJob.id === jobId ? 'bg-border/60' : 'bg-surface'
              }`}
            >
              <span className="min-w-0">
                <span className="block truncate font-medium text-fg">
                  {historyJob.id}
                </span>
                <span className="block truncate text-xs text-muted">
                  {languageLabel(historyJob.selectedLanguages)}
                </span>
                {historyJob.selectedSince && (
                  <span className="block truncate text-xs text-muted">
                    Since {historyJob.selectedSince}
                  </span>
                )}
              </span>
              <StatusBadge status={historyJob.status} />
              <span className="text-xs tabular-nums text-muted">
                {historyJob.completedCount}/{historyJob.candidateCount} ·{' '}
                {new Date(historyJob.createdAt).toLocaleDateString()}
              </span>
            </button>
          ))}
          {jobs.length === 0 && (
            <p className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted">
              No previous analyses yet.
            </p>
          )}
        </div>
      </section>
    </PanelShell>
  );
}
