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

  getAuthorizationUrl(state?: string): string {
    const clientId = this.config.get<string>('GITHUB_APP_CLIENT_ID');
    const redirectUri = this.config.get<string>('GITHUB_OAUTH_CALLBACK_URL');
    const params = new URLSearchParams({
      client_id: clientId!,
      redirect_uri: redirectUri!,
      scope: 'repo,user',
    });
    if (state) params.set('state', state);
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
    return Buffer.from(raw, 'base64');
  }

  /** Compatibility key for tokens stored before the base64 key format. */
  private deriveLegacyKey(): Buffer {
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
    return `v1:${iv.toString('hex')}:${encrypted.toString('hex')}:${tag.toString('hex')}`;
  }

  decryptToken(encrypted: string): string {
    try {
      const parts = encrypted.split(':');
      const isVersioned = parts[0] === 'v1';
      const values = isVersioned ? parts.slice(1) : parts;
      if (values.length !== 3) {
        throw new Error('Invalid encrypted token envelope');
      }

      const [ivHex, dataHex, tagHex] = values;
      const iv = Buffer.from(ivHex, 'hex');
      const data = Buffer.from(dataHex, 'hex');
      const tag = Buffer.from(tagHex, 'hex');
      if (
        iv.length !== IV_LENGTH ||
        data.length === 0 ||
        tag.length !== 16 ||
        !/^[0-9a-f]+$/i.test(ivHex) ||
        !/^[0-9a-f]+$/i.test(dataHex) ||
        !/^[0-9a-f]+$/i.test(tagHex)
      ) {
        throw new Error('Invalid encrypted token envelope');
      }
      const decipher = crypto.createDecipheriv(
        ALGORITHM,
        isVersioned ? this.deriveKey() : this.deriveLegacyKey(),
        iv,
      );
      decipher.setAuthTag(tag);
      return (
        decipher.update(data).toString('utf-8') + decipher.final('utf-8')
      );
    } catch {
      throw new UnauthorizedException('Stored GitHub token is invalid');
    }
  }

  async issueJwt(user: { id: string; username: string }): Promise<string> {
    return this.jwtService.signAsync({
      sub: user.id,
      username: user.username,
    });
  }
}
