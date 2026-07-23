# Design: shadcn Reconciliation + Interactive Template Modules

**Date:** 2026-07-23
**Branch:** ahmad/restart
**Status:** Approved (design), pending implementation

## Problem

The flagship premium dashboard (`/dashboard`) and the app shell are a bespoke design
system layered on top of shadcn, not built from it:

- The dashboard/shell render on a parallel `--nd-*` token set defined with hardcoded
  hex in `src/components/shell/shell.module.css` (20 tokens, separate light + dark
  blocks) — not shadcn semantic tokens.
- 9 raw `<button>` elements (2 in `dashboard/page.tsx`, 7 in `app-shell.tsx`) instead
  of the shadcn `<Button>` component.
- Only one bridge to shadcn: `--nd-copper: var(--primary)` (accent follows the active
  color-theme preset).

Consequence: two visual languages. A shadcn `Card` on `/admin/users` will not match an
`--nd-surface` panel on the dashboard, dark mode is maintained twice and can drift, and
theme/base-color changes do not reskin the dashboard. As the 29 placeholder pages get
built on shadcn primitives, they will visibly diverge from the flagship.

Separately, the `apps/*` routes (Kanban, Calendar, Chat, Email, and others) are all
`PagePlaceholder` stubs. Four of them should become polished, interactive template
demos.

## Goals

1. Make the premium shell + dashboard **shadcn-consistent** while preserving the exact
   rendered look, so the whole app is one token system.
2. Build **Kanban, Calendar, Chat, Email** as interactive, mock-data template modules on
   the formal mock seam, built entirely on shadcn primitives so they match the dashboard.

## Non-Goals

- No backend (NestJS/Prisma) for the four modules — mock seam only, promotable later.
- No new heavy dependencies (native HTML5 drag; `date-fns` already present).
- No week/day calendar views (month only). No unrelated refactoring of other pages.

## Part A — Reconcile the premium shell onto shadcn

**Approach: promote the premium palette to the canonical theme.** Lift the premium
neutrals out of `shell.module.css` and into `globals.css` `:root` / `.dark` as the
shadcn tokens themselves. The whole app then adopts the refined premium palette; the
dashboard keeps its exact look; the `--nd-*` duplication collapses into standard tokens.

### Token mapping (light → dark)

| Premium `--nd-*`            | shadcn token                     | light        | dark                       |
| -------------------------- | -------------------------------- | ------------ | -------------------------- |
| `--nd-bg`                  | `--background`                   | `#f4f5f7`    | `#0b1220`                  |
| `--nd-surface` / `--raised`| `--card` (+ `--card-raised`)     | `#ffffff`    | `#111a2c` / `#16223a`      |
| `--nd-text`                | `--foreground` / `--card-foreground` | `#161b26`| `#e8ecf4`                  |
| `--nd-muted`               | `--muted-foreground`             | `#5b6472`    | `#8b94a7`                  |
| `--nd-border`              | `--border`                       | `#e4e7ec`    | `rgba(148,163,184,.14)`    |
| `--nd-copper*`             | `--primary` (already wired)      | preset       | preset                     |

### Non-shadcn tokens kept as named tokens in `globals.css` (not deleted)

`--border-strong`, `--faint`, `--success` (emerald), `--danger` (rose), `--chart-grid`,
`--chart-alt`, `--shadow-sm`, `--shadow-lift`. These are data-viz / chrome tokens with no
shadcn base equivalent. Registered in the Tailwind v4 `@theme inline` block where they
need utility classes.

### Result

`shell.module.css` shrinks to layout + the `.rise` keyframe animation only — zero palette
duplication, one `.dark` block app-wide.

### Component swaps

- 9 raw `<button>` → shadcn `<Button>`: `default` for "New report", `outline` for
  "Export", `ghost` for shell icon/nav actions.
- Panel wrappers using `--nd-surface/--nd-border/--nd-shadow` → shadcn `<Card>`.
- `--nd-copper` accent path unchanged (still `var(--primary)`).

### Accepted side effect

Pages currently on stock-grey shadcn (login, admin, etc.) inherit the refined premium
neutrals. This is the intended unification, an upgrade rather than a regression.

### Verification

Visually confirm dashboard pixel-parity in the running preview in **both** light and dark
before starting Part B.

### Files touched (Part A)

`src/app/globals.css`, `src/components/shell/shell.module.css`,
`src/components/shell/app-shell.tsx`, `src/app/(dashboard)/dashboard/page.tsx`,
`src/app/(dashboard)/dashboard/panels.tsx`.

## Part B — Four interactive template modules

### Shared pattern (per module, per CLAUDE.md mock seam)

- `src/lib/mock/<module>/schema.ts` — zod schemas + inferred types.
- `src/lib/mock/<module>/data.ts` — fixtures.
- `src/app/api/mock/<module>/route.ts` — GET (list) + mutation verbs (in-memory echo).
- Page: `useQuery` for reads; `useMutation` + optimistic update for interactions.
- Built only on shadcn primitives + unified tokens.
- Promotion path: real NestJS endpoints later replace the mock handlers; UI unchanged.

Fetch is same-origin `/api/mock/<module>` (NOT the `apiClient`, which targets the
external NestJS base at `/apis/v1`).

### Module UI Contracts

**1. Kanban** (`(dashboard)/apps/kanban`)
- 4 columns: Backlog / In Progress / Review / Done, each with a count badge.
- Cards: title, labels (Badge), assignee (Avatar), due date.
- Native HTML5 drag between columns → optimistic move + `PATCH /api/mock/kanban`.
- Inline "Add card" per column.
- Primitives: Card, Badge, Avatar, Button.

**2. Calendar** (`(dashboard)/apps/calendar`)
- Month grid for the current month; toolbar: prev / next / today + month label.
- Event chips per day (colored by category).
- Click a day or event → Popover with details; "Add event" → Dialog (`POST`).
- Month view only. Primitives: Card, Popover, Dialog, Button. Dates via `date-fns`.

**3. Chat** (`(dashboard)/apps/chat`)
- Two-pane: conversation list (Avatar, name, last-message preview, unread Badge, time)
  + thread pane (message bubbles, day dividers, composer input).
- Selecting a conversation loads its thread; sending appends optimistically via `POST`.
- Primitives: ScrollArea, Avatar, Input, Button, Separator.

**4. Email** (`(dashboard)/apps/email`)
- Three-region: folder rail w/ counts (Inbox / Starred / Sent / Drafts / Trash),
  message list (sender, subject, snippet, time, read/unread, star), reading pane w/
  header + body + reply bar.
- Click marks read (`PATCH`); star toggles (`PATCH`); compose → Dialog/Sheet (`POST`).
- Primitives: ScrollArea, Separator, Badge, Dialog, Button.

Each module replaces its existing `PagePlaceholder` at the same route; nav already
points there.

## Sequence

1. Part A reconciliation → verify light + dark in preview.
2. Kanban → Calendar → Chat → Email, each verified in preview before the next.

## Risks / Notes

- Pixel-parity risk in Part A: hex→token values are copied verbatim from
  `shell.module.css`, so parity is a straightforward copy; the risk is missing a token
  reference. Mitigated by a grep sweep for remaining `--nd-` usages after the swap.
- The `--primary` preset system (ThemePresetProvider) must remain the accent source; do
  not hardcode copper.
