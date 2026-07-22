import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { AnalysisModule } from '../analysis/analysis.module';
import { PASS2_QUEUE } from '../analysis/pass2.constants';
import { AnalysisProcessor } from './analysis.processor';

@Module({
  imports: [
    BullModule.registerQueue({ name: PASS2_QUEUE }),
    AnalysisModule,
  ],
  providers: [AnalysisProcessor],
})
export class JobsModule {}
