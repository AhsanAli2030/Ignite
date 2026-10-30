# TIDEMARK — redesign

The reference app is a blue, heavily rounded admin template. Its sidebar shows one module at a time (Pulse, Software
managers, Attendance, Admin), with a launcher page in front. TIDEMARK keeps nothing of that look. Its direction is a
**calm professional workspace**: the screen is for reading and deciding, so colour is spent only on state.

## 1. Visual language
| Token | Light | Dark | Why |
|---|---|---|---|
| Canvas | `#FAFAF9` warm off-white | `#0C0C0E` | Cards read as paper on a desk, not boxes on white |
| Card | `#FFFFFF` | `#141417` | |
| Ink | `#18181B` | `#EDEDEF` | High-contrast body text |
| Muted ink | `#71717A` | `#A1A1AA` | Labels, meta, timestamps |
| Border | `#E4E4E7` | `#27272A` | Hairlines instead of shadows for structure |
| Accent | `#4F46E5` indigo | `#818CF8` | The only brand colour: primary buttons, focus, active nav |
| Sidebar | dark, always | dark | Anchors the shell; content stays light |

- **Type:** Geist headings, weight 600 and tight tracking. Inter body at the standard scale. No uppercase labels.
- **Shape:** `rounded` (medium) corners, soft shadows only on raised layers (menus, dialogs), compact spacing. Dense
  tables with a sticky header.
- **State colour, used only where it carries meaning:**
  - lifecycle states map to tones: neutral (new), indigo (active), amber (blocked or paused), violet (QA), green (done
    or released), red (removed);
  - calendar cells are tinted by day kind (`customCss`: workday indigo 22 %, leave amber, holiday teal);
  - meters turn amber, then red, as load passes 100 %.
- **Icons:** lucide, one per menu entry. The logo is `Waves`, after the name.

Everything is set once, in `design` (colours, typography, shape, spacing, console) and in `design.elements` presets.
Those cover pageHeader, dataTable, card, emptyState, field and tabs. Named styles (`@panel`, `@kcard`, `@grid2`,
`@chip` …) cover the rest, so pages carry no class strings.

## 2. Information architecture
The one-module sidebar becomes a single sidebar with **five groups by intent**. Everything is one click from anywhere:

| Group | Entries | Who |
|---|---|---|
| My work | Home, My items, Time, Daily progress, Ask, Inbox (unread badge) | everyone / employee |
| Plan | Board, Work items, Backlog, Pipeline, Sprints, Timeline, Projects | everyone / admin |
| People & time | Attendance, Ledger, Leave, Data quality, Presence, Calendar | everyone / admin |
| Insights | Pulse, Workload, Analytics, Reports | admin |
| Admin | Employees, Expertise, Payouts, Adjustments, Lock, AI usage, Import, Bin, Flows | admin |

The reference app's duplicates collapse into one page each:
- `/dashboard` and `/dashboard-v2` → Ledger;
- `/workload`, `/workload-v2` and `/work-distribution` → Workload;
- `/sprint-planning` and `/sprint-log` → the sprint page.

The hidden pages (`/pulse`, `/leaves`, `/summaries`) are in the menu. The placeholder pages (`/import`, `/plans`) become
one Import page that names its gap.

## 3. Page patterns
| Pattern | Used by | Shape |
|---|---|---|
| **Dashboard** | Home, Pulse, Analytics, Workload | pageHeader, a row of `@kcard` KPIs, then `@grid2` panels (chart, list, table) |
| **List** | Work items, Backlog, Attendance, Employees, Payouts, Bin | pageHeader with the primary action, facet filters, dense dataTable, empty state with a next step |
| **Record** | Work item, Sprint, Employee | record header (title, state chip, meta), then rows of `@grid2`: actions + properties, checklist + sub-items, risks + dependencies; then activity and history full width |
| **Board** | Board, Pipeline | state (or stage) columns of `@kcard` cards with their move buttons. A drag kanban is C1 |
| **Calendar** | Calendar, Presence, Attendance (month) | the kit calendar tinted by day kind |
| **Form** | Record a day, Log time, New item, Settings | narrow layout, kit-drawn fields, one primary button |
| **Conversation** | Ask | a thread with starter prompts and an answer pane of links (C10) |

```
┌────────────┬──────────────────────────────────────────────────────────┐
│ ≋ TIDEMARK │  Story  TM-1042  Settle export totals        ● Active    │
│            │  Ledger · Sprint 7 · Maya · due 12 Nov                   │
│ MY WORK    ├────────────────────────────┬─────────────────────────────┤
│  Home      │ Actions                    │ Properties                  │
│  My items  │ [Pause] [Ready for QA] …   │ Priority  High              │
│ PLAN       ├────────────────────────────┼─────────────────────────────┤
│  Board     │ Checklist  2/3 mandatory   │ Sub-items (3)               │
│  …         ├────────────────────────────┼─────────────────────────────┤
│ PEOPLE &   │ Risks                      │ Dependencies                │
│  TIME      ├────────────────────────────┴─────────────────────────────┤
│ INSIGHTS   │ Activity — comments                                       │
│ ADMIN      │ History — every state move with its note                 │
└────────────┴──────────────────────────────────────────────────────────┘
```

## 4. Pain points fixed
| Reference app pain point (module) | TIDEMARK |
|---|---|
| One-module sidebar, a launcher in front (01) | One grouped sidebar; Home is the person's day, not an org-wide poll |
| Token in `localStorage`, no refresh (01) | The kit's httpOnly cookie session with refresh rotation |
| Any state to any state; only two guards (07, 08) | A named lifecycle (SPEC §6): each move is a button, notes are kept, the checklist gates Done |
| Eleven board columns by default (08) | Columns per lifecycle group; empty states say what moves an item in |
| "Removed" and "deleted" both mean gone (07) | One REMOVED state with a note; the Bin restores, as admin |
| Segments that overlap; presets that collide with the overlap rule (02) | One attendance day per person per date, in minutes per bucket |
| API reasons swallowed into "Something went wrong" (02) | Every refusal is a 409 with a sentence the form shows |
| Silent 500-row caps (02) | Paged tables with totals from the server |
| Three accrual rules and three "used leave" rules (03) | One balance formula, kept as running totals by hooks; accrual is documented and listed as D1 |
| Adjustments on an unlisted page that the live dashboard ignores (03) | Adjustments are in the menu and move the balance |
| "Delete" destroys the login while promising "history is retained" (05) | No delete for employees: deactivate (lock) and confirm only |
| Contradicting permission stories on sprints and the time ledger (06, 11) | One access table (access.md), enforced by the API |
| Admin-only sprint planning with no way back to the backlog (09) | addToSprint plus edit; a lead role is an open question |
| An invisible scheduler and drag rights that contradict (10) | A read-only timeline now; the Gantt is C3, the auto-scheduler D22 |
| Minutes and "days" mixed in one table (11) | One vocabulary: everything is in minutes; showing them as hours is gap D23 |
| Two utilisation pages and three meanings of "required" (12) | One Workload page; "required" is always the person's committed minutes on a workday |
| A noisy streak-1 warning and an e-mail hard-wired for escalation (13) | In-app notifications to the right person; the sweep is D17 with a threshold |
| Ask hard to discover; answers can't act (14) | Ask in the sidebar; answers link to the page that acts |

## 5. Accessibility and responsiveness
- Contrast: ink on canvas is about 16:1; the accent on white is 6.3:1, so the indigo is AA for text.
- Focus rings use the accent. Every action is a real button with a label.
- Phone width: the sidebar becomes a sheet, `@grid2` stacks, and tables scroll inside their card. No page scrolls
  sideways (checked by the crawl at `--mobile`).
- Dark mode is a full palette, not an inversion (checked at `--dark`).
