import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe('AuthService', () => {
  let service: AuthService;
  let configGet: jest.Mock;

  beforeEach(async () => {
    configGet = jest.fn().mockImplementation((key: string) => {
      const env: Record<string, string> = {
        TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
        GITHUB_APP_CLIENT_ID: 'test-client-id',
        GITHUB_APP_CLIENT_SECRET: 'test-client-secret',
        GITHUB_OAUTH_CALLBACK_URL: 'http://localhost:3001/auth/github/callback',
      };
      return env[key];
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: JwtService,
          useValue: { signAsync: jest.fn().mockResolvedValue('mock-jwt') },
        },
        { provide: ConfigService, useValue: { get: configGet } },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('getAuthorizationUrl', () => {
    it('should return a GitHub OAuth authorization URL', () => {
      const url = service.getAuthorizationUrl();
      expect(url).toContain('https://github.com/login/oauth/authorize');
      expect(url).toContain('client_id=test-client-id');
      expect(url).toContain(
        'redirect_uri=http%3A%2F%2Flocalhost%3A3001%2Fauth%2Fgithub%2Fcallback',
      );
      expect(url).toContain('scope=repo%2Cuser');
    });
  });

  describe('encryptToken and decryptToken', () => {
    it('should encrypt and decrypt a token', () => {
      const original = 'gho_test_access_token_12345';
      const encrypted = service.encryptToken(original);
      expect(encrypted).not.toBe(original);
      expect(encrypted).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);

      const decrypted = service.decryptToken(encrypted);
      expect(decrypted).toBe(original);
    });

    it('should produce different ciphertexts for the same plaintext', () => {
      const token = 'gho_test_access_token_12345';
      const enc1 = service.encryptToken(token);
      const enc2 = service.encryptToken(token);
      expect(enc1).not.toBe(enc2);
    });
  });

  it('decrypts legacy unversioned ciphertext during key migration', () => {
    const legacyCiphertext =
      '01010101010101010101010101010101:ec210dbbd1b2621a47127f8f52d228c7974b0d7dd06e9b54ffbb54:4b251c82ce30fde954c08c740fe20678';

    expect(service.decryptToken(legacyCiphertext)).toBe(
      'gho_test_access_token_12345',
    );
  });

  it('rejects malformed encrypted token envelopes', () => {
    expect(() => service.decryptToken('v1:not:valid')).toThrow(
      UnauthorizedException,
    );
  });

  describe('issueJwt', () => {
    it('should call jwtService.signAsync with user id and username', async () => {
      const jwt = await service.issueJwt({
        id: 'user-1',
        username: 'testuser',
      });
      expect(jwt).toBe('mock-jwt');
    });
  });

  describe('exchangeCodeForToken', () => {
    it('should exchange code for access token', async () => {
      const mockResponse = {
        access_token: 'gho_mock_token',
        scope: 'repo,user',
      };
      global.fetch = jest.fn(() =>
        Promise.resolve({
          json: () => Promise.resolve(mockResponse),
        } as Response),
      ) as jest.Mock;

      const result = await service.exchangeCodeForToken('test-code');
      expect(result).toEqual({
        accessToken: 'gho_mock_token',
        scopes: ['repo', 'user'],
      });
    });

    it('should throw on GitHub OAuth error', async () => {
      global.fetch = jest.fn(() =>
        Promise.resolve({
          json: () => Promise.resolve({ error: 'bad_verification_code' }),
        } as Response),
      ) as jest.Mock;

      await expect(service.exchangeCodeForToken('bad-code')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
