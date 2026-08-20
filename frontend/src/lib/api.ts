const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export type ApiFailureKind =
  | 'unauthenticated'
  | 'forbidden'
  | 'invalid'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'aborted';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly kind: ApiFailureKind,
    body: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(`API error ${status}: ${body.slice(0, 500)}`);
    this.name = 'ApiError';
  }
}

export function isRetryableReadError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.kind === 'rate_limited' ||
      error.kind === 'server' ||
      error.kind === 'network' ||
      error.kind === 'timeout')
  );
}

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      ...options,
    });
  } catch (error) {
    throw classifyFetchError(error, options?.signal);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new ApiError(
      res.status,
      classifyStatus(res.status),
      text,
      parseRetryAfter(res.headers.get('Retry-After')),
    );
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
  } catch (error) {
    if (error instanceof ApiError && error.kind === 'unauthenticated') {
      return null;
    }
    throw error;
  }
}

function classifyStatus(status: number): ApiFailureKind {
  if (status === 401) return 'unauthenticated';
  if (status === 403) return 'forbidden';
  if (status === 429) return 'rate_limited';
  if (status >= 400 && status < 500) return 'invalid';
  return 'server';
}

function parseRetryAfter(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const seconds = Number(value);
  return Number.isSafeInteger(seconds) ? Math.min(seconds, 60) : undefined;
}

function classifyFetchError(
  error: unknown,
  signal?: AbortSignal | null,
): ApiError {
  if (signal?.aborted) {
    return new ApiError(0, 'aborted', 'Request was cancelled');
  }
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return new ApiError(0, 'timeout', 'Request timed out');
  }
  return new ApiError(0, 'network', 'Network request failed');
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

export interface AnalysisCandidate {
  repoId: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  failureCategory: string | null;
  failureMessage: string | null;
}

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
  candidates?: AnalysisCandidate[];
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
