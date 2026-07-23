'use client';

import { useEffect, useState, useCallback } from 'react';
import { getPortfolio, togglePin, exportUrl, type PortfolioItem } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { PortfolioCard } from './portfolio-card';

export interface PortfolioPanelProps {
  jobId: string | null;
}

export function PortfolioPanel({ jobId }: PortfolioPanelProps) {
  const { notify } = useToast();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPortfolio = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getPortfolio(jobId);
      setItems(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load portfolio');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    fetchPortfolio();
  }, [fetchPortfolio]);

  async function handleRemove(item: PortfolioItem) {
    if (!jobId) return;
    try {
      await togglePin(jobId, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to remove');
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
      empty={items.length === 0}
      emptyMessage="No repos pinned yet. Go to Results and pin some!"
      onRetry={fetchPortfolio}
    >
      <div className="mb-6 flex gap-3">
        <a
          href={jobId ? exportUrl(jobId, 'markdown') : '#'}
          className="rounded-full border border-border bg-surface px-4 py-2 text-sm text-fg hover:bg-border transition-colors"
          target="_blank"
          rel="noopener noreferrer"
        >
          Export Markdown
        </a>
        <a
          href={jobId ? exportUrl(jobId, 'json') : '#'}
          className="rounded-full border border-border bg-surface px-4 py-2 text-sm text-fg hover:bg-border transition-colors"
          target="_blank"
          rel="noopener noreferrer"
        >
          Export JSON
        </a>
      </div>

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
