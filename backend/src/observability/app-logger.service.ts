import { Injectable, Optional } from '@nestjs/common';
import pino from 'pino';
import { requestContext } from './request-context.middleware';

type LogFields = Record<string, unknown>;
type LogWriter = (entry: LogFields) => void;

const SENSITIVE_KEY =
  /authorization|cookie|token|secret|api[_-]?key|source|raw/i;

@Injectable()
export class AppLogger {
  private readonly logger = pino({ level: process.env['LOG_LEVEL'] ?? 'info' });

  constructor(@Optional() private readonly writer?: LogWriter) {}

  error(event: string, fields: LogFields = {}): void {
    const entry = {
      event,
      requestId: requestContext.getStore()?.requestId,
      ...(redact(fields) as LogFields),
    };
    if (this.writer) this.writer(entry);
    else this.logger.error(entry);
  }

  info(event: string, fields: LogFields = {}): void {
    const entry = {
      event,
      requestId: requestContext.getStore()?.requestId,
      ...(redact(fields) as LogFields),
    };
    if (this.writer) this.writer(entry);
    else this.logger.info(entry);
  }
}

function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value as LogFields).map(([key, nested]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[redacted]' : redact(nested),
    ]),
  );
}
