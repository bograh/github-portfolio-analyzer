import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getResults, type AnalysisJob, type RankedRepo } from '@/lib/api';
import { ResultsPanel } from './results-panel';
import { ToastProvider } from './toast';
import { requestCache } from '@/lib/request-cache';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    getResults: vi.fn(),
    togglePin: vi.fn(),
  };
});

const completeJob: AnalysisJob = {
  id: 'job-1',
  status: 'pass2_complete',
  candidateCount: 1,
  totalRepos: 1,
  completedCount: 1,
  failedCount: 0,
  selectedLanguages: ['TypeScript'],
  selectedSince: null,
  createdAt: '2026-07-25T12:00:00Z',
  updatedAt: '2026-07-25T12:05:00Z',
};

const ranked: RankedRepo = {
  rank: 1,
  compositeScore: 0.9,
  repo: {
    id: 'repo-1',
    name: 'portfolio-analyzer',
    fullName: 'octocat/portfolio-analyzer',
    description: 'Analyzes GitHub portfolios',
    language: 'TypeScript',
  },
  analysis: {
    id: 'analysis-1',
    purpose: 'Find strong projects',
    techStack: ['TypeScript', 'Next.js'],
    summary: 'A durable portfolio analyzer.',
    resumeBullet: 'Built a portfolio analyzer.',
    notableQualities: ['Persistent history'],
    pinned: false,
  },
  aiBreakdown: {
    complexityScore: 0.8,
    resumeReadinessScore: 0.95,
    aiScore: 0.875,
  },
};

function renderResults() {
  return render(
    <ToastProvider>
      <ResultsPanel jobId="job-1" />
    </ToastProvider>,
  );
}

describe('ResultsPanel', () => {
  beforeEach(() => {
    requestCache.clear();
    vi.mocked(getResults).mockResolvedValue({
      top10: [ranked],
      remaining: [],
      job: completeJob,
    });
  });

  it('reopens persisted results and offers complete exports', async () => {
    const first = renderResults();

    expect(await screen.findByText('portfolio-analyzer')).toBeVisible();
    expect(
      screen.getByRole('link', { name: /download markdown/i }),
    ).toHaveAttribute('href', expect.stringContaining('format=markdown'));
    expect(
      screen.getByRole('link', { name: /download json/i }),
    ).toHaveAttribute('href', expect.stringContaining('format=json'));

    first.unmount();
    renderResults();

    expect(await screen.findByText('portfolio-analyzer')).toBeVisible();
    expect(getResults).toHaveBeenCalledTimes(1);
  });

  it('explains that an active run has no results yet', async () => {
    vi.mocked(getResults).mockResolvedValue({
      top10: [],
      remaining: [],
      job: { ...completeJob, status: 'pass2_started' },
    });
    renderResults();

    expect(
      await screen.findByText(/analysis is still running/i),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: /download markdown/i }),
    ).not.toBeInTheDocument();
  });
});
