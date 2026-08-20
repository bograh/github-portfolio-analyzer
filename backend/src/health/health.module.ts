import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { PASS2_QUEUE } from '../analysis/pass2.constants';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

@Module({
  imports: [BullModule.registerQueue({ name: PASS2_QUEUE })],
  controllers: [HealthController],
  providers: [HealthService],
})
export class HealthModule {}
