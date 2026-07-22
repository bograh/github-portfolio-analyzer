import { Controller, Get, Req, Res, Query, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthService } from './auth.service';
import { AuthGuard } from './auth.guard';
import { AuthCallbackQueryDto } from './dto/auth-callback-query.dto';
import { UserDto } from './dto/user.dto';
import { User } from '../database/entities/user.entity';
import { GithubConnection } from '../database/entities/github-connection.entity';

interface GitHubUserResponse {
  id: number;
  login: string;
  avatar_url: string;
}

interface JwtPayload {
  sub: string;
  username: string;
}

interface AuthenticatedRequest extends Request {
  user: JwtPayload;
}

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(GithubConnection)
    private readonly connectionRepo: Repository<GithubConnection>,
  ) {}

  @Get('github')
  githubLogin(@Res() res: Response): void {
    const url = this.authService.getAuthorizationUrl();
    res.redirect(url);
  }

  @Get('github/callback')
  async githubCallback(
    @Query() query: AuthCallbackQueryDto,
    @Res({ passthrough: false }) res: Response,
  ): Promise<void> {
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
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });

    const frontendUrl = process.env['FRONTEND_URL'] ?? 'http://localhost:3000';
    res.redirect(frontendUrl);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() req: AuthenticatedRequest): Promise<UserDto> {
    const payload = req.user;
    const user = await this.userRepo.findOne({
      where: { id: payload.sub },
    });
    if (!user) {
      throw new Error('User not found');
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
      throw new Error(`GitHub API error: ${response.status}`);
    }
    return response.json() as Promise<GitHubUserResponse>;
  }
}
