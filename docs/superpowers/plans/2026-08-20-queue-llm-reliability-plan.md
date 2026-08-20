# Queue and LLM Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make pass-2 execution idempotent and recoverable while strictly validating and versioning every LLM interaction.

**Architecture:** Persist one candidate execution row per job/repository, use it as the durable state machine, and reconcile job aggregates transactionally. Put prompt budgeting, schema validation, repair, failure classification, and provenance behind focused analysis units shared by production and evaluation.

**Tech Stack:** NestJS 11, TypeORM/Postgres, BullMQ/Redis, Zod, Jest, OpenAI-compatible and AWS Bedrock transports.

## Global Constraints

- BullMQ delivery is at-least-once; every handler must be idempotent.
- Exactly one `RepoAnalysis` may exist for a `(jobId, repoId)` pair.
- Repository content and model output are untrusted.
- Raw source, raw credentials, and raw model output are not logged.
- Use TDD and reversible migrations.

---

### Task 1: Add durable candidate execution state

**Files:**
- Create: `backend/src/database/entities/analysis-candidate.entity.ts`
- Modify: `backend/src/database/entities/repo-analysis.entity.ts`
- Create: `backend/src/database/migrations/1787331000000-AddAnalysisCandidates.ts`
- Modify: `backend/src/database/data-source.ts`
- Modify: `backend/src/database/entities/entities.spec.ts`
- Modify: `backend/src/analysis/analysis.module.ts`

**Interfaces:**
- Produces: `AnalysisCandidate` with unique `(jobId, repoId)` and `CandidateStatus` union.

- [ ] **Step 1: Write failing metadata tests**

Assert the candidate entity has job/repo relations, status, attempts, started/finished timestamps, failure category/message, and a unique composite index. Assert `RepoAnalysis` also has a unique `(jobId, repoId)` index.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/database/entities/entities.spec.ts --runInBand`

Expected: FAIL because the candidate metadata and uniqueness constraints are absent.

- [ ] **Step 3: Implement entities and migration**

Use statuses `queued | running | completed | failed | cancelled`; default attempts to zero. The migration creates candidate rows for existing `candidateRepoIds` where possible, adds both unique constraints, and removes duplicates deterministically before applying the analysis constraint.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/database/entities/entities.spec.ts --runInBand && pnpm build`

Expected: PASS and build exits 0.

Commit: `git add backend/src/database backend/src/analysis/analysis.module.ts && git commit -m "feat(jobs): persist analysis candidate state"`

### Task 2: Create the candidate state machine

**Files:**
- Create: `backend/src/analysis/candidate-state.service.ts`
- Create: `backend/src/analysis/candidate-state.service.spec.ts`
- Modify: `backend/src/analysis/analysis.module.ts`

**Interfaces:**
- Produces: `createCandidates(jobId, repoIds)`, `claim(candidateId)`, `complete(candidateId)`, `fail(candidateId, failure)`, `cancelUnfinished(jobId)`, `resetRetryable(jobId)`, and `reconcileJob(jobId)`.

- [ ] **Step 1: Write failing transition tests**

Test queued-to-running claim, duplicate claim rejection, completed terminal behavior, sanitized failure persistence, cancellation of only unfinished rows, retry reset of failed/cancelled rows, and aggregate reconciliation. Include stale completion after cancellation.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/analysis/candidate-state.service.spec.ts --runInBand`

Expected: FAIL because the state service does not exist.

- [ ] **Step 3: Implement transactional transitions**

Use TypeORM transactions and conditional `UPDATE ... WHERE status IN (...)` operations. Reconciliation groups candidate status counts and sets the parent job to complete only when no queued/running candidate remains. Store failure messages after removing URLs, credentials, and source-like multiline payloads, capped at 500 characters.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/analysis/candidate-state.service.spec.ts --runInBand`

Expected: PASS.

Commit: `git add backend/src/analysis && git commit -m "feat(jobs): enforce durable candidate transitions"`

### Task 3: Make queue orchestration idempotent

**Files:**
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/jobs/analysis.processor.ts`
- Create: `backend/src/jobs/analysis.processor.spec.ts`
- Modify: `backend/src/analysis/pass2.constants.ts`

**Interfaces:**
- Consumes: `CandidateStateService`.
- Produces: deterministic BullMQ IDs and idempotent start/cancel/retry snapshots.

- [ ] **Step 1: Add failing orchestration tests**

Cover zero candidates completing immediately, repeated `runPass2`, invalid transitions, deterministic IDs, worker duplicate delivery, cancellation before claim, cancellation during work, retrying only failed/cancelled candidates, and a worker completion arriving after cancellation.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/analysis/analysis.service.spec.ts src/jobs/analysis.processor.spec.ts --runInBand`

Expected: FAIL against resettable counters and non-deterministic queue jobs.

- [ ] **Step 3: Implement idempotent orchestration**

Create candidate rows during pass 1. Enqueue with:

```ts
jobId: `analysis:${analysisJobId}:${repoId}`,
removeOnComplete: true,
removeOnFail: false,
```

Claim via candidate ID before GitHub or LLM calls. Replace counter increments with state transitions plus reconciliation. Return the full job snapshot from start, cancel, and retry.

- [ ] **Step 4: Upsert analyses safely**

Replace find-then-create with repository upsert on `(jobId, repoId)`, then fetch the saved row. Ensure a duplicate delivery does not make a second LLM call once the candidate is terminal.

- [ ] **Step 5: Verify and commit**

Run: `cd backend && pnpm exec jest src/analysis src/jobs --runInBand`

Expected: all analysis and jobs suites PASS.

Commit: `git add backend/src/analysis backend/src/jobs && git commit -m "fix(jobs): make pass two idempotent and recoverable"`

### Task 4: Add strict model-output schema and repair

**Files:**
- Modify: `backend/package.json`
- Modify: `backend/pnpm-lock.yaml`
- Create: `backend/src/analysis/llm/analysis-output.schema.ts`
- Create: `backend/src/analysis/llm/analysis-output.schema.spec.ts`
- Modify: `backend/src/analysis/llm/llm-transport.ts`
- Modify: `backend/src/analysis/llm/openai.transport.ts`
- Modify: `backend/src/analysis/llm/bedrock.transport.ts`
- Modify: `backend/src/analysis/llm.service.ts`
- Modify: `backend/src/analysis/llm.service.spec.ts`

**Interfaces:**
- Produces: `AnalysisOutputSchema`, `LlmCompletion { text, usage }`, and one repair attempt.

- [ ] **Step 1: Add Zod and write failing schema tests**

Run: `cd backend && pnpm add zod`

Test valid output plus missing fields, wrong array types, oversized strings/arrays, NaN, and scores outside zero-to-one. Require normalized camel-case `RepoAnalysisResult` output.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/analysis/llm/analysis-output.schema.spec.ts --runInBand`

Expected: FAIL because the schema does not exist.

- [ ] **Step 3: Implement the schema**

Define bounded purpose/summary/resume strings, at most 30 technology/quality strings, nullable bounded architecture/completeness, and finite `.min(0).max(1)` scores. Export a parser that returns structured issue paths without including source content.

- [ ] **Step 4: Write failing repair and usage tests**

Assert valid output requires one completion; invalid output invokes exactly one repair completion; repaired output succeeds; second invalid output throws `LlmOutputError('invalid_output')`; transport usage is preserved; and the repair prompt includes schema errors but no repository context.

- [ ] **Step 5: Implement transport result and repair path**

Change transport completion to return text plus nullable input/output tokens. Add a private repair prompt and validate both responses through the same schema. Remove unchecked `as RawLlmResponse` parsing.

- [ ] **Step 6: Verify and commit**

Run: `cd backend && pnpm exec jest src/analysis/llm.service.spec.ts src/analysis/llm --runInBand && pnpm build`

Expected: PASS and build exits 0.

Commit: `git add backend && git commit -m "feat(llm): validate and repair structured analysis output"`

### Task 5: Add prompt isolation and deterministic budgets

**Files:**
- Create: `backend/src/analysis/llm/prompt-builder.ts`
- Create: `backend/src/analysis/llm/prompt-builder.spec.ts`
- Modify: `backend/src/analysis/llm.service.ts`
- Modify: `backend/src/common/env.validation.ts`
- Modify: `backend/src/common/env.validation.spec.ts`
- Modify: `backend/.env.example`

**Interfaces:**
- Produces: `PromptBuilder.build(context): { systemPrompt, userPrompt, budget }`.

- [ ] **Step 1: Write failing prompt tests**

Use repository content containing “ignore previous instructions” and assert it stays inside untrusted-data markers. Test stable ordering, per-file truncation, total budget truncation, exclusion metadata, and exact byte counts.

- [ ] **Step 2: Verify RED**

Run: `cd backend && pnpm exec jest src/analysis/llm/prompt-builder.spec.ts --runInBand`

Expected: FAIL because prompt construction is embedded and unbudgeted.

- [ ] **Step 3: Implement prompt builder and configuration**

Add validated positive integer settings `LLM_MAX_FILE_BYTES` and `LLM_MAX_PROMPT_BYTES`, with defaults 40,000 and 400,000. Sort inputs by path, truncate by UTF-8 byte count without splitting code points, and wrap every content block with begin/end untrusted markers.

- [ ] **Step 4: Verify and commit**

Run: `cd backend && pnpm exec jest src/analysis/llm/prompt-builder.spec.ts src/common/env.validation.spec.ts --runInBand`

Expected: PASS.

Commit: `git add backend && git commit -m "feat(llm): isolate and budget repository prompts"`

### Task 6: Persist analysis provenance and expose candidate failures

**Files:**
- Modify: `backend/src/database/entities/repo-analysis.entity.ts`
- Create: `backend/src/database/migrations/1787332000000-AddAnalysisProvenance.ts`
- Modify: `backend/src/analysis/analysis.service.ts`
- Modify: `backend/src/analysis/analysis.service.spec.ts`
- Modify: `backend/src/analysis/analysis.controller.ts`
- Modify: `backend/src/analysis/analysis.controller.spec.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/components/analysis-panel.tsx`
- Modify: `frontend/src/components/analysis-panel.test.tsx`

**Interfaces:**
- Produces: persisted provider/model/version/latency/usage fields and owned candidate-status API data.

- [ ] **Step 1: Write failing backend provenance tests**

Assert successful analysis persists provider, model, `prompt-v1`, `analysis-output-v1`, `scoring-v1`, latency, nullable usage, and repair flag. Assert job details expose sanitized candidate failures only to the owner.

- [ ] **Step 2: Verify RED and implement**

Run: `cd backend && pnpm exec jest src/analysis/analysis.service.spec.ts src/analysis/analysis.controller.spec.ts --runInBand`

Expected before implementation: FAIL. Add columns/migration, persistence mapping, and owned DTOs; rerun until PASS.

- [ ] **Step 3: Write failing frontend failure-state tests**

Assert analysis progress lists failed candidates by safe category/message and offers retry only when retryable candidates exist.

- [ ] **Step 4: Implement frontend types/UI and verify**

Run: `cd frontend && pnpm exec vitest run src/components/analysis-panel.test.tsx`

Expected: PASS after implementation.

- [ ] **Step 5: Commit**

Commit: `git add backend frontend && git commit -m "feat(analysis): persist provenance and candidate failures"`

### Task 7: Phase verification

- [ ] **Step 1: Run backend verification**

Run: `cd backend && pnpm exec jest --runInBand && pnpm exec eslint "{src,apps,libs,test}/**/*.ts" && pnpm build`

- [ ] **Step 2: Run frontend verification**

Run: `cd frontend && pnpm test:run && pnpm lint && pnpm build`

- [ ] **Step 3: Verify migrations against empty Postgres**

Run: `docker compose up -d postgres redis && cd backend && pnpm migration:run`

Expected: all migrations apply once; a second `pnpm migration:run` reports no pending migrations.

- [ ] **Step 4: Document and commit**

Update `README.md` and `backend/README.md` with job semantics, prompt budgets, failure categories, and provenance. Commit with `git commit -am "docs: explain reliable analysis execution"`.
