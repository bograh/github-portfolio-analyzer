import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;

interface GitHubOAuthTokenResponse {
  access_token?: string;
  scope?: string;
  error?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  getAuthorizationUrl(): string {
    const clientId = this.config.get<string>('GITHUB_APP_CLIENT_ID');
    const redirectUri = this.config.get<string>('GITHUB_OAUTH_CALLBACK_URL');
    const params = new URLSearchParams({
      client_id: clientId!,
      redirect_uri: redirectUri!,
      scope: 'repo,user',
    });
    return `https://github.com/login/oauth/authorize?${params.toString()}`;
  }

  async exchangeCodeForToken(
    code: string,
  ): Promise<{ accessToken: string; scopes: string[] }> {
    const clientId = this.config.get<string>('GITHUB_APP_CLIENT_ID');
    const clientSecret = this.config.get<string>('GITHUB_APP_CLIENT_SECRET');

    const response = await fetch(
      'https://github.com/login/oauth/access_token',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
      },
    );

    const data = (await response.json()) as GitHubOAuthTokenResponse;

    if (data.error) {
      throw new UnauthorizedException(`GitHub OAuth error: ${data.error}`);
    }

    return {
      accessToken: data.access_token!,
      scopes: data.scope ? data.scope.split(',') : [],
    };
  }

  private deriveKey(): Buffer {
    const raw = this.config.get<string>('TOKEN_ENCRYPTION_KEY')!;
    const buf = Buffer.alloc(32);
    const key = Buffer.from(raw, 'utf-8');
    key.copy(buf, 0, 0, Math.min(key.length, 32));
    return buf;
  }

  encryptToken(token: string): string {
    const key = this.deriveKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([
      cipher.update(token, 'utf-8'),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${encrypted.toString('hex')}:${tag.toString('hex')}`;
  }

  decryptToken(encrypted: string): string {
    const key = this.deriveKey();
    const [ivHex, dataHex, tagHex] = encrypted.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const data = Buffer.from(dataHex, 'hex');
    const tag = Buffer.from(tagHex, 'hex');
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    const result =
      decipher.update(data).toString('utf-8') + decipher.final('utf-8');
    return result;
  }

  async issueJwt(user: { id: string; username: string }): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
    });
  }
}
