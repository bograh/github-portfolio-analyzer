import type { EvaluationMetrics, EvaluationResult } from './evaluation.service';

export interface EvaluationReport {
  fixtureVersion: string;
  generatedAt: string;
  passed: boolean;
  metrics: EvaluationMetrics;
  thresholdFailures: string[];
}

export function createEvaluationReport(
  fixtureVersion: string,
  result: EvaluationResult,
  generatedAt = new Date().toISOString(),
): EvaluationReport {
  return {
    fixtureVersion,
    generatedAt,
    passed: result.thresholdFailures.length === 0,
    metrics: result.metrics,
    thresholdFailures: result.thresholdFailures,
  };
}

export function renderMarkdownReport(report: EvaluationReport): string {
  const metrics = Object.entries(report.metrics)
    .map(([name, value]) => `| ${name} | ${value} |`)
    .join('\n');
  const failures = report.thresholdFailures.length
    ? report.thresholdFailures.map((failure) => `- ${failure}`).join('\n')
    : '- None';
  return `# Analysis evaluation\n\nFixture: ${report.fixtureVersion}\nGenerated: ${report.generatedAt}\n\n## Evaluation result: ${report.passed ? 'PASS' : 'FAIL'}\n\n| Metric | Value |\n| --- | --- |\n${metrics}\n\n## Threshold failures\n\n${failures}\n`;
}
