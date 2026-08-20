import { MigrationInterface, QueryRunner } from 'typeorm';

export class Init1784733059764 implements MigrationInterface {
  name = 'Init1784733059764';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "githubId" integer NOT NULL, "username" character varying NOT NULL, "avatarUrl" character varying, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_42148de213279d66bf94b363bf2" UNIQUE ("githubId"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "github_connections" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "encryptedAccessToken" text NOT NULL, "scopes" text, "installedAt" TIMESTAMP NOT NULL DEFAULT now(), "userId" uuid NOT NULL, CONSTRAINT "PK_d51a137f9d3777b674dca888d9b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "repos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "githubId" integer NOT NULL, "name" character varying NOT NULL, "fullName" character varying NOT NULL, "description" text, "language" character varying, "size" integer NOT NULL, "stargazersCount" integer NOT NULL DEFAULT '0', "fork" boolean NOT NULL DEFAULT false, "archived" boolean NOT NULL DEFAULT false, "pushedAt" TIMESTAMP WITH TIME ZONE, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), "ownerId" uuid NOT NULL, CONSTRAINT "UQ_e3631e63b7f42e4b5b7d02a1914" UNIQUE ("githubId"), CONSTRAINT "PK_50f4cdbc4e114515f41760400ba" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "analysis_jobs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "userId" uuid NOT NULL, "status" character varying NOT NULL DEFAULT 'queued', "candidateRepoIds" text, "candidateCount" integer NOT NULL DEFAULT '0', "totalRepos" integer NOT NULL DEFAULT '0', "completedCount" integer NOT NULL DEFAULT '0', "failedCount" integer NOT NULL DEFAULT '0', "error" text, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_ed5ebf2c133df30c3fb2f633836" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "repo_analyses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "repoId" uuid NOT NULL, "jobId" uuid NOT NULL, "purpose" text NOT NULL, "techStack" text NOT NULL DEFAULT '[]', "architecturalPatterns" text, "completeness" text, "notableQualities" text NOT NULL DEFAULT '[]', "complexityScore" double precision NOT NULL DEFAULT '0', "resumeReadinessScore" double precision NOT NULL DEFAULT '0', "compositeScore" double precision NOT NULL DEFAULT '0', "summary" text, "resumeBullet" text, "rawAiResponse" text, "pinned" boolean NOT NULL DEFAULT false, "createdAt" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a2813ff74bcda492f64a4018046" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "github_connections" ADD CONSTRAINT "FK_9512244105619f322cefc75c4a9" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "repos" ADD CONSTRAINT "FK_f4038796fce6fdec8bdf181b53f" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" ADD CONSTRAINT "FK_50d40db35c60bbcb349f8952f37" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD CONSTRAINT "FK_d1f5baca49e2356ae78f6e52489" FOREIGN KEY ("repoId") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" ADD CONSTRAINT "FK_eecd9a98df83d282bc1447bda3b" FOREIGN KEY ("jobId") REFERENCES "analysis_jobs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP CONSTRAINT "FK_eecd9a98df83d282bc1447bda3b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repo_analyses" DROP CONSTRAINT "FK_d1f5baca49e2356ae78f6e52489"`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" DROP CONSTRAINT "FK_50d40db35c60bbcb349f8952f37"`,
    );
    await queryRunner.query(
      `ALTER TABLE "repos" DROP CONSTRAINT "FK_f4038796fce6fdec8bdf181b53f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "github_connections" DROP CONSTRAINT "FK_9512244105619f322cefc75c4a9"`,
    );
    await queryRunner.query(`DROP TABLE "repo_analyses"`);
    await queryRunner.query(`DROP TABLE "analysis_jobs"`);
    await queryRunner.query(`DROP TABLE "repos"`);
    await queryRunner.query(`DROP TABLE "github_connections"`);
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
