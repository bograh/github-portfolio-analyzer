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

## LLM provider

`LLM_USE_BEDROCK` selects how completions are sent:

| `LLM_USE_BEDROCK` | Transport | Required env |
| --- | --- | --- |
| `false` (default) | OpenAI-compatible `/v1/chat/completions` | `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` |
| `true` | AWS Bedrock native Converse API | `AWS_REGION`, `LLM_MODEL` |

Use Bedrock mode for models that expose no chat-completions endpoint — Converse
works with every Bedrock text model. In that mode `LLM_MODEL` is a Bedrock model
id or inference-profile ARN (e.g.
`us.anthropic.claude-sonnet-4-5-20250929-v1:0`), and credentials come from the
default AWS chain (IAM role, instance profile, `~/.aws/credentials`) unless
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` are set explicitly.
`LLM_MAX_TOKENS` (default 2048) and `LLM_TEMPERATURE` (default 0) tune Bedrock
inference.

Converse has no portable JSON mode, so in Bedrock mode the analysis JSON is
extracted from the response text — a model that wraps its object in code fences
or preamble still parses. The wrong-mode failure is loud: the missing env vars
for the selected transport are rejected at startup.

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

## Production operations

Run schema migrations exactly once before API rollout. The production Compose
file provides a one-shot migration profile:

```sh
docker compose -f docker-compose.prod.yml --profile migrate run --rm migrate
docker compose -f docker-compose.prod.yml up -d
```

`/health/live` checks process liveness; `/health/ready` additionally requires
Postgres and Redis. `/metrics` exposes bounded Prometheus metrics; set
`METRICS_BEARER_TOKEN` to protect it. Expensive operations are Redis-limited:
repository refreshes default to 6/hour, analysis starts to 10/day, and each
user has at most 2 active analyses. Limits are configurable through the
backend environment.

Analysis prompts are screened, isolated as untrusted data, and bounded by
`LLM_MAX_FILE_BYTES` and `LLM_MAX_PROMPT_BYTES`. Each result records provider,
model, prompt/schema/scoring versions, latency, and whether a repair attempt
was needed. Raw provider output is never returned in exports or logs.

Synthetic quality checks never send repository data to a live provider:

```sh
cd backend
pnpm eval:recorded
EVAL_LIVE=true pnpm eval:live # explicit opt-in only
```
