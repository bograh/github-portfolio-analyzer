'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { checkAuth, listRepos, startAnalysis } from '@/lib/api';
import { useToast } from '@/components/toast';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

interface Repo {
  githubId: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  stargazersCount: number;
  fork: boolean;
  archived: boolean;
}

interface User {
  id: string;
  username: string;
}

export default function ConnectPage() {
  const router = useRouter();
  const { notify } = useToast();
  const [user, setUser] = useState<User | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  async function handleAnalyze() {
    setAnalyzing(true);
    setError(null);
    try {
      const { jobId } = await startAnalysis();
      router.push(`/analysis/${jobId}`);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to start analysis';
      setError(message);
      notify(message);
      setAnalyzing(false);
    }
  }

  useEffect(() => {
    async function init() {
      try {
        const authUser = await checkAuth();
        if (authUser) {
          setUser({ id: authUser.id, username: authUser.username });
          const data = await listRepos();
          setRepos(data.repos);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  if (loading) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
        <p className="text-zinc-500">Loading...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
        <p className="text-red-500">{error}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
        <h1 className="text-3xl font-semibold">GitHub Portfolio Analyzer</h1>
        <p className="text-zinc-600 dark:text-zinc-400 max-w-md text-center">
          Connect your GitHub account to find your strongest projects.
        </p>
        <button
          onClick={() => {
            window.location.href = `${API_URL}/auth/github`;
          }}
          className="rounded-lg bg-zinc-900 px-6 py-3 text-white hover:bg-zinc-800 transition-colors dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Connect with GitHub
        </button>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center gap-6 p-8">
      <div className="w-full max-w-2xl">
        <h1 className="text-2xl font-semibold mb-1">GitHub Portfolio Analyzer</h1>
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="text-zinc-600 dark:text-zinc-400">
            Logged in as <strong>{user.username}</strong>
          </p>
          <button
            onClick={handleAnalyze}
            disabled={analyzing}
            className="rounded-lg bg-zinc-900 px-5 py-2.5 text-sm text-white transition-colors hover:bg-zinc-800 disabled:opacity-50 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {analyzing ? 'Starting…' : 'Analyze my repos'}
          </button>
        </div>

        {repos.length === 0 ? (
          <p className="text-zinc-500">No repositories found.</p>
        ) : (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {repos.map((repo) => (
              <li key={repo.githubId} className="py-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-medium">{repo.fullName}</p>
                    {repo.description && (
                      <p className="text-sm text-zinc-500 mt-0.5 line-clamp-1">
                        {repo.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-sm text-zinc-400 shrink-0">
                    {repo.language && <span>{repo.language}</span>}
                    <span>&#9733; {repo.stargazersCount}</span>
                    {repo.fork && (
                      <span className="text-xs text-zinc-400">fork</span>
                    )}
                    {repo.archived && (
                      <span className="text-xs text-zinc-400">archived</span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {repos.length > 0 && (
          <p className="text-xs text-zinc-400 mt-4">
            Showing {repos.length} repository(s)
          </p>
        )}
      </div>
    </main>
  );
}
