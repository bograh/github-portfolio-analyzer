import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { AnalysisModule } from '../analysis/analysis.module';
import { PASS2_QUEUE } from '../analysis/pass2.constants';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { AnalysisProcessor } from './analysis.processor';

@Module({
  imports: [
    TypeOrmModule.forFeature([AnalysisJob]),
    BullModule.registerQueue({ name: PASS2_QUEUE }),
    AnalysisModule,
  ],
  providers: [AnalysisProcessor],
})
export class JobsModule {}
