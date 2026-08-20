# Frontend Resilience and Analysis Evaluation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Preserve truthful, recoverable UI state through API failures and add deterministic quality gates for prompts, structured output, and ranking.

**Architecture:** Extend the existing typed API module with explicit error categories and place a small abortable GET cache above it. Keep mutation ownership inside panels. Build evaluation fixtures and metrics in the backend from the same prompt/schema/scoring modules used by production, with live provider execution as a separate opt-in command.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest/Testing Library, NestJS/Jest, versioned JSON fixtures.

## Global Constraints

- Only HTTP 401 means unauthenticated.
- GET retries are bounded; mutations are never automatically retried.
- Existing cached data remains visible during refresh failures.
- Evaluation fixtures are synthetic and contain no private repository content.
- Live-provider evaluation never runs in required CI.

---

### Task 1: Classify API failures correctly

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/lib/api.test.ts`
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/app/page.test.tsx`

**Interfaces:**
- Produces: `ApiFailureKind`, `ApiError.kind`, `isRetryableReadError`, and `checkAuth(): Promise<User | null>` that propagates non-401 failures.

- [ ] **Step 1: Write failing API classification tests**

Mock fetch for 401, 403, 400/422, 429 with `Retry-After`, 500/503, rejected network promise, timeout abort, and caller abort. Assert stable kinds `unauthenticated`, `forbidden`, `invalid`, `rate_limited`, `server`, `network`, `timeout`, and `aborted`.

- [ ] **Step 2: Verify RED**

Run: `cd frontend && pnpm exec vitest run src/lib/api.test.ts`

Expected: FAIL because errors only expose numeric status and `checkAuth` swallows everything.

- [ ] **Step 3: Implement classification**

Parse safe JSON error fields when present, cap displayed response text, preserve retry seconds, and map fetch/Abort errors without exposing URLs containing sensitive query data. Catch only `unauthenticated` in `checkAuth`.

- [ ] **Step 4: Add failing page-state tests**

Assert 401 shows Connect, network/500 shows a retryable service error, retry calls `checkAuth` again, and previously authenticated content is not replaced by Connect on transient refresh failure.

- [ ] **Step 5: Implement page states and verify**

Run: `cd frontend && pnpm exec vitest run src/lib/api.test.ts src/app/page.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit**

Commit: `git add frontend/src && git commit -m "fix(frontend): distinguish auth and service failures"`

### Task 2: Add an abortable deduplicated GET cache

**Files:**
- Create: `frontend/src/lib/request-cache.ts`
- Create: `frontend/src/lib/request-cache.test.ts`
- Create: `frontend/src/hooks/use-api-resource.ts`
- Create: `frontend/src/hooks/use-api-resource.test.tsx`
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces: `RequestCache.get(key, loader, options)`, `invalidate(prefix)`, `clear()`, and `useApiResource`.

- [ ] **Step 1: Write failing cache tests**

Assert concurrent identical GETs share one promise, query parameters produce separate keys, stale entries return while revalidating, safe retry occurs at bounded delays for network/503/429, 400/401 do not retry, mutation methods never use retry, and aborting the final subscriber aborts fetch.

- [ ] **Step 2: Verify RED**

Run: `cd frontend && pnpm exec vitest run src/lib/request-cache.test.ts`

Expected: FAIL because the cache does not exist.

- [ ] **Step 3: Implement the cache**

Use a module-owned `Map` of data, timestamps, promise, `AbortController`, and subscriber count. Default fresh TTL is 15 seconds, maximum GET attempts are three, and delays are 250 ms then 750 ms unless a bounded `Retry-After` is present.

- [ ] **Step 4: Write failing hook tests**

Test loading, success, stale-data refresh, error-with-data, error-without-data, retry, key change cancellation, unmount cancellation, and cache clear.

- [ ] **Step 5: Implement hook and verify**

Run: `cd frontend && pnpm exec vitest run src/lib/request-cache.test.ts src/hooks/use-api-resource.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit**

Commit: `git add frontend/src/lib frontend/src/hooks && git commit -m "feat(frontend): add resilient read request state"`

### Task 3: Migrate panels without losing cached data

**Files:**
- Modify: `frontend/src/hooks/use-repository-cache.ts`
- Modify: `frontend/src/hooks/use-repository-cache.test.tsx`
- Modify: `frontend/src/components/analysis-panel.tsx`
- Modify: `frontend/src/components/analysis-panel.test.tsx`
- Modify: `frontend/src/components/results-panel.tsx`
- Modify: `frontend/src/components/results-panel.test.tsx`
- Modify: `frontend/src/components/portfolio-panel.tsx`
- Modify: `frontend/src/components/portfolio-panel.test.tsx`
- Modify: `frontend/src/app/page.tsx`

**Interfaces:**
- Consumes: `useApiResource` and cache invalidation after mutations.
- Produces: consistent stale-data, retry, abort, and accessible error behavior.

- [ ] **Step 1: Add failing panel resilience tests**

For each panel, load data successfully, trigger a failed revalidation, assert old content remains, error uses `role="alert"`, and Retry performs a new request. Assert obsolete job requests cannot replace the newly selected job.

- [ ] **Step 2: Verify RED**

Run: `cd frontend && pnpm exec vitest run src/hooks/use-repository-cache.test.tsx src/components/analysis-panel.test.tsx src/components/results-panel.test.tsx src/components/portfolio-panel.test.tsx`

Expected: at least the new resilience assertions FAIL.

- [ ] **Step 3: Migrate GET ownership**

Use stable cache keys for auth, jobs, job detail, results, portfolio, consent, and repository pages. Preserve the repository refresh polling behavior but route snapshots through the shared cache. Invalidate exact prefixes after start, cancel, retry, pin, consent, refresh, and logout mutations.

- [ ] **Step 4: Verify and commit**

Run: `cd frontend && pnpm test:run`

Expected: all frontend tests PASS without increasing the global timeout.

Commit: `git add frontend/src && git commit -m "refactor(frontend): preserve data through request failures"`

### Task 4: Complete consent selection UX and accessibility

**Files:**
- Modify: `frontend/src/components/private-analysis-consent.tsx`
- Modify: `frontend/src/components/private-analysis-consent.test.tsx`
- Modify: `frontend/src/components/repositories-panel.tsx`
- Modify: `frontend/src/components/repositories-panel.test.tsx`
- Modify: `frontend/src/components/repo-card.tsx`

**Interfaces:**
- Produces: exact public/private eligible/private excluded counts and accessible confirmation/status behavior.

- [ ] **Step 1: Write failing count and accessibility tests**

Assert filter changes update all three counts, excluded private cards are labeled, the start action never sends excluded IDs, confirmation receives focus, Escape cancels, grant/revoke results are announced, and errors retain keyboard focus near the control.

- [ ] **Step 2: Verify RED**

Run: `cd frontend && pnpm exec vitest run src/components/private-analysis-consent.test.tsx src/components/repositories-panel.test.tsx`

Expected: new assertions FAIL.

- [ ] **Step 3: Implement the interaction**

Derive counts from the applied filter set and consent state during render. Use a semantic dialog or inline confirmation region with labelled controls, focus restoration, `aria-live="polite"` for success, and `role="alert"` for failure.

- [ ] **Step 4: Verify and commit**

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build`

Expected: all commands exit 0.

Commit: `git add frontend/src/components && git commit -m "feat(frontend): clarify private repository eligibility"`

### Task 5: Create versioned synthetic evaluation fixtures

**Files:**
- Create: `backend/evaluation/fixtures/v1/manifest.json`
- Create: `backend/evaluation/fixtures/v1/repositories.json`
- Create: `backend/evaluation/fixtures/v1/recorded-outputs.json`
- Create: `backend/src/evaluation/evaluation.types.ts`
- Create: `backend/src/evaluation/fixture-loader.ts`
- Create: `backend/src/evaluation/fixture-loader.spec.ts`
- Modify: `backend/.gitignore`

**Interfaces:**
- Produces: validated `EvaluationFixtureSet` with thresholds and synthetic contexts.

- [ ] **Step 1: Write failing loader tests**

Require fixture version, prompt/schema/scoring versions, at least six varied synthetic repositories, fact lists, ranking judgments, recorded outputs, cost assumptions, and thresholds. Reject duplicate IDs, missing outputs, unknown ranking IDs, and paths outside the fixture directory.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/evaluation/fixture-loader.spec.ts --runInBand`

Expected: FAIL because the evaluation module and fixtures do not exist.

- [ ] **Step 3: Add fixtures and loader**

Create synthetic examples for a polished application, library, CLI, incomplete experiment, archived fork, and infrastructure project. Record structured valid/invalid outputs and ordered/pairwise judgments. Add `evaluation-output/` to `.gitignore`.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/evaluation/fixture-loader.spec.ts --runInBand`

Expected: PASS.

Commit: `git add backend/evaluation backend/src/evaluation backend/.gitignore && git commit -m "test(eval): add synthetic analysis fixtures"`

### Task 6: Implement deterministic evaluation metrics

**Files:**
- Create: `backend/src/evaluation/evaluation.service.ts`
- Create: `backend/src/evaluation/evaluation.service.spec.ts`
- Create: `backend/src/evaluation/evaluation-report.ts`
- Create: `backend/src/evaluation/evaluation-report.spec.ts`
- Create: `backend/src/evaluation/run-recorded.ts`
- Modify: `backend/package.json`

**Interfaces:**
- Produces: schema validity, ranking agreement, unsupported fact rate, prompt bytes, simulated cost/latency, threshold result, JSON/Markdown reports.

- [ ] **Step 1: Write failing metric tests**

Use tiny inline fixtures with exact expected values for schema-validity percentage, pairwise ranking accuracy, unsupported assertion ratio, prompt-byte maximum, total simulated cost, p95 simulated latency, and threshold pass/fail reasons.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/evaluation/evaluation.service.spec.ts src/evaluation/evaluation-report.spec.ts --runInBand`

Expected: FAIL because metrics do not exist.

- [ ] **Step 3: Implement metrics using production modules**

Call the production output schema, prompt builder, and scoring service. Tokenize facts into normalized terms for the bounded synthetic factuality metric and label it `unsupportedFactRate` rather than claiming general hallucination detection. Serialize stable sorted JSON and Markdown.

- [ ] **Step 4: Add deterministic command and verify**

Add `eval:recorded` to write under `evaluation-output/` and exit nonzero on threshold regression.

Run: `cd backend && pnpm eval:recorded`

Expected: report written and exit 0 for committed fixtures.

- [ ] **Step 5: Commit**

Commit: `git add backend/src/evaluation backend/package.json backend/pnpm-lock.yaml && git commit -m "feat(eval): measure deterministic analysis quality"`

### Task 7: Add opt-in live evaluation and provenance checks

**Files:**
- Create: `backend/src/evaluation/run-live.ts`
- Create: `backend/src/evaluation/run-live.spec.ts`
- Modify: `backend/package.json`
- Modify: `.github/workflows/ci.yml`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `README.md`

**Interfaces:**
- Produces: explicit `eval:live` command and required `eval:recorded` CI gate.

- [ ] **Step 1: Write failing live-runner safety tests**

Assert the live runner refuses to start without `EVAL_LIVE=true`, never loads production repository data, requires configured provider credentials, and writes timestamped reports only under `evaluation-output/`.

- [ ] **Step 2: Verify RED and implement**

Run: `cd backend && pnpm exec jest src/evaluation/run-live.spec.ts --runInBand`

Expected before implementation: FAIL. Implement explicit guard and reuse fixture loader, prompt builder, transport, schema, and report writer.

- [ ] **Step 3: Add CI gate and provenance regression test**

Add `pnpm eval:recorded` to backend CI. Assert every persisted production analysis has prompt, schema, scoring, provider, and model versions matching the values consumed by evaluation.

- [ ] **Step 4: Document and commit**

Document recorded/live commands, thresholds, limitations, output path, and credential behavior.

Commit: `git add backend .github README.md && git commit -m "ci(eval): gate deterministic analysis quality"`

### Task 8: Final verification

- [ ] **Step 1: Run backend gates**

Run: `cd backend && pnpm test:ci && pnpm lint && pnpm build && pnpm eval:recorded`

- [ ] **Step 2: Run frontend gates**

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build`

- [ ] **Step 3: Run E2E and deployment gates**

Run: `docker compose up -d postgres redis && cd backend && pnpm migration:run && pnpm test:e2e --runInBand`

Run: `docker compose -f docker-compose.prod.yml config`

Expected: every command exits 0, all tests pass, and recorded evaluation thresholds pass.

- [ ] **Step 4: Review tracked output**

Run: `git status --short && git diff --check`

Expected: only intentional source, test, migration, workflow, documentation, and lockfile changes; no evaluation reports, secrets, build artifacts, or dependency directories.
