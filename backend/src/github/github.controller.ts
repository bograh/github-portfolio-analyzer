import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GithubService } from './github.service';
import { RateLimitService } from './rate-limit.service';
import { AuthGuard } from '../auth/auth.guard';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { AuthService } from '../auth/auth.service';
import { User } from '../database/entities/user.entity';
import type { AuthenticatedRequest } from '../auth/types';

@Controller('github')
export class GithubController {
  constructor(
    private readonly githubService: GithubService,
    private readonly rateLimitService: RateLimitService,
    private readonly authService: AuthService,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
  ) {}

  @Get('repos')
  @UseGuards(AuthGuard)
  async listRepos(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('perPage') perPage?: string,
    @Query('since') since?: string,
  ) {
    const accessToken = await this.resolveAccessToken(req);
    return this.githubService.listRepos(accessToken, {
      page: page ? parseInt(page, 10) : 1,
      perPage: perPage ? parseInt(perPage, 10) : 100,
      since,
    });
  }

  @Get('rate-limit')
  @UseGuards(AuthGuard)
  async rateLimit(@Req() req: AuthenticatedRequest) {
    const accessToken = await this.resolveAccessToken(req);
    return this.rateLimitService.checkLimit(accessToken);
  }

  @Get('access')
  @UseGuards(AuthGuard)
  async access(@Req() req: AuthenticatedRequest) {
    const connection = await this.resolveConnection(req);
    const scopes = (connection.scopes ?? []).map((scope) => scope.trim());
    if (scopes.includes('repo')) {
      return {
        selection: 'all' as const,
        installationUrl: null,
      };
    }

    const accessToken = this.authService.decryptToken(
      connection.encryptedAccessToken,
    );
    return this.githubService.getInstallationAccess(accessToken);
  }

  private async resolveAccessToken(req: AuthenticatedRequest): Promise<string> {
    const connection = await this.resolveConnection(req);
    return this.authService.decryptToken(connection.encryptedAccessToken);
  }

  private async resolveConnection(
    req: AuthenticatedRequest,
  ): Promise<GithubConnection> {
    const user = await this.userRepo.findOne({
      where: { id: req.user.sub },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }

    const connection = await this.connectionRepo.findOne({
      where: { userId: user.id },
    });
    if (!connection) {
      throw new NotFoundException('No GitHub connection found');
    }

    return connection;
  }
}
