import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { PASS2_QUEUE } from './pass2.constants';
import { AnalysisService } from './analysis.service';
import { AnalysisController } from './analysis.controller';
import { LlmService } from './llm.service';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { GithubModule } from '../github/github.module';
import { ScoringModule } from '../scoring/scoring.module';
import { AuthModule } from '../auth/auth.module';
import { CandidateStateService } from './candidate-state.service';
import { AnalysisCandidate } from '../database/entities/analysis-candidate.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AnalysisJob,
      Repo,
      RepoAnalysis,
      User,
      GithubConnection,
      AnalysisCandidate,
    ]),
    BullModule.registerQueue({ name: PASS2_QUEUE }),
    GithubModule,
    ScoringModule,
    AuthModule,
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService, CandidateStateService, LlmService],
  exports: [AnalysisService, CandidateStateService],
})
export class AnalysisModule {}
