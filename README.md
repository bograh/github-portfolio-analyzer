# Github Portfolio Analyzer

Connects to a user's GitHub account, pulls every repository available to the
GitHub App installation, uses AI to understand each project, and produces a
ranked shortlist of portfolio-worthy work. See [PRD.md](./PRD.md).

Analysis runs are stored in Postgres. Users can reopen historical results,
filter new runs by one or more repository languages, pin portfolio candidates,
and download a complete run as Markdown or JSON.

## Structure

- `frontend/` — Next.js (App Router) + Tailwind. Views: connect → analysis progress → results grid → portfolio selection.
- `backend/` — NestJS (TypeScript). Modules: `auth` (GitHub App OAuth), `github` (Octokit), `analysis` (two-pass pipeline + LLM), `scoring` (heuristics/ranking), `jobs` (BullMQ). TypeORM + Postgres entities in `src/database/entities/`.
- `docker-compose.yml` — Postgres + Redis for local development.

## Quickstart

```sh
docker compose up -d                       # Postgres + Redis

cd backend && cp .env.example .env         # fill in GitHub App + LLM values
pnpm start:dev                             # API on :3001

cd frontend && cp .env.example .env.local
pnpm dev                                   # UI on :3000
```

Both projects use **pnpm**.

## Private repositories

GitHub App user tokens can only see repositories accessible to both the user
and the installed app. In the GitHub App settings:

1. Grant **Contents** read access.
2. Install the app on the user's account or organization.
3. Choose **All repositories**, or explicitly include each private repository
   that should be analyzed.
4. Set `GITHUB_APP_INSTALL_URL` in the backend environment so the UI can link
   users to GitHub when installation access is limited.

The application explicitly requests all public and private repositories across
owner, collaborator, and organization affiliations, but it cannot override the
repository selection made in GitHub.

## Repository cache and filters

Repository metadata is cached per connected user in Postgres. Cached data is
considered fresh for 15 minutes; stale data renders immediately while a
background GitHub refresh runs. Use **Refresh from GitHub** to force a complete
metadata reconciliation at any time.

Repositories that are no longer accessible are marked unavailable for new
analysis without deleting historical Results or exports.

On the Repositories page, choose languages and an optional oldest-push date,
then select **Apply filters**. Cards and summary statistics show that applied
scope. **Analyze selected repos** uses the same cached selection and does not
repeat the GitHub repository-list request.

## Verification

```sh
cd backend
pnpm exec jest --runInBand
pnpm build

cd ../frontend
pnpm test:run
pnpm lint
pnpm build
```
