import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRepoCacheFields1785001000000 implements MigrationInterface {
  name = 'AddRepoCacheFields1785001000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "github_connections" ADD "lastRepoSyncAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "github_connections" ADD "repoSyncStartedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "repos" ADD "available" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" ADD "selectedSince" date`,
    );
    await queryRunner.query(
      `ALTER TABLE "repos" DROP CONSTRAINT "UQ_e3631e63b7f42e4b5b7d02a1914"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repos" ADD CONSTRAINT "UQ_repos_owner_github" UNIQUE ("ownerId", "githubId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repos" DROP CONSTRAINT "UQ_repos_owner_github"`,
    );
    // This restoration requires githubId values to remain globally unique.
    // Do not delete user data automatically if a rollback encounters duplicates.
    await queryRunner.query(
      `ALTER TABLE "repos" ADD CONSTRAINT "UQ_e3631e63b7f42e4b5b7d02a1914" UNIQUE ("githubId")`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" DROP COLUMN "selectedSince"`,
    );
    await queryRunner.query(`ALTER TABLE "repos" DROP COLUMN "available"`);
    await queryRunner.query(
      `ALTER TABLE "github_connections" DROP COLUMN "repoSyncStartedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "github_connections" DROP COLUMN "lastRepoSyncAt"`,
    );
  }
}
