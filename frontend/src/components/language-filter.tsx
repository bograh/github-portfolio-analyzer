import type { LanguageFilter as LanguageValue } from '@/lib/api';

export interface LanguageFilterProps {
  languages: LanguageValue[];
  selected: Set<LanguageValue>;
  onChange: (selected: Set<LanguageValue>) => void;
}

function labelFor(language: LanguageValue): string {
  return language ?? 'Unknown';
}

export function LanguageFilter({
  languages,
  selected,
  onChange,
}: LanguageFilterProps) {
  function toggle(language: LanguageValue) {
    const next = new Set(selected);
    if (next.has(language)) next.delete(language);
    else next.add(language);
    onChange(next);
  }

  return (
    <fieldset className="rounded-2xl border border-border bg-surface p-4 shadow-sm dark:shadow-none">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <legend className="text-sm font-semibold text-fg">
            Languages to analyze
          </legend>
          <p className="mt-0.5 text-xs text-muted">
            {selected.size} of {languages.length} selected
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Select all languages"
            onClick={() => onChange(new Set(languages))}
            className="rounded-full px-3 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/10"
          >
            Select all
          </button>
          <button
            type="button"
            aria-label="Clear languages"
            onClick={() => onChange(new Set())}
            className="rounded-full px-3 py-1 text-xs font-medium text-muted transition-colors hover:bg-border"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {languages.map((language) => {
          const label = labelFor(language);
          const checked = selected.has(language);
          return (
            <label
              key={language ?? '__unknown__'}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                checked
                  ? 'border-accent/40 bg-accent/10 text-accent'
                  : 'border-border text-muted hover:border-accent/30 hover:text-fg'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(language)}
                className="sr-only"
                aria-label={label}
              />
              {label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
