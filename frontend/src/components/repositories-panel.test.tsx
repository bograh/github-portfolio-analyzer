import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGithubAccess,
  getPrivateAnalysisConsent,
  startAnalysis,
  type Repo,
} from '@/lib/api';
import { useRepositoryCache } from '@/hooks/use-repository-cache';
import { RepositoriesPanel } from './repositories-panel';
import { ToastProvider } from './toast';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    getGithubAccess: vi.fn(),
    getPrivateAnalysisConsent: vi.fn(),
    startAnalysis: vi.fn(),
  };
});

vi.mock('@/hooks/use-repository-cache', () => ({
  useRepositoryCache: vi.fn(),
}));

const repos: Repo[] = [
  {
    githubId: 1,
    name: 'typed',
    fullName: 'octocat/typed',
    description: 'TypeScript repo',
    language: 'TypeScript',
    size: 100,
    stargazersCount: 2,
    fork: false,
    archived: false,
    private: true,
    pushedAt: '2026-07-24T00:00:00Z',
  },
  {
    githubId: 2,
    name: 'golang',
    fullName: 'octocat/golang',
    description: 'Go repo',
    language: 'Go',
    size: 50,
    stargazersCount: 1,
    fork: false,
    archived: false,
    private: false,
    pushedAt: '2026-07-23T00:00:00Z',
  },
  {
    githubId: 3,
    name: 'unknown',
    fullName: 'octocat/unknown',
    description: null,
    language: null,
    size: 20,
    stargazersCount: 0,
    fork: false,
    archived: false,
    private: false,
    pushedAt: null,
  },
];

const refresh = vi.fn();

function renderPanel(onAnalysisStarted = vi.fn()) {
  render(
    <ToastProvider>
      <RepositoriesPanel
        onAnalysisStarted={onAnalysisStarted}
        selectedJobId={null}
        user={{
          id: 'user-1',
          githubId: 1,
          username: 'octocat',
          avatarUrl: '',
        }}
      />
    </ToastProvider>,
  );
  return { onAnalysisStarted };
}

describe('RepositoriesPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRepositoryCache).mockReturnValue({
      repos,
      sync: {
        lastSyncedAt: '2026-07-26T00:00:00.000Z',
        stale: false,
        refreshing: false,
      },
      loading: false,
      refreshing: false,
      blockingError: null,
      refreshError: null,
      refresh,
    });
    vi.mocked(getGithubAccess).mockResolvedValue({
      selection: 'all',
      installationUrl: null,
    });
    vi.mocked(getPrivateAnalysisConsent).mockResolvedValue({
      enabled: false,
      acceptedAt: null,
      policyVersion: 'private-analysis-v1',
    });
    vi.mocked(startAnalysis).mockResolvedValue({
      jobId: 'job-1',
      candidateCount: 1,
    });
  });

  it('applies draft languages before displaying and analyzing the selection', async () => {
    const user = userEvent.setup();
    const { onAnalysisStarted } = renderPanel();
    await screen.findByRole('checkbox', { name: 'TypeScript' });

    await user.click(screen.getByRole('button', { name: 'Clear languages' }));
    await user.click(screen.getByRole('checkbox', { name: 'TypeScript' }));

    expect(screen.getByText('golang')).toBeVisible();
    expect(screen.getByText(/unapplied changes/i)).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Analyze selected repos' }),
    ).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Apply filters' }));

    expect(screen.queryByText('golang')).not.toBeInTheDocument();
    expect(screen.getByText('1 repo matches')).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: 'Analyze selected repos' }),
    );
    await waitFor(() =>
      expect(startAnalysis).toHaveBeenCalledWith({
        since: undefined,
        languages: ['TypeScript'],
      }),
    );
    expect(onAnalysisStarted).toHaveBeenCalledWith('job-1');
  });

  it('keeps private repositories visible but excludes them by default', async () => {
    renderPanel();

    expect(await screen.findByText('Private repository analysis is off')).toBeVisible();
    expect(screen.getByText('Private excluded')).toBeVisible();
    expect(screen.getByText(/2 repos eligible/)).toBeVisible();
  });

  it('submits the applied oldest-push date', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByRole('checkbox', { name: 'TypeScript' });

    await user.type(
      screen.getByLabelText('Oldest push date (optional)'),
      '2026-01-01',
    );
    await user.click(screen.getByRole('button', { name: 'Apply filters' }));
    await user.click(
      screen.getByRole('button', { name: 'Analyze selected repos' }),
    );

    await waitFor(() =>
      expect(startAnalysis).toHaveBeenCalledWith(
        expect.objectContaining({ since: '2026-01-01' }),
      ),
    );
  });

  it('forces a GitHub refresh from the explicit action', async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.click(
      await screen.findByRole('button', { name: 'Refresh from GitHub' }),
    );

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('keeps cached cards visible when a background refresh fails', async () => {
    vi.mocked(useRepositoryCache).mockReturnValue({
      ...vi.mocked(useRepositoryCache)(),
      refreshError: 'GitHub unavailable',
    });

    renderPanel();

    expect(await screen.findByText('GitHub unavailable')).toBeVisible();
    expect(screen.getByText('typed')).toBeVisible();
  });

  it('shows an explicit refresh action after a successful empty sync', async () => {
    vi.mocked(useRepositoryCache).mockReturnValue({
      repos: [],
      sync: {
        lastSyncedAt: '2026-07-26T00:00:00.000Z',
        stale: false,
        refreshing: false,
      },
      loading: false,
      refreshing: false,
      blockingError: null,
      refreshError: null,
      refresh,
    });

    renderPanel();

    expect(
      await screen.findByRole('button', { name: 'Refresh from GitHub' }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'No repositories are available. Refresh from GitHub to sync them.',
      ),
    ).toBeVisible();
  });
});
