import { loadEvaluationFixtures } from './fixture-loader';

describe('loadEvaluationFixtures', () => {
  it('loads the versioned synthetic fixture set with all recorded outputs', () => {
    const fixtures = loadEvaluationFixtures();

    expect(fixtures.manifest.fixtureVersion).toBe('v1');
    expect(fixtures.repositories).toHaveLength(6);
    expect(
      new Set(fixtures.repositories.map((repository) => repository.id)).size,
    ).toBe(6);
    expect(fixtures.recordedOutputs).toHaveLength(6);
    expect(fixtures.rankingJudgments.length).toBeGreaterThan(0);
    expect(
      fixtures.recordedOutputs.map((output) => output.repositoryId),
    ).toEqual(
      expect.arrayContaining(
        fixtures.repositories.map((repository) => repository.id),
      ),
    );
  });

  it('rejects a fixture path outside the committed fixture directory', () => {
    expect(() => loadEvaluationFixtures('../')).toThrow(
      'Evaluation fixture path must remain inside',
    );
  });
});
