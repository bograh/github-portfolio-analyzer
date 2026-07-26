import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRepoSyncToken1785002000000 implements MigrationInterface {
  name = 'AddRepoSyncToken1785002000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "github_connections" ADD "repoSyncToken" character varying(64)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "github_connections" DROP COLUMN "repoSyncToken"`,
    );
  }
}
