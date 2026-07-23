# shadcn Reconciliation + Interactive Template Modules — Implementation Plan

> **For agentic workers:** Execute task-by-task. Steps use checkbox (`- [ ]`) syntax.
> Per CLAUDE.md: **no per-step unit tests** — each task ends with a **preview verification**
> in the running dev server (light + dark) instead. Optimize for speed.

**Goal:** Make the premium shell/dashboard shadcn-consistent (one token system, real
`<Button>`/`<Card>`) without changing its look, then build interactive Kanban, Calendar,
Chat, and Email template modules on the mock seam.

**Architecture:** Part A lifts the premium `--nd-*` palette into `globals.css` as the
canonical shadcn tokens and swaps raw elements for shadcn primitives. Part B builds four
modules, each = zod schema + fixtures in `src/lib/mock/<m>/`, a Next.js mock route handler
in `src/app/api/mock/<m>/`, and a page that reads via TanStack Query and mutates
optimistically.

**Tech Stack:** Next.js app router, Tailwind v4 (`@theme inline`), shadcn/ui (new-york),
TanStack Query v5, zod v4, date-fns v4, lucide-react. Native HTML5 drag (no new deps).

## Global Constraints

- Accent color MUST stay sourced from `var(--primary)` (ThemePresetProvider) — never hardcode copper.
- No new dependencies.
- Fetch modules same-origin at `/api/mock/<module>` (NOT `apiClient`, which targets external `/apis/v1`).
- Build only on existing shadcn primitives in `src/components/ui/` + unified tokens.
- Preview base URL: http://localhost:3000 ; dev server managed by preview_start ("web").
- Commit after each task. Branch: `ahmad/restart`.

---

## Part A — Reconcile premium shell onto shadcn

### Task A1: Promote premium palette into globals.css tokens

**Files:**
- Modify: `src/app/globals.css` (`:root`, `.dark`, and `@theme inline` blocks)

**Interfaces produced:** canonical tokens usable app-wide —
`--background,--card,--card-foreground,--foreground,--muted-foreground,--border` (remapped),
plus new named tokens `--card-raised,--border-strong,--faint,--success,--danger,--chart-grid,--chart-alt,--shadow-sm,--shadow-lift`, and matching `--color-*` utilities in `@theme inline`.

- [ ] **Step 1:** In `:root` set light values verbatim from `shell.module.css`:
  `--background:#f4f5f7; --card:#ffffff; --card-raised:#ffffff; --card-foreground:#161b26;
  --foreground:#161b26; --muted-foreground:#5b6472; --border:#e4e7ec;
  --border-strong:#d3d8e0; --faint:#8b94a7; --success:#059669; --danger:#dc2626;
  --chart-grid:#e8ebef; --chart-alt:#94a3b8;
  --shadow-sm:0 1px 2px rgba(22,27,38,.05),0 8px 24px -12px rgba(22,27,38,.12);
  --shadow-lift:0 2px 4px rgba(22,27,38,.06),0 16px 32px -12px rgba(22,27,38,.18);`
  Leave `--primary`/`--primary-foreground` untouched (preset-driven).
- [ ] **Step 2:** In `.dark` set dark values verbatim:
  `--background:#0b1220; --card:#111a2c; --card-raised:#16223a; --card-foreground:#e8ecf4;
  --foreground:#e8ecf4; --muted-foreground:#8b94a7; --border:rgba(148,163,184,.14);
  --border-strong:rgba(148,163,184,.26); --faint:#626b7d; --success:#34d399;
  --danger:#f87171; --chart-grid:rgba(148,163,184,.12); --chart-alt:#475569;
  --shadow-sm:0 1px 2px rgba(0,0,0,.3),0 8px 24px -12px rgba(0,0,0,.5);
  --shadow-lift:0 2px 4px rgba(0,0,0,.35),0 16px 40px -12px rgba(0,0,0,.6);`
- [ ] **Step 3:** In `@theme inline` add utilities for the custom tokens that need classes:
  `--color-card-raised:var(--card-raised); --color-border-strong:var(--border-strong);
  --color-faint:var(--faint); --color-success:var(--success); --color-danger:var(--danger);
  --color-chart-grid:var(--chart-grid); --color-chart-alt:var(--chart-alt);`
- [ ] **Step 4 (verify):** `preview_start` "web"; load `/dashboard`. It still renders (colors
  may shift slightly where components already use shadcn tokens — expected). No build error in `preview_logs`.
- [ ] **Step 5:** Commit `feat: promote premium palette into canonical shadcn tokens`.

### Task A2: Slim shell.module.css + convert app-shell to shadcn primitives

**Files:**
- Modify: `src/components/shell/shell.module.css` (remove palette; keep layout + `.rise`)
- Modify: `src/components/shell/app-shell.tsx` (raw `<button>`→`<Button>`, `--nd-*`→tokens)

**Interfaces consumed:** tokens from A1. **Produced:** shell rendered with `<Button>`/`<Card>`.

- [ ] **Step 1:** In `shell.module.css`, delete the `.root` and `:global(.dark) .root`
  palette variable blocks. Keep `.root { background:var(--background); color:var(--foreground); }`,
  keep the `.rise` keyframe/animation and any layout utilities. Rewrite any remaining
  `--nd-*` references to their token equivalent (`--nd-surface`→`--card`, `--nd-border`→`--border`,
  `--nd-text`→`--foreground`, `--nd-muted`→`--muted-foreground`, `--nd-copper`→`--primary`,
  `--nd-shadow`→`--shadow-sm`, `--nd-shadow-lift`→`--shadow-lift`, `--nd-faint`→`--faint`,
  `--nd-border-strong`→`--border-strong`).
- [ ] **Step 2:** In `app-shell.tsx`, `import { Button } from '@/components/ui/button'`.
  Replace the 7 raw `<button>`s: nav/icon actions → `<Button variant="ghost" size="icon">`
  (or `size="sm"` for text), preserving icons and `aria-label`s. Replace inline
  `--nd-*` classnames with `bg-card`, `border-border`, `text-foreground`,
  `text-muted-foreground`, `hover:bg-accent`, etc.
- [ ] **Step 3 (verify):** Reload any dashboard route; sidebar, account menu (dropdown),
  and topbar look identical in **light and dark**. `grep -rn "--nd-" src/components/shell/` → only intentional/none.
- [ ] **Step 4:** Commit `refactor: rebuild app shell on shadcn Button/Card + unified tokens`.

### Task A3: Convert dashboard page + panels to shadcn primitives

**Files:**
- Modify: `src/app/(dashboard)/dashboard/page.tsx`
- Modify: `src/app/(dashboard)/dashboard/panels.tsx`

- [ ] **Step 1:** In `page.tsx` replace the 2 raw `<button>`s: "Export" → `<Button variant="outline" size="sm">`, "New report" → `<Button size="sm">` (default = primary/copper). Keep icons and the `.rise` greeting animation. Map inline `--nd-*` → token classes/vars.
- [ ] **Step 2:** In `panels.tsx` replace each panel wrapper `<div>` that uses
  `--nd-surface/--nd-border/--nd-shadow` with shadcn `<Card>` (+ `CardHeader/CardContent`
  where it fits). Map remaining `--nd-*` inline vars to tokens. For Recharts, feed
  `var(--chart-grid)`, `var(--chart-alt)`, `var(--primary)`, `var(--success)`, `var(--danger)`.
- [ ] **Step 3 (verify — pixel parity):** Load `/dashboard`; compare to the pre-change look
  (screenshot). Revenue panel, KPI grid, sessions/activity/plans render identically in
  **light and dark**. `grep -rn "--nd-" "src/app/(dashboard)/dashboard/"` → none.
- [ ] **Step 4 (sweep):** `grep -rn "shell.module.css" src` still resolves;
  `grep -rn "--nd-" src` → no remaining references anywhere. Fix any stragglers.
- [ ] **Step 5:** Commit `refactor: rebuild flagship dashboard on shadcn Card/Button`.

---

## Part B — Interactive template modules

> Shared conventions for B1–B4:
> - `schema.ts`: zod schemas + `export type X = z.infer<...>`.
> - `data.ts`: `export const seed<M>` fixtures typed by the schema.
> - `route.ts`: module-scoped in-memory `let store = structuredClone(seed)`; `GET` returns
>   store; mutation verbs (`PATCH`/`POST`) validate body with zod, mutate `store`, return it.
>   (In-memory resets on server restart — fine for a template.)
> - page: `'use client'`; `useQuery({queryKey:['<m>'], queryFn:()=>fetch('/api/mock/<m>').then(r=>r.json())})`;
>   `useMutation` with `onMutate` optimistic cache update via `queryClient.setQueryData`.
> - All UI on shadcn primitives + unified tokens. Replace the route's `PagePlaceholder`.

### Task B1: Kanban board

**Files:**
- Create: `src/lib/mock/kanban/schema.ts`, `src/lib/mock/kanban/data.ts`
- Create: `src/app/api/mock/kanban/route.ts`
- Create: `src/app/(dashboard)/apps/kanban/board.tsx` (client board), `columns.tsx`, `card.tsx`
- Modify: `src/app/(dashboard)/apps/kanban/page.tsx`

**Interfaces produced:**
`Card = {id,title,columnId,labels:string[],assignee:{name,avatar?},due?:string}`;
`Column = {id,title,order}`; `Board = {columns:Column[],cards:Card[]}`.
Route: `GET /api/mock/kanban` → `Board`; `PATCH` body `{cardId,toColumnId,toIndex}` → `Board`;
`POST` body `{columnId,title}` → `Board`.

- [ ] **Step 1:** `schema.ts` — zod for `Card/Column/Board` + inferred types.
- [ ] **Step 2:** `data.ts` — 4 columns (Backlog/In Progress/Review/Done) + ~10 seed cards with labels/assignees/dues.
- [ ] **Step 3:** `route.ts` — in-memory store; `GET`/`PATCH`(move)/`POST`(add) as above.
- [ ] **Step 4:** `card.tsx` — shadcn `<Card>` with title, label `<Badge>`s, assignee `<Avatar>`, due date; `draggable`, `onDragStart` sets `dataTransfer` cardId.
- [ ] **Step 5:** `columns.tsx` — column with header (title + count `<Badge>`), drop zone (`onDragOver`/`onDrop`), list of cards, inline "Add card" (`<Button variant="ghost">` → input → POST).
- [ ] **Step 6:** `board.tsx` — `'use client'`; query board; horizontal flex of columns; `useMutation` for move (optimistic via `setQueryData`) and add.
- [ ] **Step 7:** `page.tsx` — render `<Board/>` inside the standard page container (title row like dashboard).
- [ ] **Step 8 (verify):** Load `/apps/kanban`. Drag a card across columns → it moves and counts update; add a card. Works in light + dark. No console errors.
- [ ] **Step 9:** Commit `feat: interactive kanban board template module`.

### Task B2: Calendar (month view)

**Files:**
- Create: `src/lib/mock/calendar/schema.ts`, `src/lib/mock/calendar/data.ts`
- Create: `src/app/api/mock/calendar/route.ts`
- Create: `src/app/(dashboard)/apps/calendar/calendar-view.tsx`, `event-popover.tsx`, `add-event-dialog.tsx`
- Modify: `src/app/(dashboard)/apps/calendar/page.tsx`

**Interfaces produced:**
`CalEvent = {id,title,date:string(YYYY-MM-DD),category:'work'|'personal'|'meeting'|'reminder',time?:string}`.
Route: `GET` → `CalEvent[]`; `POST` body `{title,date,category,time?}` → `CalEvent[]`.

- [ ] **Step 1:** `schema.ts` — zod `CalEvent` + `category` enum; type export.
- [ ] **Step 2:** `data.ts` — ~12 events spread across the current month (dates computed relative to a fixed base month string in the file; avoid `new Date()` at module top by generating on first GET). Note: compute dates inside route `GET` using `new Date()` there (server runtime), seeding day-offsets.
- [ ] **Step 3:** `route.ts` — `GET` builds events for the visible month from day-offset seeds; `POST` appends.
- [ ] **Step 4:** `calendar-view.tsx` — `'use client'`; `date-fns` (`startOfMonth,endOfMonth,eachDayOfInterval,startOfWeek,endOfWeek,format,isSameMonth,isToday`) to build a 7-col month grid; toolbar `<Button>`s prev/next/today + month label; per-day event chips (`bg-*` by category via token classes). Local `viewDate` state.
- [ ] **Step 5:** `event-popover.tsx` — shadcn `<Popover>` on a day/event showing that day's events.
- [ ] **Step 6:** `add-event-dialog.tsx` — shadcn `<Dialog>` with title/date/category/time inputs → POST (optimistic).
- [ ] **Step 7:** `page.tsx` — render view in the standard container with title row + "Add event" button.
- [ ] **Step 8 (verify):** Load `/apps/calendar`. Month grid renders, today highlighted; prev/next/today navigate; clicking a day shows events; adding an event shows it on the grid. Light + dark. No console errors.
- [ ] **Step 9:** Commit `feat: interactive month calendar template module`.

### Task B3: Chat

**Files:**
- Create: `src/lib/mock/chat/schema.ts`, `src/lib/mock/chat/data.ts`
- Create: `src/app/api/mock/chat/route.ts`
- Create: `src/app/(dashboard)/apps/chat/chat-view.tsx`, `conversation-list.tsx`, `message-thread.tsx`
- Modify: `src/app/(dashboard)/apps/chat/page.tsx`

**Interfaces produced:**
`Conversation = {id,name,avatar?,lastMessage,lastTime,unread:number}`;
`Message = {id,conversationId,fromMe:boolean,body,time}`;
`ChatState = {conversations:Conversation[],messages:Message[]}`.
Route: `GET` → `ChatState`; `POST` body `{conversationId,body}` → `ChatState` (appends `fromMe:true`, clears unread).

- [ ] **Step 1:** `schema.ts` — zod for the three types + `ChatState`.
- [ ] **Step 2:** `data.ts` — ~6 conversations, ~4–8 messages each.
- [ ] **Step 3:** `route.ts` — `GET`/`POST`(send) with in-memory store.
- [ ] **Step 4:** `conversation-list.tsx` — `<ScrollArea>` list rows: `<Avatar>`, name, last-message preview (truncate), time, unread `<Badge>`; selected row highlighted (`bg-accent`).
- [ ] **Step 5:** `message-thread.tsx` — header (avatar+name), `<ScrollArea>` of bubbles (mine = `bg-primary text-primary-foreground` right; theirs = `bg-card border` left), day dividers, composer (`<Input>` + send `<Button>`); Enter sends → POST optimistic append.
- [ ] **Step 6:** `chat-view.tsx` — `'use client'`; query state; local `activeId`; two-pane grid (`lg:grid-cols-[320px_1fr]`).
- [ ] **Step 7:** `page.tsx` — render `<ChatView/>` full-height inside container.
- [ ] **Step 8 (verify):** Load `/apps/chat`. Select conversations, thread switches; type + Enter appends message and updates list preview. Light + dark. No console errors.
- [ ] **Step 9:** Commit `feat: interactive chat template module`.

### Task B4: Email

**Files:**
- Create: `src/lib/mock/email/schema.ts`, `src/lib/mock/email/data.ts`
- Create: `src/app/api/mock/email/route.ts`
- Create: `src/app/(dashboard)/apps/email/email-view.tsx`, `folder-rail.tsx`, `message-list.tsx`, `reading-pane.tsx`, `compose-dialog.tsx`
- Modify: `src/app/(dashboard)/apps/email/page.tsx`

**Interfaces produced:**
`Email = {id,folder:'inbox'|'starred'|'sent'|'drafts'|'trash',from:{name,email},subject,snippet,body,time,read:boolean,starred:boolean}`.
Route: `GET` → `Email[]`; `PATCH` body `{id,read?,starred?}` → `Email[]`; `POST` body `{to,subject,body}` → `Email[]` (adds to `sent`).

- [ ] **Step 1:** `schema.ts` — zod `Email` + `folder` enum; type export.
- [ ] **Step 2:** `data.ts` — ~14 emails across folders, mix of read/unread/starred.
- [ ] **Step 3:** `route.ts` — `GET`/`PATCH`(read/star)/`POST`(compose→sent), in-memory.
- [ ] **Step 4:** `folder-rail.tsx` — folder list with icons + unread counts; active highlight.
- [ ] **Step 5:** `message-list.tsx` — `<ScrollArea>` rows: sender, subject, snippet, time, unread dot (bold), star toggle `<Button variant="ghost" size="icon">` → PATCH; row click selects + marks read (PATCH).
- [ ] **Step 6:** `reading-pane.tsx` — header (subject, from, time), `<Separator>`, body, reply bar (`<Input>`/`<Button>`, local echo).
- [ ] **Step 7:** `compose-dialog.tsx` — `<Dialog>` to/subject/body → POST.
- [ ] **Step 8:** `email-view.tsx` — `'use client'`; query emails; local `folder`+`selectedId`; three-region grid (`lg:grid-cols-[200px_320px_1fr]`).
- [ ] **Step 9:** `page.tsx` — render `<EmailView/>` + "Compose" button in title row.
- [ ] **Step 10 (verify):** Load `/apps/email`. Switch folders; click marks read + shows body; star toggles + persists; compose adds to Sent. Light + dark. No console errors.
- [ ] **Step 11:** Commit `feat: interactive email template module`.

---

## Self-Review

- **Spec coverage:** Part A tokens (A1), shell components (A2), dashboard components (A3);
  Part B all four modules with mock seam (schema/data/route) + interactivity + shadcn
  primitives (B1–B4). Verification in light+dark per task. All spec sections mapped.
- **Placeholder scan:** No TBD/TODO; each task lists exact files, interfaces, and verify steps.
- **Type consistency:** Route verbs and payload shapes named per task match the page consumers.
- **Deviation from skill (intentional):** per-step unit tests replaced by preview verification
  per CLAUDE.md "no TDD during implementation."
