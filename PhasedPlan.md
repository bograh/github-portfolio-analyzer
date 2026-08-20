# GitHub Portfolio Analyzer — Phased Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `subagent-driven-development` (recommended) or `executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a full-stack web app that connects to a user's GitHub account, pulls all their repos, uses AI to understand what each project does, and produces a ranked 3-4 project shortlist with resume-ready summaries.

**Architecture:** NestJS backend (port 3001) with TypeORM on Postgres, BullMQ on Redis, and Octokit for GitHub API. Next.js 16 App Router frontend (port 3000) with Tailwind CSS. Two-pass analysis pipeline: metadata heuristics filter repos to a candidate pool, then selective AI deep-read ranks the candidates.

**Tech Stack:** NestJS 11, TypeScript 5, TypeORM, Postgres 16, Redis 7 (BullMQ), Octokit, OpenAI SDK (provider-swappable), Next.js 16, React 19, Tailwind CSS 4.

## Global Constraints

- Backend listens on port 3001, frontend on port 3000.
- `.env.example` files exist at `backend/.env.example` and `frontend/.env.example` with all required keys.
- All backend endpoints return JSON; auth-required endpoints use a JWT httpOnly cookie set by `AuthModule`.
- GitHub App OAuth (not plain OAuth App) — per PRD §7 for higher rate limits.
- LLM calls use an OpenAI-compatible `/v1/chat/completions` endpoint, with provider configurable via env vars (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`).
- No mock/stub stubs in production code. Tests use Jest for backend (existing NestJS test setup) and can use any runner for frontend.
- `pnpm` for all package management. Use `pnpm build` to verify, `pnpm lint` for lint compliance.

---

### Phase 1: GitHub App OAuth + Basic Repo Listing

> **Goal:** User can sign in with GitHub and see their repository list (paginated). The skeleton entities get full columns. A JWT cookie protects subsequent API calls.

**Tasks:**

#### Task 1.1: Fill in User and GithubConnection entities — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/user.entity.ts`
- Modify: `backend/src/database/entities/github-connection.entity.ts`

**Interfaces:**
- Produces: `User` entity with columns `id`, `githubId`, `username`, `avatarUrl`, `createdAt`. `GithubConnection` entity with columns `id`, `encryptedAccessToken`, `scopes`, `installedAt`, and a `@ManyToOne` relation to `User`.

#### Task 1.2: AuthService — GitHub App OAuth + token encryption — ✅ Done

**Files:**
- Create: `backend/src/auth/auth.service.ts`
- Create: `backend/src/auth/auth.module.ts` (replace empty stub)

**Interfaces:**
- Produces: `AuthService.getAuthorizationUrl() → string`, `AuthService.exchangeCodeForToken(code) → { accessToken, scopes }`, `AuthService.encryptToken(token) → string`, `AuthService.decryptToken(encrypted) → string`, `AuthService.issueJwt(user) → string`

**Dependencies:** `pnpm add @nestjs/jwt jsonwebtoken`. Uses `JwtService` from `@nestjs/jwt` for token signing. Uses Node's `crypto` module with `TOKEN_ENCRYPTION_KEY` from env for encrypting GitHub access tokens at rest.

#### Task 1.3: AuthController + JWT guard + cookie middleware — ✅ Done

**Files:**
- Create: `backend/src/auth/auth.controller.ts`
- Create: `backend/src/auth/auth.guard.ts` (JWT guard)
- Create: `backend/src/auth/dto/*.dto.ts`
- Modify: `backend/src/main.ts` (add cookie-parser/validation pipe if needed)

**Dependencies:** `pnpm add cookie-parser @types/cookie-parser`. Import and use `cookie-parser` middleware in `main.ts` to parse JWT cookies on incoming requests.

**Interfaces:**
- Produces: `GET /auth/github` → redirect to GitHub OAuth, `GET /auth/github/callback?code=...` → sets JWT httpOnly cookie, redirects to frontend, `GET /auth/me` → returns current user. `@UseGuards(AuthGuard)` decorator for protected routes.

#### Task 1.4: GithubService — Octokit repo listing — ✅ Done

**Files:**
- Create: `backend/src/github/github.service.ts`
- Create: `backend/src/github/github.controller.ts`
- Modify: `backend/src/github/github.module.ts` (import User entity for TypeORM)

**Interfaces:**
- Produces: `GithubService.listRepos(accessToken, { page, perPage }) → { repos: Partial<Repo>[], hasMore: boolean }`. Uses Octokit `GET /user/repos` with pagination. `GET /github/repos?page=1&perPage=30` → paginated repo list.

#### Task 1.5: Fill Repo entity + upsert cached metadata — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/repo.entity.ts`
- Create: `backend/src/github/github.service.ts` (add `upsertRepos` method)

**Interfaces:**
- Consumes: `GithubService.listRepos()` from Task 1.4
- Produces: `Repo` entity columns: `id`, `githubId`, `ownerId`, `name`, `fullName`, `description`, `language`, `size`, `stargazersCount`, `fork`, `archived`, `pushedAt`, `createdAt`, `updatedAt`. Relationship to `User`. `GithubService.fetchAndUpsertRepos(user, accessToken)` → full fetch+upsert.

#### Task 1.6: Frontend — connect screen + OAuth flow + basic repo listing — ✅ Done

**Files:**
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/app/layout.tsx` (update metadata title)
- Create: `frontend/src/lib/api.ts` (API client with `credentials: 'include'`)

**Interfaces:**
- Consumes: Backend `GET /auth/github` (redirect), `GET /auth/me` (check auth), `GET /github/repos` (list)
- Produces: Connect button that redirects to backend /auth/github. On return, fetch /auth/me to confirm login, then fetch and display /github/repos as a simple `<ul>`.

---

### Phase 2: Pass 1 Heuristic Scoring + Candidate Pool

> **Goal:** Score every repo using metadata-only heuristics (recency, size, language, fork/archived, README presence) and filter to a candidate pool of ~20-30 repos.

**Tasks:**

#### Task 2.1: ScoringService — metadata heuristics — ✅ Done

**Files:**
- Create: `backend/src/scoring/scoring.service.ts`
- Create: `backend/src/scoring/dto/score.dto.ts`
- Modify: `backend/src/scoring/scoring.module.ts`

**Interfaces:**
- Produces: `ScoringService.scoreHeuristic(repo: Repo) → HeuristicScore { recencyScore, substanceScore, diversityScore, readmeScore, totalScore }`. Scoring rules: push date within 12 months = highest recency, size/kB thresholds for substance, language count for diversity, README length > 200 chars = signal. Excludes forks and archived by default.

#### Task 2.2: AnalysisJob entity + job lifecycle — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/analysis-job.entity.ts`

**Interfaces:**
- Produces: `AnalysisJob` entity with columns: `id`, `userId` (relation to User), `status` (enum: `queued | pass1_started | pass1_complete | pass2_started | pass2_complete | failed`), `candidateCount`, `totalRepos`, `error`, `createdAt`, `updatedAt`.

#### Task 2.3: AnalysisService — run pass 1 orchestration — ✅ Done

**Files:**
- Create: `backend/src/analysis/analysis.service.ts`
- Create: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.module.ts`

**Interfaces:**
- Consumes: `GithubService.fetchAndUpsertRepos()`, `ScoringService.scoreHeuristic()`
- Produces: `POST /analysis/start` → creates `AnalysisJob(status: queued)`, runs pass 1 (fetch repos, score each, filter top ~25), updates job to `status: pass1_complete`, stores candidate repo IDs on job. Returns `{ jobId, candidateCount }`.

#### Task 2.4: Frontend — pass 1 progress screen — ✅ Done

**Files:**
- Modify: `frontend/src/app/analysis/[jobId]/page.tsx`

**Interfaces:**
- Consumes: `GET /analysis/:jobId` → `{ status, candidateCount, totalRepos }`
- Produces: Shows job status, poll every 3 seconds until `pass1_complete` or `failed`. Progress bar or simple status text. On completion, show list of candidate repos with scores.

---

### Phase 3: Pass 2 Deep-Read + LLM Analysis (Single Repo)

> **Goal:** For one candidate repo, fetch its file tree, README, manifest files, and sampled source files, then send a prompt to the LLM for structured analysis output.

**Tasks:**

#### Task 3.1: GithubService — file tree + content fetching — ✅ Done

**Files:**
- Modify: `backend/src/github/github.service.ts` (add tree/content methods)

**Interfaces:**
- Produces: `GithubService.fetchFileTree(accessToken, owner, repo) → TreeNode[]`, `GithubService.fetchFileContent(accessToken, owner, repo, path) → string`, `GithubService.fetchRepoContents(accessToken, owner, repo) → { readme, manifestFiles, sampledSourceFiles }`. Deep-read strategy per PRD §9: always include README, manifest/config files, entry points (e.g. `main.go`, `index.ts`); sample 5-10 largest/most-central source files by directory depth.

#### Task 3.2: RepoAnalysis entity — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/repo-analysis.entity.ts`

**Interfaces:**
- Produces: `RepoAnalysis` entity with columns: `id`, `repoId` (relation to Repo), `jobId` (relation to AnalysisJob), `purpose` (string), `techStack` (string[]), `architecturalPatterns` (string), `completeness` (string), `notableQualities` (string[]), `complexityScore` (number 0-1), `resumeReadinessScore` (number 0-1), `compositeScore` (number 0-1), `summary` (string), `resumeBullet` (string), `rawAiResponse` (json), `createdAt`.

#### Task 3.3: LLM service — ✅ Done

**Files:**
- Create: `backend/src/analysis/llm.service.ts`

**Interfaces:**
- Produces: `LlmService.analyzeRepo(repoContext: RepoContext) → RepoAnalysisResult`. Sends a structured prompt to the OpenAI-compatible API using `response_format: { type: "json_object" }`, requesting: `{ purpose, tech_stack, architectural_patterns, completeness, notable_qualities, complexity_score, resume_readiness_score, summary (2-3 sentences), resume_bullet }`. Handles retries on rate-limit (429) with exponential backoff.

#### Task 3.4: AnalysisService — run pass 2 on a single repo — ✅ Done

> **Note:** `analyzeCandidate(jobId, repoId, accessToken)` takes an explicit `jobId` (refining the plan's `(candidateId, accessToken)` signature) because the Task 3.2 `RepoAnalysis` entity carries a `jobId` FK.

**Files:**
- Modify: `backend/src/analysis/analysis.service.ts`

**Interfaces:**
- Consumes: `GithubService.fetchRepoContents()`, `LlmService.analyzeRepo()`
- Produces: `AnalysisService.analyzeCandidate(candidateId, accessToken) → RepoAnalysis`. Fetches repo contents → calls LLM → stores result in `RepoAnalysis` entity. Callable as a synchronous function (Phase 4 wraps it in jobs).

---

### Phase 4: Async Pass 2 via BullMQ

> **Goal:** Move the pass 2 deep-read from synchronous HTTP request to an async BullMQ job queue so the full candidate pool (20-30 repos) runs in the background with progress tracking.

**Tasks:**

#### Task 4.1: JobsModule — queue + worker setup — ✅ Done

**Files:**
- Create: `backend/src/jobs/jobs.module.ts` (replace stub)
- Create: `backend/src/jobs/analysis.processor.ts`

**Interfaces:**
- Produces: `AnalysisQueue` (BullMQ queue named `analysis-pass-2`) with 3 concurrent workers, retry 3× with 30s backoff. `AnalysisProcessor.process(job)` calls `AnalysisService.analyzeCandidate()`.

#### Task 4.2: AnalysisJob status + progress endpoint — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/analysis-job.entity.ts` (add `completedCount`, `failedCount`)
- Modify: `backend/src/analysis/analysis.service.ts` (orchestrate pass 2 via jobs)

**Interfaces:**
- Consumes: Candidate list from pass 1 (stored on AnalysisJob), `AnalysisQueue` from Task 4.1
- Produces: `POST /analysis/:jobId/run-pass-2` → enqueues one job per candidate, updates AnalysisJob status to `pass2_started`. `GET /analysis/:jobId` extended with `completedCount`, `failedCount`, `status`. Job completion handler updates `completedCount`/`failedCount`; when all done, sets status to `pass2_complete`.

#### Task 4.3: Frontend — pass 2 progress — ✅ Done

**Files:**
- Modify: `frontend/src/app/analysis/[jobId]/page.tsx`

**Interfaces:**
- Consumes: Extended `GET /analysis/:jobId` response with pass 2 progress
- Produces: Progress bar showing `completedCount / candidateCount` with status label. Auto-navigates to `/results/:jobId` when status reaches `pass2_complete`.

---

### Phase 5: Ranking Logic + Top-10 Results UI

> **Goal:** Combine pass 1 and pass 2 scores into a composite ranking, surface the top 10, and present them in a sortable/filterable results grid.

**Tasks:**

#### Task 5.1: ScoringService — composite ranking — ✅ Done

**Files:**
- Modify: `backend/src/scoring/scoring.service.ts`

**Interfaces:**
- Consumes: `RepoAnalysis` entities (pass 2 output) and `Repo` entities (pass 1 scores)
- Produces: `ScoringService.rank(analyses: RepoAnalysis[], repos: Repo[]) → RankedRepo[]` where `RankedRepo` has `{ repo, analysis, rank, heuristicsBreakdown, aiBreakdown, compositeScore }`. Composite score = weighted blend of pass 1 heuristic (30%) and pass 2 AI scores (70%).

#### Task 5.2: Results endpoint — ✅ Done

**Files:**
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.service.ts`

**Interfaces:**
- Produces: `GET /analysis/:jobId/results?sort=compositeScore&filter=all` → `{ top10: RankedRepo[], remaining: RankedRepo[], job: AnalysisJob }`. Returns full ranked list with top 10 separated out. Supports sort by: `compositeScore`, `complexityScore`, `resumeReadinessScore`, `name`. Filter by: `all`, `top10`.

#### Task 5.3: Frontend — results grid page — ✅ Done

**Files:**
- Modify: `frontend/src/app/results/[jobId]/page.tsx`
- Create: `frontend/src/app/results/[jobId]/results-client.tsx` (client component for interactivity)

**Interfaces:**
- Consumes: `GET /analysis/:jobId/results`
- Produces: Grid of repo cards showing name, summary (2-3 sentences), tech stack tags, score breakdown. Sort dropdown and filter toggle. "Pin to portfolio" button on each card (disabled until Phase 6). Cards show loading skeleton while fetching.

---

### Phase 6: Manual Override + Export

> **Goal:** User can pin any repo from the results (regardless of score) to their final 3-4 portfolio selection, with generated summaries and resume bullets, and export the result.

**Tasks:**

#### Task 6.1: Portfolio pinning backend — ✅ Done

**Files:**
- Modify: `backend/src/database/entities/repo-analysis.entity.ts` (add `pinned` boolean)
- Create: `backend/src/analysis/analysis.controller.ts` (add pin/toggle endpoint)

**Interfaces:**
- Produces: `PATCH /analysis/:jobId/pin/:repoAnalysisId` → toggles `pinned` on a repo analysis. `GET /analysis/:jobId/portfolio` → returns only pinned analyses (with summaries, resume bullets, scores). Enforces max 6 pinned repos.

#### Task 6.2: Frontend — portfolio selection page — ✅ Done

**Files:**
- Modify: `frontend/src/app/portfolio/page.tsx`
- Create: `frontend/src/app/portfolio/portfolio-client.tsx` (client component)

**Interfaces:**
- Consumes: `GET /analysis/:jobId/portfolio` (needs jobId from session or URL param)
- Produces: Shows pinned repos with their generated summary, tech tags, and draft resume bullet. "Remove" button to unpin. Counter showing "3 / 4 selected" with validation message.

#### Task 6.3: Export endpoint (Markdown) — ✅ Done

**Files:**
- Create: `backend/src/analysis/analysis.controller.ts` (add export endpoint)

**Interfaces:**
- Produces: `GET /analysis/:jobId/export?format=markdown` → returns a `text/markdown` document with each pinned repo as a section containing: repo name + link, summary, tech stack list, resume bullet, composite score. `format=json` returns same as raw JSON.

#### Task 6.4: Frontend — export button + layout polish — ✅ Done

**Files:**
- Modify: `frontend/src/app/portfolio/page.tsx`
- Modify: `frontend/src/app/layout.tsx` (add nav bar)

**Interfaces:**
- Produces: "Export as Markdown" button that downloads the exported file. Simple nav bar with app title linking to `/`.

---

### Post-Phase: Polish & Hardening

#### Task P.1: Error handling + loading states — ✅ Done

- ~~Wrap all backend controllers in try/catch with standardized error responses (`{ error: string, statusCode: number }`).~~ Implemented as a global `AllExceptionsFilter` (cleaner than per-controller try/catch).
- Frontend: loading skeletons (results grid), route `error.tsx` boundary, and a `ToastProvider`/`useToast` toast system wired into failure paths.

#### Task P.2: Validation + DTOs — ✅ Done

- `class-validator` decorators on DTOs; `ValidationPipe` in `main.ts` bootstrap.
- Env vars validated at startup via a `validateEnv` ConfigModule hook (fails fast on missing keys); `getOrThrow` used for critical reads.

#### Task P.3: Rate limit handling on GitHub API — ✅ Done

- `GithubService` routes Octokit calls through `withRateLimitRetry`, waiting for `x-ratelimit-reset` on 403/429 rate-limit responses (bounded).
- `RateLimitService.checkLimit()` exposed via `GET /github/rate-limit` so the UI can warn users before starting analysis.

#### Task P.4: Dockerize for deployment — ✅ Done

- `backend/Dockerfile` (multi-stage, prod deps only) and `frontend/Dockerfile` (Next standalone output), plus `.dockerignore` files.
- Production `docker-compose.prod.yml` (full stack with healthchecks) vs the dev `docker-compose.yml` (Postgres + Redis only).

---

## Dependency Graph

```
Phase 1 (Auth + Repos)
    │
    ▼
Phase 2 (Pass 1 Scoring)
    │
    ▼
Phase 3 (Pass 2 Single Repo)
    │
    ├──────────────────────┐
    ▼                      ▼
Phase 4 (BullMQ Async)    (Phase 3 must be done first)
    │
    ▼
Phase 5 (Ranking + Top-10 UI)
    │
    ▼
Phase 6 (Override + Export)
    │
    ▼
Post-Phase (Polish)
```

Phases 1–6 are strictly sequential. Post-phase tasks can be done in parallel or earlier when convenient.
