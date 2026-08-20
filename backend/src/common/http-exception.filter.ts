import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppLogger } from '../observability/app-logger.service';
import { requestContext } from '../observability/request-context.middleware';

/**
 * Catches everything and emits a standardized error shape:
 * `{ error: string, statusCode: number }`. Unknown errors are logged and
 * reported as a generic 500 so internals never leak to clients.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new AppLogger();

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal server error';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        error = body;
      } else if (typeof body === 'object' && body !== null) {
        const message = (body as { message?: string | string[] }).message;
        error = Array.isArray(message)
          ? message.join(', ')
          : (message ?? exception.message);
      }
    } else if (exception instanceof Error) {
      this.logger.error('unhandled_exception', {
        method: request.method,
        route: request.path,
        statusCode,
        message: exception.message,
      });
    }

    response.status(statusCode).json({
      error,
      statusCode,
      requestId: requestContext.getStore()?.requestId,
    });
  }
}
