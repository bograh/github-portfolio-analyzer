import { validateEnv } from './env.validation';

const BASE_ENV = {
  DATABASE_URL: 'postgres://localhost/gpa',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  GITHUB_APP_CLIENT_ID: 'id',
  GITHUB_APP_CLIENT_SECRET: 'secret',
  GITHUB_OAUTH_CALLBACK_URL: 'http://localhost:3001/auth/github/callback',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  JWT_SECRET: 'test-jwt-secret-with-sufficient-entropy',
  LLM_MODEL: 'gpt-4o-mini',
};

const OPENAI_ENV = {
  ...BASE_ENV,
  LLM_BASE_URL: 'https://api.openai.com/v1',
  LLM_API_KEY: 'sk-test',
};

const BEDROCK_ENV = {
  ...BASE_ENV,
  LLM_USE_BEDROCK: 'true',
  AWS_REGION: 'us-east-1',
};

/** Copy of an env record with one key removed. */
function without(
  env: Record<string, string>,
  key: string,
): Record<string, string> {
  const copy = { ...env };
  delete copy[key];
  return copy;
}

describe('validateEnv', () => {
  it('accepts a complete OpenAI-compatible configuration', () => {
    expect(() => validateEnv({ ...OPENAI_ENV })).not.toThrow();
  });

  it('requires LLM_BASE_URL and LLM_API_KEY when Bedrock is off', () => {
    expect(() => validateEnv({ ...BASE_ENV })).toThrow(
      /LLM_BASE_URL, LLM_API_KEY/,
    );
  });

  it('accepts a Bedrock configuration without OpenAI endpoint keys', () => {
    expect(() => validateEnv({ ...BEDROCK_ENV })).not.toThrow();
  });

  it('requires AWS_REGION when Bedrock is on', () => {
    expect(() => validateEnv(without(BEDROCK_ENV, 'AWS_REGION'))).toThrow(
      /AWS_REGION/,
    );
  });

  it('does not require AWS credentials — the SDK default chain may supply them', () => {
    expect(() => validateEnv({ ...BEDROCK_ENV })).not.toThrow();
  });

  it('still requires LLM_MODEL in Bedrock mode', () => {
    expect(() => validateEnv(without(BEDROCK_ENV, 'LLM_MODEL'))).toThrow(
      /LLM_MODEL/,
    );
  });

  it('rejects an unparseable LLM_USE_BEDROCK value', () => {
    expect(() =>
      validateEnv({ ...OPENAI_ENV, LLM_USE_BEDROCK: 'maybe' }),
    ).toThrow(/Invalid boolean value for LLM_USE_BEDROCK/);
  });

  it('treats an empty LLM_USE_BEDROCK as off', () => {
    expect(() =>
      validateEnv({ ...OPENAI_ENV, LLM_USE_BEDROCK: '' }),
    ).not.toThrow();
    expect(() => validateEnv({ ...BEDROCK_ENV, LLM_USE_BEDROCK: '' })).toThrow(
      /LLM_BASE_URL, LLM_API_KEY/,
    );
  });

  it('requires a dedicated JWT secret', () => {
    expect(() => validateEnv(without(OPENAI_ENV, 'JWT_SECRET'))).toThrow(
      /JWT_SECRET/,
    );
  });

  it('rejects malformed token encryption keys', () => {
    expect(() =>
      validateEnv({ ...OPENAI_ENV, TOKEN_ENCRYPTION_KEY: 'not base64!' }),
    ).toThrow(/base64-encoded 32-byte key/);
  });

  it('rejects token encryption keys that are not 32 bytes', () => {
    expect(() =>
      validateEnv({
        ...OPENAI_ENV,
        TOKEN_ENCRYPTION_KEY: Buffer.alloc(31, 7).toString('base64'),
      }),
    ).toThrow(/base64-encoded 32-byte key/);
  });

  it('requires positive integer LLM prompt budgets when configured', () => {
    expect(() =>
      validateEnv({ ...OPENAI_ENV, LLM_MAX_FILE_BYTES: '0' }),
    ).toThrow(/LLM_MAX_FILE_BYTES must be a positive integer/);
    expect(() =>
      validateEnv({ ...OPENAI_ENV, LLM_MAX_PROMPT_BYTES: '12.5' }),
    ).toThrow(/LLM_MAX_PROMPT_BYTES must be a positive integer/);
  });
});
