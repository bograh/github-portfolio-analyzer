import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type {
  RepoAnalysisResult,
  RepoContext,
} from '../analysis/dto/analysis.dto';
import { LlmService } from '../analysis/llm.service';
import {
  createEvaluationReport,
  renderMarkdownReport,
} from './evaluation-report';
import { EvaluationService } from './evaluation.service';
import { loadEvaluationFixtures } from './fixture-loader';

type Environment = Record<string, string | undefined>;

interface LiveRunnerOptions {
  workspaceRoot?: string;
  now?: () => Date;
  analyze?: (context: RepoContext) => Promise<RepoAnalysisResult>;
}

export async function runLiveEvaluation(
  environment: Environment = process.env,
  options: LiveRunnerOptions = {},
) {
  requireLiveOptIn(environment);
  requireProviderConfiguration(environment);
  const fixtures = loadEvaluationFixtures();
  const liveService = options.analyze
    ? undefined
    : new LlmService(new ConfigService(environment));
  const analyze =
    options.analyze ??
    ((context: RepoContext) => {
      if (!liveService)
        throw new Error('Live evaluation service is unavailable');
      return liveService.analyzeRepo(context);
    });
  const startedAt = options.now?.() ?? new Date();
  const outputs = await Promise.all(
    fixtures.repositories.map(async (repository) => {
      const start = Date.now();
      const result = await analyze(repository);
      return {
        repositoryId: repository.id,
        rawOutput: JSON.stringify(toProviderShape(result)),
        inputTokens: 0,
        outputTokens: 0,
        latencyMs: Date.now() - start,
      };
    }),
  );
  const result = new EvaluationService().evaluate({
    ...fixtures,
    recordedOutputs: outputs,
  });
  const report = createEvaluationReport(
    fixtures.manifest.fixtureVersion,
    result,
    startedAt.toISOString(),
  );
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const outputDirectory = resolve(workspaceRoot, 'evaluation-output');
  mkdirSync(outputDirectory, { recursive: true });
  const stamp = startedAt.toISOString().replace(/[-:.]/g, '').replace('Z', '');
  const stem = `live-${fixtures.manifest.fixtureVersion}-${stamp}`;
  writeFileSync(
    resolve(outputDirectory, `${stem}.json`),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  writeFileSync(
    resolve(outputDirectory, `${stem}.md`),
    renderMarkdownReport(report),
  );
  return report;
}

function requireLiveOptIn(environment: Environment): void {
  if (environment.EVAL_LIVE !== 'true') {
    throw new Error('EVAL_LIVE=true is required to run live evaluation');
  }
}

function requireProviderConfiguration(environment: Environment): void {
  if (environment.LLM_USE_BEDROCK === 'true') {
    if (!environment.AWS_REGION || !environment.LLM_MODEL) {
      throw new Error(
        'AWS_REGION and LLM_MODEL are required for Bedrock evaluation',
      );
    }
    return;
  }
  if (
    !environment.LLM_BASE_URL ||
    !environment.LLM_API_KEY ||
    !environment.LLM_MODEL
  ) {
    throw new Error('LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL are required');
  }
}

function toProviderShape(result: RepoAnalysisResult): object {
  return {
    purpose: result.purpose,
    tech_stack: result.techStack,
    architectural_patterns: result.architecturalPatterns,
    completeness: result.completeness,
    notable_qualities: result.notableQualities,
    complexity_score: result.complexityScore,
    resume_readiness_score: result.resumeReadinessScore,
    summary: result.summary,
    resume_bullet: result.resumeBullet,
  };
}

if (require.main === module) {
  runLiveEvaluation().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}
