import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PASS2_QUEUE } from '../analysis/pass2.constants';
import { RateLimitGuard } from './rate-limit.guard';
import { RateLimitService } from './rate-limit.service';

@Global()
@Module({
  imports: [BullModule.registerQueue({ name: PASS2_QUEUE })],
  providers: [RateLimitService, RateLimitGuard],
  exports: [RateLimitService, RateLimitGuard],
})
export class RateLimitModule {}
