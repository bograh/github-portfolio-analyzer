import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createEvaluationReport,
  renderMarkdownReport,
} from './evaluation-report';
import { EvaluationService } from './evaluation.service';
import { loadEvaluationFixtures } from './fixture-loader';

export function runRecordedEvaluation(
  outputDirectory = resolve(process.cwd(), 'evaluation-output'),
  generatedAt?: string,
) {
  const fixtures = loadEvaluationFixtures();
  const result = new EvaluationService().evaluate(fixtures);
  const report = createEvaluationReport(
    fixtures.manifest.fixtureVersion,
    result,
    generatedAt,
  );
  mkdirSync(outputDirectory, { recursive: true });
  const fileStem = `recorded-${fixtures.manifest.fixtureVersion}`;
  writeFileSync(
    resolve(outputDirectory, `${fileStem}.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(
    resolve(outputDirectory, `${fileStem}.md`),
    renderMarkdownReport(report),
  );
  return report;
}

if (require.main === module) {
  const report = runRecordedEvaluation();
  if (!report.passed) {
    process.stderr.write(
      `Recorded evaluation failed:\n${report.thresholdFailures.join('\n')}\n`,
    );
    process.exitCode = 1;
  }
}
