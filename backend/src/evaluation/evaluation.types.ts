import type { RepoContext } from '../analysis/dto/analysis.dto';

export interface EvaluationThresholds {
  minSchemaValidity: number;
  minRankingAccuracy: number;
  maxUnsupportedFactRate: number;
  maxPromptBytes: number;
  maxSimulatedCostUsd: number;
  maxP95LatencyMs: number;
}

export interface EvaluationManifest {
  fixtureVersion: string;
  promptVersion: string;
  outputSchemaVersion: string;
  scoringVersion: string;
  costPerInputTokenUsd: number;
  costPerOutputTokenUsd: number;
  thresholds: EvaluationThresholds;
}

export interface EvaluationRepository extends RepoContext {
  id: string;
  facts: string[];
}

export interface RecordedOutput {
  repositoryId: string;
  rawOutput: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export interface RankingJudgment {
  higherRepositoryId: string;
  lowerRepositoryId: string;
}

export interface EvaluationFixtureSet {
  manifest: EvaluationManifest;
  repositories: EvaluationRepository[];
  recordedOutputs: RecordedOutput[];
  rankingJudgments: RankingJudgment[];
}
