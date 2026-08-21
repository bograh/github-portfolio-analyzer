import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { GithubModule } from './github/github.module';
import { AnalysisModule } from './analysis/analysis.module';
import { ScoringModule } from './scoring/scoring.module';
import { JobsModule } from './jobs/jobs.module';
import { validateEnv } from './common/env.validation';
import { HealthModule } from './health/health.module';
import { ObservabilityModule } from './observability/observability.module';
import { RateLimitModule } from './common/rate-limit.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    TypeOrmModule.forRootAsync({
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url: config.getOrThrow<string>('DATABASE_URL'),
        autoLoadEntities: true,
        synchronize: false, // use migrations
        migrations: [__dirname + '/database/migrations/*.{ts,js}'],
        // Run migrations on boot in dev for convenience. In production they
        // run as an explicit deployment step (`start:migrate`) so API
        // replicas don't race each other during a rollout.
        migrationsRun: config.get('NODE_ENV', 'development') !== 'production',
      }),
      inject: [ConfigService],
    }),
    BullModule.forRootAsync({
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'localhost'),
          port: config.get<number>('REDIS_PORT', 6379),
        },
      }),
      inject: [ConfigService],
    }),
    AuthModule,
    GithubModule,
    AnalysisModule,
    ScoringModule,
    JobsModule,
    HealthModule,
    ObservabilityModule,
    RateLimitModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
