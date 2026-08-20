import { OAuthStateService } from './oauth-state.service';

describe('OAuthStateService', () => {
  const service = new OAuthStateService();

  it('creates distinct URL-safe state values', () => {
    const first = service.create();
    const second = service.create();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });

  it('verifies matching values and rejects missing or mismatched values', () => {
    const state = service.create();

    expect(service.verify(state, state)).toBe(true);
    expect(service.verify(state, undefined)).toBe(false);
    expect(service.verify(state, `${state}x`)).toBe(false);
    expect(service.verify(state, service.create())).toBe(false);
  });
});
