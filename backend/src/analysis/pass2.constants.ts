/** BullMQ queue name for the pass 2 deep-read/LLM analysis jobs. */
export const PASS2_QUEUE = 'analysis-pass-2';

/** Payload for a single pass 2 job (one candidate repo). */
export interface Pass2JobData {
  jobId: string;
  repoId: string;
}
