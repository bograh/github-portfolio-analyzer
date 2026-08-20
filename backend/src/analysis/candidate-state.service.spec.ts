import type { EntityManager } from 'typeorm';
import { CandidateStateService } from './candidate-state.service';
import { AnalysisCandidate } from '../database/entities/analysis-candidate.entity';

function updateResult(affected: number | null) {
  return {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected }),
  };
}

function serviceWith(manager: Partial<EntityManager>): CandidateStateService {
  const transaction = jest.fn(
    async (callback: (entityManager: EntityManager) => Promise<unknown>) =>
      callback(manager as EntityManager),
  );
  return new CandidateStateService({ transaction } as never);
}

describe('CandidateStateService', () => {
  it('claims a queued candidate exactly once', async () => {
    const update = updateResult(1);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await expect(service.claim('candidate-1')).resolves.toBe(true);
    expect(update.andWhere).toHaveBeenCalledWith('status = :status', {
      status: 'queued',
    });
  });

  it('rejects a duplicate claim without changing terminal state', async () => {
    const update = updateResult(0);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await expect(service.claim('candidate-1')).resolves.toBe(false);
  });

  it('does not let a stale completion overwrite cancellation', async () => {
    const update = updateResult(0);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await expect(service.complete('candidate-1')).resolves.toBe(false);
    expect(update.andWhere).toHaveBeenCalledWith('status = :status', {
      status: 'running',
    });
  });

  it('sanitizes and bounds persisted failure details', async () => {
    const update = updateResult(1);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await service.fail('candidate-1', {
      category: 'provider_error',
      message:
        'Request https://secret.example/token?abc=def\nconst apiKey = "raw-source"',
    });

    expect(update.set).toHaveBeenCalledWith(
      expect.objectContaining({
        failureCategory: 'provider_error',
        // Jest asymmetric matchers are intentionally untyped.
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        failureMessage: expect.not.stringContaining('https://'),
      }),
    );
  });

  it('cancels only unfinished candidates', async () => {
    const update = updateResult(2);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await expect(service.cancelUnfinished('job-1')).resolves.toBe(2);
    expect(update.andWhere).toHaveBeenCalledWith('status IN (:...statuses)', {
      statuses: ['queued', 'running'],
    });
  });

  it('resets failed and cancelled candidates for a retry', async () => {
    const update = updateResult(2);
    const service = serviceWith({ createQueryBuilder: jest.fn(() => update) });

    await expect(service.resetRetryable('job-1')).resolves.toBe(2);
    expect(update.andWhere).toHaveBeenCalledWith('status IN (:...statuses)', {
      statuses: ['failed', 'cancelled'],
    });
  });

  it('reconciles terminal candidate counts into the parent job', async () => {
    const candidateRepo = {
      createQueryBuilder: jest.fn(() => ({
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue([
          { status: 'completed', count: '2' },
          { status: 'failed', count: '1' },
        ]),
      })),
    };
    const jobRepo = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 'job-1', status: 'pass2_started' }),
      save: jest.fn(),
    };
    const service = new CandidateStateService({
      transaction: async (
        callback: (manager: EntityManager) => Promise<unknown>,
      ) =>
        callback({
          getRepository: (entity: unknown) =>
            entity === AnalysisCandidate ? candidateRepo : jobRepo,
        } as never),
    } as never);

    await service.reconcileJob('job-1');

    expect(jobRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        completedCount: 2,
        failedCount: 1,
        status: 'pass2_complete',
      }),
    );
  });
});
