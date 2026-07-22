import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GithubService } from './github.service';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';

describe('GithubService', () => {
  let service: GithubService;

  const mockRepo: Partial<Record<keyof Repository<Repo>, jest.Mock>> = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
  };

  beforeEach(async () => {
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
          full_name: 'user/test-repo' as const,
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

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          headers: new Headers(),
          json: () => Promise.resolve(mockRepos),
        } as Response),
      ) as jest.Mock;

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
    });
  });

  describe('fetchAndUpsertRepos', () => {
    it('should fetch and upsert repos for a user', async () => {
      const mockGitHubRepos = [
        {
          id: 1,
          name: 'test-repo',
          full_name: 'user/test-repo' as const,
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

      global.fetch = jest.fn(() =>
        Promise.resolve({
          ok: true,
          headers: new Headers(),
          json: () => Promise.resolve(mockGitHubRepos),
        } as Response),
      ) as jest.Mock;

      const user: User = {
        id: 'user-1',
        username: 'testuser',
      } as User;

      mockRepo.findOne.mockResolvedValue(null);
      mockRepo.create.mockImplementation((data: Partial<Repo>) => data as Repo);
      mockRepo.save.mockImplementation((repo: Repo) =>
        Promise.resolve({ id: 'repo-1', ...repo }),
      );

      const result = await service.fetchAndUpsertRepos(user, 'mock-token');
      expect(Array.isArray(result)).toBe(true);
      expect(result.length).toBeGreaterThan(0);
    });
  });
});
