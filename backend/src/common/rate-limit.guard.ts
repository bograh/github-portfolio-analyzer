import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/types';
import { RATE_LIMIT_ACTION } from './rate-limit.decorator';
import { RateLimitService, type LimitedAction } from './rate-limit.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly rateLimits: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const action = this.reflector.getAllAndOverride<LimitedAction>(
      RATE_LIMIT_ACTION,
      [context.getHandler(), context.getClass()],
    );
    if (!action) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    await this.rateLimits.consume(request.user.sub, action);
    return true;
  }
}
