import { parseNumberEnv } from './parse-number';

describe('parseNumberEnv', () => {
  it('coerces numeric strings, the shape env vars always arrive in', () => {
    expect(parseNumberEnv('2048', 'LLM_MAX_TOKENS', 512)).toBe(2048);
    expect(parseNumberEnv('0', 'LLM_TEMPERATURE', 1)).toBe(0);
    expect(parseNumberEnv(' 0.5 ', 'LLM_TEMPERATURE', 1)).toBe(0.5);
  });

  it('passes real numbers through', () => {
    expect(parseNumberEnv(4096, 'LLM_MAX_TOKENS', 512)).toBe(4096);
  });

  it('falls back when unset or blank', () => {
    expect(parseNumberEnv(undefined, 'LLM_MAX_TOKENS', 512)).toBe(512);
    expect(parseNumberEnv(null, 'LLM_MAX_TOKENS', 512)).toBe(512);
    expect(parseNumberEnv('   ', 'LLM_MAX_TOKENS', 512)).toBe(512);
  });

  it('throws on a value it cannot parse rather than silently defaulting', () => {
    expect(() => parseNumberEnv('lots', 'LLM_MAX_TOKENS', 512)).toThrow(
      /Invalid number value for LLM_MAX_TOKENS: "lots"/,
    );
    expect(() => parseNumberEnv('2048tokens', 'LLM_MAX_TOKENS', 512)).toThrow(
      /Invalid number value for LLM_MAX_TOKENS/,
    );
    expect(() => parseNumberEnv(NaN, 'LLM_TEMPERATURE', 0)).toThrow(
      /Invalid number value for LLM_TEMPERATURE/,
    );
    expect(() => parseNumberEnv({}, 'LLM_MAX_TOKENS', 512)).toThrow(
      /expected a number, got object/,
    );
  });
});
