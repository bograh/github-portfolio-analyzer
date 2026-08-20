jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { GithubController } from './github.controller';
import { GithubService } from './github.service';
import { RateLimitService } from './rate-limit.service';
import { AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { User } from '../database/entities/user.entity';
import type { AuthenticatedRequest } from '../auth/types';
import { RateLimitService as UserRateLimitService } from '../common/rate-limit.service';

describe('GithubController', () => {
  let controller: GithubController;
  const githubService = {
    getInstallationAccess: jest.fn(),
    listRepos: jest.fn(),
    listCachedRepos: jest.fn(),
    refreshRepoCache: jest.fn(),
  };
  const authService = {
    decryptToken: jest.fn(),
  };
  const connectionRepo = {
    findOne: jest.fn(),
  };
  const userRepo = {
    findOne: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [GithubController],
      providers: [
        { provide: GithubService, useValue: githubService },
        { provide: RateLimitService, useValue: {} },
        { provide: UserRateLimitService, useValue: { consume: jest.fn() } },
        { provide: AuthService, useValue: authService },
        {
          provide: getRepositoryToken(GithubConnection),
          useValue: connectionRepo,
        },
        { provide: getRepositoryToken(User), useValue: userRepo },
      ],
    })
      .overrideGuard(AuthGuard)
      .useValue({ canActivate: () => true })
      .compile();
    controller = module.get(GithubController);
    jest.clearAllMocks();
  });

  it('returns installation access without exposing the token', async () => {
    userRepo.findOne.mockResolvedValue({ id: 'user-1' });
    connectionRepo.findOne.mockResolvedValue({
      encryptedAccessToken: 'encrypted',
    });
    authService.decryptToken.mockReturnValue('decrypted-token');
    githubService.getInstallationAccess.mockResolvedValue({
      selection: 'selected',
      installationUrl: 'https://github.com/apps/example/installations/new',
    });
    const request = {
      user: { sub: 'user-1', username: 'octocat' },
    } as AuthenticatedRequest;

    const result = await controller.access(request);

    expect(githubService.getInstallationAccess).toHaveBeenCalledWith(
      'decrypted-token',
    );
    expect(result).toEqual({
      selection: 'selected',
      installationUrl: 'https://github.com/apps/example/installations/new',
    });
    expect(JSON.stringify(result)).not.toContain('decrypted-token');
  });

  it('uses OAuth repo scope without requiring a GitHub App installation', async () => {
    userRepo.findOne.mockResolvedValue({ id: 'user-1' });
    connectionRepo.findOne.mockResolvedValue({
      encryptedAccessToken: 'encrypted',
      scopes: ['repo', 'user'],
    });
    authService.decryptToken.mockReturnValue('decrypted-token');
    const request = {
      user: { sub: 'user-1', username: 'octocat' },
    } as AuthenticatedRequest;

    const result = await controller.access(request);

    expect(result).toEqual({
      selection: 'all',
      installationUrl: null,
    });
    expect(githubService.getInstallationAccess).not.toHaveBeenCalled();
  });

  it('lists cached repositories without decrypting the GitHub token', async () => {
    userRepo.findOne.mockResolvedValue({ id: 'user-1' });
    connectionRepo.findOne.mockResolvedValue({
      encryptedAccessToken: 'encrypted',
    });
    githubService.listRepos.mockResolvedValue({ repos: [], hasMore: false });
    githubService.listCachedRepos.mockResolvedValue({
      repos: [],
      hasMore: false,
      sync: { lastSyncedAt: null, stale: true, refreshing: false },
    });
    const request = {
      user: { sub: 'user-1', username: 'octocat' },
    } as AuthenticatedRequest;

    await controller.listRepos(request, { page: 2, perPage: 25 });

    expect(githubService.listCachedRepos).toHaveBeenCalledWith('user-1', 2, 25);
    expect(authService.decryptToken).not.toHaveBeenCalled();
  });

  it('refreshes repositories with the authenticated connection token', async () => {
    userRepo.findOne.mockResolvedValue({ id: 'user-1' });
    connectionRepo.findOne.mockResolvedValue({
      encryptedAccessToken: 'encrypted',
    });
    authService.decryptToken.mockReturnValue('decrypted-token');
    githubService.refreshRepoCache.mockResolvedValue({
      count: 3,
      lastSyncedAt: '2026-07-26T00:00:00.000Z',
    });
    const request = {
      user: { sub: 'user-1', username: 'octocat' },
    } as AuthenticatedRequest;
    const refreshController = controller as GithubController & {
      refreshRepos(
        req: AuthenticatedRequest,
      ): Promise<{ count: number; lastSyncedAt: string }>;
    };

    const result = await refreshController.refreshRepos(request);

    expect(githubService.refreshRepoCache).toHaveBeenCalledWith(
      'user-1',
      'decrypted-token',
    );
    expect(result.count).toBe(3);
    expect(JSON.stringify(result)).not.toContain('decrypted-token');
  });
});
