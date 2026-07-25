import {
  Controller,
  Body,
  Post,
  Patch,
  Get,
  Param,
  Query,
  Req,
  Res,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import type { Response } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  AnalysisService,
  type ResultsSort,
  type ResultsFilter,
  type ExportFormat,
} from './analysis.service';
import { AuthGuard } from '../auth/auth.guard';
import { AuthService } from '../auth/auth.service';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { User } from '../database/entities/user.entity';
import type { AuthenticatedRequest } from '../auth/types';
import { StartAnalysisDto } from './dto/start-analysis.dto';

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
  async startAnalysis(
    @Req() req: AuthenticatedRequest,
    @Body() body: StartAnalysisDto,
  ) {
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

    return this.analysisService.startAnalysis(
      user,
      accessToken,
      body.languages,
      body.since,
    );
  }

  @Get()
  @UseGuards(AuthGuard)
  async listJobs(
    @Req() req: AuthenticatedRequest,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
  ) {
    return this.analysisService.listJobs(
      req.user.sub,
      status,
      page ? parseInt(page, 10) : undefined,
      perPage ? parseInt(perPage, 10) : undefined,
    );
  }

  @Get('queue-stats')
  @UseGuards(AuthGuard)
  async queueStats() {
    return this.analysisService.getQueueStats();
  }

  @Post(':jobId/run-pass-2')
  @UseGuards(AuthGuard)
  async runPass2(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return this.analysisService.runPass2(jobId, req.user.sub);
  }

  @Post(':jobId/cancel')
  @UseGuards(AuthGuard)
  async cancelJob(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    await this.analysisService.cancelJob(jobId, req.user.sub);
    return { cancelled: true };
  }

  @Post(':jobId/retry')
  @UseGuards(AuthGuard)
  async retryJob(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return this.analysisService.retryJob(jobId, req.user.sub);
  }

  @Get(':jobId/results')
  @UseGuards(AuthGuard)
  async getResults(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Query('sort') sort?: ResultsSort,
    @Query('filter') filter?: ResultsFilter,
  ) {
    return this.analysisService.getResults(
      jobId,
      req.user.sub,
      sort,
      filter,
    );
  }

  @Patch(':jobId/pin/:repoAnalysisId')
  @UseGuards(AuthGuard)
  async togglePin(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Param('repoAnalysisId') repoAnalysisId: string,
  ) {
    const analysis = await this.analysisService.togglePin(
      jobId,
      req.user.sub,
      repoAnalysisId,
    );
    return { id: analysis.id, pinned: analysis.pinned };
  }

  @Get(':jobId/portfolio')
  @UseGuards(AuthGuard)
  async getPortfolio(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return this.analysisService.getPortfolio(jobId, req.user.sub);
  }

  @Get(':jobId/export')
  @UseGuards(AuthGuard)
  async exportPortfolio(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
    @Res() res: Response,
    @Query('format') format?: ExportFormat,
  ) {
    const { contentType, body } = await this.analysisService.exportPortfolio(
      jobId,
      req.user.sub,
      format,
    );
    const ext = format === 'json' ? 'json' : 'md';
    res
      .setHeader('Content-Type', contentType)
      .setHeader(
        'Content-Disposition',
        `attachment; filename="portfolio-${jobId}.${ext}"`,
      )
      .send(body);
  }

  @Get(':jobId')
  @UseGuards(AuthGuard)
  async getJob(
    @Req() req: AuthenticatedRequest,
    @Param('jobId') jobId: string,
  ) {
    return this.analysisService.getJob(jobId, req.user.sub);
  }
}
