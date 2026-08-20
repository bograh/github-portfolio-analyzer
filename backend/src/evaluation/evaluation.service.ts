import { parseAnalysisOutput } from '../analysis/llm/analysis-output.schema';
import { PromptBuilder } from '../analysis/llm/prompt-builder';
import { Repo } from '../database/entities/repo.entity';
import { RepoAnalysis } from '../database/entities/repo-analysis.entity';
import { ScoringService } from '../scoring/scoring.service';
import type {
  EvaluationFixtureSet,
  EvaluationThresholds,
} from './evaluation.types';

export interface EvaluationMetrics {
  schemaValidity: number;
  rankingAccuracy: number;
  unsupportedFactRate: number;
  maxPromptBytes: number;
  totalSimulatedCostUsd: number;
  p95SimulatedLatencyMs: number;
}

export interface EvaluationResult {
  metrics: EvaluationMetrics;
  thresholdFailures: string[];
}

export class EvaluationService {
  private readonly scoring = new ScoringService();

  evaluate(fixtures: EvaluationFixtureSet): EvaluationResult {
    const repositoryById = new Map(
      fixtures.repositories.map((repository) => [repository.id, repository]),
    );
    const parsedById = new Map<
      string,
      ReturnType<typeof parseAnalysisOutput>
    >();
    let validCount = 0;
    let supportedClaims = 0;
    let totalClaims = 0;

    for (const output of fixtures.recordedOutputs) {
      try {
        const parsed = parseAnalysisOutput(JSON.parse(output.rawOutput));
        parsedById.set(output.repositoryId, parsed);
        validCount += 1;
        const facts = repositoryById.get(output.repositoryId)?.facts ?? [];
        for (const claim of [...parsed.techStack, ...parsed.notableQualities]) {
          totalClaims += 1;
          if (isSupportedClaim(claim, facts)) supportedClaims += 1;
        }
      } catch {
        // Invalid recorded completions intentionally count against validity.
      }
    }

    const ranked = this.scoreRecordedOutputs(fixtures, parsedById);
    const rankById = new Map(ranked.map((id, index) => [id, index]));
    const correctPairs = fixtures.rankingJudgments.filter(
      (judgment) =>
        (rankById.get(judgment.higherRepositoryId) ?? Infinity) <
        (rankById.get(judgment.lowerRepositoryId) ?? Infinity),
    ).length;
    const promptBytes = fixtures.repositories.map((repository) =>
      Buffer.byteLength(
        new PromptBuilder(40_000, 400_000).build(repository).userPrompt,
        'utf8',
      ),
    );
    const totalSimulatedCostUsd = fixtures.recordedOutputs.reduce(
      (total, output) =>
        total +
        output.inputTokens * fixtures.manifest.costPerInputTokenUsd +
        output.outputTokens * fixtures.manifest.costPerOutputTokenUsd,
      0,
    );
    const metrics: EvaluationMetrics = {
      schemaValidity: validCount / fixtures.recordedOutputs.length,
      rankingAccuracy: correctPairs / fixtures.rankingJudgments.length,
      unsupportedFactRate:
        totalClaims === 0 ? 0 : (totalClaims - supportedClaims) / totalClaims,
      maxPromptBytes: Math.max(...promptBytes),
      totalSimulatedCostUsd: round(totalSimulatedCostUsd),
      p95SimulatedLatencyMs: percentile95(
        fixtures.recordedOutputs.map((output) => output.latencyMs),
      ),
    };
    return {
      metrics,
      thresholdFailures: thresholdFailures(
        metrics,
        fixtures.manifest.thresholds,
      ),
    };
  }

  private scoreRecordedOutputs(
    fixtures: EvaluationFixtureSet,
    parsedById: Map<string, ReturnType<typeof parseAnalysisOutput>>,
  ): string[] {
    const records = [...parsedById.entries()].map(([id, parsed]) => ({
      id,
      repo: {
        id,
        fork: false,
        archived: false,
        pushedAt: null,
        size: 100,
        stargazersCount: 0,
        description: 'Synthetic fixture',
      } as unknown as Repo,
      analysis: {
        repoId: id,
        complexityScore: parsed.complexityScore,
        resumeReadinessScore: parsed.resumeReadinessScore,
      } as RepoAnalysis,
    }));
    const rankings = this.scoring.rank(
      records.map((record) => record.analysis),
      records.map((record) => record.repo),
    );
    const validIds = rankings.map((ranking) => ranking.repo.id);
    const invalidIds = fixtures.recordedOutputs
      .map((output) => output.repositoryId)
      .filter((id) => !parsedById.has(id))
      .sort();
    return [...validIds, ...invalidIds];
  }
}

function isSupportedClaim(claim: string, facts: string[]): boolean {
  const normalizedClaim = normalize(claim);
  return facts.some((fact) => {
    const normalizedFact = normalize(fact);
    return (
      normalizedFact === normalizedClaim ||
      normalizedFact.includes(normalizedClaim) ||
      normalizedClaim.includes(normalizedFact)
    );
  });
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function percentile95(values: number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0;
}

function round(value: number): number {
  return Number(value.toFixed(8));
}

function thresholdFailures(
  metrics: EvaluationMetrics,
  thresholds: EvaluationThresholds,
): string[] {
  const failures: string[] = [];
  if (metrics.schemaValidity < thresholds.minSchemaValidity) {
    failures.push(
      `schemaValidity ${metrics.schemaValidity} is below minimum ${thresholds.minSchemaValidity}`,
    );
  }
  if (metrics.rankingAccuracy < thresholds.minRankingAccuracy) {
    failures.push(
      `rankingAccuracy ${metrics.rankingAccuracy} is below minimum ${thresholds.minRankingAccuracy}`,
    );
  }
  if (metrics.unsupportedFactRate > thresholds.maxUnsupportedFactRate) {
    failures.push(
      `unsupportedFactRate ${metrics.unsupportedFactRate} exceeds maximum ${thresholds.maxUnsupportedFactRate}`,
    );
  }
  if (metrics.maxPromptBytes > thresholds.maxPromptBytes) {
    failures.push(
      `maxPromptBytes ${metrics.maxPromptBytes} exceeds maximum ${thresholds.maxPromptBytes}`,
    );
  }
  if (metrics.totalSimulatedCostUsd > thresholds.maxSimulatedCostUsd) {
    failures.push(
      `totalSimulatedCostUsd ${metrics.totalSimulatedCostUsd} exceeds maximum ${thresholds.maxSimulatedCostUsd}`,
    );
  }
  if (metrics.p95SimulatedLatencyMs > thresholds.maxP95LatencyMs) {
    failures.push(
      `p95SimulatedLatencyMs ${metrics.p95SimulatedLatencyMs} exceeds maximum ${thresholds.maxP95LatencyMs}`,
    );
  }
  return failures;
}
