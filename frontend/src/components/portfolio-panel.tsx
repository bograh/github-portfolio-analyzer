'use client';

import { useEffect, useState } from 'react';
import { getPortfolio, togglePin, type PortfolioItem } from '@/lib/api';
import { requestCache } from '@/lib/request-cache';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { PortfolioCard } from './portfolio-card';

export interface PortfolioPanelProps {
  jobId: string | null;
}

export function PortfolioPanel({ jobId }: PortfolioPanelProps) {
  const { notify } = useToast();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loadedJobId, setLoadedJobId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const loading = jobId !== null && loadedJobId !== jobId && error === null;

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    void requestCache
      .get(`analysis/${jobId}/portfolio`, () => getPortfolio(jobId))
      .then(({ data }) => {
        if (cancelled) return;
        setItems(data);
        setLoadedJobId(jobId);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setLoadedJobId(jobId);
        setError(
          caught instanceof Error
            ? caught.message
            : 'Failed to load portfolio',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  async function handleRemove(item: PortfolioItem) {
    if (!jobId) return;
    try {
      await togglePin(jobId, item.id);
      requestCache.invalidate(`analysis/${jobId}/portfolio`);
      requestCache.invalidate(`analysis/${jobId}/results`);
      setItems((previous) =>
        previous.filter((candidate) => candidate.id !== item.id),
      );
    } catch (caught: unknown) {
      notify(caught instanceof Error ? caught.message : 'Failed to remove');
    }
  }

  return (
    <PanelShell
      title="Portfolio"
      headerRight={
        jobId ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-border px-3 py-1.5 text-xs text-muted">
            Job {jobId.slice(0, 8)}...
          </span>
        ) : undefined
      }
      loading={loading}
      error={error}
      empty={!jobId || items.length === 0}
      emptyMessage={
        jobId
          ? 'No repos pinned yet. Go to Results and pin some!'
          : 'Choose an analysis before building a portfolio.'
      }
    >
      <p className="mb-6 rounded-xl border border-border bg-surface px-4 py-3 text-xs text-muted">
        Complete exports are available in Results. This view contains only the
        repositories pinned for your portfolio.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {items.map((item) => (
          <PortfolioCard
            key={item.id}
            item={item}
            onRemove={() => handleRemove(item)}
          />
        ))}
      </div>
    </PanelShell>
  );
}
