import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  Req,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AnalysisService,
  type ResultsSort,
  type ResultsFilter,
} from './analysis.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { User } from '../database/entities/user.entity';
import type { AuthenticatedRequest } from '../auth/types';

@Controller('analysis')
export class AnalysisController {
  constructor(
    private readonly analysisService: AnalysisService,
    private readonly authService: AuthService,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  @Post('start')
  @UseGuards(AuthGuard)
  async startAnalysis(@Req() req: AuthenticatedRequest) {
    const payload = req.user;
    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const connection = await this.connectionRepo.findOne({
      where: { userId: user.id },
    });
    if (!connection) {
      throw new NotFoundException('No GitHub connection found');
    }

    const accessToken = this.authService.decryptToken(
      connection.encryptedAccessToken,
    );

    return this.analysisService.startAnalysis(user, accessToken);
  }

  @Post(':jobId/run-pass-2')
  @UseGuards(AuthGuard)
  async runPass2(@Param('jobId') jobId: string) {
    return this.analysisService.runPass2(jobId);
  }

  @Get(':jobId/results')
  @UseGuards(AuthGuard)
  async getResults(
    @Param('jobId') jobId: string,
    @Query('sort') sort?: ResultsSort,
    @Query('filter') filter?: ResultsFilter,
  ) {
    return this.analysisService.getResults(jobId, sort, filter);
  }

  @Get(':jobId')
  @UseGuards(AuthGuard)
  async getJob(@Param('jobId') jobId: string) {
    const job = await this.analysisService.getJob(jobId);
    if (!job) {
      throw new NotFoundException('Analysis job not found');
    }
    return job;
  }
}
