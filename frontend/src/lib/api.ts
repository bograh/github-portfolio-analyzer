const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    body: string,
  ) {
    super(`API error ${status}: ${body}`);
    this.name = 'ApiError';
  }
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(res.status, text);
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export interface User {
  id: string;
  githubId: number;
  username: string;
  avatarUrl: string;
}

export interface Repo {
  githubId: number;
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  size: number;
  stargazersCount: number;
  fork: boolean;
  archived: boolean;
  private: boolean;
  pushedAt: string | null;
}

export interface ListReposResponse {
  repos: Repo[];
  hasMore: boolean;
  sync: RepoCacheState;
}

export interface RepoCacheState {
  lastSyncedAt: string | null;
  stale: boolean;
  refreshing: boolean;
}

export interface RepoRefreshResponse {
  count: number;
  lastSyncedAt: string;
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
  perPage = 100,
): Promise<ListReposResponse> {
  const params = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  return apiFetch<ListReposResponse>(`/github/repos?${params.toString()}`);
}

export async function refreshRepos(): Promise<RepoRefreshResponse> {
  return apiFetch<RepoRefreshResponse>('/github/repos/refresh', {
    method: 'POST',
  });
}

export type AnalysisStatus =
  | 'queued'
  | 'pass1_started'
  | 'pass1_complete'
  | 'pass2_started'
  | 'pass2_complete'
  | 'failed'
  | 'cancelled';

export interface AnalysisJob {
  id: string;
  status: AnalysisStatus;
  candidateCount: number;
  totalRepos: number;
  completedCount: number;
  failedCount: number;
  selectedLanguages: LanguageFilter[];
  selectedSince: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobListItem {
  id: string;
  status: AnalysisStatus;
  candidateCount: number;
  totalRepos: number;
  completedCount: number;
  failedCount: number;
  selectedLanguages: LanguageFilter[];
  selectedSince: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobListResponse {
  jobs: JobListItem[];
  total: number;
  page: number;
  perPage: number;
}

export interface QueueStats {
  waiting: number;
  active: number;
  delayed: number;
  completed: number;
  failed: number;
}

export type LanguageFilter = string | null;

export interface GithubAccess {
  selection: 'all' | 'selected' | 'missing';
  installationUrl: string | null;
}

export interface StartAnalysisInput {
  since?: string;
  languages: LanguageFilter[];
  includePrivate?: boolean;
}

export interface PrivateAnalysisConsentState {
  enabled: boolean;
  acceptedAt: string | null;
  policyVersion: string;
}

export async function getPrivateAnalysisConsent(): Promise<PrivateAnalysisConsentState> {
  return apiFetch<PrivateAnalysisConsentState>('/auth/consent/private-analysis');
}

export async function grantPrivateAnalysisConsent(): Promise<PrivateAnalysisConsentState> {
  return apiFetch<PrivateAnalysisConsentState>('/auth/consent/private-analysis', {
    method: 'PUT',
  });
}

export async function revokePrivateAnalysisConsent(): Promise<PrivateAnalysisConsentState> {
  return apiFetch<PrivateAnalysisConsentState>('/auth/consent/private-analysis', {
    method: 'DELETE',
  });
}

export async function logout(): Promise<void> {
  await apiFetch<void>('/auth/logout', { method: 'POST' });
}

export async function getGithubAccess(): Promise<GithubAccess> {
  return apiFetch<GithubAccess>('/github/access');
}

export async function startAnalysis(input: StartAnalysisInput): Promise<{
  jobId: string;
  candidateCount: number;
}> {
  return apiFetch('/analysis/start', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function getJob(jobId: string): Promise<AnalysisJob> {
  return apiFetch<AnalysisJob>(`/analysis/${jobId}`);
}

export async function listJobs(
  status?: string,
  page = 1,
  perPage = 20,
): Promise<JobListResponse> {
  const params = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  if (status) params.set('status', status);
  return apiFetch<JobListResponse>(`/analysis?${params.toString()}`);
}

export async function cancelJob(jobId: string): Promise<{ cancelled: boolean }> {
  return apiFetch(`/analysis/${jobId}/cancel`, { method: 'POST' });
}

export async function retryJob(jobId: string): Promise<{ jobId: string }> {
  return apiFetch(`/analysis/${jobId}/retry`, { method: 'POST' });
}

export async function getQueueStats(): Promise<QueueStats> {
  return apiFetch<QueueStats>('/analysis/queue-stats');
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
