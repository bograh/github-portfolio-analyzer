import { getMetadataArgsStorage } from 'typeorm';
import { AnalysisJob } from './analysis-job.entity';
import { GithubConnection } from './github-connection.entity';
import { Repo } from './repo.entity';
import { AnalysisConsent } from './analysis-consent.entity';

function columnNames(target: object): string[] {
  return getMetadataArgsStorage()
    .columns.filter((column) => column.target === target)
    .map((column) => column.propertyName);
}

function indexProperties(target: object): string[][] {
  return getMetadataArgsStorage()
    .indices.filter((index) => index.target === target)
    .map((index) => [...(index.columns as string[])]);
}

describe('analysis persistence entities', () => {
  it('persists repository visibility', () => {
    expect(columnNames(Repo)).toContain('private');
  });

  it('persists selected analysis languages', () => {
    expect(columnNames(AnalysisJob)).toContain('selectedLanguages');
  });

  it('persists repository cache state', () => {
    expect(columnNames(GithubConnection)).toEqual(
      expect.arrayContaining([
        'lastRepoSyncAt',
        'repoSyncStartedAt',
        'repoSyncToken',
      ]),
    );
    expect(columnNames(Repo)).toContain('available');
  });

  it('uses a per-user GitHub repository identity', () => {
    expect(indexProperties(Repo)).toContainEqual(['ownerId', 'githubId']);
  });

  it('persists the applied oldest-push filter', () => {
    expect(columnNames(AnalysisJob)).toContain('selectedSince');
  });

  it('persists one private-analysis consent decision per user', () => {
    expect(columnNames(AnalysisConsent)).toEqual(
      expect.arrayContaining([
        'userId',
        'privateAnalysisEnabled',
        'acceptedAt',
        'policyVersion',
      ]),
    );
    expect(indexProperties(AnalysisConsent)).toContainEqual(['userId']);
  });
});
