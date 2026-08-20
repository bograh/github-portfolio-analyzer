import { ConsentService, PRIVATE_ANALYSIS_POLICY_VERSION } from './consent.service';

describe('ConsentService', () => {
  const repo = {
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
  };
  const service = new ConsentService(repo as never);

  beforeEach(() => jest.clearAllMocks());

  it('treats a user without a row as opted out', async () => {
    repo.findOne.mockResolvedValue(null);

    await expect(service.get('user-1')).resolves.toEqual({
      enabled: false,
      acceptedAt: null,
      policyVersion: PRIVATE_ANALYSIS_POLICY_VERSION,
    });
  });

  it('grants consent with the current policy version', async () => {
    repo.findOne.mockResolvedValue(null);
    repo.create.mockReturnValue({ userId: 'user-1' });
    repo.save.mockImplementation(async (value: object) => value);

    await expect(service.grant('user-1')).resolves.toEqual(
      expect.objectContaining({
        enabled: true,
        policyVersion: PRIVATE_ANALYSIS_POLICY_VERSION,
      }),
    );
  });

  it('revokes consent without deleting its acceptance history', async () => {
    const consent = {
      userId: 'user-1',
      privateAnalysisEnabled: true,
      acceptedAt: new Date('2026-08-20T00:00:00Z'),
      policyVersion: PRIVATE_ANALYSIS_POLICY_VERSION,
    };
    repo.findOne.mockResolvedValue(consent);
    repo.save.mockImplementation(async (value: object) => value);

    await expect(service.revoke('user-1')).resolves.toEqual({
      enabled: false,
      acceptedAt: null,
      policyVersion: PRIVATE_ANALYSIS_POLICY_VERSION,
    });
    expect(consent.privateAnalysisEnabled).toBe(false);
  });
});
