# Repository Cache and Filter Design

**Date:** 2026-07-25

## Summary

Make the Repositories page fast after its first successful GitHub sync by using
Postgres as the durable repository cache. Separate repository filtering from
analysis submission so users can apply language and date filters, see the exact
matching repositories, and then analyze that same applied selection.

## Goals

- Render cached repositories without waiting for GitHub pagination.
- Refresh when no successful sync exists and automatically refresh cache data
  older than 15 minutes.
- Let users explicitly request a fresh GitHub sync.
- Make repository refreshes safe for private repositories and multiple users.
- Let users apply language and oldest-push-date filters to repository cards and
  summary statistics.
- Ensure analysis uses exactly the applied cached repository selection without
  making another GitHub repository-list request.
- Preserve usable cached data when a background or explicit refresh fails.

## Non-goals

- Caching repository source files, README contents, or generated LLM context.
- Automatically starting analysis after filters are applied.
- Real-time GitHub webhooks or immediate cache invalidation after every GitHub
  change.
- Redis response caching.
- Changing the existing 15-minute freshness interval at runtime.

## Chosen Approach

Postgres is the repository cache and source of truth for both the Repositories
page and analysis input. Redis and browser storage are not used as repository
caches.

This approach reuses the durable `repos` table, survives application restarts,
and gives the UI and analysis pipeline one consistent snapshot. GitHub remains
the upstream authority, but it is contacted only by cache-refresh operations
and by later per-repository content reads during deep analysis.

## Data Model

### GitHub connection sync state

Add two nullable timestamps to `github_connections`:

- `lastRepoSyncAt`: completion time of the most recent successful full
  repository sync;
- `repoSyncStartedAt`: start time of an in-progress sync.

The cache is stale when `lastRepoSyncAt` is absent or more than 15 minutes old.
`repoSyncStartedAt` provides an atomic per-user refresh claim. A claim older
than five minutes is considered abandoned and may be replaced, preventing a
crashed process from blocking refreshes permanently.

Only a successful full reconciliation updates `lastRepoSyncAt`. Failures clear
the active claim but preserve the previous successful timestamp and repository
rows.

### Repository ownership

Repository rows are cached per application user. Replace the global unique
constraint on `Repo.githubId` with a composite unique constraint on
`(ownerId, githubId)`.

Add an `available` boolean to repository rows, defaulting to `true`. Cached
reads and new analyses include only available rows.

This is required because two connected users may both access the same
organization repository. A refresh for one user must never transfer ownership
of, overwrite, or delete another user's cached row.

Existing rows retain their current owner during migration. All repository
reads, upserts, filtering, reconciliation, and analysis queries must include
the authenticated user's ID. Repositories no longer returned by GitHub are
marked unavailable instead of physically deleted because `repo_analyses`
references them; historical Results and exports must remain intact.

### Analysis filter snapshot

Add a nullable `selectedSince` date to `analysis_jobs`. New jobs store the
applied oldest-push date alongside `selectedLanguages`; existing jobs default
to `NULL`, meaning no recorded date constraint.

Job status, history, results, and exports expose this value so a completed run
continues to describe the cached repository scope that produced it.

## Backend API and Cache Flow

### Read cached repositories

`GET /github/repos` becomes a database-backed endpoint. It keeps the existing
pagination parameters and returns cached repository metadata plus cache state:

```json
{
  "repos": [],
  "hasMore": false,
  "sync": {
    "lastSyncedAt": "2026-07-25T12:00:00.000Z",
    "stale": false,
    "refreshing": false
  }
}
```

This endpoint never waits on GitHub. It scopes rows to the authenticated user,
orders them by most recent push, and returns a stable page from Postgres.

The existing GitHub listing logic becomes an internal upstream-fetch method
rather than the implementation of the cached read endpoint.

### Refresh cached repositories

Add `POST /github/repos/refresh`.

The refresh operation:

1. Atomically claims the current user's connection when no live refresh claim
   exists.
2. Fetches every accessible repository page from GitHub with
   `visibility=all` and all supported affiliations.
3. Maps public/private metadata.
4. Reconciles the user's cache in a database transaction:
   - insert new repositories;
   - update existing repositories;
   - mark returned repositories available;
   - mark rows no longer returned for that user unavailable.
5. Sets `lastRepoSyncAt`, clears `repoSyncStartedAt`, and returns the new count
   and sync timestamp.

If another refresh is active, return a conflict response that the frontend
treats as "refresh already in progress." The frontend then reloads cache state
rather than issuing parallel GitHub requests.

An empty GitHub response is a valid successful reconciliation and marks all of
that user's cached repository rows unavailable. A GitHub error is not treated
as an empty response and must not change availability.

### Automatic refresh

On Repositories page load:

1. Read every cached repository page.
2. Render cached repositories immediately when any exist.
3. If the cache is stale, start one background refresh.
4. Reload cached pages after a successful refresh.

When no successful sync exists, the page shows a first-sync loading state while
the refresh runs. If that refresh fails, show the normal empty error/retry
state. A successful fresh sync that contains zero repositories is not
automatically repeated.

When stale cache exists and refresh fails, retain the cached cards and show a
non-blocking warning or toast with a retry action.

The explicit **Refresh from GitHub** action always attempts the refresh,
regardless of cache age. Its loading state prevents duplicate clicks.

## Analysis Data Flow

Starting analysis no longer calls GitHub's repository-list endpoint or
performs an upsert refresh.

The backend creates the job from cached `repos` rows scoped by:

- authenticated user ID;
- the applied language list, including `NULL` for Unknown;
- the optional oldest push date.

If the user has no successful cache sync, starting analysis fails with an
actionable response instructing them to refresh repositories first. If the
cache is stale, analysis may still proceed because the user explicitly
approved cached-snapshot semantics.

The job persists the applied languages and the new `selectedSince` value.
Candidate counts, history, and exports therefore remain aligned with the
repository set shown immediately before analysis.

Deep analysis may continue fetching repository trees and file contents from
GitHub. This design caches repository listings and metadata, not source
content.

## Repositories Page Interaction

The page maintains separate draft and applied filter state.

### Draft filters

- Language chips change draft language selections.
- The oldest-push-date input changes the draft date.
- Selecting or clearing languages does not contact GitHub.
- Language choices are derived from the full cached repository set, not the
  currently filtered cards.

### Apply filters

An **Apply filters** button commits the draft language/date values. The page
then recomputes locally:

- visible repository cards;
- matching repository count;
- total stars;
- top language;
- recent-push count.

The UI shows the matching count near the filter controls so the scope is clear.
Applying an empty language selection is allowed for viewing and produces zero
matches, but analysis remains disabled.

### Analyze applied selection

Rename the primary action to **Analyze selected repos**. It sends only the
applied languages and applied date.

If draft controls differ from applied controls:

- show that filters have unapplied changes;
- disable **Analyze selected repos**;
- keep displaying results for the last applied filters.

This prevents the visible cards, button label, and analysis request from
describing different repository sets.

The analysis action is also disabled when the applied result contains zero
repositories.

### Refresh and filter preservation

After a successful GitHub refresh:

- preserve draft and applied languages that still exist;
- remove selections that no longer exist;
- preserve the selected date;
- recompute visible cards from the refreshed cache;
- report removed language selections non-disruptively.

Newly discovered languages appear as available but are not silently added to a
custom selection. When the prior selection represented "all languages," new
languages are included so "all" retains its meaning.

## Error Handling and Security

- Never log or return access tokens.
- Every cached repository and connection query is user-scoped.
- Refresh reconciliation is transactional and cannot alter another user's
  rows.
- A failed upstream request preserves cached rows.
- A stale cache is clearly labeled but remains usable.
- Installation-access guidance remains separate from cache freshness.
- Invalid pagination and refresh requests use validated DTOs/pipes rather than
  unbounded numeric parsing.

## Testing

### Backend

- Cached reads never invoke GitHub.
- Cached reads are paginated, ordered, and user-scoped.
- A missing or stale cache is reported correctly.
- A fresh cache is not marked stale.
- Explicit refresh fetches all GitHub pages.
- Refresh upserts new and changed rows.
- Refresh marks only missing rows belonging to the current user unavailable.
- Historical analyses remain readable after a repository becomes unavailable.
- Shared GitHub repository IDs remain isolated by user.
- Failed refresh preserves existing rows and successful-sync metadata.
- Concurrent refresh claims do not duplicate upstream work.
- Analysis uses cached user-scoped repositories without listing GitHub repos.
- Analysis applies language, Unknown, and date filters to cached rows.
- Analysis rejects a user with no successful repository sync.

### Frontend

- Cached repositories render before a stale background refresh completes.
- Fresh cache does not trigger automatic refresh.
- Missing successful-sync metadata or a stale cache triggers one refresh.
- Explicit refresh reloads cards and sync metadata.
- Language/date changes do not alter cards before Apply.
- Apply updates cards, counts, and statistics.
- Unapplied changes disable analysis.
- Analyze submits exactly the applied filters.
- Zero matches disables analysis.
- Refresh preserves valid selections and reports removed selections.

## Acceptance Criteria

- Returning to Repositories with a fresh cache does not call GitHub's
  repository-list endpoint.
- A stale cache renders immediately and refreshes in the background.
- The user can force a GitHub refresh.
- Repository cache rows cannot leak or move between users.
- Applying languages/date visibly filters cards and summary statistics.
- The analysis request always matches the applied, visible repository scope.
- Starting analysis does not repeat the repository-list refresh.
