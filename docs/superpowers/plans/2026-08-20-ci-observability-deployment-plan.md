# CI, Observability, and Portable Deployment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Establish repeatable release gates, production health and telemetry, cost controls, graceful lifecycle behavior, and portable hardened containers.

**Architecture:** Add small Nest modules for health, request context/logging, metrics, and Redis-backed throttling. Make migrations an explicit deployment job, exercise the real application through dependency-injected fake transports, and use GitHub Actions plus Docker Compose as the reference release path.

**Tech Stack:** GitHub Actions, NestJS 11, TypeORM/Postgres, BullMQ/ioredis, Pino, prom-client, Jest/Supertest, Docker Compose.

## Global Constraints

- Production logs and metric labels contain no user IDs, repository names, credentials, source, or raw model output.
- Readiness depends on Postgres and Redis; liveness does not.
- Migrations run once before rollout, never automatically in each API replica.
- Rate limits are shared through Redis and return HTTP 429 with retry guidance.
- Containers run non-root and use the same image on Compose and managed platforms.

---

### Task 1: Replace starter E2E coverage with a test application harness

**Files:**
- Delete: `backend/src/app.service.ts`
- Delete: `backend/src/app.controller.spec.ts`
- Modify: `backend/src/app.controller.ts`
- Modify: `backend/src/app.module.ts`
- Create: `backend/test/support/test-app.ts`
- Create: `backend/test/support/fake-github.service.ts`
- Create: `backend/test/support/fake-llm.transport.ts`
- Replace: `backend/test/app.e2e-spec.ts`
- Modify: `backend/test/jest-e2e.json`

**Interfaces:**
- Produces: `createTestApp()` backed by test Postgres/Redis and injectable deterministic external adapters.

- [ ] **Step 1: Write a failing authenticated lifecycle E2E test**

Seed a user, GitHub connection, and JWT; refresh synthetic repositories; start public analysis; run pass 2; wait for terminal state; assert owned results and both export formats. Assert a second user receives 404 for the job.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm test:e2e --runInBand`

Expected: FAIL because the current harness only checks Hello World and cannot inject fakes.

- [ ] **Step 3: Build the test harness**

Create the Nest application with the same pipes, filters, cookies, and CORS-independent setup as production. Override GitHub and LLM provider tokens with deterministic fakes. Reset database tables and BullMQ keys between tests. Remove the starter service and make root return stable service metadata rather than Hello World.

- [ ] **Step 4: Extend lifecycle scenarios**

Add consent rejection/grant, cancellation, retry, repository-cache ownership, malformed input, and export authorization tests.

- [ ] **Step 5: Verify and commit**

Run: `cd backend && pnpm test:e2e --runInBand`

Expected: all E2E scenarios PASS against running Postgres/Redis.

Commit: `git add backend && git commit -m "test: cover the complete analysis lifecycle"`

### Task 2: Add health endpoints and graceful shutdown

**Files:**
- Create: `backend/src/health/health.module.ts`
- Create: `backend/src/health/health.controller.ts`
- Create: `backend/src/health/health.service.ts`
- Create: `backend/src/health/health.service.spec.ts`
- Modify: `backend/src/app.module.ts`
- Modify: `backend/src/main.ts`

**Interfaces:**
- Produces: unauthenticated `/health/live`, `/health/ready`, and `HealthService.beginShutdown()`.

- [ ] **Step 1: Write failing health tests**

Assert liveness returns `{ status: 'ok' }`; readiness checks `SELECT 1` and Redis `PING` with timeouts; degraded dependencies return 503 with only dependency names; shutdown forces readiness to 503.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/health --runInBand`

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement health and lifecycle hooks**

Inject `DataSource` and the BullMQ Redis connection, wrap checks in bounded promises, call `app.enableShutdownHooks()`, and set draining state before resource teardown.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/health --runInBand && pnpm build`

Expected: PASS and build exits 0.

Commit: `git add backend/src && git commit -m "feat(ops): add health checks and graceful shutdown"`

### Task 3: Add request IDs and structured redacted logging

**Files:**
- Modify: `backend/package.json`
- Modify: `backend/pnpm-lock.yaml`
- Create: `backend/src/observability/request-context.middleware.ts`
- Create: `backend/src/observability/request-context.middleware.spec.ts`
- Create: `backend/src/observability/app-logger.service.ts`
- Create: `backend/src/observability/app-logger.service.spec.ts`
- Create: `backend/src/observability/observability.module.ts`
- Modify: `backend/src/common/http-exception.filter.ts`
- Modify: `backend/src/main.ts`

**Interfaces:**
- Produces: validated/generated `x-request-id`, JSON logs, and centralized redaction.

- [ ] **Step 1: Add Pino and write failing tests**

Run: `cd backend && pnpm add pino`

Test acceptance of safe request IDs, replacement of malformed IDs, response propagation, route/status/duration logging, and redaction of authorization, cookie, token, source, and raw-response keys at any nesting level.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/observability --runInBand`

Expected: FAIL because observability units do not exist.

- [ ] **Step 3: Implement middleware and logger**

Use `AsyncLocalStorage` for request context, `randomUUID()` fallback, and Pino serializers/redact paths. Update the exception filter to log sanitized category and request ID while returning the request ID to clients.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/observability src/common --runInBand`

Expected: PASS.

Commit: `git add backend && git commit -m "feat(ops): add structured request logging"`

### Task 4: Add bounded metrics

**Files:**
- Modify: `backend/package.json`
- Modify: `backend/pnpm-lock.yaml`
- Create: `backend/src/observability/metrics.service.ts`
- Create: `backend/src/observability/metrics.service.spec.ts`
- Create: `backend/src/observability/metrics.controller.ts`
- Modify: `backend/src/observability/observability.module.ts`
- Modify: `backend/src/jobs/analysis.processor.ts`
- Modify: `backend/src/github/rate-limit.service.ts`
- Modify: `backend/src/analysis/llm.service.ts`

**Interfaces:**
- Produces: Prometheus `/metrics` with bounded labels.

- [ ] **Step 1: Add prom-client and write failing metric tests**

Run: `cd backend && pnpm add prom-client`

Assert metrics exist for normalized route/status/duration, queue state, candidate outcome, GitHub remaining-limit buckets, and LLM provider/outcome/duration. Assert arbitrary user/repository/error strings cannot become labels.

- [ ] **Step 2: Verify RED and implement**

Run: `cd backend && pnpm exec jest src/observability/metrics.service.spec.ts --runInBand`

Expected before implementation: FAIL. Implement a private registry and enumerated label types; rerun until PASS.

- [ ] **Step 3: Instrument boundaries and verify**

Instrument HTTP completion, worker terminal events, rate-limit reads, and LLM completion. Expose text format without authentication but allow an optional `METRICS_BEARER_TOKEN` guard.

Run: `cd backend && pnpm exec jest src/observability src/jobs src/github src/analysis --runInBand`

Expected: PASS.

- [ ] **Step 4: Commit**

Commit: `git add backend && git commit -m "feat(ops): expose bounded application metrics"`

### Task 5: Add Redis-backed abuse and cost controls

**Files:**
- Create: `backend/src/common/rate-limit.service.ts`
- Create: `backend/src/common/rate-limit.service.spec.ts`
- Create: `backend/src/common/rate-limit.guard.ts`
- Create: `backend/src/common/rate-limit.decorator.ts`
- Modify: `backend/src/github/github.controller.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/common/env.validation.ts`
- Modify: `backend/.env.example`

**Interfaces:**
- Produces: per-user fixed-window limits and active-analysis caps.

- [ ] **Step 1: Write failing limiter tests**

Use fake Redis time/key operations to assert atomic allowance, expiry, separate users/actions, 429 response metadata, and fail-closed behavior for expensive mutations when Redis is unavailable.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/common/rate-limit.service.spec.ts --runInBand`

Expected: FAIL because the limiter does not exist.

- [ ] **Step 3: Implement and apply limits**

Apply configurable defaults: refresh 6/hour/user, analysis start 10/day/user, and 2 active analyses/user. Validate `ANALYSIS_WORKER_CONCURRENCY` and `ANALYSIS_MAX_CANDIDATES`; replace hard-coded concurrency and top-25 slicing with the validated values.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/common src/github src/analysis --runInBand`

Expected: PASS.

Commit: `git add backend && git commit -m "feat(ops): limit expensive user operations"`

### Task 6: Make migrations and secrets deployment-safe

**Files:**
- Modify: `backend/src/app.module.ts`
- Create: `backend/src/common/read-secret.ts`
- Create: `backend/src/common/read-secret.spec.ts`
- Modify: `backend/src/common/env.validation.ts`
- Modify: `backend/src/common/env.validation.spec.ts`
- Modify: `backend/package.json`
- Modify: `backend/Dockerfile`
- Modify: `frontend/Dockerfile`
- Modify: `docker-compose.prod.yml`
- Create: `.dockerignore`
- Create: `backend/.dockerignore`
- Create: `frontend/.dockerignore`

**Interfaces:**
- Produces: direct-or-`_FILE` secret loading and explicit `start:migrate` command.

- [ ] **Step 1: Write failing secret-loader tests**

Assert direct values, `_FILE` values, direct-value precedence rejection when both are set, missing/unreadable files, trimmed trailing newline, and no secret value in errors.

- [ ] **Step 2: Verify RED and implement**

Run: `cd backend && pnpm exec jest src/common/read-secret.spec.ts src/common/env.validation.spec.ts --runInBand`

Expected before implementation: FAIL. Implement `readSecret(config, name)` and use it for JWT, encryption, GitHub, LLM, AWS, and metrics secrets.

- [ ] **Step 3: Disable automatic runtime migrations**

Set `migrationsRun: false`. Add `start:migrate` using the compiled datasource. Update Compose with a one-shot migration service that must succeed before backend starts.

- [ ] **Step 4: Harden containers**

Create non-root runtime users, copy only required artifacts, add backend/frontend health checks, restart policies, `init: true`, read-only filesystems with `/tmp` tmpfs, and read-only secret mounts. Require production Postgres credentials instead of defaults.

- [ ] **Step 5: Verify and commit**

Run: `docker compose -f docker-compose.prod.yml config`

Run: `docker build -t gpa-backend:test backend && docker build -t gpa-frontend:test frontend`

Expected: Compose validates and both images build.

Commit: `git add backend frontend docker-compose.prod.yml .dockerignore && git commit -m "build: harden portable container deployment"`

### Task 7: Add GitHub Actions release gates

**Files:**
- Create: `.github/workflows/ci.yml`
- Create: `.github/dependabot.yml`
- Modify: `backend/package.json`
- Modify: `README.md`

**Interfaces:**
- Produces: backend/frontend, integration, audit, migration, Compose, and image-build CI jobs.

- [ ] **Step 1: Make lint non-mutating**

Change backend `lint` to omit `--fix` and add `lint:fix` with the prior behavior. Add `test:ci` scripts with deterministic run-in-band settings.

- [ ] **Step 2: Create workflow**

Pin Node 22 and pnpm from the lockfile environment. Cache pnpm store, use `--frozen-lockfile`, run frontend/backend checks, provision Postgres/Redis for E2E, apply migrations from empty twice, audit production dependencies at high severity, validate Compose, and build both images.

- [ ] **Step 3: Add dependency updates**

Configure monthly npm updates separately for backend and frontend and monthly GitHub Actions updates, capped at five open PRs per ecosystem.

- [ ] **Step 4: Locally verify workflow commands**

Run all commands named by the workflow using the same environment values and confirm zero failures.

- [ ] **Step 5: Commit**

Commit: `git add .github backend/package.json README.md && git commit -m "ci: enforce release verification gates"`

### Task 8: Phase verification

- [ ] **Step 1: Run all backend checks**

Run: `cd backend && pnpm test:ci && pnpm lint && pnpm build && pnpm test:e2e --runInBand && pnpm audit --prod --audit-level high`

- [ ] **Step 2: Run all frontend checks**

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build && pnpm audit --prod --audit-level high`

- [ ] **Step 3: Run deployment smoke checks**

Run: `docker compose -f docker-compose.prod.yml config && docker compose -f docker-compose.prod.yml up --build --wait`

Verify: backend readiness and frontend health return success; then use `docker compose -f docker-compose.prod.yml down` without `-v` so database data is preserved.

- [ ] **Step 4: Commit final operations documentation**

Commit: `git commit -am "docs: add production operations guide"`
