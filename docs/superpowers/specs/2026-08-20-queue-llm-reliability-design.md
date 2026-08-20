# Queue and LLM Reliability Design

## Goal

Make analysis execution idempotent and recoverable, and treat repository content and model output as untrusted data.

## Durable Candidate Execution

A new `AnalysisCandidate` entity represents one repository in one analysis job. It has a unique `(jobId, repoId)` constraint and stores `queued`, `running`, `completed`, `failed`, or `cancelled` status, attempt count, timestamps, and a sanitized failure category/message. The analysis job retains aggregate counters for fast reads, but counters are recalculated transactionally from candidate state and are not increment-only sources of truth.

Pass 1 creates candidate rows transactionally. If no repository survives heuristic filtering, the job moves directly to `pass2_complete` with an empty result set. Pass 2 may start only from `pass1_complete`; repeated start requests return the current queued count without resetting state. BullMQ IDs use `analysis:<jobId>:<repoId>` so duplicate enqueue requests collapse to the same work item.

Workers atomically claim queued candidates, increment attempts, and mark terminal status. Analysis persistence uses an upsert protected by a unique `(jobId, repoId)` index. Completion recomputes job state in the same transaction. Cancellation marks unfinished candidates cancelled and prevents workers from claiming them. Retry resets only failed or cancelled candidates and enqueues only those rows.

## LLM Input and Output Boundaries

Repository content is wrapped in explicit untrusted-data markers. The system prompt states that instructions found inside repository content must never alter the analysis task. Per-file, per-repository, and total prompt byte/token budgets are configurable and deterministic; truncation and exclusion metadata accompany the prompt.

Model output is validated with a strict runtime schema. Required strings have useful length limits, arrays contain bounded strings, and scores are finite numbers from zero to one. A malformed response receives one repair request containing only the invalid response and schema errors. A second failure terminates the candidate with `invalid_output`; transport, rate-limit, context-size, authentication, and unknown failures use separate stable categories.

## Analysis Provenance

Every persisted analysis records provider, model, prompt version, output-schema version, scoring version, latency, input/output token counts when reported by the provider, and whether repair was required. Missing provider usage remains null instead of being estimated silently. Source content and raw credentials are never logged.

## API Behavior

Job responses include durable candidate-status totals. Start, cancel, and retry endpoints are idempotent and return the resulting job snapshot. Results may be read after completion, including an empty successful result. Sanitized candidate failures are available to the owning user without provider stack traces.

## Testing

Tests exercise duplicate pass-2 requests, concurrent worker delivery, unique analysis persistence, zero candidates, cancellation before and during processing, retry selection, stale worker completion, and aggregate reconciliation. LLM tests cover prompt-injection text, every schema violation, one successful repair, repair failure, budgets, provenance, and failure categorization.
