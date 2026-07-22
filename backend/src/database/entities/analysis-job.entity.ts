import { Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('analysis_jobs')
export class AnalysisJob {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // TODO: user relation, run status (queued/running/pass-1/pass-2/done/failed), timestamps
}
