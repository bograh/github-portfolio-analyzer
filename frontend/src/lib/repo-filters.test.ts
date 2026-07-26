import { describe, expect, it } from 'vitest';
import type { Repo } from './api';
import {
  filterRepos,
  filtersEqual,
  reconcileLanguages,
} from './repo-filters';

const repos = [
  {
    githubId: 1,
    language: 'TypeScript',
    pushedAt: '2026-02-01T00:00:00Z',
  },
  {
    githubId: 2,
    language: 'Go',
    pushedAt: '2025-12-01T00:00:00Z',
  },
  {
    githubId: 3,
    language: null,
    pushedAt: '2026-01-01T00:00:00Z',
  },
] as Repo[];

describe('repository filters', () => {
  it('matches applied languages, Unknown, and an inclusive UTC date', () => {
    expect(
      filterRepos(repos, {
        languages: new Set(['TypeScript', null]),
        since: '2026-01-01',
      }).map((repo) => repo.githubId),
    ).toEqual([1, 3]);
  });

  it('compares language sets independently of insertion order', () => {
    expect(
      filtersEqual(
        { languages: new Set(['Go', 'TypeScript']), since: '' },
        { languages: new Set(['TypeScript', 'Go']), since: '' },
      ),
    ).toBe(true);
  });

  it('keeps all selected when newly discovered languages appear', () => {
    const result = reconcileLanguages(
      new Set(['TypeScript', 'Go']),
      ['Go', 'TypeScript'],
      ['Go', 'Rust', 'TypeScript'],
    );

    expect([...result.selected]).toEqual(['Go', 'Rust', 'TypeScript']);
    expect(result.removed).toEqual([]);
  });

  it('preserves a custom selection and reports removed languages', () => {
    const result = reconcileLanguages(
      new Set(['TypeScript']),
      ['Go', 'TypeScript'],
      ['Go', 'Rust'],
    );

    expect([...result.selected]).toEqual([]);
    expect(result.removed).toEqual(['TypeScript']);
  });
});
