# Analysis Access, Filtering, History, and Export Design

**Date:** 2026-07-25

## Summary

Improve the GitHub Portfolio Analyzer so it retrieves every repository the
connected GitHub App installation permits, lets users analyze repositories in
one or more selected languages, restores durable analysis history in the UI,
repairs the Analysis and Results panels, and exports a complete historical
analysis as Markdown or JSON.

Email delivery is not part of this release.

## Goals

- Retrieve public and private repositories accessible to both the user and the
  GitHub App installation.
- Explain when GitHub App installation settings prevent access to private
  repositories.
- Let users select multiple repository languages, with every discovered
  language selected by default.
- Enforce language filters in the backend analysis pipeline.
- Preserve each run and its selected languages in Postgres.
- Restore historical jobs and results after a page reload without rerunning
  analysis.
- Repair the Analysis and Results panel state flow and React lifecycle issues.
- Export the complete selected run in Markdown and JSON.
- Enforce user ownership for all job-specific operations.

## Non-goals

- Sending exports by email.
- Automatically changing a user's GitHub App repository selections.
- Replacing the existing analysis pipeline or job queue.
- Creating immutable snapshots of every source file read during an analysis.
- Reanalyzing repositories automatically when their GitHub content changes.

## Architecture

The implementation extends the current `AnalysisJob`, `Repo`, and
`RepoAnalysis` model rather than introducing a second run abstraction.
`AnalysisJob` remains the durable run record, while `RepoAnalysis` remains the
durable per-repository result.

Each new analysis job stores the selected language names. The backend filters
the user's cached repositories before heuristic scoring, so excluded languages
cannot enter the candidate pool or pass 2. Existing jobs remain readable
through backward-compatible database defaults.

The dashboard owns the selected job identifier. It restores that selection
from the history API on load, preferring the newest completed job and otherwise
using the newest job. Analysis and Results panels consume this shared selection
instead of maintaining competing run identities.

## Data Model

### Repository

Add a `private` boolean field to `repos`, defaulting to `false`. It reflects
GitHub's repository visibility response and allows the UI and tests to verify
that private repositories were retrieved.

### Analysis job

Add a `selectedLanguages` JSON array of `(string | null)[]` to
`analysis_jobs`, defaulting to an empty array for existing rows. For historical
rows, an empty array means the filter was not recorded. For new jobs, the
frontend submits every currently selected language explicitly and the backend
rejects an empty array.

The existing `totalRepos` field records the number of repositories remaining
after the selected-language filter is applied. Job list responses expose
`selectedLanguages` so a historical run shows its original scope.

### Repository analysis

No schema change is required. Existing `repo_analyses` rows already preserve
the generated purpose, stack, qualities, scores, summary, resume bullet, raw
response, pin state, and owning job.

## GitHub Repository Access

Repository listing calls explicitly request:

- `visibility=all`
- `affiliation=owner,collaborator,organization_member`
- pagination ordered by most recently pushed

The list operation maps GitHub's `private` field and continues pagination until
the API returns a short page. Date filtering remains supported.

GitHub App user tokens only expose resources accessible to both the user and
the installed app. The application cannot elevate this access. The backend
inspects the user's installations for this GitHub App. Authentication and
repository responses expose enough connection status to distinguish:

- the app is installed with access to all repositories;
- the app is installed for only selected repositories;
- no usable installation is visible to the current authorization.

The UI displays an actionable access notice with the configured GitHub App
installation URL when access is limited to selected repositories or no usable
installation is found. A zero private-repository count alone is not treated as
an error because the user may not own any private repositories. No token,
repository content, or private repository name is written to logs or export
metadata unless that repository is part of the selected analysis.

## Language Filtering

The Repositories panel derives a sorted, unique list of non-null languages from
the fetched repository metadata. Every language is selected initially. Users
can select or clear multiple languages before starting analysis.

The start-analysis request sends a JSON body:

```json
{
  "since": "2026-01-01",
  "languages": ["TypeScript", "Go"]
}
```

`since` is optional. `languages` is a required, non-empty array containing
unique non-empty strings and/or `null`. Repository language matching is exact
and case-sensitive because the values originate from GitHub's normalized
language names.

Repositories with no detected primary language appear under an `Unknown`
choice. Selecting `Unknown` sends `null` in the API DTO rather than overloading
a possible real language name. The backend maps that choice to
`Repo.language IS NULL`.

The backend applies the selected-language filter after refreshing repository
metadata and before pass 1 scoring. Candidate count, total repository count,
history, and exports all reflect the filtered run.

## Analysis History and Authorization

Analysis jobs and repository analyses are already persisted. The missing
behavior is retrieval and selection in the dashboard.

On authenticated dashboard initialization:

1. Fetch the user's job history.
2. Select the newest completed job if one exists.
3. Otherwise select the newest job.
4. Leave the user on the Repositories panel unless they explicitly navigate or
   have just started an analysis.

The Analysis panel always renders the history list, even when no job is
selected. Selecting a queued or running job displays progress. Selecting a
completed job navigates directly to Results. Failed and cancelled jobs remain
selectable and expose retry actions.

The Results panel displays persisted results for any completed historical job.
It shows a clear incomplete-state message when a selected run has not completed
instead of rendering an empty result set.

Every endpoint that accepts a job identifier scopes its query by both `jobId`
and the authenticated `userId`. This includes status, pass 2, cancellation,
retry, results, pinning, portfolio retrieval, and export. A job owned by
another user is reported as not found.

## Analysis and Results UI Repair

The current panels trigger synchronous state changes from effects and make
history inaccessible when no job is selected. Data loading will be reorganized
around stable callbacks or a small dashboard data hook so effects only
synchronize external requests and subscriptions.

The repaired flow must:

- avoid cascading render loops;
- reset polling when the selected job changes;
- trigger pass 2 once for an eligible job;
- stop polling terminal jobs;
- refresh history after job state changes;
- keep history visible without a current selection;
- navigate the View Results action to the Results panel;
- preserve clear loading, empty, cancelled, failed, and partial-failure states;
- pass the configured React and Next.js lint rules.

## Complete Analysis Export

The export endpoint downloads every persisted repository analysis for the
selected job, ordered by rank/composite score. Pinned state is included as
metadata but does not limit the export.

### Markdown

The Markdown document contains:

- analysis date and job identifier;
- job status and selected language filters;
- total, candidate, completed, and failed counts;
- ranked repository sections;
- public/private visibility;
- repository name and GitHub link;
- composite, complexity, and resume-readiness scores;
- purpose and summary;
- technology stack;
- architectural patterns and completeness;
- notable qualities;
- resume bullet;
- pinned state.

### JSON

The JSON document exposes a stable top-level schema:

```json
{
  "schemaVersion": 1,
  "job": {
    "id": "uuid",
    "createdAt": "ISO-8601",
    "status": "pass2_complete",
    "selectedLanguages": ["TypeScript"],
    "totalRepos": 12,
    "candidateCount": 12,
    "completedCount": 12,
    "failedCount": 0
  },
  "repositories": []
}
```

Each repository entry contains the same analysis information as Markdown.
`rawAiResponse` is excluded because it may contain sampled private source
content or provider-specific data and is not required for the user-facing
analysis.

Download filenames use
`github-portfolio-analysis-YYYY-MM-DD-<short-job-id>.md` or `.json`.

## Error Handling

- Invalid language input returns a validation error before creating a job.
- A filter matching no repositories produces a clear validation response and
  does not enqueue pass 2 work.
- Missing GitHub connection or inaccessible private repositories produces an
  actionable connection/access message without exposing token details.
- Historical jobs owned by another user return not found.
- Export is available only for completed jobs; incomplete jobs return a
  conflict-style validation error explaining their current status.
- A completed job with permanently failed candidates remains exportable, with
  failed counts included.
- Network and queue failures retain the existing durable failed-job behavior.

## Testing

Backend unit and controller tests cover:

- explicit all-visibility and affiliation parameters;
- private repository mapping and persistence;
- multi-page repository retrieval;
- validation and persistence of selected languages;
- filtering known languages and the `Unknown` selection;
- empty-filter behavior;
- job history ordering and filter metadata;
- job ownership on every job-specific operation;
- Markdown export of the complete run;
- JSON schema and complete-run export;
- rejection of export for incomplete jobs.

Frontend component tests cover:

- all languages selected by default;
- multi-language selection submitted with a new analysis;
- history visible with no selected job;
- restoring the latest completed run;
- active-job progress navigation;
- completed-job Results navigation;
- persisted results after reload;
- Markdown and JSON download actions;
- GitHub App private-access guidance.

Verification includes backend tests, backend build, frontend tests, frontend
lint, and frontend production build.

## Migration and Compatibility

A TypeORM migration adds `repos.private` and
`analysis_jobs.selectedLanguages` with safe defaults. The frontend tolerates
older history responses that omit these fields during a rolling deployment.
No existing analysis rows are deleted or rewritten.

## Success Criteria

- A correctly installed and authorized GitHub App retrieves accessible public
  and private repositories across all pages.
- The UI clearly explains when GitHub installation access prevents private
  repositories from appearing.
- Users can select multiple languages and only matching repositories are
  analyzed.
- Reloading the application preserves access to previous jobs and results.
- Analysis and Results panels pass lint, build, and interaction tests.
- A completed historical job downloads as complete Markdown and JSON analysis
  files.
- One user cannot read or mutate another user's analysis by supplying its job
  identifier.
