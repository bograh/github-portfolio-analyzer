import { Injectable, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AnalysisCandidate,
  type CandidateStatus,
} from '../database/entities/analysis-candidate.entity';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { RateLimitService } from '../common/rate-limit.service';

export interface CandidateFailure {
  category: string;
  message: string;
}

@Injectable()
export class CandidateStateService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly rateLimits?: RateLimitService,
  ) {}

  async createCandidates(jobId: string, repoIds: string[]): Promise<void> {
    if (repoIds.length === 0) return;
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(AnalysisCandidate).upsert(
        repoIds.map((repoId) => ({ jobId, repoId, status: 'queued' as const })),
        {
          conflictPaths: ['jobId', 'repoId'],
          skipUpdateIfNoValuesChanged: true,
        },
      );
    });
  }

  async claim(candidateId: string): Promise<boolean> {
    return this.dataSource.transaction((manager) =>
      this.transition(manager, candidateId, ['queued'], {
        status: 'running',
        startedAt: new Date(),
        // TypeORM accepts SQL expressions in update payloads; keep the escape
        // hatch local to this atomic counter increment.
        attempts: (() => '"attempts" + 1') as never,
      }),
    );
  }

  async claimByJobRepo(jobId: string, repoId: string): Promise<string | null> {
    return this.dataSource.transaction(async (manager) => {
      const candidate = await manager.getRepository(AnalysisCandidate).findOne({
        where: { jobId, repoId },
      });
      if (
        !candidate ||
        !(await this.transition(manager, candidate.id, ['queued'], {
          status: 'running',
          startedAt: new Date(),
          attempts: (() => '"attempts" + 1') as never,
        }))
      ) {
        return null;
      }
      return candidate.id;
    });
  }

  async complete(candidateId: string): Promise<boolean> {
    return this.dataSource.transaction((manager) =>
      this.transition(manager, candidateId, ['running'], {
        status: 'completed',
        finishedAt: new Date(),
      }),
    );
  }

  async completeByJobRepo(jobId: string, repoId: string): Promise<boolean> {
    return this.transitionByJobRepo(jobId, repoId, ['running'], {
      status: 'completed',
      finishedAt: new Date(),
    });
  }

  async fail(candidateId: string, failure: CandidateFailure): Promise<boolean> {
    return this.dataSource.transaction((manager) =>
      this.transition(manager, candidateId, ['running'], {
        status: 'failed',
        finishedAt: new Date(),
        failureCategory: failure.category.slice(0, 64),
        failureMessage: sanitizeFailureMessage(failure.message),
      }),
    );
  }

  async failByJobRepo(
    jobId: string,
    repoId: string,
    failure: CandidateFailure,
  ): Promise<boolean> {
    return this.transitionByJobRepo(jobId, repoId, ['running'], {
      status: 'failed',
      finishedAt: new Date(),
      failureCategory: failure.category.slice(0, 64),
      failureMessage: sanitizeFailureMessage(failure.message),
    });
  }

  async releaseForRetry(jobId: string, repoId: string): Promise<boolean> {
    return this.transitionByJobRepo(jobId, repoId, ['running'], {
      status: 'queued',
      startedAt: null,
    });
  }

  async cancelUnfinished(jobId: string): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(AnalysisCandidate)
        .set({ status: 'cancelled', finishedAt: new Date() })
        .where('"jobId" = :jobId', { jobId })
        .andWhere('status IN (:...statuses)', {
          statuses: ['queued', 'running'],
        })
        .execute();
      return result.affected ?? 0;
    });
  }

  async resetRetryable(jobId: string): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(AnalysisCandidate)
        .set({
          status: 'queued',
          startedAt: null,
          finishedAt: null,
          failureCategory: null,
          failureMessage: null,
        })
        .where('"jobId" = :jobId', { jobId })
        .andWhere('status IN (:...statuses)', {
          statuses: ['failed', 'cancelled'],
        })
        .execute();
      return result.affected ?? 0;
    });
  }

  async reconcileJob(jobId: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const rows = await manager
        .getRepository(AnalysisCandidate)
        .createQueryBuilder('candidate')
        .select('candidate.status', 'status')
        .addSelect('COUNT(*)', 'count')
        .where('candidate.jobId = :jobId', { jobId })
        .groupBy('candidate.status')
        .getRawMany<{ status: CandidateStatus; count: string }>();
      const counts = new Map(
        rows.map((row) => [row.status, Number(row.count)]),
      );
      const jobRepo = manager.getRepository(AnalysisJob);
      const job = await jobRepo.findOne({ where: { id: jobId } });
      if (!job) return;

      job.candidateCount = [...counts.values()].reduce(
        (sum, count) => sum + count,
        0,
      );
      job.completedCount = counts.get('completed') ?? 0;
      job.failedCount = counts.get('failed') ?? 0;
      const unfinished =
        (counts.get('queued') ?? 0) + (counts.get('running') ?? 0);
      if (job.status === 'pass2_started' && unfinished === 0) {
        job.status = 'pass2_complete';
        await this.rateLimits?.releaseActive(job.userId, job.id);
      }
      await jobRepo.save(job);
    });
  }

  private async transition(
    manager: EntityManager,
    candidateId: string,
    from: CandidateStatus[],
    values: Partial<AnalysisCandidate>,
  ): Promise<boolean> {
    const result = await manager
      .createQueryBuilder()
      .update(AnalysisCandidate)
      .set(values)
      .where('id = :candidateId', { candidateId })
      .andWhere('status = :status', { status: from[0] })
      .execute();
    return result.affected === 1;
  }

  private async transitionByJobRepo(
    jobId: string,
    repoId: string,
    from: CandidateStatus[],
    values: Partial<AnalysisCandidate>,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const result = await manager
        .createQueryBuilder()
        .update(AnalysisCandidate)
        .set(values)
        .where('"jobId" = :jobId', { jobId })
        .andWhere('"repoId" = :repoId', { repoId })
        .andWhere('status = :status', { status: from[0] })
        .execute();
      return result.affected === 1;
    });
  }
}

function sanitizeFailureMessage(message: string): string {
  return message
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/(?:token|secret|api[_-]?key)\s*[:=]\s*\S+/gi, '[redacted]')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 500);
}
