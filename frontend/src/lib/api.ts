const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`API error ${res.status}: ${text}`);
  }

  return res.json();
}

interface User {
  id: string;
  githubId: number;
  username: string;
  avatarUrl: string;
}

interface Repo {
  githubId: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  size: number;
  stargazersCount: number;
  fork: boolean;
  archived: boolean;
  pushedAt: string | null;
}

interface ListReposResponse {
  repos: Repo[];
  hasMore: boolean;
}

export async function checkAuth(): Promise<User | null> {
  try {
    return await apiFetch<User>('/auth/me');
  } catch {
    return null;
  }
}

export async function listRepos(
  page = 1,
  perPage = 30,
): Promise<ListReposResponse> {
  return apiFetch<ListReposResponse>(
    `/github/repos?page=${page}&perPage=${perPage}`,
  );
}

export type AnalysisStatus =
  | 'queued'
  | 'pass1_started'
  | 'pass1_complete'
  | 'pass2_started'
  | 'pass2_complete'
  | 'failed';

export interface AnalysisJob {
  id: string;
  status: AnalysisStatus;
  candidateCount: number;
  totalRepos: number;
  completedCount: number;
  failedCount: number;
  createdAt: string;
}

export async function startAnalysis(): Promise<{
  jobId: string;
  candidateCount: number;
}> {
  return apiFetch('/analysis/start', { method: 'POST' });
}

export async function getJob(jobId: string): Promise<AnalysisJob> {
  return apiFetch<AnalysisJob>(`/analysis/${jobId}`);
}

export async function runPass2(
  jobId: string,
): Promise<{ jobId: string; queued: number }> {
  return apiFetch(`/analysis/${jobId}/run-pass-2`, { method: 'POST' });
}

export interface RankedRepo {
  rank: number;
  compositeScore: number;
  repo: {
    id: string;
    name: string;
    fullName: string;
    description: string | null;
    language: string | null;
  };
  analysis: {
    id: string;
    purpose: string;
    techStack: string[];
    summary: string | null;
    resumeBullet: string | null;
    notableQualities: string[];
    pinned?: boolean;
  };
  aiBreakdown: {
    complexityScore: number;
    resumeReadinessScore: number;
    aiScore: number;
  };
}

export type ResultsSort =
  | 'compositeScore'
  | 'complexityScore'
  | 'resumeReadinessScore'
  | 'name';
export type ResultsFilter = 'all' | 'top10';

export interface ResultsResponse {
  top10: RankedRepo[];
  remaining: RankedRepo[];
  job: AnalysisJob;
}

export async function getResults(
  jobId: string,
  sort: ResultsSort = 'compositeScore',
  filter: ResultsFilter = 'all',
): Promise<ResultsResponse> {
  return apiFetch<ResultsResponse>(
    `/analysis/${jobId}/results?sort=${sort}&filter=${filter}`,
  );
}

export interface PortfolioItem {
  id: string;
  purpose: string;
  techStack: string[];
  summary: string | null;
  resumeBullet: string | null;
  compositeScore: number;
  pinned: boolean;
  repo: {
    id: string;
    name: string;
    fullName: string;
  };
}

export async function togglePin(
  jobId: string,
  repoAnalysisId: string,
): Promise<{ id: string; pinned: boolean }> {
  return apiFetch(`/analysis/${jobId}/pin/${repoAnalysisId}`, {
    method: 'PATCH',
  });
}

export async function getPortfolio(jobId: string): Promise<PortfolioItem[]> {
  return apiFetch<PortfolioItem[]>(`/analysis/${jobId}/portfolio`);
}

export function exportUrl(
  jobId: string,
  format: 'markdown' | 'json' = 'markdown',
): string {
  return `${API_URL}/analysis/${jobId}/export?format=${format}`;
}
