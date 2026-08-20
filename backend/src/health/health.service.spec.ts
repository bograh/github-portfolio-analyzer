import { HealthService } from './health.service';

describe('HealthService', () => {
  const dataSource = { query: jest.fn() };
  const queue = { waitUntilReady: jest.fn() };
  const service = new HealthService(dataSource as never, queue as never);

  beforeEach(() => jest.clearAllMocks());

  it('reports ready only while database and Redis are reachable', async () => {
    dataSource.query.mockResolvedValue([{ '?column?': 1 }]);
    queue.waitUntilReady.mockResolvedValue(undefined);

    await expect(service.ready()).resolves.toEqual({ status: 'ok' });

    queue.waitUntilReady.mockRejectedValue(new Error('down'));
    await expect(service.ready()).resolves.toEqual({
      status: 'error',
      dependencies: ['redis'],
    });
  });

  it('becomes unready while shutting down without affecting liveness', async () => {
    service.beginShutdown();

    await expect(service.live()).resolves.toEqual({ status: 'ok' });
    await expect(service.ready()).resolves.toEqual({
      status: 'error',
      dependencies: ['shutdown'],
    });
  });
});
