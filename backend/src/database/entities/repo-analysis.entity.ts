import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Repo } from './repo.entity';
import { AnalysisJob } from './analysis-job.entity';

@Index('UQ_repo_analyses_job_repo', ['jobId', 'repoId'], { unique: true })
@Entity('repo_analyses')
export class RepoAnalysis {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Repo, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'repoId' })
  repo!: Repo;

  @Column()
  repoId!: string;

  @ManyToOne(() => AnalysisJob, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'jobId' })
  job!: AnalysisJob;

  @Column()
  jobId!: string;

  @Column({ type: 'text' })
  purpose!: string;

  @Column({ type: 'simple-json', default: '[]' })
  techStack!: string[];

  @Column({ type: 'text', nullable: true })
  architecturalPatterns!: string | null;

  @Column({ type: 'text', nullable: true })
  completeness!: string | null;

  @Column({ type: 'simple-json', default: '[]' })
  notableQualities!: string[];

  @Column({ type: 'float', default: 0 })
  complexityScore!: number;

  @Column({ type: 'float', default: 0 })
  resumeReadinessScore!: number;

  @Column({ type: 'float', default: 0 })
  compositeScore!: number;

  @Column({ type: 'text', nullable: true })
  summary!: string | null;

  @Column({ type: 'text', nullable: true })
  resumeBullet!: string | null;

  @Column({ type: 'simple-json', nullable: true })
  rawAiResponse!: unknown;

  @Column({ type: 'varchar', length: 64, nullable: true })
  llmProvider!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  llmModel!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  promptVersion!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  outputSchemaVersion!: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  scoringVersion!: string | null;

  @Column({ type: 'int', nullable: true })
  llmLatencyMs!: number | null;

  @Column({ type: 'int', nullable: true })
  llmInputTokens!: number | null;

  @Column({ type: 'int', nullable: true })
  llmOutputTokens!: number | null;

  @Column({ type: 'boolean', default: false })
  llmRepaired!: boolean;

  @Column({ type: 'boolean', default: false })
  pinned!: boolean;

  @CreateDateColumn()
  createdAt!: Date;
}
