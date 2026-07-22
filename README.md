# Github Portfolio Analyzer

Connects to a user's GitHub account, pulls all their repos, uses AI to understand
what each project does, and produces a ranked shortlist of portfolio-worthy projects.
See [PRD.md](./PRD.md).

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
