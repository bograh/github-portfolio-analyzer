jest.mock('octokit', () => ({
  Octokit: jest.fn(),
}));

import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { AnalysisController } from './analysis.controller';
import { AnalysisService } from './analysis.service';
import { AuthService } from '../auth/auth.service';
import { AuthGuard } from '../auth/auth.guard';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { User } from '../database/entities/user.entity';
import type { AuthenticatedRequest } from '../auth/types';

describe('AnalysisController', () => {
  let controller: AnalysisController;
  const analysisService = {
    startAnalysis: jest.fn(),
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
  const request = {
    user: { sub: 'user-1', username: 'octocat' },
  } as AuthenticatedRequest;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalysisController],
      providers: [
        { provide: AnalysisService, useValue: analysisService },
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
    controller = module.get(AnalysisController);
    jest.clearAllMocks();
  });

  it('starts an analysis with body filters', async () => {
    const user = { id: 'user-1' } as User;
    userRepo.findOne.mockResolvedValue(user);
    connectionRepo.findOne.mockResolvedValue({
      encryptedAccessToken: 'encrypted',
    });
    authService.decryptToken.mockReturnValue('token');
    analysisService.startAnalysis.mockResolvedValue({
      jobId: 'job-1',
      candidateCount: 2,
    });

    await controller.startAnalysis(request, {
      since: '2026-01-01',
      languages: ['TypeScript', null],
    });

    expect(analysisService.startAnalysis).toHaveBeenCalledWith(
      user,
      'token',
      ['TypeScript', null],
      '2026-01-01',
    );
  });
});
