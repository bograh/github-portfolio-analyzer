import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';
import { GithubService } from '../github/github.service';
import { ScoringService } from '../scoring/scoring.service';
import { HeuristicScore } from '../scoring/dto/score.dto';

@Injectable()
export class AnalysisService {
  constructor(
    @InjectRepository(AnalysisJob)
    private readonly jobRepo: Repository<AnalysisJob>,
    @InjectRepository(Repo)
    private readonly repoRepo: Repository<Repo>,
    private readonly githubService: GithubService,
    private readonly scoringService: ScoringService,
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
