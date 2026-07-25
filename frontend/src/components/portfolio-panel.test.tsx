import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getPortfolio } from '@/lib/api';
import { PortfolioPanel } from './portfolio-panel';
import { ToastProvider } from './toast';

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...actual,
    getPortfolio: vi.fn(),
    togglePin: vi.fn(),
  };
});

describe('PortfolioPanel', () => {
  it('directs complete exports to Results', async () => {
    vi.mocked(getPortfolio).mockResolvedValue([
      {
        id: 'analysis-1',
        purpose: 'Portfolio',
        techStack: ['TypeScript'],
        summary: 'Summary',
        resumeBullet: 'Built it.',
        compositeScore: 0.8,
        pinned: true,
        repo: {
          id: 'repo-1',
          name: 'alpha',
          fullName: 'octocat/alpha',
        },
      },
    ]);

    render(
      <ToastProvider>
        <PortfolioPanel jobId="job-1" />
      </ToastProvider>,
    );

    expect(await screen.findByText('alpha')).toBeVisible();
    expect(screen.getByText(/complete exports are available in results/i))
      .toBeVisible();
    expect(
      screen.queryByRole('link', { name: /markdown/i }),
    ).not.toBeInTheDocument();
  });
});
