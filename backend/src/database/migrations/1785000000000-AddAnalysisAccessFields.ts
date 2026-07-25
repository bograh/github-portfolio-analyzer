import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisAccessFields1785000000000
  implements MigrationInterface
{
  name = 'AddAnalysisAccessFields1785000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repos" ADD "private" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" ADD "selectedLanguages" text NOT NULL DEFAULT '[]'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" DROP COLUMN "selectedLanguages"`,
    );
    await queryRunner.query(`ALTER TABLE "repos" DROP COLUMN "private"`);
  }
}
