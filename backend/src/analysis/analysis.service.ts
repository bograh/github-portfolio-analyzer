import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Brackets, Repository } from 'typeorm';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';
import { HeuristicScore } from '../scoring/dto/score.dto';
import { LlmService } from './llm.service';
import { AuthService } from '../auth/auth.service';
import { ConsentService } from '../auth/consent.service';
import type { RepoContext } from './dto/analysis.dto';
import { PASS2_QUEUE, type Pass2JobData } from './pass2.constants';
import type { RankedRepo } from '../scoring/dto/score.dto';
import { CandidateStateService } from './candidate-state.service';
import { AnalysisCandidate } from '../database/entities/analysis-candidate.entity';
import { RateLimitService } from '../common/rate-limit.service';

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
    @InjectRepository(AnalysisCandidate)
    private readonly candidateRepo: Repository<AnalysisCandidate>,
    @InjectQueue(PASS2_QUEUE)
    private readonly pass2Queue: Queue<Pass2JobData>,
    private readonly githubService: GithubService,
    private readonly scoringService: ScoringService,
    private readonly llmService: LlmService,
    private readonly authService: AuthService,
    private readonly consentService: ConsentService,
    private readonly candidateState: CandidateStateService,
    private readonly rateLimits: RateLimitService,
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
    userId: string,
    languages: Array<string | null>,
    since?: string,
    includePrivate = false,
  ): Promise<{ jobId: string; candidateCount: number }> {
    if (includePrivate) {
      const consent = await this.consentService.get(userId);
      if (!consent.enabled) {
        throw new BadRequestException(
          'Private repository analysis requires consent',
        );
      }
    }

    const connection = await this.connectionRepo.findOne({
      where: { userId },
    });
    if (!connection?.lastRepoSyncAt) {
      throw new BadRequestException(
        'Refresh repositories before starting analysis',
      );
    }

    let job = this.jobRepo.create({
      userId,
      status: 'queued',
      selectedLanguages: languages,
      selectedSince: since ?? null,
    });
    job = await this.jobRepo.save(job);

    try {
      const knownLanguages = languages.filter(
        (language): language is string => language !== null,
      );
      const includesUnknown = languages.includes(null);
      const query = this.repoRepo
        .createQueryBuilder('repo')
        .where('repo.ownerId = :userId', { userId })
        .andWhere('repo.available = true');
      if (!includePrivate) {
        query.andWhere('repo.private = false');
      }
      if (since) {
        query.andWhere('repo.pushedAt >= :since', { since });
      }
      query.andWhere(
        new Brackets((languageQuery) => {
          if (knownLanguages.length > 0) {
            languageQuery.where('repo.language IN (:...languages)', {
              languages: knownLanguages,
            });
          }
          if (includesUnknown) {
            if (knownLanguages.length > 0) {
              languageQuery.orWhere('repo.language IS NULL');
            } else {
              languageQuery.where('repo.language IS NULL');
            }
          }
        }),
      );
      const repos = await query.getMany();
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
      await this.candidateState.createCandidates(job.id, candidateRepoIds);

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

    if (job.status === 'pass2_started') {
      return { jobId, queued: candidates.length };
    }
    if (job.status !== 'pass1_complete') {
      throw new BadRequestException(
        `Cannot start pass 2 from status "${job.status}"`,
      );
    }
    if (candidates.length === 0) {
      job.status = 'pass2_complete';
      await this.jobRepo.save(job);
      return { jobId, queued: 0 };
    }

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
          jobId: `analysis:${jobId}:${repoId}`,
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
  async processPass2Job(
    jobId: string,
    repoId: string,
  ): Promise<RepoAnalysis | null> {
    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) {
      throw new NotFoundException('Analysis job not found');
    }
    if (job.status !== 'pass2_started') return null;
    if (!(await this.candidateState.claimByJobRepo(jobId, repoId))) return null;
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
    analysis.llmProvider = result.provenance.provider;
    analysis.llmModel = result.provenance.model;
    analysis.promptVersion = result.provenance.promptVersion;
    analysis.outputSchemaVersion = result.provenance.outputSchemaVersion;
    analysis.scoringVersion = result.provenance.scoringVersion;
    analysis.llmLatencyMs = result.provenance.latencyMs;
    analysis.llmInputTokens = result.provenance.inputTokens;
    analysis.llmOutputTokens = result.provenance.outputTokens;
    analysis.llmRepaired = result.provenance.repaired;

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
  async getPortfolio(jobId: string, userId: string): Promise<RepoAnalysis[]> {
    await this.findOwnedJob(jobId, userId);
    return this.analysisRepo.find({
      where: { jobId, pinned: true },
      relations: { repo: true },
      order: { compositeScore: 'DESC' },
    });
  }

  /** Export every persisted repository analysis for a completed job. */
  async exportAnalysis(
    jobId: string,
    userId: string,
    format: ExportFormat = 'markdown',
  ): Promise<{ contentType: string; filename: string; body: string }> {
    const job = await this.findOwnedJob(jobId, userId);
    if (job.status !== 'pass2_complete') {
      throw new BadRequestException(
        `Analysis is not complete (current status: ${job.status})`,
      );
    }

    const analyses = await this.analysisRepo.find({
      where: { jobId },
      relations: { repo: true },
    });
    const ranked = this.sortRanked(
      this.scoringService.rank(
        analyses,
        analyses.map((analysis) => analysis.repo),
      ),
      'compositeScore',
    );
    await Promise.all(
      ranked.map((item) =>
        this.analysisRepo.update(item.analysis.id, {
          compositeScore: item.compositeScore,
        }),
      ),
    );

    const exportView = {
      schemaVersion: 1,
      job: {
        id: job.id,
        createdAt: job.createdAt.toISOString(),
        status: job.status,
        selectedLanguages: job.selectedLanguages ?? [],
        selectedSince: job.selectedSince ?? null,
        totalRepos: job.totalRepos,
        candidateCount: job.candidateCount,
        completedCount: job.completedCount,
        failedCount: job.failedCount,
      },
      repositories: ranked.map(
        ({ rank, compositeScore, repo, analysis, aiBreakdown }) => ({
          rank,
          name: repo.name,
          fullName: repo.fullName,
          url: `https://github.com/${repo.fullName}`,
          private: repo.private,
          language: repo.language,
          pinned: analysis.pinned,
          compositeScore,
          complexityScore: aiBreakdown.complexityScore,
          resumeReadinessScore: aiBreakdown.resumeReadinessScore,
          purpose: analysis.purpose,
          summary: analysis.summary,
          techStack: analysis.techStack,
          architecturalPatterns: analysis.architecturalPatterns,
          completeness: analysis.completeness,
          notableQualities: analysis.notableQualities,
          resumeBullet: analysis.resumeBullet,
        }),
      ),
    };
    const date = job.createdAt.toISOString().slice(0, 10);
    const extension = format === 'json' ? 'json' : 'md';
    const filename = `github-portfolio-analysis-${date}-${job.id.slice(0, 8)}.${extension}`;

    if (format === 'json') {
      return {
        contentType: 'application/json',
        filename,
        body: JSON.stringify(exportView, null, 2),
      };
    }

    const languageLabel = exportView.job.selectedLanguages.length
      ? exportView.job.selectedLanguages
          .map((language) => language ?? 'Unknown')
          .join(', ')
      : 'Not recorded';
    const lines = [
      '# GitHub Portfolio Analysis',
      '',
      `- **Job:** ${job.id}`,
      `- **Created:** ${exportView.job.createdAt}`,
      `- **Status:** ${job.status}`,
      `- **Languages:** ${languageLabel}`,
      `- **Oldest push date:** ${exportView.job.selectedSince ?? 'Not restricted'}`,
      `- **Repositories:** ${job.totalRepos}`,
      `- **Candidates:** ${job.candidateCount}`,
      `- **Completed:** ${job.completedCount}`,
      `- **Failed:** ${job.failedCount}`,
      '',
    ];

    for (const repo of exportView.repositories) {
      lines.push(
        `## ${repo.rank}. ${repo.name}`,
        '',
        `[${repo.fullName}](${repo.url})`,
        '',
        `- **Visibility:** ${repo.private ? 'Private' : 'Public'}`,
        `- **Language:** ${repo.language ?? 'Unknown'}`,
        `- **Composite score:** ${Math.round(repo.compositeScore * 100)}/100`,
        `- **Complexity:** ${Math.round(repo.complexityScore * 100)}/100`,
        `- **Resume readiness:** ${Math.round(repo.resumeReadinessScore * 100)}/100`,
        `- **Pinned:** ${repo.pinned ? 'Yes' : 'No'}`,
        '',
        `**Purpose:** ${repo.purpose}`,
        '',
        `**Summary:** ${repo.summary ?? ''}`,
        '',
        `**Tech stack:** ${repo.techStack.join(', ') || 'Not identified'}`,
        '',
        `**Architectural patterns:** ${repo.architecturalPatterns ?? 'Not identified'}`,
        '',
        `**Completeness:** ${repo.completeness ?? 'Not assessed'}`,
        '',
        `**Notable qualities:** ${repo.notableQualities.join(', ') || 'None recorded'}`,
        '',
        `**Resume bullet:** ${repo.resumeBullet ?? 'Not generated'}`,
        '',
      );
    }

    return {
      contentType: 'text/markdown',
      filename,
      body: lines.join('\n'),
    };
  }

  async getJob(
    jobId: string,
    userId: string,
  ): Promise<{
    id: string;
    status: string;
    candidateCount: number;
    totalRepos: number;
    completedCount: number;
    failedCount: number;
    createdAt: Date;
    updatedAt: Date;
    selectedLanguages: Array<string | null>;
    selectedSince: string | null;
    candidates: Array<{
      repoId: string;
      status: string;
      failureCategory: string | null;
      failureMessage: string | null;
    }>;
  }> {
    const job = await this.findOwnedJob(jobId, userId);
    const candidates = await this.candidateRepo.find({
      where: { jobId },
      select: {
        repoId: true,
        status: true,
        failureCategory: true,
        failureMessage: true,
      },
      order: { createdAt: 'ASC' },
    });
    return {
      id: job.id,
      status: job.status,
      candidateCount: job.candidateCount,
      totalRepos: job.totalRepos,
      completedCount: job.completedCount,
      failedCount: job.failedCount,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      selectedLanguages: job.selectedLanguages ?? [],
      selectedSince: job.selectedSince ?? null,
      candidates: candidates.map((candidate) => ({
        repoId: candidate.repoId,
        status: candidate.status,
        failureCategory: candidate.failureCategory,
        failureMessage: candidate.failureMessage,
      })),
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
      selectedLanguages: Array<string | null>;
      selectedSince: string | null;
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
        selectedLanguages: job.selectedLanguages ?? [],
        selectedSince: job.selectedSince ?? null,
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
    await this.candidateState.cancelUnfinished(jobId);
    await this.rateLimits.releaseActive(userId, jobId);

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

  async retryJob(jobId: string, userId: string): Promise<{ jobId: string }> {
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
    await this.candidateState.resetRetryable(jobId);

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
