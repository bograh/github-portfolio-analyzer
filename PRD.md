# PRD: GitHub Portfolio Analyzer

## 1. Summary

A web app that connects to a user's GitHub account, pulls all their repositories (public and private), uses AI to understand what each project actually does, and produces a ranked, summarized shortlist of the strongest projects to feature on a resume or portfolio site.

## 2. Problem

Developers accumulate dozens to hundreds of repos over time — side projects, coursework, forks, abandoned experiments, work in progress. Manually reviewing all of them to decide what's portfolio-worthy is tedious and easy to get wrong (recency bias, forgetting good older work, no objective read on "is this actually impressive"). This tool automates the review and gives a defensible, AI-generated case for 3-4 standout projects.

## 3. Goals

- Pull the complete repo list for a connected GitHub account (public + private).
- Analyze each candidate repo well enough to describe, in plain English, what it does and how it's built.
- Score and rank repos objectively.
- Surface a top 10, then help narrow to 3-4 final picks with resume-ready summaries.

### Non-goals (v1)

- Automatically publishing to a portfolio site or resume file (export only).
- Multi-user/team review workflows.
- Continuous background monitoring of new commits (v1 is run-on-demand).

## 4. Users

Individual developers who want an objective, low-effort way to figure out which of their own repos are worth showcasing.

## 5. High-level flow

1. User connects their GitHub account via a GitHub App (OAuth).
2. Backend fetches the full repo list (paginated, includes private repos the token has access to).
3. **Pass 1 — cheap scoring:** score every repo using metadata only (no file content fetched): recency, size, language, fork/archived status, README presence/quality. This narrows the full list to a candidate pool (~20-30 repos).
4. **Pass 2 — deep AI analysis:** for the candidate pool only, fetch file tree + README + manifest files + a sampled set of core source files, then send to an OpenAI-compatible LLM API for structured analysis (purpose, tech stack, architectural patterns, completeness, notable qualities).
5. Rank the candidate pool using the AI analysis output; present the top 10.
6. User reviews the top 10 and manually selects/pins 3-4 for their final portfolio, each with a generated summary and draft resume bullet.

## 6. Why a two-pass pipeline

Analyzing every single repo in full is expensive and slow — it risks GitHub's authenticated rate limit (5,000 requests/hour) and burns AI budget on repos that were never portfolio candidates (forks, class assignments, dead experiments). The cheap metadata pass filters the field down before any expensive file-content fetch or AI call happens.

## 7. System architecture

### Frontend
- **Next.js** (App Router) + Tailwind.
- Views: connect screen → live progress while analysis runs → sortable/filterable results grid → portfolio selection view with export.

### Backend
- **NestJS** (TypeScript) — chosen for its modular, decorator-based, DI structure, which maps closely to Spring Boot conventions.
- Modules:
  - `AuthModule` — GitHub OAuth callback, token encryption/storage.
  - `GithubModule` — Octokit wrapper; repo listing, tree/content fetching.
  - `AnalysisModule` — orchestrates pass 1 and pass 2, calls the LLM via an OpenAI-compatible API.
  - `ScoringModule` — ranking/heuristics logic.
  - `JobsModule` — async job orchestration (BullMQ), since a full run across 20-30 repos won't complete within one HTTP request.

### Auth
- **GitHub App** (not a plain OAuth App) — higher rate limits, fine-grained repo permissions (contents: read-only), and the user can review/revoke access later.

### Data layer
- **Postgres**:
  - `users`
  - `github_connections` (encrypted access token)
  - `repos` (cached raw metadata)
  - `repo_analyses` (AI output: purpose, stack, complexity score, resume-readiness score, generated summary)
  - `analysis_jobs` (run/job status tracking)
- **Redis + BullMQ** — job queue for pass 2 processing, with retry/backoff for GitHub or Claude API rate limits.

### AI
- **OpenAI-compatible API** (e.g. OpenAI, or any provider exposing the same `/v1/chat/completions`-style interface — Groq, Together, a self-hosted vLLM endpoint, etc.). Use the `response_format: { type: "json_object" }` / JSON-mode option where supported, prompted for structured JSON output (purpose, stack, patterns, completeness, standout qualities), to keep results parseable without regex-scraping prose.
- Keep the base URL, API key, and model name in config/env vars so the provider can be swapped without code changes.

## 8. Scoring model

### Pass 1 — heuristic score (metadata only)
- Recency (commit activity in the last 12 months weighted higher).
- Substance (excludes trivial/tutorial-sized repos).
- Language/dependency diversity.
- Excludes forks and archived repos by default (configurable).
- README quality as a signal (length, non-boilerplate content).

### Pass 2 — AI-derived score (deep read)
- Does it solve a real problem vs. follow a tutorial?
- Architectural sophistication (service structure, tests, CI config, sensible organization).
- Completeness — is it finished enough to demo or screenshot?
- Uniqueness relative to generic/common project patterns.

### Output per repo
- 2-3 sentence plain-English summary.
- Tech stack tags.
- Draft resume bullet.
- Composite score used for top-10 ranking.

## 9. Deep-read strategy (token/cost management)

For candidate-pool repos, avoid dumping entire repos into the prompt:
1. Fetch the full file tree (one API call).
2. Always include README, manifest/config files, and entry points (e.g. `main.go`, `index.ts`, `Application.java`).
3. Sample the 5-10 largest/most-central source files by directory depth and import relationships, not randomly.
4. Send structure + sampled content to the LLM via the OpenAI-compatible API, requesting structured JSON output.

## 10. Build phases

1. GitHub App + OAuth flow; basic repo listing.
2. Pass 1 scoring; validate the candidate pool looks reasonable on a real account.
3. Pass 2 deep-read + LLM analysis for a single repo end-to-end.
4. Wire pass 2 into BullMQ so it runs async across the full candidate pool.
5. Ranking logic + top-10 results UI.
6. Manual override support (pin/star repos regardless of score) + final export (resume bullets, portfolio-ready summaries).

## 11. Open questions

- **One-shot vs. recurring:** should this run once and export results, or stay connected and re-run as new commits land? Affects whether caching/incremental re-analysis is worth building in v1.
- **Export format:** Markdown, JSON, or direct portfolio-site integration (e.g. writing to ograh.xyz)?
- **Repo privacy handling:** any repos that should be excluded by default (e.g. employer-owned private repos with restrictive terms)?
- **LLM provider/model choice:** which OpenAI-compatible provider and model to default to — affects cost, context window (relevant for pass 2's sampled-file payloads), and JSON-mode reliability.

## 12. Risks

- GitHub API rate limits on accounts with very large repo counts — mitigated by the two-pass filter.
- AI cost scaling with repo count/size — mitigated by sampling strategy in pass 2.
- Heuristic scoring disagreeing with the user's own judgment — mitigated by manual pin/override in the final selection step.
