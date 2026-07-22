# Job Management — Design

## Summary

Add endpoints to list, cancel, and retry analysis jobs, plus view BullMQ queue stats.

## API

### `GET /analysis` — List jobs

Returns paginated analysis jobs for the authenticated user.

| Query | Type | Default | Description |
|-------|------|---------|-------------|
| `status` | `AnalysisStatus` | all | Filter by job status |
| `page` | number | 1 | Page number |
| `perPage` | number | 20 | Items per page |

Response:
```json
{
  "jobs": [ { "id", "status", "candidateCount", "totalRepos", "completedCount", "failedCount", "createdAt", "updatedAt" } ],
  "total": 42,
  "page": 1,
  "perPage": 20
}
```

### `POST /analysis/:jobId/cancel` — Cancel a job

Cancels a running job. Behavior by current status:

| Status | Action |
|--------|--------|
| `queued` / `pass1_complete` | Set status to `cancelled` |
| `pass2_started` | Set status to `cancelled` + remove all pending BullMQ jobs for this `jobId` from the queue. Already-completed analyses are kept. |
| `pass2_complete` / `failed` / `cancelled` | 400 — cannot cancel a finished or already-cancelled job |

### `POST /analysis/:jobId/retry` — Retry a job

Resets a failed or cancelled job so `run-pass-2` can be called again. Sets status to `pass1_complete`, clears `error`, resets `completedCount` and `failedCount` to 0.

Returns 400 if the job is not in `failed` or `cancelled` state.

### `GET /analysis/queue-stats` — Queue stats

Returns BullMQ job counts for the pass2 queue:
```json
{
  "waiting": 12,
  "active": 3,
  "delayed": 0,
  "completed": 45,
  "failed": 2
}
```

## Entity

Add `'cancelled'` to `AnalysisStatus` union type in `analysis-job.entity.ts`.

## Service (AnalysisService)

New methods:
- `listJobs(userId, status?, page, perPage)` — paginated query
- `cancelJob(jobId)` — flip status, remove queue jobs for pass2
- `retryJob(jobId)` — reset job state
- `getQueueStats()` — delegate to BullMQ `getJobCounts()`

## Processor (AnalysisProcessor)

Add a check in `process()`: query the job entity, and if status is `cancelled`, skip processing (return early without error).

## Files to change

| File | Change |
|------|--------|
| `database/entities/analysis-job.entity.ts` | Add `'cancelled'` to `AnalysisStatus` |
| `analysis/analysis.service.ts` | Add `listJobs`, `cancelJob`, `retryJob`, `getQueueStats` |
| `analysis/analysis.controller.ts` | Add new endpoints |
| `jobs/analysis.processor.ts` | Skip cancelled jobs in `process()` |
