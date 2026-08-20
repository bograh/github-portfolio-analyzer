import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, checkAuth } from './api';

describe('API error classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('returns null only for an unauthenticated auth check', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(401, 'No session')));

    await expect(checkAuth()).resolves.toBeNull();
  });

  it.each([
    [403, 'forbidden'],
    [422, 'invalid'],
    [429, 'rate_limited'],
    [503, 'server'],
  ] as const)('classifies HTTP %i as %s', async (status, kind) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(status, 'failure')));

    await expect(checkAuth()).rejects.toMatchObject({ kind });
  });

  it('classifies a network failure without treating it as a logout', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(checkAuth()).rejects.toMatchObject({ kind: 'network' });
  });

  it('preserves bounded retry guidance for rate-limited responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(response(429, 'slow down', { 'Retry-After': '12' })),
    );

    await expect(checkAuth()).rejects.toEqual(
      expect.objectContaining<ApiError>({ kind: 'rate_limited', retryAfterSeconds: 12 }),
    );
  });
});

function response(status: number, body: string, headers?: Record<string, string>): Response {
  return new Response(body, { status, headers });
}
