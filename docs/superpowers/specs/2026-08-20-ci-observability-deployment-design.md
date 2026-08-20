# CI, Observability, and Portable Deployment Design

## Goal

Provide repeatable release verification, actionable production signals, abuse controls, and one container image that works under Docker Compose and managed container platforms.

## Continuous Integration

GitHub Actions uses locked pnpm installs and separate backend and frontend jobs for non-mutating lint, tests, and production builds. An integration job provisions Postgres and Redis services, applies migrations to an empty database, and runs the real Nest application with fake GitHub and LLM transports selected through test-only dependency injection.

Integration coverage replaces the starter Hello World test and verifies authentication guards, ownership isolation, consent enforcement, repository caching, analysis start and completion, BullMQ processing, cancel/retry behavior, and Markdown/JSON exports. A migration check applies all migrations from empty and compares the resulting schema to TypeORM metadata. CI also builds both production containers and runs production-dependency audits; audit policy fails for high or critical findings, with reviewed exceptions recorded explicitly.

## Health, Logging, and Metrics

`GET /health/live` reports process liveness without dependencies. `GET /health/ready` verifies Postgres and Redis with short timeouts and returns 503 when either is unavailable. Both endpoints return stable JSON and do not expose credentials.

HTTP middleware accepts or generates a request ID, returns it in the response, and binds it to structured JSON logs. Logs include route templates, status, duration, job IDs, provider category, and sanitized error categories. They exclude cookies, authorization headers, GitHub tokens, source content, secret matches, and raw LLM responses.

Prometheus-compatible metrics cover request duration/count, queue waiting/active counts, candidate results, GitHub rate-limit observations, and LLM duration/error counts. Labels are bounded and never contain user IDs, repository names, or raw error messages.

Nest shutdown hooks close HTTP acceptance, BullMQ workers/queues, Redis, and Postgres gracefully. Readiness becomes false while shutdown is in progress.

## Abuse and Cost Controls

Authenticated per-user limits govern repository refresh, analysis start, and concurrent active analyses. Global configuration controls worker concurrency and maximum candidates per run. Rate-limit responses use HTTP 429 and a retry hint. Enforcement uses Redis so it works across replicas; Docker Compose uses the same mechanism as managed platforms.

## Deployment

Database migrations are an explicit one-shot deployment command and no longer run automatically in every API replica. The backend image exposes a migration command and the normal server command. Docker Compose adds backend/frontend health checks, restart policies, a one-shot migration service, and read-only secret mounts. It avoids default production database credentials.

Secret configuration supports direct environment values for managed secret stores and `_FILE` variants for mounted Docker/Kubernetes secrets. GitHub private key material is optional unless installation-authenticated operations require it; when configured as a file, the file must exist and be readable. Images run as non-root users, include only production artifacts, and support read-only root filesystems except documented temporary paths.

## Testing

Tests cover health degradation/recovery, request ID propagation, log redaction, bounded metric labels, throttling, graceful shutdown hooks, environment/file-secret validation, and migration execution. CI validates Compose configuration and performs container smoke tests against health endpoints.
