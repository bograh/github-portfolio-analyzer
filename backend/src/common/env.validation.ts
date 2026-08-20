import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseBooleanEnv } from './parse-boolean';
import { readSecret } from './read-secret';

/** Env keys the app cannot start without, whatever the LLM provider. */
const REQUIRED_ENV_KEYS = [
  'DATABASE_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'GITHUB_APP_CLIENT_ID',
  'GITHUB_APP_CLIENT_SECRET',
  'GITHUB_OAUTH_CALLBACK_URL',
  'JWT_SECRET',
  'TOKEN_ENCRYPTION_KEY',
  'LLM_MODEL',
] as const;

/** Extra keys required when talking to an OpenAI-compatible endpoint directly. */
const OPENAI_ENV_KEYS = ['LLM_BASE_URL', 'LLM_API_KEY'] as const;

/**
 * Extra keys required when routing through AWS Bedrock. Credentials are not
 * listed: the AWS SDK resolves them from its default chain (IAM role, instance
 * profile, shared config, or AWS_* env vars).
 */
const BEDROCK_ENV_KEYS = ['AWS_REGION'] as const;

/**
 * ConfigModule `validate` hook: fail fast at startup if any required env var is
 * missing, rather than surfacing confusing errors deep in a request later.
 *
 * Which LLM keys are required depends on `LLM_USE_BEDROCK`.
 *
 * Also transforms `GITHUB_APP_PRIVATE_KEY` from a file path into the key
 * contents so downstream consumers always receive the actual key material.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  for (const key of [
    'GITHUB_APP_CLIENT_SECRET',
    'JWT_SECRET',
    'TOKEN_ENCRYPTION_KEY',
    'LLM_API_KEY',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'AWS_SESSION_TOKEN',
  ]) {
    const value = readSecret(config, key);
    if (value !== undefined) config[key] = value;
  }

  const useBedrock = parseBooleanEnv(
    config['LLM_USE_BEDROCK'],
    'LLM_USE_BEDROCK',
  );
  const requiredKeys: readonly string[] = [
    ...REQUIRED_ENV_KEYS,
    ...(useBedrock ? BEDROCK_ENV_KEYS : OPENAI_ENV_KEYS),
  ];

  const missing = requiredKeys.filter(
    (key) => config[key] === undefined || config[key] === '',
  );
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }

  const encodedEncryptionKey = String(config['TOKEN_ENCRYPTION_KEY']);
  const encryptionKey = Buffer.from(encodedEncryptionKey, 'base64');
  if (
    encryptionKey.length !== 32 ||
    encryptionKey.toString('base64') !== encodedEncryptionKey
  ) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key',
    );
  }

  for (const key of [
    'LLM_MAX_FILE_BYTES',
    'LLM_MAX_PROMPT_BYTES',
    'RATE_LIMIT_REPO_REFRESH_PER_HOUR',
    'RATE_LIMIT_ANALYSIS_START_PER_DAY',
    'ANALYSIS_MAX_ACTIVE_PER_USER',
    'ANALYSIS_WORKER_CONCURRENCY',
    'ANALYSIS_MAX_CANDIDATES',
  ]) {
    const value = config[key];
    if (value === undefined || value === '') continue;
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      throw new Error(`${key} must be a positive integer`);
    }
  }

  const privateKeyFile = config['GITHUB_APP_PRIVATE_KEY_FILE'];
  if (privateKeyFile !== undefined && privateKeyFile !== '') {
    config['GITHUB_APP_PRIVATE_KEY'] = readSecret(
      config,
      'GITHUB_APP_PRIVATE_KEY',
    );
    return config;
  }

  const keyPath = config['GITHUB_APP_PRIVATE_KEY'] as string | undefined;
  if (keyPath) {
    const resolvedPath = resolve(keyPath);
    if (!existsSync(resolvedPath)) {
      throw new Error(
        `GITHUB_APP_PRIVATE_KEY file not found at: ${resolvedPath}`,
      );
    }
    config['GITHUB_APP_PRIVATE_KEY'] = readFileSync(resolvedPath, 'utf-8');
  }

  return config;
}
