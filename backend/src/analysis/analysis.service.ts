import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Repository } from 'typeorm';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { User } from '../database/entities/user.entity';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';
import { HeuristicScore } from '../scoring/dto/score.dto';
import { LlmService } from './llm.service';
import { AuthService } from '../auth/auth.service';
import type { RepoContext } from './dto/analysis.dto';
import { PASS2_QUEUE, type Pass2JobData } from './pass2.constants';
import type { RankedRepo } from '../scoring/dto/score.dto';

export type ResultsSort =
  'compositeScore' | 'complexityScore' | 'resumeReadinessScore' | 'name';
export type ResultsFilter = 'all' | 'top10';
export type ExportFormat = 'markdown' | 'json';

/** Max repos a user can pin to their final portfolio (PRD: narrow to 3-4). */
const MAX_PINNED = 6;

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(AnalysisJob)
    private readonly jobRepo: Repository<AnalysisJob>,
    @InjectRepository(Repo)
    private readonly repoRepo: Repository<Repo>,
    @InjectRepository(RepoAnalysis)
    private readonly analysisRepo: Repository<RepoAnalysis>,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
    @InjectQueue(PASS2_QUEUE)
    private readonly pass2Queue: Queue<Pass2JobData>,
    private readonly githubService: GithubService,
    private readonly scoringService: ScoringService,
    private readonly llmService: LlmService,
    private readonly authService: AuthService,
  ) {}

  private async findOwnedJob(
    jobId: string,
    userId: string,
  ): Promise<AnalysisJob> {
    const job = await this.jobRepo.findOne({
      where: { id: jobId, userId },
    });
    if (!job) {
      throw new NotFoundException('Analysis job not found');
    }
    return job;
  }

  async startAnalysis(
    user: User,
    accessToken: string,
    languages: Array<string | null>,
    since?: string,
  ): Promise<{ jobId: string; candidateCount: number }> {
    let job = this.jobRepo.create({
      userId: user.id,
      status: 'queued',
      selectedLanguages: languages,
    });
    job = await this.jobRepo.save(job);

    try {
      const refreshedRepos = await this.githubService.fetchAndUpsertRepos(
        user,
        accessToken,
        since,
      );
      const repos = refreshedRepos.filter((repo) =>
        languages.some((language) =>
          language === null
            ? repo.language == null
            : repo.language === language,
        ),
      );
      if (repos.length === 0) {
        throw new BadRequestException(
          'No repositories match the selected languages',
        );
      }

      const scored = repos
        .map((repo) => {
          const score = this.scoringService.scoreHeuristic(repo);
          if (score === null) return null;
          return { repo, score };
        })
        .filter(
          (entry): entry is { repo: Repo; score: HeuristicScore } =>
            entry !== null,
        );

      scored.sort((a, b) => b.score.totalScore - a.score.totalScore);

      const top25 = scored.slice(0, 25);
      const candidateRepoIds = top25.map((entry) => entry.repo.id);

      job.status = 'pass1_complete';
      job.candidateRepoIds = candidateRepoIds;
      job.candidateCount = candidateRepoIds.length;
      job.totalRepos = repos.length;
      job = await this.jobRepo.save(job);

      return { jobId: job.id, candidateCount: candidateRepoIds.length };
    } catch (error) {
      job.status = 'failed';
      job.error = error instanceof Error ? error.message : String(error);
      await this.jobRepo.save(job);
      throw error instanceof Error ? error : new Error(String(error));
    }
  }

  /**
   * Enqueue one pass 2 job per candidate repo and flip the job to
   * `pass2_started`. Progress is tracked via completedCount/failedCount as
   * workers finish.
   */
  async runPass2(
    jobId: string,
    userId: string,
  ): Promise<{ jobId: string; queued: number }> {
    const job = await this.findOwnedJob(jobId, userId);
    const candidates = job.candidateRepoIds ?? [];

    job.status = 'pass2_started';
    job.completedCount = 0;
    job.failedCount = 0;
    await this.jobRepo.save(job);

    await this.pass2Queue.addBulk(
      candidates.map((repoId) => ({
        name: 'analyze-candidate',
        data: { jobId, repoId },
        opts: {
          attempts: 3,
          backoff: { type: 'fixed', delay: 30_000 },
          removeOnComplete: true,
          removeOnFail: false,
        },
      })),
    );

    return { jobId, queued: candidates.length };
  }

  /**
   * Resolve the decrypted GitHub token for the user who owns a job, then run
   * pass 2 for one candidate. Called by the BullMQ worker.
   */
  async processPass2Job(jobId: string, repoId: string): Promise<RepoAnalysis> {
    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) {
      throw new NotFoundException('Analysis job not found');
    }
    const connection = await this.connectionRepo.findOne({
      where: { userId: job.userId },
    });
    if (!connection) {
      throw new NotFoundException('No GitHub connection found');
    }
    const accessToken = this.authService.decryptToken(
      connection.encryptedAccessToken,
    );
    return this.analyzeCandidate(jobId, repoId, accessToken);
  }

  /**
   * Atomically record a finished candidate (success or permanent failure) and
   * flip the job to `pass2_complete` once every candidate has settled.
   */
  async recordCandidateResult(jobId: string, success: boolean): Promise<void> {
    await this.jobRepo.increment(
      { id: jobId },
      success ? 'completedCount' : 'failedCount',
      1,
    );

    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) return;

    if (
      job.status === 'pass2_started' &&
      job.completedCount + job.failedCount >= job.candidateCount
    ) {
      job.status = 'pass2_complete';
      await this.jobRepo.save(job);
    }
  }

  /**
   * Pass 2: deep-read a single candidate repo and analyze it with the LLM,
   * persisting the result. Idempotent per (jobId, repoId). Callable directly
   * (Phase 3) or from a BullMQ worker (Phase 4).
   */
  async analyzeCandidate(
    jobId: string,
    repoId: string,
    accessToken: string,
  ): Promise<RepoAnalysis> {
    const repo = await this.repoRepo.findOne({ where: { id: repoId } });
    if (!repo) {
      throw new NotFoundException(`Repo ${repoId} not found`);
    }

    const [owner, repoName] = repo.fullName.split('/');
    const contents = await this.githubService.fetchRepoContents(
      accessToken,
      owner,
      repoName,
    );

    const context: RepoContext = {
      name: repo.name,
      fullName: repo.fullName,
      description: repo.description ?? null,
      language: repo.language ?? null,
      ...contents,
    };

    const result = await this.llmService.analyzeRepo(context);

    let analysis = await this.analysisRepo.findOne({
      where: { jobId, repoId },
    });
    if (!analysis) {
      analysis = this.analysisRepo.create({ jobId, repoId });
    }

    analysis.purpose = result.purpose;
    analysis.techStack = result.techStack;
    analysis.architecturalPatterns = result.architecturalPatterns;
    analysis.completeness = result.completeness;
    analysis.notableQualities = result.notableQualities;
    analysis.complexityScore = result.complexityScore;
    analysis.resumeReadinessScore = result.resumeReadinessScore;
    analysis.summary = result.summary;
    analysis.resumeBullet = result.resumeBullet;
    analysis.rawAiResponse = result.raw;

    return this.analysisRepo.save(analysis);
  }

  /**
   * Combine pass 1 + pass 2 into a composite ranking, persist the composite
   * scores, and return the top 10 separated from the rest. Supports display
   * sorting and an optional top-10-only filter.
   */
  async getResults(
    jobId: string,
    userId: string,
    sort: ResultsSort = 'compositeScore',
    filter: ResultsFilter = 'all',
  ): Promise<{
    top10: RankedRepo[];
    remaining: RankedRepo[];
    job: AnalysisJob;
  }> {
    const job = await this.findOwnedJob(jobId, userId);

    const analyses = await this.analysisRepo.find({
      where: { jobId },
      relations: { repo: true },
    });
    const repos = analyses.map((a) => a.repo);

    const ranked = this.scoringService.rank(analyses, repos);

    // Persist composite scores for durable ranking (used by export in Phase 6).
    await Promise.all(
      ranked.map((r) =>
        this.analysisRepo.update(r.analysis.id, {
          compositeScore: r.compositeScore,
        }),
      ),
    );

    const sorted = this.sortRanked(ranked, sort);
    const top10 = sorted.filter((r) => r.rank <= 10);
    const remaining =
      filter === 'top10' ? [] : sorted.filter((r) => r.rank > 10);

    return { top10, remaining, job };
  }

  private sortRanked(ranked: RankedRepo[], sort: ResultsSort): RankedRepo[] {
    const copy = [...ranked];
    switch (sort) {
      case 'name':
        copy.sort((a, b) => a.repo.name.localeCompare(b.repo.name));
        break;
      case 'complexityScore':
        copy.sort(
          (a, b) =>
            b.aiBreakdown.complexityScore - a.aiBreakdown.complexityScore,
        );
        break;
      case 'resumeReadinessScore':
        copy.sort(
          (a, b) =>
            b.aiBreakdown.resumeReadinessScore -
            a.aiBreakdown.resumeReadinessScore,
        );
        break;
      case 'compositeScore':
      default:
        copy.sort((a, b) => b.compositeScore - a.compositeScore);
        break;
    }
    return copy;
  }

  /**
   * Toggle the `pinned` flag on a repo analysis. Enforces the MAX_PINNED cap
   * when pinning (never blocks unpinning).
   */
  async togglePin(
    jobId: string,
    userId: string,
    repoAnalysisId: string,
  ): Promise<RepoAnalysis> {
    await this.findOwnedJob(jobId, userId);
    const analysis = await this.analysisRepo.findOne({
      where: { id: repoAnalysisId, jobId },
    });
    if (!analysis) {
      throw new NotFoundException('Repo analysis not found');
    }

    if (!analysis.pinned) {
      const pinnedCount = await this.analysisRepo.count({
        where: { jobId, pinned: true },
      });
      if (pinnedCount >= MAX_PINNED) {
        throw new BadRequestException(
          `Cannot pin more than ${MAX_PINNED} repositories`,
        );
      }
    }

    analysis.pinned = !analysis.pinned;
    return this.analysisRepo.save(analysis);
  }

  /** Return the pinned analyses for a job, highest composite score first. */
  async getPortfolio(
    jobId: string,
    userId: string,
  ): Promise<RepoAnalysis[]> {
    await this.findOwnedJob(jobId, userId);
    return this.analysisRepo.find({
      where: { jobId, pinned: true },
      relations: { repo: true },
      order: { compositeScore: 'DESC' },
    });
  }

  /** Export the pinned portfolio as Markdown or JSON. */
  async exportPortfolio(
    jobId: string,
    userId: string,
    format: ExportFormat = 'markdown',
  ): Promise<{ contentType: string; body: string }> {
    const pinned = await this.getPortfolio(jobId, userId);

    if (format === 'json') {
      return {
        contentType: 'application/json',
        body: JSON.stringify(
          pinned.map((a) => ({
            name: a.repo.name,
            fullName: a.repo.fullName,
            summary: a.summary,
            techStack: a.techStack,
            resumeBullet: a.resumeBullet,
            compositeScore: a.compositeScore,
          })),
          null,
          2,
        ),
      };
    }

    return { contentType: 'text/markdown', body: this.toMarkdown(pinned) };
  }

  private toMarkdown(pinned: RepoAnalysis[]): string {
    const lines: string[] = ['# Portfolio', ''];
    if (pinned.length === 0) {
      lines.push('_No repositories pinned._');
      return lines.join('\n');
    }

    for (const a of pinned) {
      lines.push(
        `## ${a.repo.name}`,
        '',
        `[${a.repo.fullName}](https://github.com/${a.repo.fullName})`,
        '',
        a.summary ?? a.purpose ?? '',
        '',
      );
      if (a.techStack.length > 0) {
        lines.push(`**Tech stack:** ${a.techStack.join(', ')}`, '');
      }
      if (a.resumeBullet) {
        lines.push(`- ${a.resumeBullet}`, '');
      }
      lines.push(
        `**Composite score:** ${Math.round(a.compositeScore * 100)}/100`,
        '',
      );
    }

    return lines.join('\n');
  }

  async getJob(jobId: string, userId: string): Promise<{
    id: string;
    status: string;
    candidateCount: number;
    totalRepos: number;
    completedCount: number;
    failedCount: number;
    createdAt: Date;
  }> {
    const job = await this.findOwnedJob(jobId, userId);
    return {
      id: job.id,
      status: job.status,
      candidateCount: job.candidateCount,
      totalRepos: job.totalRepos,
      completedCount: job.completedCount,
      failedCount: job.failedCount,
      createdAt: job.createdAt,
    };
  }

  async listJobs(
    userId: string,
    status?: string,
    page = 1,
    perPage = 20,
  ): Promise<{
    jobs: {
      id: string;
      status: string;
      candidateCount: number;
      totalRepos: number;
      completedCount: number;
      failedCount: number;
      createdAt: Date;
      updatedAt: Date;
    }[];
    total: number;
    page: number;
    perPage: number;
  }> {
    const where: Record<string, unknown> = { userId };
    if (status) where['status'] = status;

    const [jobs, total] = await this.jobRepo.findAndCount({
      where: where as Record<string, string>,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * perPage,
      take: perPage,
    });

    return {
      jobs: jobs.map((job) => ({
        id: job.id,
        status: job.status,
        candidateCount: job.candidateCount,
        totalRepos: job.totalRepos,
        completedCount: job.completedCount,
        failedCount: job.failedCount,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      })),
      total,
      page,
      perPage,
    };
  }

  async cancelJob(jobId: string, userId: string): Promise<void> {
    const job = await this.findOwnedJob(jobId, userId);

    if (
      job.status === 'pass2_complete' ||
      job.status === 'failed' ||
      job.status === 'cancelled'
    ) {
      throw new BadRequestException(
        `Cannot cancel a job with status "${job.status}"`,
      );
    }

    const wasRunningPass2 = job.status === 'pass2_started';

    job.status = 'cancelled';
    await this.jobRepo.save(job);

    if (wasRunningPass2) {
      const pendingJobs = await this.pass2Queue.getJobs([
        'waiting',
        'delayed',
        'prioritized',
      ]);
      const toRemove = pendingJobs.filter((j) => j.data.jobId === jobId);
      await Promise.all(toRemove.map((j) => j.remove()));
    }
  }

  async retryJob(
    jobId: string,
    userId: string,
  ): Promise<{ jobId: string }> {
    const job = await this.findOwnedJob(jobId, userId);

    if (job.status !== 'failed' && job.status !== 'cancelled') {
      throw new BadRequestException(
        `Cannot retry a job with status "${job.status}". Only failed or cancelled jobs can be retried.`,
      );
    }

    job.status = 'pass1_complete';
    job.error = null;
    job.completedCount = 0;
    job.failedCount = 0;
    await this.jobRepo.save(job);

    return { jobId: job.id };
  }

  async getQueueStats(): Promise<{
    waiting: number;
    active: number;
    delayed: number;
    completed: number;
    failed: number;
  }> {
    const counts = await this.pass2Queue.getJobCounts();
    return {
      waiting: counts.waiting,
      active: counts.active,
      delayed: counts.delayed,
      completed: counts.completed,
      failed: counts.failed,
    };
  }
}
