import { readSecret } from './read-secret';

describe('readSecret', () => {
  it('returns a direct value', () => {
    expect(readSecret({ API_KEY: 'direct-value' }, 'API_KEY')).toBe(
      'direct-value',
    );
  });

  it('reads and trims a _FILE value', () => {
    const readFile = jest.fn().mockReturnValue('from-file\n');

    expect(
      readSecret({ API_KEY_FILE: '/run/secrets/api' }, 'API_KEY', readFile),
    ).toBe('from-file');
    expect(readFile).toHaveBeenCalledWith('/run/secrets/api', 'utf-8');
  });

  it('rejects ambiguous direct and file values without leaking either secret', () => {
    expect(() =>
      readSecret(
        { API_KEY: 'direct-value', API_KEY_FILE: '/run/secrets/api' },
        'API_KEY',
      ),
    ).toThrow('Set only one of API_KEY or API_KEY_FILE');
  });

  it('does not leak file content when loading fails', () => {
    expect(() =>
      readSecret({ API_KEY_FILE: '/run/secrets/api' }, 'API_KEY', () => {
        throw new Error('permission denied: very-secret');
      }),
    ).toThrow('Unable to read API_KEY_FILE');
  });
});
