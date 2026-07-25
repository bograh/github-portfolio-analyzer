import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { JobListItem } from '@/lib/api';
import { AnalysisPanel } from './analysis-panel';
import { ToastProvider } from './toast';

const completedJob: JobListItem = {
  id: 'completed-job',
  status: 'pass2_complete',
  candidateCount: 4,
  totalRepos: 8,
  completedCount: 4,
  failedCount: 0,
  selectedLanguages: ['TypeScript', null],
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
});
