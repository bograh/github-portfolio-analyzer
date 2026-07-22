import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Octokit } from 'octokit';
import { GithubService } from './github.service';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';

jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

describe('GithubService', () => {
  let service: GithubService;
  let mockRequest: jest.Mock;

  const mockRepo: Partial<Record<keyof Repository<Repo>, jest.Mock>> = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
  };

  beforeEach(async () => {
    mockRequest = jest.fn();

    (Octokit as unknown as jest.Mock).mockImplementation(() => ({
      request: mockRequest,
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubService,
        {
          provide: getRepositoryToken(Repo),
          useValue: mockRepo,
        },
      ],
    }).compile();

    service = module.get<GithubService>(GithubService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('listRepos', () => {
    it('should return paginated repos', async () => {
      const mockRepos = [
        {
          id: 1,
          name: 'test-repo',
          full_name: 'user/test-repo',
          description: 'A test repo',
          language: 'TypeScript',
          size: 100,
          stargazers_count: 5,
          fork: false,
          archived: false,
          pushed_at: '2025-01-01T00:00:00Z',
          owner: { id: 123, login: 'testuser' },
        },
      ];

      mockRequest.mockResolvedValue({
        data: mockRepos,
        headers: {},
      });

      const result = await service.listRepos('mock-token', {
        page: 1,
        perPage: 30,
      });
      expect(result).toHaveProperty('repos');
      expect(result).toHaveProperty('hasMore');
      expect(Array.isArray(result.repos)).toBe(true);
      expect(result.repos[0]).toMatchObject({
        githubId: 1,
        name: 'test-repo',
        fullName: 'user/test-repo',
      });
      expect(mockRequest).toHaveBeenCalledWith('GET /user/repos', {
        per_page: 30,
        page: 1,
        sort: 'pushed',
        direction: 'desc',
      });
    });
  });

  describe('fetchAndUpsertRepos', () => {
    it('should fetch and upsert repos for a user', async () => {
      const mockGitHubRepos = [
        {
          id: 1,
          name: 'test-repo',
          full_name: 'user/test-repo',
          description: 'A test repo',
          language: 'TypeScript',
          size: 100,
          stargazers_count: 5,
          fork: false,
          archived: false,
          pushed_at: '2025-01-01T00:00:00Z',
          owner: { id: 123, login: 'testuser' },
        },
      ];

      mockRequest.mockResolvedValue({
        data: mockGitHubRepos,
        headers: {},
      });

      const user: User = {
        id: 'user-1',
        username: 'testuser',
      } as User;

      mockRepo.findOne!.mockResolvedValue(null);
      mockRepo.create!.mockImplementation(
        (data: Partial<Repo>) => data as Repo,
      );
      mockRepo.save!.mockImplementation((repo: Repo) =>
        Promise.resolve({ ...repo, id: 'repo-1' }),
      );

      const result = await service.fetchAndUpsertRepos(user, 'mock-token');
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });
  });
});
