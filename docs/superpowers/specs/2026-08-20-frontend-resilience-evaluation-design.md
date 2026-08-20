# Frontend Resilience and Analysis Evaluation Design

## Goal

Keep the interface truthful and recoverable during API failures, and make analysis-quality changes measurable before release.

## API and Request State

The frontend API layer classifies failures as unauthenticated, forbidden, invalid request, rate limited, server, network, timeout, or aborted. `checkAuth` returns unauthenticated only for HTTP 401; network and server failures propagate to a retryable application error state.

A focused shared request-state utility deduplicates concurrent GETs, aborts obsolete requests, and applies bounded exponential retries only to safe GET requests on network errors and retryable server statuses. Mutations are never retried automatically. Existing repository data remains visible during refresh failures, and all panels expose an accessible retry action.

The implementation remains dependency-light and uses React hooks around the existing API module rather than adopting a second application framework. Cache keys include endpoint and query parameters, and authenticated data is cleared on logout.

## Consent User Experience

The repository panel contains a separate private-analysis setting. Disabled private repositories remain visible with an excluded indicator. Enabling requires an explicit confirmation that selected source files will be sent to the configured provider; revoking takes effect immediately for future runs.

The applied-selection summary shows public count, private eligible count, and private excluded count. The start button cannot submit private repositories until consent is active. Keyboard operation, focus management, status announcements, and error messaging follow the existing accessible component patterns.

## Evaluation Harness

Versioned synthetic fixtures describe repository context, ground-truth facts, expected schema properties, and pairwise or ordered human ranking judgments. No real private repository content is committed. Deterministic CI tests use recorded model outputs to measure schema-validity rate, ranking agreement, unsupported factual assertions, prompt size, and simulated cost/latency budgets.

An opt-in live command runs the same fixtures through the configured provider and writes a timestamped JSON and Markdown report under an ignored output directory. Live evaluation never runs in required CI and requires explicit provider credentials. Thresholds are versioned in the fixture manifest and regressions cause deterministic CI failure.

Production analyses persist prompt, schema, scoring, provider, and model versions. The evaluation report uses the same scoring and validation modules as production so it tests actual behavior rather than a parallel implementation.

## Testing

Frontend tests cover error classification, retry eligibility, request deduplication, abort behavior, cached-data preservation, logout cache clearing, consent confirmation/revocation, selection counts, and accessible announcements. Evaluation tests cover each metric, threshold pass/fail behavior, report serialization, and the guarantee that live-provider execution is opt-in. The normal frontend lint, test, and production build commands remain the release gate.
