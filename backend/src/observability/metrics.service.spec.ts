import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('uses bounded labels rather than request values', async () => {
    const service = new MetricsService();

    service.recordHttp({
      route: '/analysis/123e4567-e89b-12d3-a456-426614174000',
      method: 'POST',
      statusCode: 201,
      durationSeconds: 0.125,
    });
    service.recordLlm({
      provider: 'untrusted-provider',
      outcome: 'raw error detail',
      durationSeconds: 1.5,
    });

    const metrics = await service.metrics();

    expect(metrics).toContain('http_requests_total');
    expect(metrics).toContain('route="/analysis/:id"');
    expect(metrics).not.toContain('123e4567-e89b-12d3-a456-426614174000');
    expect(metrics).toContain('llm_requests_total');
    expect(metrics).toContain('provider="other"');
    expect(metrics).toContain('outcome="error"');
    expect(metrics).not.toContain('raw error detail');
  });
});
