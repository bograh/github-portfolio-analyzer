import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AnalysisService } from './analysis.service';
import { AnalysisController } from './analysis.controller';
import { AnalysisJob } from '../database/entities/analysis-job.entity';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { GithubModule } from '../github/github.module';
import { ScoringModule } from '../scoring/scoring.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AnalysisJob, Repo, User, GithubConnection]),
    GithubModule,
    ScoringModule,
    AuthModule,
  ],
  controllers: [AnalysisController],
  providers: [AnalysisService],
})
export class AnalysisModule {}
