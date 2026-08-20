import type { NextFunction, Request, Response } from 'express';
import { RequestContextMiddleware } from './request-context.middleware';

describe('RequestContextMiddleware', () => {
  it('propagates a safe client request id', () => {
    const middleware = new RequestContextMiddleware();
    const request = {
      header: jest.fn().mockReturnValue('req_123-abcdefghijkl'),
    } as unknown as Request;
    const response = { setHeader: jest.fn() } as unknown as Response;
    const next = jest.fn() as NextFunction;

    middleware.use(request, response, next);

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(response.setHeader).toHaveBeenCalledWith(
      'x-request-id',
      'req_123-abcdefghijkl',
    );
    expect(next).toHaveBeenCalled();
  });

  it('replaces malformed client request ids', () => {
    const middleware = new RequestContextMiddleware();
    const request = {
      header: jest.fn().mockReturnValue('bad id\n'),
    } as unknown as Request;
    const response = { setHeader: jest.fn() } as unknown as Response;

    middleware.use(request, response, jest.fn() as NextFunction);

    // eslint-disable-next-line @typescript-eslint/unbound-method
    expect(response.setHeader).toHaveBeenCalledWith(
      'x-request-id',
      expect.stringMatching(/^[A-Za-z0-9_-]{16,128}$/),
    );
  });
});
