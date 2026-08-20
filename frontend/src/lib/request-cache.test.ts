import { describe, expect, it, vi } from 'vitest';
import { RequestCache } from './request-cache';

describe('RequestCache', () => {
  it('deduplicates concurrent requests for the same key', async () => {
    const cache = new RequestCache();
    const loader = vi.fn().mockResolvedValue({ value: 1 });

    const [first, second] = await Promise.all([
      cache.get('repos?page=1', loader),
      cache.get('repos?page=1', loader),
    ]);

    expect(first.data).toEqual({ value: 1 });
    expect(second.data).toEqual({ value: 1 });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('keeps stale data visible while a refresh is in flight', async () => {
    const cache = new RequestCache();
    await cache.get('repos?page=1', vi.fn().mockResolvedValue({ value: 1 }), {
      ttlMs: -1,
    });
    let resolve!: (value: { value: number }) => void;
    const loader = vi.fn(
      () => new Promise<{ value: number }>((done) => (resolve = done)),
    );

    const stale = await cache.get('repos?page=1', loader, { ttlMs: -1 });

    expect(stale.data).toEqual({ value: 1 });
    expect(stale.stale).toBe(true);
    resolve({ value: 2 });
  });

  it('invalidates matching cache keys', async () => {
    const cache = new RequestCache();
    const loader = vi.fn().mockResolvedValue({ value: 1 });
    await cache.get('repos?page=1', loader);

    cache.invalidate('repos');
    await cache.get('repos?page=1', loader);

    expect(loader).toHaveBeenCalledTimes(2);
  });
});
