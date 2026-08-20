'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  listRepos,
  refreshRepos,
  type Repo,
  type RepoCacheState,
} from '@/lib/api';

const REFRESH_POLL_INTERVAL_MS = 1_000;
const MAX_REFRESH_POLLS = 120;

export interface RepositoryCacheView {
  repos: Repo[];
  sync: RepoCacheState | null;
  loading: boolean;
  refreshing: boolean;
  blockingError: string | null;
  refreshError: string | null;
  refresh: () => Promise<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Repository refresh failed';
}

function isRefreshConflict(error: unknown): boolean {
  return (
    (error instanceof ApiError && error.status === 409) ||
    (error instanceof Error && /^API error 409:/.test(error.message))
  );
}

async function loadEveryCachedRepo(): Promise<{
  repos: Repo[];
  sync: RepoCacheState;
}> {
  const repos: Repo[] = [];
  let page = 1;
  let sync: RepoCacheState | null = null;
  while (true) {
    const result = await listRepos(page, 100);
    repos.push(...result.repos);
    sync ??= result.sync;
    if (!result.hasMore) {
      return { repos, sync };
    }
    page += 1;
  }
}

export function useRepositoryCache(): RepositoryCacheView {
  const [repos, setRepos] = useState<Repo[]>([]);
  const [sync, setSync] = useState<RepoCacheState | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [blockingError, setBlockingError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const reposRef = useRef<Repo[]>([]);
  const syncRef = useRef<RepoCacheState | null>(null);
  const autoRefreshKey = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applySnapshot = useCallback(
    (snapshot: { repos: Repo[]; sync: RepoCacheState }) => {
      reposRef.current = snapshot.repos;
      syncRef.current = snapshot.sync;
      setRepos(snapshot.repos);
      setSync(snapshot.sync);
      setBlockingError(null);
    },
    [],
  );

  const waitForPollInterval = useCallback(
    () =>
      new Promise<void>((resolve) => {
        pollTimerRef.current = setTimeout(() => {
          pollTimerRef.current = null;
          resolve();
        }, REFRESH_POLL_INTERVAL_MS);
      }),
    [],
  );

  const pollUntilRefreshCompletes = useCallback(async () => {
    for (let attempt = 0; attempt < MAX_REFRESH_POLLS; attempt += 1) {
      await waitForPollInterval();
      if (!mountedRef.current) return;
      const snapshot = await loadEveryCachedRepo();
      if (!mountedRef.current) return;
      applySnapshot(snapshot);
      if (!snapshot.sync.refreshing) return;
    }
    throw new Error('Repository refresh timed out');
  }, [applySnapshot, waitForPollInterval]);

  const reportRefreshFailure = useCallback((error: unknown) => {
    const message = errorMessage(error);
    if (
      reposRef.current.length === 0 &&
      syncRef.current?.lastSyncedAt === null
    ) {
      setBlockingError(message);
    } else {
      setRefreshError(message);
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await refreshRepos();
      applySnapshot(await loadEveryCachedRepo());
    } catch (error: unknown) {
      if (isRefreshConflict(error)) {
        try {
          await pollUntilRefreshCompletes();
        } catch (pollError: unknown) {
          reportRefreshFailure(pollError);
        }
      } else {
        reportRefreshFailure(error);
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [applySnapshot, pollUntilRefreshCompletes, reportRefreshFailure]);

  useEffect(() => {
    let cancelled = false;
    mountedRef.current = true;
    void loadEveryCachedRepo()
      .then((snapshot) => {
        if (cancelled) return;
        applySnapshot(snapshot);
        const key = snapshot.sync.lastSyncedAt ?? 'never';
        if (snapshot.sync.refreshing) {
          setLoading(snapshot.sync.lastSyncedAt === null);
          setRefreshing(true);
          void pollUntilRefreshCompletes()
            .catch(reportRefreshFailure)
            .finally(() => {
              if (mountedRef.current) {
                setLoading(false);
                setRefreshing(false);
              }
            });
          return;
        }
        if (
          snapshot.sync.stale &&
          autoRefreshKey.current !== key
        ) {
          autoRefreshKey.current = key;
          setLoading(snapshot.sync.lastSyncedAt === null);
          void refresh();
          return;
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setBlockingError(errorMessage(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
      mountedRef.current = false;
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [
    applySnapshot,
    pollUntilRefreshCompletes,
    refresh,
    reportRefreshFailure,
  ]);

  return {
    repos,
    sync,
    loading,
    refreshing,
    blockingError,
    refreshError,
    refresh,
  };
}
