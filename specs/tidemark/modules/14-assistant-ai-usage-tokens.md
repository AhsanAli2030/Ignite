# Module 14 — Assistant, AI usage & tokens

> Part of the TIDEMARK spec. Written from a look-only exploration of the reference app and from reading its
> source. Evidence markers: *observed* = seen on the running app (screens, page dumps), *(from code)* = read in
> the web or API source, *(inferred)* = a deduction not exercised. No record was created, changed or deleted.
> No real person, device, project, cost or host appears below; formats are described instead.

## Purpose & users

This module groups everything in the reference app that involves a model or a machine credential:

| Area | Route | Who | What it answers |
|---|---|---|---|
| **Ask** (assistant) | `/ask`, `/ask/:conversationId` | ADMIN + EMPLOYEE (top bar item, launcher tile) | "Ask a question about the work, get a composed view." Read-only. |
| **Claude Code usage** | `/claude-code` | ADMIN only (Admin module) | "Who on the shared Claude Code subscription is using how much, on which model, at what effort, and how close are we to the rate limits?" Plus machine registration. |
| **Personal access tokens** | `/settings` (card) | every signed-in person | "Let an agent (Claude Code, Cursor) act as me through the MCP endpoint." |
| **MCP server** | `POST /apis/v1/mcp` (no screen) | agents holding a token or a login JWT | 11 tools over projects, work items and time. |
| **Placeholders** | `/plans`, `/import` | ADMIN only (Admin module) | Not built; "isn't built yet" pages. |

*(from code)* `config/nav.config.ts`: Ask is not in a module menu; it is a top-bar item and a launcher tile for
both roles. Claude Code, AI Plans and Time-Log Import sit in the **Admin** module (ADMIN only). Settings is reached
from the account menu.

---

## Screens

### 1. Ask — `/ask` and `/ask/:conversationId`

- **Role:** ADMIN, EMPLOYEE. History endpoints need the caller to have an employee record (otherwise 403)
  *(from code — `ownerOf()` in the assistant controller)*.
- **Purpose:** the post-login landing of the reference app's Ask: a composer that turns a question into a
  **composed answer pane** (charts, tables, tiles) assembled live by the model's tool calls, next to a chat thread.
  It never writes: the model can only move the view and read data the browser already holds *(from code —
  `ask/page.tsx` comment, system prompt rule "You cannot edit any work item")*.

#### 1a. Landing state (no message yet) *observed*

Centred single column, max ~2xl wide, vertically centred, staggered rise-in animation.

| Part | Content |
|---|---|
| Heading | "Ask about the work" (H1, large, tight tracking) |
| Live subtitle | Three variants *(from code)*: while projects load or none active → "Ask about the schedule, who is loaded, or what is blocked. The answer opens beside your question."; one active project → "Ask about {project}. Every figure comes with how much of the data it could actually see."; several → "Ask about {project}, or any of your {n} active projects. …" |
| Composer | Rounded auto-growing textarea (max ~10 rows), placeholder "Ask anything about this project…", round **Send** icon button (aria "Send"); while running it becomes **Stop** (aria "Stop"). Enter sends; autofocused. |
| Starters | 2 × 2 grid of groups, each an uppercase micro-heading and two full-width rows divided by hairlines; an arrow slides in on hover; click **auto-sends** the prompt (replaces composer text). |

Starter groups *(from code — `ask-starters.ts`; observed identical)*:

| Group | Row label | Prompt actually sent |
|---|---|---|
| Across every project | Which projects are in trouble? | same |
| | How are we doing overall? | same |
| This project | Are we on track? | "Is this project on track?" |
| | How much can we measure? | "How much of this project can we actually measure?" |
| People | Who is over capacity? | "Who is over capacity right now?" |
| | Who is spread thinnest? | "Who is spread across the most projects?" |
| What is stuck | What is blocked? | "What is blocked, and what is waiting behind it?" |
| | What has no dates yet? | "Which work has no dates yet?" |

The same eight prompts appear as suggestion chips inside a running thread (flat list, no headings).

#### 1b. Docked state (after the first message) *(from code — `AskSplit.tsx`)*

The first send "docks" the composer: the screen becomes a resizable three-pane split.

| Pane | Width rule | Content |
|---|---|---|
| History rail | only at ≥1280 px; collapsible ("Hide conversations" / "Show conversations") | Past conversations, newest first |
| Thread | resizable | Messages, tool-call lines, suggestions, composer at the bottom, "Scroll to bottom" floating button, "Thinking…" while waiting |
| Answer pane | takes the rest; below 1024 px it stacks **under** the thread | The composed view (title, up to 4 slots, step controls) |

Below `lg` the rail is not mounted at all; first paint always renders the narrow layout, then switches.

#### 1c. Thread

- **User message**, **assistant message** (streamed markdown), and **tool-call lines** rendered inline in the
  assistant turn. Arguments stream, so a line fills field by field while running *(from code — `PaneToolLines`)*:
  - `plan_pane` line names the slots at the same moment the pane shows their placeholders;
  - `fill_slot` line resolves to "slot → component" as the panel appears, with a toggle "Show what this panel drew"
    (the summary the tool returned);
  - `read_board` / `read_utilization` lines read "reading the board" / "reading utilization".
- **Stop** aborts the run; aria "Stop asking about {label}" on in-flight lines.
- Errors: provider errors are rewritten to readable text (`describeStreamError`); 401 "Not authenticated"; 429 "Too
  many requests"; 500 when the server model is misconfigured (names the missing key).

#### 1d. Conversation history (rail) *(from code — `AskThreadList.tsx`, assistant API)*

| Element | Rule |
|---|---|
| Rows | Conversation title (first user message, trimmed to 120 chars; fallback "New conversation"), click opens `/ask/{id}` |
| Order / size | `updatedAt` desc, **last 50 only** |
| States | "Loading…", "Couldn't load your conversations.", "Nothing here yet." |
| Disabled | Whole rail greyed while a run is in flight, tooltip "Wait for the current answer to finish before switching conversations" |
| Missing actions | No rename, delete, search or share *(from code)* |

- A conversation is **created lazily on its first completed answer**, then the URL is replaced with
  `/ask/{cuid}`; one effect keeps route and open thread in step in both directions.
- Persistence happens **once per turn**, on the last `onFinish` of the tool loop; aborted/errored turns are
  never stored but are marked seen. Failure → toast "Couldn't save this conversation. The answer above is
  unaffected." Opening a bad or foreign id → toast "Couldn't load that conversation." (API 404 / 403).

#### 1e. The composable answer pane *(from code — `PaneRenderer`, `SlotFrame`, `StepControls`, `lib/ask/*`)*

The pane is a pure render of one **ViewSpec** `{ title, slots[], focus }`:

| ViewSpec part | Rule |
|---|---|
| `title` | model-authored, plain text, max 120 chars (longer → ellipsis) |
| `slots[]` | 1–4 slots (`MAX_SLOTS = 4`); each `{ id, label ≤ 80 chars, component | null, params, height: auto | grow }`; at most one `grow` (extras demoted to `auto`) |
| `focus` | `{ itemId, employeeId }`, written by **clicks inside panels**, not by tools; not persisted |

Slot states, drawn distinctly:

| State | When | Look |
|---|---|---|
| planned | label known, no component yet, run live | heading + placeholder skeleton |
| filled | component set | the panel |
| abandoned | still unfilled after the run ended (or on restore) | explicit failure text ("the assistant didn't get to this") — never an endless spinner |
| unknown | component id not in registry | empty state "Unknown panel" |
| empty pane | nothing planned | empty state "Ask something to see it here" |

Labels are rendered as **plain text only** (never markdown/HTML): work-item titles reach the model, so labels are a
prompt-injection path *(from code)*.

**Steps (walkthroughs).** Each `plan_pane` call pushes a new step (max 24 steps). When more than one pane exists, a
step control shows ‹ › buttons ("Previous step" / "Next step") and a dot per step (role tablist "Pane steps"; dot
tooltip = the step's `note` or "Step n"). The same control scrubs back to earlier panes of the conversation.

**Panel registry** — 20 panel kinds *(from code — `ask/registry.ts`, `PANEL_LABELS`)*:

| Id | Label | Scope | Reads logged time |
|---|---|---|---|
| `gantt` | Gantt chart (read-only; tree + bars, columns, zoom, focus, range, dependencies) | project | – |
| `utilization` | Utilization strip | project | ✓ |
| `itemTable` | Work-item table (`tableColumns`: kind, state, assignee, start, end, estimate, expertise, blockedBy; `limit` 1–200; sort) | project | – |
| `capacityTable` | Capacity table | project | ✓ |
| `tiles` | Summary tiles (`tilesScope` project/sprint, `metrics`) | project | – |
| `dependencyChain` | Dependency chain (from `itemId`) | project | – |
| `planActual` | Plan vs actual | project | ✓ |
| `itemDetail` | Item detail | project | – |
| `heatmap` | Day heatmap | project | ✓ |
| `riskBoard` | Portfolio risk board (inferred, every active project) | portfolio | – |
| `estimateAccuracy` | Estimate vs logged time (scatter) | project | ✓ |
| `portfolioTiles` | Portfolio headline figures | portfolio | – |
| `projectComparison` | Projects side by side (`portfolioColumns`) | portfolio | – |
| `projectRanking` | Projects ranked by one figure (`rankBy`, `rankLimit` 1–25) | portfolio | – |
| `crossProjectLoad` | Who is loaded on which project | portfolio | – |
| `effortBurnup` | Effort burn-up (planned vs logged) | project | ✓ |
| `projectProgress` | One project: completion, overdue, blocked, effort remaining | project | ✓ |
| `dataQuality` | How much of the project is measurable | project | ✓ |
| `milestoneRollup` | Epic/Feature rollup (milestone proxy) | project | – |
| `stateFlow` | Distribution by state, kind, priority or person (`distributionBy`) | project | – |

Portfolio panels read `GET /portfolio/overview` and `GET /portfolio/workload` (Module 12); project panels read the
Gantt board and actuals already in the browser cache.

#### 1f. Tool calls *(from code — `components/ask/toolkit.ts`)*

All four tools are **frontend tools**: their JSON schemas are uploaded with each request, the model picks
arguments, and **the browser executes them** against data it already holds. The server never runs a tool.

| Tool | Parameters | Effect / result | Errors returned to the model |
|---|---|---|---|
| `plan_pane` | `title`; optional `note` (caption, for walkthroughs); `slots[]` of `{ id, label, height? }` | pushes a new step with placeholder slots; returns `{ slots: ids, step: n }` | 0 slots; > 4 slots ("Re-plan with the 4 that matter most"); duplicate id; blank id; pane not ready |
| `fill_slot` | `slotId`, `component` (one of the 20 ids), plus only that panel's params from one flat optional bag (`projectId`, `scopeSprintId`, `completeView`, `level`, `expansion` 1–4, `colorMode`, `compressHolidays`, `showDependencies`, `columns`, `zoomPct` 5–200 or null=fit, `timelineStart/End`, `focusEmployeeId`, `rangeFrom/To`, `assigneeIds`, `search`, `selectedId`, `expandedIds`, `highlightIds`, `chainFrom`, `itemId`, `metric`, `utilizationMode` expertise/user/progress, `showUtilization`, `windowStart/End`, `employeeId`, `sprintId`, `state`, `kind`, `priority`, `unscheduledOnly`, `blockedOnly`, `tableColumns`, `limit`, `sort`, `portfolioColumns`, `rankBy`, `rankLimit`, `distributionBy`, `tilesScope`, `metrics`) | writes the slot (same component → params merged; new component → replaced) and returns **`shows`**: a summary computed by the same functions the panel draws with, every figure paired with its coverage (`measuredOver`) | unknown slot (lists planned ids, or "call plan_pane first"); a param that belongs to another panel (strict per-panel schema, lists valid params); unknown employee / sprint / item id (lists valid ones); board not loaded |
| `read_board` | optional `projectId`, `search`, `employeeId`, `sprintId`, `state`, `kind`, `unscheduledOnly`, `blockedOnly` | counts by state/kind, sprint list, capped sample rows with `matched` total and `blockedBy` | board not loaded |
| `read_utilization` | optional `employeeId`, `projectId` | per-person planned load, capacity, logged hours over the window; `overCapacity` (whole window) vs `overCapacitySomeDay` (weak); `actualsScope` | board not loaded |

**Loop bounds** *(from code — `tool-loop.ts`)*: the client re-posts automatically while the last assistant
message ends in resolved tool calls, capped at **8 round trips** and **24 tool calls** per turn.

**System prompt** *(from code — `AskWorkbench.tsx`)*: a catalogue of id → name (projects, people, sprints, items)
built in the browser from the query cache, plus rules: never more than two reads in a row; pass `projectId`
everywhere when the question names another project; most questions want one panel; exactly one `grow` slot; re-plan
only for a different set of panels; ids copied verbatim; nothing is draggable — point at the Gantt page for edits;
when `actualsScope` is "self" say the hours are the asker's own.

**Privacy:** `actualsScope` = "everyone" for ADMIN, "self" for EMPLOYEE — an employee's logged-time figures cover
only themselves, and the model is told to say so *(from code — `use-ask-context.ts`)*. Board data arrives already
scoped by the API.

**Restore:** reopening a conversation replays its stored successful `plan_pane` / `fill_slot` calls in order
through the same pure reducers, so the pane comes back exactly (minus click focus) *(from code — `lib/ask/replay.ts`)*.

#### 1g. Where the model runs *(from code — `app/api/assistant/route.ts`, `lib/assistant/*`)*

The only server part is a **Next.js route handler** `POST /api/assistant` on the web app (not the API):

1. **Auth:** requires `Authorization: Bearer <session token>`; verifies it by calling the API's `GET /auth/me`;
   verdicts cached 60 s keyed by a SHA-256 of the token (fail closed if the API is unreachable).
2. **Rate limit:** 30 requests / minute / token, in memory, reset on restart.
3. **Model:** `ASSISTANT_MODEL=provider:model`, providers anthropic / openai / google / openrouter, default a small
   fast Claude model; only the chosen provider's key must be set, else 500 with the missing key named.
4. **Stream:** `streamText` with the client-sent `system` and tool schemas (tools have no server `execute`), one
   step per request; the long, stable system prompt is marked cacheable; max duration 60 s.

#### Ask endpoints

| Method | Path | Role | Body / result |
|---|---|---|---|
| POST | `/api/assistant` (web route) | any session | `{ messages, system?, tools? }` → UI message stream; 401 / 429 / 500 |
| GET | `/apis/v1/assistant/conversations` | owner (needs employee) | last 50 conversations `{ id, employeeId, title, createdAt, updatedAt }` |
| POST | `/apis/v1/assistant/conversations` | owner | `{ title }` (required, ≤ 500 in DTO, stored trimmed to 120) |
| GET | `/apis/v1/assistant/conversations/:id` | owner only (403 otherwise, 404 unknown) | conversation + `messages[]` ordered by `idx` |
| POST | `/apis/v1/assistant/conversations/:id/messages` | owner only | `{ messages: [{ role: user|assistant, parts: object[] (non-empty) }] }` (non-empty) → `{ ok, count }`; appended after the last `idx`, bumps `updatedAt` |

---

### 2. Claude Code usage — `/claude-code`

- **Role:** ADMIN (page wrapped in a role gate; API controller `@Roles('ADMIN')`).
- **Purpose:** break down one pooled Claude Code subscription across machines and people, from telemetry that each
  machine's Claude Code exports over OpenTelemetry. Cost everywhere is **API-equivalent** (modelled at list prices
  per request), never billed spend *(from code — types comment)*.
- **Layout** *observed*: page header "Claude Code"; right side: "{reporting}/{registered} reporting", a live
  indicator (green dot "Updated {ago}", or "Stale" in attention colour on error; click = refresh now, spinner while
  fetching), and a **range picker** segmented control (hidden on Devices). Tabs **Overview · People · Devices**.
  Data polls every **10 s**, stale-while-revalidate.

Range presets *(from code — `RangePicker.tsx`)*, all ending **today** (telemetry lands in seconds): 7 days,
**30 days** (default), 90 days, Month to date (from the 1st), All time (last 365 days).

States: skeleton (chart + 4 tiles) on first load; "Couldn't load Claude Code usage — The request failed. Try
refreshing, or adjust the date range."; with zero devices Overview and People show "No machines are reporting yet"
(explains that only metadata is stored — never prompt text, replies or command lines) with action "Register a
device" → Devices tab.

#### 2a. Overview tab

| Section | Content |
|---|---|
| Alerts | (1) devices active but never reported: "{label} has never reported." / "{n} devices have never reported. Until every machine … reports here, the limit gauges undercount the team." + "Set them up"; (2) stale devices (seen, but nothing for > 24 h): "{n} devices have gone quiet for over a day. Telemetry only flows while Claude Code is running on that machine." *observed* |
| **Subscription budget** | Card "What the {price}/month subscription has returned in API-equivalent value, and who drove it." Two rows: **This month** (allowance = monthly price; basis "The {price} subscription, month to date") and **Last 7 days** (allowance = price × 7 ÷ days in this month; basis states that formula). Each: label, "Broke even" badge when ≥ 100 %, big percentage, "{used} of {allowance}", a segmented bar (one segment per contributor, coloured per person, segments sum to the fill), a legend of contributors (avatar, person or device label, cost, "{pct}% of allowance"); click → device sheet. Empty: "Nothing recorded in this period yet." |
| **Rate limits** | Card "Fixed windows set by Anthropic — these ignore the date filter above." One card per window: **Current session**, **Current week (all models)**, **Current week ({capped family})**. Each: label, severity badge, "block closed" badge when the session block expired; big figure = % of limit when calibrated, else measured cost with "measured · ceiling unknown"; "{pct} of the measured ceiling" / "of ~{limit} equivalent"; reset line ("resets in {duration} · {clock}", or "rolling 5 hours / rolling 7 days · reset time not known yet", or "window closed"); contributor meter with each person's `limitPct`; model list; footer "Ceiling measured {when} against {pct}% shown by /usage" + "Re-calibrate"; uncalibrated → button "Calibrate from /usage". Over-pace hint when the projection > 100 % while current < 100 %. |
| Stat tiles (4) | **API-equivalent cost** (+ fleet sparkline = sum of devices' daily series), **Tokens** ("input, output and cache"), **Sessions** (hint "{requests} requests"), **Reporting** |
| **Models** | "Where the range's cost went, and who drove each one." Per model: name (friendly label map), cost, share, token split, devices that drove it (share of that model's cost) |
| **Effort** | "How hard the model was asked to think — each /effort level's share of the range's requests, and who ran at it." Levels low → max, then unknown levels, then "Not reported"; footnote that "Not reported" = background small-model calls or old CLIs |

Severity bands (rate-limit windows only; the budget has none on purpose) *(from code — `display.tsx`)*: null →
Not calibrated (neutral); ≥ 100 → Limit reached (error); ≥ 85 → Nearly exhausted (error); ≥ 50 → Over half gone
(attention); else Healthy (success).

#### 2b. Calibrate dialog *(from code — `CalibrateDialog.tsx`)*

Title "Calibrate a rate-limit window". Fields:

| Field | Type | Validation |
|---|---|---|
| Window | select of the three windows | required |
| Percentage /usage is showing now | number 0.1–100, step 0.1 | > 0 and ≤ 100 (client and server) |
| Plan label (optional) | text | ≤ 32 |
| (API only) `resetAt` | ISO instant | optional; anchors the weekly grid |
| (API only) `note` | text | ≤ 255 |

Info block: "{used} of API-equivalent cost measured in this window so far.", current pin if any, and the warning that
every machine must already be reporting or the ceiling comes out too small. Hint: take the reading within minutes of
saving. Actions: **Clear this one** (enabled only when calibrated → toast "Calibration cleared. That window shows
measured cost only."), Cancel, **Save calibration** (toast "Calibrated — 100% is about {limit} of API-equivalent
cost."). Server errors: "No session block is currently open to calibrate against."; "No telemetry recorded in this
window yet."

#### 2c. People tab *(from code — `PeopleTab`, `people.columns.tsx`, `ShareOfUsage`)*

- **Share of usage** card: basis toggle **Cost · Tokens · Requests** (each with its own explanatory note — cost
  weighs tokens by model like the subscription limits do; tokens are dominated by cheap cache reads; requests count
  calls whatever their size), and one bar per person.
- **Table** (one row per employee; devices without an owner pooled as "Unassigned"; name column pinned, every
  column sortable): Employee · Share · Cost · Tokens · Models · Effort · Last active · Requests · Sessions · Input ·
  Output · Cache read · Cache write.
- **Expand row** → that person's **model × effort matrix** (each cell "{n} req / {cost}", Total column) and their
  machines (click → device sheet). Empty: "No model usage in this range."

#### 2d. Devices tab *(from code — `DevicesTab.tsx`)*

**Register a machine** form ("Each machine gets its own token, so usage can be told apart and one laptop can be cut
off without touching the others."):

| Field | Rule |
|---|---|
| Device name | required, ≤ 128 |
| Owner | employee combobox, optional (Unassigned) |
| Timezone | IANA, default UTC, display only |
| Slug | optional, ≤ 64; placeholder shows the auto slug (lower-case, non-alphanumerics → "-", trimmed, 64 max); must contain a letter or digit; unique (409 "A device with the slug … already exists.") |

Submit **Register device** → the **token callout** (one-time reveal): "This token is shown once and cannot be
retrieved later. Copy it into that machine now." It shows (1) a JSON `env` block for `~/.claude/settings.json`
(`CLAUDE_CODE_ENABLE_TELEMETRY=1`, metrics + logs exporters `otlp`, protocol `http/json`, endpoint = API base +
`/apis/v1/otel`, headers = the ingest-key header with the token, resource attribute = device id slug) with **Copy
snippet**; (2) an installer command (run from a checkout of the reference repo; pre-flights the endpoint and merges
only its own keys) with **Copy command**; (3) gotchas: protobuf is rejected with 415, traces are discarded, start a
new session after configuring, the token only works on the backend that issued it. **Done** closes it.

**Registered devices** table ("{n} registered · {m} have reported"): Device · Owner (inline select; toast on change;
re-attributes history) · Slug · API-equivalent · Token (prefix only) · Last seen · Status · Actions (**Rotate token**
→ new reveal, old token dead immediately; **Disable / Enable** → "Its token is now rejected."). Empty: "No devices
yet". Footer badge "Only metadata is stored".

Device status *(from code)*: **Disabled** (token rejected, history kept) → **Awaiting first report** (never seen)
→ **Stale** (nothing for > 24 h) → **Reporting**.

#### 2e. Device detail sheet *(from code — `DeviceDetailSheet.tsx`)*

Right sheet (range-scoped): header facts (label, owner, OS, arch, CLI version, first/last seen); tiles Cost ·
Tokens · Requests · Sessions; **Token split**; **Models on this machine** with effort; **Per day** stacked by model;
**Recent sessions** (Started · Duration · Reqs · Cost; "resumed"; "Opened, but did no model work"; empty state).

#### Claude Code endpoints *(from code)*

| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/apis/v1/claude-code/overview?start&end` | ADMIN | `{ rangeStart, rangeEnd, devices[], models[], efforts[], totals{sessions, requests, totalTokens, costUsd, devicesReporting}, budget, staleDeviceCount }`; dates `YYYY-MM-DD`, default last 30 days ending today, start > end collapses to end |
| GET | `/apis/v1/claude-code/devices?start&end` | ADMIN | device usage list |
| GET | `/apis/v1/claude-code/devices/:idOrKey/detail?start&end` | ADMIN | detail (id or slug) |
| GET | `/apis/v1/claude-code/ingest-health` | ADMIN | per device: last seen / logs / metrics, received / stored / rejected counters, last ingest error |
| POST | `/apis/v1/claude-code/devices` | ADMIN | `{ label, deviceKey?, timezone?, employeeId? }` → `{ id, deviceKey, token }` (only time the token exists) |
| PATCH | `/apis/v1/claude-code/devices/:id` | ADMIN | `{ label?, timezone?, employeeId? (null clears), isActive? }`; bad employee → 400 |
| POST | `/apis/v1/claude-code/devices/:id/rotate-token` | ADMIN | → `{ id, deviceKey, token }` |
| GET | `/apis/v1/claude-code/limits` | ADMIN | `{ generatedAt, windows[] }` |
| POST | `/apis/v1/claude-code/limits/calibrate` | ADMIN | `{ windowKind: session|week|week_<family>, observedPct, resetAt?, plan?, note? }` |
| DELETE | `/apis/v1/claude-code/limits/:windowKind` | ADMIN | clear calibration |
| POST | `/apis/v1/otel/v1/logs` | ingest token | OTLP/JSON logs |
| POST | `/apis/v1/otel/v1/metrics` | ingest token | OTLP/JSON metrics |
| POST | `/apis/v1/otel/v1/traces` | ingest token | accepted and discarded (spans carry command text) |

---

### 3. Settings — `/settings` (account + personal access tokens)

- **Role:** any signed-in user. *observed* / *(from code)*. Page header "Settings", max ~3xl column of cards.
- **Account card** (read-only rows): Name · Email · Role (badge) · Home timezone. No edit, no theme toggle.
- **Personal access tokens card:** intro "Let an agent such as Claude Code or Cursor work as you: read the plan,
  create and update work items, log time." + for admins "You are an admin, so a token of yours carries admin rights."
  + "A token never expires — it works until you revoke it."

| Control | Rule |
|---|---|
| Token name | text, required, ≤ 128, placeholder like "Claude Code on my laptop" |
| Create token | disabled while empty or pending ("Creating…") |
| Minted callout | "This token is shown once and cannot be retrieved later. Copy it now." + two config snippets with copy buttons: a `claude mcp add --transport http <server> <api>/apis/v1/mcp --header "Authorization: Bearer <token>"` command and a Cursor `~/.cursor/mcp.json` block; host from the web app's API URL or the browser origin; Done |
| List rows | label · token prefix · created date · "last used {date}" or "never used" · **Revoke** |
| Revoke confirm | "Revoke this token?" — "“{label}” stops working on its next request, and anything configured with it starts failing. This cannot be undone — mint a new token instead." |
| States | "Loading…", "No tokens yet." *observed* |

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/apis/v1/api-tokens` | login JWT only | own tokens `{ id, label, tokenPrefix, createdAt, lastUsedAt }`, newest first |
| POST | `/apis/v1/api-tokens` | login JWT only | `{ label }` → row + `token` (once) |
| DELETE | `/apis/v1/api-tokens/:id` | login JWT only | 204; another person's id → 404 |

A token can never mint, list or revoke tokens (those routes accept the login JWT only).

### 4. MCP server — `/apis/v1/mcp` (no screen)

*(from code — `mcp/*`, docs/mcp.md)* Stateless Streamable HTTP, JSON responses, supports both the newer
per-request-envelope protocol and the older `initialize` handshake. Auth: `Authorization: Bearer` with either a
personal access token (resolved by hash; unknown/revoked → 401 "Unknown or revoked token.") or a login JWT. The agent
acts **as that person with that person's role**. Server instructions sent on connect: call whoami first; use ids,
never names; `#123` is an item handle; priorities P1 (most urgent) … P10, may be unset; durations are minutes; dates
`YYYY-MM-DD` in the user's timezone; `sprintId "none"` = backlog; the 12 states; DONE / READY_FOR_RELEASE / RELEASED
count as finished, REMOVED is cancelled, PAUSED is still outstanding; entering BLOCKED needs a reason.

Tool names carry the app's short-code prefix in the reference app; shown here without it.

| Tool | Hints | Parameters | Rules |
|---|---|---|---|
| `whoami` | read | – | user id, employee id, name, email, role, IANA timezone, today in that zone (unknown zone → UTC) |
| `list_projects` | read | `includeInactive?` | projects + sprints; `current` = sprint containing today (computed on the UTC day) |
| `list_work_items` | read | `projectId?`, `sprintId?` ("none"), `states[]?`, `kind?`, `priority?`, `risks[]?` (HIGH/MEDIUM/LOW/"none"), `assigneeId?`, `mine?`, `search?` (title substring or `#n`), `limit?` 1–200 (default 50) | needs at least one of projectId / sprintId / assigneeId / mine; returns `{ total, items }`, no paging |
| `get_work_item` | read | `id` or `number` | compact item + description (capped 20 000 chars, `descriptionTruncated`), history (last 50), comments (last 20), parent, children (first 50), each with a truncated flag |
| `create_work_item` | create | `projectId`, `kind`, `title` 1–255, `description?` (markdown), `parentId?`, `sprintId?`, `assigneeId?`, `priority?`, `risk?`, `estimateMinutes?` ≥ 0 (480 = 1 day), `startsOn?`, `endsOn?` | parent must be one level up (FEATURE→EPIC, STORY→FEATURE, TASK/BUG→STORY); EPIC never has one |
| `update_work_item` | update | `id` + any of title, description (replaces), `state`, `blockedReason` ≤ 1000, priority, risk (null clears), assignee (null = unassign), sprint (null = backlog), `parentId`, `estimateMinutes`/`remainingMinutes` (null clears), dates, `reason` ≤ 1000 + `justified` for date moves | entering BLOCKED needs a reason; REMOVED is the soft delete; changes recorded in history under the caller (not remaining) |
| `comment_work_item` | create | `id`, `body` 1–20 000 (markdown), `parentId?` (reply) | attributed to the caller |
| `log_time` | create | `workItemId`, `date`, `minutes` ≥ 1, `note?`, `employeeId?` (admins only) | the day needs attendance; the day's total ≤ attended minutes (Module 11) |
| `list_time_entries` | read | `from`, `to`, `employeeId?` (admins) | entries + `totalMinutes`; own unless admin |
| `update_time_entry` | update | `entryId`, `minutes?`, `note?` (null clears) | own, or anyone's for admins; item/day/person never change |
| `delete_time_entry` | delete | `entryId` | own, or anyone's for admins; no history, no undo |

Compact item shape: id, number, kind, title, state, priority, risk, assignee id/name, sprint id/name, parentId,
starts/ends, rolled starts/ends (containers), planning stage + tracks (read-only), estimate / remaining / logged
minutes, blockedReason, dependsOnNumbers, updatedAt.

### 5. Placeholders — `/plans`, `/import` *observed*

Both render the shared module placeholder: heading, "{Title} isn't built yet", a one-line description, "Screens for it
land in a later release."

`/plans` = "AI Plans — AI plan registry — validate, dry-run, and apply."; `/import` = "Time-Log Import — Upload and
import an Excel task-time spreadsheet."

Both are ADMIN-only menu entries in the Admin module and lead nowhere.

---

## Business rules & computations

### Ask
1. Read-only: no tool writes data; edits are redirected to the Gantt page.
2. One pane = one ViewSpec; 1–4 slots, ≤ 1 `grow`, label ≤ 80, title ≤ 120; ≤ 24 steps per conversation.
3. A turn is at most 8 server round trips and 24 tool calls; the server handles one model step per request.
4. Ids are validated against the live board before a slot is written; bad ids return the valid options (the model
   self-corrects next step).
5. Every figure `fill_slot` returns carries its coverage ("measured over n of m"); absence must never read as zero —
   actuals for another project or window are fetched before summarising.
6. Employees see their own logged time only (`actualsScope = self`).
7. Conversations are private to their owner (employee); created on the first answered turn; title = first user text.
8. Model endpoint: authenticated session, 30 req/min/token, one configurable provider.

### Claude Code telemetry
1. **Identity = ingest token.** A device must be pre-registered; ingest never auto-creates. Token = fixed prefix +
   32 random bytes (base64url); only its SHA-256 and first 12 chars are stored. Header is a custom ingest-key header
   (OTLP header lists can't hold "Bearer x"); `Bearer` accepted as fallback. Token → device lookups cached 60 s
   (negative results too); the cache is cleared on register, rotate, enable/disable so revocation is immediate.
   Unknown and disabled tokens get the same 401 message.
2. **Ingest is idempotent, total, always 200.** Body must be `application/json` (else 415 naming the protocol
   setting); body limit 2 MB (env). Malformed records are counted per reason and returned as OTLP partial success —
   log reasons: malformed_record, missing_event_name, missing_session_id, missing_sequence, missing_timestamp,
   clock_skew_future, duplicate_in_batch; metric reasons: malformed_metric, missing_metric_name,
   unsupported_metric_kind, malformed_datapoint, missing_value, missing_window_end, clock_skew_future,
   duplicate_in_batch. Timestamps > 48 h in the future are rejected. Database failure → 503 (retryable).
3. **Event key** = (device, session, sequence, occurredAt) with skip-duplicates; sequence restarts on resumed
   sessions, hence occurredAt in the key. Event name normalised to the bare form (prefix stripped), stored as free
   string so new event kinds still ingest.
4. **Rollups rebuilt, not incremented:** for each device-day touched, delete and recreate `UsageDaily` (by model ×
   effort: requests, input/output/cache-read/cache-write tokens, cost micros — from `api_request` events only) and
   `SessionDaily` (by session: first/last event over all events, requests, cost). If the day has no events left
   (already pruned) the rollups are left alone.
5. **Metrics never feed cost/tokens** (they restate the log events); stored as cross-check and as the only source of
   active time, lines of code, commits, PRs.
6. **Day buckets are server-local** (`TZ`), stored as dates; device timezone is display only.
7. **Device bookkeeping** on non-empty batches: first/last seen, last logs/metrics time, received/stored/rejected
   counters, last error ("partial batch rejected" or the DB error); enrichment (hostname, OS, arch, CLI version,
   CLI user id) never used for identity.
8. **Stale** = last seen > 24 h ago; **awaiting** = never seen.
9. **Budget:** month allowance = configured monthly price (env, defaulted); week allowance = price × 7 ÷ days in
   the current month over the last 7 days; `pct = used ÷ allowance × 100` (1 decimal, may exceed 100 = "broke even",
   good). Contributors apportioned into the headline pct.
10. **Session window:** replay `api_request` times of the last 15 h: the first request opens a 5-hour block; the
    first request at/after its end opens the next; future rows ignored; no requests → unanchored next 5 h, inactive.
11. **Week window:** anchored on the calibrated reset instant, rolled in exact 7-day steps (backwards too); without an
    anchor → trailing 7 days, `anchored=false`. The capped-family week window counts only models whose name contains
    the family string; it shares the week anchor.
12. **Calibration:** `limit = measured cost in the window ÷ (observedPct ÷ 100)`; upsert per window kind; session
    calibration only while a block is active; fails if nothing measured.
13. **Limit pct** = used ÷ limit × 100; **projection** = pct × (window length ÷ elapsed), withheld in the first 10 %
    of a window and after its end.
14. **Percentages** use largest-remainder apportionment so nested lists (window → person → model) sum exactly; a
    non-zero part that floors to 0 shows "<0.1 %" and the largest part pays for it.
15. **Effort order:** low, medium, high, xhigh, max, then unknown levels alphabetically, then "Not reported"; effort
    shares are shares of **requests**, not cost.
16. **Retention sweep:** hourly (first run 5 min after boot), chunks of 5 000, ≤ 20 chunks per table per sweep: raw
    events and metric points kept 90 days (env), rollups 400 days (env, never less than event retention).
17. Devices are never deleted, only disabled; changing the owner re-attributes the device's whole history.

### Tokens & MCP
1. Personal token = fixed prefix + 32 random bytes; SHA-256 stored; prefix shown; never expires; revoke = delete.
2. `lastUsedAt` refreshed at most every 5 min; a token whose user is inactive is refused.
3. Token routes take the login JWT only; MCP accepts token or JWT; role is the owner's role.
4. MCP list results capped (default 50, max 200) with a `total`; get-item lists capped (history 50, comments 20,
   children 50); descriptions capped at 20 000 chars — all to stay under the client's result size.

---

## Data touched

| Entity | Key fields | Notes |
|---|---|---|
| Conversation | id (cuid), employeeId, title, createdAt, updatedAt | index (employeeId, updatedAt) |
| Message | id, conversationId (cascade), idx, role (user/assistant), parts (JSON: text + tool-call parts), createdAt | unique (conversationId, idx) |
| ClaudeCodeDevice | deviceKey (unique slug ≤ 64), label ≤ 128, tokenHash (unique), tokenPrefix (12), timezone, employeeId?, hostname, osType, osVersion, arch, appVersion, claudeUserId, isActive, first/lastSeenAt, lastLogsAt, lastMetricsAt, logsReceived/Stored/Rejected, lastIngestError ≤ 512 | owner set-null on employee delete |
| ClaudeCodeEvent | deviceId, eventName, sessionId, sequence, occurredAt, eventDate, model, input/output/cacheRead/cacheCreation tokens, costMicros, durationMs, toolName, success, querySource, effort, statusCode | unique (device, session, sequence, occurredAt) |
| ClaudeCodeMetricPoint | deviceId, metricName, sessionId, attrType, model, attrs JSON, attrsHash, temporality, windowStart/End, bucketDate, value | deduped by attrs hash |
| ClaudeCodeUsageDaily | deviceId, date, model, effort ("" = none), requests, 4 token sums (BigInt), costMicros | unique (device, date, model, effort) |
| ClaudeCodeSessionDaily | deviceId, date, sessionId, startType, first/lastEventAt, requests, costMicros | unique (device, date, session) |
| ClaudeCodeUsageLimit | windowKind (unique), observedPct, observedAt, windowStart/EndAt, measuredMicros, limitMicros, plan, note | one row per window |
| ApiToken | userId (cascade), label ≤ 128, tokenHash (unique), tokenPrefix, createdAt, lastUsedAt | index userId |
| Read only | WorkItem, Sprint, Project, Employee, TimeEntry, AttendanceRecord | via Gantt board, actuals, portfolio, MCP |

---

## Pain points in the reference app

- **Ask is hard to discover and manage:** eight starters hint at 20 panel kinds; history has no rename, delete,
  search or share, shows 50, vanishes below 1280 px; no employee record → no history; "this project" is implicit.
- **Model cost and abuse controls are thin:** in-memory, per-instance rate limit reset on restart; a logged-out
  session keeps working for up to 60 s; system prompt and tools are client-supplied.
- **Read-only answers with no way to act** — the model has to send people to another page for any change.
- **Claude Code numbers invite misreading:** "API-equivalent" costs sit next to a real subscription price, and the
  budget shows four-digit "broke even" percentages; three different percentage denominators share one screen.
- **Calibration is manual and fragile:** must be repeated against an in-CLI reading, needs every machine reporting
  at that moment, session calibration only works while a block is open, and both week windows share one anchor.
- **Setup is technical** (env block or repo script; silent failures explained only in a callout); server-local
  day buckets; devices cannot be deleted.
- **Personal tokens never expire and carry the full role** (an admin token is an admin) with no scopes; copied
  snippets may carry the browser's host rather than one an agent can reach.
- **Dead menu entries** (AI Plans, Time-Log Import); dark-only app with no theme choice *(from code)*.

---

## TIDEMARK

**Design:** calm pro workspace — off-white canvas, white cards, ink text, one indigo accent, slim dark sidebar grouped
**My work / Plan / People & time / Insights / Admin**.

### Placement

| Reference | TIDEMARK menu | Notes |
|---|---|---|
| Ask | top bar "Ask" + first item of **My work** | both roles |
| Claude Code | **Admin → AI usage** | ADMIN |
| Settings + tokens | account menu → Settings | everyone |
| AI Plans, Time-Log Import | **dropped** from menus | Time-log import returns with C11 `importWizard` + D12; AI Plans has no defined scope |

### Ask (generator fallback — no model, D10)

The generator has no AI provider (elements.md **D10**). TIDEMARK ships Ask as a **question thread with starter
links**:

- **Entities:** `Conversation { owner, title, updatedAt }`, `Message { conversation, idx, role, body }` (body =
  text; the reference's JSON parts collapse to text).
- **Landing view:** `pageHeader` "Ask about the work" + subtitle; a `field` composer (text area, Send) that creates a
  Conversation with the first Message (title = first 120 chars); below it four `card` groups of starter **links**,
  each opening the TIDEMARK dashboard that answers it:

| Starter | Opens |
|---|---|
| Which projects are in trouble? / How are we doing overall? | Insights → Portfolio / Pulse (Module 12) |
| Are we on track? | Insights → Pulse burndown for the current project |
| How much can we measure? | Data quality view |
| Who is over capacity? / Who is spread thinnest? | Insights → Workload (cross-project mode) |
| What is blocked? | Work items filtered `state = BLOCKED` |
| What has no dates yet? | Work items filtered "no start/end" |

- **Thread view** `/ask/:id`: kit `thread` element over the conversation's messages (owner-scoped), composer at the
  bottom, the same starter links as chips; a system line explains that answers will appear when an AI provider is
  configured. **History rail:** C29 `threadList` (fallback `dataTable` of the owner's conversations, newest first,
  with rename and delete — fixes a reference gap). Layout via C19 `splitPane` (fallback CSS grid; rail hidden on
  narrow screens).
- **When D10 lands:** C10 `assistantThread` + `answerPane` (streaming, tool-call lines, Stop, plan/fill placeholders
  with planned / filled / abandoned states, step dots). The pane registry maps onto kit elements: `gantt` C3,
  `heatmap` C4, `utilization`/`capacityTable` C5 `capacityLanes`, `itemTable` B4 `dataTable`, `tiles`/
  `portfolioTiles` C17 `statGrid`, `dependencyChain` C23, `estimateAccuracy` B1 scatter, `effortBurnup` B1
  compare series, `projectRanking`/`crossProjectLoad` C18 `barList`, `stateFlow` B1 stacked. Keep the reference's
  rules: read-only tools, browser-side execution over already-scoped data, coverage on every figure, `self` scope
  for employees, ≤ 4 slots, plain-text labels.

### AI usage (Claude Code) — Admin

| Screen part | Kit |
|---|---|
| Header range presets (7/30/90 days, month to date, all time, all ending today) | B3 `calendar` look-back presets (fallback typed `query` + links) |
| Never-reported / stale alerts | `emptyState` banner variant (attention tone) |
| Subscription budget (month, last 7 days) | B2 `meter` **splits** (segment per person, legend), "Broke even" `status` |
| Rate-limit windows | B2 `meter` + `status` severity (Not calibrated / Healthy / Over half gone / Nearly exhausted / Limit reached) + `countdown` to reset |
| KPI row (cost, tokens, sessions, reporting) | C17 `statGrid` with sparkline (fallback `kpi` block) |
| Models, Effort | C18 `barList` with per-device breakdown |
| People | B4 `dataTable` (pinned name, sortable, expandable row with model × effort matrix), share toggle `tabs` Cost / Tokens / Requests |
| Devices | `dataTable` + register `dialog` form (name, owner combobox, timezone, slug) + row actions Rotate / Disable via C21 `rowActionMenu` |
| Device sheet | `record` drawer: `facts`, token split `meter` splits, B1 stacked `chart` per day, sessions `dataTable` |
| Calibrate dialog | `dialog` + `field`s (window select, observed % 0.1–100, plan label) |
| Token reveal | C24 `secretReveal` with the settings snippet and Copy |

**Gaps & fallbacks:** ingest needs **D13** (OTLP/JSON endpoint with token auth, idempotent keys, rebuilt rollups);
until then TIDEMARK seeds `AiDevice`, `AiUsageDaily`, `AiSessionDaily` and `AiUsageLimit` rows and the pages read
those. Budget, window and calibration maths need **D1** views (sums over date ranges; limit = measured ÷ observed%);
fallback: stored totals maintained by `aggregate` steps, and calibration stores the admin-entered observed % with the
measured total the seed provides. Token minting needs **D14** + C24 (fallback: device list with the token prefix
only). Retention needs **D17** scheduled procedures (fallback: none; seed is small). Live refresh every 10 s maps to
`each.live` polling (**D9**). Wording: always "API-equivalent cost", never "spend"; show one denominator per meter
with its basis line.

### Settings & personal access tokens

- `record`-style Account card (`facts`: name, email, role `status`, home timezone) — plus a theme choice the
  reference lacks.
- Tokens: `crud` list of `ApiToken` (label, prefix, created, last used / never used) with a Revoke confirm `dialog`;
  create form (name ≤ 128). Minting and the one-time reveal need **D14** + **C24**; TIDEMARK proposes an optional
  expiry and a read-only scope to fix the reference's "never expires, full role" gap.
- **MCP:** no generator equivalent. The 11 tools above are the contract for a future `mcp` capability mapping tools
  onto TIDEMARK procedures (`createItem`, `updateItem`, `commentItem`, `logTime`, `updateTimeEntry`,
  `deleteTimeEntry`) and read sources, under a TIDEMARK prefix, with the same caps and the same logged ≤ attended
  rule (Module 11).
