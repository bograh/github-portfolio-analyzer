/** Env keys the app cannot start without. Validated at bootstrap. */
const REQUIRED_ENV_KEYS = [
  'DATABASE_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'GITHUB_APP_CLIENT_ID',
  'GITHUB_APP_CLIENT_SECRET',
  'GITHUB_OAUTH_CALLBACK_URL',
  'TOKEN_ENCRYPTION_KEY',
  'LLM_BASE_URL',
  'LLM_API_KEY',
  'LLM_MODEL',
] as const;

/**
 * ConfigModule `validate` hook: fail fast at startup if any required env var is
 * missing, rather than surfacing confusing errors deep in a request later.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const missing = REQUIRED_ENV_KEYS.filter(
    (key) => config[key] === undefined || config[key] === '',
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }
  return config;
}
