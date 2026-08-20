/* eslint-disable @typescript-eslint/unbound-method */
import { ConsentController } from './consent.controller';
import { ConsentService } from './consent.service';

describe('ConsentController', () => {
  const consentService = {
    get: jest.fn(),
    grant: jest.fn(),
    revoke: jest.fn(),
  } as unknown as ConsentService;
  const controller = new ConsentController(consentService);
  const request = { user: { sub: 'user-1' } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('reads consent for the authenticated user', async () => {
    jest.mocked(consentService.get).mockResolvedValue({
      enabled: false,
      acceptedAt: null,
      policyVersion: 'private-analysis-v1',
    });

    await expect(controller.get(request)).resolves.toEqual(
      expect.objectContaining({ enabled: false }),
    );
    expect(consentService.get).toHaveBeenCalledWith('user-1');
  });

  it('grants and revokes consent for the authenticated user', async () => {
    jest.mocked(consentService.grant).mockResolvedValue({
      enabled: true,
      acceptedAt: new Date(),
      policyVersion: 'private-analysis-v1',
    });
    jest.mocked(consentService.revoke).mockResolvedValue({
      enabled: false,
      acceptedAt: null,
      policyVersion: 'private-analysis-v1',
    });

    await controller.grant(request);
    await controller.revoke(request);

    expect(consentService.grant).toHaveBeenCalledWith('user-1');
    expect(consentService.revoke).toHaveBeenCalledWith('user-1');
  });
});
