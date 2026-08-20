import { existsSync, readFileSync } from 'node:fs';
import { resolve, relative } from 'node:path';
import type {
  EvaluationFixtureSet,
  EvaluationManifest,
  EvaluationRepository,
  RankingJudgment,
  RecordedOutput,
} from './evaluation.types';

const FIXTURE_ROOT = resolve(__dirname, '../../evaluation/fixtures');

export function loadEvaluationFixtures(version = 'v1'): EvaluationFixtureSet {
  const fixtureDir = resolve(FIXTURE_ROOT, version);
  if (relative(FIXTURE_ROOT, fixtureDir).startsWith('..')) {
    throw new Error(
      'Evaluation fixture path must remain inside fixture directory',
    );
  }

  const manifest = readJson<EvaluationManifest>(fixtureDir, 'manifest.json');
  const repositories = readJson<EvaluationRepository[]>(
    fixtureDir,
    'repositories.json',
  );
  const recorded = readJson<{
    outputs: RecordedOutput[];
    rankingJudgments: RankingJudgment[];
  }>(fixtureDir, 'recorded-outputs.json');

  validate(manifest, repositories, recorded.outputs, recorded.rankingJudgments);
  return {
    manifest,
    repositories,
    recordedOutputs: recorded.outputs,
    rankingJudgments: recorded.rankingJudgments,
  };
}

function readJson<T>(fixtureDir: string, fileName: string): T {
  const filePath = resolve(fixtureDir, fileName);
  if (relative(fixtureDir, filePath).startsWith('..')) {
    throw new Error(
      'Evaluation fixture path must remain inside fixture directory',
    );
  }
  if (!existsSync(filePath))
    throw new Error(`Missing evaluation fixture: ${fileName}`);
  return JSON.parse(readFileSync(filePath, 'utf8')) as T;
}

function validate(
  manifest: EvaluationManifest,
  repositories: EvaluationRepository[],
  outputs: RecordedOutput[],
  judgments: RankingJudgment[],
): void {
  if (!/^v\d+$/.test(manifest.fixtureVersion)) {
    throw new Error('Evaluation fixture version is required');
  }
  if (
    !manifest.promptVersion ||
    !manifest.outputSchemaVersion ||
    !manifest.scoringVersion
  ) {
    throw new Error('Evaluation fixture versions are required');
  }
  if (repositories.length < 6) {
    throw new Error('Evaluation fixtures require at least six repositories');
  }
  const repositoryIds = new Set(
    repositories.map((repository) => repository.id),
  );
  if (repositoryIds.size !== repositories.length) {
    throw new Error('Evaluation repositories must have unique IDs');
  }
  if (repositories.some((repository) => repository.facts.length === 0)) {
    throw new Error('Evaluation repositories require fact lists');
  }
  const outputIds = new Set(outputs.map((output) => output.repositoryId));
  if (outputIds.size !== outputs.length) {
    throw new Error('Evaluation outputs must have unique repository IDs');
  }
  if (
    repositories.some((repository) => !outputIds.has(repository.id)) ||
    outputs.some((output) => !repositoryIds.has(output.repositoryId))
  ) {
    throw new Error('Evaluation outputs must match repository IDs');
  }
  if (
    judgments.some(
      (judgment) =>
        !repositoryIds.has(judgment.higherRepositoryId) ||
        !repositoryIds.has(judgment.lowerRepositoryId) ||
        judgment.higherRepositoryId === judgment.lowerRepositoryId,
    )
  ) {
    throw new Error(
      'Evaluation ranking judgments reference unknown repositories',
    );
  }
}
