import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LanguageFilter } from './language-filter';

describe('LanguageFilter', () => {
  it('allows individual, clear, and select-all changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const languages = ['Go', 'TypeScript', null];
    const { rerender } = render(
      <LanguageFilter
        languages={languages}
        selected={new Set(languages)}
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Go' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'TypeScript' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Unknown' })).toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: 'Go' }));
    expect(onChange).toHaveBeenLastCalledWith(new Set(['TypeScript', null]));

    await user.click(screen.getByRole('button', { name: 'Clear languages' }));
    expect(onChange).toHaveBeenLastCalledWith(new Set());

    rerender(
      <LanguageFilter
        languages={languages}
        selected={new Set()}
        onChange={onChange}
      />,
    );
    await user.click(
      screen.getByRole('button', { name: 'Select all languages' }),
    );
    expect(onChange).toHaveBeenLastCalledWith(new Set(languages));
  });
});
