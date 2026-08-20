import { readFileSync } from 'node:fs';

type SecretConfig = Record<string, unknown>;
type SecretReader = (path: string, encoding: BufferEncoding) => string;

/**
 * Resolve a secret supplied directly or through a Docker/Kubernetes secret
 * file. Ambiguous configuration is rejected so deployment mistakes do not
 * silently select the less protected value.
 */
export function readSecret(
  config: SecretConfig,
  key: string,
  readFile: SecretReader = readFileSync,
): string | undefined {
  const direct = config[key];
  const file = config[`${key}_FILE`];
  if (
    direct !== undefined &&
    direct !== '' &&
    file !== undefined &&
    file !== ''
  ) {
    throw new Error(`Set only one of ${key} or ${key}_FILE`);
  }
  if (file === undefined || file === '') {
    if (direct === undefined || direct === '') return undefined;
    if (typeof direct !== 'string') throw new Error(`${key} must be a string`);
    return direct;
  }

  if (typeof file !== 'string') throw new Error(`${key}_FILE must be a string`);

  try {
    return readFile(file, 'utf-8').trimEnd();
  } catch {
    throw new Error(`Unable to read ${key}_FILE`);
  }
}
