import { Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('github_connections')
export class GithubConnection {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  // TODO: user relation, encrypted access token, scopes, installed-at
}
