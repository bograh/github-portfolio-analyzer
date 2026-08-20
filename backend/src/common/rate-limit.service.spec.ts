import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  const redis = { eval: jest.fn() };
  const queue = { client: redis };
  const config = {
    get: jest.fn((key: string, fallback: number) => fallback),
  };
  let service: RateLimitService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RateLimitService(queue as never, config as never);
  });

  it('allows an atomic fixed-window request and returns retry guidance', async () => {
    redis.eval.mockResolvedValue([1, 5, 321]);

    await expect(service.consume('user-1', 'repo-refresh')).resolves.toEqual({
      remaining: 5,
      retryAfterSeconds: 321,
    });

    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('INCR'),
      1,
      expect.stringContaining('rate-limit:repo-refresh:user-1:'),
      '6',
      '3600',
    );
  });

  it('rejects an exhausted fixed window with a 429 and retry metadata', async () => {
    redis.eval.mockResolvedValue([0, 0, 42]);

    await expect(service.consume('user-1', 'repo-refresh')).rejects.toMatchObject(
      {
        status: 429,
        response: { retryAfterSeconds: 42 },
      },
    );
  });

  it('fails closed for expensive actions when Redis is unavailable', async () => {
    redis.eval.mockRejectedValue(new Error('connection refused'));

    await expect(service.consume('user-1', 'analysis-start')).rejects.toMatchObject(
      { status: 503 },
    );
  });

  it('acquires an active-analysis slot without mixing users', async () => {
    redis.eval.mockResolvedValue([1, 1, 3600]);

    await expect(service.acquireActive('user-1')).resolves.toEqual(
      expect.any(String),
    );
    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('SADD'),
      1,
      'active-analysis:user-1',
      '2',
      '86400',
      expect.any(String),
    );
  });
});
