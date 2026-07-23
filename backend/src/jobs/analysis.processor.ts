import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Job } from 'bullmq';
import { AnalysisService } from '../analysis/analysis.service';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { PASS2_QUEUE, type Pass2JobData } from '../analysis/pass2.constants';

const CONCURRENCY = 3;

@Processor(PASS2_QUEUE, { concurrency: CONCURRENCY })
export class AnalysisProcessor extends WorkerHost {
  private readonly logger = new Logger(AnalysisProcessor.name);

  constructor(
    private readonly analysisService: AnalysisService,
    @InjectRepository(AnalysisJob)
    private readonly jobRepo: Repository<AnalysisJob>,
  ) {
    super();
  }

  async process(job: Job<Pass2JobData>): Promise<void> {
    const { jobId, repoId } = job.data;

    const analysisJob = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!analysisJob || analysisJob.status === 'cancelled') {
      return;
    }

    await this.analysisService.processPass2Job(jobId, repoId);
  }

  @OnWorkerEvent('completed')
  async onCompleted(job: Job<Pass2JobData>): Promise<void> {
    await this.analysisService.recordCandidateResult(job.data.jobId, true);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<Pass2JobData>, error: Error): Promise<void> {
    const attempts = job.opts.attempts ?? 1;
    // 'failed' fires on every attempt; only count the final, permanent failure.
    if (job.attemptsMade < attempts) {
      this.logger.warn(
        `Pass 2 job for repo ${job.data.repoId} failed (attempt ${job.attemptsMade}/${attempts}): ${error.message}`,
      );
      return;
    }
    this.logger.error(
      `Pass 2 job for repo ${job.data.repoId} permanently failed: ${error.message}`,
    );
    await this.analysisService.recordCandidateResult(job.data.jobId, false);
  }
}
