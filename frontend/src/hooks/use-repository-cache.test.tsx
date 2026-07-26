import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listRepos,
  refreshRepos,
  type ListReposResponse,
  type Repo,
} from '@/lib/api';
import { useRepositoryCache } from './use-repository-cache';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    listRepos: vi.fn(),
    refreshRepos: vi.fn(),
  };
});

const repo: Repo = {
  githubId: 1,
  name: 'cached',
  fullName: 'octocat/cached',
  description: null,
  language: 'TypeScript',
  size: 10,
  stargazersCount: 0,
  fork: false,
  archived: false,
  private: true,
  pushedAt: '2026-07-25T00:00:00Z',
};

function response(
  stale: boolean,
  repos: Repo[] = [repo],
): ListReposResponse {
  return {
    repos,
    hasMore: false,
    sync: {
      lastSyncedAt: stale ? null : '2026-07-26T00:00:00.000Z',
      stale,
      refreshing: false,
    },
  };
}

describe('useRepositoryCache', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(refreshRepos).mockResolvedValue({
      count: 1,
      lastSyncedAt: '2026-07-26T00:00:00.000Z',
    });
  });

  it('renders a fresh cached page without refreshing GitHub', async () => {
    vi.mocked(listRepos).mockResolvedValue(response(false));

    const { result } = renderHook(() => useRepositoryCache());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.repos).toEqual([repo]);
    expect(refreshRepos).not.toHaveBeenCalled();
  });

  it('renders stale cache, refreshes once, and reloads cached pages', async () => {
    vi.mocked(listRepos)
      .mockResolvedValueOnce(response(true))
      .mockResolvedValueOnce(response(false, [{ ...repo, name: 'fresh' }]));

    const { result } = renderHook(() => useRepositoryCache());

    await waitFor(() => expect(refreshRepos).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(result.current.repos[0]?.name).toBe('fresh'),
    );
    expect(listRepos).toHaveBeenCalledTimes(2);
  });

  it('preserves stale cache when background refresh fails', async () => {
    vi.mocked(listRepos).mockResolvedValue(response(true));
    vi.mocked(refreshRepos).mockRejectedValue(new Error('GitHub unavailable'));

    const { result } = renderHook(() => useRepositoryCache());

    await waitFor(() =>
      expect(result.current.refreshError).toBe('GitHub unavailable'),
    );
    expect(result.current.repos).toEqual([repo]);
    expect(result.current.blockingError).toBeNull();
  });

  it('explicitly refreshes a fresh cache and reloads it', async () => {
    vi.mocked(listRepos)
      .mockResolvedValueOnce(response(false))
      .mockResolvedValueOnce(response(false, [{ ...repo, name: 'fresh' }]));
    const { result } = renderHook(() => useRepositoryCache());
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => result.current.refresh());

    expect(refreshRepos).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(result.current.repos[0]?.name).toBe('fresh'));
  });
});
