import type { EvaluationFixtureSet } from './evaluation.types';
import { EvaluationService } from './evaluation.service';

const validOutput = JSON.stringify({
  purpose: 'CLI',
  tech_stack: ['TypeScript'],
  architectural_patterns: null,
  completeness: 'Complete',
  notable_qualities: ['Validation'],
  complexity_score: 0.8,
  resume_readiness_score: 0.9,
  summary: 'A TypeScript validation CLI.',
  resume_bullet: 'Built a validation CLI.',
});

const fixtures: EvaluationFixtureSet = {
  manifest: {
    fixtureVersion: 'v1',
    promptVersion: 'v1',
    outputSchemaVersion: 'v1',
    scoringVersion: 'v1',
    costPerInputTokenUsd: 0.001,
    costPerOutputTokenUsd: 0.002,
    thresholds: {
      minSchemaValidity: 0.5,
      minRankingAccuracy: 1,
      maxUnsupportedFactRate: 0.5,
      maxPromptBytes: 10000,
      maxSimulatedCostUsd: 1,
      maxP95LatencyMs: 200,
    },
  },
  repositories: [
    {
      id: 'high',
      name: 'High',
      fullName: 'eval/high',
      description: null,
      language: 'TypeScript',
      readme: 'Validation CLI',
      manifestFiles: [],
      sampledSourceFiles: [],
      facts: ['typescript', 'validation', 'cli'],
    },
    {
      id: 'low',
      name: 'Low',
      fullName: 'eval/low',
      description: null,
      language: 'TypeScript',
      readme: 'Validation CLI',
      manifestFiles: [],
      sampledSourceFiles: [],
      facts: ['typescript', 'validation', 'cli'],
    },
  ],
  recordedOutputs: [
    {
      repositoryId: 'high',
      rawOutput: validOutput,
      inputTokens: 10,
      outputTokens: 5,
      latencyMs: 100,
    },
    {
      repositoryId: 'low',
      rawOutput: '{"purpose":""}',
      inputTokens: 20,
      outputTokens: 10,
      latencyMs: 200,
    },
  ],
  rankingJudgments: [{ higherRepositoryId: 'high', lowerRepositoryId: 'low' }],
};

describe('EvaluationService', () => {
  it('measures recorded production-schema outputs deterministically', () => {
    const result = new EvaluationService().evaluate(fixtures);

    expect(result.metrics).toMatchObject({
      schemaValidity: 0.5,
      rankingAccuracy: 1,
      unsupportedFactRate: 0,
      // Jest asymmetric matcher is intentionally untyped.
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      maxPromptBytes: expect.any(Number),
      totalSimulatedCostUsd: 0.06,
      p95SimulatedLatencyMs: 200,
    });
    expect(result.thresholdFailures).toEqual([]);
  });

  it('reports every threshold regression with stable reasons', () => {
    const result = new EvaluationService().evaluate({
      ...fixtures,
      manifest: {
        ...fixtures.manifest,
        thresholds: {
          ...fixtures.manifest.thresholds,
          minSchemaValidity: 0.6,
          maxP95LatencyMs: 150,
        },
      },
    });

    expect(result.thresholdFailures).toEqual([
      'schemaValidity 0.5 is below minimum 0.6',
      'p95SimulatedLatencyMs 200 exceeds maximum 150',
    ]);
  });
});
