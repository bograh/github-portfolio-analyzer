jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AnalysisService } from './analysis.service';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';

describe('AnalysisService', () => {
  let service: AnalysisService;
  let mockJobRepo: Partial<Record<keyof Repository<AnalysisJob>, jest.Mock>>;
  let mockRepoRepo: Partial<Record<keyof Repository<Repo>, jest.Mock>>;
  let mockGithubService: Partial<Record<keyof GithubService, jest.Mock>>;
  let mockScoringService: Partial<Record<keyof ScoringService, jest.Mock>>;
  let lastSavedJob: Partial<AnalysisJob>;

  beforeEach(async () => {
    lastSavedJob = {};

    mockJobRepo = {
      create: jest.fn(),
      save: jest.fn(),
      findOne: jest.fn(),
    };

    mockRepoRepo = {
      find: jest.fn(),
    };

    mockGithubService = {
      fetchAndUpsertRepos: jest.fn(),
    };

    mockScoringService = {
      scoreHeuristic: jest.fn(),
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
          provide: GithubService,
          useValue: mockGithubService,
        },
        {
          provide: ScoringService,
          useValue: mockScoringService,
        },
      ],
    }).compile();

    service = module.get<AnalysisService>(AnalysisService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('startAnalysis', () => {
    it('should create a job and complete pass 1', async () => {
      const user = {
        id: 'user-1',
        githubId: 123,
        username: 'testuser',
        avatarUrl: '',
        createdAt: new Date(),
      };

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
          description: null,
          fork: true,
          archived: false,
          pushedAt: new Date(),
        },
      ];

      mockJobRepo.create.mockReturnValue(mockJob);
      mockJobRepo.save.mockImplementation((job: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, job);
        return Promise.resolve(job);
      });
      mockGithubService.fetchAndUpsertRepos.mockResolvedValue(mockRepos);
      mockRepoRepo.find.mockResolvedValue(mockRepos);

      mockScoringService.scoreHeuristic.mockImplementation(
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

      const result = await service.startAnalysis(user, 'mock-access-token');

      expect(mockJobRepo.create).toHaveBeenCalledWith({
        userId: 'user-1',
        status: 'queued',
      });
      expect(mockGithubService.fetchAndUpsertRepos).toHaveBeenCalledWith(
        user,
        'mock-access-token',
      );
      expect(mockRepoRepo.find).toHaveBeenCalledWith({
        where: { ownerId: 'user-1' },
      });
      expect(mockScoringService.scoreHeuristic).toHaveBeenCalledTimes(3);

      expect(result).toHaveProperty('jobId', 'job-1');
      expect(result.candidateCount).toBe(2);

      expect(lastSavedJob.status).toBe('pass1_complete');
      expect(lastSavedJob.candidateCount).toBe(2);
      expect(lastSavedJob.totalRepos).toBe(3);
      expect(lastSavedJob.candidateRepoIds).toEqual(['repo-1', 'repo-2']);
    });

    it('should set status to failed on error', async () => {
      const user = {
        id: 'user-1',
        githubId: 123,
        username: 'testuser',
        avatarUrl: '',
        createdAt: new Date(),
      };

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

      mockJobRepo.create.mockReturnValue(mockJob);
      mockJobRepo.save.mockImplementation((job: Partial<AnalysisJob>) => {
        Object.assign(lastSavedJob, job);
        return Promise.resolve(job);
      });
      mockGithubService.fetchAndUpsertRepos.mockRejectedValue(
        new Error('GitHub API error'),
      );

      await expect(
        service.startAnalysis(user, 'mock-access-token'),
      ).rejects.toThrow('GitHub API error');

      expect(lastSavedJob.status).toBe('failed');
      expect(lastSavedJob.error).toBe('GitHub API error');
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
        error: null,
        createdAt: new Date('2025-01-01'),
        updatedAt: new Date('2025-01-02'),
      };

      mockJobRepo.findOne.mockResolvedValue(mockJob);

      const result = await service.getJob('job-1');

      expect(result).toEqual({
        id: 'job-1',
        status: 'pass1_complete',
        candidateCount: 2,
        totalRepos: 10,
        createdAt: mockJob.createdAt,
      });
    });

    it('should return null for non-existent job', async () => {
      mockJobRepo.findOne.mockResolvedValue(null);

      const result = await service.getJob('non-existent');
      expect(result).toBeNull();
    });
  });
});
