/* eslint-disable @typescript-eslint/unbound-method */
import { BadRequestException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OAuthStateService } from './oauth-state.service';

describe('AuthController', () => {
  const authService = {
    getAuthorizationUrl: jest.fn(),
    exchangeCodeForToken: jest.fn(),
    encryptToken: jest.fn(),
    issueJwt: jest.fn(),
  } as unknown as AuthService;
  const oauthState = {
    create: jest.fn(),
    verify: jest.fn(),
  } as unknown as OAuthStateService;
  const userRepo = { findOne: jest.fn(), create: jest.fn(), save: jest.fn() };
  const connectionRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const controller = new AuthController(
    authService,
    oauthState,
    userRepo as never,
    connectionRepo as never,
  );

  function response() {
    const res = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
      redirect: jest.fn(),
      status: jest.fn().mockReturnThis(),
      send: jest.fn(),
    };
    return res;
  }

  beforeEach(() => jest.clearAllMocks());

  it('stores OAuth state in a short-lived cookie and sends it to GitHub', () => {
    const res = response();
    jest.mocked(oauthState.create).mockReturnValue('expected-state');
    jest
      .mocked(authService.getAuthorizationUrl)
      .mockReturnValue('https://github.test/authorize');

    controller.githubLogin(res as never);

    expect(res.cookie).toHaveBeenCalledWith(
      'oauth_state',
      'expected-state',
      expect.objectContaining({ httpOnly: true, maxAge: 10 * 60 * 1000 }),
    );
    expect(authService.getAuthorizationUrl).toHaveBeenCalledWith(
      'expected-state',
    );
    expect(res.redirect).toHaveBeenCalledWith('https://github.test/authorize');
  });

  it('rejects a callback with missing or mismatched OAuth state', async () => {
    const res = response();
    jest.mocked(oauthState.verify).mockReturnValue(false);

    await expect(
      controller.githubCallback(
        { code: 'code', state: 'wrong' },
        {
          cookies: { oauth_state: 'expected' },
        } as never,
        res as never,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(authService.exchangeCodeForToken).not.toHaveBeenCalled();
    expect(res.clearCookie).toHaveBeenCalledWith(
      'oauth_state',
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it('clears the session cookie when logging out', () => {
    const res = response();

    controller.logout(res as never);

    expect(res.clearCookie).toHaveBeenCalledWith(
      'jwt',
      expect.objectContaining({ httpOnly: true, path: '/' }),
    );
  });
});
