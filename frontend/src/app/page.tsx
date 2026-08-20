'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  checkAuth,
  listJobs,
  type JobListItem,
  type User,
} from '@/lib/api';
import { chooseRestoredJob } from '@/lib/job-selection';
import { Sidebar, type PanelId } from '@/components/sidebar';
import { RepositoriesPanel } from '@/components/repositories-panel';
import { AnalysisPanel } from '@/components/analysis-panel';
import { ResultsPanel } from '@/components/results-panel';
import { PortfolioPanel } from '@/components/portfolio-panel';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export default function DashboardPage() {
  const [activePanel, setActivePanel] = useState<PanelId>('repos');
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobs, setJobs] = useState<JobListItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    void checkAuth()
      .then((authenticatedUser) => {
        if (cancelled) return null;
        setUser(authenticatedUser);
        return authenticatedUser ? listJobs() : null;
      })
      .then((history) => {
        if (cancelled || !history) return;
        setJobs(history.jobs);
        setSelectedJobId(chooseRestoredJob(history.jobs)?.id ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshHistory = useCallback(() => {
    void listJobs()
      .then((history) => setJobs(history.jobs))
      .catch(() => undefined);
  }, []);

  function handleAnalysisStarted(jobId: string) {
    setSelectedJobId(jobId);
    setActivePanel('analysis');
    refreshHistory();
  }

  function handleSelectJob(jobId: string) {
    setSelectedJobId(jobId);
  }

  function handleViewResults(jobId: string) {
    setSelectedJobId(jobId);
    setActivePanel('results');
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
      </div>
    );
  }

  if (!user) {
    return (
      <main className="flex h-full flex-col items-center justify-center gap-6 p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent/20 text-xl font-bold text-accent">
          G
        </div>
        <h1 className="text-3xl font-semibold tracking-tight">GitHub Portfolio Analyzer</h1>
        <p className="max-w-md text-center text-muted">
          Connect your GitHub account to discover which of your projects are most portfolio-worthy.
        </p>
        <a
          href={`${API_URL}/auth/github`}
          className="rounded-lg bg-accent px-6 py-3 font-medium text-white transition-colors hover:brightness-110"
        >
          Connect with GitHub
        </a>
      </main>
    );
  }

  return (
    <div className="flex h-full flex-col lg:flex-row">
      <Sidebar
        activePanel={activePanel}
        onPanelChange={setActivePanel}
        user={user}
      />
      <main className="flex flex-1 flex-col overflow-auto pb-16 lg:pb-0">
        {activePanel === 'repos' && (
          <RepositoriesPanel
            onAnalysisStarted={handleAnalysisStarted}
            selectedJobId={selectedJobId}
            user={user}
          />
        )}
        {activePanel === 'analysis' && (
          <AnalysisPanel
            jobId={selectedJobId}
            jobs={jobs}
            onSelectJob={handleSelectJob}
            onViewResults={handleViewResults}
            onHistoryChange={refreshHistory}
          />
        )}
        {activePanel === 'results' && (
          <ResultsPanel jobId={selectedJobId} />
        )}
        {activePanel === 'portfolio' && (
          <PortfolioPanel jobId={selectedJobId} />
        )}
      </main>
    </div>
  );
}
