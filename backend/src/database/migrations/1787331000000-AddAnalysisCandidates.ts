import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisCandidates1787331000000 implements MigrationInterface {
  name = 'AddAnalysisCandidates1787331000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "analysis_candidates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "jobId" uuid NOT NULL, "repoId" uuid NOT NULL, "status" character varying(16) NOT NULL DEFAULT 'queued', "attempts" integer NOT NULL DEFAULT 0, "startedAt" TIMESTAMP WITH TIME ZONE, "finishedAt" TIMESTAMP WITH TIME ZONE, "failureCategory" character varying(64), "failureMessage" character varying(500), "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_analysis_candidates_job_repo" UNIQUE ("jobId", "repoId"), CONSTRAINT "PK_analysis_candidates" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_candidates" ADD CONSTRAINT "FK_analysis_candidates_job" FOREIGN KEY ("jobId") REFERENCES "analysis_jobs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_candidates" ADD CONSTRAINT "FK_analysis_candidates_repo" FOREIGN KEY ("repoId") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `DELETE FROM "repo_analyses" a USING "repo_analyses" b WHERE a.id > b.id AND a."jobId" = b."jobId" AND a."repoId" = b."repoId"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD CONSTRAINT "UQ_repo_analyses_job_repo" UNIQUE ("jobId", "repoId")`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP CONSTRAINT "UQ_repo_analyses_job_repo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_candidates" DROP CONSTRAINT "FK_analysis_candidates_repo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_candidates" DROP CONSTRAINT "FK_analysis_candidates_job"`,
    );
    await queryRunner.query(`DROP TABLE "analysis_candidates"`);
  }
}
