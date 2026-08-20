jest.mock('octokit', () => ({ Octokit: jest.fn() }));

import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AnalysisController } from '../src/analysis/analysis.controller';
import { AnalysisService } from '../src/analysis/analysis.service';
import { AuthGuard } from '../src/auth/auth.guard';
import { User } from '../src/database/entities/user.entity';
import { AllExceptionsFilter } from '../src/common/http-exception.filter';
import { RateLimitGuard } from '../src/common/rate-limit.guard';
import { RateLimitService } from '../src/common/rate-limit.service';
import { RequestContextMiddleware } from '../src/observability/request-context.middleware';

type Candidate = {
  repoId: string;
  status: 'queued' | 'failed' | 'completed';
  failureCategory: string | null;
  failureMessage: string | null;
};

class DeterministicAnalysisLifecycle {
  private readonly jobId = 'e2e-analysis-job';
  private status = 'queued';
  private candidates: Candidate[] = [];

  startAnalysis(
    userId: string,
    languages: Array<string | null>,
    since?: string,
    includePrivate?: boolean,
  ): Promise<{ jobId: string; candidateCount: number }> {
    expect(userId).toBe('user-e2e');
    expect(languages).toEqual(['TypeScript']);
    expect(since).toBe('2026-01-01');
    expect(includePrivate).toBe(false);
    this.status = 'pass1_complete';
    this.candidates = [
      {
        repoId: 'repo-e2e',
        status: 'queued',
        failureCategory: null,
        failureMessage: null,
      },
    ];
    return Promise.resolve({ jobId: this.jobId, candidateCount: 1 });
  }

  runPass2(jobId: string, userId: string): Promise<{ enqueued: number }> {
    expect(jobId).toBe(this.jobId);
    expect(userId).toBe('user-e2e');
    this.status = 'failed';
    this.candidates[0] = {
      repoId: 'repo-e2e',
      status: 'failed',
      failureCategory: 'provider_unavailable',
      failureMessage: 'Analysis provider was temporarily unavailable',
    };
    return Promise.resolve({ enqueued: 1 });
  }

  retryJob(jobId: string, userId: string): Promise<{ jobId: string }> {
    expect(jobId).toBe(this.jobId);
    expect(userId).toBe('user-e2e');
    this.status = 'pass2_complete';
    this.candidates[0] = {
      repoId: 'repo-e2e',
      status: 'completed',
      failureCategory: null,
      failureMessage: null,
    };
    return Promise.resolve({ jobId });
  }

  getJob(jobId: string, userId: string): Promise<object> {
    expect(jobId).toBe(this.jobId);
    expect(userId).toBe('user-e2e');
    return Promise.resolve({
      id: this.jobId,
      status: this.status,
      candidateCount: 1,
      totalRepos: 1,
      completedCount: this.status === 'pass2_complete' ? 1 : 0,
      failedCount: this.status === 'failed' ? 1 : 0,
      selectedLanguages: ['TypeScript'],
      selectedSince: '2026-01-01',
      createdAt: '2026-08-20T00:00:00.000Z',
      updatedAt: '2026-08-20T00:00:00.000Z',
      candidates: this.candidates,
    });
  }

  getResults(jobId: string, userId: string): Promise<object> {
    expect(jobId).toBe(this.jobId);
    expect(userId).toBe('user-e2e');
    return Promise.resolve({
      top10: [
        {
          rank: 1,
          compositeScore: 0.91,
          repo: { id: 'repo-e2e', name: 'portfolio-analyzer' },
        },
      ],
      remaining: [],
      job: { id: this.jobId, status: this.status },
    });
  }

  getPortfolio(jobId: string, userId: string): Promise<object[]> {
    expect(jobId).toBe(this.jobId);
    expect(userId).toBe('user-e2e');
    return Promise.resolve([
      {
        id: 'analysis-e2e',
        pinned: true,
        repo: { id: 'repo-e2e', name: 'portfolio-analyzer' },
      },
    ]);
  }
}

describe('authenticated analysis lifecycle (e2e)', () => {
  let app: INestApplication<App>;
  let accessToken: string;

  beforeAll(async () => {
    const lifecycle = new DeterministicAnalysisLifecycle();
    const users = { findOne: jest.fn().mockResolvedValue({ id: 'user-e2e' }) };
    const rateLimits = {
      consume: jest
        .fn()
        .mockResolvedValue({ remaining: 9, retryAfterSeconds: 60 }),
      acquireActive: jest.fn().mockResolvedValue('active-slot-e2e'),
      bindActive: jest.fn().mockResolvedValue(undefined),
      releaseActive: jest.fn().mockResolvedValue(undefined),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [JwtModule.register({ secret: 'e2e-test-secret' })],
      controllers: [AnalysisController],
      providers: [
        AuthGuard,
        RateLimitGuard,
        { provide: AnalysisService, useValue: lifecycle },
        { provide: RateLimitService, useValue: rateLimits },
        { provide: getRepositoryToken(User), useValue: users },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    const requestContext = new RequestContextMiddleware();
    app.use(requestContext.use.bind(requestContext));
    await app.init();
    accessToken = moduleFixture
      .get(JwtService)
      .sign({ sub: 'user-e2e', username: 'e2e-user' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires authentication before an analysis can start', async () => {
    await request(app.getHttpServer())
      .post('/analysis/start')
      .send({ languages: ['TypeScript'] })
      .expect(401)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          error: 'Missing authentication token',
          statusCode: 401,
        });
      });
  });

  it('runs a deterministic authenticated lifecycle without external providers', async () => {
    const agent = request(app.getHttpServer());
    const authorization = { Authorization: `Bearer ${accessToken}` };

    const started = await agent
      .post('/analysis/start')
      .set(authorization)
      .send({
        languages: ['TypeScript'],
        since: '2026-01-01',
        includePrivate: false,
      })
      .expect(201);
    expect(started.headers['x-request-id']).toBeDefined();
    expect(started.body).toEqual({
      jobId: 'e2e-analysis-job',
      candidateCount: 1,
    });

    await agent
      .get('/analysis/e2e-analysis-job')
      .set(authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'pass1_complete',
          candidates: [{ repoId: 'repo-e2e', status: 'queued' }],
        });
      });

    await agent
      .post('/analysis/e2e-analysis-job/run-pass-2')
      .set(authorization)
      .expect(201)
      .expect({ enqueued: 1 });

    await agent
      .get('/analysis/e2e-analysis-job')
      .set(authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          status: 'failed',
          failedCount: 1,
          candidates: [
            {
              repoId: 'repo-e2e',
              status: 'failed',
              failureCategory: 'provider_unavailable',
              failureMessage: 'Analysis provider was temporarily unavailable',
            },
          ],
        });
      });

    await agent
      .post('/analysis/e2e-analysis-job/retry')
      .set(authorization)
      .expect(201)
      .expect({ jobId: 'e2e-analysis-job' });

    await agent
      .get('/analysis/e2e-analysis-job/results')
      .set(authorization)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          job: { status: 'pass2_complete' },
          top10: [{ rank: 1, repo: { name: 'portfolio-analyzer' } }],
        });
      });
    await agent
      .get('/analysis/e2e-analysis-job/portfolio')
      .set(authorization)
      .expect(200)
      .expect([
        {
          id: 'analysis-e2e',
          pinned: true,
          repo: { id: 'repo-e2e', name: 'portfolio-analyzer' },
        },
      ]);
  });
});
