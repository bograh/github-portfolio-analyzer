import {
  createEvaluationReport,
  renderMarkdownReport,
} from './evaluation-report';
import type { EvaluationResult } from './evaluation.service';

const result: EvaluationResult = {
  metrics: {
    schemaValidity: 1,
    rankingAccuracy: 0.75,
    unsupportedFactRate: 0.1,
    maxPromptBytes: 123,
    totalSimulatedCostUsd: 0.02,
    p95SimulatedLatencyMs: 456,
  },
  thresholdFailures: ['rankingAccuracy 0.75 is below minimum 0.8'],
};

describe('evaluation report', () => {
  it('serializes stable JSON and readable Markdown', () => {
    const report = createEvaluationReport(
      'v1',
      result,
      '2026-08-20T00:00:00.000Z',
    );

    expect(JSON.stringify(report)).toBe(
      '{"fixtureVersion":"v1","generatedAt":"2026-08-20T00:00:00.000Z","passed":false,"metrics":{"schemaValidity":1,"rankingAccuracy":0.75,"unsupportedFactRate":0.1,"maxPromptBytes":123,"totalSimulatedCostUsd":0.02,"p95SimulatedLatencyMs":456},"thresholdFailures":["rankingAccuracy 0.75 is below minimum 0.8"]}',
    );
    expect(renderMarkdownReport(report)).toContain(
      '## Evaluation result: FAIL',
    );
    expect(renderMarkdownReport(report)).toContain('rankingAccuracy');
  });
});
