import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getPrivateAnalysisConsent,
  grantPrivateAnalysisConsent,
  revokePrivateAnalysisConsent,
} from '@/lib/api';
import { PrivateAnalysisConsent } from './private-analysis-consent';

vi.mock('@/lib/api', () => ({
  getPrivateAnalysisConsent: vi.fn(),
  grantPrivateAnalysisConsent: vi.fn(),
  revokePrivateAnalysisConsent: vi.fn(),
}));

describe('PrivateAnalysisConsent', () => {
  beforeEach(() => {
    vi.mocked(getPrivateAnalysisConsent).mockResolvedValue({
      enabled: false,
      acceptedAt: null,
      policyVersion: 'private-analysis-v1',
    });
  });

  it('requires confirmation before enabling private analysis', async () => {
    const user = userEvent.setup();
    vi.mocked(grantPrivateAnalysisConsent).mockResolvedValue({
      enabled: true,
      acceptedAt: '2026-08-20T00:00:00.000Z',
      policyVersion: 'private-analysis-v1',
    });

    render(<PrivateAnalysisConsent onChange={vi.fn()} />);

    await screen.findByText('Private repository analysis is off');
    await user.click(
      screen.getByRole('button', { name: 'Enable private analysis' }),
    );
    expect(screen.getByRole('alertdialog')).toHaveAttribute(
      'aria-describedby',
      'private-analysis-warning',
    );
    expect(
      screen.getByText(/selected source files will be sent/i),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Confirm and enable' }));

    expect(grantPrivateAnalysisConsent).toHaveBeenCalledOnce();
    expect(await screen.findByText('Private repository analysis is enabled')).toBeVisible();
  });

  it('announces how many private repositories are excluded while consent is off', async () => {
    render(<PrivateAnalysisConsent excludedCount={2} onChange={vi.fn()} />);

    expect(
      await screen.findByText('2 private repositories are excluded from new analyses.'),
    ).toBeVisible();
  });

  it('allows revocation after consent is active', async () => {
    const user = userEvent.setup();
    vi.mocked(getPrivateAnalysisConsent).mockResolvedValue({
      enabled: true,
      acceptedAt: '2026-08-20T00:00:00.000Z',
      policyVersion: 'private-analysis-v1',
    });
    vi.mocked(revokePrivateAnalysisConsent).mockResolvedValue({
      enabled: false,
      acceptedAt: null,
      policyVersion: 'private-analysis-v1',
    });

    render(<PrivateAnalysisConsent onChange={vi.fn()} />);

    await user.click(await screen.findByRole('button', { name: 'Disable private analysis' }));

    expect(revokePrivateAnalysisConsent).toHaveBeenCalledOnce();
    expect(await screen.findByText('Private repository analysis is off')).toBeVisible();
  });
});
