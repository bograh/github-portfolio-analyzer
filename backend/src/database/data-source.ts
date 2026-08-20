import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { User } from './entities/user.entity';
import { GithubConnection } from './entities/github-connection.entity';
import { Repo } from './entities/repo.entity';
import { RepoAnalysis } from './entities/repo-analysis.entity';
import { AnalysisJob } from './entities/analysis-job.entity';
import { AnalysisConsent } from './entities/analysis-consent.entity';
import { AnalysisCandidate } from './entities/analysis-candidate.entity';

/**
 * Standalone DataSource used by the TypeORM CLI (migration:generate/run/revert)
 * and by the app at runtime. Entities are listed explicitly so the CLI does not
 * depend on Nest's autoLoadEntities. Migrations glob resolves to `.ts` under
 * ts-node and `.js` once compiled to `dist`.
 */
export const AppDataSource = new DataSource({
  type: 'postgres',
  url:
    process.env.DATABASE_URL ??
    'postgres://postgres:postgres@localhost:5432/gpa',
  entities: [
    User,
    GithubConnection,
    Repo,
    RepoAnalysis,
    AnalysisJob,
    AnalysisConsent,
    AnalysisCandidate,
  ],
  migrations: [__dirname + '/migrations/*.{ts,js}'],
  synchronize: false,
});
