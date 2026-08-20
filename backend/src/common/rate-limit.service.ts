import {
  Injectable,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import type { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import { PASS2_QUEUE } from '../analysis/pass2.constants';

export type LimitedAction = 'repo-refresh' | 'analysis-start';

interface RedisTransaction {
  srem(key: string, member: string): RedisTransaction;
  sadd(key: string, member: string): RedisTransaction;
  expire(key: string, seconds: number): RedisTransaction;
  exec(): Promise<unknown>;
}

interface RedisCommands {
  eval(script: string, keyCount: number, ...args: string[]): Promise<unknown>;
  multi(): RedisTransaction;
  srem(key: string, member: string): Promise<unknown>;
}

export class RateLimitExceededException extends HttpException {
  constructor(message: string, retryAfterSeconds: number) {
    super({ error: message, retryAfterSeconds }, HttpStatus.TOO_MANY_REQUESTS);
  }
}

const WINDOW_LIMITS: Record<LimitedAction, { limit: number; seconds: number }> =
  {
    'repo-refresh': { limit: 6, seconds: 60 * 60 },
    'analysis-start': { limit: 10, seconds: 24 * 60 * 60 },
  };

const CONSUME_SCRIPT = `
  local value = redis.call('INCR', KEYS[1])
  if value == 1 then redis.call('EXPIRE', KEYS[1], ARGV[2]) end
  local ttl = redis.call('TTL', KEYS[1])
  if value > tonumber(ARGV[1]) then return {0, 0, ttl} end
  return {1, tonumber(ARGV[1]) - value, ttl}
`;

const ACQUIRE_ACTIVE_SCRIPT = `
  local added = redis.call('SADD', KEYS[1], ARGV[3])
  local active = redis.call('SCARD', KEYS[1])
  if active > tonumber(ARGV[1]) then
    if added == 1 then redis.call('SREM', KEYS[1], ARGV[3]) end
    return {0, active - 1, redis.call('TTL', KEYS[1])}
  end
  redis.call('EXPIRE', KEYS[1], ARGV[2])
  return {1, active, redis.call('TTL', KEYS[1])}
`;

@Injectable()
export class RateLimitService {
  constructor(
    @InjectQueue(PASS2_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  private async redis(): Promise<RedisCommands> {
    return (await this.queue.client) as unknown as RedisCommands;
  }

  async consume(
    userId: string,
    action: LimitedAction,
  ): Promise<{ remaining: number; retryAfterSeconds: number }> {
    const configured = WINDOW_LIMITS[action];
    const limit = this.config.get<number>(
      action === 'repo-refresh'
        ? 'RATE_LIMIT_REPO_REFRESH_PER_HOUR'
        : 'RATE_LIMIT_ANALYSIS_START_PER_DAY',
      configured.limit,
    );
    const windowId = Math.floor(Date.now() / (configured.seconds * 1000));
    const key = `rate-limit:${action}:${userId}:${windowId}`;
    try {
      const result = (await (
        await this.redis()
      ).eval(
        CONSUME_SCRIPT,
        1,
        key,
        String(limit),
        String(configured.seconds),
      )) as [number, number, number];
      const [allowed, remaining, ttl] = result;
      if (allowed !== 1) {
        throw new RateLimitExceededException(
          'Rate limit exceeded',
          Math.max(1, ttl),
        );
      }
      return { remaining, retryAfterSeconds: Math.max(1, ttl) };
    } catch (error) {
      if (error instanceof RateLimitExceededException) throw error;
      throw new ServiceUnavailableException(
        'Rate limiting is temporarily unavailable',
      );
    }
  }

  async acquireActive(userId: string): Promise<string> {
    const slotId = randomUUID();
    const limit = this.config.get<number>('ANALYSIS_MAX_ACTIVE_PER_USER', 2);
    try {
      const result = (await (
        await this.redis()
      ).eval(
        ACQUIRE_ACTIVE_SCRIPT,
        1,
        `active-analysis:${userId}`,
        String(limit),
        '86400',
        slotId,
      )) as [number, number, number];
      if (result[0] !== 1) {
        throw new RateLimitExceededException(
          'Too many active analyses',
          Math.max(1, result[2]),
        );
      }
      return slotId;
    } catch (error) {
      if (error instanceof RateLimitExceededException) throw error;
      throw new ServiceUnavailableException(
        'Active analysis limiting is temporarily unavailable',
      );
    }
  }

  async bindActive(
    userId: string,
    slotId: string,
    jobId: string,
  ): Promise<void> {
    await (
      await this.redis()
    )
      .multi()
      .srem(`active-analysis:${userId}`, slotId)
      .sadd(`active-analysis:${userId}`, jobId)
      .expire(`active-analysis:${userId}`, 86400)
      .exec();
  }

  async releaseActive(userId: string, jobId: string): Promise<void> {
    try {
      await (await this.redis()).srem(`active-analysis:${userId}`, jobId);
    } catch {
      // Release is best-effort; the admission path remains fail-closed.
    }
  }
}
