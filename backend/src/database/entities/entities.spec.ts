import { getMetadataArgsStorage } from 'typeorm';
import { AnalysisJob } from './analysis-job.entity';
import { Repo } from './repo.entity';

function columnNames(target: Function): string[] {
  return getMetadataArgsStorage()
    .columns.filter((column) => column.target === target)
    .map((column) => column.propertyName);
}

describe('analysis persistence entities', () => {
  it('persists repository visibility', () => {
    expect(columnNames(Repo)).toContain('private');
  });

  it('persists selected analysis languages', () => {
    expect(columnNames(AnalysisJob)).toContain('selectedLanguages');
  });
});
