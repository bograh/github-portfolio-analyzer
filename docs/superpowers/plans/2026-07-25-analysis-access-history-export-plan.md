# Analysis Access, Filtering, History, and Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Retrieve every GitHub repository permitted by the user's app installation, filter new analyses by selected languages, restore durable historical results, repair Analysis/Results behavior, and export complete runs as Markdown or JSON.

**Architecture:** Extend the existing `Repo` and `AnalysisJob` records, keep `RepoAnalysis` as the durable result, and enforce run ownership in one service lookup. The dashboard restores one shared selected-job ID from persisted history; panels receive that ID and navigate explicitly. Export reuses persisted ranking data and never includes raw AI responses.

**Tech Stack:** NestJS 11, TypeORM/Postgres, Octokit, class-validator, Jest, Next.js 16 App Router, React 19, Tailwind CSS 4, Vitest, React Testing Library.

## Global Constraints

- Email delivery is out of scope.
- Language filtering is multi-select and every discovered language is selected initially.
- `null` represents repositories whose GitHub primary language is unknown.
- Existing jobs remain readable; an empty historical `selectedLanguages` array means the filter was not recorded.
- Every job-specific HTTP operation must scope the job to the authenticated user.
- Complete exports contain every persisted analysis in the selected run, not only pinned repositories.
- `rawAiResponse` must never be included in an export.
- Preserve unrelated worktree changes.

---

## File Structure

### Backend

- `backend/src/database/entities/repo.entity.ts` — persist GitHub visibility.
- `backend/src/database/entities/analysis-job.entity.ts` — persist run language filters.
- `backend/src/database/migrations/1785000000000-AddAnalysisAccessFields.ts` — backward-compatible schema migration.
- `backend/src/analysis/dto/start-analysis.dto.ts` — validate start date and `(string | null)[]` language filters.
- `backend/src/analysis/dto/language-filter.validator.ts` — element-level language validation.
- `backend/src/github/github.service.ts` — explicit all-repository listing, pagination, visibility mapping, and installation diagnostics.
- `backend/src/github/github.controller.ts` — authenticated repository and access-status endpoints.
- `backend/src/analysis/analysis.service.ts` — filtered run creation, ownership enforcement, history metadata, and complete export.
- `backend/src/analysis/analysis.controller.ts` — body DTOs and user-scoped service calls.
- `backend/src/github/github.service.spec.ts` — repository/access behavior.
- `backend/src/analysis/analysis.service.spec.ts` — filtering, ownership, history, and export behavior.
- `backend/src/analysis/analysis.controller.spec.ts` — authenticated controller argument propagation.

### Frontend

- `frontend/vitest.config.mts` — jsdom test configuration.
- `frontend/src/test/setup.ts` — DOM matcher setup and cleanup.
- `frontend/src/lib/api.ts` — access, filters, history, and complete-export contracts.
- `frontend/src/lib/job-selection.ts` — pure latest-job restoration policy.
- `frontend/src/app/page.tsx` — shared history restoration and explicit panel navigation.
- `frontend/src/components/language-filter.tsx` — accessible multi-select language control.
- `frontend/src/components/repositories-panel.tsx` — repository access notice and selected-language submission.
- `frontend/src/components/repo-card.tsx` — public/private badge.
- `frontend/src/components/analysis-panel.tsx` — stable loading/polling and always-visible history.
- `frontend/src/components/results-panel.tsx` — durable historical results and complete-export actions.
- `frontend/src/components/portfolio-panel.tsx` — retain portfolio-only export wording or remove duplicate complete-export affordances.
- `frontend/src/lib/job-selection.test.ts` — restoration policy.
- `frontend/src/components/language-filter.test.tsx` — selection interactions.
- `frontend/src/components/repositories-panel.test.tsx` — filter submission/access guidance.
- `frontend/src/components/analysis-panel.test.tsx` — history and completed-run navigation.
- `frontend/src/components/results-panel.test.tsx` — historical result loading and exports.

---

### Task 1: Persist Repository Visibility and Run Filters

**Files:**
- Modify: `backend/src/database/entities/repo.entity.ts`
- Modify: `backend/src/database/entities/analysis-job.entity.ts`
- Create: `backend/src/database/migrations/1785000000000-AddAnalysisAccessFields.ts`
- Create: `backend/src/database/entities/entities.spec.ts`

**Interfaces:**
- Produces: `Repo.private: boolean`
- Produces: `AnalysisJob.selectedLanguages: Array<string | null>`

- [ ] **Step 1: Add an entity-metadata test that fails before the fields exist**

```ts
import { getMetadataArgsStorage } from 'typeorm';
import { Repo } from './repo.entity';
import { AnalysisJob } from './analysis-job.entity';

function columnNames(target: Function): string[] {
  return getMetadataArgsStorage()
    .columns
    .filter((column) => column.target === target)
    .map((column) => column.propertyName);
}

describe('analysis persistence entities', () => {
  it('persists repository visibility', () => {
    expect(columnNames(Repo)).toContain('private');
  });

  it('persists selected analysis languages', () => {
    expect(columnNames(AnalysisJob)).toContain('selectedLanguages');
  });
});
```

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
cd backend
pnpm exec jest src/database/entities/entities.spec.ts --runInBand
```

Expected: both assertions fail because the columns are absent.

- [ ] **Step 3: Add the entity columns**

In `Repo`:

```ts
@Column({ default: false })
private!: boolean;
```

In `AnalysisJob`:

```ts
@Column({ type: 'simple-json', default: '[]' })
selectedLanguages!: Array<string | null>;
```

- [ ] **Step 4: Add the reversible migration**

```ts
import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAnalysisAccessFields1785000000000
  implements MigrationInterface
{
  name = 'AddAnalysisAccessFields1785000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "repos" ADD "private" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" ADD "selectedLanguages" text NOT NULL DEFAULT '[]'`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "analysis_jobs" DROP COLUMN "selectedLanguages"`,
    );
    await queryRunner.query(`ALTER TABLE "repos" DROP COLUMN "private"`);
  }
}
```

- [ ] **Step 5: Build the backend**

Run: `cd backend && pnpm build`

Expected: exit code 0.

- [ ] **Step 6: Commit**

```bash
git add backend/src/database/entities backend/src/database/migrations
git commit -m "feat(db): persist repo visibility and analysis filters"
```

---

### Task 2: Retrieve Private Repositories and Diagnose Installation Scope

**Files:**
- Modify: `backend/src/github/github.service.ts`
- Modify: `backend/src/github/github.controller.ts`
- Modify: `backend/src/github/github.service.spec.ts`
- Create: `backend/src/github/github.controller.spec.ts`

**Interfaces:**
- Produces: `InstallationAccess = { selection: 'all' | 'selected' | 'missing'; installationUrl: string | null }`
- Produces: `GithubService.getInstallationAccess(accessToken: string): Promise<InstallationAccess>`
- Produces: `GET /github/access`
- Changes: `listRepos()` returns `Repo.private` and uses explicit visibility/affiliation.

- [ ] **Step 1: Write failing service tests**

Add tests that assert:

```ts
expect(mockRequest).toHaveBeenCalledWith('GET /user/repos', {
  per_page: 100,
  page: 1,
  sort: 'pushed',
  direction: 'desc',
  visibility: 'all',
  affiliation: 'owner,collaborator,organization_member',
});
expect(result.repos[0].private).toBe(true);
```

Add a two-page test where page 1 has 100 items and page 2 has one item, then
assert `fetchAndUpsertRepos()` saves 101 items. Add installation tests for:

```ts
mockRequest.mockResolvedValueOnce({
  data: { installations: [{ repository_selection: 'selected' }] },
});
await expect(service.getInstallationAccess('token')).resolves.toEqual({
  selection: 'selected',
  installationUrl: 'https://github.com/apps/example/installations/new',
});
```

Also test `installations: []` returns `missing`, and any installation with
`repository_selection: 'all'` returns `all`.

- [ ] **Step 2: Run the service test and verify RED**

Run: `cd backend && pnpm exec jest src/github/github.service.spec.ts --runInBand`

Expected: explicit request, private mapping, pagination, and access method tests fail.

- [ ] **Step 3: Implement explicit listing and correct pagination**

Add the request fields shown above, map `private: repo.private`, and change
`fetchAndUpsertRepos()` to use the returned `hasMore` flag instead of comparing
the filtered array length with `perPage`:

```ts
const { repos, hasMore } = await this.listRepos(accessToken, {
  page,
  perPage,
  since,
});
// save repos
if (!hasMore) break;
page += 1;
```

This prevents a `since` filter from prematurely ending pagination.

- [ ] **Step 4: Implement installation access diagnostics**

Inject `ConfigService` and add:

```ts
export interface InstallationAccess {
  selection: 'all' | 'selected' | 'missing';
  installationUrl: string | null;
}

async getInstallationAccess(accessToken: string): Promise<InstallationAccess> {
  const octokit = new Octokit({ auth: accessToken });
  const response = await this.withRateLimitRetry(() =>
    octokit.request('GET /user/installations', { per_page: 100 }),
  );
  const selections = response.data.installations.map(
    (installation) => installation.repository_selection,
  );
  return {
    selection: selections.includes('all')
      ? 'all'
      : selections.length > 0
        ? 'selected'
        : 'missing',
    installationUrl:
      this.config.get<string>('GITHUB_APP_INSTALL_URL') ?? null,
  };
}
```

The install URL remains optional so existing environments still boot.

- [ ] **Step 5: Add and test the authenticated access endpoint**

Add `GET /github/access`, reuse `resolveAccessToken()`, and return
`githubService.getInstallationAccess(token)`. The controller test must assert
the decrypted token is used and no token appears in the response.

- [ ] **Step 6: Run focused GitHub tests**

Run:

```bash
cd backend
pnpm exec jest src/github --runInBand
```

Expected: all GitHub suites pass.

- [ ] **Step 7: Commit**

```bash
git add backend/src/github
git commit -m "feat(github): retrieve all accessible repositories"
```

---

### Task 3: Validate and Apply Multi-language Analysis Filters

**Files:**
- Create: `backend/src/analysis/dto/language-filter.validator.ts`
- Create: `backend/src/analysis/dto/start-analysis.dto.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Create: `backend/src/analysis/analysis.controller.spec.ts`

**Interfaces:**
- Produces: `StartAnalysisDto { since?: string; languages: Array<string | null> }`
- Changes: `AnalysisService.startAnalysis(user, token, languages, since?)`
- Produces: `POST /analysis/start` JSON body.

- [ ] **Step 1: Write failing DTO and service tests**

Use `class-validator`'s `validate()` to prove these inputs:

```ts
['TypeScript', null] // valid
[]                   // invalid
['', 'Go']           // invalid
['Go', 'Go']         // invalid
[42]                 // invalid
```

Add service tests proving `['TypeScript', null]` includes TypeScript and null
language repos but excludes Go, and that a no-match filter throws
`BadRequestException` before pass 2.

- [ ] **Step 2: Run focused tests and verify RED**

Run:

```bash
cd backend
pnpm exec jest src/analysis/analysis.service.spec.ts src/analysis/analysis.controller.spec.ts --runInBand
```

Expected: missing DTO, old method signature, and missing filtering failures.

- [ ] **Step 3: Implement the custom array validator**

```ts
@ValidatorConstraint({ name: 'languageFilterArray' })
export class LanguageFilterArrayConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (!Array.isArray(value) || value.length === 0) return false;
    if (!value.every((item) => item === null ||
      (typeof item === 'string' && item.trim().length > 0))) return false;
    return new Set(value.map((item) => item === null ? '__NULL__' : item)).size
      === value.length;
  }

  defaultMessage(): string {
    return 'languages must be a non-empty array of unique language names or null';
  }
}
```

Register it through `@Validate(LanguageFilterArrayConstraint)` on the DTO, with
`@IsOptional()` and `@IsDateString()` on `since`.

- [ ] **Step 4: Move start parameters into the request body**

Controller:

```ts
@Post('start')
@UseGuards(AuthGuard)
async startAnalysis(
  @Req() req: AuthenticatedRequest,
  @Body() body: StartAnalysisDto,
) {
  // existing user/connection resolution
  return this.analysisService.startAnalysis(
    user,
    accessToken,
    body.languages,
    body.since,
  );
}
```

- [ ] **Step 5: Persist and enforce filters before scoring**

Create the job with:

```ts
this.jobRepo.create({
  userId: user.id,
  status: 'queued',
  selectedLanguages: languages,
});
```

Use the repositories returned by `fetchAndUpsertRepos()` and filter with:

```ts
const filteredRepos = refreshedRepos.filter((repo) =>
  languages.some((language) =>
    language === null ? repo.language == null : repo.language === language,
  ),
);
if (filteredRepos.length === 0) {
  throw new BadRequestException(
    'No repositories match the selected languages',
  );
}
```

Score `filteredRepos`, set `job.totalRepos = filteredRepos.length`, and retain
the existing top-25 candidate cap.

- [ ] **Step 6: Run tests and build**

Run:

```bash
cd backend
pnpm exec jest src/analysis --runInBand
pnpm build
```

Expected: all commands exit 0.

- [ ] **Step 7: Commit**

```bash
git add backend/src/analysis
git commit -m "feat(analysis): filter runs by selected languages"
```

---

### Task 4: Enforce Analysis Ownership at Every HTTP Boundary

**Files:**
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/analysis/analysis.controller.spec.ts`

**Interfaces:**
- Produces: `findOwnedJob(jobId: string, userId: string): Promise<AnalysisJob>`
- Changes public methods to accept `userId`: `getJob`, `runPass2`, `cancelJob`,
  `retryJob`, `getResults`, `togglePin`, `getPortfolio`, and `exportAnalysis`.
- Internal BullMQ methods continue resolving jobs by trusted queue data.

- [ ] **Step 1: Write a failing ownership matrix test**

Use `it.each` for every public operation and configure:

```ts
mockJobRepo.findOne!.mockResolvedValue(null);
await expect(operation()).rejects.toThrow('Analysis job not found');
expect(mockJobRepo.findOne).toHaveBeenCalledWith({
  where: { id: 'job-1', userId: 'user-1' },
});
```

For pinning, assert the owned job lookup happens before the analysis lookup.

- [ ] **Step 2: Run the matrix and verify RED**

Run: `cd backend && pnpm exec jest src/analysis --runInBand`

Expected: public methods still query by ID alone or accept no user ID.

- [ ] **Step 3: Implement the single ownership helper**

```ts
private async findOwnedJob(
  jobId: string,
  userId: string,
): Promise<AnalysisJob> {
  const job = await this.jobRepo.findOne({ where: { id: jobId, userId } });
  if (!job) throw new NotFoundException('Analysis job not found');
  return job;
}
```

Update public service signatures and controller calls to pass `req.user.sub`.
Do not use this helper in `processPass2Job()` or `recordCandidateResult()`,
which are internal queue operations.

- [ ] **Step 4: Verify controller propagation**

Each controller spec must assert:

```ts
expect(analysisService.getResults).toHaveBeenCalledWith(
  'job-1',
  'user-1',
  undefined,
  undefined,
);
```

Use equivalent assertions for status, run pass 2, cancel, retry, pin,
portfolio, and export.

- [ ] **Step 5: Run all backend tests**

Run: `cd backend && pnpm exec jest --runInBand`

Expected: all suites pass.

- [ ] **Step 6: Commit**

```bash
git add backend/src/analysis
git commit -m "fix(analysis): enforce job ownership"
```

---

### Task 5: Return Durable History Metadata and Complete Exports

**Files:**
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/analysis/analysis.controller.spec.ts`

**Interfaces:**
- Changes job responses to include `selectedLanguages` and `updatedAt`.
- Produces: `exportAnalysis(jobId, userId, format): Promise<{ contentType: string; filename: string; body: string }>`
- Keeps the portfolio endpoint/pinning behavior separate from complete analysis export.

- [ ] **Step 1: Write failing history and export tests**

History test:

```ts
expect(result.jobs[0]).toMatchObject({
  id: 'job-1',
  selectedLanguages: ['TypeScript', null],
  totalRepos: 8,
});
```

JSON export assertions:

```ts
const parsed = JSON.parse(result.body);
expect(parsed.schemaVersion).toBe(1);
expect(parsed.job.selectedLanguages).toEqual(['TypeScript', null]);
expect(parsed.repositories).toHaveLength(2);
expect(parsed.repositories[0].rawAiResponse).toBeUndefined();
```

Markdown assertions must cover both ranked repositories, visibility, all score
fields, filters, qualities, and bullets. Add a test that a non-complete job
throws `BadRequestException`, while `pass2_complete` with `failedCount > 0`
still exports.

- [ ] **Step 2: Run focused tests and verify RED**

Run: `cd backend && pnpm exec jest src/analysis/analysis.service.spec.ts --runInBand`

Expected: metadata omissions and pinned-only export behavior fail.

- [ ] **Step 3: Add one export-view mapper**

Create a private mapper that receives the owned job and ranked results and
returns:

```ts
{
  schemaVersion: 1,
  job: {
    id: job.id,
    createdAt: job.createdAt.toISOString(),
    status: job.status,
    selectedLanguages: job.selectedLanguages ?? [],
    totalRepos: job.totalRepos,
    candidateCount: job.candidateCount,
    completedCount: job.completedCount,
    failedCount: job.failedCount,
  },
  repositories: ranked.map(({ rank, compositeScore, repo, analysis, aiBreakdown }) => ({
    rank,
    name: repo.name,
    fullName: repo.fullName,
    url: `https://github.com/${repo.fullName}`,
    private: repo.private,
    language: repo.language,
    pinned: analysis.pinned,
    compositeScore,
    complexityScore: aiBreakdown.complexityScore,
    resumeReadinessScore: aiBreakdown.resumeReadinessScore,
    purpose: analysis.purpose,
    summary: analysis.summary,
    techStack: analysis.techStack,
    architecturalPatterns: analysis.architecturalPatterns,
    completeness: analysis.completeness,
    notableQualities: analysis.notableQualities,
    resumeBullet: analysis.resumeBullet,
  })),
}
```

- [ ] **Step 4: Generate both complete formats**

For JSON, serialize the mapper result with two-space indentation. For Markdown,
write run metadata followed by one section per mapped repository. Generate:

```ts
const date = job.createdAt.toISOString().slice(0, 10);
const filename =
  `github-portfolio-analysis-${date}-${job.id.slice(0, 8)}.${extension}`;
```

Return the filename from the service and use it in `Content-Disposition`.

- [ ] **Step 5: Extend all job DTO shapes**

Include `selectedLanguages` and `updatedAt` in `getJob()` and `listJobs()`.
Keep absent legacy data normalized to `[]`.

- [ ] **Step 6: Run tests and build**

Run:

```bash
cd backend
pnpm exec jest --runInBand
pnpm build
```

Expected: 0 failures.

- [ ] **Step 7: Commit**

```bash
git add backend/src/analysis
git commit -m "feat(analysis): export complete historical runs"
```

---

### Task 6: Add the Frontend Component-test Harness and API Contracts

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/pnpm-lock.yaml`
- Create: `frontend/vitest.config.mts`
- Create: `frontend/src/test/setup.ts`
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/lib/job-selection.ts`
- Create: `frontend/src/lib/job-selection.test.ts`

**Interfaces:**
- Produces: `pnpm test` and `pnpm test -- --run`
- Produces: `LanguageFilter = string | null`
- Produces: `getGithubAccess()`, `startAnalysis({ since, languages })`
- Produces: `chooseRestoredJob(jobs): JobListItem | null`

- [ ] **Step 1: Install the official Next.js Vitest stack**

Run:

```bash
cd frontend
pnpm add -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom @testing-library/jest-dom @testing-library/user-event vite-tsconfig-paths
```

Add scripts:

```json
"test": "vitest",
"test:run": "vitest run"
```

- [ ] **Step 2: Add Vitest configuration and setup**

```ts
// vitest.config.mts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});
```

```ts
// src/test/setup.ts
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => cleanup());
```

- [ ] **Step 3: Write a failing restoration-policy test**

```ts
it('prefers the newest completed job', () => {
  expect(chooseRestoredJob([
    job('running', '2026-07-25T12:00:00Z'),
    job('complete', '2026-07-24T12:00:00Z'),
  ])?.status).toBe('pass2_complete');
});

it('falls back to the newest job when none completed', () => {
  expect(chooseRestoredJob([
    job('failed', '2026-07-24T12:00:00Z'),
    job('running', '2026-07-25T12:00:00Z'),
  ])?.status).toBe('pass2_started');
});
```

- [ ] **Step 4: Run the test and verify RED**

Run: `cd frontend && pnpm test:run src/lib/job-selection.test.ts`

Expected: missing module/function failure.

- [ ] **Step 5: Implement the pure policy**

```ts
export function chooseRestoredJob(
  jobs: JobListItem[],
): JobListItem | null {
  return jobs.find((job) => job.status === 'pass2_complete')
    ?? jobs[0]
    ?? null;
}
```

The history API is already sorted newest-first.

- [ ] **Step 6: Update API types and functions**

Add:

```ts
export type LanguageFilter = string | null;
export interface GithubAccess {
  selection: 'all' | 'selected' | 'missing';
  installationUrl: string | null;
}
export interface StartAnalysisInput {
  since?: string;
  languages: LanguageFilter[];
}
```

Add `Repo.private`, `AnalysisJob.selectedLanguages`,
`JobListItem.selectedLanguages`, `getGithubAccess()`, and change
`startAnalysis(input)` to POST JSON. Keep `exportUrl(jobId, format)` pointing
to the complete analysis endpoint.

- [ ] **Step 7: Run tests, lint, and commit**

Run:

```bash
cd frontend
pnpm test:run
pnpm exec eslint src/lib src/test vitest.config.mts
```

Expected: restoration tests pass and the files introduced or modified in this
task have no lint errors.

Commit:

```bash
git add frontend/package.json frontend/pnpm-lock.yaml frontend/vitest.config.mts frontend/src/test frontend/src/lib
git commit -m "test(frontend): add component test foundation"
```

---

### Task 7: Add Language Selection and Private-access Guidance

**Files:**
- Create: `frontend/src/components/language-filter.tsx`
- Create: `frontend/src/components/language-filter.test.tsx`
- Modify: `frontend/src/components/repositories-panel.tsx`
- Modify: `frontend/src/components/repositories-panel.test.tsx`
- Modify: `frontend/src/components/repo-card.tsx`

**Interfaces:**
- Produces: `LanguageFilter({ languages, selected, onChange })`
- Changes: `RepositoriesPanel` submits all selected `LanguageFilter` values.

- [ ] **Step 1: Write failing language-control tests**

Test that TypeScript, Go, and Unknown are all checked initially; clicking Go
removes only Go; "Select all" restores it; and "Clear" disables the Analyze
button.

- [ ] **Step 2: Write failing repository-panel tests**

Mock `listRepos`, `getGithubAccess`, and `startAnalysis`. Assert:

```ts
expect(startAnalysis).toHaveBeenCalledWith({
  since: undefined,
  languages: ['Go', 'TypeScript', null],
});
```

Assert `selection: 'selected'` renders a link to the installation URL, while
`selection: 'all'` renders no warning. Assert a private repo card contains a
`Private` badge.

- [ ] **Step 3: Run tests and verify RED**

Run:

```bash
cd frontend
pnpm test:run src/components/language-filter.test.tsx src/components/repositories-panel.test.tsx
```

Expected: missing control, access guidance, and new request body failures.

- [ ] **Step 4: Implement the accessible control**

Render a `<fieldset>` with a checkbox per sorted language, using `Unknown` for
`null`. Emit a new `Set<LanguageFilter>` on every change. Include Select all
and Clear buttons with explicit `type="button"`.

- [ ] **Step 5: Integrate repository loading and access status**

Load repos and access status independently. Derive languages after repo data
arrives and initialize selection once per repository result set. Replace the
render-time `Date.now()` call with a stable timestamp captured when fetch
results resolve. Submit:

```ts
await startAnalysis({
  since: since || undefined,
  languages: [...selectedLanguages],
});
```

Disable Analyze when no languages are selected. Show access guidance only for
`selected` or `missing`; do not infer access failure from a zero private count.

- [ ] **Step 6: Add the repository visibility badge**

Render `Private` when `repo.private` is true and `Public` otherwise, alongside
fork/archive badges.

- [ ] **Step 7: Verify and commit**

Run:

```bash
cd frontend
pnpm test:run src/components/language-filter.test.tsx src/components/repositories-panel.test.tsx
pnpm lint
```

Expected: focused tests pass and repository-panel purity/effect lint errors are
gone.

Commit:

```bash
git add frontend/src/components/language-filter* frontend/src/components/repositories-panel* frontend/src/components/repo-card.tsx
git commit -m "feat(frontend): select repository languages"
```

---

### Task 8: Restore Shared Job Selection and Repair Analysis History

**Files:**
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/components/analysis-panel.tsx`
- Create: `frontend/src/components/analysis-panel.test.tsx`

**Interfaces:**
- Changes: `AnalysisPanel` receives `jobs`, `jobId`, `onSelectJob`, and `onViewResults`.
- Dashboard fetches history once after authentication and refreshes it after job changes.

- [ ] **Step 1: Write failing Analysis panel tests**

Cover:

```ts
render(<AnalysisPanel jobId={null} jobs={[completedJob]} ... />);
expect(screen.getByText('Recent jobs')).toBeVisible();
await user.click(screen.getByRole('button', { name: /completed job/i }));
expect(onViewResults).toHaveBeenCalledWith(completedJob.id);
```

Also test an active job calls `onSelectJob`, the selected job polls until
terminal, pass 2 is triggered only once, and retry resets eligibility.

- [ ] **Step 2: Run the tests and verify RED**

Run: `cd frontend && pnpm test:run src/components/analysis-panel.test.tsx`

Expected: history is hidden without a selected job and completed navigation
does not change panels.

- [ ] **Step 3: Restore one job in the dashboard**

After `checkAuth()`, call `listJobs()`, save jobs, and set:

```ts
const restored = chooseRestoredJob(history.jobs);
setSelectedJobId(restored?.id ?? null);
```

Keep the active panel as `repos`. Starting a job selects it and opens Analysis.
Completed history selection selects it and opens Results.

- [ ] **Step 4: Refactor Analysis loading without synchronous effect state**

Use a request key (`jobId`) and `loadedJobId` to derive loading. Start requests
inside effects, but update state only in promise callbacks:

```ts
useEffect(() => {
  if (!jobId) return;
  let cancelled = false;
  void getJob(jobId).then((nextJob) => {
    if (!cancelled) setJob(nextJob);
  }).catch((caught) => {
    if (!cancelled) setError(toMessage(caught));
  });
  return () => { cancelled = true; };
}, [jobId]);
```

Reset refs directly when `jobId` changes, derive queue-stat visibility instead
of synchronously clearing it in an effect, and clean up every interval.

- [ ] **Step 5: Keep history outside selected-job conditional rendering**

Render a "Select a previous analysis" placeholder when `jobId` is null, then
render the history list below it. History buttons use status-aware callbacks:
completed → `onViewResults`, otherwise → `onSelectJob`.

- [ ] **Step 6: Verify and commit**

Run:

```bash
cd frontend
pnpm test:run src/lib/job-selection.test.ts src/components/analysis-panel.test.tsx
pnpm lint
```

Expected: tests pass and all Analysis panel lint errors are gone.

Commit:

```bash
git add frontend/src/app/page.tsx frontend/src/components/analysis-panel*
git commit -m "fix(frontend): restore analysis history navigation"
```

---

### Task 9: Repair Historical Results and Add Complete Export Actions

**Files:**
- Modify: `frontend/src/components/results-panel.tsx`
- Create: `frontend/src/components/results-panel.test.tsx`
- Modify: `frontend/src/components/portfolio-panel.tsx`

**Interfaces:**
- Results loads persisted data for any selected completed job.
- Results exposes Markdown and JSON download links for the complete run.
- Portfolio remains a pinned-selection view and does not imply its export is complete.

- [ ] **Step 1: Write failing Results tests**

Mock a completed historical response, unmount, render again with the same job,
and assert saved results appear without `startAnalysis` or `runPass2`. Assert
both links:

```ts
expect(screen.getByRole('link', { name: /markdown/i }))
  .toHaveAttribute('href', expect.stringContaining('format=markdown'));
expect(screen.getByRole('link', { name: /json/i }))
  .toHaveAttribute('href', expect.stringContaining('format=json'));
```

Test null job and incomplete job messages separately.

- [ ] **Step 2: Run the test and verify RED**

Run: `cd frontend && pnpm test:run src/components/results-panel.test.tsx`

Expected: missing export controls and loading-state behavior failures.

- [ ] **Step 3: Refactor Results request state**

Derive loading from a request key composed of job ID, sort, and filter. Use
promise callbacks with cancellation rather than calling a synchronous
state-setting fetch function from an effect. Clear stale cards by comparing
the loaded key with the current key.

- [ ] **Step 4: Add complete export controls**

Render Markdown and JSON links only when a job is selected:

```tsx
<a href={exportUrl(jobId, 'markdown')} download>Download Markdown</a>
<a href={exportUrl(jobId, 'json')} download>Download JSON</a>
```

Add copy stating that these contain the complete analysis. In Portfolio,
remove the old pinned-only links or relabel them so users are directed to
Results for complete exports.

- [ ] **Step 5: Verify and commit**

Run:

```bash
cd frontend
pnpm test:run src/components/results-panel.test.tsx
pnpm lint
pnpm build
```

Expected: all commands exit 0; Portfolio's existing effect lint issue must also
be refactored using the loaded-key/promise-callback pattern.

Commit:

```bash
git add frontend/src/components/results-panel* frontend/src/components/portfolio-panel.tsx
git commit -m "fix(frontend): load and export historical results"
```

---

### Task 10: Full Verification and Documentation

**Files:**
- Modify: `README.md`
- Modify: `backend/README.md`
- Modify: `frontend/.env.example`
- Modify: `ToDo.md`

**Interfaces:**
- Documents `GITHUB_APP_INSTALL_URL`.
- Documents GitHub App installation requirement for private repositories.
- Removes completed TODO entries without claiming email export exists.

- [ ] **Step 1: Update configuration and behavior documentation**

Document:

- GitHub App repository contents permission must be read-only or greater.
- The installation must include the desired private repositories.
- `GITHUB_APP_INSTALL_URL` powers the reconnect/change-access link.
- Language filters are persisted per run.
- historical Results do not rerun analysis;
- complete Markdown/JSON exports are available from Results;
- email export remains future work.

- [ ] **Step 2: Run backend verification**

Run:

```bash
cd backend
pnpm exec jest --runInBand
pnpm build
pnpm exec eslint "{src,apps,libs,test}/**/*.ts"
```

Expected: all tests pass, build exits 0, and lint reports 0 errors.

- [ ] **Step 3: Run frontend verification**

Run:

```bash
cd frontend
pnpm test:run
pnpm lint
pnpm build
```

Expected: all component tests pass, lint reports 0 errors, and the production
build exits 0.

- [ ] **Step 4: Inspect the final diff**

Run:

```bash
git diff --check
git status --short
git diff --stat
```

Expected: no whitespace errors; only planned files are modified.

- [ ] **Step 5: Commit documentation**

```bash
git add README.md backend/README.md frontend/.env.example ToDo.md
git commit -m "docs: explain private access and analysis exports"
```

- [ ] **Step 6: Request code review**

Invoke `requesting-code-review`, address any correctness findings, rerun the
full backend/frontend verification commands, and record their exact pass
counts in the handoff.
