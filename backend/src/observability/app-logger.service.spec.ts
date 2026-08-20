import { AppLogger } from './app-logger.service';

describe('AppLogger', () => {
  it('redacts sensitive fields recursively before logging', () => {
    const write = jest.fn();
    const logger = new AppLogger(write);

    logger.error('request_failed', {
      authorization: 'Bearer top-secret',
      nested: { token: 'token-value', source: 'const secret = 1' },
      safe: 'kept',
    });

    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'request_failed',
        authorization: '[redacted]',
        nested: { token: '[redacted]', source: '[redacted]' },
        safe: 'kept',
      }),
    );
  });
});
