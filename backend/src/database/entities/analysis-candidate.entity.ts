import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AnalysisJob } from './analysis-job.entity';
import { Repo } from './repo.entity';

export type CandidateStatus =
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

@Index('UQ_analysis_candidates_job_repo', ['jobId', 'repoId'], {
  unique: true,
})
@Entity('analysis_candidates')
export class AnalysisCandidate {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => AnalysisJob, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'jobId' })
  job!: AnalysisJob;

  @Column()
  jobId!: string;

  @ManyToOne(() => Repo, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'repoId' })
  repo!: Repo;

  @Column()
  repoId!: string;

  @Column({ type: 'varchar', length: 16, default: 'queued' })
  status!: CandidateStatus;

  @Column({ type: 'int', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  finishedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  failureCategory!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  failureMessage!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
