import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAuth, listJobs } from '@/lib/api';
import DashboardPage from './page';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    checkAuth: vi.fn(),
    listJobs: vi.fn(),
  };
});

vi.mock('@/components/sidebar', () => ({
  Sidebar: () => <nav>Sidebar</nav>,
}));
vi.mock('@/components/repositories-panel', () => ({
  RepositoriesPanel: ({
    selectedJobId,
  }: {
    selectedJobId: string | null;
  }) => <div>Selected job: {selectedJobId ?? 'none'}</div>,
}));
vi.mock('@/components/analysis-panel', () => ({
  AnalysisPanel: () => <div>Analysis panel</div>,
}));
vi.mock('@/components/results-panel', () => ({
  ResultsPanel: () => <div>Results panel</div>,
}));
vi.mock('@/components/portfolio-panel', () => ({
  PortfolioPanel: () => <div>Portfolio panel</div>,
}));

describe('DashboardPage history restoration', () => {
  beforeEach(() => {
    vi.mocked(checkAuth).mockResolvedValue({
      id: 'user-1',
      githubId: 1,
      username: 'octocat',
      avatarUrl: '',
    });
    vi.mocked(listJobs).mockResolvedValue({
      jobs: [
        {
          id: 'active-job',
          status: 'pass2_started',
          candidateCount: 2,
          totalRepos: 2,
          completedCount: 1,
          failedCount: 0,
          selectedLanguages: ['Go'],
          selectedSince: null,
          createdAt: '2026-07-25T12:00:00Z',
          updatedAt: '2026-07-25T12:00:00Z',
        },
        {
          id: 'completed-job',
          status: 'pass2_complete',
          candidateCount: 1,
          totalRepos: 1,
          completedCount: 1,
          failedCount: 0,
          selectedLanguages: ['TypeScript'],
          selectedSince: null,
          createdAt: '2026-07-24T12:00:00Z',
          updatedAt: '2026-07-24T12:00:00Z',
        },
      ],
      total: 2,
      page: 1,
      perPage: 20,
    });
  });

  it('restores the latest completed job while remaining on repositories', async () => {
    render(<DashboardPage />);

    expect(await screen.findByText('Selected job: completed-job')).toBeVisible();
    expect(screen.getByText('Sidebar')).toBeVisible();
    expect(screen.queryByText('Results panel')).not.toBeInTheDocument();
  });
});
