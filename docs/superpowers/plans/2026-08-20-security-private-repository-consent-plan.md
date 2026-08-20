# Security and Private Repository Consent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden OAuth and cryptographic configuration, add logout, and prevent private repository analysis until a user grants separate consent.

**Architecture:** Add focused OAuth-state, encryption-envelope, consent, and source-policy units behind Nest services. Persist consent independently from the user, enforce it in analysis selection, and expose a small frontend control while keeping public analysis backward compatible.

**Tech Stack:** NestJS 11, TypeORM/Postgres, class-validator, Node crypto, Jest, Next.js 16, React 19, Vitest/Testing Library.

## Global Constraints

- Private analysis is disabled by default and requires a separate opt-in.
- Public repository analysis remains available without consent.
- Never log OAuth state, JWTs, GitHub tokens, source contents, or detected secret values.
- `JWT_SECRET` and `TOKEN_ENCRYPTION_KEY` are separate required values.
- Use TDD for every behavior change and keep migrations reversible.

---

### Task 1: Strict secret configuration and versioned encryption

**Files:**
- Modify: `backend/src/common/env.validation.ts`
- Modify: `backend/src/common/env.validation.spec.ts`
- Modify: `backend/src/auth/auth.module.ts`
- Modify: `backend/src/auth/auth.service.ts`
- Modify: `backend/src/auth/auth.service.spec.ts`
- Modify: `backend/.env.example`
- Modify: `docker-compose.prod.yml`

**Interfaces:**
- Consumes: base64 `TOKEN_ENCRYPTION_KEY`, independent `JWT_SECRET`.
- Produces: `AuthService.encryptToken(token): "v1:<iv>:<ciphertext>:<tag>"` and legacy-compatible `decryptToken`.

- [ ] **Step 1: Add failing environment-validation tests**

Add cases asserting missing `JWT_SECRET`, malformed base64, and decoded keys other than 32 bytes throw. Use a valid fixture from `Buffer.alloc(32, 7).toString('base64')` in successful cases.

- [ ] **Step 2: Run the environment tests and verify RED**

Run: `cd backend && pnpm exec jest src/common/env.validation.spec.ts --runInBand`

Expected: FAIL because `JWT_SECRET` and strict encryption-key validation do not exist.

- [ ] **Step 3: Implement strict startup validation**

Add `JWT_SECRET` to required keys and validate with:

```ts
const encodedKey = String(config['TOKEN_ENCRYPTION_KEY']);
const decodedKey = Buffer.from(encodedKey, 'base64');
if (decodedKey.length !== 32 || decodedKey.toString('base64') !== encodedKey) {
  throw new Error('TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key');
}
```

Configure `JwtModule` exclusively from `JWT_SECRET` and document generation commands in `.env.example`.

- [ ] **Step 4: Add failing encryption-envelope tests**

Assert new ciphertext starts with `v1:`, round-trips, rejects malformed envelopes, and still decrypts a legacy three-part fixture generated with the prior algorithm.

- [ ] **Step 5: Run the auth tests and verify RED**

Run: `cd backend && pnpm exec jest src/auth/auth.service.spec.ts --runInBand`

Expected: FAIL because encryption is unversioned and the key is currently padded/truncated.

- [ ] **Step 6: Implement the versioned envelope**

Decode the configured key directly, emit `v1`, dispatch four-part values to the v1 decryptor, and keep a private legacy decryptor for three-part values. Throw `UnauthorizedException('Stored GitHub token is invalid')` without echoing ciphertext.

- [ ] **Step 7: Verify and commit**

Run: `cd backend && pnpm exec jest src/common/env.validation.spec.ts src/auth/auth.service.spec.ts --runInBand && pnpm build`

Expected: both suites PASS and build exits 0.

Commit: `git commit -am "fix(auth): separate secrets and version token encryption"`

### Task 2: OAuth state and logout

**Files:**
- Create: `backend/src/auth/oauth-state.service.ts`
- Create: `backend/src/auth/oauth-state.service.spec.ts`
- Modify: `backend/src/auth/auth.controller.ts`
- Create: `backend/src/auth/auth.controller.spec.ts`
- Modify: `backend/src/auth/auth.module.ts`
- Modify: `backend/src/auth/dto/auth-callback-query.dto.ts`

**Interfaces:**
- Produces: `OAuthStateService.create(): string`, `OAuthStateService.verify(expected, returned): boolean`, `POST /auth/logout`.

- [ ] **Step 1: Write failing OAuth-state unit tests**

Test that `create()` returns distinct 32-byte URL-safe values and `verify()` accepts equality but rejects missing, malformed, and mismatched values using a timing-safe comparison path.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/auth/oauth-state.service.spec.ts --runInBand`

Expected: FAIL because the service does not exist.

- [ ] **Step 3: Implement `OAuthStateService`**

Use `randomBytes(32).toString('base64url')`; verify equal-length buffers with `timingSafeEqual`. Export it from `AuthModule`.

- [ ] **Step 4: Write failing controller tests**

Assert `GET /auth/github` sets `oauth_state` for ten minutes and redirects with the same state; callback rejects mismatch, clears the cookie on success and failure, and passes verified code to token exchange. Assert `POST /auth/logout` clears `jwt` with matching cookie attributes.

- [ ] **Step 5: Verify RED**

Run: `cd backend && pnpm exec jest src/auth/auth.controller.spec.ts --runInBand`

Expected: FAIL because state cookies and logout are absent.

- [ ] **Step 6: Implement controller behavior**

Make `state` required in `AuthCallbackQueryDto`. Set and clear cookies using shared options:

```ts
const cookieSecurity = {
  httpOnly: true,
  secure: process.env['NODE_ENV'] === 'production',
  sameSite: 'lax' as const,
  path: '/',
};
```

Reject invalid state before exchanging the code. Clear `oauth_state` before returning from the callback. Add guarded `POST /auth/logout` and clear `jwt`.

- [ ] **Step 7: Verify and commit**

Run: `cd backend && pnpm exec jest src/auth --runInBand`

Expected: all auth suites PASS.

Commit: `git add backend/src/auth && git commit -m "fix(auth): validate OAuth state and support logout"`

### Task 3: Persist private-analysis consent

**Files:**
- Create: `backend/src/database/entities/analysis-consent.entity.ts`
- Create: `backend/src/database/migrations/1787330000000-AddAnalysisConsent.ts`
- Modify: `backend/src/database/data-source.ts`
- Modify: `backend/src/database/entities/entities.spec.ts`
- Create: `backend/src/auth/consent.service.ts`
- Create: `backend/src/auth/consent.service.spec.ts`
- Create: `backend/src/auth/consent.controller.ts`
- Create: `backend/src/auth/consent.controller.spec.ts`
- Modify: `backend/src/auth/auth.module.ts`

**Interfaces:**
- Produces: `ConsentService.get(userId)`, `grant(userId)`, `revoke(userId)` and `/auth/consent/private-analysis` GET/PUT/DELETE.

- [ ] **Step 1: Write failing entity and service tests**

Require a unique user relation, default-disabled state, nullable `acceptedAt`, and `policyVersion`. Test that absent rows read as disabled, grant upserts the current policy, repeated grant is stable, and revoke clears enabled state and timestamp.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/database/entities/entities.spec.ts src/auth/consent.service.spec.ts --runInBand`

Expected: FAIL because the entity and service do not exist.

- [ ] **Step 3: Implement entity, migration, and service**

Use policy version `private-analysis-v1`, a unique `userId`, and `@UpdateDateColumn`. Register the entity in the CLI datasource and Nest module. Return a DTO containing `enabled`, `acceptedAt`, and `policyVersion`.

- [ ] **Step 4: Write failing controller tests**

Assert all three routes require `AuthGuard`, affect only `req.user.sub`, and return the resulting consent DTO.

- [ ] **Step 5: Implement controller and verify**

Run: `cd backend && pnpm exec jest src/auth/consent.controller.spec.ts src/auth/consent.service.spec.ts --runInBand`

Expected: PASS.

- [ ] **Step 6: Commit**

Commit: `git add backend/src/database backend/src/auth && git commit -m "feat(auth): persist private analysis consent"`

### Task 4: Enforce consent in analysis selection

**Files:**
- Modify: `backend/src/analysis/analysis.module.ts`
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.controller.spec.ts`
- Modify: `backend/src/analysis/dto/start-analysis.dto.ts`

**Interfaces:**
- Consumes: `ConsentService.get(userId)`.
- Produces: `StartAnalysisDto.includePrivate?: boolean` and selection counts in the start response.

- [ ] **Step 1: Add failing service tests**

Test public-only default, rejection with code `PRIVATE_ANALYSIS_CONSENT_REQUIRED` when `includePrivate` is true without consent, inclusion after grant, and response counts `{ publicCount, privateCount, privateExcludedCount }`.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/analysis/analysis.service.spec.ts --runInBand`

Expected: FAIL because selection does not consult consent.

- [ ] **Step 3: Implement consent-aware selection**

Pass `includePrivate` from the validated DTO. Add `repo.private = false` to the default query. When private inclusion is requested, require enabled consent before removing that predicate. Count selected visibility and return stable structured error details through `BadRequestException`.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/analysis --runInBand`

Expected: analysis suites PASS.

Commit: `git add backend/src/analysis && git commit -m "feat(analysis): require consent for private repositories"`

### Task 5: Filter sensitive source content

**Files:**
- Create: `backend/src/github/source-safety-policy.ts`
- Create: `backend/src/github/source-safety-policy.spec.ts`
- Modify: `backend/src/github/github.service.ts`
- Modify: `backend/src/github/github.service.spec.ts`
- Modify: `backend/src/analysis/dto/analysis.dto.ts`

**Interfaces:**
- Produces: `SourceSafetyPolicy.classify(path, contentMeta): ExclusionReason | null` and grouped exclusion counts in repository context.

- [ ] **Step 1: Write failing policy tests**

Cover `.env*`, PEM/key/certificate files, cloud credential paths, `node_modules`, vendor/build output, binary extensions, oversized files, and high-confidence token patterns. Assert ordinary README, manifest, and source files remain eligible and no result contains the matched value.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/github/source-safety-policy.spec.ts --runInBand`

Expected: FAIL because the policy does not exist.

- [ ] **Step 3: Implement and integrate the policy**

Classify paths before fetching whenever possible, inspect bounded text after fetching, skip excluded content, and increment only reason counts. Do not log content. Extend `RepoContext` with `excludedFiles: Record<ExclusionReason, number>`.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/github --runInBand && pnpm build`

Expected: GitHub suites PASS and build exits 0.

Commit: `git add backend/src/github backend/src/analysis/dto && git commit -m "feat(github): exclude sensitive repository content"`

### Task 6: Add consent and logout UI

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/components/private-analysis-consent.tsx`
- Create: `frontend/src/components/private-analysis-consent.test.tsx`
- Modify: `frontend/src/components/repositories-panel.tsx`
- Modify: `frontend/src/components/repositories-panel.test.tsx`
- Modify: `frontend/src/components/sidebar.tsx`
- Modify: `frontend/src/app/page.tsx`

**Interfaces:**
- Consumes: consent GET/PUT/DELETE and logout endpoints.
- Produces: explicit consent/revoke control, eligibility labels, and `includePrivate` analysis input.

- [ ] **Step 1: Write failing consent component tests**

Test disabled copy, explicit confirmation before enabling, successful grant, revoke, API failure announcement, and keyboard operation.

- [ ] **Step 2: Verify RED**

Run: `cd frontend && pnpm exec vitest run src/components/private-analysis-consent.test.tsx`

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement API functions and component**

Add typed `getPrivateAnalysisConsent`, `grantPrivateAnalysisConsent`, `revokePrivateAnalysisConsent`, and `logout`. Render provider disclosure, a checkbox/button confirmation flow, `role="status"` feedback, and revoke action.

- [ ] **Step 4: Write failing repository-selection and logout tests**

Assert private cards show excluded while disabled, summary visibility counts are correct, `startAnalysis` receives `includePrivate`, and logout clears the authenticated dashboard state.

- [ ] **Step 5: Implement integration and verify**

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build`

Expected: all frontend tests PASS, lint and build exit 0.

- [ ] **Step 6: Commit**

Commit: `git add frontend/src && git commit -m "feat(frontend): add private analysis consent controls"`

### Task 7: Phase verification

**Files:**
- Modify: `README.md`
- Modify: `backend/README.md`

- [ ] **Step 1: Document new secrets, OAuth callback behavior, consent, and source exclusions**

- [ ] **Step 2: Run full verification**

Run: `cd backend && pnpm exec jest --runInBand && pnpm exec eslint "{src,apps,libs,test}/**/*.ts" && pnpm build`

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build`

Expected: all commands exit 0 with zero failed tests.

- [ ] **Step 3: Commit documentation**

Commit: `git add README.md backend/README.md backend/.env.example docker-compose.prod.yml && git commit -m "docs: explain authentication and private analysis controls"`
