import { describe, expect, it } from 'vitest';
import type { AnalysisStatus, JobListItem } from './api';
import { chooseRestoredJob } from './job-selection';

function job(status: AnalysisStatus, createdAt: string): JobListItem {
  return {
    id: `${status}-${createdAt}`,
    status,
    candidateCount: 1,
    totalRepos: 1,
    completedCount: status === 'pass2_complete' ? 1 : 0,
    failedCount: 0,
    selectedLanguages: ['TypeScript'],
    selectedSince: null,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('chooseRestoredJob', () => {
  it('prefers the newest completed job', () => {
    expect(
      chooseRestoredJob([
        job('pass2_started', '2026-07-25T12:00:00Z'),
        job('pass2_complete', '2026-07-24T12:00:00Z'),
      ])?.status,
    ).toBe('pass2_complete');
  });

  it('falls back to the newest job when none completed', () => {
    expect(
      chooseRestoredJob([
        job('pass2_started', '2026-07-25T12:00:00Z'),
        job('failed', '2026-07-24T12:00:00Z'),
      ])?.status,
    ).toBe('pass2_started');
  });

  it('returns null for empty history', () => {
    expect(chooseRestoredJob([])).toBeNull();
  });
});
