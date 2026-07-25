import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

export type AnalysisStatus =
  | 'queued'
  | 'pass1_complete'
  | 'pass2_started'
  | 'pass2_complete'
  | 'failed'
  | 'cancelled';

@Entity('analysis_jobs')
export class AnalysisJob {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column()
  userId!: string;

  @Column({ type: 'varchar', default: 'queued' })
  status!: AnalysisStatus;

  @Column({ type: 'simple-json', nullable: true })
  candidateRepoIds!: string[] | null;

  @Column({ type: 'simple-json', default: '[]' })
  selectedLanguages!: Array<string | null>;

  @Column({ type: 'date', nullable: true })
  selectedSince!: string | null;

  @Column({ type: 'int', default: 0 })
  candidateCount!: number;

  @Column({ type: 'int', default: 0 })
  totalRepos!: number;

  @Column({ type: 'int', default: 0 })
  completedCount!: number;

  @Column({ type: 'int', default: 0 })
  failedCount!: number;

  @Column({ type: 'text', nullable: true })
  error!: string | null;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
