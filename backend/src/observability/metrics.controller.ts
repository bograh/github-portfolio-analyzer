import {
  Controller,
  Get,
  Headers,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { MetricsService } from './metrics.service';

@Controller()
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('metrics')
  async getMetrics(
    @Headers('authorization') authorization: string | undefined,
    @Res() response: Response,
  ): Promise<void> {
    const configuredToken = process.env['METRICS_BEARER_TOKEN'];
    if (
      configuredToken &&
      !matchesBearerToken(authorization, configuredToken)
    ) {
      throw new UnauthorizedException();
    }
    response.setHeader('Content-Type', this.metrics.contentType());
    response.send(await this.metrics.metrics());
  }
}

function matchesBearerToken(
  authorization: string | undefined,
  expectedToken: string,
): boolean {
  const value = authorization?.startsWith('Bearer ')
    ? authorization.slice('Bearer '.length)
    : '';
  const actual = Buffer.from(value);
  const expected = Buffer.from(expectedToken);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
