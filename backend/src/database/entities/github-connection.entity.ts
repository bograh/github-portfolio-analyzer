import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { User } from './user.entity';

@Entity('github_connections')
export class GithubConnection {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text' })
  encryptedAccessToken!: string;

  @Column({ type: 'simple-array', nullable: true })
  scopes!: string[];

  @Column({ type: 'timestamptz', nullable: true })
  lastRepoSyncAt!: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  repoSyncStartedAt!: Date | null;

  @Column({ type: 'varchar', length: 64, nullable: true })
  repoSyncToken!: string | null;

  @CreateDateColumn()
  installedAt!: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column()
  userId!: string;
}
