'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  listRepos,
  refreshRepos,
  type Repo,
  type RepoCacheState,
} from '@/lib/api';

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
  const autoRefreshKey = useRef<string | null>(null);

  const applySnapshot = useCallback(
    (snapshot: { repos: Repo[]; sync: RepoCacheState }) => {
      reposRef.current = snapshot.repos;
      setRepos(snapshot.repos);
      setSync(snapshot.sync);
      setBlockingError(null);
    },
    [],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshError(null);
    try {
      await refreshRepos();
      applySnapshot(await loadEveryCachedRepo());
    } catch (error: unknown) {
      const message = errorMessage(error);
      if (reposRef.current.length === 0) {
        setBlockingError(message);
      } else {
        setRefreshError(message);
      }
    } finally {
      setRefreshing(false);
    }
  }, [applySnapshot]);

  useEffect(() => {
    let cancelled = false;
    void loadEveryCachedRepo()
      .then((snapshot) => {
        if (cancelled) return;
        applySnapshot(snapshot);
        setLoading(false);
        const key = snapshot.sync.lastSyncedAt ?? 'never';
        if (
          snapshot.sync.stale &&
          !snapshot.sync.refreshing &&
          autoRefreshKey.current !== key
        ) {
          autoRefreshKey.current = key;
          void refresh();
        }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setBlockingError(errorMessage(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applySnapshot, refresh]);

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
