import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runLiveEvaluation } from './run-live';

describe('runLiveEvaluation', () => {
  it('refuses provider execution unless explicitly opted in', async () => {
    await expect(runLiveEvaluation({ EVAL_LIVE: 'false' })).rejects.toThrow(
      'EVAL_LIVE=true is required',
    );
  });

  it('requires provider credentials before reading synthetic fixtures', async () => {
    await expect(
      runLiveEvaluation({ EVAL_LIVE: 'true', LLM_USE_BEDROCK: 'false' }),
    ).rejects.toThrow('LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL are required');
  });

  it('writes timestamped reports inside evaluation-output using only synthetic contexts', async () => {
    const root = mkdtempSync(join(tmpdir(), 'evaluation-root-'));
    try {
      const report = await runLiveEvaluation(
        {
          EVAL_LIVE: 'true',
          LLM_USE_BEDROCK: 'false',
          LLM_BASE_URL: 'https://example.test',
          LLM_API_KEY: 'test-key',
          LLM_MODEL: 'test-model',
        },
        {
          workspaceRoot: root,
          now: () => new Date('2026-08-20T12:34:56.000Z'),
          analyze: (context) =>
            Promise.resolve({
              purpose: 'Synthetic evaluation',
              techStack: [context.language ?? 'Unknown'],
              architecturalPatterns: null,
              completeness: 'Synthetic',
              notableQualities: [],
              complexityScore: 0.5,
              resumeReadinessScore: 0.5,
              summary: `Synthetic ${context.name}`,
              resumeBullet: 'Evaluated synthetic fixture.',
              raw: {},
            }),
        },
      );

      expect(report.passed).toBe(true);
      expect(
        existsSync(
          join(root, 'evaluation-output', 'live-v1-20260820T123456000.json'),
        ),
      ).toBe(true);
      expect(
        existsSync(
          join(root, 'evaluation-output', 'live-v1-20260820T123456000.md'),
        ),
      ).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
