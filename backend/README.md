# GitHub Portfolio Analyzer API

NestJS API for GitHub authentication, repository ingestion, two-pass analysis,
durable job history, scoring, portfolio selection, and complete analysis
exports.

## Setup

```sh
cp .env.example .env
pnpm install
pnpm migration:run
pnpm start:dev
```

The API listens on `http://localhost:3001` by default and requires Postgres and
Redis.

## GitHub App configuration

The GitHub App must have read access to repository contents. A user access
token only exposes repositories available to both the user and the app
installation, so the installation must include every private repository the
user wants analyzed.

Set `GITHUB_APP_INSTALL_URL` to the app's installation page, for example:

```env
GITHUB_APP_INSTALL_URL=https://github.com/apps/your-app/installations/new
```

The frontend uses the access-status endpoint to explain when an installation
is limited to selected repositories. A user with no private repositories is
not treated as misconfigured merely because the private count is zero.

## Repository cache

Repository metadata is cached per user in Postgres. `GET /github/repos` reads
only available cached rows; it never waits on GitHub. Cache state is returned
with each page and becomes stale after 15 minutes.

`POST /github/repos/refresh` claims a per-user refresh, retrieves every
accessible GitHub repository page, and reconciles metadata transactionally.
Missing repositories are marked unavailable rather than deleted so historical
analysis rows remain readable.

New analyses require one successful repository sync but may use stale cached
data. Applied language and oldest-push-date filters are evaluated against the
cache, and starting analysis does not perform another repository-list request.

## Analysis history and exports

Every run is persisted in `analysis_jobs`; its generated repository results are
persisted in `repo_analyses`. The selected language filters are stored with the
run, so Results can be reopened without reanalysis.

Completed runs can be downloaded from:

```text
GET /analysis/:jobId/export?format=markdown
GET /analysis/:jobId/export?format=json
```

Exports contain the complete run. Raw AI provider responses are deliberately
excluded because they may contain sampled private source content.

## Commands

```sh
pnpm exec jest --runInBand
pnpm build
pnpm exec eslint "{src,apps,libs,test}/**/*.ts"
pnpm migration:run
pnpm eval:recorded
# Requires explicit acknowledgement and configured LLM provider credentials.
EVAL_LIVE=true pnpm eval:live
```

## Job execution and operations

Pass one selects candidates; pass two creates one durable execution row per
job/repository pair. Workers atomically claim rows, so duplicate BullMQ
delivery does not repeat an LLM call. Candidate failures expose only a safe
category and sanitized message to the job owner. Cancelling or terminally
settling a job releases its Redis active-analysis slot.

Prompts are screened and capped by `LLM_MAX_FILE_BYTES` and
`LLM_MAX_PROMPT_BYTES`. Stored provenance includes provider, model, prompt,
schema, scoring versions, latency, and repair status. `/metrics` publishes
bounded operational metrics; set `METRICS_BEARER_TOKEN` when it should require
a bearer token.

Deploy migrations once before rolling out API replicas:

```sh
docker compose -f ../docker-compose.prod.yml --profile migrate run --rm migrate
```
