# Dashboard Visual Redesign — Light SaaS Restyle

## Summary

The current dashboard (built in `2026-07-22-frontend-redesign-design.md`) is structurally sound but visually generic: every surface is a flat `border + bg-surface` slate card, one emerald accent color is reused for buttons, links, progress bars, and badges alike, and the sidebar nav uses literal text abbreviations (`R`, `A`, `Rs`, `Pf`) instead of icons. This spec restyles the same architecture — same panels, same components, same API — using a light, elevated "SaaS dashboard" visual language (inspired by a reference dashboard with soft-shadow cards, pastel icon badges, and pill controls), with a derived dark variant so `prefers-color-scheme` keeps working.

**No architecture, routing, component API, or backend changes.** This is a visual/styling pass over the existing component tree, plus one small addition (a header greeting bar) and one small new file (a shared inline icon set).

## Problem

What reads as "generic/unfinished" today:

1. **One accent, every purpose.** Emerald is used for primary buttons, links, active nav, progress bars, and the "success" status — so nothing is visually distinguishable as a *call to action* vs *status* vs *decoration*.
2. **No elevation.** Every card is `rounded-xl border border-border bg-surface` — flat, no shadow, no depth. Nothing stands out from the background.
3. **Text-glyph "icons."** `Sidebar` nav items and `StatTile` icons are literal strings (`"R"`, `"A"`, `"Rs"`, `"Pf"`, `"★"`, `"7d"`) — reads as a placeholder, not a finished icon.
4. **Flat neutral palette.** `slate-*` background/border/text gives the generic-AI-Tailwind look rather than a designed palette.

## Color System

Same CSS-variable mechanism as today (`globals.css` `:root` + `@media (prefers-color-scheme: dark)`), new values. Semantic colors (`success`/`warning`/`danger`/`info`) are now distinct from `accent` — previously `accent` and `success` were the same emerald.

| Token | Light | Dark | Used for |
|---|---|---|---|
| `--bg` | `#fafafa` | `#0b0b0f` | Page background |
| `--surface` | `#ffffff` | `#18181c` | Card background |
| `--border` | `#f0f0f2` | `#26262c` | Subtle dividers only (cards use shadow, not border, in light mode) |
| `--fg` | `#171717` | `#f4f4f5` | Primary text |
| `--muted` | `#6b7280` | `#9a9aa2` | Secondary text |
| `--accent` | `#4f46e5` (indigo-600) | `#818cf8` (indigo-400) | Primary buttons, links, active nav, score ring, focus ring |
| `--success` | `#16a34a` (green-600) | `#4ade80` (green-400) | Done/complete status |
| `--warning` | `#d97706` (amber-600) | `#fbbf24` (amber-400) | On-hold / pass2_started status |
| `--danger` | `#dc2626` (red-600) | `#f87171` (red-400) | Failed status, destructive actions |
| `--info` | `#2563eb` (blue-600) | `#60a5fa` (blue-400) | In-progress / pass1 statuses |

Soft-tint badge/icon backgrounds continue to use Tailwind's opacity modifier on these tokens (e.g. `bg-accent/10 text-accent`, `bg-success/10 text-success`) — the same technique already used in the codebase (`bg-accent/20` in `sidebar.tsx`), just applied consistently across all five colors instead of only the accent.

Cards drop their border in light mode in favor of `shadow-sm` (`0 1px 3px rgba(0,0,0,0.06)`); in dark mode, where box-shadow doesn't read against a near-black background, cards keep a 1px `--border` outline instead.

## Shape & Elevation

- Cards: `rounded-2xl` (up from `rounded-xl`), `shadow-sm` in light / `border border-border` in dark, no border in light mode.
- Card hover: `hover:shadow-md hover:-translate-y-0.5 transition` instead of the current `hover:border-muted/30`.
- Primary buttons: `rounded-full` (pill), matching the reference's "Upgrade" button — replaces today's `rounded-lg`.
- Secondary/ghost buttons: keep `rounded-lg`.
- Inputs (date picker, select): `rounded-xl`.
- Badges/pills (`TechPill`, tag-like elements): `rounded-full` soft-tint background instead of a bordered gray pill.
- Icon badges (`StatTile` icon slot): `rounded-full` soft-tint circle (e.g. `bg-accent/10 text-accent`), sized `h-9 w-9`, icon centered inside — replaces the current bare emoji/text-in-a-row treatment.

## Iconography

New file `src/components/icons.tsx`: a small set of hand-written inline-SVG line icons (stroke-based, 20x20 viewbox, `currentColor`), no external icon library. Icons needed:

- Navigation: `RepoIcon`, `ActivityIcon`, `BarChartIcon`, `BriefcaseIcon` — replace the `Sidebar`'s text glyphs (`R`/`A`/`Rs`/`Pf`).
- Stats: `StarIcon`, `ClockIcon`, `CodeIcon`, `TrendUpIcon`/`TrendDownIcon` — replace `StatTile`'s current string-icon prop usage in `repositories-panel.tsx` and `analysis-panel.tsx` (total repos, stars, top language, recent pushes, completed/failed counts).
- Misc: `CheckIcon`, `XIcon`, `CalendarIcon` (for the new header date chip), `StarOutlineIcon`/`StarFilledIcon` (replace the `★`/`☆` unicode pin toggle in `ResultCard`).

`StatTile`'s `icon` prop changes from `string` to `ReactNode` so callers pass an actual icon component instead of an emoji/letter string. This is the one prop-shape change in this spec; every call site (`repositories-panel.tsx`, `analysis-panel.tsx`) updates accordingly.

## Navigation

- `Sidebar` nav buttons: real icon (from `icons.tsx`) + label, active state becomes a full-width soft `bg-accent/10` pill behind icon+label (replacing today's plain `bg-accent/10 text-accent` text row — visually similar mechanism, but the icon swap plus tighter pill padding is what changes the feel).
- Mobile bottom bar: same icon swap, same active-color logic, no structural change.
- User row at the bottom of the sidebar: unchanged structurally, avatar circle recolored to the new accent.

## Header Greeting Bar (new)

`PanelShell` gains an optional `headerRight?: ReactNode` slot rendered top-right of the title block (a chip — e.g. today's date, or a job-id pill).

- **Repositories panel**: title becomes a personalized greeting — `Hello, {user.username}` — with the existing subtitle below it (`"{count} repos found"`), and a `headerRight` date chip (`CalendarIcon` + today's date, matching the reference's date pill).
- **Analysis / Results / Portfolio panels**: title stays as the panel name (`Analysis`, `Results`, `Portfolio`) in the same large/bold treatment as the greeting — not literally "Hello" on every panel, since that only makes sense on the landing/home panel — with `headerRight` carrying the existing contextual info (job id) as a pill instead of plain text (e.g. today `subtitle={`Job ${jobId.slice(0,8)}...`}` becomes `subtitle` unset and that text moves into a `headerRight` pill chip).

This requires threading the logged-in `User` into `RepositoriesPanel` (currently only `page.tsx` holds `user`) — passed as a new `user` prop.

## Component-by-Component Changes

| Component | Change |
|---|---|
| `globals.css` | New color tokens (above); `--accent` and `--success` split apart |
| `icons.tsx` | **New** — inline SVG icon set described above |
| `stat-tile.tsx` | `icon` prop: `string` → `ReactNode`; render inside a uniform `rounded-full bg-accent/10 text-accent` circle badge (all stat tiles use the same accent tint, matching the reference's neutral icon circles — no per-tile color variation) |
| `score-ring.tsx` | Track color → `--border`, progress stroke → `--accent`; no structural change |
| `progress-bar.tsx` | Track → `rounded-full bg-border`; fill colors now map to the 4 semantic tokens (success/warning/danger/info) instead of 3 |
| `tech-pill.tsx` | Bordered gray pill → soft-tint `bg-accent/10 text-accent rounded-full`, no border |
| `status-badge.tsx` | Dot colors remapped across all 5 tokens (queued=muted, pass1_*=info, pass2_started=warning, pass2_complete=success, failed=danger, cancelled=muted) |
| `panel-shell.tsx` | Add `headerRight?: ReactNode` slot; title styling updated to larger/bolder weight; loading spinner recolored to accent |
| `repo-card.tsx` | Shadow card, `rounded-2xl`, hover lift; language pill uses `TechPill`'s new soft style |
| `result-card.tsx` | Shadow card; pin button becomes `StarFilledIcon`/`StarOutlineIcon` instead of `★`/`☆` text |
| `portfolio-card.tsx` | Shadow card; remove (×) button recolored to danger on hover |
| `sidebar.tsx` | Icon swap (text → `icons.tsx` components), active-state pill styling, same structure |
| `phase-indicator.tsx` | No structural change — inherits new `ScoreRing` colors |
| `repositories-panel.tsx` | Accept new `user` prop for greeting; `StatTile` calls pass icon components; date filter input and Analyze button restyled (pill button, rounded-xl input) |
| `analysis-panel.tsx` | `StatTile` calls pass icon components; recent-jobs list rows restyled closer to a clean list-row look (status dot + right-aligned date, on hover background) |
| `results-panel.tsx` | Sort `<select>` and All/Top-10 toggle restyled as a segmented pill control |
| `portfolio-panel.tsx` | Export links restyled as pill buttons |
| `page.tsx` | Pass `user` down to `RepositoriesPanel` |
| `toast.tsx` | No change beyond inheriting the already-updated `--success`/`--danger` tokens (done in a prior commit) |

## Non-Goals

- No new layout zones (no persistent right-hand activity panel — rejected per user decision, no data maps to it).
- No chart/component library — icons are hand-written inline SVG, not a package.
- No backend or API changes.
- No new routes, no new global state.
- No changes to data-fetching/polling logic in any panel.

## Testing

- `cd frontend && npx tsc --noEmit` — no errors.
- `cd frontend && npx next build` — clean build.
- Manual pass in a browser: verify light mode matches the intended look, toggle OS dark mode and verify the dark variant still reads correctly (contrast, no broken tokens), check hover states on cards/buttons, verify sidebar active state and mobile bottom bar.
