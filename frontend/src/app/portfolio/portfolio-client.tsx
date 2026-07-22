'use client';

import { useEffect, useState } from 'react';
import {
  getPortfolio,
  togglePin,
  exportUrl,
  type PortfolioItem,
} from '@/lib/api';
import { useToast } from '@/components/toast';

const MIN_PICKS = 3;
const MAX_PICKS = 4;

export default function PortfolioClient({ jobId }: { jobId: string | null }) {
  const { notify } = useToast();
  const [items, setItems] = useState<PortfolioItem[]>([]);
  const [loading, setLoading] = useState(jobId != null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!jobId) return;
    let cancelled = false;
    getPortfolio(jobId)
      .then((data) => !cancelled && setItems(data))
      .catch(
        (err) =>
          !cancelled &&
          setError(err instanceof Error ? err.message : 'Failed to load'),
      )
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  async function handleRemove(id: string) {
    if (!jobId) return;
    try {
      await togglePin(jobId, id);
      setItems((prev) => prev.filter((i) => i.id !== id));
      notify('Removed from portfolio', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to remove');
    }
  }

  if (!jobId) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-4 p-8">
        <h1 className="text-2xl font-semibold">Your portfolio picks</h1>
        <p className="text-zinc-500">
          Open this page from a results view to select your portfolio.
        </p>
      </main>
    );
  }

  const count = items.length;
  const valid = count >= MIN_PICKS && count <= MAX_PICKS;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Your portfolio picks</h1>
        {count > 0 && (
          <a
            href={exportUrl(jobId, 'markdown')}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-zinc-900"
          >
            Export as Markdown
          </a>
        )}
      </div>

      <div className="flex items-center gap-3">
        <span className="text-sm text-zinc-500">
          {count} / {MAX_PICKS} selected
        </span>
        {!valid && (
          <span className="text-sm text-amber-600 dark:text-amber-400">
            Pick {MIN_PICKS}–{MAX_PICKS} repositories for a focused portfolio.
          </span>
        )}
      </div>

      {error && <p className="text-red-500">{error}</p>}

      {loading ? (
        <p className="text-zinc-500">Loading…</p>
      ) : count === 0 ? (
        <p className="text-zinc-500">
          No repositories pinned yet. Pin some from the results page.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{item.repo.name}</h3>
                  <p className="text-xs text-zinc-500">{item.repo.fullName}</p>
                </div>
                <button
                  onClick={() => handleRemove(item.id)}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  Remove
                </button>
              </div>

              <p className="text-sm text-zinc-600 dark:text-zinc-300">
                {item.summary || item.purpose}
              </p>

              {item.techStack.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.techStack.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {item.resumeBullet && (
                <p className="border-l-2 border-zinc-300 pl-3 text-sm italic text-zinc-500 dark:border-zinc-700">
                  {item.resumeBullet}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
