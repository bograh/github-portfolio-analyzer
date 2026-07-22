# Frontend Redesign — Dashboard/Analytics

## Summary

Replace the 4-page flow with a single-page dashboard. Sidebar navigation, 4 panels, dark-first theme with accent colors, CSS-based data viz (score rings, progress bars, stat tiles).

## Architecture

- **Single page** at `/` — all panels coexist under one layout, sidebar controls visibility
- **Panel state preserved** when switching (no unmount)
- **Pure Tailwind** — no component library, no chart library
- **Same API client** (`src/lib/api.ts`) — no backend changes needed

## Layout Shell

```
+----------+--------------------------------------------------+
|          |  Top bar: page title + breadcrumb progress        |
| Sidebar  +--------------------------------------------------+
|          |                                                    |
| Logo     |  Active panel content                             |
| Nav:     |                                                    |
| - Repos  |                                                    |
| - Analys |                                                    |
| - Results|                                                    |
| - Portf  |                                                    |
|          |                                                    |
| User     |                                                    |
+----------+--------------------------------------------------+
```

**Sidebar**: 64px wide collapsed, 240px expanded. Logo top, nav links with icons + labels, active state with accent bar. User avatar + username at bottom. Collapse toggle.

**Mobile**: Sidebar becomes bottom tab bar (4 icons). Top bar removed.

## Panels

### 1. Repositories Panel

**Top section** — Summary stat tiles (4-up grid):
- Total repositories (count)
- Total stars (sum)
- Top language
- Recently pushed (count with last-7-days indicator)

**Main** — Repo card grid (responsive: 3-col desktop, 2-col tablet, 1-col mobile). Each card:
- Repo name + full name link
- Language badge (colored dot + name)
- Fork/archived indicators
- Stars count
- Size indicator bar
- Last pushed date (relative: "3d ago")
- Description (truncated 2 lines)

**Actions** — "Start Analysis" button (prominent), with optional `since` date input (inline date string or simple date picker).

**States**: loading skeleton grid, empty state ("No repositories found"), error state with retry.

### 2. Analysis Panel

**Top** — Three stat tiles showing counts: repos fetched, candidates selected, pass-2 progress (completed/failed inline bar).

**Center** — Large PhaseIndicator: circular progress ring showing current phase:
- Phase 1: "Fetching repositories..." (determinate if we track progress)
- Phase 2: "Analyzing N repos" with X/Y completed
- Done: full ring

Below it — current status text and elapsed time.

**Bottom** — Queue stats card (from `/analysis/queue-stats`): waiting, active, completed, failed as a small 4-column stat grid. Cancel button (red, only visible when running).

**States**: queued (shows "waiting"), running (shows progress), completed (success ring + redirect button to results), failed (error message + retry button).

### 3. Results Panel

**Top** — Sort dropdown (composite score, complexity, resume readiness, name) + filter toggle (all | top 10 only).

**Top 10 section** — Highlighted card grid (2-col). Each card prominent:
- Repo name + full name
- Large ScoreRing (composite, 0-100) in emerald gradient
- Complexity bar + Resume readiness bar (horizontal ProgressBar)
- Tech stack pills (max 6 visible, "+N more" overflow)
- One-line AI summary
- Pin toggle button (star icon, fills when pinned)

**Remaining section** — Denser list/table, 1-col cards with smaller rings. Same data, less visual weight.

**States**: loading skeleton, empty (no analyses yet), error.

### 4. Portfolio Panel

**Top** — "Export as Markdown" + "Export as JSON" buttons.

**Main** — 2-col grid of portfolio cards. Each card:
- Repo name + GitHub link
- AI-generated summary (2-3 sentences)
- Tech stack pills
- Resume bullet
- Composite score badge
- Remove pin button (appears on hover)

**States**: empty ("No repos pinned yet — go to Results and pin some!"), error.

## Components

All in `src/components/`:

| Component | Props | Notes |
|-----------|-------|-------|
| `Sidebar` | `activePanel`, `onPanelChange`, `user` | Collapsible, responsive |
| `StatTile` | `icon`, `label`, `value`, `trend?` | Number or string, optional up/down arrow |
| `ScoreRing` | `score` (0-1), `size`, `label?` | SVG circle with stroke-dasharray |
| `ProgressBar` | `value` (0-1), `label?`, `color?` | Div-based, emerald/amber/rose gradient |
| `SparkBar` | `value` (0-1), `maxLabel?` | Thin inline bar for card stats |
| `RepoCard` | `repo`, `onSelect?` | Used in repos panel |
| `ResultCard` | `rankedRepo`, `onPin`, `pinned` | Used in results panel |
| `PortfolioCard` | `portfolioItem`, `onRemove` | Used in portfolio panel |
| `TechPill` | `name`, `color?` | Small rounded tag |
| `PhaseIndicator` | `phase`, `progress` (0-1), `label` | SVG ring + text |
| `StatusBadge` | `status` | Colored dot + label |
| `PanelShell` | `title`, `loading`, `error`, `empty` | Wraps each panel with consistent header + state handling |

## Color Scheme

Dark-first with `prefers-color-scheme` toggle:

- **Background**: `slate-950` dark / `white` light
- **Surface (cards)**: `slate-900` dark / `slate-50` light
- **Border**: `slate-800` dark / `slate-200` light
- **Text primary**: `slate-100` dark / `slate-900` light
- **Text secondary**: `slate-400` dark / `slate-500` light
- **Accent (scores/success)**: `emerald-500` → `emerald-400` dark
- **Warning**: `amber-500`
- **Error/danger**: `rose-500`
- **Info**: `sky-500`

## Data Flow

- Root layout component manages `activePanel` state + sidebar visibility
- Each panel fetches its own data via `useEffect` + `api.ts` functions
- Analysis panel polls `getJob()` every 3s + `getQueueStats()` every 5s when running
- No global state (beyond toast context) — panels are self-contained
- `onPanelChange` can accept optional data (e.g., "go to Results for job X")

## Files to Change

| File | Change |
|------|--------|
| `src/app/layout.tsx` | Rewrite — sidebar + panel shell |
| `src/app/page.tsx` | Rewrite — dashboard container with panels |
| `src/app/globals.css` | Rewrite — new color scheme |
| `src/components/sidebar.tsx` | New |
| `src/components/stat-tile.tsx` | New |
| `src/components/score-ring.tsx` | New |
| `src/components/progress-bar.tsx` | New |
| `src/components/tech-pill.tsx` | New |
| `src/components/status-badge.tsx` | New |
| `src/components/panel-shell.tsx` | New |
| `src/components/repo-card.tsx` | New |
| `src/components/result-card.tsx` | New |
| `src/components/portfolio-card.tsx` | New |
| `src/components/phase-indicator.tsx` | New |
| `src/components/toast.tsx` | Keep, minor style update |
| `src/lib/api.ts` | Add `listJobs`, `cancelJob`, `retryJob`, `getQueueStats`, add `since` to `startAnalysis` |
| Delete: `src/app/analysis/`, `src/app/results/`, `src/app/portfolio/` | Remove old page-based routes |
