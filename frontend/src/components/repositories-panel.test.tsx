import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getGithubAccess,
  listRepos,
  startAnalysis,
  type Repo,
} from '@/lib/api';
import { RepositoriesPanel } from './repositories-panel';
import { ToastProvider } from './toast';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    getGithubAccess: vi.fn(),
    listRepos: vi.fn(),
    startAnalysis: vi.fn(),
  };
});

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
    vi.mocked(listRepos).mockResolvedValue({ repos, hasMore: false });
    vi.mocked(getGithubAccess).mockResolvedValue({
      selection: 'selected',
      installationUrl:
        'https://github.com/apps/example/installations/new',
    });
    vi.mocked(startAnalysis).mockResolvedValue({
      jobId: 'job-1',
      candidateCount: 3,
    });
  });

  it('submits every selected language and shows private access guidance', async () => {
    const user = userEvent.setup();
    const { onAnalysisStarted } = renderPanel();

    expect(
      await screen.findByRole('link', { name: /change github access/i }),
    ).toHaveAttribute(
      'href',
      'https://github.com/apps/example/installations/new',
    );
    expect(screen.getByText('Private')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Analyze repos' }));

    await waitFor(() => {
      expect(startAnalysis).toHaveBeenCalledWith({
        since: undefined,
        languages: ['Go', 'TypeScript', null],
      });
    });
    expect(onAnalysisStarted).toHaveBeenCalledWith('job-1');
  });

  it('disables analysis after clearing every language', async () => {
    const user = userEvent.setup();
    renderPanel();
    await screen.findByRole('checkbox', { name: 'TypeScript' });

    await user.click(screen.getByRole('button', { name: 'Clear languages' }));

    expect(screen.getByRole('button', { name: 'Analyze repos' })).toBeDisabled();
  });

  it('offers to install a missing GitHub App', async () => {
    vi.mocked(getGithubAccess).mockResolvedValue({
      selection: 'missing',
      installationUrl:
        'https://github.com/apps/portfolioanalyzer/installations/new',
    });

    renderPanel();

    expect(
      await screen.findByRole('link', { name: /install github app/i }),
    ).toHaveAttribute(
      'href',
      'https://github.com/apps/portfolioanalyzer/installations/new',
    );
  });

  it('loads every repository page before deriving languages', async () => {
    vi.mocked(listRepos)
      .mockResolvedValueOnce({
        repos: [repos[1]],
        hasMore: true,
      })
      .mockResolvedValueOnce({
        repos: [
          {
            ...repos[0],
            githubId: 4,
            name: 'rust',
            fullName: 'octocat/rust',
            language: 'Rust',
          },
        ],
        hasMore: false,
      });
    renderPanel();

    expect(
      await screen.findByRole('checkbox', { name: 'Rust' }),
    ).toBeChecked();
    expect(listRepos).toHaveBeenNthCalledWith(1, 1, 100, undefined);
    expect(listRepos).toHaveBeenNthCalledWith(2, 2, 100, undefined);
  });
});
