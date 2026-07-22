import { Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('repos')
export class Repo {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // TODO: owner relation, cached GitHub metadata (name, language, size, pushed-at, fork/archived flags, README signal)
}
