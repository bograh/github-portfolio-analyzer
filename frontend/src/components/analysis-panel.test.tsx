import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getJob,
  type AnalysisJob,
  type JobListItem,
} from '@/lib/api';
import { AnalysisPanel } from './analysis-panel';
import { ToastProvider } from './toast';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    getJob: vi.fn(),
  };
});

const completedJob: JobListItem = {
  id: 'completed-job',
  status: 'pass2_complete',
  candidateCount: 4,
  totalRepos: 8,
  completedCount: 4,
  failedCount: 0,
  selectedLanguages: ['TypeScript', null],
  selectedSince: '2026-01-01',
  createdAt: '2026-07-24T12:00:00Z',
  updatedAt: '2026-07-24T12:05:00Z',
};

const activeJob: JobListItem = {
  ...completedJob,
  id: 'active-job',
  status: 'pass2_started',
  completedCount: 2,
  createdAt: '2026-07-25T12:00:00Z',
  updatedAt: '2026-07-25T12:03:00Z',
};

describe('AnalysisPanel history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps history visible without a selected job and opens completed results', async () => {
    const user = userEvent.setup();
    const onViewResults = vi.fn();
    render(
      <ToastProvider>
        <AnalysisPanel
          jobId={null}
          jobs={[activeJob, completedJob]}
          onSelectJob={vi.fn()}
          onViewResults={onViewResults}
          onHistoryChange={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(screen.getByText('Recent jobs')).toBeVisible();
    expect(screen.getAllByText('TypeScript, Unknown')).toHaveLength(2);
    expect(screen.getAllByText('Since 2026-01-01')).toHaveLength(2);

    await user.click(
      screen.getByRole('button', { name: /completed-job.*complete/i }),
    );

    expect(onViewResults).toHaveBeenCalledWith('completed-job');
  });

  it('selects an active job without navigating to results', async () => {
    const user = userEvent.setup();
    const onSelectJob = vi.fn();
    const onViewResults = vi.fn();
    render(
      <ToastProvider>
        <AnalysisPanel
          jobId={null}
          jobs={[activeJob]}
          onSelectJob={onSelectJob}
          onViewResults={onViewResults}
          onHistoryChange={vi.fn()}
        />
      </ToastProvider>,
    );

    await user.click(
      screen.getByRole('button', { name: /active-job.*analyzing/i }),
    );

    expect(onSelectJob).toHaveBeenCalledWith('active-job');
    expect(onViewResults).not.toHaveBeenCalled();
  });

  it('shows a selected completed analysis without automatically opening results', async () => {
    const onViewResults = vi.fn();
    vi.mocked(getJob).mockResolvedValue(completedJob as AnalysisJob);

    render(
      <ToastProvider>
        <AnalysisPanel
          jobId={completedJob.id}
          jobs={[completedJob]}
          onSelectJob={vi.fn()}
          onViewResults={onViewResults}
          onHistoryChange={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(
      await screen.findByRole('button', { name: 'View results' }),
    ).toBeVisible();
    await waitFor(() => expect(getJob).toHaveBeenCalledWith(completedJob.id));
    expect(onViewResults).not.toHaveBeenCalled();
  });

  it('shows sanitized failed candidate details and offers a retry', async () => {
    const failedJob: AnalysisJob = {
      ...completedJob,
      status: 'failed',
      failedCount: 1,
      candidates: [
        {
          repoId: 'repo-1',
          status: 'failed',
          failureCategory: 'provider',
          failureMessage: 'The AI provider was temporarily unavailable.',
        },
      ],
    };
    vi.mocked(getJob).mockResolvedValue(failedJob);

    render(
      <ToastProvider>
        <AnalysisPanel
          jobId={failedJob.id}
          jobs={[failedJob]}
          onSelectJob={vi.fn()}
          onViewResults={vi.fn()}
          onHistoryChange={vi.fn()}
        />
      </ToastProvider>,
    );

    expect(await screen.findByText('Failed repositories')).toBeVisible();
    expect(screen.getByText('provider')).toBeVisible();
    expect(
      screen.getByText('The AI provider was temporarily unavailable.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});
