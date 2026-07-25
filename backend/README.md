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
```
