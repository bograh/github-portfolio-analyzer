import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from './user.entity';

@Index('UQ_repos_owner_github', ['ownerId', 'githubId'], { unique: true })
@Entity('repos')
export class Repo {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'int' })
  githubId!: number;

  @Column()
  name!: string;

  @Column()
  fullName!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ nullable: true })
  language!: string;

  @Column({ type: 'int' })
  size!: number;

  @Column({ type: 'int', default: 0 })
  stargazersCount!: number;

  @Column({ default: false })
  fork!: boolean;

  @Column({ default: false })
  archived!: boolean;

  @Column({ default: false })
  private!: boolean;

  @Column({ default: true })
  available!: boolean;

  @Column({ type: 'timestamptz', nullable: true })
  pushedAt!: Date;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'ownerId' })
  owner!: User;

  @Column()
  ownerId!: string;
}
