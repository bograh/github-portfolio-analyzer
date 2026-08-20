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
import type { Response } from 'express';
import { RateLimitService } from '../common/rate-limit.service';

describe('AnalysisController', () => {
  let controller: AnalysisController;
  const analysisService = {
    startAnalysis: jest.fn(),
    runPass2: jest.fn(),
    cancelJob: jest.fn(),
    retryJob: jest.fn(),
    getResults: jest.fn(),
    togglePin: jest.fn(),
    getPortfolio: jest.fn(),
    exportAnalysis: jest.fn(),
    getJob: jest.fn(),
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
  const rateLimits = {
    acquireActive: jest.fn(),
    bindActive: jest.fn(),
    releaseActive: jest.fn(),
  };
  const request = {
    user: { sub: 'user-1', username: 'octocat' },
  } as AuthenticatedRequest;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AnalysisController],
      providers: [
        { provide: AnalysisService, useValue: analysisService },
        { provide: RateLimitService, useValue: rateLimits },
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
    rateLimits.acquireActive.mockResolvedValue('slot-1');
    rateLimits.bindActive.mockResolvedValue(undefined);
    analysisService.startAnalysis.mockResolvedValue({
      jobId: 'job-1',
      candidateCount: 2,
    });

    await controller.startAnalysis(request, {
      since: '2026-01-01',
      languages: ['TypeScript', null],
    });

    expect(analysisService.startAnalysis).toHaveBeenCalledWith(
      'user-1',
      ['TypeScript', null],
      '2026-01-01',
      undefined,
    );
    expect(rateLimits.bindActive).toHaveBeenCalledWith(
      'user-1',
      'slot-1',
      'job-1',
    );
    expect(connectionRepo.findOne).not.toHaveBeenCalled();
    expect(authService.decryptToken).not.toHaveBeenCalled();
  });

  it('passes the authenticated user to every job-specific operation', async () => {
    analysisService.runPass2.mockResolvedValue({});
    analysisService.cancelJob.mockResolvedValue(undefined);
    analysisService.retryJob.mockResolvedValue({});
    analysisService.getResults.mockResolvedValue({});
    analysisService.togglePin.mockResolvedValue({
      id: 'analysis-1',
      pinned: true,
    });
    analysisService.getPortfolio.mockResolvedValue([]);
    analysisService.getJob.mockResolvedValue({ id: 'job-1' });
    analysisService.exportAnalysis.mockResolvedValue({
      contentType: 'application/json',
      filename: 'analysis.json',
      body: '{}',
    });
    const response = {
      setHeader: jest.fn().mockReturnThis(),
      send: jest.fn().mockReturnThis(),
    } as unknown as Response;

    await controller.runPass2(request, 'job-1');
    await controller.cancelJob(request, 'job-1');
    await controller.retryJob(request, 'job-1');
    await controller.getResults(request, 'job-1');
    await controller.togglePin(request, 'job-1', 'analysis-1');
    await controller.getPortfolio(request, 'job-1');
    await controller.getJob(request, 'job-1');
    await controller.exportAnalysis(request, 'job-1', response, 'json');

    expect(analysisService.runPass2).toHaveBeenCalledWith('job-1', 'user-1');
    expect(analysisService.cancelJob).toHaveBeenCalledWith('job-1', 'user-1');
    expect(analysisService.retryJob).toHaveBeenCalledWith('job-1', 'user-1');
    expect(analysisService.getResults).toHaveBeenCalledWith(
      'job-1',
      'user-1',
      undefined,
      undefined,
    );
    expect(analysisService.togglePin).toHaveBeenCalledWith(
      'job-1',
      'user-1',
      'analysis-1',
    );
    expect(analysisService.getPortfolio).toHaveBeenCalledWith(
      'job-1',
      'user-1',
    );
    expect(analysisService.getJob).toHaveBeenCalledWith('job-1', 'user-1');
    expect(analysisService.exportAnalysis).toHaveBeenCalledWith(
      'job-1',
      'user-1',
      'json',
    );
  });
});
