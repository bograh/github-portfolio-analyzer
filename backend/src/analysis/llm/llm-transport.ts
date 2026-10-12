/**
 * A single completion transport: takes a system + user prompt and returns the
 * model's raw text response. Implementations wrap one provider API so
 * `LlmService` stays free of provider details (prompting, retry and JSON
 * parsing are shared across all of them).
 */
export interface LlmTransport {
  /** Human-readable name, used in startup logs. */
  readonly name: string;

  /** Send one completion request and return the raw assistant text. */
  complete(systemPrompt: string, userPrompt: string): Promise<string>;

  /**
   * Whether an error thrown by `complete` is a rate-limit/throttle that is
   * worth retrying with backoff. Provider error shapes differ, so each
   * transport classifies its own.
   */
  isRateLimited(error: unknown): boolean;

  /**
   * Whether an error means the account's spend budget/quota is exhausted.
   * These also tend to arrive as 429s but will not clear with a short
   * backoff, so they must not be retried.
   */
  isBudgetExceeded(error: unknown): boolean;
}
