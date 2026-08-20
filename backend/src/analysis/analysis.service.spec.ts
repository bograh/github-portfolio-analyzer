jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { getQueueToken } from '@nestjs/bullmq';
import { Repository } from 'typeorm';
import { AnalysisService } from './analysis.service';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { AnalysisCandidate } from '../database/entities/analysis-candidate.entity';
import { RateLimitService } from '../common/rate-limit.service';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';
import { LlmService } from './llm.service';
import { AuthService } from '../auth/auth.service';
import { ConsentService } from '../auth/consent.service';
import { PASS2_QUEUE } from './pass2.constants';
import { CandidateStateService } from './candidate-state.service';

describe('AnalysisService', () => {
  let service: AnalysisService;
  let mockJobRepo: Partial<Record<keyof Repository<AnalysisJob>, jest.Mock>>;
  let mockRepoRepo: Partial<Record<keyof Repository<Repo>, jest.Mock>>;
  let mockRepoAnalysisRepo: Partial<
    Record<keyof Repository<RepoAnalysis>, jest.Mock>
  >;
  let mockConnectionRepo: Partial<
    Record<keyof Repository<GithubConnection>, jest.Mock>
  >;
  let mockCandidateRepo: Partial<
    Record<keyof Repository<AnalysisCandidate>, jest.Mock>
  >;
  let mockQueue: { addBulk: jest.Mock };
  let lastEnqueued: Array<{ opts: { jobId?: string } }>;
  let mockGithubService: Partial<Record<keyof GithubService, jest.Mock>>;
  let mockScoringService: Partial<Record<keyof ScoringService, jest.Mock>>;
  let mockLlmService: Partial<Record<keyof LlmService, jest.Mock>>;
  let mockAuthService: Partial<Record<keyof AuthService, jest.Mock>>;
  let mockConsentService: Partial<Record<keyof ConsentService, jest.Mock>>;
  let mockCandidateState: Partial<
    Record<keyof CandidateStateService, jest.Mock>
  >;
  let mockRateLimits: Partial<Record<keyof RateLimitService, jest.Mock>>;
  let lastSavedJob: Partial<AnalysisJob>;
  let mockRepoQueryBuilder: {
    where: jest.Mock;
    andWhere: jest.Mock;
    getMany: jest.Mock;
  };

  beforeEach(async () => {
    lastSavedJob = {};

    mockJobRepo = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
      findAndCount: jest.fn(),
      increment: jest.fn(),
    };

    mockRepoRepo = {
      find: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    mockRepoQueryBuilder = {
      where: jest.fn(),
      andWhere: jest.fn(),
      getMany: jest.fn(),
    };
    mockRepoQueryBuilder.where.mockReturnValue(mockRepoQueryBuilder);
    mockRepoQueryBuilder.andWhere.mockReturnValue(mockRepoQueryBuilder);
    mockRepoRepo.createQueryBuilder!.mockReturnValue(mockRepoQueryBuilder);

    mockRepoAnalysisRepo = {
      findOne: jest.fn(),
      find: jest.fn(),
      create: jest.fn(),
      save: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    };

    mockConnectionRepo = {
      findOne: jest.fn(),
    };
    mockCandidateRepo = { find: jest.fn().mockResolvedValue([]) };

    mockQueue = {
      addBulk: jest.fn((jobs: Array<{ opts: { jobId?: string } }>) => {
        lastEnqueued = jobs;
        return Promise.resolve([]);
      }),
    };
    lastEnqueued = [];

    mockAuthService = {
      decryptToken: jest.fn(),
    };
    mockConsentService = {
      get: jest.fn(),
    };
    mockCandidateState = {
      createCandidates: jest.fn(),
      claimByJobRepo: jest.fn(),
      complete: jest.fn(),
      fail: jest.fn(),
      cancelUnfinished: jest.fn(),
      resetRetryable: jest.fn(),
      reconcileJob: jest.fn(),
    };
    mockRateLimits = { releaseActive: jest.fn() };

    mockGithubService = {
      fetchRepoContents: jest.fn(),
    };

    mockScoringService = {
      scoreHeuristic: jest.fn(),
      rank: jest.fn(),
    };

    mockLlmService = {
      analyzeRepo: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalysisService,
        {
          provide: getRepositoryToken(AnalysisJob),
          useValue: mockJobRepo,
        },
        {
          provide: getRepositoryToken(Repo),
          useValue: mockRepoRepo,
        },
        {
          provide: getRepositoryToken(RepoAnalysis),
          useValue: mockRepoAnalysisRepo,
        },
        {
          provide: getRepositoryToken(GithubConnection),
          useValue: mockConnectionRepo,
        },
        {
          provide: getRepositoryToken(AnalysisCandidate),
          useValue: mockCandidateRepo,
        },
        {
          provide: getQueueToken(PASS2_QUEUE),
          useValue: mockQueue,
        },
        {
          provide: GithubService,
          useValue: mockGithubService,
        },
        {
          provide: ScoringService,
          useValue: mockScoringService,
        },
        {
          provide: LlmService,
          useValue: mockLlmService,
        },
        {
          provide: AuthService,
          useValue: mockAuthService,
        },
        {
          provide: ConsentService,
          useValue: mockConsentService,
        },
        {
          provide: CandidateStateService,
          useValue: mockCandidateState,
        },
        {
          provide: RateLimitService,
          useValue: mockRateLimits,
        },
      ],
    }).compile();

    service = module.get<AnalysisService>(AnalysisService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('startAnalysis', () => {
    const startCachedAnalysis = (
      userId: string,
      languages: Array<string | null>,
      since?: string,
      includePrivate?: boolean,
    ): Promise<{ jobId: string; candidateCount: number }> =>
      (
        service as unknown as {
          startAnalysis(
            targetUserId: string,
            selectedLanguages: Array<string | null>,
            selectedSince?: string,
            includePrivate?: boolean,
          ): Promise<{ jobId: string; candidateCount: number }>;
        }
      ).startAnalysis(userId, languages, since, includePrivate);

    it('should create a job and complete pass 1', async () => {
      const mockJob: Partial<AnalysisJob> = {
        id: 'job-1',
        userId: 'user-1',
        status: 'queued',
        candidateRepoIds: null,
        candidateCount: 0,
        totalRepos: 0,
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const mockRepos: Partial<Repo>[] = [
        {
          id: 'repo-1',
          name: 'repo-a',
          fullName: 'user/repo-a',
          size: 1000,
          stargazersCount: 5,
          description: 'A'.repeat(200),
          fork: false,
          archived: false,
          pushedAt: new Date(),
        },
        {
          id: 'repo-2',
          name: 'repo-b',
          fullName: 'user/repo-b',
          size: 500,
          stargazersCount: 0,
          description: 'B',
          fork: false,
          archived: false,
          pushedAt: new Date(),
        },
        {
          id: 'repo-3',
          name: 'repo-c',
          fullName: 'user/repo-c',
          size: 100,
          stargazersCount: 0,
          fork: true,
          archived: false,
          pushedAt: new Date(),
        },
      ];

      mockJobRepo.create!.mockReturnValue(mockJob);
      mockJobRepo.save!.mockImplementation((job: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, job);
        return Promise.resolve(job);
      });
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockRepoQueryBuilder.getMany.mockResolvedValue(mockRepos);

      mockScoringService.scoreHeuristic!.mockImplementation(
        (repo: Partial<Repo>) => {
          if (repo.fork || repo.archived) return null;
          if (repo.id === 'repo-1') {
            return {
              recencyScore: 1.0,
              substanceScore: 1.0,
              readmeScore: 0.5,
              totalScore: 0.875,
            };
          }
          return {
            recencyScore: 1.0,
            substanceScore: 0.6,
            readmeScore: 0,
            totalScore: 0.59,
          };
        },
      );

      const result = await startCachedAnalysis('user-1', [null]);

      expect(mockJobRepo.create).toHaveBeenCalledWith({
        userId: 'user-1',
        status: 'queued',
        selectedLanguages: [null],
        selectedSince: null,
      });
      expect(mockScoringService.scoreHeuristic).toHaveBeenCalledTimes(3);

      expect(result).toHaveProperty('jobId', 'job-1');
      expect(result.candidateCount).toBe(2);

      expect(lastSavedJob.status).toBe('pass1_complete');
      expect(lastSavedJob.candidateCount).toBe(2);
      expect(lastSavedJob.totalRepos).toBe(3);
      expect(lastSavedJob.candidateRepoIds).toEqual(['repo-1', 'repo-2']);
      expect(mockCandidateState.createCandidates).toHaveBeenCalledWith(
        'job-1',
        ['repo-1', 'repo-2'],
      );
    });

    it('should set status to failed on error', async () => {
      const mockJob: Partial<AnalysisJob> = {
        id: 'job-1',
        userId: 'user-1',
        status: 'queued',
        candidateRepoIds: null,
        candidateCount: 0,
        totalRepos: 0,
        error: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockJobRepo.create!.mockReturnValue(mockJob);
      mockJobRepo.save!.mockImplementation((job: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, job);
        return Promise.resolve(job);
      });
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockRepoQueryBuilder.getMany.mockRejectedValue(
        new Error('Database error'),
      );

      await expect(startCachedAnalysis('user-1', [null])).rejects.toThrow(
        'Database error',
      );

      expect(lastSavedJob.status).toBe('failed');
      expect(lastSavedJob.error).toBe('Database error');
    });

    it('queries cached repositories with applied languages and date', async () => {
      const job = {
        id: 'job-1',
        userId: 'user-1',
        status: 'queued',
        selectedLanguages: [],
      } as Partial<AnalysisJob>;
      const repos = [
        { id: 'ts', language: 'TypeScript' },
        { id: 'go', language: 'Go' },
        { id: 'unknown', language: null },
      ] as Repo[];
      mockJobRepo.create!.mockImplementation((value: Partial<AnalysisJob>) =>
        Object.assign(job, value),
      );
      mockJobRepo.save!.mockImplementation((value: Partial<AnalysisJob>) =>
        Promise.resolve(value),
      );
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockRepoQueryBuilder.getMany.mockResolvedValue([repos[0], repos[2]]);
      mockScoringService.scoreHeuristic!.mockReturnValue({
        recencyScore: 1,
        substanceScore: 1,
        readmeScore: 1,
        totalScore: 1,
      });

      const result = await startCachedAnalysis(
        'user-1',
        ['TypeScript', null],
        '2026-01-01',
      );

      expect(result.candidateCount).toBe(2);
      expect(mockScoringService.scoreHeuristic).toHaveBeenCalledTimes(2);
      expect(mockScoringService.scoreHeuristic).toHaveBeenCalledWith(repos[0]);
      expect(mockScoringService.scoreHeuristic).toHaveBeenCalledWith(repos[2]);
      expect(job.selectedLanguages).toEqual(['TypeScript', null]);
      expect(job.selectedSince).toBe('2026-01-01');
      expect(job.totalRepos).toBe(2);
      expect(mockRepoQueryBuilder.where).toHaveBeenCalledWith(
        'repo.ownerId = :userId',
        { userId: 'user-1' },
      );
      expect(mockRepoQueryBuilder.andWhere).toHaveBeenCalledWith(
        'repo.available = true',
      );
      expect(mockRepoQueryBuilder.andWhere).toHaveBeenCalledWith(
        'repo.pushedAt >= :since',
        { since: '2026-01-01' },
      );
    });

    it('fails clearly when no repositories match the selected languages', async () => {
      const job = {
        id: 'job-1',
        userId: 'user-1',
        status: 'queued',
      } as Partial<AnalysisJob>;
      mockJobRepo.create!.mockReturnValue(job);
      mockJobRepo.save!.mockImplementation((value: Partial<AnalysisJob>) =>
        Promise.resolve(value),
      );
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockRepoQueryBuilder.getMany.mockResolvedValue([]);

      await expect(
        startCachedAnalysis('user-1', ['TypeScript']),
      ).rejects.toThrow('No repositories match the selected languages');
      expect(mockQueue.addBulk).not.toHaveBeenCalled();
    });

    it('requires one successful repository sync', async () => {
      mockJobRepo.create!.mockReturnValue({ id: 'job-1' });
      mockJobRepo.save!.mockImplementation((value: Partial<AnalysisJob>) =>
        Promise.resolve(value),
      );
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: null,
      });

      await expect(
        startCachedAnalysis('user-1', ['TypeScript']),
      ).rejects.toThrow('Refresh repositories before starting analysis');
      expect(mockRepoQueryBuilder.getMany).not.toHaveBeenCalled();
    });

    it('excludes private repositories unless private analysis is requested', async () => {
      const job = { id: 'job-1', status: 'queued' } as Partial<AnalysisJob>;
      mockJobRepo.create!.mockReturnValue(job);
      mockJobRepo.save!.mockImplementation((value: Partial<AnalysisJob>) =>
        Promise.resolve(value),
      );
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockRepoQueryBuilder.getMany.mockResolvedValue([]);

      await expect(
        startCachedAnalysis('user-1', ['TypeScript']),
      ).rejects.toThrow('No repositories match');

      expect(mockRepoQueryBuilder.andWhere).toHaveBeenCalledWith(
        'repo.private = false',
      );
      expect(mockConsentService.get).not.toHaveBeenCalled();
    });

    it('requires consent before including private repositories', async () => {
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date(),
      });
      mockConsentService.get!.mockResolvedValue({ enabled: false });

      await expect(
        startCachedAnalysis('user-1', ['TypeScript'], undefined, true),
      ).rejects.toThrow('Private repository analysis requires consent');

      expect(mockRepoQueryBuilder.getMany).not.toHaveBeenCalled();
    });
  });

  describe('analyzeCandidate', () => {
    it('fetches contents, calls the LLM, and persists a new analysis', async () => {
      const repo: Partial<Repo> = {
        id: 'repo-1',
        name: 'repo-a',
        fullName: 'user/repo-a',
        description: 'desc',
        language: 'TypeScript',
      };

      mockRepoRepo.findOne!.mockResolvedValue(repo);
      mockGithubService.fetchRepoContents!.mockResolvedValue({
        readme: '# hi',
        manifestFiles: [],
        sampledSourceFiles: [],
      });
      mockLlmService.analyzeRepo!.mockResolvedValue({
        purpose: 'A tool',
        techStack: ['TypeScript'],
        architecturalPatterns: 'modular',
        completeness: 'complete',
        notableQualities: ['tests'],
        complexityScore: 0.7,
        resumeReadinessScore: 0.8,
        summary: 'A neat tool.',
        resumeBullet: 'Built a neat tool.',
        raw: { purpose: 'A tool' },
        provenance: {
          provider: 'openai-compatible',
          model: 'gpt-4o-mini',
          promptVersion: 'prompt-v1',
          outputSchemaVersion: 'analysis-output-v1',
          scoringVersion: 'scoring-v1',
          latencyMs: 24,
          inputTokens: null,
          outputTokens: null,
          repaired: false,
        },
      });
      mockRepoAnalysisRepo.findOne!.mockResolvedValue(null);
      mockRepoAnalysisRepo.create!.mockImplementation(
        (v: Partial<RepoAnalysis>) => ({ ...v }),
      );
      mockRepoAnalysisRepo.save!.mockImplementation(
        (v: Partial<RepoAnalysis>) => Promise.resolve({ id: 'ra-1', ...v }),
      );

      const result = await service.analyzeCandidate('job-1', 'repo-1', 'token');

      expect(mockGithubService.fetchRepoContents).toHaveBeenCalledWith(
        'token',
        'user',
        'repo-a',
      );
      expect(mockLlmService.analyzeRepo).toHaveBeenCalledTimes(1);
      expect(result.jobId).toBe('job-1');
      expect(result.repoId).toBe('repo-1');
      expect(result.purpose).toBe('A tool');
      expect(result.complexityScore).toBe(0.7);
      expect(result.llmProvider).toBe('openai-compatible');
      expect(result.promptVersion).toBe('prompt-v1');
    });

    it('throws when the repo is missing', async () => {
      mockRepoRepo.findOne!.mockResolvedValue(null);
      await expect(
        service.analyzeCandidate('job-1', 'missing', 'token'),
      ).rejects.toThrow('not found');
    });
  });

  describe('processPass2Job', () => {
    it('does not deep-read a candidate that was already claimed or cancelled', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        userId: 'user-1',
        status: 'pass2_started',
      });
      mockCandidateState.claimByJobRepo!.mockResolvedValue(null);

      await expect(
        service.processPass2Job('job-1', 'repo-1'),
      ).resolves.toBeNull();
      expect(mockConnectionRepo.findOne).not.toHaveBeenCalled();
      expect(mockGithubService.fetchRepoContents).not.toHaveBeenCalled();
    });
  });

  describe('runPass2', () => {
    it('enqueues one job per candidate and flips status to pass2_started', async () => {
      const job: Partial<AnalysisJob> = {
        id: 'job-1',
        status: 'pass1_complete',
        candidateRepoIds: ['repo-1', 'repo-2'],
        candidateCount: 2,
        completedCount: 0,
        failedCount: 0,
      };
      mockJobRepo.findOne!.mockResolvedValue(job);
      mockJobRepo.save!.mockImplementation((j: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, j);
        return Promise.resolve(j);
      });

      const result = await service.runPass2('job-1', 'user-1');

      expect(lastSavedJob.status).toBe('pass2_started');
      expect(mockQueue.addBulk).toHaveBeenCalledTimes(1);
      expect(lastEnqueued).toHaveLength(2);
      expect(lastEnqueued.map((job) => job.opts.jobId)).toContain(
        'analysis:job-1:repo-1',
      );
      expect(result).toEqual({ jobId: 'job-1', queued: 2 });
    });

    it('does not enqueue a second batch when pass two is already running', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        status: 'pass2_started',
        candidateRepoIds: ['repo-1'],
        candidateCount: 1,
      });

      await expect(service.runPass2('job-1', 'user-1')).resolves.toEqual({
        jobId: 'job-1',
        queued: 1,
      });
      expect(mockQueue.addBulk).not.toHaveBeenCalled();
    });
  });

  describe('recordCandidateResult', () => {
    it('increments completedCount and completes the job when all settle', async () => {
      mockJobRepo.increment!.mockResolvedValue(undefined);
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        status: 'pass2_started',
        candidateCount: 2,
        completedCount: 2,
        failedCount: 0,
      });
      mockJobRepo.save!.mockImplementation((j: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, j);
        return Promise.resolve(j);
      });

      await service.recordCandidateResult('job-1', true);

      expect(mockJobRepo.increment).toHaveBeenCalledWith(
        { id: 'job-1' },
        'completedCount',
        1,
      );
      expect(lastSavedJob.status).toBe('pass2_complete');
    });

    it('does not complete the job while candidates remain', async () => {
      mockJobRepo.increment!.mockResolvedValue(undefined);
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        status: 'pass2_started',
        candidateCount: 3,
        completedCount: 1,
        failedCount: 1,
      });
      mockJobRepo.save!.mockImplementation((j: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, j);
        return Promise.resolve(j);
      });

      await service.recordCandidateResult('job-1', false);

      expect(mockJobRepo.increment).toHaveBeenCalledWith(
        { id: 'job-1' },
        'failedCount',
        1,
      );
      expect(lastSavedJob.status).toBeUndefined();
    });
  });

  describe('cancellation and retry', () => {
    it('cancels persisted unfinished candidates with the parent job', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        status: 'pass2_started',
      });
      mockJobRepo.save!.mockResolvedValue({});
      mockQueue.getJobs = jest.fn().mockResolvedValue([]);

      await service.cancelJob('job-1', 'user-1');

      expect(mockCandidateState.cancelUnfinished).toHaveBeenCalledWith('job-1');
      expect(mockRateLimits.releaseActive).toHaveBeenCalledWith(
        'user-1',
        'job-1',
      );
    });

    it('resets only retryable persisted candidates', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        status: 'cancelled',
      });
      mockJobRepo.save!.mockResolvedValue({});

      await service.retryJob('job-1', 'user-1');

      expect(mockCandidateState.resetRetryable).toHaveBeenCalledWith('job-1');
    });
  });

  describe('getJob', () => {
    it('includes only sanitized candidate failure details for the job owner', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        id: 'job-1',
        userId: 'user-1',
        status: 'pass2_started',
        candidateCount: 2,
        totalRepos: 2,
        completedCount: 0,
        failedCount: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      mockCandidateRepo.find!.mockResolvedValue([
        {
          repoId: 'repo-1',
          status: 'failed',
          failureCategory: 'worker_failed',
          failureMessage: 'Provider request failed',
        },
      ]);

      const job = await service.getJob('job-1', 'user-1');

      expect(job.candidates).toEqual([
        {
          repoId: 'repo-1',
          status: 'failed',
          failureCategory: 'worker_failed',
          failureMessage: 'Provider request failed',
        },
      ]);
    });
  });

  describe('togglePin', () => {
    it('pins an unpinned analysis when under the cap', async () => {
      mockRepoAnalysisRepo.findOne!.mockResolvedValue({
        id: 'ra-1',
        jobId: 'job-1',
        pinned: false,
      });
      mockRepoAnalysisRepo.count!.mockResolvedValue(2);
      mockRepoAnalysisRepo.save!.mockImplementation(
        (a: Partial<RepoAnalysis>) => Promise.resolve(a),
      );

      mockJobRepo.findOne!.mockResolvedValue({ id: 'job-1' });
      const result = await service.togglePin('job-1', 'user-1', 'ra-1');
      expect(result.pinned).toBe(true);
    });

    it('rejects pinning beyond the max', async () => {
      mockRepoAnalysisRepo.findOne!.mockResolvedValue({
        id: 'ra-1',
        jobId: 'job-1',
        pinned: false,
      });
      mockRepoAnalysisRepo.count!.mockResolvedValue(6);

      mockJobRepo.findOne!.mockResolvedValue({ id: 'job-1' });
      await expect(
        service.togglePin('job-1', 'user-1', 'ra-1'),
      ).rejects.toThrow('Cannot pin more than 6');
    });

    it('always allows unpinning', async () => {
      mockRepoAnalysisRepo.findOne!.mockResolvedValue({
        id: 'ra-1',
        jobId: 'job-1',
        pinned: true,
      });
      mockRepoAnalysisRepo.save!.mockImplementation(
        (a: Partial<RepoAnalysis>) => Promise.resolve(a),
      );

      mockJobRepo.findOne!.mockResolvedValue({ id: 'job-1' });
      const result = await service.togglePin('job-1', 'user-1', 'ra-1');
      expect(result.pinned).toBe(false);
      expect(mockRepoAnalysisRepo.count).not.toHaveBeenCalled();
    });
  });

  describe('exportAnalysis', () => {
    const createdAt = new Date('2026-07-25T12:00:00Z');
    const job = {
      id: 'job-12345678',
      userId: 'user-1',
      status: 'pass2_complete',
      selectedLanguages: ['TypeScript', null],
      selectedSince: '2026-01-01',
      totalRepos: 2,
      candidateCount: 2,
      completedCount: 2,
      failedCount: 0,
      createdAt,
    } as AnalysisJob;
    const repo = {
      id: 'repo-1',
      name: 'alpha',
      fullName: 'user/alpha',
      private: true,
      language: 'TypeScript',
    } as Repo;
    const analysis = {
      id: 'analysis-1',
      repoId: repo.id,
      jobId: job.id,
      repo,
      purpose: 'Analyze portfolios',
      summary: 'A complete analyzer.',
      techStack: ['TypeScript', 'NestJS'],
      architecturalPatterns: 'Modular services',
      completeness: 'Production ready',
      notableQualities: ['Tests', 'Queue workers'],
      resumeBullet: 'Built alpha.',
      pinned: false,
      complexityScore: 0.7,
      resumeReadinessScore: 0.9,
      compositeScore: 0.82,
      rawAiResponse: { privateSource: 'must not export' },
    } as RepoAnalysis;
    const ranked = [
      {
        rank: 1,
        compositeScore: 0.82,
        repo,
        analysis,
        heuristicsBreakdown: {
          recencyScore: 1,
          substanceScore: 1,
          readmeScore: 1,
          totalScore: 1,
        },
        aiBreakdown: {
          complexityScore: 0.7,
          resumeReadinessScore: 0.9,
          aiScore: 0.8,
        },
      },
    ];

    beforeEach(() => {
      mockJobRepo.findOne!.mockResolvedValue(job);
      mockRepoAnalysisRepo.find!.mockResolvedValue([analysis]);
      mockScoringService.rank!.mockReturnValue(ranked);
      mockRepoAnalysisRepo.update!.mockResolvedValue(undefined);
    });

    it('exports every persisted analysis as versioned JSON', async () => {
      const result = await service.exportAnalysis(job.id, 'user-1', 'json');
      const parsed = JSON.parse(result.body) as {
        schemaVersion: number;
        job: {
          selectedLanguages: Array<string | null>;
          selectedSince: string | null;
        };
        repositories: Array<Record<string, unknown>>;
      };

      expect(result.contentType).toBe('application/json');
      expect(result.filename).toBe(
        'github-portfolio-analysis-2026-07-25-job-1234.json',
      );
      expect(parsed.schemaVersion).toBe(1);
      expect(parsed.job.selectedLanguages).toEqual(['TypeScript', null]);
      expect(parsed.job.selectedSince).toBe('2026-01-01');
      expect(parsed.repositories).toHaveLength(1);
      expect(parsed.repositories[0]).toMatchObject({
        name: 'alpha',
        private: true,
        rank: 1,
        resumeBullet: 'Built alpha.',
      });
      expect(parsed.repositories[0].rawAiResponse).toBeUndefined();
    });

    it('exports complete Markdown fields', async () => {
      const result = await service.exportAnalysis(job.id, 'user-1', 'markdown');

      expect(result.contentType).toBe('text/markdown');
      expect(result.body).toContain('# GitHub Portfolio Analysis');
      expect(result.body).toContain('TypeScript, Unknown');
      expect(result.body).toContain('Oldest push date:** 2026-01-01');
      expect(result.body).toContain('## 1. alpha');
      expect(result.body).toContain('Private');
      expect(result.body).toContain('Modular services');
      expect(result.body).toContain('Queue workers');
      expect(result.body).toContain('Built alpha.');
    });

    it('rejects export before pass 2 completes', async () => {
      mockJobRepo.findOne!.mockResolvedValue({
        ...job,
        status: 'pass2_started',
      });

      await expect(
        service.exportAnalysis(job.id, 'user-1', 'json'),
      ).rejects.toThrow('Analysis is not complete');
    });
  });

  describe('getJob', () => {
    it('should return job details', async () => {
      const mockJob: Partial<AnalysisJob> = {
        id: 'job-1',
        userId: 'user-1',
        status: 'pass1_complete',
        candidateRepoIds: ['repo-1', 'repo-2'],
        candidateCount: 2,
        totalRepos: 10,
        completedCount: 0,
        failedCount: 0,
        error: null,
        createdAt: new Date('2025-01-01'),
        updatedAt: new Date('2025-01-02'),
        selectedLanguages: ['TypeScript'],
        selectedSince: '2026-01-01',
      };

      mockJobRepo.findOne!.mockResolvedValue(mockJob);

      const result = await service.getJob('job-1', 'user-1');

      expect(result).toEqual({
        id: 'job-1',
        status: 'pass1_complete',
        candidateCount: 2,
        totalRepos: 10,
        completedCount: 0,
        failedCount: 0,
        createdAt: mockJob.createdAt,
        updatedAt: mockJob.updatedAt,
        selectedLanguages: ['TypeScript'],
        selectedSince: '2026-01-01',
        candidates: [],
      });
    });

    it('should reject a non-existent job', async () => {
      mockJobRepo.findOne!.mockResolvedValue(null);

      await expect(service.getJob('non-existent', 'user-1')).rejects.toThrow(
        'Analysis job not found',
      );
    });
  });

  describe('listJobs', () => {
    it('returns newest-first history with saved language filters', async () => {
      const createdAt = new Date('2026-07-25T10:00:00Z');
      const updatedAt = new Date('2026-07-25T11:00:00Z');
      mockJobRepo.findAndCount!.mockResolvedValue([
        [
          {
            id: 'job-1',
            status: 'pass2_complete',
            candidateCount: 2,
            totalRepos: 3,
            completedCount: 2,
            failedCount: 0,
            selectedLanguages: ['TypeScript', null],
            selectedSince: '2026-01-01',
            createdAt,
            updatedAt,
          },
        ],
        1,
      ]);

      const result = await service.listJobs('user-1');

      expect(mockJobRepo.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'user-1' },
          order: { createdAt: 'DESC' },
        }),
      );
      expect(result.jobs[0]).toMatchObject({
        id: 'job-1',
        selectedLanguages: ['TypeScript', null],
        selectedSince: '2026-01-01',
        updatedAt,
      });
    });
  });

  describe('job ownership', () => {
    it.each([
      ['runPass2', () => service.runPass2('job-1', 'user-1')],
      ['getResults', () => service.getResults('job-1', 'user-1')],
      ['togglePin', () => service.togglePin('job-1', 'user-1', 'analysis-1')],
      ['getPortfolio', () => service.getPortfolio('job-1', 'user-1')],
      [
        'exportAnalysis',
        () => service.exportAnalysis('job-1', 'user-1', 'markdown'),
      ],
      ['getJob', () => service.getJob('job-1', 'user-1')],
      ['cancelJob', () => service.cancelJob('job-1', 'user-1')],
      ['retryJob', () => service.retryJob('job-1', 'user-1')],
    ])('%s rejects a job not owned by the user', async (_name, operation) => {
      mockJobRepo.findOne!.mockResolvedValue(null);

      await expect(operation()).rejects.toThrow('Analysis job not found');
      expect(mockJobRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'job-1', userId: 'user-1' },
      });
    });
  });
});
