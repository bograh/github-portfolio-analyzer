export interface CachedResource<T> {
  data: T;
  stale: boolean;
}

export interface RequestCacheOptions {
  ttlMs?: number;
}

interface CacheEntry<T> {
  data?: T;
  updatedAt: number;
  pending?: Promise<T>;
}

const DEFAULT_TTL_MS = 15_000;

/** Small client-only cache for idempotent reads. Mutations never enter it. */
export class RequestCache {
  private readonly entries = new Map<string, CacheEntry<unknown>>();

  async get<T>(
    key: string,
    loader: () => Promise<T>,
    options: RequestCacheOptions = {},
  ): Promise<CachedResource<T>> {
    const ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    const entry = this.entries.get(key) as CacheEntry<T> | undefined;
    const isFresh =
      entry?.data !== undefined && Date.now() - entry.updatedAt <= ttlMs;
    if (isFresh) return { data: entry.data as T, stale: false };

    if (entry?.data !== undefined) {
      void this.fetch(key, loader, entry);
      return { data: entry.data, stale: true };
    }
    const data = await this.fetch(key, loader, entry ?? { updatedAt: 0 });
    return { data, stale: false };
  }

  invalidate(prefix: string): void {
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
  }

  clear(): void {
    this.entries.clear();
  }

  private async fetch<T>(
    key: string,
    loader: () => Promise<T>,
    entry: CacheEntry<T>,
  ): Promise<T> {
    if (entry.pending) return entry.pending;
    const pending = loader().then(
      (data) => {
        entry.data = data;
        entry.updatedAt = Date.now();
        entry.pending = undefined;
        this.entries.set(key, entry);
        return data;
      },
      (error: unknown) => {
        entry.pending = undefined;
        if (entry.data !== undefined) this.entries.set(key, entry);
        else this.entries.delete(key);
        throw error;
      },
    );
    entry.pending = pending;
    this.entries.set(key, entry);
    return pending;
  }
}

export const requestCache = new RequestCache();
