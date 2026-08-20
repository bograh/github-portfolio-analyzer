import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisProvenance1787332000000 implements MigrationInterface {
  name = 'AddAnalysisProvenance1787332000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmProvider" character varying(64)`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmModel" character varying(255)`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "promptVersion" character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "outputSchemaVersion" character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "scoringVersion" character varying(32)`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmLatencyMs" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmInputTokens" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmOutputTokens" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD "llmRepaired" boolean NOT NULL DEFAULT false`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmRepaired"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmOutputTokens"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmInputTokens"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmLatencyMs"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "scoringVersion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "outputSchemaVersion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "promptVersion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmModel"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP COLUMN "llmProvider"`,
    );
  }
}
