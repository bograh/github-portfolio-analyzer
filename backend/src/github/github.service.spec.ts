import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Octokit } from 'octokit';
import { GithubService } from './github.service';
import type { CachedReposResponse } from './github.service';
import { Repo } from '../database/entities/repo.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';

jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

describe('GithubService', () => {
  let service: GithubService;
  let mockRequest: jest.Mock;

  const transactionManager = {
    findOne: jest.fn(),
    update: jest.fn(),
    upsert: jest.fn(),
  };
  const repoManager = {
    transaction: jest.fn(),
  };
  const claimBuilder = {
    update: jest.fn(),
    set: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    execute: jest.fn(),
  };
  const mockRepo = {
    findOne: jest.fn(),
    findAndCount: jest.fn(),
    save: jest.fn(),
    create: jest.fn(),
    manager: repoManager,
  };
  const mockConnectionRepo: Partial<
    Record<keyof Repository<GithubConnection>, jest.Mock>
  > = {
    findOne: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(),
  };

  function issuedClaim(): {
    repoSyncStartedAt: Date;
    repoSyncToken: string;
  } {
    const calls: unknown = claimBuilder.set.mock.calls;
    const [[claim]] = calls as [
      [{ repoSyncStartedAt: Date; repoSyncToken: string }],
    ];
    return claim;
  }

  beforeEach(async () => {
    mockRequest = jest.fn();
    transactionManager.findOne.mockResolvedValue({
      userId: 'user-1',
      repoSyncToken: 'owned-token',
    });
    repoManager.transaction.mockImplementation(
      async (work: (manager: typeof transactionManager) => Promise<void>) =>
        work(transactionManager),
    );
    claimBuilder.update.mockReturnValue(claimBuilder);
    claimBuilder.set.mockReturnValue(claimBuilder);
    claimBuilder.where.mockReturnValue(claimBuilder);
    claimBuilder.andWhere.mockReturnValue(claimBuilder);
    claimBuilder.execute.mockResolvedValue({ affected: 1 });
    mockConnectionRepo.createQueryBuilder!.mockReturnValue(claimBuilder);

    (Octokit as unknown as jest.Mock).mockImplementation(() => ({
      request: mockRequest,
    }));

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GithubService,
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn((key: string) =>
              key === 'GITHUB_APP_INSTALL_URL'
                ? 'https://github.com/apps/example/installations/new'
                : undefined,
            ),
          },
        },
        {
          provide: getRepositoryToken(Repo),
          useValue: mockRepo,
        },
        {
          provide: getRepositoryToken(GithubConnection),
          useValue: mockConnectionRepo,
        },
      ],
    }).compile();

    service = module.get<GithubService>(GithubService);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  describe('refreshRepoCache', () => {
    const refreshCache = (
      userId: string,
      accessToken: string,
    ): Promise<{ count: number; lastSyncedAt: string }> =>
      (
        service as unknown as {
          refreshRepoCache(
            targetUserId: string,
            targetAccessToken: string,
          ): Promise<{ count: number; lastSyncedAt: string }>;
        }
      ).refreshRepoCache(userId, accessToken);

    it('rejects a duplicate live refresh before calling GitHub', async () => {
      claimBuilder.execute.mockResolvedValue({ affected: 0 });

      await expect(refreshCache('user-1', 'token')).rejects.toEqual(
        new ConflictException('Repository refresh already in progress'),
      );
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it('reconciles a complete successful refresh for only the current user', async () => {
      mockRequest.mockResolvedValue({
        data: [
          {
            id: 1,
            name: 'private-repo',
            full_name: 'octocat/private-repo',
            description: null,
            language: 'TypeScript',
            size: 10,
            stargazers_count: 0,
            fork: false,
            archived: false,
            private: true,
            pushed_at: '2026-07-25T00:00:00Z',
          },
        ],
        headers: {},
      });

      const result = await refreshCache('user-1', 'token');

      expect(result.count).toBe(1);
      expect(claimBuilder.where).toHaveBeenCalledWith('"userId" = :userId', {
        userId: 'user-1',
      });
      expect(claimBuilder.andWhere).toHaveBeenCalledWith(
        '("repoSyncStartedAt" IS NULL OR "repoSyncStartedAt" < :cutoff)',
        expect.any(Object),
      );
      const claim = issuedClaim();
      expect(claim.repoSyncStartedAt).toBeInstanceOf(Date);
      expect(claim.repoSyncToken).toEqual(expect.any(String));
      expect(transactionManager.findOne).toHaveBeenCalledWith(
        GithubConnection,
        {
          where: {
            userId: 'user-1',
            repoSyncToken: claim.repoSyncToken,
          },
          lock: { mode: 'pessimistic_write' },
        },
      );
      expect(transactionManager.update).toHaveBeenCalledWith(
        Repo,
        { ownerId: 'user-1' },
        { available: false },
      );
      expect(transactionManager.upsert).toHaveBeenCalledWith(
        Repo,
        [
          expect.objectContaining({
            ownerId: 'user-1',
            githubId: 1,
            available: true,
            private: true,
          }),
        ],
        { conflictPaths: ['ownerId', 'githubId'] },
      );
      expect(transactionManager.update).toHaveBeenCalledWith(
        GithubConnection,
        { userId: 'user-1', repoSyncToken: claim.repoSyncToken },
        expect.objectContaining({
          repoSyncStartedAt: null,
          repoSyncToken: null,
        }),
      );
    });

    it('preserves cached rows when GitHub fails', async () => {
      mockRequest.mockRejectedValue(new Error('GitHub unavailable'));

      await expect(refreshCache('user-1', 'token')).rejects.toThrow(
        'GitHub unavailable',
      );

      expect(repoManager.transaction).not.toHaveBeenCalled();
      const claim = issuedClaim();
      expect(mockConnectionRepo.update).toHaveBeenLastCalledWith(
        { userId: 'user-1', repoSyncToken: claim.repoSyncToken },
        { repoSyncStartedAt: null, repoSyncToken: null },
      );
    });

    it('does not reconcile or clear a replacement worker claim', async () => {
      mockRequest.mockResolvedValue({ data: [], headers: {} });
      transactionManager.findOne.mockResolvedValue(null);

      await expect(refreshCache('user-1', 'token')).rejects.toEqual(
        new ConflictException('Repository refresh claim expired'),
      );

      expect(transactionManager.update).not.toHaveBeenCalledWith(
        Repo,
        expect.anything(),
        expect.anything(),
      );
      const claim = issuedClaim();
      expect(mockConnectionRepo.update).toHaveBeenCalledWith(
        { userId: 'user-1', repoSyncToken: claim.repoSyncToken },
        { repoSyncStartedAt: null, repoSyncToken: null },
      );
    });

    it('fetches every GitHub page before reconciling the cache', async () => {
      const pageOne = Array.from({ length: 100 }, (_, index) => ({
        id: index + 1,
        name: `repo-${index + 1}`,
        full_name: `user/repo-${index + 1}`,
        description: null,
        language: 'TypeScript',
        size: 10,
        stargazers_count: 0,
        fork: false,
        archived: false,
        private: false,
        pushed_at: '2025-01-01T00:00:00Z',
      }));
      mockRequest
        .mockResolvedValueOnce({ data: pageOne, headers: {} })
        .mockResolvedValueOnce({
          data: [
            {
              ...pageOne[0],
              id: 101,
              name: 'repo-101',
              full_name: 'user/repo-101',
            },
          ],
          headers: {},
        });

      await expect(refreshCache('user-1', 'token')).resolves.toMatchObject({
        count: 101,
      });
      expect(mockRequest).toHaveBeenCalledTimes(2);
    });

    it('does not expose the obsolete global repository upsert path', () => {
      expect(service).not.toHaveProperty('fetchAndUpsertRepos');
    });
  });

  describe('listCachedRepos', () => {
    const readCache = (
      userId: string,
      page: number,
      perPage: number,
    ): Promise<CachedReposResponse> =>
      (
        service as unknown as {
          listCachedRepos(
            targetUserId: string,
            targetPage: number,
            targetPerPage: number,
          ): Promise<CachedReposResponse>;
        }
      ).listCachedRepos(userId, page, perPage);

    it('exposes a database-backed cached repository reader', () => {
      expect(service).toHaveProperty('listCachedRepos');
    });

    it('returns a fresh user-scoped cached page without calling GitHub', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-25T12:10:00Z'));
      const syncedAt = new Date('2026-07-25T12:00:00Z');
      const cachedRepos = [{ id: 'repo-26', githubId: 26 }] as Repo[];
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: syncedAt,
        repoSyncStartedAt: null,
      });
      mockRepo.findAndCount.mockResolvedValue([cachedRepos, 51]);

      await expect(readCache('user-1', 2, 25)).resolves.toEqual({
        repos: cachedRepos,
        hasMore: true,
        sync: {
          lastSyncedAt: syncedAt.toISOString(),
          stale: false,
          refreshing: false,
        },
      });
      expect(mockRepo.findAndCount).toHaveBeenCalledWith({
        where: { ownerId: 'user-1', available: true },
        order: { pushedAt: 'DESC', githubId: 'DESC' },
        skip: 25,
        take: 25,
      });
      expect(mockRequest).not.toHaveBeenCalled();
    });

    it('reports stale and actively refreshing cache state', async () => {
      jest.useFakeTimers().setSystemTime(new Date('2026-07-25T12:20:00Z'));
      mockConnectionRepo.findOne!.mockResolvedValue({
        lastRepoSyncAt: new Date('2026-07-25T12:00:00Z'),
        repoSyncStartedAt: new Date('2026-07-25T12:19:00Z'),
      });
      mockRepo.findAndCount.mockResolvedValue([[], 0]);

      const result = await readCache('user-1', 1, 100);

      expect(result.sync).toMatchObject({
        stale: true,
        refreshing: true,
      });
      expect(result.hasMore).toBe(false);
    });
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
          private: true,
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
        private: true,
      });
      expect(mockRequest).toHaveBeenCalledWith('GET /user/repos', {
        per_page: 30,
        page: 1,
        sort: 'pushed',
        direction: 'desc',
        visibility: 'all',
        affiliation: 'owner,collaborator,organization_member',
      });
    });
  });

  describe('getInstallationAccess', () => {
    it.each([
      [[{ repository_selection: 'all' }], 'all'],
      [[{ repository_selection: 'selected' }], 'selected'],
      [
        [{ repository_selection: 'all' }, { repository_selection: 'selected' }],
        'selected',
      ],
      [[], 'missing'],
    ] as const)(
      'maps installations %p to %s access',
      async (installations, selection) => {
        mockRequest.mockResolvedValue({
          data: { installations },
          headers: {},
        });

        await expect(
          service.getInstallationAccess('mock-token'),
        ).resolves.toEqual({
          selection,
          installationUrl: 'https://github.com/apps/example/installations/new',
        });
      },
    );
  });
});
