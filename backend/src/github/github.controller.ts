import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GithubService } from './github.service';
import { AuthGuard } from '../auth/auth.guard';
import { GithubConnection } from '../database/entities/github-connection.entity';
import { AuthService } from '../auth/auth.service';
import { User } from '../database/entities/user.entity';

interface JwtPayload {
  sub: string;
  username: string;
}

interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}

@Controller('github')
export class GithubController {
  constructor(
    private readonly githubService: GithubService,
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
  ) {
    const payload = req.user;
    const user = await this.userRepo.findOne({ where: { id: payload.sub } });
    if (!user) {
      throw new Error('User not found');
    }

    const connection = await this.connectionRepo.findOne({
      where: { userId: user.id },
    });
    if (!connection) {
      throw new Error('No GitHub connection found');
    }

    const accessToken = this.authService.decryptToken(
      connection.encryptedAccessToken,
    );

    return this.githubService.listRepos(accessToken, {
      page: page ? parseInt(page, 10) : 1,
      perPage: perPage ? parseInt(perPage, 10) : 30,
    });
  }
}
