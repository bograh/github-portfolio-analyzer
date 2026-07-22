import { Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('repo_analyses')
export class RepoAnalysis {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // TODO: repo relation, AI output (purpose, stack, patterns, completeness),
  // complexity score, resume-readiness score, generated summary, resume bullet
}
