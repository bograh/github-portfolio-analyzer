import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GithubService } from './github.service';
import { RateLimitService } from './rate-limit.service';
import { GithubController } from './github.controller';
import { AuthModule } from '../auth/auth.module';
import { Repo } from '../database/entities/repo.entity';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([Repo, User, GithubConnection]),
    AuthModule,
  ],
  controllers: [GithubController],
  providers: [GithubService, RateLimitService],
  exports: [GithubService, RateLimitService],
})
export class GithubModule {}
