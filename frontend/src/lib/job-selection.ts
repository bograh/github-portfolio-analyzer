import type { JobListItem } from './api';

export function chooseRestoredJob(
  jobs: JobListItem[],
): JobListItem | null {
  return (
    jobs.find((job) => job.status === 'pass2_complete') ?? jobs[0] ?? null
  );
}
