import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { User } from '../database/entities/user.entity';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';
import { HeuristicScore } from '../scoring/dto/score.dto';
import { LlmService } from './llm.service';
import type { RepoContext } from './dto/analysis.dto';

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(AnalysisJob)
    private readonly jobRepo: Repository<AnalysisJob>,
    @InjectRepository(Repo)
    private readonly repoRepo: Repository<Repo>,
    @InjectRepository(RepoAnalysis)
    private readonly analysisRepo: Repository<RepoAnalysis>,
    private readonly githubService: GithubService,
    private readonly scoringService: ScoringService,
    private readonly llmService: LlmService,
  ) {}

  async startAnalysis(
    user: User,
    accessToken: string,
  ): Promise<{ jobId: string; candidateCount: number }> {
    let job = this.jobRepo.create({
      userId: user.id,
      status: 'queued',
    });
    job = await this.jobRepo.save(job);

    try {
      await this.githubService.fetchAndUpsertRepos(user, accessToken);

      const repos = await this.repoRepo.find({
        where: { ownerId: user.id },
      });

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
      throw error;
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

  async getJob(jobId: string): Promise<{
    id: string;
    status: string;
    candidateCount: number;
    totalRepos: number;
    createdAt: Date;
  } | null> {
    const job = await this.jobRepo.findOne({ where: { id: jobId } });
    if (!job) return null;
    return {
      id: job.id,
      status: job.status,
      candidateCount: job.candidateCount,
      totalRepos: job.totalRepos,
      createdAt: job.createdAt,
    };
  }
}
