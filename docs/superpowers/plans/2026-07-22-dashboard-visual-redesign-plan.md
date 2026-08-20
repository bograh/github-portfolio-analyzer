# Dashboard Visual Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the existing dashboard (sidebar + Repositories/Analysis/Results/Portfolio panels) into a light, elevated "SaaS dashboard" look — indigo accent, shadow-based cards, real icons, pill controls — with a derived dark variant, without touching architecture, routing, the API client, or the backend.

**Architecture:** Same single-page dashboard from `2026-07-22-frontend-redesign-plan.md` — sidebar-driven panel switching, self-contained panels, `PanelShell` wrapper. This plan only changes color tokens and component visual treatment, plus two small additions: a shared inline icon-set file, and a `headerRight` slot on `PanelShell` (used for a personalized greeting + date chip on Repositories, and a job-id chip on the other three panels).

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind v4, TypeScript. No component libraries, no chart libraries, no icon libraries (hand-written inline SVG).

## Global Constraints

- Pure Tailwind v4 — no shadcn/ui, no component library, no chart library, no icon package
- Light-first theme with a `prefers-color-scheme: dark` derived dark variant — both must keep working (the codebase already relies on Tailwind v4's default media-based `dark:` variant, confirmed in `src/app/error.tsx`)
- Cards use `shadow-sm` + no border in light mode; `dark:border dark:border-border dark:shadow-none` in dark mode (shadows don't read against a near-black background)
- `accent` and `success` are distinct color tokens — `accent` is never reused for a status meaning
- All icons are hand-written inline SVG components in `src/components/icons.tsx` — no `<img>`, no unicode glyphs, no icon package
- No backend, routing, or API client (`src/lib/api.ts`) changes
- No new global state beyond what already exists (toast context, `selectedJobId`)

## File Structure

```
frontend/src/
├── app/
│   ├── globals.css                     # Modified: light-first color tokens, new --info token
│   └── page.tsx                        # Modified: pass `user` prop to RepositoriesPanel
└── components/
    ├── icons.tsx                        # New: shared inline SVG icon set
    ├── stat-tile.tsx                    # Modified: icon prop string → ReactNode, circular badge
    ├── progress-bar.tsx                 # Modified: add `info` color option
    ├── tech-pill.tsx                    # Modified: soft-tint pill, no border
    ├── status-badge.tsx                 # Modified: dot colors remapped to new tokens
    ├── panel-shell.tsx                  # Modified: add `headerRight` slot, bolder title
    ├── repo-card.tsx                    # Modified: shadow card, soft-tint chips, star icon
    ├── result-card.tsx                  # Modified: shadow card, icon-based pin toggle
    ├── portfolio-card.tsx               # Modified: shadow card, icon swap, soft-tint quote block
    ├── sidebar.tsx                      # Modified: icon swap, pill active state
    ├── repositories-panel.tsx           # Modified: greeting header, `user` prop, icon StatTiles
    ├── analysis-panel.tsx               # Modified: headerRight job chip, icon StatTiles, restyled job rows
    ├── results-panel.tsx                # Modified: headerRight job chip, segmented sort/filter control
    ├── portfolio-panel.tsx              # Modified: headerRight job chip, pill export buttons
    ├── score-ring.tsx                   # No changes — colors flow from --accent/--border automatically
    └── phase-indicator.tsx              # No changes — inherits ScoreRing's new colors automatically
```

---

### Task 1: Update globals.css with light-first color tokens

**Files:**
- Modify: `frontend/src/app/globals.css`

**Interfaces:**
- Produces: CSS custom properties `--bg`, `--fg`, `--surface`, `--border`, `--accent`, `--muted`, `--success`, `--warning`, `--danger`, `--info`, and the matching `--color-*` Tailwind theme mappings — consumed by every component in this plan via `bg-accent`, `text-info`, `bg-info`, etc.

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
  --color-info: var(--info);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

:root {
  --bg: #fafafa;
  --fg: #171717;
  --surface: #ffffff;
  --border: #f0f0f2;
  --accent: #4f46e5;
  --muted: #6b7280;
  --success: #16a34a;
  --warning: #d97706;
  --danger: #dc2626;
  --info: #2563eb;
}

@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0b0b0f;
    --fg: #f4f4f5;
    --surface: #18181c;
    --border: #26262c;
    --accent: #818cf8;
    --muted: #9a9aa2;
    --success: #4ade80;
    --warning: #fbbf24;
    --danger: #f87171;
    --info: #60a5fa;
  }
}

body {
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-sans, Arial, Helvetica, sans-serif);
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/app/globals.css
git commit -m "feat(frontend): light-first indigo color system with info token"
```

---

### Task 2: Create shared inline icon set

**Files:**
- Create: `frontend/src/components/icons.tsx`

**Interfaces:**
- Produces: `IconProps { className?: string }`, and components `RepoIcon`, `ActivityIcon`, `BarChartIcon`, `BriefcaseIcon`, `StarOutlineIcon`, `StarFilledIcon`, `ClockIcon`, `CodeIcon`, `CheckIcon`, `XIcon`, `CalendarIcon` — each accepts `{ className }`, defaults to `h-5 w-5`, renders a 24x24-viewbox inline SVG using `currentColor`.

- [ ] **Step 1: Create icons.tsx**

Create `frontend/src/components/icons.tsx`:

```tsx
export interface IconProps {
  className?: string;
}

export function RepoIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H18a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5v-14Z" />
      <path d="M4 17.5A2.5 2.5 0 0 1 6.5 15H19" />
    </svg>
  );
}

export function ActivityIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 12h4l2.5-7 5 14 2.5-7H21" />
    </svg>
  );
}

export function BarChartIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 20V10M12 20V4M20 20v-6" />
    </svg>
  );
}

export function BriefcaseIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3" y="7.5" width="18" height="12" rx="2" />
      <path d="M8 7.5V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1.5M3 12.5h18" />
    </svg>
  );
}

const STAR_PATH =
  'M12 3.5l2.6 5.4 5.9.7-4.3 4.1 1.1 5.9L12 16.7l-5.3 2.9 1.1-5.9L3.5 9.6l5.9-.7L12 3.5Z';

export function StarOutlineIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={STAR_PATH} />
    </svg>
  );
}

export function StarFilledIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d={STAR_PATH} />
    </svg>
  );
}

export function ClockIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

export function CodeIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M9 18l-5-6 5-6M15 6l5 6-5 6" />
    </svg>
  );
}

export function CheckIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 12.5l5 5L20 6" />
    </svg>
  );
}

export function XIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}

export function CalendarIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3.5" y="5" width="17" height="16" rx="2" />
      <path d="M3.5 9.5h17M8 3v3.5M16 3v3.5" />
    </svg>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/icons.tsx
git commit -m "feat(frontend): add shared inline SVG icon set"
```

---

### Task 3: Restyle StatTile, ProgressBar, TechPill, StatusBadge

**Files:**
- Modify: `frontend/src/components/stat-tile.tsx`
- Modify: `frontend/src/components/progress-bar.tsx`
- Modify: `frontend/src/components/tech-pill.tsx`
- Modify: `frontend/src/components/status-badge.tsx`

**Interfaces:**
- Consumes: `--color-info` from Task 1
- Produces: `StatTile({ icon, label, value, trend? })` — **`icon` is now `ReactNode`, not `string`** (breaking change consumed by Tasks 7-8); `ProgressBar({ value, label?, color? })` — `color` now accepts `'success' | 'warning' | 'danger' | 'info'`; `TechPill`, `StatusBadge` unchanged signatures

- [ ] **Step 1: Replace stat-tile.tsx**

Replace `frontend/src/components/stat-tile.tsx` with:

```tsx
import type { ReactNode } from 'react';

export interface StatTileProps {
  icon: ReactNode;
  label: string;
  value: string | number;
  trend?: 'up' | 'down';
}

export function StatTile({ icon, label, value, trend }: StatTileProps) {
  return (
    <div className="rounded-2xl bg-surface p-5 shadow-sm dark:border dark:border-border dark:shadow-none">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
          {icon}
        </span>
        <span className="text-sm text-muted">{label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{value}</span>
        {trend && (
          <span className={trend === 'up' ? 'text-success text-xs' : 'text-danger text-xs'}>
            {trend === 'up' ? '↑' : '↓'}
          </span>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Replace progress-bar.tsx**

Replace `frontend/src/components/progress-bar.tsx` with:

```tsx
const COLORS = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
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

- [ ] **Step 3: Replace tech-pill.tsx**

Replace `frontend/src/components/tech-pill.tsx` with:

```tsx
export interface TechPillProps {
  name: string;
}

export function TechPill({ name }: TechPillProps) {
  return (
    <span className="inline-block rounded-full bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent">
      {name}
    </span>
  );
}
```

- [ ] **Step 4: Replace status-badge.tsx**

Replace `frontend/src/components/status-badge.tsx` with:

```tsx
const STATUS_COLORS: Record<string, string> = {
  queued: 'bg-muted',
  pass1_started: 'bg-info',
  pass1_complete: 'bg-info',
  pass2_started: 'bg-warning',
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

- [ ] **Step 5: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: Errors in `repositories-panel.tsx` and `analysis-panel.tsx` (their `StatTile icon="..."` string calls no longer match `ReactNode`) — this is expected and fixed in Tasks 7-8. Confirm there are no *other* errors.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/components/stat-tile.tsx frontend/src/components/progress-bar.tsx frontend/src/components/tech-pill.tsx frontend/src/components/status-badge.tsx
git commit -m "feat(frontend): restyle StatTile/ProgressBar/TechPill/StatusBadge with new tokens"
```

---

### Task 4: Add headerRight slot to PanelShell

**Files:**
- Modify: `frontend/src/components/panel-shell.tsx`

**Interfaces:**
- Produces: `PanelShell({ title, subtitle?, headerRight?, loading, error, empty, emptyMessage?, onRetry?, children })` — new `headerRight?: ReactNode` prop, rendered top-right of the title block. Consumed by Tasks 7-10.

- [ ] **Step 1: Replace panel-shell.tsx**

Replace `frontend/src/components/panel-shell.tsx` with:

```tsx
import type { ReactNode } from 'react';

export interface PanelShellProps {
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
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
  headerRight,
  loading,
  error,
  empty,
  emptyMessage = 'Nothing to show yet.',
  onRetry,
  children,
}: PanelShellProps) {
  return (
    <div className="flex flex-1 flex-col p-6 lg:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        </div>
        {headerRight && <div className="shrink-0">{headerRight}</div>}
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

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: Same pre-existing `StatTile` errors as Task 3 (not yet fixed), no new errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/panel-shell.tsx
git commit -m "feat(frontend): add headerRight slot and bolder title to PanelShell"
```

---

### Task 5: Restyle RepoCard, ResultCard, PortfolioCard

**Files:**
- Modify: `frontend/src/components/repo-card.tsx`
- Modify: `frontend/src/components/result-card.tsx`
- Modify: `frontend/src/components/portfolio-card.tsx`

**Interfaces:**
- Consumes: `StarOutlineIcon`, `StarFilledIcon`, `XIcon` from `icons.tsx` (Task 2)
- Produces: `RepoCard({ repo })`, `ResultCard({ item, pinned?, onPin })`, `PortfolioCard({ item, onRemove })` — same signatures as before, visual-only change

- [ ] **Step 1: Replace repo-card.tsx**

Replace `frontend/src/components/repo-card.tsx` with:

```tsx
import type { Repo } from '@/lib/api';
import { TechPill } from './tech-pill';
import { ProgressBar } from './progress-bar';
import { StarOutlineIcon } from './icons';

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
    <div className="rounded-2xl bg-surface p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border dark:border-border dark:shadow-none">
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
            <span className="rounded-full bg-muted/10 px-2 py-0.5 text-[10px] text-muted">
              fork
            </span>
          )}
          {repo.archived && (
            <span className="rounded-full bg-warning/10 px-2 py-0.5 text-[10px] text-warning">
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
        <span className="inline-flex items-center gap-1">
          <StarOutlineIcon className="h-3.5 w-3.5" />
          {repo.stargazersCount}
        </span>
        <span>{daysAgo(repo.pushedAt)}</span>
      </div>

      <div className="mt-3">
        <ProgressBar value={sizeBar} label={`${sizeKB} KB`} color="info" />
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Replace result-card.tsx**

Replace `frontend/src/components/result-card.tsx` with:

```tsx
import type { RankedRepo } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { ProgressBar } from './progress-bar';
import { TechPill } from './tech-pill';
import { StarFilledIcon, StarOutlineIcon } from './icons';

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
    <div className="rounded-2xl bg-surface p-5 shadow-sm dark:border dark:border-border dark:shadow-none">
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
              className="truncate font-medium text-fg hover:text-accent transition-colors"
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
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
              pinned
                ? 'border-accent/30 bg-accent/10 text-accent'
                : 'border-border text-muted hover:border-muted/30 hover:text-fg'
            }`}
          >
            {pinned ? (
              <StarFilledIcon className="h-3.5 w-3.5" />
            ) : (
              <StarOutlineIcon className="h-3.5 w-3.5" />
            )}
            {pinned ? 'Pinned' : 'Pin'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Replace portfolio-card.tsx**

Replace `frontend/src/components/portfolio-card.tsx` with:

```tsx
import type { PortfolioItem } from '@/lib/api';
import { ScoreRing } from './score-ring';
import { TechPill } from './tech-pill';
import { XIcon } from './icons';

export interface PortfolioCardProps {
  item: PortfolioItem;
  onRemove: () => void;
}

export function PortfolioCard({ item, onRemove }: PortfolioCardProps) {
  return (
    <div className="group relative rounded-2xl bg-surface p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md dark:border dark:border-border dark:shadow-none">
      <button
        onClick={onRemove}
        className="absolute right-3 top-3 rounded-full p-1.5 text-muted opacity-0 transition-opacity hover:bg-danger/10 hover:text-danger group-hover:opacity-100"
        title="Remove from portfolio"
      >
        <XIcon className="h-4 w-4" />
      </button>

      <div className="mb-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <a
            href={`https://github.com/${item.repo.fullName}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium truncate hover:text-accent transition-colors"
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
        <p className="mb-3 rounded-lg bg-accent/5 px-3 py-2 text-sm italic text-fg">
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
Expected: Same pre-existing `StatTile` errors as Task 3 (not yet fixed), no new errors

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/repo-card.tsx frontend/src/components/result-card.tsx frontend/src/components/portfolio-card.tsx
git commit -m "feat(frontend): restyle RepoCard/ResultCard/PortfolioCard as shadow cards"
```

---

### Task 6: Restyle Sidebar with real icons and pill active state

**Files:**
- Modify: `frontend/src/components/sidebar.tsx`

**Interfaces:**
- Consumes: `RepoIcon`, `ActivityIcon`, `BarChartIcon`, `BriefcaseIcon`, `IconProps` from `icons.tsx` (Task 2)
- Produces: `Sidebar({ activePanel, onPanelChange, user })` — same signature, `PanelId` type unchanged

- [ ] **Step 1: Replace sidebar.tsx**

Replace `frontend/src/components/sidebar.tsx` with:

```tsx
'use client';

import type { ComponentType } from 'react';
import type { User } from '@/lib/api';
import {
  RepoIcon,
  ActivityIcon,
  BarChartIcon,
  BriefcaseIcon,
  type IconProps,
} from './icons';

export type PanelId = 'repos' | 'analysis' | 'results' | 'portfolio';

export interface SidebarProps {
  activePanel: PanelId;
  onPanelChange: (panel: PanelId) => void;
  user: User;
}

const NAV_ITEMS: { id: PanelId; label: string; Icon: ComponentType<IconProps> }[] = [
  { id: 'repos', label: 'Repositories', Icon: RepoIcon },
  { id: 'analysis', label: 'Analysis', Icon: ActivityIcon },
  { id: 'results', label: 'Results', Icon: BarChartIcon },
  { id: 'portfolio', label: 'Portfolio', Icon: BriefcaseIcon },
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
          {NAV_ITEMS.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => onPanelChange(id)}
              className={`flex w-full items-center gap-3 rounded-full px-3 py-2 text-sm transition-colors ${
                activePanel === id
                  ? 'bg-accent/10 text-accent font-medium'
                  : 'text-muted hover:bg-border hover:text-fg'
              }`}
            >
              <Icon className="h-5 w-5" />
              {label}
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
        {NAV_ITEMS.map(({ id, label, Icon }) => (
          <button
            key={id}
            onClick={() => onPanelChange(id)}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] transition-colors ${
              activePanel === id ? 'text-accent' : 'text-muted'
            }`}
          >
            <Icon className="h-5 w-5" />
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: Same pre-existing `StatTile` errors as Task 3 (not yet fixed), no new errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/sidebar.tsx
git commit -m "feat(frontend): sidebar icon swap and pill active state"
```

---

### Task 7: Add greeting header to Repositories panel

**Files:**
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/components/repositories-panel.tsx`

**Interfaces:**
- Consumes: `RepoIcon`, `StarFilledIcon`, `CodeIcon`, `ClockIcon`, `CalendarIcon` from `icons.tsx` (Task 2); `headerRight` prop from `PanelShell` (Task 4); `ReactNode` icon prop from `StatTile` (Task 3)
- Produces: `RepositoriesPanel({ onAnalysisStarted, selectedJobId, user })` — **`user: User` is a new required prop**, supplied by `page.tsx`

- [ ] **Step 1: Edit page.tsx to pass user to RepositoriesPanel**

In `frontend/src/app/page.tsx`, replace:

```tsx
        {activePanel === 'repos' && (
          <RepositoriesPanel
            onAnalysisStarted={handleAnalysisStarted}
            selectedJobId={selectedJobId}
          />
        )}
```

With:

```tsx
        {activePanel === 'repos' && (
          <RepositoriesPanel
            onAnalysisStarted={handleAnalysisStarted}
            selectedJobId={selectedJobId}
            user={user}
          />
        )}
```

- [ ] **Step 2: Replace repositories-panel.tsx**

Replace `frontend/src/components/repositories-panel.tsx` with:

```tsx
'use client';

import { useEffect, useState, useCallback } from 'react';
import { listRepos, startAnalysis, type Repo, type User } from '@/lib/api';
import { useToast } from './toast';
import { PanelShell } from './panel-shell';
import { StatTile } from './stat-tile';
import { RepoCard } from './repo-card';
import { RepoIcon, StarFilledIcon, CodeIcon, ClockIcon, CalendarIcon } from './icons';

export interface RepositoriesPanelProps {
  onAnalysisStarted: (jobId: string) => void;
  selectedJobId: string | null;
  user: User;
}

export function RepositoriesPanel({ onAnalysisStarted, selectedJobId, user }: RepositoriesPanelProps) {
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

  const today = new Date().toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <PanelShell
      title={`Hello, ${user.username}`}
      subtitle={`${repos.length} repos found`}
      headerRight={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs text-muted shadow-sm dark:border dark:border-border dark:shadow-none">
          <CalendarIcon className="h-3.5 w-3.5" />
          {today}
        </span>
      }
      loading={loading}
      error={error}
      empty={repos.length === 0}
      emptyMessage="No repositories found. Connect your GitHub account to get started."
      onRetry={fetchRepos}
    >
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={<RepoIcon />} label="Total repos" value={repos.length} />
        <StatTile icon={<StarFilledIcon />} label="Total stars" value={totalStars} />
        <StatTile icon={<CodeIcon />} label="Top language" value={topLang} />
        <StatTile icon={<ClockIcon />} label="Recent pushes" value={recentCount} />
      </div>

      <div className="mb-6 flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <label className="mb-1 block text-xs text-muted">Oldest push date (optional)</label>
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
            className="w-full max-w-xs rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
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
          className="rounded-full bg-accent px-5 py-2 text-sm font-medium text-white transition-colors hover:brightness-110 disabled:opacity-50"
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

- [ ] **Step 3: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: Same pre-existing `analysis-panel.tsx` `StatTile` errors as Task 3 (fixed in Task 8), no other errors — the `repositories-panel.tsx` errors from Task 3 are now resolved

- [ ] **Step 4: Commit**

```bash
git add frontend/src/app/page.tsx frontend/src/components/repositories-panel.tsx
git commit -m "feat(frontend): personalized greeting header on Repositories panel"
```

---

### Task 8: Restyle Analysis panel

**Files:**
- Modify: `frontend/src/components/analysis-panel.tsx`

**Interfaces:**
- Consumes: `RepoIcon`, `CodeIcon`, `CheckIcon`, `XIcon`, `ClockIcon`, `ActivityIcon` from `icons.tsx` (Task 2); `headerRight` prop from `PanelShell` (Task 4); `ReactNode` icon prop from `StatTile` (Task 3)
- Produces: `AnalysisPanel({ jobId, onJobCompleted, onSelectJob })` — same signature, visual-only change

- [ ] **Step 1: Replace analysis-panel.tsx**

Replace `frontend/src/components/analysis-panel.tsx` with:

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
import { RepoIcon, CodeIcon, CheckIcon, XIcon, ClockIcon, ActivityIcon } from './icons';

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
      headerRight={
        jobId ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-border px-3 py-1.5 text-xs text-muted">
            Job {jobId.slice(0, 8)}...
          </span>
        ) : undefined
      }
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
                className="rounded-full bg-accent px-4 py-1.5 text-xs font-medium text-white hover:brightness-110 transition-colors"
              >
                View results
              </button>
            )}
          </div>

          <div className="mb-8">
            <PhaseIndicator phase={phaseName} progress={progress} label={progressLabel} />
          </div>

          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile icon={<RepoIcon />} label="Total repos" value={job.totalRepos} />
            <StatTile icon={<CodeIcon />} label="Candidates" value={job.candidateCount} />
            <StatTile icon={<CheckIcon />} label="Completed" value={job.completedCount} />
            <StatTile icon={<XIcon />} label="Failed" value={job.failedCount} />
          </div>

          {queueStats && (
            <div className="rounded-2xl bg-surface p-4 shadow-sm dark:border dark:border-border dark:shadow-none">
              <h3 className="mb-3 text-sm font-medium text-muted">Queue stats</h3>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <StatTile icon={<ClockIcon />} label="Waiting" value={queueStats.waiting} />
                <StatTile icon={<ActivityIcon />} label="Active" value={queueStats.active} />
                <StatTile icon={<ClockIcon />} label="Delayed" value={queueStats.delayed} />
                <StatTile icon={<CheckIcon />} label="Done" value={queueStats.completed} />
                <StatTile icon={<XIcon />} label="Failed" value={queueStats.failed} />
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
                  className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-sm transition-colors hover:bg-border/60 ${
                    j.id === jobId ? 'bg-border/60' : ''
                  }`}
                >
                  <span className="text-muted">{j.id.slice(0, 8)}...</span>
                  <StatusBadge status={j.status} />
                  <span className="rounded-full bg-border px-2.5 py-0.5 text-xs text-muted">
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

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors (this was the last file with a pre-existing `StatTile` type error from Task 3)

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/analysis-panel.tsx
git commit -m "feat(frontend): restyle Analysis panel with headerRight chip and icon stats"
```

---

### Task 9: Restyle Results panel with segmented filter control

**Files:**
- Modify: `frontend/src/components/results-panel.tsx`

**Interfaces:**
- Consumes: `headerRight` prop from `PanelShell` (Task 4)
- Produces: `ResultsPanel({ jobId })` — same signature, visual-only change

- [ ] **Step 1: Replace results-panel.tsx**

Replace `frontend/src/components/results-panel.tsx` with:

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
      headerRight={
        jobId ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-border px-3 py-1.5 text-xs text-muted">
            Job {jobId.slice(0, 8)}...
          </span>
        ) : undefined
      }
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
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
        >
          <option value="compositeScore">Composite score</option>
          <option value="complexityScore">Complexity</option>
          <option value="resumeReadinessScore">Resume readiness</option>
          <option value="name">Name</option>
        </select>

        <div className="flex items-center gap-1 rounded-full border border-border bg-surface p-1">
          <button
            onClick={() => setFilter('all')}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              filter === 'all' ? 'bg-accent text-white' : 'text-muted hover:text-fg'
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter('top10')}
            className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
              filter === 'top10' ? 'bg-accent text-white' : 'text-muted hover:text-fg'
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

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/results-panel.tsx
git commit -m "feat(frontend): segmented pill filter control on Results panel"
```

---

### Task 10: Restyle Portfolio panel with pill export buttons

**Files:**
- Modify: `frontend/src/components/portfolio-panel.tsx`

**Interfaces:**
- Consumes: `headerRight` prop from `PanelShell` (Task 4)
- Produces: `PortfolioPanel({ jobId })` — same signature, visual-only change

- [ ] **Step 1: Replace portfolio-panel.tsx**

Replace `frontend/src/components/portfolio-panel.tsx` with:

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
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/portfolio-panel.tsx
git commit -m "feat(frontend): pill export buttons on Portfolio panel"
```

---

### Task 11: Build and verify

- [ ] **Step 1: Run the Next.js build**

```bash
cd frontend && npx next build
```
Expected: Successful build with no errors or warnings

- [ ] **Step 2: If build fails, fix any issues, re-run build, and amend the relevant task's commit**

- [ ] **Step 3: Manual visual check**

```bash
cd frontend && npm run dev
```
Open `http://localhost:3000` in a browser and confirm:
- Light mode: white shadow cards (no visible borders), indigo primary buttons/active nav, pill-shaped buttons and tech pills, real icons in the sidebar (no letter glyphs), "Hello, {username}" greeting with a date chip on the Repositories panel
- Toggle the OS theme to dark and confirm: cards gain a visible border instead of a shadow, colors switch to the dark-variant tokens, nothing renders as unstyled/transparent
- Hover a repo/result/portfolio card and confirm the lift + shadow transition
- Switch through all four sidebar panels (desktop) and the mobile bottom bar (narrow viewport) and confirm the active-state pill highlights correctly

---

## Self-Review

1. **Spec coverage**: Color system (Task 1) ✓. Icon set (Task 2) ✓. StatTile/ProgressBar/TechPill/StatusBadge (Task 3) ✓. `ScoreRing`/`PhaseIndicator` — no task needed, confirmed they read colors via `text-accent`/`text-border` CSS-variable-backed classes, so Task 1 alone updates them. `PanelShell` headerRight (Task 4) ✓. Card shadow/radius treatment for all three card types (Task 5) ✓. Sidebar icon swap + pill active state (Task 6) ✓. Repositories greeting header + `user` prop threading (Task 7) ✓. Analysis panel icon stats, headerRight, restyled job rows (Task 8) ✓. Results panel segmented control (Task 9) ✓. Portfolio panel pill export buttons (Task 10) ✓. Build verification (Task 11) ✓.
2. **Placeholder scan**: No TBDs. Every step shows complete file contents or an exact find/replace snippet.
3. **Type consistency**: `StatTileProps.icon` is `ReactNode` everywhere it's constructed (Tasks 7, 8) after being changed in Task 3. `PanelShellProps.headerRight?: ReactNode` matches every consumer's usage (Tasks 7-10). `RepositoriesPanelProps.user: User` (Task 7) matches the `user` prop passed from `page.tsx` (also Task 7) and the `User` type already exported from `src/lib/api.ts`. `IconProps` from Task 2 is imported identically by `sidebar.tsx` (Task 6) as `ComponentType<IconProps>`.
4. **Intentional cross-task breakage**: Task 3 changing `StatTile`'s `icon` prop type breaks `repositories-panel.tsx` and `analysis-panel.tsx` until Tasks 7 and 8 land — each affected task's "Verify TypeScript compiles" step calls this out explicitly so the engineer isn't surprised by pre-existing (expected) errors.
