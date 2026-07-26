import type {
  LanguageFilter,
  Repo,
} from './api';

export interface RepoFilterState {
  languages: Set<LanguageFilter>;
  since: string;
}

export function filterRepos(
  repos: Repo[],
  filters: RepoFilterState,
): Repo[] {
  const sinceTime = filters.since
    ? new Date(`${filters.since}T00:00:00.000Z`).getTime()
    : null;
  return repos.filter((repo) => {
    if (!filters.languages.has(repo.language)) return false;
    if (sinceTime === null) return true;
    return (
      repo.pushedAt !== null &&
      new Date(repo.pushedAt).getTime() >= sinceTime
    );
  });
}

export function filtersEqual(
  left: RepoFilterState,
  right: RepoFilterState,
): boolean {
  return (
    left.since === right.since &&
    left.languages.size === right.languages.size &&
    [...left.languages].every((language) => right.languages.has(language))
  );
}

export function reconcileLanguages(
  previous: Set<LanguageFilter>,
  previousAvailable: LanguageFilter[],
  nextAvailable: LanguageFilter[],
): { selected: Set<LanguageFilter>; removed: LanguageFilter[] } {
  const wasAll =
    previous.size === previousAvailable.length &&
    previousAvailable.every((language) => previous.has(language));
  const nextAvailableSet = new Set(nextAvailable);
  const removed = [...previous].filter(
    (language) => !nextAvailableSet.has(language),
  );
  return {
    selected: wasAll
      ? new Set(nextAvailable)
      : new Set(
          nextAvailable.filter((language) => previous.has(language)),
        ),
    removed,
  };
}
