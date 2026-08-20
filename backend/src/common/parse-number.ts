/**
 * Parse an env-style number. `ConfigService.get<number>()` does not coerce —
 * its generic is only a type assertion, so an unparsed `LLM_MAX_TOKENS=2048`
 * reaches the AWS SDK as the string `"2048"` and Bedrock rejects the request
 * with "STRING_VALUE cannot be converted to Integer".
 *
 * Unrecognised values throw rather than silently falling back, so a typo fails
 * at startup instead of on every analysis job.
 */
export function parseNumberEnv(
  value: unknown,
  key: string,
  fallback: number,
): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid number value for ${key}: ${value}`);
    }
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim();
    if (normalized === '') return fallback;

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) {
      throw new Error(
        `Invalid number value for ${key}: "${value}" (expected a number)`,
      );
    }
    return parsed;
  }

  throw new Error(
    `Invalid number value for ${key}: expected a number, got ${typeof value}`,
  );
}
