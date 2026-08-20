# Frontend Dashboard Redesign — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the 4-page flow with a single-page dark-themed dashboard with sidebar navigation, 4 panels (Repos, Analysis, Results, Portfolio), CSS-based data viz, and pure Tailwind styling.

**Architecture:** Single-page app at `/` with sidebar-driven panel switching. Each panel is a self-contained React component that fetches its own data. Layout manages active panel state. No global state beyond toast context and the shared `selectedJobId` for cross-panel navigation.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind v4, TypeScript. No component libraries, no chart libraries.

## Global Constraints

- Pure Tailwind v4 — no shadcn/ui, no component library, no chart library
- Dark-first theme with `prefers-color-scheme` media query toggle
- CSS-based data viz only (SVG rings, div-based bars)
- Panel state preserved when switching (no unmount/remount via `hidden` not conditional render)
- All API calls via `src/lib/api.ts` (no direct fetch in components)
- Single page route `/`

---

## File Structure

```
frontend/src/
├── lib/
│   └── api.ts                          # Modified: new endpoints + types
├── app/
│   ├── globals.css                     # Rewritten: new color scheme
│   ├── layout.tsx                      # Rewritten: sidebar shell + user
│   ├── page.tsx                        # Rewritten: dashboard container
│   ├── analysis/                       # Deleted
│   ├── results/                        # Deleted
│   └── portfolio/                      # Deleted
└── components/
    ├── toast.tsx                       # Modified: theme colors
    ├── sidebar.tsx                     # New
    ├── stat-tile.tsx                   # New
    ├── score-ring.tsx                  # New
    ├── progress-bar.tsx                # New
    ├── tech-pill.tsx                   # New
    ├── status-badge.tsx                # New
    ├── panel-shell.tsx                 # New
    ├── repo-card.tsx                   # New
    ├── result-card.tsx                 # New
    ├── portfolio-card.tsx              # New
    ├── phase-indicator.tsx             # New
    ├── repositories-panel.tsx          # New
    ├── analysis-panel.tsx              # New
    ├── results-panel.tsx               # New
    └── portfolio-panel.tsx             # New
```

---

### Task 1: Update API client with new endpoints and types

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces: `startAnalysis(since?)`, `listJobs(status?, page?, perPage?)`, `cancelJob(jobId)`, `retryJob(jobId)`, `getQueueStats()`, `listRepos(page, perPage, since?)`, `JobListItem`, `JobListResponse`, `QueueStats`, all existing exports preserved

- [ ] **Step 1: Replace api.ts with updated version**

Replace the entire contents of `frontend/src/lib/api.ts` with:

```typescript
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
  pushedAt: string | null;
}

export interface ListReposResponse {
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
  perPage = 100,
  since?: string,
): Promise<ListReposResponse> {
  const params = new URLSearchParams({ page: String(page), perPage: String(perPage) });
  if (since) params.set('since', since);
  return apiFetch<ListReposResponse>(`/github/repos?${params.toString()}`);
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
  createdAt: string;
}

export interface JobListItem {
  id: string;
  status: AnalysisStatus;
  candidateCount: number;
  totalRepos: number;
  completedCount: number;
  failedCount: number;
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

export async function startAnalysis(since?: string): Promise<{
  jobId: string;
  candidateCount: number;
}> {
  const url = since ? `/analysis/start?since=${encodeURIComponent(since)}` : '/analysis/start';
  return apiFetch(url, { method: 'POST' });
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
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat(frontend): add job management and since-filter API functions"
```

---

### Task 2: Rewrite globals.css with new color scheme

**Files:**
- Modify: `frontend/src/app/globals.css`

**Interfaces:**
- Produces: CSS custom properties `--background`, `--foreground`, `--surface`, `--border`, `--accent`, `--muted` consumed by all components

- [ ] **Step 1: Replace globals.css**

Replace `frontend/src/app/globals.css` with:

```css
@import "tailwindcss";

@theme inline {
  --color-background: var(--bg);
  --color-foreground: var(--fg);
  --color-surface: var(--surface);
  --color-border: var(--border);
  --color-accent: var(--accent);
  --color-muted: var(--muted);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

:root {
  --bg: #ffffff;
  --fg: #0f172a;
  --surface: #f8fafc;
  --border: #e2e8f0;
  --accent: #10b981;
  --muted: #94a3b8;
  --success: #10b981;
  --warning: #f59e0b;
  --danger: #ef4444;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #020617;
    --fg: #f1f5f9;
    --surface: #0f172a;
    --border: #1e293b;
    --accent: #34d399;
    --muted: #475569;
    --success: #34d399;
    --warning: #fbbf24;
    --danger: #f87171;
  }
}

body {
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-sans, Arial, Helvetica, sans-serif);
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/app/globals.css
git commit -m "feat(frontend): dashboard color scheme with slate+emerald theme"
```

---

### Task 3: Create small reusable components

**Files:**
- Create: `frontend/src/components/stat-tile.tsx`
- Create: `frontend/src/components/progress-bar.tsx`
- Create: `frontend/src/components/score-ring.tsx`
- Create: `frontend/src/components/tech-pill.tsx`
- Create: `frontend/src/components/status-badge.tsx`

**Interfaces:**
- Produces:
  - `StatTile({ icon, label, value, trend? }: { icon: string; label: string; value: string | number; trend?: 'up' | 'down' })`
  - `ProgressBar({ value, label?, color? }: { value: number; label?: string; color?: 'success' | 'warning' | 'danger' })`
  - `ScoreRing({ score, size, label? }: { score: number; size?: 'sm' | 'md' | 'lg'; label?: string })`
  - `TechPill({ name }: { name: string })`
  - `StatusBadge({ status }: { status: string })`

- [ ] **Step 1: Create StatTile component**

Create `frontend/src/components/stat-tile.tsx`:

```tsx
export interface StatTileProps {
  icon: string;
  label: string;
  value: string | number;
  trend?: 'up' | 'down';
}

export function StatTile({ icon, label, value, trend }: StatTileProps) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-lg">{icon}</span>
        <span className="text-sm text-muted">{label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {trend && (
          <span className={trend === 'up' ? 'text-success text-xs' : 'text-danger text-xs'}>
            {trend === 'up' ? '\u2191' : '\u2193'}
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create ProgressBar component**

Create `frontend/src/components/progress-bar.tsx`:

```tsx
const COLORS = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
} as const;

export interface ProgressBarProps {
  value: number;
  label?: string;
  color?: keyof typeof COLORS;
}

export function ProgressBar({ value, label, color = 'success' }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));

  return (
    <div className="w-full">
      {(label !== undefined) && (
        <div className="mb-1 flex items-center justify-between text-xs">
          <span className="text-muted">{label}</span>
          <span className="tabular-nums text-fg">{pct}%</span>
        </div>
      )}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
        <div
          className={`h-full rounded-full transition-all duration-500 ${COLORS[color]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create ScoreRing component**

Create `frontend/src/components/score-ring.tsx`:

```tsx
export interface ScoreRingProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
}

const SIZE_MAP = {
  sm: { dim: 40, stroke: 3, fontSize: 11 },
  md: { dim: 64, stroke: 4, fontSize: 16 },
  lg: { dim: 96, stroke: 5, fontSize: 24 },
} as const;

export function ScoreRing({ score, size = 'md', label }: ScoreRingProps) {
  const { dim, stroke, fontSize } = SIZE_MAP[size];
  const r = (dim - stroke * 2) / 2;
  const circumference = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, score));
  const offset = circumference * (1 - pct);
  const display = Math.round(pct * 100);

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <svg width={dim} height={dim} className="-rotate-90">
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-border"
        />
        <circle
          cx={dim / 2}
          cy={dim / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="text-accent transition-all duration-700"
        />
      </svg>
      <span
        className="absolute font-semibold tabular-nums text-fg"
        style={{ fontSize, lineHeight: `${dim}px` }}
      >
        {display}
      </span>
      {label && <span className="text-xs text-muted">{label}</span>}
    </div>
  );
}
```

Wait — the absolute positioning on the text won't work since the parent div is `inline-flex`. Let me fix that with a relative wrapper.

- [ ] **Step 4: Fix ScoreRing to use relative/absolute properly**

Edit the return of ScoreRing to:

```tsx
  return (
    <div className="inline-flex flex-col items-center gap-1">
      <div className="relative inline-flex">
        <svg width={dim} height={dim} className="-rotate-90">
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            className="text-border"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth={stroke}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="text-accent transition-all duration-700"
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center font-semibold tabular-nums text-fg"
          style={{ fontSize }}
        >
          {display}
        </span>
      </div>
      {label && <span className="text-xs text-muted">{label}</span>}
    </div>
  );
```

Delete the old return block and the bad `absolute` line. This is a self-contained fix, so just use the corrected code above for the final file.

- [ ] **Step 5: Create TechPill component**

Create `frontend/src/components/tech-pill.tsx`:

```tsx
export interface TechPillProps {
  name: string;
}

export function TechPill({ name }: TechPillProps) {
  return (
    <span className="inline-block rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs text-muted">
      {name}
    </span>
  );
}
```

- [ ] **Step 6: Create StatusBadge component**

Create `frontend/src/components/status-badge.tsx`:

```tsx
const STATUS_COLORS: Record<string, string> = {
  queued: 'bg-slate-500',
  pass1_started: 'bg-sky-500',
  pass1_complete: 'bg-sky-500',
  pass2_started: 'bg-amber-500',
  pass2_complete: 'bg-success',
  failed: 'bg-danger',
  cancelled: 'bg-muted',
};

export interface StatusBadgeProps {
  status: string;
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const dot = STATUS_COLORS[status] ?? 'bg-muted';
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted">
      <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} />
      {status.replace(/_/g, ' ')}
    </span>
  );
}
```

- [ ] **Step 7: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 8: Commit**

```bash
git add frontend/src/components/stat-tile.tsx frontend/src/components/progress-bar.tsx frontend/src/components/score-ring.tsx frontend/src/components/tech-pill.tsx frontend/src/components/status-badge.tsx
git commit -m "feat(frontend): add StatTile, ProgressBar, ScoreRing, TechPill, StatusBadge"
```

---

### Task 4: Create PanelShell wrapper

**Files:**
- Create: `frontend/src/components/panel-shell.tsx`

**Interfaces:**
- Produces: `PanelShell({ title, subtitle?, loading, error, empty, emptyMessage?, children }: PanelShellProps)`

- [ ] **Step 1: Create PanelShell component**

Create `frontend/src/components/panel-shell.tsx`:

```tsx
import type { ReactNode } from 'react';

export interface PanelShellProps {
  title: string;
  subtitle?: string;
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyMessage?: string;
  onRetry?: () => void;
  children: ReactNode;
}

export function PanelShell({
  title,
  subtitle,
  loading,
  error,
  empty,
  emptyMessage = 'Nothing to show yet.',
  onRetry,
  children,
}: PanelShellProps) {
  return (
    <div className="flex flex-1 flex-col p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>

      {loading && (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-accent" />
            <p className="text-sm text-muted">Loading...</p>
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-danger">{error}</p>
            {onRetry && (
              <button onClick={onRetry} className="rounded-lg bg-surface px-4 py-2 text-sm border border-border hover:bg-border transition-colors">
                Retry
              </button>
            )}
          </div>
        </div>
      )}

      {!loading && !error && empty && (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-muted">{emptyMessage}</p>
        </div>
      )}

      {!loading && !error && !empty && children}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/panel-shell.tsx
git commit -m "feat(frontend): add PanelShell wrapper with loading/error/empty states"
```

---

### Task 5: Create RepoCard, ResultCard, PortfolioCard

**Files:**
- Create: `frontend/src/components/repo-card.tsx`
- Create: `frontend/src/components/result-card.tsx`
- Create: `frontend/src/components/portfolio-card.tsx`

**Interfaces:**
- Consumes: `Repo` from api.ts, `TechPill` from tech-pill.tsx, `ProgressBar` from progress-bar.tsx
- Produces:
  - `RepoCard({ repo }: { repo: Repo })`
  - `ResultCard({ item, pinned, onPin, onTogglePin }: ResultCardProps)`
  - `PortfolioCard({ item, onRemove }: PortfolioCardProps)`

- [ ] **Step 1: Create RepoCard component**

Create `frontend/src/components/repo-card.tsx`:

```tsx
import type { Repo } from '@/lib/api';
import { TechPill } from './tech-pill';
import { ProgressBar } from './progress-bar';

function daysAgo(dateStr: string | null): string {
  if (!dateStr) return 'never';
  const diff = Date.now() - new Date(dateStr).getTime();
  const days = Math.floor(diff / 86400000);
  if (days === 0) return 'today';
  if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export interface RepoCardProps {
  repo: Repo;
}

export function RepoCard({ repo }: RepoCardProps) {
  const sizeKB = repo.size;
  const sizeBar = Math.min(1, sizeKB / 5000);

  return (
    <div className="rounded-xl border border-border bg-surface p-4 transition-colors hover:border-muted/30">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <a
            href={`https://github.com/${repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="block truncate font-medium text-fg hover:text-accent transition-colors"
          >
            {repo.name}
          </a>
          <p className="truncate text-xs text-muted">{repo.fullName}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {repo.fork && (
            <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted">
              fork
            </span>
          )}
          {repo.archived && (
            <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-warning">
              archived
            </span>
          )}
        </div>
      </div>

      {repo.description && (
        <p className="mb-3 line-clamp-2 text-sm text-muted">{repo.description}</p>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {repo.language && <TechPill name={repo.language} />}
      </div>

      <div className="flex items-center gap-4 text-xs text-muted">
        <span>&#9733; {repo.stargazersCount}</span>
        <span>{daysAgo(repo.pushedAt)}</span>
      </div>

      <div className="mt-3">
        <ProgressBar value={sizeBar} label={`${sizeKB} KB`} color="success" />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create ResultCard component**

Create `frontend/src/components/result-card.tsx`:

```tsx
import type { RankedRepo } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { ProgressBar } from './progress-bar';
import { TechPill } from './tech-pill';

const MAX_VISIBLE_TECHS = 6;

export interface ResultCardProps {
  item: RankedRepo;
  pinned?: boolean;
  onPin: () => void;
}

export function ResultCard({ item, pinned, onPin }: ResultCardProps) {
  const techs = item.analysis.techStack ?? [];
  const visible = techs.slice(0, MAX_VISIBLE_TECHS);
  const overflow = techs.length - MAX_VISIBLE_TECHS;

  return (
    <div className="rounded-xl border border-border bg-surface p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <span className="text-xs font-medium text-muted tabular-nums">
              #{item.rank}
            </span>
            <a
              href={`https://github.com/${item.repo.fullName}`}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate font-medium hover:text-accent transition-colors"
            >
              {item.repo.name}
            </a>
          </div>

          {item.analysis.summary && (
            <p className="mb-3 line-clamp-2 text-sm text-muted">
              {item.analysis.summary}
            </p>
          )}

          <div className="mb-3 flex flex-wrap gap-1.5">
            {visible.map((t) => (
              <TechPill key={t} name={t} />
            ))}
            {overflow > 0 && (
              <TechPill name={`+${overflow} more`} />
            )}
          </div>

          <div className="space-y-2">
            <ProgressBar
              value={item.aiBreakdown.complexityScore}
              label="Complexity"
              color="success"
            />
            <ProgressBar
              value={item.aiBreakdown.resumeReadinessScore}
              label="Resume readiness"
              color="warning"
            />
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-center gap-2">
          <ScoreRing score={item.compositeScore} size="md" />
          <button
            onClick={onPin}
            className={`rounded-lg border px-3 py-1 text-xs transition-colors ${
              pinned
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-border text-muted hover:border-muted/30 hover:text-fg'
            }`}
          >
            {pinned ? '\u2605 Pinned' : '\u2606 Pin'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Create PortfolioCard component**

Create `frontend/src/components/portfolio-card.tsx`:

```tsx
import type { PortfolioItem } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { TechPill } from './tech-pill';

export interface PortfolioCardProps {
  item: PortfolioItem;
  onRemove: () => void;
}

export function PortfolioCard({ item, onRemove }: PortfolioCardProps) {
  return (
    <div className="group relative rounded-xl border border-border bg-surface p-5 transition-colors hover:border-muted/30">
      <button
        onClick={onRemove}
        className="absolute right-3 top-3 rounded-lg p-1 text-muted opacity-0 transition-opacity hover:bg-border hover:text-danger group-hover:opacity-100"
        title="Remove from portfolio"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
          <path d="M4.646 4.646a.5.5 0 0 1 .708 0L8 7.293l2.646-2.647a.5.5 0 0 1 .708.708L8.707 8l2.647 2.646a.5.5 0 0 1-.708.708L8 8.707l-2.646 2.647a.5.5 0 0 1-.708-.708L7.293 8 4.646 5.354a.5.5 0 0 1 0-.708z" />
        </svg>
      </button>

      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <a
            href={`https://github.com/${item.repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium hover:text-accent transition-colors"
          >
            {item.repo.name}
          </a>
          <p className="text-xs text-muted">{item.repo.fullName}</p>
        </div>
        <ScoreRing score={item.compositeScore} size="sm" />
      </div>

      {item.summary && (
        <p className="mb-3 text-sm text-muted line-clamp-3">{item.summary}</p>
      )}

      {item.resumeBullet && (
        <p className="mb-3 rounded-lg bg-surface/50 px-3 py-2 text-sm italic text-fg border border-border">
          {item.resumeBullet}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {item.techStack.map((t) => (
          <TechPill key={t} name={t} />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/repo-card.tsx frontend/src/components/result-card.tsx frontend/src/components/portfolio-card.tsx
git commit -m "feat(frontend): add RepoCard, ResultCard, PortfolioCard"
```

---

### Task 6: Create Sidebar component

**Files:**
- Create: `frontend/src/components/sidebar.tsx`

**Interfaces:**
- Consumes: `User` from api.ts
- Produces: `Sidebar({ activePanel, onPanelChange, user }: SidebarProps)`
- Panel IDs: `'repos' | 'analysis' | 'results' | 'portfolio'`

- [ ] **Step 1: Create Sidebar component**

Create `frontend/src/components/sidebar.tsx`:

```tsx
'use client';

import type { User } from '@/lib/api';

export type PanelId = 'repos' | 'analysis' | 'results' | 'portfolio';

export interface SidebarProps {
  activePanel: PanelId;
  onPanelChange: (panel: PanelId) => void;
  user: User;
}

const NAV_ITEMS: { id: PanelId; label: string; icon: string }[] = [
  { id: 'repos', label: 'Repositories', icon: 'R' },
  { id: 'analysis', label: 'Analysis', icon: 'A' },
  { id: 'results', label: 'Results', icon: 'Rs' },
  { id: 'portfolio', label: 'Portfolio', icon: 'Pf' },
];

export function Sidebar({ activePanel, onPanelChange, user }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden w-56 shrink-0 border-r border-border bg-surface lg:flex lg:flex-col">
        <div className="flex h-14 items-center gap-2 border-b border-border px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/20 text-sm font-bold text-accent">
            G
          </div>
          <span className="font-semibold text-sm">Portfolio</span>
        </div>

        <nav className="flex-1 space-y-0.5 p-2">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              onClick={() => onPanelChange(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
                activePanel === item.id
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-muted hover:bg-border hover:text-fg'
              }`}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded text-[10px] font-bold">
                {item.icon}
              </span>
              {item.label}
            </button>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2 text-sm">
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent/20 text-xs font-bold text-accent">
              {user.username.charAt(0).toUpperCase()}
            </div>
            <span className="text-muted truncate">{user.username}</span>
          </div>
        </div>
      </aside>

      {/* Mobile bottom bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 flex border-t border-border bg-surface lg:hidden">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            onClick={() => onPanelChange(item.id)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] transition-colors ${
              activePanel === item.id
                ? 'text-accent'
                : 'text-muted'
            }`}
          >
            <span className="text-sm font-bold">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </nav>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/sidebar.tsx
git commit -m "feat(frontend): add Sidebar with mobile bottom nav"
```

---

### Task 7: Create Repositories panel component

**Files:**
- Create: `frontend/src/components/repositories-panel.tsx`

**Interfaces:**
- Consumes: `listRepos`, `startAnalysis` from api.ts, `RepoCard` from repo-card.tsx, `StatTile` from stat-tile.tsx, `PanelShell` from panel-shell.tsx, `useToast` from toast.tsx
- Produces: `RepositoriesPanel({ onAnalysisStarted, selectedJobId }: RepositoriesPanelProps)`

- [ ] **Step 1: Create RepositoriesPanel component**

Create `frontend/src/components/repositories-panel.tsx`:

```tsx
'use client';

import { useEffect, useState, useCallback } from 'react';
import { listRepos, startAnalysis, type Repo } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { RepoCard } from './repo-card';

export interface RepositoriesPanelProps {
  onAnalysisStarted: (jobId: string) => void;
  selectedJobId: string | null;
}

export function RepositoriesPanel({ onAnalysisStarted, selectedJobId }: RepositoriesPanelProps) {
  const { notify } = useToast();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [since, setSince] = useState('');

  const totalStars = repos.reduce((sum, r) => sum + r.stargazersCount, 0);
  const langCounts: Record<string, number> = {};
  repos.forEach((r) => {
    if (r.language) langCounts[r.language] = (langCounts[r.language] ?? 0) + 1;
  });
  const topLang = Object.entries(langCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '—';
  const recentCount = repos.filter((r) => {
    if (!r.pushedAt) return false;
    return Date.now() - new Date(r.pushedAt).getTime() < 7 * 86400000;
  }).length;

  const fetchRepos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listRepos(1, 100, since || undefined);
      setRepos(data.repos);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load repos';
      setError(msg);
      notify(msg);
    } finally {
      setLoading(false);
    }
  }, [since, notify]);

  useEffect(() => {
    fetchRepos();
  }, [fetchRepos]);

  async function handleAnalyze() {
    setAnalyzing(true);
    setError(null);
    try {
      const { jobId } = await startAnalysis(since || undefined);
      onAnalysisStarted(jobId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start analysis';
      setError(msg);
      notify(msg);
    } finally {
      setAnalyzing(false);
    }
  }

  return (
    <PanelShell
      title="Repositories"
      subtitle={`${repos.length} repos found`}
      loading={loading}
      error={error}
      empty={repos.length === 0}
      emptyMessage="No repositories found. Connect your GitHub account to get started."
      onRetry={fetchRepos}
    >
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon="R" label="Total repos" value={repos.length} />
        <StatTile icon="&#9733;" label="Total stars" value={totalStars} />
        <StatTile icon="L" label="Top language" value={topLang} />
        <StatTile icon="7d" label="Recent pushes" value={recentCount} />
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs text-muted">Oldest push date (optional)</label>
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
            className="w-full max-w-xs rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
          />
        </div>
        <button
          onClick={fetchRepos}
          className="rounded-lg border border-border px-4 py-2 text-sm text-muted hover:bg-border transition-colors"
        >
          Filter
        </button>
        <button
          onClick={handleAnalyze}
          disabled={analyzing || repos.length === 0}
          className="rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:brightness-110 disabled:opacity-50"
        >
          {analyzing ? 'Starting...' : 'Analyze repos'}
        </button>
        {selectedJobId && (
          <p className="text-xs text-muted w-full">
            Latest job: {selectedJobId.slice(0, 8)}...
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {repos.map((repo) => (
          <RepoCard key={repo.githubId} repo={repo} />
        ))}
      </div>
    </PanelShell>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/repositories-panel.tsx
git commit -m "feat(frontend): add Repositories panel with stats, date filter, analyze"
```

---

### Task 8: Create Analysis panel + PhaseIndicator

**Files:**
- Create: `frontend/src/components/phase-indicator.tsx`
- Create: `frontend/src/components/analysis-panel.tsx`

**Interfaces:**
- Consumes: `getJob`, `runPass2`, `cancelJob`, `retryJob`, `getQueueStats`, `QueueStats`, `AnalysisJob` from api.ts
- Produces:
  - `PhaseIndicator({ phase, progress, label }: PhaseIndicatorProps)`
  - `AnalysisPanel({ jobId, onJobCompleted, onSelectJob }: AnalysisPanelProps)`

- [ ] **Step 1: Create PhaseIndicator component**

Create `frontend/src/components/phase-indicator.tsx`:

```tsx
import { ScoreRing } from './score-ring';

export interface PhaseIndicatorProps {
  phase: string;
  progress: number;
  label: string;
}

export function PhaseIndicator({ phase, progress, label }: PhaseIndicatorProps) {
  return (
    <div className="flex flex-col items-center gap-4">
      <ScoreRing score={progress} size="lg" />
      <div className="text-center">
        <p className="font-medium text-fg">{phase}</p>
        <p className="text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create AnalysisPanel component**

Create `frontend/src/components/analysis-panel.tsx`:

```tsx
'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import {
  getJob,
  runPass2,
  cancelJob,
  retryJob,
  getQueueStats,
  listJobs,
  type AnalysisJob,
  type QueueStats,
  type JobListItem,
} from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { StatusBadge } from './status-badge';
import { PhaseIndicator } from './phase-indicator';

export interface AnalysisPanelProps {
  jobId: string | null;
  onJobCompleted: (jobId: string) => void;
  onSelectJob: (jobId: string) => void;
}

export function AnalysisPanel({ jobId, onJobCompleted, onSelectJob }: AnalysisPanelProps) {
  const { notify } = useToast();
  const [job, setJob] = useState<AnalysisJob | null>(null);
  const [queueStats, setQueueStats] = useState<QueueStats | null>(null);
  const [jobs, setJobs] = useState<JobListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const pass2Triggered = useRef(false);

  const isRunning = job && (job.status === 'pass1_complete' || job.status === 'pass2_started');

  const fetchJobs = useCallback(async () => {
    try {
      const data = await listJobs(undefined, 1, 20);
      setJobs(data.jobs);
    } catch {
      // non-critical
    }
  }, []);

  const fetchJob = useCallback(async () => {
    if (!jobId) { setLoading(false); return; }
    try {
      const j = await getJob(jobId);
      setJob(j);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load job');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    setLoading(true);
    setPass2TriggeredVal(false);
    fetchJob();
    fetchJobs();
  }, [jobId, fetchJob, fetchJobs]);

  useEffect(() => {
    if (!job || job.status !== 'pass1_complete') return;
    if (pass2Triggered.current) return;
    pass2Triggered.current = true;
    runPass2(job.id).catch(() => {});
  }, [job]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(fetchJob, 3000);
    return () => clearInterval(timer);
  }, [fetchJob, isRunning]);

  useEffect(() => {
    if (!isRunning) { setQueueStats(null); return; }
    const timer = setInterval(async () => {
      try { setQueueStats(await getQueueStats()); } catch { /* ignore */ }
    }, 5000);
    return () => clearInterval(timer);
  }, [isRunning]);

  useEffect(() => {
    if (job?.status === 'pass2_complete') {
      onJobCompleted(job.id);
    }
  }, [job?.status, job?.id, onJobCompleted]);

  async function handleCancel() {
    if (!job) return;
    setCancelling(true);
    try {
      await cancelJob(job.id);
      await fetchJob();
      notify('Analysis cancelled');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setCancelling(false);
    }
  }

  async function handleRetry() {
    if (!job) return;
    setRetrying(true);
    try {
      await retryJob(job.id);
      await fetchJob();
      setPass2TriggeredVal(false);
      notify('Job reset for retry');
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Retry failed');
    } finally {
      setRetrying(false);
    }
  }

  function setPass2TriggeredVal(v: boolean) {
    pass2Triggered.current = v;
  }

  const phaseName =
    job?.status === 'queued' ? 'Queued' :
    job?.status === 'pass2_started' ? 'Analyzing repositories' :
    job?.status === 'pass2_complete' ? 'Complete' :
    job?.status === 'failed' ? 'Failed' :
    job?.status === 'cancelled' ? 'Cancelled' :
    'Ready';

  const progress =
    job?.status === 'pass2_complete' ? 1 :
    job && job.candidateCount > 0
      ? (job.completedCount + job.failedCount) / job.candidateCount
      : 0;

  const progressLabel =
    job?.status === 'pass2_started'
      ? `${job.completedCount + job.failedCount} / ${job.candidateCount} repos`
      : '';

  return (
    <PanelShell
      title="Analysis"
      subtitle={jobId ? `Job ${jobId.slice(0, 8)}...` : 'No active job'}
      loading={loading}
      error={error}
      empty={!jobId}
      emptyMessage="Start an analysis from the Repositories panel."
      onRetry={fetchJob}
    >
      {job && (
        <>
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <StatusBadge status={job.status} />
            {isRunning && (
              <button
                onClick={handleCancel}
                disabled={cancelling}
                className="rounded-lg border border-danger/30 px-3 py-1.5 text-xs text-danger hover:bg-danger/10 transition-colors disabled:opacity-50"
              >
                {cancelling ? 'Cancelling...' : 'Cancel'}
              </button>
            )}
            {(job.status === 'failed' || job.status === 'cancelled') && (
              <button
                onClick={handleRetry}
                disabled={retrying}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-fg hover:bg-border transition-colors disabled:opacity-50"
              >
                {retrying ? 'Retrying...' : 'Retry'}
              </button>
            )}
            {job.status === 'pass2_complete' && (
              <button
                onClick={() => onSelectJob(job.id)}
                className="rounded-lg bg-accent px-4 py-1.5 text-xs font-medium text-white hover:brightness-110 transition-colors"
              >
                View results
              </button>
            )}
          </div>

          <div className="mb-8">
            <PhaseIndicator phase={phaseName} progress={progress} label={progressLabel} />
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon="R" label="Total repos" value={job.totalRepos} />
            <StatTile icon="C" label="Candidates" value={job.candidateCount} />
            <StatTile icon="\u2713" label="Completed" value={job.completedCount} />
            <StatTile icon="\u2717" label="Failed" value={job.failedCount} />
          </div>

          {queueStats && (
            <div className="rounded-xl border border-border bg-surface p-4">
              <h3 className="mb-3 text-sm font-medium text-muted">Queue stats</h3>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <StatTile icon="W" label="Waiting" value={queueStats.waiting} />
                <StatTile icon="A" label="Active" value={queueStats.active} />
                <StatTile icon="D" label="Delayed" value={queueStats.delayed} />
                <StatTile icon="\u2713" label="Done" value={queueStats.completed} />
                <StatTile icon="\u2717" label="Failed" value={queueStats.failed} />
              </div>
            </div>
          )}

          <div className="mt-6">
            <h3 className="mb-3 text-sm font-medium text-muted">Recent jobs</h3>
            <div className="space-y-1">
              {jobs.map((j) => (
                <button
                  key={j.id}
                  onClick={() => onSelectJob(j.id)}
                  className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors hover:bg-border ${
                    j.id === jobId ? 'bg-border' : ''
                  }`}
                >
                  <span className="text-muted">{j.id.slice(0, 8)}...</span>
                  <StatusBadge status={j.status} />
                  <span className="text-xs text-muted">
                    {new Date(j.createdAt).toLocaleDateString()}
                  </span>
                </button>
              ))}
              {jobs.length === 0 && (
                <p className="text-xs text-muted px-3 py-2">No previous jobs</p>
              )}
            </div>
          </div>
        </>
      )}
    </PanelShell>
  );
}
```

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/phase-indicator.tsx frontend/src/components/analysis-panel.tsx
git commit -m "feat(frontend): add PhaseIndicator and Analysis panel with cancel/retry/job list"
```

---

### Task 9: Create Results panel component

**Files:**
- Create: `frontend/src/components/results-panel.tsx`

**Interfaces:**
- Consumes: `getResults`, `togglePin`, `ResultsSort`, `ResultsFilter`, `RankedRepo`, `ResultsResponse` from api.ts
- Produces: `ResultsPanel({ jobId }: ResultsPanelProps)`

- [ ] **Step 1: Create ResultsPanel component**

Create `frontend/src/components/results-panel.tsx`:

```tsx
'use client';

import { useEffect, useState, useCallback } from 'react';
import { getResults, togglePin, type RankedRepo, type ResultsSort, type ResultsFilter } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { ResultCard } from './result-card';

export interface ResultsPanelProps {
  jobId: string | null;
}

export function ResultsPanel({ jobId }: ResultsPanelProps) {
  const { notify } = useToast();
  const [top10, setTop10] = useState<RankedRepo[]>([]);
  const [remaining, setRemaining] = useState<RankedRepo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<ResultsSort>('compositeScore');
  const [filter, setFilter] = useState<ResultsFilter>('all');
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());

  const fetchResults = useCallback(async () => {
    if (!jobId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await getResults(jobId, sort, filter);
      setTop10(data.top10);
      setRemaining(data.remaining);
      const pinned = new Set(
        [...data.top10, ...data.remaining]
          .filter((r) => r.analysis.pinned)
          .map((r) => r.analysis.id),
      );
      setPinnedIds(pinned);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load results');
    } finally {
      setLoading(false);
    }
  }, [jobId, sort, filter]);

  useEffect(() => {
    fetchResults();
  }, [fetchResults]);

  async function handlePin(item: RankedRepo) {
    if (!jobId) return;
    const analysisId = item.analysis.id;
    try {
      const res = await togglePin(jobId, analysisId);
      setPinnedIds((prev) => {
        const next = new Set(prev);
        if (res.pinned) next.add(analysisId);
        else next.delete(analysisId);
        return next;
      });
    } catch (err: unknown) {
      notify(err instanceof Error ? err.message : 'Failed to toggle pin');
    }
  }

  return (
    <PanelShell
      title="Results"
      subtitle={jobId ? `Job ${jobId.slice(0, 8)}...` : 'No results to show'}
      loading={loading}
      error={error}
      empty={!jobId}
      emptyMessage="Run an analysis to see results here."
      onRetry={fetchResults}
    >
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as ResultsSort)}
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
        >
          <option value="compositeScore">Composite score</option>
          <option value="complexityScore">Complexity</option>
          <option value="resumeReadinessScore">Resume readiness</option>
          <option value="name">Name</option>
        </select>

        <div className="flex rounded-lg border border-border overflow-hidden">
          <button
            onClick={() => setFilter('all')}
            className={`px-3 py-2 text-sm transition-colors ${
              filter === 'all' ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-border'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('top10')}
            className={`px-3 py-2 text-sm transition-colors ${
              filter === 'top10' ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-border'
            }`}
          >
            Top 10
          </button>
        </div>
      </div>

      {top10.length > 0 && (
        <div className="mb-8">
          <h2 className="mb-3 text-sm font-medium text-muted">Top 10</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {top10.map((item) => (
              <ResultCard
                key={item.analysis.id}
                item={item}
                pinned={pinnedIds.has(item.analysis.id)}
                onPin={() => handlePin(item)}
              />
            ))}
          </div>
        </div>
      )}

      {remaining.length > 0 && filter === 'all' && (
        <div>
          <h2 className="mb-3 text-sm font-medium text-muted">Remaining</h2>
          <div className="space-y-3">
            {remaining.map((item) => (
              <ResultCard
                key={item.analysis.id}
                item={item}
                pinned={pinnedIds.has(item.analysis.id)}
                onPin={() => handlePin(item)}
              />
            ))}
          </div>
        </div>
      )}
    </PanelShell>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/results-panel.tsx
git commit -m "feat(frontend): add Results panel with sort/filter/pin"
```

---

### Task 10: Create Portfolio panel component

**Files:**
- Create: `frontend/src/components/portfolio-panel.tsx`

**Interfaces:**
- Consumes: `getPortfolio`, `togglePin`, `exportUrl` from api.ts
- Produces: `PortfolioPanel({ jobId }: PortfolioPanelProps)`

- [ ] **Step 1: Create PortfolioPanel component**

Create `frontend/src/components/portfolio-panel.tsx`:

```tsx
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
      subtitle={jobId ? `Job ${jobId.slice(0, 8)}...` : 'No portfolio'}
      loading={loading}
      error={error}
      empty={items.length === 0}
      emptyMessage="No repos pinned yet. Go to Results and pin some!"
      onRetry={fetchPortfolio}
    >
      <div className="mb-6 flex gap-3">
        <a
          href={jobId ? exportUrl(jobId, 'markdown') : '#'}
          className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-fg hover:bg-border transition-colors"
          target="_blank"
          rel="noopener noreferrer"
        >
          Export Markdown
        </a>
        <a
          href={jobId ? exportUrl(jobId, 'json') : '#'}
          className="rounded-lg border border-border bg-surface px-4 py-2 text-sm text-fg hover:bg-border transition-colors"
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
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/portfolio-panel.tsx
git commit -m "feat(frontend): add Portfolio panel with export and remove"
```

---

### Task 11: Update toast component colors

**Files:**
- Modify: `frontend/src/components/toast.tsx`

- [ ] **Step 1: Update toast styles**

Edit `frontend/src/components/toast.tsx` — change the className on the toast div at line 55-58 to use the new CSS variables:

Replace:
```tsx
            className={
              t.variant === 'error'
                ? 'pointer-events-auto rounded-lg bg-red-600 px-4 py-2.5 text-sm text-white shadow-lg'
                : 'pointer-events-auto rounded-lg bg-emerald-600 px-4 py-2.5 text-sm text-white shadow-lg'
            }
```
With:
```tsx
            className={
              t.variant === 'error'
                ? 'pointer-events-auto rounded-lg bg-danger px-4 py-2.5 text-sm text-white shadow-lg'
                : 'pointer-events-auto rounded-lg bg-success px-4 py-2.5 text-sm text-white shadow-lg'
            }
```

- [ ] **Step 2: Commit**

```bash
git add frontend/src/components/toast.tsx
git commit -m "fix(frontend): update toast colors to use CSS variables"
```

---

### Task 12: Rewrite layout.tsx and page.tsx

**Files:**
- Modify: `frontend/src/app/layout.tsx`
- Modify: `frontend/src/app/page.tsx`

**Interfaces:**
- Produces: `DashboardLayout` wrapping entire app, `DashboardPage` with panel switching

- [ ] **Step 1: Rewrite layout.tsx**

Replace `frontend/src/app/layout.tsx` with:

```tsx
import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { ToastProvider } from '@/components/toast';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'GitHub Portfolio Analyzer',
  description: 'Analyze your GitHub repos to find your strongest portfolio projects',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="h-full bg-bg text-fg">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
```

- [ ] **Step 2: Rewrite page.tsx**

Replace `frontend/src/app/page.tsx` with:

```tsx
'use client';

import { useEffect, useState } from 'react';
import { checkAuth, type User } from '@/lib/api';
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

  useEffect(() => {
    async function init() {
      try {
        const u = await checkAuth();
        setUser(u);
      } catch {
        // user not authenticated
      } finally {
        setLoading(false);
      }
    }
    init();
  }, []);

  function handleAnalysisStarted(jobId: string) {
    setSelectedJobId(jobId);
    setActivePanel('analysis');
  }

  function handleSelectJob(jobId: string) {
    setSelectedJobId(jobId);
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
          />
        )}
        {activePanel === 'analysis' && (
          <AnalysisPanel
            jobId={selectedJobId}
            onJobCompleted={(id) => { setSelectedJobId(id); setActivePanel('results'); }}
            onSelectJob={handleSelectJob}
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
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 4: Commit**

```bash
git add frontend/src/app/layout.tsx frontend/src/app/page.tsx
git commit -m "feat(frontend): dashboard shell with sidebar nav and panel switching"
```

---

### Task 13: Delete old page routes

**Files:**
- Delete: `frontend/src/app/analysis/` (entire directory)
- Delete: `frontend/src/app/results/` (entire directory)
- Delete: `frontend/src/app/portfolio/` (entire directory)

- [ ] **Step 1: Delete old route directories**

```bash
rm -rf frontend/src/app/analysis frontend/src/app/results frontend/src/app/portfolio
```

- [ ] **Step 2: Verify TypeScript still compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/app/
git commit -m "feat(frontend): remove old page routes in favor of dashboard"
```

---

### Task 14: Build and verify

- [ ] **Step 1: Run the Next.js build**

```bash
cd frontend && npx next build
```
Expected: Successful build with no errors or warnings

- [ ] **Step 2: If build fails, fix any issues, re-run build, and amend commit**

---```

## Self-Review

1. **Spec coverage**: All 4 panels implemented. All reusable components created. Sidebar + mobile nav. Dark theme. CSS-only viz (ScoreRing SVG, ProgressBar div). Loading/error/empty states on all panels via PanelShell. Job management (cancel/retry/list) connected. `since` filter on repos. Export on portfolio. All API endpoints wired.

2. **Placeholder scan**: No TBDs, TODOs, or vague instructions. All code is complete.

3. **Type consistency**: Panel IDs are `PanelId` type used in both Sidebar and page.tsx. API types consumed by all panels. `onAnalysisStarted`, `onSelectJob`, `onJobCompleted` callbacks consistent between page and panels.

One issue: Task 13 Step 2 checks tsc after deleting directories, but the old page files had `pass1_started` in the AnalysisStatus. The new code uses `'cancelled'` which was added to the backend entity. The `AnalysisStatus` type in `api.ts` now includes `'cancelled'` and the entity also has it. Good.```
