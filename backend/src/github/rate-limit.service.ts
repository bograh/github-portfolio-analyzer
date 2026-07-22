import { Injectable } from '@nestjs/common';
import { Octokit } from 'octokit';

export interface RateLimitStatus {
  limit: number;
  remaining: number;
  used: number;
  resetAt: string;
}

@Injectable()
export class RateLimitService {
  /**
   * Report the authenticated user's core GitHub API rate-limit status so the
   * UI can warn before kicking off a large analysis run.
   */
  async checkLimit(accessToken: string): Promise<RateLimitStatus> {
    const octokit = new Octokit({ auth: accessToken });
    const response = await octokit.request('GET /rate_limit');
    const core = response.data.resources.core;
    return {
      limit: core.limit,
      remaining: core.remaining,
      used: core.used,
      resetAt: new Date(core.reset * 1000).toISOString(),
    };
  }
}
