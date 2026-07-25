# Repository Cache and Applied Filters Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Load repository metadata from a durable per-user Postgres cache, refresh it from GitHub only when requested or stale, and make visible repository filtering match the exact cached selection submitted for analysis.

**Architecture:** `GithubService` owns cached reads, upstream pagination, refresh claims, and transactional reconciliation. `AnalysisService` reads the same available, user-scoped repository rows instead of refreshing GitHub. The frontend loads cached pages first, refreshes stale data in the background, and keeps draft filters separate from the filters applied to cards and analysis.

**Tech Stack:** NestJS 11, TypeORM/Postgres, Octokit, class-validator, Jest, Next.js 16, React 19, TypeScript, Vitest, React Testing Library.

## Global Constraints

- Postgres is the only repository metadata cache; do not add Redis or browser-storage caching.
- Cache freshness is exactly 15 minutes.
- A refresh claim is abandoned after exactly 5 minutes.
- GitHub refresh always fetches the complete accessible repository list; date and language filters never limit cache population.
- Repositories missing from a successful refresh are marked unavailable, not deleted, so historical analysis rows survive.
- Every repository cache query and mutation is scoped by authenticated application user ID.
- New analysis jobs may use stale cached data but require at least one successful repository sync.
- Starting analysis must not call GitHub's repository-list endpoint.
- Deep analysis may continue reading trees and source content from GitHub.
- **Apply filters** changes visible cards and statistics; **Analyze selected repos** submits only applied filters.
- Email delivery remains out of scope.

---

## File Structure

### Backend

- `backend/src/database/entities/github-connection.entity.ts` — repository sync timestamps.
- `backend/src/database/entities/repo.entity.ts` — per-user composite identity and availability flag.
- `backend/src/database/entities/analysis-job.entity.ts` — persisted oldest-push filter.
- `backend/src/database/entities/entities.spec.ts` — entity metadata regression tests.
- `backend/src/database/migrations/1785001000000-AddRepoCacheFields.ts` — schema and constraint migration.
- `backend/src/github/dto/list-repos-query.dto.ts` — validated cached-list pagination.
- `backend/src/github/github.service.ts` — cached reads, freshness calculation, refresh claim, upstream fetch, reconciliation.
- `backend/src/github/github.service.spec.ts` — service behavior and isolation tests.
- `backend/src/github/github.controller.ts` — cached GET and explicit refresh POST.
- `backend/src/github/github.controller.spec.ts` — controller delegation/authentication tests.
- `backend/src/analysis/analysis.service.ts` — cached repository selection and persisted filter snapshot.
- `backend/src/analysis/analysis.service.spec.ts` — cached-analysis tests.
- `backend/src/analysis/analysis.controller.ts` — start analysis without decrypting a token.
- `backend/src/analysis/analysis.controller.spec.ts` — start-analysis boundary test.

### Frontend

- `frontend/src/lib/api.ts` — cache state types, cached-list response, refresh request, and `selectedSince`.
- `frontend/src/lib/repo-filters.ts` — pure filter comparison, application, and refresh reconciliation helpers.
- `frontend/src/lib/repo-filters.test.ts` — pure filtering tests.
- `frontend/src/hooks/use-repository-cache.ts` — cached pagination, stale auto-refresh, explicit refresh, and non-blocking errors.
- `frontend/src/hooks/use-repository-cache.test.tsx` — hook lifecycle tests.
- `frontend/src/components/repositories-panel.tsx` — draft/applied form state, filtered statistics, and actions.
- `frontend/src/components/repositories-panel.test.tsx` — end-to-end component interaction tests.
- `frontend/src/components/language-filter.tsx` — language selection control only; no network behavior.
- `frontend/src/components/analysis-panel.tsx` — display the persisted oldest-push filter in history.
- `frontend/src/components/analysis-panel.test.tsx` — historical filter-label regression.
- `README.md` and `backend/README.md` — cache/refresh behavior and migration notes.

---

### Task 1: Persist Cache State, Availability, Per-User Identity, and Applied Date

**Files:**
- Modify: `backend/src/database/entities/github-connection.entity.ts`
- Modify: `backend/src/database/entities/repo.entity.ts`
- Modify: `backend/src/database/entities/analysis-job.entity.ts`
- Modify: `backend/src/database/entities/entities.spec.ts`
- Create: `backend/src/database/migrations/1785001000000-AddRepoCacheFields.ts`

**Interfaces:**
- Produces: `GithubConnection.lastRepoSyncAt: Date | null`
- Produces: `GithubConnection.repoSyncStartedAt: Date | null`
- Produces: `Repo.available: boolean`
- Produces: unique repository identity `(ownerId, githubId)`
- Produces: `AnalysisJob.selectedSince: string | null`

- [ ] **Step 1: Write failing entity metadata tests**

Add tests that inspect columns and indices:

```ts
import { getMetadataArgsStorage } from 'typeorm';
import { AnalysisJob } from './analysis-job.entity';
import { GithubConnection } from './github-connection.entity';
import { Repo } from './repo.entity';

function indexProperties(target: object): string[][] {
  return getMetadataArgsStorage()
    .indices.filter((index) => index.target === target)
    .map((index) => [...(index.columns as string[])]);
}

it('persists repository cache state', () => {
  expect(columnNames(GithubConnection)).toEqual(
    expect.arrayContaining(['lastRepoSyncAt', 'repoSyncStartedAt']),
  );
  expect(columnNames(Repo)).toContain('available');
});

it('uses a per-user GitHub repository identity', () => {
  expect(indexProperties(Repo)).toContainEqual(['ownerId', 'githubId']);
});

it('persists the applied oldest-push filter', () => {
  expect(columnNames(AnalysisJob)).toContain('selectedSince');
});
```

- [ ] **Step 2: Run the entity test and verify RED**

Run:

```bash
cd backend
pnpm exec jest src/database/entities/entities.spec.ts --runInBand
```

Expected: FAIL because the four new properties and composite index do not exist.

- [ ] **Step 3: Add entity fields and the composite index**

Use these declarations:

```ts
// github-connection.entity.ts
@Column({ type: 'timestamptz', nullable: true })
lastRepoSyncAt!: Date | null;

@Column({ type: 'timestamptz', nullable: true })
repoSyncStartedAt!: Date | null;
```

```ts
// repo.entity.ts
@Index('UQ_repos_owner_github', ['ownerId', 'githubId'], { unique: true })
@Entity('repos')
export class Repo {
  // ...
  @Column({ default: true })
  available!: boolean;
}
```

Remove `unique: true` from the `githubId` column.

```ts
// analysis-job.entity.ts
@Column({ type: 'date', nullable: true })
selectedSince!: string | null;
```

- [ ] **Step 4: Add the reversible migration**

Create `AddRepoCacheFields1785001000000` with these operations in `up()`:

```ts
await queryRunner.query(
  `ALTER TABLE "github_connections" ADD "lastRepoSyncAt" TIMESTAMP WITH TIME ZONE`,
);
await queryRunner.query(
  `ALTER TABLE "github_connections" ADD "repoSyncStartedAt" TIMESTAMP WITH TIME ZONE`,
);
await queryRunner.query(
  `ALTER TABLE "repos" ADD "available" boolean NOT NULL DEFAULT true`,
);
await queryRunner.query(
  `ALTER TABLE "analysis_jobs" ADD "selectedSince" date`,
);
await queryRunner.query(
  `ALTER TABLE "repos" DROP CONSTRAINT "UQ_e3631e63b7f42e4b5b7d02a1914"`,
);
await queryRunner.query(
  `ALTER TABLE "repos" ADD CONSTRAINT "UQ_repos_owner_github" UNIQUE ("ownerId", "githubId")`,
);
```

In `down()`, drop `UQ_repos_owner_github`, restore the original unique
constraint on `githubId`, then drop `selectedSince`, `available`,
`repoSyncStartedAt`, and `lastRepoSyncAt` in reverse order. The down migration
may fail if two users now cache the same GitHub repository; document that
operational limitation in a code comment instead of deleting user data.

- [ ] **Step 5: Run focused tests and build**

Run:

```bash
cd backend
pnpm exec jest src/database/entities/entities.spec.ts --runInBand
pnpm build
```

Expected: entity tests PASS and Nest build exits 0.

- [ ] **Step 6: Commit**

```bash
git add backend/src/database/entities backend/src/database/migrations/1785001000000-AddRepoCacheFields.ts
git commit -m "feat(db): add per-user repository cache state"
```

---

### Task 2: Serve User-Scoped Cached Repository Pages

**Files:**
- Create: `backend/src/github/dto/list-repos-query.dto.ts`
- Modify: `backend/src/github/github.service.ts`
- Modify: `backend/src/github/github.service.spec.ts`
- Modify: `backend/src/github/github.controller.ts`
- Modify: `backend/src/github/github.controller.spec.ts`

**Interfaces:**
- Produces:

```ts
export interface RepoCacheState {
  lastSyncedAt: string | null;
  stale: boolean;
  refreshing: boolean;
}

export interface CachedReposResponse {
  repos: Repo[];
  hasMore: boolean;
  sync: RepoCacheState;
}
```

- Produces: `GithubService.listCachedRepos(userId: string, page: number, perPage: number): Promise<CachedReposResponse>`

- [ ] **Step 1: Write failing cached-read service tests**

Add cases that arrange `repoRepo.findAndCount` and `connectionRepo.findOne`,
then assert:

```ts
const result = await service.listCachedRepos('user-1', 2, 25);

expect(mockRepo.findAndCount).toHaveBeenCalledWith({
  where: { ownerId: 'user-1', available: true },
  order: { pushedAt: 'DESC', githubId: 'DESC' },
  skip: 25,
  take: 25,
});
expect(result).toEqual({
  repos: cachedRepos,
  hasMore: true,
  sync: {
    lastSyncedAt: syncedAt.toISOString(),
    stale: false,
    refreshing: false,
  },
});
expect(mockRequest).not.toHaveBeenCalled();
```

Use `jest.useFakeTimers().setSystemTime(...)` for fresh, stale, missing-sync,
and live-refresh cases. Assert `hasMore` is `page * perPage < total`.

- [ ] **Step 2: Verify service tests fail**

Run:

```bash
cd backend
pnpm exec jest src/github/github.service.spec.ts --runInBand
```

Expected: FAIL because `listCachedRepos` and connection repository mocks are missing.

- [ ] **Step 3: Implement cached reads and freshness calculation**

Add:

```ts
const REPO_CACHE_TTL_MS = 15 * 60 * 1000;
const REPO_REFRESH_CLAIM_TTL_MS = 5 * 60 * 1000;

private cacheState(connection: GithubConnection): RepoCacheState {
  const now = Date.now();
  const lastSyncedAt = connection.lastRepoSyncAt;
  const refreshStartedAt = connection.repoSyncStartedAt;
  return {
    lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
    stale:
      lastSyncedAt === null ||
      now - lastSyncedAt.getTime() >= REPO_CACHE_TTL_MS,
    refreshing:
      refreshStartedAt !== null &&
      now - refreshStartedAt.getTime() < REPO_REFRESH_CLAIM_TTL_MS,
  };
}

async listCachedRepos(
  userId: string,
  page: number,
  perPage: number,
): Promise<CachedReposResponse> {
  const connection = await this.connectionRepo.findOne({ where: { userId } });
  if (!connection) throw new NotFoundException('No GitHub connection found');

  const [repos, total] = await this.repoRepo.findAndCount({
    where: { ownerId: userId, available: true },
    order: { pushedAt: 'DESC', githubId: 'DESC' },
    skip: (page - 1) * perPage,
    take: perPage,
  });
  return {
    repos,
    hasMore: page * perPage < total,
    sync: this.cacheState(connection),
  };
}
```

Inject `Repository<GithubConnection>` into `GithubService`.

- [ ] **Step 4: Add validated pagination DTO**

```ts
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class ListReposQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  perPage = 100;
}
```

Change `GET /github/repos` to:

```ts
async listRepos(
  @Req() req: AuthenticatedRequest,
  @Query() query: ListReposQueryDto,
) {
  return this.githubService.listCachedRepos(
    req.user.sub,
    query.page,
    query.perPage,
  );
}
```

Do not decrypt a token in this endpoint.

- [ ] **Step 5: Add controller tests**

Mock `listCachedRepos`, invoke `controller.listRepos(request, { page: 2,
perPage: 25 })`, and assert user ID plus validated pagination are delegated.
Also assert `authService.decryptToken` is not called.

- [ ] **Step 6: Run focused tests**

Run:

```bash
cd backend
pnpm exec jest src/github/github.service.spec.ts src/github/github.controller.spec.ts --runInBand
```

Expected: both suites PASS.

- [ ] **Step 7: Commit**

```bash
git add backend/src/github
git commit -m "feat(github): serve repositories from durable cache"
```

---

### Task 3: Refresh and Reconcile the Repository Cache

**Files:**
- Modify: `backend/src/github/github.service.ts`
- Modify: `backend/src/github/github.service.spec.ts`
- Modify: `backend/src/github/github.controller.ts`
- Modify: `backend/src/github/github.controller.spec.ts`

**Interfaces:**
- Consumes: `Repo.available`, `GithubConnection.lastRepoSyncAt`, and `repoSyncStartedAt`
- Produces:

```ts
export interface RepoRefreshResult {
  count: number;
  lastSyncedAt: string;
}

GithubService.refreshRepoCache(
  userId: string,
  accessToken: string,
): Promise<RepoRefreshResult>
```

- [ ] **Step 1: Write failing refresh claim tests**

Test that the service calls:

```ts
expect(mockConnectionRepo.update).toHaveBeenCalledWith(
  [
    { userId: 'user-1', repoSyncStartedAt: IsNull() },
    { userId: 'user-1', repoSyncStartedAt: LessThan(claimCutoff) },
  ],
  { repoSyncStartedAt: now },
);
```

Return `{ affected: 0 }` and assert `refreshRepoCache` rejects with
`ConflictException('Repository refresh already in progress')` before Octokit
is called.

- [ ] **Step 2: Verify claim test fails**

Run:

```bash
cd backend
pnpm exec jest src/github/github.service.spec.ts --runInBand
```

Expected: FAIL because `refreshRepoCache` does not exist.

- [ ] **Step 3: Implement the atomic refresh claim**

Use one atomic TypeORM update with the two OR conditions above. Capture `now`
once and use `new Date(now.getTime() - REPO_REFRESH_CLAIM_TTL_MS)` as the
cutoff. Throw `ConflictException` when `affected !== 1`.

Always clear `repoSyncStartedAt` in a `catch` block before rethrowing an
upstream or transaction error.

- [ ] **Step 4: Write failing complete-pagination and reconciliation tests**

Mock two GitHub pages (100 plus 1 repositories). Assert the transaction manager
receives:

```ts
expect(manager.update).toHaveBeenCalledWith(
  Repo,
  { ownerId: 'user-1' },
  { available: false },
);
expect(manager.upsert).toHaveBeenCalledWith(
  Repo,
  expect.arrayContaining([
    expect.objectContaining({
      ownerId: 'user-1',
      githubId: 1,
      available: true,
      private: true,
    }),
  ]),
  { conflictPaths: ['ownerId', 'githubId'] },
);
expect(manager.update).toHaveBeenCalledWith(
  GithubConnection,
  { userId: 'user-1' },
  {
    lastRepoSyncAt: expect.any(Date),
    repoSyncStartedAt: null,
  },
);
```

Add separate tests proving:

- an empty successful result marks the user's rows unavailable and completes;
- an upstream error never calls the transaction manager and clears only the
  refresh claim;
- every cache mutation includes `ownerId: 'user-1'`.

- [ ] **Step 5: Implement full upstream fetch and transactional reconciliation**

Extract:

```ts
private async fetchAllRepos(accessToken: string): Promise<Partial<Repo>[]> {
  const repos: Partial<Repo>[] = [];
  for (let page = 1; ; page += 1) {
    const result = await this.listReposFromGithub(accessToken, {
      page,
      perPage: 100,
    });
    repos.push(...result.repos);
    if (!result.hasMore) return repos;
  }
}
```

Rename the current Octokit-backed `listRepos` to `listReposFromGithub` so it
cannot be confused with cached reads. Remove the `since` option from upstream
cache population.

Reconcile with:

```ts
await this.repoRepo.manager.transaction(async (manager) => {
  await manager.update(Repo, { ownerId: userId }, { available: false });
  if (upstreamRepos.length > 0) {
    await manager.upsert(
      Repo,
      upstreamRepos.map((repo) => ({
        ...repo,
        ownerId: userId,
        available: true,
      })),
      { conflictPaths: ['ownerId', 'githubId'] },
    );
  }
  await manager.update(
    GithubConnection,
    { userId },
    { lastRepoSyncAt: completedAt, repoSyncStartedAt: null },
  );
});
```

- [ ] **Step 6: Add the refresh endpoint**

Add:

```ts
@Post('repos/refresh')
@UseGuards(AuthGuard)
async refreshRepos(@Req() req: AuthenticatedRequest) {
  const connection = await this.resolveConnection(req);
  const accessToken = this.authService.decryptToken(
    connection.encryptedAccessToken,
  );
  return this.githubService.refreshRepoCache(req.user.sub, accessToken);
}
```

Test delegation, token secrecy, and `ConflictException` propagation.

- [ ] **Step 7: Run focused tests**

Run:

```bash
cd backend
pnpm exec jest src/github/github.service.spec.ts src/github/github.controller.spec.ts --runInBand
```

Expected: PASS, including pagination, empty sync, failure preservation, and
concurrency cases.

- [ ] **Step 8: Commit**

```bash
git add backend/src/github
git commit -m "feat(github): refresh and reconcile repository cache"
```

---

### Task 4: Start Analysis from the Applied Cached Snapshot

**Files:**
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.controller.spec.ts`

**Interfaces:**
- Consumes:

```ts
AnalysisService.startAnalysis(
  userId: string,
  languages: Array<string | null>,
  since?: string,
): Promise<{ jobId: string; candidateCount: number }>
```

- Produces: jobs with `selectedLanguages` and `selectedSince`
- Produces: job/history/export responses containing `selectedSince`

- [ ] **Step 1: Replace refresh-based tests with failing cached-query tests**

Arrange a successful connection sync and mock the repository query builder.
Assert:

```ts
expect(mockGithubService.fetchAndUpsertRepos).not.toHaveBeenCalled();
expect(mockRepoQueryBuilder.where).toHaveBeenCalledWith(
  'repo.ownerId = :userId',
  { userId: 'user-1' },
);
expect(mockRepoQueryBuilder.andWhere).toHaveBeenCalledWith(
  'repo.available = true',
);
expect(savedJob).toMatchObject({
  selectedLanguages: ['TypeScript', null],
  selectedSince: '2026-01-01',
  totalRepos: 2,
});
```

Add cases for known-only languages, Unknown-only (`repo.language IS NULL`),
mixed known/Unknown using `Brackets`, and `repo.pushedAt >= :since`.

- [ ] **Step 2: Add failing no-sync and stale-sync tests**

Assert missing `lastRepoSyncAt` rejects with:

```text
Refresh repositories before starting analysis
```

Assert a timestamp older than 15 minutes still permits analysis.

- [ ] **Step 3: Verify analysis tests fail**

Run:

```bash
cd backend
pnpm exec jest src/analysis/analysis.service.spec.ts --runInBand
```

Expected: FAIL because start analysis still refreshes GitHub and does not save
`selectedSince`.

- [ ] **Step 4: Implement the cached repository query**

Change `startAnalysis` to accept `userId` instead of `User` and `accessToken`.
Require a connection with non-null `lastRepoSyncAt`, then build:

```ts
const knownLanguages = languages.filter(
  (language): language is string => language !== null,
);
const includesUnknown = languages.includes(null);

const query = this.repoRepo
  .createQueryBuilder('repo')
  .where('repo.ownerId = :userId', { userId })
  .andWhere('repo.available = true');

if (since) {
  query.andWhere('repo.pushedAt >= :since', { since });
}
query.andWhere(
  new Brackets((languageQuery) => {
    if (knownLanguages.length > 0) {
      languageQuery.where('repo.language IN (:...languages)', {
        languages: knownLanguages,
      });
    }
    if (includesUnknown) {
      const method = knownLanguages.length > 0 ? 'orWhere' : 'where';
      languageQuery[method]('repo.language IS NULL');
    }
  }),
);
const repos = await query.getMany();
```

Create the job with `userId`, `selectedLanguages`, and
`selectedSince: since ?? null`. Preserve the existing heuristic scoring and
queue flow.

- [ ] **Step 5: Simplify the controller boundary**

The start endpoint should load the user only to verify ownership, then call:

```ts
return this.analysisService.startAnalysis(
  user.id,
  body.languages,
  body.since,
);
```

Remove token decryption and the GitHub connection repository from
`AnalysisController`; `AnalysisService` owns the successful-sync check.

- [ ] **Step 6: Expose `selectedSince` in history and exports**

Add `selectedSince: job.selectedSince ?? null` to job-list and export view
objects. Add this Markdown metadata line:

```ts
`- **Oldest push date:** ${exportView.job.selectedSince ?? 'Not restricted'}`,
```

Update JSON export tests to assert `job.selectedSince`.

- [ ] **Step 7: Run focused analysis tests**

Run:

```bash
cd backend
pnpm exec jest src/analysis/analysis.service.spec.ts src/analysis/analysis.controller.spec.ts --runInBand
```

Expected: PASS and no repository-list GitHub mock is called.

- [ ] **Step 8: Commit**

```bash
git add backend/src/analysis
git commit -m "feat(analysis): use applied cached repository snapshot"
```

---

### Task 5: Add the Frontend Repository Cache Client and Hook

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/hooks/use-repository-cache.ts`
- Create: `frontend/src/hooks/use-repository-cache.test.tsx`

**Interfaces:**
- Produces:

```ts
export interface RepoCacheState {
  lastSyncedAt: string | null;
  stale: boolean;
  refreshing: boolean;
}

export interface ListReposResponse {
  repos: Repo[];
  hasMore: boolean;
  sync: RepoCacheState;
}

export interface RepoRefreshResponse {
  count: number;
  lastSyncedAt: string;
}

export async function refreshRepos(): Promise<RepoRefreshResponse>
```

- Produces:

```ts
interface RepositoryCacheView {
  repos: Repo[];
  sync: RepoCacheState | null;
  loading: boolean;
  refreshing: boolean;
  blockingError: string | null;
  refreshError: string | null;
  refresh: () => Promise<void>;
}
```

- [ ] **Step 1: Add API types and a failing API expectation**

Extend `ListReposResponse` with `sync`, remove the `since` parameter from
`listRepos`, and add:

```ts
export async function refreshRepos(): Promise<RepoRefreshResponse> {
  return apiFetch<RepoRefreshResponse>('/github/repos/refresh', {
    method: 'POST',
  });
}
```

Update existing API consumers/tests so cached reads call
`listRepos(page, 100)`.

- [ ] **Step 2: Write failing hook tests**

With `renderHook`, mock two cached pages and assert they are combined before
refresh. Add tests for:

```ts
it('does not refresh a fresh cache');
it('refreshes stale cache once and reloads cached pages');
it('refreshes when no successful sync exists');
it('preserves cached repos and exposes a non-blocking refresh error');
it('explicit refresh reloads even when the cache is fresh');
```

For stale cache, resolve the first cached read before leaving the refresh
promise pending and assert cached repositories are already available.

- [ ] **Step 3: Verify hook tests fail**

Run:

```bash
cd frontend
pnpm exec vitest run src/hooks/use-repository-cache.test.tsx
```

Expected: FAIL because the hook does not exist.

- [ ] **Step 4: Implement cached pagination**

Add an internal function:

```ts
async function loadEveryCachedRepo(): Promise<{
  repos: Repo[];
  sync: RepoCacheState;
}> {
  const repos: Repo[] = [];
  let page = 1;
  let sync: RepoCacheState | null = null;
  while (true) {
    const result = await listRepos(page, 100);
    repos.push(...result.repos);
    sync ??= result.sync;
    if (!result.hasMore) return { repos, sync };
    page += 1;
  }
}
```

- [ ] **Step 5: Implement the hook**

Use stable `useCallback` loaders and a `useRef<string | null>` automatic-refresh
key derived from `lastSyncedAt ?? 'never'`. Initial load sets cached repos
before checking `sync.stale`. `refresh()` calls the POST endpoint, reloads all
cached pages, and retains existing repos when either call fails.

Expose a blocking error only when there are no cached rows. Put refresh
failures in `refreshError`.

- [ ] **Step 6: Run hook tests and lint**

Run:

```bash
cd frontend
pnpm exec vitest run src/hooks/use-repository-cache.test.tsx
pnpm lint
```

Expected: hook tests PASS and lint exits 0 with no effect dependency warnings.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/hooks
git commit -m "feat(frontend): load and refresh repository cache"
```

---

### Task 6: Apply Draft Filters to Cards, Statistics, and Analysis

**Files:**
- Create: `frontend/src/lib/repo-filters.ts`
- Create: `frontend/src/lib/repo-filters.test.ts`
- Modify: `frontend/src/components/repositories-panel.tsx`
- Modify: `frontend/src/components/repositories-panel.test.tsx`
- Modify: `frontend/src/components/analysis-panel.tsx`
- Modify: `frontend/src/components/analysis-panel.test.tsx`

**Interfaces:**
- Produces:

```ts
export interface RepoFilterState {
  languages: Set<LanguageFilter>;
  since: string;
}

export function filterRepos(
  repos: Repo[],
  filters: RepoFilterState,
): Repo[];

export function filtersEqual(
  left: RepoFilterState,
  right: RepoFilterState,
): boolean;

export function reconcileLanguages(
  previous: Set<LanguageFilter>,
  previousAvailable: LanguageFilter[],
  nextAvailable: LanguageFilter[],
): { selected: Set<LanguageFilter>; removed: LanguageFilter[] };
```

- [ ] **Step 1: Write failing pure filter tests**

Cover exact language matching, Unknown (`null`), inclusive oldest-push date,
missing `pushedAt`, set-order-independent equality, custom-selection
preservation, removed languages, and the all-languages behavior for newly
discovered languages.

Example:

```ts
expect(
  filterRepos(repos, {
    languages: new Set(['TypeScript', null]),
    since: '2026-01-01',
  }).map((repo) => repo.githubId),
).toEqual([1, 3]);
```

- [ ] **Step 2: Verify pure tests fail**

Run:

```bash
cd frontend
pnpm exec vitest run src/lib/repo-filters.test.ts
```

Expected: FAIL because the module does not exist.

- [ ] **Step 3: Implement pure filter helpers**

Date filtering must compare timestamps against local-independent midnight UTC:

```ts
const sinceTime = filters.since
  ? new Date(`${filters.since}T00:00:00.000Z`).getTime()
  : null;

return repos.filter((repo) => {
  if (!filters.languages.has(repo.language)) return false;
  if (sinceTime === null) return true;
  return repo.pushedAt !== null && new Date(repo.pushedAt).getTime() >= sinceTime;
});
```

`filtersEqual` compares the date, set sizes, and every language membership.
`reconcileLanguages` selects every new language only when the previous set
contained every previous available language.

- [ ] **Step 4: Write failing Repositories panel interaction tests**

Replace the old direct-list mocks with `useRepositoryCache` mocks. Assert:

1. Changing a language does not change cards before Apply.
2. **Analyze selected repos** is disabled and "Unapplied changes" is visible.
3. Submitting the filter form updates cards and statistics.
4. Analysis sends exactly applied `languages` and `since`.
5. Empty applied selection shows zero matches and disables analysis.
6. **Refresh from GitHub** calls the hook refresh action.
7. A stale label and non-blocking refresh error preserve cards.

- [ ] **Step 5: Verify component tests fail**

Run:

```bash
cd frontend
pnpm exec vitest run src/components/repositories-panel.test.tsx
```

Expected: FAIL because the page still resets selections and the old Filter
button refetches GitHub.

- [ ] **Step 6: Refactor the panel to draft and applied filters**

Replace direct `listRepos` effects with `useRepositoryCache()`. Maintain:

```ts
const [draftFilters, setDraftFilters] = useState<RepoFilterState>(initial);
const [appliedFilters, setAppliedFilters] =
  useState<RepoFilterState>(initial);
const dirty = !filtersEqual(draftFilters, appliedFilters);
const visibleRepos = filterRepos(repos, appliedFilters);
```

Wrap language/date controls in:

```tsx
<form
  onSubmit={(event) => {
    event.preventDefault();
    setAppliedFilters({
      languages: new Set(draftFilters.languages),
      since: draftFilters.since,
    });
  }}
>
  <LanguageFilter
    languages={availableLanguages}
    selected={draftFilters.languages}
    onChange={(languages) =>
      setDraftFilters((current) => ({ ...current, languages }))
    }
  />
  <input
    type="date"
    value={draftFilters.since}
    onChange={(event) =>
      setDraftFilters((current) => ({
        ...current,
        since: event.target.value,
      }))
    }
  />
  <button type="submit">Apply filters</button>
</form>
```

Render cards and all four statistics from `visibleRepos`. Change the primary
action text to **Analyze selected repos** and disable it when `dirty`,
`visibleRepos.length === 0`, or analysis is starting. Submit
`appliedFilters`, never draft state.

Add **Refresh from GitHub**, last-sync/stale text, and a non-blocking warning
for `refreshError`.

- [ ] **Step 7: Reconcile language filters after refresh**

Track the previous available language list in a ref. When repository cache data
changes, call `reconcileLanguages` independently for draft and applied state.
Notify once when `removed.length > 0`. Do not reset every selection to all.

- [ ] **Step 8: Show `selectedSince` in analysis history**

Add `selectedSince: string | null` to frontend `AnalysisJob` and `JobListItem`.
Render `Since YYYY-MM-DD` beside historical language filters when present.
Update all job fixtures and assert the label in `analysis-panel.test.tsx`.

- [ ] **Step 9: Run focused frontend tests**

Run:

```bash
cd frontend
pnpm exec vitest run src/lib/repo-filters.test.ts src/hooks/use-repository-cache.test.tsx src/components/repositories-panel.test.tsx src/components/analysis-panel.test.tsx
pnpm lint
```

Expected: all focused tests PASS and lint exits 0.

- [ ] **Step 10: Commit**

```bash
git add frontend/src/lib frontend/src/components
git commit -m "fix(frontend): apply repository filters before analysis"
```

---

### Task 7: Apply Migration, Document Behavior, and Verify the Complete Feature

**Files:**
- Modify: `README.md`
- Modify: `backend/README.md`
- Verify: all backend/frontend files changed in Tasks 1–6

**Interfaces:**
- Consumes: migration `AddRepoCacheFields1785001000000`
- Produces: documented cache freshness, refresh behavior, and applied-filter workflow

- [ ] **Step 1: Update documentation**

Document:

```text
- Repository metadata is cached per user in Postgres.
- Cached data is fresh for 15 minutes.
- Stale data renders immediately and refreshes in the background.
- “Refresh from GitHub” forces a complete metadata reconciliation.
- Missing repositories become unavailable but historical analyses remain.
- “Apply filters” updates visible cards; “Analyze selected repos” uses that
  applied snapshot without another repository-list request.
```

Keep the existing GitHub App installation requirements and export
documentation.

- [ ] **Step 2: Apply the migration to the development database**

Run:

```bash
cd backend
pnpm migration:run
```

Expected: `AddRepoCacheFields1785001000000` executes successfully.

- [ ] **Step 3: Run the complete backend verification**

Run:

```bash
cd backend
pnpm exec jest --runInBand
pnpm exec eslint "{src,apps,libs,test}/**/*.ts"
pnpm build
```

Expected: every Jest suite passes, ESLint reports zero errors, and Nest build
exits 0.

- [ ] **Step 4: Run the complete frontend verification**

Run:

```bash
cd frontend
pnpm test:run
pnpm lint
pnpm build
```

Expected: every Vitest file passes, ESLint reports zero errors, and Next.js
production build completes.

- [ ] **Step 5: Verify repository hygiene**

Run:

```bash
git diff --check
git status --short
```

Expected: no whitespace errors and only the intended documentation changes are
uncommitted.

- [ ] **Step 6: Commit documentation**

```bash
git add README.md backend/README.md
git commit -m "docs: explain repository cache and applied filters"
```
