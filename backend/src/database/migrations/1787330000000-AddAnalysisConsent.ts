import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisConsent1787330000000 implements MigrationInterface {
  name = 'AddAnalysisConsent1787330000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "analysis_consents" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "privateAnalysisEnabled" boolean NOT NULL DEFAULT false, "acceptedAt" TIMESTAMP WITH TIME ZONE, "policyVersion" character varying(64) NOT NULL DEFAULT 'private-analysis-v1', "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_analysis_consents_user" UNIQUE ("userId"), CONSTRAINT "PK_analysis_consents" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_consents" ADD CONSTRAINT "FK_analysis_consents_user" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "analysis_consents" DROP CONSTRAINT "FK_analysis_consents_user"`,
    );
    await queryRunner.query(`DROP TABLE "analysis_consents"`);
  }
}
