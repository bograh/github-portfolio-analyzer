const TRUTHY = new Set(['true', '1', 'yes', 'on']);
const FALSY = new Set(['false', '0', 'no', 'off']);

/**
 * Parse an env-style boolean flag. Env vars are always strings, so `'false'`
 * must not be treated as truthy. Unrecognised values throw rather than silently
 * defaulting, so a typo like `LLM_USE_BEDROCK=ture` fails at startup.
 */
export function parseBooleanEnv(
  value: unknown,
  key: string,
  fallback = false,
): boolean {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === '') return fallback;
    if (TRUTHY.has(normalized)) return true;
    if (FALSY.has(normalized)) return false;

    throw new Error(
      `Invalid boolean value for ${key}: "${value}" (expected true or false)`,
    );
  }

  throw new Error(
    `Invalid boolean value for ${key}: expected true or false, got ${typeof value}`,
  );
}
