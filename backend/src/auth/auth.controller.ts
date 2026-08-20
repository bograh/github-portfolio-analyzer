import {
  Controller,
  Get,
  Post,
  Req,
  Res,
  Query,
  UseGuards,
  NotFoundException,
  UnauthorizedException,
  BadRequestException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthService } from './auth.service';
import { OAuthStateService } from './oauth-state.service';
import { AuthGuard } from './auth.guard';
import { AuthCallbackQueryDto } from './dto/auth-callback-query.dto';
import { UserDto } from './dto/user.dto';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';
import type { AuthenticatedRequest } from './types';

interface GitHubUserResponse {
  id: number;
  login: string;
  avatar_url: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly oauthState: OAuthStateService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
  ) {}

  private readonly secureCookie = {
    httpOnly: true,
    secure: process.env['NODE_ENV'] === 'production',
    sameSite: 'lax' as const,
    path: '/',
  };

  @Get('github')
  githubLogin(@Res() res: Response): void {
    const state = this.oauthState.create();
    res.cookie('oauth_state', state, {
      ...this.secureCookie,
      maxAge: 10 * 60 * 1000,
    });
    const url = this.authService.getAuthorizationUrl(state);
    res.redirect(url);
  }

  @Get('github/callback')
  async githubCallback(
    @Query() query: AuthCallbackQueryDto,
    @Req() req: Request,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
    const expectedState = (req.cookies as Record<string, string> | undefined)
      ?.oauth_state;
    res.clearCookie('oauth_state', this.secureCookie);
    if (!this.oauthState.verify(expectedState, query.state)) {
      throw new BadRequestException('Invalid OAuth state');
    }

    const { accessToken, scopes } = await this.authService.exchangeCodeForToken(
      query.code,
    );

    const githubUser = await this.fetchGitHubUser(accessToken);

    let user: User | null = await this.userRepo.findOne({
      where: { githubId: githubUser.id },
    });

    if (user) {
      user.username = githubUser.login;
      user.avatarUrl = githubUser.avatar_url;
      await this.userRepo.save(user);
    } else {
      user = this.userRepo.create({
        githubId: githubUser.id,
        username: githubUser.login,
        avatarUrl: githubUser.avatar_url,
      });
      await this.userRepo.save(user);
    }

    const encryptedToken = this.authService.encryptToken(accessToken);

    let connection: GithubConnection | null = await this.connectionRepo.findOne(
      {
        where: { userId: user.id },
      },
    );

    if (connection) {
      connection.encryptedAccessToken = encryptedToken;
      connection.scopes = scopes;
      await this.connectionRepo.save(connection);
    } else {
      connection = this.connectionRepo.create({
        userId: user.id,
        encryptedAccessToken: encryptedToken,
        scopes,
      });
      await this.connectionRepo.save(connection);
    }

    const jwt = await this.authService.issueJwt({
      id: user.id,
      username: user.username,
    });

    res.cookie('jwt', jwt, {
      ...this.secureCookie,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    const frontendUrl = process.env['FRONTEND_URL'] ?? 'http://localhost:3000';
    res.redirect(frontendUrl);
  }

  @Post('logout')
  logout(@Res() res: Response): void {
    res.clearCookie('jwt', this.secureCookie);
    res.status(204).send();
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: AuthenticatedRequest): Promise<UserDto> {
    const payload = req.user;
    const user = await this.userRepo.findOne({
      where: { id: payload.sub },
    });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return {
      id: user.id,
      githubId: user.githubId,
      username: user.username,
      avatarUrl: user.avatarUrl,
    };
  }

  private async fetchGitHubUser(
    accessToken: string,
  ): Promise<GitHubUserResponse> {
    const response = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/vnd.github.v3+json',
      },
    });
    if (!response.ok) {
      throw new UnauthorizedException(`GitHub API error: ${response.status}`);
    }
    return response.json() as Promise<GitHubUserResponse>;
  }
}
