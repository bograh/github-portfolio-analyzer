import { SetMetadata } from '@nestjs/common';
import type { LimitedAction } from './rate-limit.service';

export const RATE_LIMIT_ACTION = 'rate_limit_action';
export const RateLimit = (action: LimitedAction) =>
  SetMetadata(RATE_LIMIT_ACTION, action);
