import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runRecordedEvaluation } from './run-recorded';

describe('runRecordedEvaluation', () => {
  it('writes JSON and Markdown reports only to its supplied output directory', () => {
    const outputDirectory = mkdtempSync(join(tmpdir(), 'evaluation-'));
    try {
      const report = runRecordedEvaluation(
        outputDirectory,
        '2026-08-20T00:00:00.000Z',
      );

      expect(report.passed).toBe(true);
      expect(
        readFileSync(join(outputDirectory, 'recorded-v1.json'), 'utf8'),
      ).toContain('"fixtureVersion": "v1"');
      expect(
        readFileSync(join(outputDirectory, 'recorded-v1.md'), 'utf8'),
      ).toContain('## Evaluation result: PASS');
    } finally {
      rmSync(outputDirectory, { recursive: true, force: true });
    }
  });
});
