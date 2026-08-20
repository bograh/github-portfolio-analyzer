import { Injectable } from '@nestjs/common';
import {
  Counter,
  Histogram,
  Registry,
  collectDefaultMetrics,
} from 'prom-client';

type HttpMetric = {
  route: string;
  method: string;
  statusCode: number;
  durationSeconds: number;
};

type LlmMetric = {
  provider: string;
  outcome: string;
  durationSeconds: number;
};

const UUID_SEGMENT =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}(?=\/|$)/gi;

@Injectable()
export class MetricsService {
  private readonly registry = new Registry();
  private readonly httpRequests = new Counter({
    name: 'http_requests_total',
    help: 'HTTP responses by normalized route, method, and status class.',
    labelNames: ['route', 'method', 'status'] as const,
    registers: [this.registry],
  });
  private readonly httpDuration = new Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration by normalized route and method.',
    labelNames: ['route', 'method'] as const,
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
    registers: [this.registry],
  });
  private readonly llmRequests = new Counter({
    name: 'llm_requests_total',
    help: 'LLM completions by provider and bounded outcome.',
    labelNames: ['provider', 'outcome'] as const,
    registers: [this.registry],
  });
  private readonly llmDuration = new Histogram({
    name: 'llm_request_duration_seconds',
    help: 'LLM completion duration by provider and bounded outcome.',
    labelNames: ['provider', 'outcome'] as const,
    buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
    registers: [this.registry],
  });

  constructor() {
    collectDefaultMetrics({ register: this.registry });
  }

  recordHttp(metric: HttpMetric): void {
    const route = normalizeRoute(metric.route);
    const method = normalizeMethod(metric.method);
    const status = `${Math.floor(metric.statusCode / 100)}xx`;
    this.httpRequests.inc({ route, method, status });
    this.httpDuration.observe({ route, method }, metric.durationSeconds);
  }

  recordLlm(metric: LlmMetric): void {
    const provider = normalizeProvider(metric.provider);
    const outcome = normalizeOutcome(metric.outcome);
    this.llmRequests.inc({ provider, outcome });
    this.llmDuration.observe({ provider, outcome }, metric.durationSeconds);
  }

  metrics(): Promise<string> {
    return this.registry.metrics();
  }

  contentType(): string {
    return this.registry.contentType;
  }
}

function normalizeRoute(route: string): string {
  const normalized = route.split('?')[0].replace(UUID_SEGMENT, '/:id');
  return normalized.startsWith('/') ? normalized : 'unknown';
}

function normalizeMethod(method: string): string {
  return ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(method)
    ? method
    : 'OTHER';
}

function normalizeProvider(provider: string): 'openai' | 'bedrock' | 'other' {
  return provider === 'openai' || provider === 'bedrock' ? provider : 'other';
}

function normalizeOutcome(outcome: string): 'success' | 'repair' | 'error' {
  return outcome === 'success' || outcome === 'repair' ? outcome : 'error';
}
