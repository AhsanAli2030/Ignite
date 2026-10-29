# SOLACE Clinic — the redesign

**What this is:** the UI/UX direction for SOLACE Clinic. Functionally it matches the reference clinic platform that
was explored for this spec (every screen in `modules/`). In look, structure and interaction it is deliberately
different. The behaviour, data and rules come from [SPEC.md](SPEC.md) and the module files; this file covers how
the product feels and is organised.

**Not carried over:** the reference product's name, logo, colours, page layout (top-bar mega-menu plus a big dark
header band on every page), icon set and wording. Nothing in SOLACE should be recognisable as a reskin.

---

## 1. Design principles

1. **One patient, one place.** Everything about a patient opens in a single Patient Workspace with a persistent
   identity banner: chart, visits, notes, orders and results, documents, billing and messages. Today these are
   separate pages (patient list, PHR, encounters, services, order notes) that each re-establish who the patient
   is.
2. **The day is the home page.** Every role lands on **Today**, a board built for its job:
   - front desk: arrivals and checkout;
   - medical assistant: rooming and vitals;
   - provider: my schedule, notes to sign, results to review;
   - admin: operations health.

   No one lands on a generic table.
3. **Work comes to you.** A single **Inbox** with triage holds tasks, results, faxes, approvals, escalations,
   messages and system notices. It replaces five separate badge icons and three approval pages.
4. **Flow over forms.** A visit moves through a visible **journey**: Booked → Arrived → Roomed → With provider →
   Checkout → Closed. Each screen shows the next best action for the current role. State changes happen with
   one click and show what's allowed, never through a status dropdown that lists everything.
5. **AI is a co-pilot, not a black box.** Every AI output (transcription, suggested diagnoses, codes, orders,
   citations, summaries) appears in a side panel:
   - with its evidence and confidence;
   - with Accept, Edit or Dismiss;
   - always undoable, and never applied silently;
   - labelled as AI-generated wherever it ends up.
6. **Fast for experts, clear for newcomers.** These come built in:
   - a ⌘K command palette and global patient search;
   - keyboard shortcuts on every queue;
   - saved views on every list;
   - inline editing where it is safe.

   Empty states teach the next step. Permission limits are explained ("Only the signing provider can approve this
   note"), not silently hidden.
7. **Safe by default.** Destructive or legally significant actions (sign, approve, merge, refund, delete,
   e-prescribe, send) always show a summary step with the exact consequence. Everything else is reversible with
   undo instead of a confirm dialog. Clinical values are validated as they are typed, with units and normal
   ranges.
8. **Accessible, themable and dense when needed.** The UI meets WCAG 2.2 AA. It has light and dark themes and a
   comfortable/compact density switch per user. It respects reduced motion. It is tablet-first for clinical
   screens (exam-room iPad) and phone-capable for providers on the go (inbox, sign, results).

---

## 2. Information architecture

### 2.1 Navigation shell
```
┌──────────┬──────────────────────────────────────────────────────────────────────────────┐
│ ◐ SOLACE │  [Clinic ▾ Downtown · CT]   [⌘K Search patients, visits, notes…]  [+ New ▾] 🔔3 ☺ │
│──────────│──────────────────────────────────────────────────────────────────────────────│
│ Today    │                                                                              │
│ Inbox  12│   page header: title · context chips · primary action                        │
│ Schedule │   ─────────────────────────────────────────────────────────────────────────  │
│ Patients │                                                                              │
│ Visits   │   content (boards, tables, workspaces)                         ┌───────────┐ │
│ Clinical │                                                                │ context   │ │
│ Billing  │                                                                │ drawer    │ │
│ Insights │                                                                │ (patient, │ │
│──────────│                                                                │ co-pilot, │ │
│ Admin    │                                                                │ chat)     │ │
│ ⚙ Me     │                                                                └───────────┘ │
└──────────┴──────────────────────────────────────────────────────────────────────────────┘
```
- **Left sidebar.** It can be collapsed to an icon rail and remembers its state per user. Groups are shown by
  permission. Badges show live counts (Inbox, notes to sign). On tablets and phones it becomes a drawer, with a
  bottom tab bar (Today, Inbox, Schedule, Patients, More) on phones.
- **Top bar:**
  - the clinic switcher, showing the clinic's timezone and "all clinics" for multi-clinic roles;
  - global search (patients by name, DOB, MRN or phone; appointments; notes);
  - **+ New**: appointment, patient, walk-in visit, message, letter;
  - the Inbox bell;
  - the user menu: profile, preferences, theme, density, shortcuts, sign out.
- **Context drawer** (right, resizable, pinnable). It holds:
  - the patient quick view (press `P` on any row that has a patient);
  - the AI co-pilot;
  - team chat.

  The drawer opens over lists and docks beside workspaces.
- **Command palette (⌘K).** It offers navigation, actions ("Check in next arrival", "Start note for 10:30") and
  recent patients.

### 2.2 Sidebar map (functional parity with the reference app, regrouped)
| SOLACE area | Contains (reference screens it replaces) |
|---|---|
| **Today** | Role home. Replaces the stat dashboard as landing, the Encounters landing (front desk) and the Services landing (MA, provider) |
| **Inbox** | Notifications bell, inbound fax, results/specimen alerts, documents, photos, approvals, addendum requests, RPM escalations, messages |
| **Schedule** | Appointments (calendar and list), availability, clinic holidays, waitlist |
| **Patients** | Patient directory, registration, merge duplicates, referral sources. Opening a patient goes to the **Patient Workspace** (replaces PHR) |
| **Visits** | Encounters board (journey), services/charges, visit summaries |
| **Clinical** | Notes (in progress, to approve, addendums, completed), orders and results (order notes, ad-hoc readings, patient report review), specimens, letters (official and work notes), remote monitoring |
| **Billing** | Payments, terminals, invoices, claims, eligibility, CPT/insurance pricing |
| **Insights** | Dashboards (operations, payments, appointment timing, AI usage), reports, audit trail |
| **Admin** | Organization (hubs, clinics, departments, staff, consultants, insurers, locations, payment devices); Catalogs (services, CPT, lab/imaging/procedures/vaccines, results, diagnosis keywords); Access (roles and permission matrix); Workflow (appointment and note state transitions); Integrations (e-Rx, labs, fax, payments, SSO, AI models); System (health, notification deliveries, EHI export, inventory) |

### 2.3 Role homes ("Today")
| Role | Today shows | Primary actions |
|---|---|---|
| Front desk (receptionist) | Arrivals timeline by provider; journey board (Expected → Arrived → Roomed → With provider → Checkout); balances due; insurance to verify | Check in (with eligibility inline), book or reschedule, collect payment, register a walk-in |
| Medical assistant / nurse | Rooming queue (arrived, waiting, by wait time); vitals/intake pending; specimens to collect; RPM alerts assigned | Room a patient, record vitals, collect a specimen, hand off to the provider |
| Provider | My day (agenda with readiness dots), notes to finish or sign, results and reports to review, escalations | Open the next patient, continue a note, sign, review results |
| Supervisor / approver | Notes awaiting approval (aging), addendum requests, signing bottlenecks | Approve or reject with reason, reassign |
| Admin / super admin | Clinic health KPIs, integration status, failed notification deliveries, user access requests | Jump to Admin areas |

---

## 3. Visual language

### 3.1 Tokens (light; dark mirrors with the same names)
| Token | Value | Use |
|---|---|---|
| `--primary` | Iris `#5746D6` | Primary actions, active navigation, focus accents |
| `--primary-soft` | `#EEEBFF` | Selected rows, active chips |
| `--ink` | `#1C1917` | Text |
| `--muted` | `#6B6560` | Secondary text |
| `--bg` | Porcelain `#FAFAF8` | App background |
| `--surface` | `#FFFFFF` | Cards, panels |
| `--line` | `#E7E4E0` | Borders, dividers |
| `--accent` | Apricot `#F08A4B` | Attention without alarm (new, unread, AI highlights) |
| `--success` | Fern `#2F855A` | Completed, signed, paid, in range |
| `--warning` | Amber `#B7791F` | Pending, due soon, borderline values |
| `--danger` | Rose `#C53030` | Critical values, overdue, errors, allergies |
| `--info` | Sky `#2B6CB0` | Informational, in progress |

Dark theme: `--bg #121016`, `--surface #1B1820`, `--line #2C2833`, `--ink #F2EFF7`, `--primary #8B7CF6`. Every
clinical status colour is paired with an icon and a word, so colour is never the only signal.

### 3.2 Type, shape and depth
- **Type.** Geist for the UI and Geist Mono for codes and figures (MRN, CPT/ICD, money in tables, vitals). Scale:
  12/13/14/16/20/24/32. Tables use 13px in compact density and 14px in comfortable.
- **Shape.** Cards 12px radius, inputs 8px, chips are pills. Elevation is a 1px border plus a soft shadow on
  overlays only. There are no full-width colour bands behind page titles.
- **Icons.** lucide, 1.5px stroke. Medical glyphs (stethoscope, syringe, flask, heart-pulse, pill) come from the
  same set.
- **Motion.** 120–200ms ease-out for overlays and drawers, with no motion for data updates (counts tick, rows don't
  slide). Reduced motion turns transitions into fades.

### 3.3 Status language (one system everywhere)
The `status` element is used as a pill, a dot or plain text. The tones are:
- *neutral*: new, draft;
- *info*: confirmed, in progress, under review;
- *success*: completed, signed, paid, resulted;
- *warning*: pending, awaiting approval, due;
- *danger*: cancelled, no-show, declined, error, critical;
- *muted*: closed, archived.

The same word and colour mean the same thing in every module.

---

## 4. Interaction patterns
| Pattern | Rule |
|---|---|
| Lists | Every list is a `dataTable` with saved views, filter chips, a column chooser, density, sticky header, row selection with bulk actions, row actions in a kebab menu and as hover icons, keyboard navigation (J/K, Enter opens, X selects), URL-synced filters, and CSV export as a background job with a toast and link |
| Detail and editing | A record opens in a **side sheet** over its list (master-data, appointments, specimens) or a **workspace page** (patient, visit/note). Forms have no modal-in-modal; sub-records open as nested sheets with breadcrumbs |
| State changes | A status shows as a pill with a caret. The caret opens only the transitions this role may take (from the configured transition table), each with its guard explained if disabled |
| Confirmation | Only for irreversible or legal actions (sign, approve, merge, refund, delete, send, e-prescribe). The dialog states the consequence in one sentence and repeats key facts. Everything else gets undo for 10s |
| Validation | As you leave a field, with plain-language messages; clinical inputs show units and the normal range; the submit button stays enabled and focuses the first error |
| Autosave | Notes and long forms autosave every few seconds, with a "Saved · 10:42" indicator, offline queueing and conflict notice if another user edited |
| Search | Every picker is a `combobox` with recent picks, highlighted matches, keyboard selection and "create new" when allowed |
| Time | Every time shows in the clinic's timezone, with the zone visible when it differs from the user's |
| Empty, loading and error | Skeletons, not spinners, for lists and boards. Empty states say what's missing and offer the next action. Errors keep user input and offer retry |
| Feedback | Toasts for completed background work. Inline banners for page-level state (draft, locked, read-only, signed) |
| Shortcuts | `?` shows the shortcut sheet; `⌘K` the palette; `G then T/I/S/P` go to Today, Inbox, Schedule, Patients; `N` new; `/` focuses the list filter |

---

## 5. Key screens (wireframes)

### 5.1 Front desk — Today
```
Today · Tue 28 Oct                                    [Clinic Downtown · CT]   [+ Book] [+ Walk-in]
┌ Arrivals 14/32 ┐┌ No-shows 2 ┐┌ Avg wait 11m ┐┌ Balances due $640 ┐┌ To verify 3 ┐
├───────────────── Schedule by provider (day) ─────────────────┬──── Journey board ───────────────┤
│ 08:00  Dr A ▇▇▇ Patient 1 · Well visit  ● Arrived            │ Expected 6 │ Arrived 3 │ Roomed 2 │
│ 08:30  Dr A ▇▇▇ Patient 2 · Follow-up   ○ Booked             │ ┌──────┐   │ ┌──────┐  │ ┌──────┐ │
│ 08:00  NP B ▇▇▇ Patient 3 · Telehealth  ● With provider      │ │card  │   │ │card  │  │ │card  │ │
│ …   now ─────────────────────────────────────────────────    │ └──────┘   │ └──────┘  │ └──────┘ │
└──────────────────────────────────────────────────────────────┴──────────────────────────────────┘
```
Cards show the patient's initials and name, visit type, provider, wait time and flags (insurance to verify, balance
due, forms pending). Dragging a card to the next column performs the allowed transition. The card's menu holds the
rest.

### 5.2 Patient workspace
```
┌ Patient banner ─────────────────────────────────────────────────────────────────────────────────┐
│ (AV) Name · 47 F · MRN 000123 · ⚠ Penicillin, Latex · Insurance ✓ Active · PCP Dr A · Next: Thu  │
├ Summary │ Timeline │ Problems │ Medications │ Allergies │ Vitals │ Results │ Documents │ Care plans │
│ Billing │ Messages ─────────────────────────────────────────────────────────────────────────────┤
│ Summary: active problems · current meds · last vitals (sparklines) · care gaps · upcoming visits │
│                                                         right rail: open tasks, recent activity  │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

### 5.3 Visit workspace (the note)
```
┌ Patient banner (compact) ── Journey: Arrived ✓ Roomed ✓ With provider ● Checkout ○ ── [Sign ▾] ┐
├ Sections ─────┬ Note ────────────────────────────────────────────┬ Co-pilot ───────────────────┤
│ ✓ Chief compl.│ HPI  [dictate ●] …                                │ Transcript (live)            │
│ ✓ HPI         │ ROS  grid of systems with ±                       │ Suggested diagnoses (3)      │
│ ○ ROS         │ Exam                                              │  E11.9 · 0.82 · evidence ▸   │
│ ✓ Vitals      │ Assessment  chips of coded diagnoses              │  [Accept] [Edit] [Dismiss]   │
│ ○ Exam        │ Plan  orders basket · meds · follow-up            │ Citations · Undo stack       │
│ ○ Assessment  │                                                   │                              │
│ ○ Plan        ├ Orders basket: 2 labs · 1 imaging · 1 Rx ── [Review & place] ┤                   │
└───────────────┴──────────────────────────────────────────────────┴──────────────────────────────┘
```

### 5.4 Approval inbox (notes, addendums, reports)
```
┌ Filters: Awaiting me · Provider ▾ · Age ▾ ─┬ Preview ─────────────────────────────────────────────┐
│ ▸ Patient 1 · Visit 26 Oct · Dr A · 2d     │ rendered note, changes since last version highlighted │
│   Patient 2 · Visit 25 Oct · NP B · 3d ⚠   │                                                       │
│   …                                        │ [Approve  A]   [Reject with reason  R]   [Open  ↵]    │
└────────────────────────────────────────────┴───────────────────────────────────────────────────────┘
```

### 5.5 Schedule
A resource scheduler with providers as columns, day/week/month and list views, and a now-line.
- Drag to reschedule, resize to change length, with conflicts shown live.
- Availability is shaded and holidays are hatched.
- A side sheet holds booking and details; the waitlist drawer can be dragged onto open slots.

### 5.6 Admin and settings
- **Admin:** every master-data screen uses one CRUD pattern: a table, a side-sheet form and a details tab with
  history.
- **Settings:** grouped navigation with search; each settings page has its own URL.
- **Workflow:** the state-transition tables are edited as a **visual state diagram**, with a table view below for
  precision. Roles are attached to each transition.
- **Access:** the permission matrix is searchable and grouped by module. It has role columns, bulk toggles and a
  "compare roles" view.

---

## 6. Content style
- Write in sentence case, use plain verbs and the second person for instructions: "Check in", "Sign note",
  "Reject with reason".
- Clinical terms keep their standard abbreviations, with a tooltip on first use (HPI, ROS, CPT, ICD-10, RPM, EWS).
- Numbers carry units and dates use the clinic's locale. Relative times ("2 h ago") show the absolute time on
  hover.
- Errors say what happened and what to do next, and never show raw codes. A support reference is available under
  "Details".

## 7. Accessibility and responsive rules
- Every element follows its WAI-ARIA APG pattern (kit guarantee): focus is visible, there are skip links, and
  live regions announce queue changes. Tables keep their headers on phones by turning each row into a card.
- **Breakpoints:**
  - phone < 640;
  - tablet 640–1024, where clinical workspaces collapse the co-pilot into a sheet;
  - desktop 1024–1440;
  - wide > 1440, where the context drawer docks.
- Touch targets are at least 40px on tablet layouts, and every action has a keyboard path.

## 8. Pain points in the reference app and how SOLACE fixes them

Each row names a pain point found while exploring the reference app, links the module file that documents it, and
gives the SOLACE design decision that removes it. **P1–P8** are the principles in §1; "§4 Lists", "§4 Confirmation"
and so on are rows of the pattern table in §4; §10.x points to the extra wireframes below. Access-control defects are
listed once, in [access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes) (A1–A8), and are not
repeated here. Functional bugs that must not be rebuilt are in §9.

### 8.1 Navigation and shell
| Pain point | SOLACE fix |
|---|---|
| The top bar is a row of text-only links (8+ items, no icons); daily pages such as Specimens and Order notes hide in a hover-only "More" mega-menu with no search [01](modules/01-auth-shell.md) | A left sidebar with icon and label, grouped by job (§2.1, §2.2); every page is also one ⌘K away (P6). No hover-only menus |
| The optional vertical rail expands on hover over the content, can't be opened from the keyboard, hides its labels and crams four notification icons into one row [01](modules/01-auth-shell.md) | The rail opens on click or `[`, can be pinned and remembers its state per user; labels show as tooltips on focus; one Inbox bell replaces the icon cluster (§2.1, P3) |
| Five badge icons (faxes, labs, imaging, records, bell) with counts in the hundreds (639) and no triage [01](modules/01-auth-shell.md) [09](modules/09-clinical-ops.md) | One Inbox count of the items that need *me*, plus a separate danger count for critical results (P3, §10.1) |
| Pages with no menu entry, reachable only by URL or through a leftover drawer: Inventory, Consultants, Roles, visit-note statistics [12](modules/12-inventory.md) [10](modules/10-admin-org.md) [11](modules/11-settings-access.md) [02](modules/02-dashboards-reports.md) | No URL-only pages: every page sits in the sidebar map (§2.2) or the Admin index (§10.6), and in ⌘K for the users allowed to open it |
| Marketing inside a staff tool: the sign-in page carries marketing copy and made-up stats (on phones the form sits below a full screen of it; on laptops the card is taller than the window), `/patient/create` shows a marketing hero, and a marketing landing page has no way back [01](modules/01-auth-shell.md) [04](modules/04-patients.md) [12](modules/12-inventory.md) | No marketing in the staff app. Sign-in is one plain card that fits a 640 px-high screen; after it, every role lands on Today (P2) |
| Choosing a clinic: 57 clinics with no search, favourites or "last used"; Logout looks as strong as the primary action; the switcher shows "UTC+14" on every screen, doesn't say what will reload and switches over unsaved changes [01](modules/01-auth-shell.md) | A clinic `combobox` with recent and favourite clinics; single-clinic users skip the step. The switcher shows the zone only when it differs from the user's (§4 Time) and guards unsaved work with Save, Discard or Stay (P7) |
| `returnUrl` is ignored, so a link opened while signed out always ends on the home page [01](modules/01-auth-shell.md) | Links survive sign-in and clinic choice; every record and view has a URL (P6) |
| Two messaging systems: a floating dock that covers pagers, chart tables and the note's bottom-right corner, and a half-finished full page with debug controls [01](modules/01-auth-shell.md) [04](modules/04-patients.md) [05](modules/05-phr.md) [07](modules/07-soap-editor.md) | One team chat in the context drawer (§2.1) with a full-page mode; nothing floats over content |

### 8.2 Lists and tables
| Pain point | SOLACE fix |
|---|---|
| Clicking a row opens a context menu at the pointer instead of the record, and rows show no action affordance — the admin area's biggest discoverability defect [10](modules/10-admin-org.md) [11](modules/11-settings-access.md) [04](modules/04-patients.md) [06](modules/06-encounters-billing.md) | Row click or Enter opens the record in a side sheet or workspace; row actions sit in a kebab menu and as hover icons (§4 Lists, §4 Detail and editing) |
| Sorting misleads: patient columns other than name, and the transfer item column, sort only the visible page, and some show no arrow [04](modules/04-patients.md) [12](modules/12-inventory.md) | Every sort runs on the server over the whole result; a column with no arrow cannot be sorted |
| Filters exist in code but are hidden (staff role and status, device clinic, patient directory); no list has saved views or a column chooser; some screens have two search boxes with different meanings (encounters, services, approvals) [10](modules/10-admin-org.md) [04](modules/04-patients.md) [06](modules/06-encounters-billing.md) [08](modules/08-visit-note-workflow.md) | Filter chips, saved views and a column chooser on every `dataTable` (§4 Lists), with shipped views such as "Registration incomplete", "Inactive staff" and "My consults today". One filter per list (`/`); patient search lives in the top bar only |
| Very wide tables: 14 columns (patients), 15 (approvals, transition statistics), 20 (services), with patient identity repeated per row and Actions pushed off screen [04](modules/04-patients.md) [08](modules/08-visit-note-workflow.md) [02](modules/02-dashboards-reports.md) [06](modules/06-encounters-billing.md) | Role-based default column sets of 7–8 at most; one person cell (name, age and sex, MRN); sticky first column and sticky row actions |
| Worklists that grow forever with no search, date filter or sort (specimens, reports), or that open on "today", look empty and silently switch to "All" when a patient is picked (order notes, encounters) [09](modules/09-clinical-ops.md) [02](modules/02-dashboards-reports.md) [06](modules/06-encounters-billing.md) | Search, a date window and sort on every worklist. Empty states offer the next step ("No order notes today — show the last 7 days"); filters never change on their own (§4 Empty, loading and error) |
| No bulk actions on services, appointments or stock items; the header checkbox selects only the current page [06](modules/06-encounters-billing.md) [03](modules/03-scheduling.md) [12](modules/12-inventory.md) [04](modules/04-patients.md) | Row selection with bulk actions, "Select all 312 matching" and a per-item result when some fail (§4 Lists) |
| Export is missing (appointments, admin lists), hidden in a row menu (reports) or limited to one report type [03](modules/03-scheduling.md) [10](modules/10-admin-org.md) [02](modules/02-dashboards-reports.md) | CSV export on every list as a background job with a toast and a link (§4 Lists) |
| Row menus whose items appear and disappear by state with no reason (order notes), and menus that act on mouse-down, so a slip triggers an action (inbound fax) [09](modules/09-clinical-ops.md) | Unavailable actions stay visible, disabled, with the reason (P6); menu items act on click or Enter only |
| Thin list chrome: a count only on the active chip, stale after a no-match search ("All · 408" over an empty table), and pagers with no page numbers, first or last [08](modules/08-visit-note-workflow.md) [10](modules/10-admin-org.md) | Every view chip shows its own live count; the kit pager shows page numbers and "1–25 of 312" and remembers the page size per list |

### 8.3 Forms and validation
| Pain point | SOLACE fix |
|---|---|
| The placeholder doubles as the label, so messages read "Hub ABC is required." and "e.g. Independence Day is required."; fields show two labels; one label reads "Start Date **" [10](modules/10-admin-org.md) [03](modules/03-scheduling.md) [11](modules/11-settings-access.md) | One visible label per field; placeholders only show a format; every message is written for its field (§4 Validation, §6) |
| Inputs swallow keystrokes: name fields drop hyphens, apostrophes and accents ("Ab3-c" becomes "Abc") [04](modules/04-patients.md) [10](modules/10-admin-org.md) | Names accept any letters, spaces, hyphens and apostrophes. Fields never block typing; they validate on blur with a message |
| Hints contradict validators (the ZIP hint shows ZIP+4 but only 5 digits pass; the DEA and NPI hints differ from their rules), and required marks are not enforced (copay, chief complaint, inventory price ≥ 0 and quantity ≥ 1) [10](modules/10-admin-org.md) [06](modules/06-encounters-billing.md) [07](modules/07-soap-editor.md) [12](modules/12-inventory.md) | One rule per field type, shared by UI and API; the hint and the asterisk are generated from that rule |
| Some forms disable Submit while invalid; others accept the click and show a generic "Please fill all required fields." toast [10](modules/10-admin-org.md) [11](modules/11-settings-access.md) | Submit stays enabled; it focuses the first error and shows a summary that links to each field (§4 Validation) |
| Input is easy to lose: clicking the backdrop closes a form and drops its input, switching Settings tabs destroys unsaved input, and a failed save resets the whole form (department, state, city, clinic, role) [10](modules/10-admin-org.md) [11](modules/11-settings-access.md) | Side sheets ignore backdrop clicks while dirty and ask "Discard changes?" only when something changed; a failed save keeps the input and offers retry (P7, §4 Empty, loading and error) |
| Password rules are invisible on sign-in, forgot and reset; "special character" excludes `?`, `_` and `-`; there is no show/hide toggle or caps-lock hint [01](modules/01-auth-shell.md) | A live rule checklist under the field; any character that is not a letter or digit counts as special; show/hide toggle and caps-lock hint |
| Phone fields offer five countries, the sign-in phone field has no format or country at all, and the forgot-password button enables at 10 digits while validation accepts 6 [01](modules/01-auth-shell.md) [04](modules/04-patients.md) [10](modules/10-admin-org.md) | One phone field: the full country list defaulting to the clinic's country, format as you type, one length rule |
| Pickers that are not what they look like: the orderable picker is a button styled as a text box; 1000-row native selects print staff e-mails; admin pickers show names only, so namesakes can't be told apart [11](modules/11-settings-access.md) [12](modules/12-inventory.md) [10](modules/10-admin-org.md) | Every picker is a server `combobox` (§4 Search) with a secondary line (role and clinic; DOB and MRN), scoped by its parent (a ZIP fills city and state) |
| Read-only values look editable but disabled, some even marked "*" (hub preview fields, the locked clinic name and address), with no reason given [10](modules/10-admin-org.md) | Read-only values render as text with a lock icon and the reason ("Locked after the first claim — request a change") (P6) |
| One long undifferentiated scroll for 20+ fields, with integration ids mixed into contact details (clinic, employee) [10](modules/10-admin-org.md) | Sectioned forms with a section index and a sticky save bar; integration ids in their own section |

### 8.4 Workflow and status changes
| Pain point | SOLACE fix |
|---|---|
| The service state pill hides the next step: users open a menu to find transitions, and unconfirmed ones (Mark in progress, Convert to cash) sit beside destructive ones [06](modules/06-encounters-billing.md) | A status pill with a caret lists only the allowed transitions, each with its guard (§4 State changes); the row shows one next-best action (P4); destructive transitions sit apart and are confirmed (P7) |
| No journey on the visit: check-in, rooming, consult and checkout times exist only as dashboard aggregates [06](modules/06-encounters-billing.md) | The journey bar on every visit (P4) with time and actor per step; the same events feed Insights |
| Transition logs record no actor, take free-text reasons and mix appointments and services in one row [11](modules/11-settings-access.md) | Each transition stores actor, time, a reason code with an optional note, and the record; every record has a History tab |
| Allowed transitions are invisible to admins and arrive per user at sign-in ([access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes) A5) [11](modules/11-settings-access.md) | Transition tables are edited as a diagram with a table view (§5.6) |
| Read-only depends on how a note was opened (Consult vs View); every read-only open pops "State changes are disabled in readonly mode."; the "Read-only" pill doesn't say why [07](modules/07-soap-editor.md) [08](modules/08-visit-note-workflow.md) | Edit rights come from role, state and ownership only. A quiet banner says why and what to do: "Read-only — you are not this note's provider. Request an addendum" (P6, §4 Feedback) |
| Risk is signalled the wrong way round: "Close encounter" (irreversible) sits next to "Generate claim", while hiding an encounter warns "cannot be undone" although Unhide exists [06](modules/06-encounters-billing.md) | Irreversible actions live in the overflow menu with a summary step (P7); reversible ones get 10 s undo instead of a warning (§4 Confirmation) |
| The cancel dialog's "Close" and "Cancel appointment" are easy to confuse, and it doesn't say whether the patient will be told [03](modules/03-scheduling.md) | Buttons read "Keep appointment" and "Cancel appointment"; a "Notify the patient" choice shows the channel (§6) |

### 8.5 Clinical documentation (visit note)
| Pain point | SOLACE fix |
|---|---|
| A note can't be bookmarked, shared or reloaded: its id is never in the URL, so a reload throws the user out [07](modules/07-soap-editor.md) [08](modules/08-visit-note-workflow.md) | The visit workspace lives at `/visits/:id/note`; a reload returns to the same section and scroll position (§4 Detail and editing) |
| The header packs 8 vitals chips, 4–6 buttons and 3 badges (about 15 controls); useful actions hide in a hover row; the finalize/sign button has seven label variants [07](modules/07-soap-editor.md) [08](modules/08-visit-note-workflow.md) | A compact banner, the journey and one primary action whose label is fixed per state ("Finalize plan", "Sign"); everything else in "More" (§5.3) |
| Autosave is silent: no indicator, a 3 s debounce can drop the last keystrokes on a quick tab switch, and failures show only as toasts [07](modules/07-soap-editor.md) | A "Saved · 10:42" indicator, flush on blur and on section change, an offline queue and a conflict notice (§4 Autosave) |
| Three navigation levels (tabs, chips, A&P sub-tabs); "View all" means one long scroll; Subjective is 14 stacked cards with hover-lift animations; nurse and provider fill different fields for one slot ("Patient summary" vs "Chief complaint"); panel widths are forgotten [07](modules/07-soap-editor.md) | One section rail with completion ticks (§5.3); flat, collapsible sections; one chief complaint field that shows who wrote it; panel widths remembered per user |
| Assessment and plan exist in three overlapping views, and Immediate actions, Education and Follow-up appear only on the Plan sub-tab, so a provider working in A&P never sees them [07](modules/07-soap-editor.md) | One Assessment & Plan section: each diagnosis with its orders, then a general plan block (education, follow-up) on the same page |
| ROS: "Set all to normal" opens a dialog that says "Denied"; Normal/Abnormal per system vs Reported/Denied per item; 63 tri-state checkboxes with no keys, and the indeterminate state looks unchecked. Exam normals are hard-coded strings, and changing the HPI layout means "Clear and switch" [07](modules/07-soap-editor.md) | A ROS grid with a +/−/blank control per item, keys `+` `-` `0` and one "All other systems negative". Exam templates are catalog data per clinic and specialty. Changing the HPI layout keeps the content, with undo |
| Medication cards carry 22 fields (5 system-owned, shown as disabled selects), up to 10 coloured header pills and three different "sync" actions; safety, coding and e-Rx states compete on the name; allergy coding takes two nested dialogs [07](modules/07-soap-editor.md) | A medication row with 4–5 key fields and a details sheet; one "Sync with e-Rx" action; safety, coding and e-Rx status each get a column; allergy codes are picked in one side sheet |
| Orders: labs must be "Readied" (mapped to an orderable in a second dialog) before collection, with "Not ready yet" as the only cue; referrals have no ready step; common lab orders add and remove on click with no undo [07](modules/07-soap-editor.md) | The orders basket checks the mapping when an order is added and flags it inline with a Fix; "Review & place" covers every order type (§5.3); quick-pick changes apply with undo |
| Finalize gates appear one at a time (fix, retry, next gate) as long text dialogs; the ICD-10 dialog lists problems with no fix action; the row and finalize code checks can disagree; the billing (ICD-10) gate blocks clinical finalization; "Finalizing…" runs on a fixed timer [08](modules/08-visit-note-workflow.md) [07](modules/07-soap-editor.md) | One pre-flight checklist with every blocker and warning and a Fix link each (§10.8), fed by one validation service; coding issues warn at sign and block only the claim (P4, P7) |
| Chart sync is spread over 16 per-section Import and Export buttons plus an "Export master data" dialog, and an import dialog pops up unasked over signed notes [07](modules/07-soap-editor.md) | One "Chart updates" step before signing: what this note adds to or changes in the chart (medications, allergies, problems), accepted per item; signed notes open in read view |
| The preview duplicates the whole form and mixes coding and "Generate citations" into its tab bar; signed notes show two heavy PDF viewers side by side and still offer "Regenerate" [07](modules/07-soap-editor.md) | The preview is the read view of the same note; coding gets its own co-pilot tab; signed notes show one document viewer and no regenerate (an addendum instead) |
| Addendums take no reason, their history diff uses internal field names ("TIMING PERIOD UNIT"), and there is no before/after view [08](modules/08-visit-note-workflow.md) | Starting an addendum asks for a reason; history shows a side-by-side rendered diff with clinical labels |

### 8.6 AI features
| Pain point | SOLACE fix |
|---|---|
| The AI progress modal is invented: time-based progress and status lines such as "Checking insurance coverage" whatever the server is doing, while it blocks the editor for minutes [07](modules/07-soap-editor.md) | Real job phases (Queued, Model running, Saving) in the co-pilot panel; the note stays usable and the job can be cancelled (P5) |
| AI work starts implicitly: opening a tab starts jobs (investigation pathway, well-visit E/M selection, spell-check), and the forward button runs long jobs whose meaning changes with the state (generate S/O, generate plan, finalize); Back can rewrite the stored state [07](modules/07-soap-editor.md) | Viewing and navigating never start AI work or write; "Generate draft", "Finalize plan" and "Sign" are separate, labelled actions (P4, P5) |
| In pre-consult every utterance triggers a full-note rewrite, so the form changes under the user with no diff or undo [07](modules/07-soap-editor.md) | AI proposals queue in the co-pilot as suggestions with a diff; nothing changes the note until Accept; an undo stack covers every accepted change (P5) |
| Draft review spreads keep/clear ticks over many small pills; unticked items are deleted for good on save; the button says "Finalize plan" even for S/O drafts; controlled-drug warnings show only on "Keep all" [07](modules/07-soap-editor.md) | A suggestion list with Accept, Edit or Dismiss per item and "Accept all (n)"; dismissed items stay recoverable until sign; warnings sit on each item; the button names the draft (P5) |
| AI settings reset silently (model per section, toggles per session); "Reasoning" means different things per step; model tiers are unexplained; nothing says which model wrote what [07](modules/07-soap-editor.md) | AI preferences persist per user with plain descriptions; every AI output carries "AI-generated · model · time" wherever it lands (P5) |
| Two transcriber versions plus an "enhanced" wrapper; vendor names on screen; a beep and a full-red overlay mid-consult; no speaker labels; confidence colours with no legend [07](modules/07-soap-editor.md) | One dictation control with calm states (Listening, Paused, Reconnecting), a speaker-labelled transcript and a confidence legend (P5, §3.3) |
| The consult step has three "Visit mode" toggles for one mode, status as tiny dots and key rules hidden in long tooltips; AI help elsewhere arrives three ways (quiet checks after 5 s, blocking dialogs, a 1200 px reconciliation dialog) with no single place or history [07](modules/07-soap-editor.md) | One co-pilot panel with tabs (Transcript, Suggestions, Citations) holds every AI output with evidence, confidence and Accept, Edit or Dismiss; one mode switch; rules as inline help (P5, §5.3) |
| E/M coding uses two hard-coded fee tables with different amounts and time bands; the reasoning arrives as HTML and embeds the patient's name; there is no manual override [07](modules/07-soap-editor.md) | One E/M rule set from the catalog; the suggestion shows its evidence; manual override with a reason |
| Opaque outputs: the investigation pathway takes minutes, and its nodes are unexplained, do nothing on click and can't be edited; the "visit score" is a branded percentage with a hidden formula [07](modules/07-soap-editor.md) | The pathway is generated on request, with each node linked to its evidence and editable; a documentation checklist (done, partial, missing) replaces the score |

### 8.7 Scheduling
| Pain point | SOLACE fix |
|---|---|
| The calendar surprises: "Today" switches to Day view, and free slots appear only after a service is picked, with nothing explaining the empty grid [03](modules/03-scheduling.md) | Today moves the date and keeps the view; availability is always shaded, and an empty grid says "Pick a service to see bookable slots" (§5.5, §4 Empty, loading and error) |
| Appointment cards can't be acted on by touch; on desktop the hover card says "Click to view" but a click closes it; Intake form and PHR open new tabs; the pencil edits details only [03](modules/03-scheduling.md) | Click, tap or Enter opens the appointment side sheet with every action; the patient opens in the workspace in the same tab (§5.5, P1) |
| Grid geometry: "Select all" puts 79 provider chips above the grid and pushes it below the fold; many providers make columns unusably narrow; only the first 100 providers load; hours are fixed at 8 AM–11 PM even for a 4-hour day [03](modules/03-scheduling.md) | Providers picked in a `combobox` with saved groups; columns keep a minimum width and scroll under a sticky time column; server paging; visible hours fit availability, with "Show full day" |
| "No-show" mixes recorded no-shows with past appointments that were never checked in [03](modules/03-scheduling.md) | Two states: "No-show" (recorded by the front desk in one click) and "Not checked in" (derived) |
| The booking drawer defaults payment to Insurance for uninsured patients, offers holiday slots the calendar hides, and creates patients inline with no duplicate check and a fixed temporary password [03](modules/03-scheduling.md) | Payment defaults from coverage; one slot engine serves calendar and booking; inline registration runs the duplicate check and sends an activation link |
| Availability: End date defaults to Start date (a silent one-day rule); a weekly pattern needs 5–7 rules; multi-week rules show as day blocks that hide their range; no overlap warning; one provider at a time [03](modules/03-scheduling.md) | A weekly template editor (days × hours in one rule), "Repeats until" defaulting to no end date, overlap warnings and a multi-provider view |
| Clinic holidays sit deep in super-admin settings although they change the front desk's day [03](modules/03-scheduling.md) | Holidays live in Schedule › Availability for clinic admins and show hatched on the calendar (§5.5) |
| Appointment notes can't be edited or deleted, the author is set by the browser, and every staff member sees every note [03](modules/03-scheduling.md) | The server stamps the author; a short edit window; visibility set per note (all staff or clinical only) |
| The waitlist has data but no control to add to it [03](modules/03-scheduling.md) | A waitlist drawer whose entries drag onto open slots (§5.5) |

### 8.8 Patients and registration
| Pain point | SOLACE fix |
|---|---|
| Opening a patient takes two clicks and opens a new tab with a "Patient form for user: …" toast; rows show no hover hint; the front desk's main worklist, incomplete registrations, has no filter [04](modules/04-patients.md) | Row click opens the Patient Workspace in the same tab and `P` opens the quick view (§2.1, P1); a "Registration incomplete" view with its count on the front-desk Today (§2.3) |
| "Existing patient" search needs name and phone together, can't use MRN, DOB or part of a phone number, fails silently and duplicates the directory [04](modules/04-patients.md) | One global patient search over name, DOB, MRN and phone, with partial matches (§2.1) |
| The wizard looks linear but never blocks, so errors appear only at Submit, in a summary with machine labels ("Rel Do B"); invalid step titles turn blurred grey; create mode has no URL; a draft without DOB silently counts as "quick register" elsewhere [04](modules/04-patients.md) | Next validates the step; steps show error badges; the review step lists issues in plain words linking to the fields; each step has a URL (§10.4). "Quick registration" is an explicit status with a minimum set and a "Complete registration" task |
| No duplicate warning while typing name and DOB; the duplicate error lists no candidates and can't open the existing record [04](modules/04-patients.md) | A live "Possible duplicates" panel with masked identifiers and "Open existing" or "Not the same person" (§10.4) |
| Consent: staff tick the acknowledgement for the patient; there is no signature pad, no consent types or versions, and Submit demands an uploaded file [04](modules/04-patients.md) | A consent step per consent type and version, signed by the patient on the tablet or uploaded; signer, time and version are recorded |
| No address autocomplete or validation; lookup lists contain test data [04](modules/04-patients.md) | Address autocomplete; the ZIP fills city and state; curated lookups with no test values in production |
| The payer field looks like a search but doesn't filter and clears a near-match on blur; the member-ID minimum hides in an icon tooltip; vendor codes ("EB*1 Active") leak; nothing says why eligibility didn't run [04](modules/04-patients.md) | A payer `combobox`; eligibility in plain words ("Active · copay $25 · deductible $300 of $1,000 met"); a "Needs: member ID" chip names what is missing (P6) |
| Merge says "Left" and "Right", shows no side-by-side comparison or MRNs, gets no suggested pairs, and can't be undone or audited [04](modules/04-patients.md) | Merge duplicates: suggested pairs, survivor and duplicate side by side with a per-field pick, a summary step (P7), an audit entry, and the duplicate archived rather than deleted (§10.10) |
| The patient card omits age, sex, allergies, alerts, language, guardian and balance; insurance chips show presence, not eligibility [04](modules/04-patients.md) | The patient banner (§5.2) carries all of these, with eligibility status |

### 8.9 Chart
| Pain point | SOLACE fix |
|---|---|
| 11 section pills wrap to two lines on narrow screens and mix naming styles ("ICD-10 List", "Meds and Allergies"); an inner scroll area with a hidden scrollbar hides that content continues [05](modules/05-phr.md) | Workspace tabs with plain names (Problems, Medications, Allergies…) that overflow into "More" (§5.2); the page scrolls as a whole, with visible scrollbars |
| Summary counts disagree with the lists: "Active problems" counts visit diagnoses (32) while the problem list holds 6, and one drug counts twice across visits [05](modules/05-phr.md) | Summary counts come from the master lists; mentions in visits appear as history under each entry |
| The banner lacks insurance, provider, code status and language; the allergy chip shows one item; there is no "No known allergies" state; code status hides in Care directives as one value with no history [05](modules/05-phr.md) | The banner shows every allergy (+n), "No known allergies" explicitly, code status, language and insurance (§5.2); directives keep their history |
| Vitals tiles show "—" although trend data exists, sparklines are squashed, and remote (RPM) vitals live apart from clinic vitals [05](modules/05-phr.md) | One Vitals view merging clinic and remote readings with a source tag; sparklines keep their aspect ratio |
| Problems can be added only from a visit note; "Problem list", "Differential" and "ICD-10 List" name overlapping things; there is no onset, resolved date or chronic flag; medical, surgical and family history are free text [05](modules/05-phr.md) | A Problems tab with add and edit (onset, resolved, chronic or acute), linked to the notes that touched each problem; coded history entries with a free-text fallback; family history with relation, onset age and deceased flag |
| Vaccinations lack lot, manufacturer, site, route, dose number, expiry, VIS date and administering clinician; orders and the record are two unrelated lists on one tab [05](modules/05-phr.md) | An immunization record with every administration field; each order links to its administration |
| Two near-duplicate RPM sections with different tables; ranges show "? - ?"; implausible values (diastolic 8989) display unflagged [05](modules/05-phr.md) | One remote-readings view; plausibility checks flag impossible values, and unset ranges read "No range set" (P7) |
| The orders card shows only 8 orders with no paging, and "Ordered by" is often "—"; the history dialog stacks heavy expansion panels with no filter [05](modules/05-phr.md) | Results and Timeline tabs with paging, filters and "External" as a named source |
| Exporting patient records has no preview, no section or date filter, no "include inactive" option and no reason for a PHI export [05](modules/05-phr.md) | An export sheet with sections, date range and preview, and a required reason that is audited (P7) |

### 8.10 Billing and payments
| Pain point | SOLACE fix |
|---|---|
| The encounter dialog is one long scroll with four stacked sections and three tables; payer-bucket arithmetic sits in two dense five-column strips; online and manual payments are separate lists with different columns [06](modules/06-encounters-billing.md) | Visit › Billing tab: one ledger (charges, adjustments, payments) and a balance card (patient owes, insurance expected, paid) (§10.9) |
| Claim generation is a read-only review with no checks (missing DOB, ICD-10, payer IDs); tertiary insurance is invisible; afterwards nothing shows the claim [06](modules/06-encounters-billing.md) | "Check claim" runs every rule and links each failure to its fix; all coverage levels show (§10.9) |
| No claim lifecycle beyond "generated": no submitted, accepted, rejected, paid or denied, and no resubmission [06](modules/06-encounters-billing.md) | Claim status on the visit with a timeline (generated, submitted, accepted or rejected, paid or denied) and resubmit |
| Service lines: the copay asterisk isn't enforced; quantity can never change; price is never editable, even for self-pay; three separate refresh icons each need a confirmation; two toggles look identical [06](modules/06-encounters-billing.md) | A charge-line editor with quantity and a price override (permission and reason); one refresh; distinct controls for payment mode and visit mode |
| Lists hide money: no balance, total or provider columns and no sign of unpaid balances or pending payments [06](modules/06-encounters-billing.md) | A balance column and a "Balance due" flag on lists and on the front-desk Today (§5.1) |
| CPT pricing saves silently on blur, so accidental edits become permanent with no undo or history; there is no search, no CPT description and no CSV import or export [11](modules/11-settings-access.md) | Grid edits are staged behind a "Save 3 changes" bar with undo; change history; code search with descriptions; CSV import and export |
| The payment history report opens a 1600 px dialog with no export or print, and "Generate report" is the only refresh [04](modules/04-patients.md) | A Billing tab in the patient workspace with a date filter and export (CSV, PDF) |
| Payment charts: "$" is hard-coded, percentages show 3 decimals, and the payment-type pie uses different colours from the tiles for the same category [02](modules/02-dashboards-reports.md) | Currency and locale come from the clinic; one category palette across charts and tiles; fixed number formats per measure |

### 8.11 Approvals and signing
| Pain point | SOLACE fix |
|---|---|
| The approval inbox has no preview, so reviewing means leaving the list for each note; its link passes a section hint the editor ignores [08](modules/08-visit-note-workflow.md) | A split view with the rendered note and the changes since the last version (§5.4) |
| Approving from the list without reading takes one click and a confirm; there is no reject or return with a reason [08](modules/08-visit-note-workflow.md) | Approve from the preview; "Reject with reason" returns the note to its provider as an Inbox task (§5.4) |
| No age or SLA, no provider or date filter, no coding warnings, 15 columns, the note's state hidden, success shown as a modal; cancelled signed notes stay in the queue [08](modules/08-visit-note-workflow.md) | Aging chips (2d, 3d ⚠), provider and age filters, inline coding warnings and a toast on success; the queue holds only notes awaiting approval |
| Unsigned notes are buried in a generic "Completed" list with no sign action, no age and no provider column for supervisors; "Completed" leaves out closed notes [08](modules/08-visit-note-workflow.md) | "Notes to sign", with age, on the provider's Today; the Notes list has clear states (In progress, To sign, To approve, Closed) |
| Signing is one unconfirmed, unattested click beside navigation buttons in a crowded header; a signature appears to survive later edits *(inferred)* [08](modules/08-visit-note-workflow.md) | Sign opens a summary step with the checklist, attestation text and re-authentication by PIN or passkey (P7, §10.8); any later edit clears the signature: "Changed since signed — sign again" |
| Closing leaves no record: ✕ asks for confirmation in one place and not in another, and nothing shows who signed and approved beyond a banner [08](modules/08-visit-note-workflow.md) | A "Signed · Approved · Closed" banner with names and times; one close behaviour; a History tab lists sign, re-sign, approve and addendums |
| Addendums: no "who is blocking", no way to release a stale one (88 were in progress), rows read like duplicates, and "Saved / Cancelled" lumps two outcomes [08](modules/08-visit-note-workflow.md) | Addendum requests in the Inbox with owner and age; admins can release a stale lock; the outcomes are listed separately |
| The signing-bottleneck view shows raw state names ("Consult Edit Soap") with no bars and no rule; the provider KPI dialog contradicts its own card; counts don't link [02](modules/02-dashboards-reports.md) | Stages with display names and bars, the bottleneck rule explained, the same scope in card and dialog, and every count linked to its notes (P3) |
| Sending a note to the patient: the e-mail address can't be corrected, there is no preview or template, and the status shows only after reopening [08](modules/08-visit-note-workflow.md) | A send sheet with an editable recipient (offering to update the chart), preview, template and live delivery status (P7) |

### 8.12 Clinical operations (specimens, faxes, letters, RPM, stock room)
| Pain point | SOLACE fix |
|---|---|
| The specimens worklist has no search by patient or accession, no date filter, no sort and no KPIs; its actions are text buttons crammed into a 170 px column; Reject looks like Edit; Mark received has no undo [09](modules/09-clinical-ops.md) | A specimen board by stage with KPI tiles, search and a date window; one next action per stage; Reject in the menu with a reason (P7); Mark received with undo (§10.3) |
| Collecting specimens happens in a 1280 px modal with drag-and-drop and nested dialogs, with no label printing, barcode, collector, volume or container; drag is mouse-only [09](modules/09-clinical-ops.md) | A collect sheet: tick the tests, tubes grouped by container, print labels, scan to confirm, with a keyboard path (§10.3) |
| The ad-hoc readings page has no header, breadcrumb or patient banner, and its pulsing "READY ALL" is the loudest thing on screen [09](modules/09-clinical-ops.md) | It opens inside the Patient Workspace under the banner; bulk actions sit in the toolbar and never pulse |
| Inbound fax: list and review swap with no URL change (Back leaves the page); no paging past 50 rows; a confidence % that repeats its pill; junk can only be archived with a typed reason [09](modules/09-clinical-ops.md) | Faxes are Inbox items, each with a URL; the preview shows the suggested patient with the evidence for the match and one confidence display; "Not clinical" dismisses with undo (§10.1) |
| Letters: no type or status (draft, signed, e-mailed) in the list, no URL per letter, "work note" in the data but "official letter" on screen; type and provider can't change after creation; signing doesn't lock editing; the PDF regenerates on view [09](modules/09-clinical-ops.md) | A letters list with type and status columns and a URL each; one name with types; type and provider editable until signing, which locks the letter and stores its PDF |
| The RPM dashboard: 10 dense columns with three badge systems, actions hidden in a context menu, history in five separate modal tables, L1 and L2 tiers told apart only by shade, and chart and vitals opening in new tabs [09](modules/09-clinical-ops.md) | An RPM queue with risk score and tier chip (number and word), row actions in view, and one patient timeline in the quick-view drawer |
| Inventory is hidden (no desktop entry), shows a permanent red banner even to super admins and never says which hubs or clinics are in scope [12](modules/12-inventory.md) | Inventory in the sidebar for the roles that have it, with a neutral scope chip ("Scope: Hub North · 3 clinics") |
| One generic transfer form covers six intents (issue, return, receive, consume, write off, donate) [12](modules/12-inventory.md) | Task-specific actions (Receive, Issue, Return, Consume, Write off), each with its own short form |
| No lot, expiry, supplier, received date, unit, pack size or reorder level; the overview has no low-stock, expiry or recent-movement view, and its tiles don't link [12](modules/12-inventory.md) | An item master with unit, pack size and par level; receiving records lot, expiry and supplier; overview tiles (low stock, expiring, recent moves) open filtered lists |
| Transfer details show the parent as a raw id; the custody tree overflows sideways and shows developer error text; user inventory has no drill-down, search or location view [12](modules/12-inventory.md) | A vertical custody timeline with links; a per-holder drill-down and a location view |

### 8.13 Administration and settings
| Pain point | SOLACE fix |
|---|---|
| Settings is a flat list of 27 items with one shared icon, no groups and no search; labels differ from permission names; the active tab isn't in the URL (a refresh returns to the first tab); a user with Settings access but no tab sees an empty page [11](modules/11-settings-access.md) | A settings shell with groups, search and a URL per page (§5.6, §10.6); users with nothing to manage see no Settings entry |
| Test tools live in production settings: Fax testing is visible to front desk, nurses and providers, Developer tools to every role on dev builds, and dead panels remain in the shell [11](modules/11-settings-access.md) [03](modules/03-scheduling.md) | A separate Developer area, permission-gated and absent from production builds; seed data comes from scripts, not screens |
| Roles and user permissions: raw codes, an edit box that opens empty, junk and editable system roles ([access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes) A2–A4); no expiring grants, history view or "who has this permission" lookup [11](modules/11-settings-access.md) | The permission matrix editor (§5.6, §10.5); a per-user access page with expiring grants, history and a reverse lookup |
| Admin details dialogs repeat the list, offer no Edit, and their counts and clinic cards aren't links [10](modules/10-admin-org.md) | One CRUD pattern: table, side sheet, details tab with history; counts link to filtered lists (§5.6) |
| Clinics: a truncated-UUID column, no active status, no timezone column, a timezone that is optional although scheduling depends on it, and name and address locked with no explanation [10](modules/10-admin-org.md) | Timezone required (suggested from the address) and shown; a status column; locked fields say why and offer "Request a change" |
| Insurances: the subtitle promises a payer-ID field that doesn't exist; "Last synced" is worked out from the visible page; sync shows no progress or result; no filters; no usage count [10](modules/10-admin-org.md) | Sync as a background job with progress and a result (added, updated, missing); last sync from the server; filters; "Used by n patients" |
| Staff: the name column can't be sorted, status shows only to super admins, only the first license shows, and there is no specialty; creating a user asks for gender, DOB, emergency contact and a typed password while promising an invitation, and the new user isn't selected on return [10](modules/10-admin-org.md) | A staff directory with role, status and type filters, a licenses list with expiry warnings, and specialty (consultants become a staff type). Inviting takes name, e-mail, role and clinics; the person sets their own password |
| States and cities are free text with duplicates and junk (31k cities with a name only, no state, ZIP or county); nothing in admin can be deleted or archived [10](modules/10-admin-org.md) | Reference data loaded from a standard source, read-only with deactivate; every admin record can be archived after a usage check, with undo |
| Catalog hygiene: duplicate service names, raw enum values, a "test service" toggle hidden in a menu, no archive; CPT codes with no format check, uniqueness, status or "used in"; external providers with no NPI lookup, fax number or duplicate check [11](modules/11-settings-access.md) | Catalog forms check format and uniqueness, show "used in" and support archive; an NPI registry lookup fills external providers, fax number included |
| Lab catalog upkeep: no "missing lab code" filter; free-text lab names; custom lab requests that can't be rejected, edited or merged; results edited in a 13-column grid inside a drawer; a requisition canvas that saves every drag with no undo [11](modules/11-settings-access.md) | A saved view "Missing lab code"; lab codes picked from the lab's compendium; custom requests approved, merged or rejected; results edited in a nested sheet; canvas changes staged with undo |
| System pages: health has no history, last incident, owner or grouping, and its "Network" check calls a public third-party site; payment devices have no pairing test or health; notification deliveries is a 16–17-column table of raw keys titled "V2", with a native confirm, no date filter and no link to the notification or patient [11](modules/11-settings-access.md) [10](modules/10-admin-org.md) [01](modules/01-auth-shell.md) | A health page grouped by core, AI and integrations, with 30-day history, owners, checks against SOLACE's own services and payment terminals ("Test connection", last seen); a deliveries page with plain columns, a date filter, links to the source and Retry |

### 8.14 Insights (dashboards and reports)
| Pain point | SOLACE fix |
|---|---|
| Dashboards show no "last updated", refresh or export; period and tab aren't in the URL; every fetch (about 60 s each on the explored server) puts up a full-screen overlay that disables the period buttons and hides the previous numbers [02](modules/02-dashboards-reports.md) | Pre-computed aggregates with an as-of time, refresh and export per card; period and tab in the URL; per-card skeletons on first load, then the old values stay visible, dimmed, while refreshing (§4 Empty, loading and error) |
| The period picker uses week-of-month ranges (1–7, 8–14 … 29–31, so "W5" holds 1–3 days), has no Today, This week, custom range or comparison, and has 24 px arrows; Reports uses Sunday–Saturday weeks and en-GB dates [02](modules/02-dashboards-reports.md) | One period picker for the product: presets, a custom range, weeks that begin on the clinic's week start, a compare toggle and 40 px targets |
| "On pace" is a plain % of target, not adjusted for elapsed time; there is no comparison; targets can't be seen or edited [02](modules/02-dashboards-reports.md) | A pace line ("expected by today"), a previous-period comparison, and targets edited in Admin › Targets and thresholds |
| Numbers are dead ends: KPI counts, chart bars, tiles and the no-show list's patient names don't link [02](modules/02-dashboards-reports.md) [12](modules/12-inventory.md) | Every number, bar and tile opens the filtered list or record; patient rows offer Call and Message (P3) |
| No-show tracking mixes all patients with flagged ones, forgets its threshold and shows a warning toast on every load [02](modules/02-dashboards-reports.md) | A "Flagged" view with a saved threshold and no toast |
| The visit-time chart: unreadable labels at month scale, no sort, no threshold line, a misdrawn axis above 80 notes, and one outlier that flattens every other bar [02](modules/02-dashboards-reports.md) | Sortable bars, a threshold line, outliers capped with a marker, readable labels and keyboard access |
| AI usage: the partial current period isn't hatched (it reads as a drop), deltas vanish when the previous window is empty, the measure label changes per workflow, decimals vary, model ids are raw, and the page has its own fonts and palette [02](modules/02-dashboards-reports.md) | Hatched partial periods, a "No previous data" note, fixed labels and number formats, model display names and the product's design system — keeping the page's plain-language explanations, which work well |
| Reports: no filter by type, period or author; server-built names; no regenerate or delete; download hidden in a row menu; a page overlay while generating; Excel for one type only [02](modules/02-dashboards-reports.md) | A report jobs list with filters, readable names, a visible Download, background generation with a toast, and CSV and Excel for every report |
| Visit-note state statistics: 15 timestamp columns, no durations, a route no menu reaches, a record count that counts transitions, and the same table again in Settings [02](modules/02-dashboards-reports.md) [08](modules/08-visit-note-workflow.md) [11](modules/11-settings-access.md) | Cycle-time analytics (median time per stage, a funnel) plus a per-note timeline in the note's History tab |
| Audit logs: two layers of jargon (trace vs log, verbose levels 1–3), a 566-item action list with no search, the detail panel far below the table, the app's own background reads flooding the default view, and two time zones on one screen [02](modules/02-dashboards-reports.md) | An audit trail of human actions by default, searchable filters, details in a side sheet beside the row, and clinic time throughout |

### 8.15 Consistency and visual language
| Pain point | SOLACE fix |
|---|---|
| One status, many words: the calendar says "CHECKED-IN" where the list says "New Appointment"; "BREAK" vs "Broken"; "In transit" amber on one page and blue on others; bare enums next to coloured pills; 180 px pills that dominate rows [03](modules/03-scheduling.md) [12](modules/12-inventory.md) [06](modules/06-encounters-billing.md) | One status vocabulary and tone table for every module, shown as compact pills, dots or text (§3.3) |
| Internal names leak: PROVIDER_MD and MEDICAL/NON_MEDICAL in forms, module codes raw in one place and humanised in another, "PastEpisodes", vendor names in tooltips and toasts [10](modules/10-admin-org.md) [11](modules/11-settings-access.md) [02](modules/02-dashboards-reports.md) [07](modules/07-soap-editor.md) | Display names for every enum, state and field; vendor names never appear on screen (§6) |
| One word, two meanings: "Services" (work queue and catalog), "Encounters" (visits and legacy call logs), "Visit type" (in person or telehealth, but also first visit or follow-up), "Resume" (different per row), "Reviewed" (deletes) [01](modules/01-auth-shell.md) [06](modules/06-encounters-billing.md) [03](modules/03-scheduling.md) | A glossary with one word per concept: Visits, Service catalog, Visit mode vs Visit type, Continue, Done (§6) |
| Case and wording drift: "Medication Pending Review" next to "MEDICATION PENDING REVIEW", "ACCESS DASHBOARD", "Cpt Code" vs "CPT Codes", a card whose title ends in "Card", "deparment" [01](modules/01-auth-shell.md) [11](modules/11-settings-access.md) [02](modules/02-dashboards-reports.md) [10](modules/10-admin-org.md) | Sentence case everywhere and a content lint over UI strings (§6) |
| Three confirm styles plus the browser's native `confirm()` (deliveries, payment cancel, inventory deletes) [09](modules/09-clinical-ops.md) [01](modules/01-auth-shell.md) [06](modules/06-encounters-billing.md) [12](modules/12-inventory.md) | One confirmation pattern (§4 Confirmation) |
| Emoji used as icons (a box, a bin, a party popper) and inside messages, and one identical icon for all 27 settings items [12](modules/12-inventory.md) [06](modules/06-encounters-billing.md) [11](modules/11-settings-access.md) | lucide icons only (§3.2); empty states use the `emptyState` element |
| Pages from different eras: the consultants page's old chrome, the AI usage sub-app's mono fonts and palette, forgot-password styled unlike sign-in, title styles that vary per form, a dark band behind every page title, hover-lift animations and gradients on cards [10](modules/10-admin-org.md) [02](modules/02-dashboards-reports.md) [01](modules/01-auth-shell.md) [07](modules/07-soap-editor.md) | One shell and page header; no colour bands behind titles; flat cards, with motion only on overlays (§3.2) |
| Red for normal things: the closed-note banner, revenue figures, the toast after removing a lab order [08](modules/08-visit-note-workflow.md) [02](modules/02-dashboards-reports.md) [07](modules/07-soap-editor.md) | The danger tone only for errors, critical values and destructive actions (§3.3) |
| Dates and times mix browser and clinic zones and formats on one screen: two different "todays" on Encounters; inventory dates half in clinic time and half in browser time, in two formats [06](modules/06-encounters-billing.md) [12](modules/12-inventory.md) | Clinic timezone everywhere, with the zone shown when it differs (§4 Time); one date format per locale (§6) |

### 8.16 Accessibility and keyboard
| Pain point | SOLACE fix |
|---|---|
| Colour carries meaning alone: patient status as colour and icon only, RPM tiers told apart by shade, confidence colours and presence dots with no legend [04](modules/04-patients.md) [09](modules/09-clinical-ops.md) [07](modules/07-soap-editor.md) [01](modules/01-auth-shell.md) | Every status pairs colour with a word and an icon (§3.1); a legend wherever colour encodes data |
| Charts are mouse-only: no focus on bars and nothing announced to screen readers [02](modules/02-dashboards-reports.md) | Charts take keyboard focus, announce values and offer a data-table view |
| Drag-only actions: drag-to-delete in A&P (hidden knowledge) and the requisition canvas [07](modules/07-soap-editor.md) [11](modules/11-settings-access.md) | Every drag has a menu and keyboard equivalent (§7) |
| Hidden affordances: actions that appear only on hover (the note header's second row, the documents menu's retry), a calendar context menu built from plain buttons with no menu roles or arrow keys, and a whole card acting as a button (Ask questions) [07](modules/07-soap-editor.md) [03](modules/03-scheduling.md) | Anything shown on hover also shows on focus and tap; menus follow the APG menu pattern; actions are explicit buttons (§7) |
| Shortcuts work only while a row menu is open (patient directory); forms don't submit on Enter and have no shortcuts [04](modules/04-patients.md) [10](modules/10-admin-org.md) | Shortcuts on every queue and editor, listed under `?` (§4 Shortcuts); Enter submits single-step forms |
| Dialogs that don't hold focus: inventory dialogs ignore Escape, let Tab walk out into the page, have no dialog role and leave the side navigation clickable above the backdrop [12](modules/12-inventory.md) | Kit dialogs and sheets trap focus, close on Escape, are labelled and make the background inert (P8) |
| Missing basics: icon-only close buttons with no name, an unlabelled back arrow, blurred grey step titles that fail contrast, 24 px targets and tiny status dots [10](modules/10-admin-org.md) [07](modules/07-soap-editor.md) [04](modules/04-patients.md) [02](modules/02-dashboards-reports.md) | Every icon button has an accessible name; contrast meets WCAG 2.2 AA; targets are at least 40 px on tablet layouts (P8, §7) |

### 8.17 Phone and tablet
| Pain point | SOLACE fix |
|---|---|
| On phones the menu button opens a leftover two-link drawer, so no real page can be reached [01](modules/01-auth-shell.md) [12](modules/12-inventory.md) | A drawer with the full permission-driven tree plus a bottom tab bar (Today, Inbox, Schedule, Patients, More) (§2.1) |
| The notification panel stays a fixed 320 px card on phones [01](modules/01-auth-shell.md) | A full-screen Inbox with swipe actions (§10.7) |
| The messenger keeps its desktop geometry: list and room side by side at 390 px, and a bar that covers content [01](modules/01-auth-shell.md) | Full-screen chat: the list, then the room, with back navigation |
| Fixed-width dialogs: a 1600 px billing report, a 1280 px specimen modal, a 1200 px minimum allergy dialog, and a requisition canvas that can't be used on small screens [04](modules/04-patients.md) [09](modules/09-clinical-ops.md) [07](modules/07-soap-editor.md) [11](modules/11-settings-access.md) | Sheets go full screen below 640 px; no fixed minimum widths |
| The vertical rail stays 72 px wide at every width, about 18 % of a 390 px screen *(from code)* [01](modules/01-auth-shell.md) | Below 1024 px the rail becomes the drawer (§7) |
| The exam-room tablet gets the desktop note: four interview panels plus floating cards and a dock [07](modules/07-soap-editor.md) | A tablet layout: the section rail becomes a chip strip and the co-pilot a sheet; 40 px targets (§7) |
| Wide tables scroll sideways on small screens [04](modules/04-patients.md) [06](modules/06-encounters-billing.md) | Rows turn into cards that keep their labels (§7) |

### 8.18 Performance and reliability
| Pain point | SOLACE fix |
|---|---|
| Errors hide or leak: dashboard fetch errors are only logged, so cards show zeros and "N/A" as if real; upstream 502 pages render as raw HTML inside dialogs; "Failed to load" toasts offer no retry [02](modules/02-dashboards-reports.md) [10](modules/10-admin-org.md) | An error panel in plain words with Retry and a support reference under Details (§6); a failed number never shows as zero |
| The calendar refetches everything on every move, and a slow server leaves a stale or empty grid with no loading cue [03](modules/03-scheduling.md) | Fetch per visible range with the neighbours prefetched; a skeleton on first load, then "Updating…" over dimmed data |
| Totals computed in the browser over capped data: user inventory over the first 500 items, the fax "today" KPI over 1000 rows, "Last synced" and visit balances over the visible page [12](modules/12-inventory.md) [09](modules/09-clinical-ops.md) [10](modules/10-admin-org.md) [06](modules/06-encounters-billing.md) | The server computes every total, KPI and balance |
| Silent caps: 100 providers, 1000 of 1295 users in pickers (the rest show as raw ids), 500 notifications, 50 faxes [03](modules/03-scheduling.md) [12](modules/12-inventory.md) [01](modules/01-auth-shell.md) [09](modules/09-clinical-ops.md) | Server paging and search everywhere; if a limit is ever reached, the UI says so ("Showing the first 500 — refine the filters") |
| Wasted requests: each sort click sends two identical requests; the inventory tree reloads every user and clinic for each node; filters fire on every change with no debounce [10](modules/10-admin-org.md) [12](modules/12-inventory.md) | Shared cached lookups and one request per change (debounced 300 ms, stale requests cancelled) |
| Work on view: opening a note writes its workflow state; opening a closed note regenerates missing PDFs, even for read-only viewers; letters regenerate their PDF on view [07](modules/07-soap-editor.md) [08](modules/08-visit-note-workflow.md) [09](modules/09-clinical-ops.md) | Opening never writes; documents are generated once, at signing, and stored |
| Real-time is fragile: the messaging bubble showed "Connection issue / Reconnecting" for whole sessions, and live badges depend on that socket [01](modules/01-auth-shell.md) [07](modules/07-soap-editor.md) | Connection status in the shell, automatic fallback to polling, and queues refreshed on reconnect |
| e-Prescribing takes five sequential network steps and up to two export dialogs before the prescriber sees the e-Rx screen [07](modules/07-soap-editor.md) | Medications sync to e-Rx in the background as they are added; "Prescribe" opens in one step |

### 8.19 Data safety
| Pain point | SOLACE fix |
|---|---|
| "Clear" and "Clear all notifications" delete without confirmation or undo, and "Reviewed" deletes an item instead of recording the review [01](modules/01-auth-shell.md) | "Done" records who and when and keeps the history; bulk clears offer undo (§4 Confirmation) |
| A 28-hour session with no idle timeout on shared clinic computers; "Continue working" can't extend it; unsaved work is lost at 0:00 [01](modules/01-auth-shell.md) | An idle lock that keeps the page (unlock with PIN or password), silent token refresh, and autosave before the lock |
| PHI where the task doesn't need it: MRN and phone in calendar hover cards, patient identity atop every note preview, recipient addresses in delivery tables, IPs and payloads in audit logs for every role [03](modules/03-scheduling.md) [07](modules/07-soap-editor.md) [11](modules/11-settings-access.md) [02](modules/02-dashboards-reports.md) | Identifiers only where the task needs them and masked in lists (phone ••01); audit payloads for auditors only |
| An unguarded grid lists every note with PHI and storage keys, and a list API returns the full patient record, password field included, for every row [08](modules/08-visit-note-workflow.md) [06](modules/06-encounters-billing.md) | No raw data grids in the product; APIs return only the fields a view needs |
| Client builds leak: clinical data and records logged to the browser console; test-account credentials, an API key and demo transcripts in the bundle; quick-login tiles on a reachable environment [07](modules/07-soap-editor.md) [12](modules/12-inventory.md) [01](modules/01-auth-shell.md) | No PHI in client logs and no secrets or fixtures in client builds, enforced by lint and build checks; demo sign-in on local builds only |
| Acknowledgements aren't recorded: the sign-in disclaimer is re-accepted on every visit and the AI disclaimer on every plan generation, and neither is audited [01](modules/01-auth-shell.md) [07](modules/07-soap-editor.md) | Versioned acknowledgements, asked once per user per version and audited |
| Unused code would copy the whole note into an external chat-AI website [07](modules/07-soap-editor.md) | PHI goes only to the AI models configured under the clinic's agreements |
| Access-control gaps: pages that open and then fail, Add/Edit shown to everyone, role changes that apply only at the next sign-in and leave no audit [11](modules/11-settings-access.md) | See [access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes) (A1–A8) |

## 9. Defects not to carry over

Functional bugs seen in the reference app or read from its code. Each one is a test case for SOLACE: the new build
must not reproduce it. Access-control defects are in
[access.md §1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes).

**Sign-in and shell**

1. `returnUrl` is ignored after sign-in; a shared link always ends on the landing page.
   [01](modules/01-auth-shell.md)
2. Forgot password enables "Send code" at 10 digits while validation accepts 6; reset password fails silently when
   the server rejects it. [01](modules/01-auth-shell.md)
3. The account menu's Profile link leads to a missing page and bounces back; change password has an API but no
   screen. [01](modules/01-auth-shell.md)
4. The session warning's "Continue working" cannot extend the session; unsaved work is lost at expiry.
   [01](modules/01-auth-shell.md)
5. The notification panel loads at most 500 items while the badge counts all of them (639 vs 500 seen).
   [01](modules/01-auth-shell.md)
6. "Reviewed" deletes a notification, "Clear" and "Clear all" delete without confirmation, and appointment
   notifications do nothing on click. [01](modules/01-auth-shell.md)
7. On phones the menu button opens a leftover two-link drawer; no real page is reachable.
   [01](modules/01-auth-shell.md) [12](modules/12-inventory.md)
8. The legacy messages page fails its user lookup ("No users found") and shows debug controls.
   [01](modules/01-auth-shell.md)
9. The video-call test page asks for camera and microphone and joins a hard-coded room on load.
   [01](modules/01-auth-shell.md)
10. Test-account credentials, a third-party API key and demo transcripts ship in the client bundle.
    [01](modules/01-auth-shell.md) [07](modules/07-soap-editor.md)

**Dashboards and reports**

11. Dashboard fetch errors are only logged; the cards keep showing zeros and "N/A".
    [02](modules/02-dashboards-reports.md)
12. The sign-time card sets its column span on the wrong element, leaving the grid's third column empty.
    [02](modules/02-dashboards-reports.md)
13. Above 80 notes the visit-time chart drops its x-axis labels and misdraws the y-axis (a stray "MIN").
    [02](modules/02-dashboards-reports.md)
14. AI usage charts don't hatch the partial current period, although their definitions say they do.
    [02](modules/02-dashboards-reports.md)
15. Visit-note state transitions are grouped per page, so a note can appear twice and the count shows transitions,
    not notes. [02](modules/02-dashboards-reports.md) [08](modules/08-visit-note-workflow.md)
16. Error dialogs print the raw HTML of upstream gateway errors. [02](modules/02-dashboards-reports.md)
    [10](modules/10-admin-org.md)
17. The audit query form's icons overlap its field labels ("odel", "ser ID"), and its dates use the browser zone
    while the table uses the clinic zone. [02](modules/02-dashboards-reports.md)

**Scheduling**

18. The hover card prints the literal "NULL" as the time of waitlist entries. [03](modules/03-scheduling.md)
19. The list view shows "New Appointment" for checked-in appointments. [03](modules/03-scheduling.md)
20. Only the first 100 providers are ever loaded. [03](modules/03-scheduling.md)
21. The booking drawer offers holiday slots that the calendar hides. [03](modules/03-scheduling.md)
22. New availability defaults End date to Start date, silently creating a one-day rule.
    [03](modules/03-scheduling.md)
23. Availability times are stored as instants anchored to the start date, so they shift across daylight-saving
    changes. [03](modules/03-scheduling.md)
24. "Click to view" on calendar cards closes the card instead, and touch devices can't act on cards at all.
    [03](modules/03-scheduling.md)
25. Patients created inline while booking get a fixed temporary password. [03](modules/03-scheduling.md)
26. Dead calls and handlers: a daily-availability endpoint that answers 404, and booking and provider-clamp functions
    bound to no control. [03](modules/03-scheduling.md)

**Patients and chart**

27. Saving the registration wizard always sends "active", silently re-activating inactive patients.
    [04](modules/04-patients.md)
28. Sorting patients by any column but name, or transfers by item, reorders only the current page.
    [04](modules/04-patients.md) [12](modules/12-inventory.md)
29. The header checkbox selects only the current page, so a bulk EHI export above 25 patients needs page size 50.
    [04](modules/04-patients.md)
30. `/patient/create` shows a marketing hero and creates nothing. [04](modules/04-patients.md)
31. Name fields block hyphens, apostrophes and accented letters. [04](modules/04-patients.md)
32. The payer field silently clears a near-match on blur. [04](modules/04-patients.md)
33. Merge counts order notes in its total but leaves them out of the transfer message. [04](modules/04-patients.md)
34. Cancel on the referral-source page navigates to a wrong path. [04](modules/04-patients.md)
35. The chart's "Active problems" and "Medications" tiles count visit entries (with duplicates), not the master
    lists; vitals tiles show "—" although trend data exists, and sparklines lose their aspect ratio.
    [05](modules/05-phr.md)
36. Remote readings show implausible values (diastolic 8989) unflagged and "? - ?" for unset ranges.
    [05](modules/05-phr.md)

**Encounters and billing**

37. Balances are summed from the visible page of payments (10 rows), so they are wrong past 10 payments.
    [06](modules/06-encounters-billing.md)
38. The shared table's "Per page" select shows 5 while 10 rows are listed, on every list built with it.
    [06](modules/06-encounters-billing.md) [08](modules/08-visit-note-workflow.md) [10](modules/10-admin-org.md)
    [11](modules/11-settings-access.md)
39. The encounter dialog title can read both "Edit Encounter" and "View Encounter".
    [06](modules/06-encounters-billing.md)
40. Encounters shows two different "todays": the browser date in the header, the clinic date in the navigator.
    [06](modules/06-encounters-billing.md)
41. Required or minimum rules are not enforced: copay, chief complaint, inventory price ≥ 0 and quantity ≥ 1.
    [06](modules/06-encounters-billing.md) [07](modules/07-soap-editor.md) [12](modules/12-inventory.md)
42. On patient report review, "Pending" and "All" show the same total, and Pending lists a completed draft.
    [06](modules/06-encounters-billing.md)
43. The service list API returns the full patient user record, password field included, and the full clinic for every
    row. [06](modules/06-encounters-billing.md)

**Visit note**

44. The note id is never in the URL, so a reload or a direct link drops the user out of the note.
    [07](modules/07-soap-editor.md) [08](modules/08-visit-note-workflow.md)
45. The prescription details header shows hard-coded MRN and age values instead of the patient's.
    [07](modules/07-soap-editor.md)
46. A 3 s autosave debounce can lose the last keystrokes on a quick tab switch. [07](modules/07-soap-editor.md)
47. Work on view: opening a note writes its workflow state and runs spell-check, the well-visit E/M selector saves on
    open even read-only *(from code)*, and Investigate starts an AI job when opened. [07](modules/07-soap-editor.md)
48. Two hard-coded E/M fee tables disagree on amounts and time bands, and the E/M retry button does nothing.
    [07](modules/07-soap-editor.md)
49. The row-blur and finalize ICD-10 checks can disagree. [07](modules/07-soap-editor.md)
50. Investigate nodes do nothing on click (the evidence endpoint has no caller). [07](modules/07-soap-editor.md)
51. The AI progress modal shows time-based, invented progress and status text. [07](modules/07-soap-editor.md)
52. AI settings reset silently (model per section, toggles per session). [07](modules/07-soap-editor.md)
53. "Import from master lists" opens by itself over signed notes. [07](modules/07-soap-editor.md)
54. The import/export visibility check returns a function (always true), so those buttons always show.
    [07](modules/07-soap-editor.md)
55. Clinical data (form values, medication lists) and inventory records are written to the browser console.
    [07](modules/07-soap-editor.md) [12](modules/12-inventory.md)
56. Unused code would copy the whole note into an external chat-AI site. [07](modules/07-soap-editor.md)

**Approvals and workflow**

57. Approval and completed lists keep the unfiltered count after a no-match search and leave the header checkbox
    indeterminate; clicking an approved row renders its disabled checkbox as checked.
    [08](modules/08-visit-note-workflow.md)
58. Approval rows open the editor with a section hint it ignores for completed notes.
    [08](modules/08-visit-note-workflow.md)
59. Dead routes: the note's ✕ falls back to a missing approval page, "View details" on state transitions ignores its
    id, and a work note without an id redirects to a removed page. [08](modules/08-visit-note-workflow.md)
    [09](modules/09-clinical-ops.md)
60. A signed note appears to keep its signature after later edits *(inferred)*.
    [08](modules/08-visit-note-workflow.md)
61. Cancelled signed notes stay in the approval queue. [08](modules/08-visit-note-workflow.md)
62. The manual visit-note page is a dead end, and its section icons render as text ("nri", "his") because the icon
    font is missing. [08](modules/08-visit-note-workflow.md)
63. A note grid lists every note with PHI and storage keys, with no permission check.
    [08](modules/08-visit-note-workflow.md)
64. The visit summary view truncates its title to two letters ("Vi…"). [08](modules/08-visit-note-workflow.md)

**Clinical operations**

65. Inbound fax has no paging past 50 rows, computes its "today" KPI in the browser from 1000 rows, fires menu items
    on mouse-down, and swaps list and review without a URL change, so Back leaves the page.
    [09](modules/09-clinical-ops.md)
66. Signing a letter doesn't lock editing, and its PDF regenerates on view. [09](modules/09-clinical-ops.md)
67. Order notes: the status filter offers two of its three values, and picking a patient silently switches the date
    filter to "All". [09](modules/09-clinical-ops.md)

**Admin and settings**

68. Clicking a form's backdrop closes it and discards the input. [10](modules/10-admin-org.md)
    [11](modules/11-settings-access.md)
69. Department, state, city, clinic and role forms reset entirely after a failed save. [10](modules/10-admin-org.md)
    [11](modules/11-settings-access.md)
70. Columns declared filterable cannot be filtered, because the page shell hides the filter controls.
    [10](modules/10-admin-org.md)
71. Required messages are built from placeholders ("Hub ABC is required.", "e.g. Independence Day is required."), and
    one label shows a double asterisk. [10](modules/10-admin-org.md) [03](modules/03-scheduling.md)
72. Validation hints contradict validators: ZIP+4 is hinted but only 5 digits pass, and the DEA and NPI hints differ
    from their rules. [10](modules/10-admin-org.md)
73. On Insurances, "Last synced" comes from the visible page, and the subtitle promises a payer-ID field that doesn't
    exist. [10](modules/10-admin-org.md)
74. Staff-form pickers fail silently when their lookups error, so the form can't be completed.
    [10](modules/10-admin-org.md)
75. The payment-device clinic filter lists only the user's clinics while the table lists every device.
    [10](modules/10-admin-org.md)
76. Wrong nouns and typos: "No employee records found" on Consultants, "deparment" in messages and routes.
    [10](modules/10-admin-org.md)
77. Settings: the active tab isn't in the URL, every settings sub-URL shows the first tab, a `?tab=` alias for a
    removed tab falls back silently, and a user with Settings access but no tab sees an empty page.
    [11](modules/11-settings-access.md)
78. Row actions on the transition log are dead stubs (delete via the browser's confirm).
    [11](modules/11-settings-access.md)
79. System health's "Network" check depends on a public third-party endpoint. [11](modules/11-settings-access.md)
80. A fax-injection test harness sits in production settings for front desk, nurses and providers, and developer
    tools show to every role on dev builds. [11](modules/11-settings-access.md)

**Inventory**

81. Transfer dates are sent as midnight UTC (shown as the previous day in US zones), and "today" defaults to the UTC
    day. [12](modules/12-inventory.md)
82. User pickers load 1000 of 1295 users, so the rest show as raw ids; Overview and User inventory count only the
    first 500 items; category, definition and picker lists stop at 100. [12](modules/12-inventory.md)
83. User inventory shows its error banner and its "no unassigned items" message together when loading fails.
    [12](modules/12-inventory.md)
84. Out-of-circulation quantities still count toward a user, and location-only items are "assigned" on Overview but
    "unassigned" in User inventory. [12](modules/12-inventory.md)
85. Transfers don't check the available quantity, a destination, or that source and destination differ.
    [12](modules/12-inventory.md)
86. Wasted requests: each sort click sends two identical list requests, and every node of the custody tree reloads
    all users and clinics. [10](modules/10-admin-org.md) [12](modules/12-inventory.md)
87. Status words differ ("BREAK" vs "Broken"), and "In transit" is amber on Overview but blue elsewhere.
    [12](modules/12-inventory.md)

## 10. More wireframes

Same conventions as §5: invented patients and clinics, `[ ]` for buttons, ▾ for menus, ● current, ✓ done,
○ not started, ⚠ warning, ✗ blocker. Every frame fits in 100 columns.

### 10.1 Inbox — unified triage
```
Inbox · Needs me 12                               [Clinic Downtown · CT]   [Rules]  [Mark FYI read]
┌ Views ─────────────┬ Needs me · sorted by urgency ────────────┬ Preview ─────────────────────────┐
│ ● Needs me      12 │ CRITICAL                                 │ ⚠ Critical result · Potassium    │
│   Critical       2 │ ▸ ⚠ Patient 1 · Potassium 6.4 H · 08:12  │ Patient 1 · 47 F · MRN 000123    │
│   Results        9 │   ⚠ Patient 2 · Troponin H · 07:55       │ 6.4 mmol/L (3.5–5.1) ▲ was 4.9   │
│   Faxes          6 │ NEEDS ACTION                             │ Ordered by Dr A · Visit 26 Oct   │
│   Approvals      4 │   ◆ Fax · 3 pages · 92% match Patient 3  │ Routed to the ordering provider  │
│   Addendums      2 │   ✎ Sign note · Patient 4 · 2d           │ ──────────────────────────────   │
│   RPM alerts     3 │   ✓ Approve · Patient 5 · NP B · 3d ⚠    │ [Acknowledge  E]  [Order note]   │
│   Messages       5 │   ↻ Addendum request · Patient 6         │ [Call]  [Message]  [Assign ▾ A]  │
│   Tasks          7 │   ♥ RPM · Patient 8 · BP 182/110 · L2    │                                  │
│   ───────────────  │ FYI · 14 (collapsed)                     │ Activity                         │
│   Team: Nurses   4 │   ○ Booked · Patient 7 · Thu 09:00       │ 08:12 Result received (lab)      │
│   Done (history)   │   ○ Claim ready · Visit 25 Oct           │ 08:13 Routed to Dr A             │
└────────────────────┴──────────────────────────────────────────┴──────────────────────────────────┘
J/K move · E done · A assign · S snooze · Enter open · X select · ? all shortcuts
```
Every source lands in one list sorted by urgency: critical first, then what needs an action from me, then FYI
(collapsed). The preview acts without leaving the list. **Done** records who reviewed and when; nothing is deleted.
Team queues (front desk, nurses) show to everyone in the team until someone claims the item. A fax opens with its
suggested patient and the evidence for the match.

### 10.2 Work queue — medical assistant
```
Work queue · Today, Tue 28 Oct           [Clinic Downtown · CT]   [View: My rooming ▾]  [+ Walk-in]
┌ Waiting 6 ┐┌ Avg wait 14m ┐┌ Vitals due 4 ┐┌ Specimens to collect 3 ┐┌ Ready for provider 2 ┐
 /  Search patients and services…    Provider ▾  Service ▾  Stage ▾  Room ▾      ⚙ Columns  ⤓ CSV
┌───┬───────────────────────┬────────────────────┬─────────┬────────────────┬──────────────────────┐
│ ☐ │ Patient               │ Service · provider │ Waiting │ Stage          │ Next                 │
├───┼───────────────────────┼────────────────────┼─────────┼────────────────┼──────────────────────┤
│ ☐ │ (P1) Patient 1 · 47 F │ Well visit · Dr A  │ 18m ⚠   │ ● Arrived      │ [Room  R]          ⋯ │
│ ☐ │ (P2) Patient 2 · 8 M  │ Follow-up · NP B   │ 9m      │ ● Roomed       │ [Record vitals V]  ⋯ │
│ ☐ │ (P3) Patient 3 · 62 F │ Lab draw · Dr A    │ 4m      │ ● Vitals done  │ [Collect specimen] ⋯ │
│ ☐ │ (P4) Patient 4 · 35 M │ Consult · Dr A     │ —       │ ● Intake       │ [Continue intake]  ⋯ │
│ ☐ │ (P5) Patient 5 · 51 F │ Telehealth · NP B  │ —       │ ○ Booked 10:30 │ [Send link]        ⋯ │
└───┴───────────────────────┴────────────────────┴─────────┴────────────────┴──────────────────────┘
2 selected:  [Assign room ▾]  [Hand off to provider]  [Print labels]    J/K · Enter · P quick view
```
One row per service on today's visits. **Stage** is the journey step; **Next** is the one action this role can take
now, with the other allowed transitions behind ⋯. Six columns by default, with the person in one cell. Saved views:
My rooming, Waiting for vitals, Specimens to collect, All today.

### 10.3 Specimen collection board
```
Specimens · Today                [Clinic Downtown · CT]   / Search patient or accession    [Today ▾]
┌ Waiting > 30m 1 ┐┌ Not received > 24 h 2 ⚠ ┐┌ Recollect 1 ┐┌ Rejected 0 ┐┌ Resulted today 7 ┐
┌ To collect 5 ────┬ Collected 3 ──────┬ In transit 4 ─────┬ At lab 6 ─────────┬ Resulted 7 ───────┐
│ ┌──────────────┐ │ ┌──────────────┐  │ ┌──────────────┐  │ ┌──────────────┐  │ ┌──────────────┐  │
│ │ Patient 1    │ │ │ Patient 3    │  │ │ Patient 5    │  │ │ Patient 7    │  │ │ Patient 9    │  │
│ │ CBC · CMP    │ │ │ Lipid panel  │  │ │ HbA1c        │  │ │ TSH          │  │ │ CBC  ⚠ H     │  │
│ │ 2 tubes · 8m │ │ │ label ✓ 08:44│  │ │ pickup 14:00 │  │ │ sent 26 h ⚠  │  │ │ result 09:40 │  │
│ │ [Collect]    │ │ │ [Mark sent]  │  │ │ [Received]   │  │ │ [Chase lab]  │  │ │ [Review]     │  │
│ └──────────────┘ │ └──────────────┘  │ └──────────────┘  │ └──────────────┘  │ └──────────────┘  │
│ ┌──────────────┐ │                   │                   │                   │ ┌──────────────┐  │
│ │ Patient 2    │ │                   │                   │                   │ │ Patient 4    │  │
│ │ Urinalysis   │ │                   │                   │                   │ │ ↺ Recollect  │  │
│ │ 1 cup · 3m   │ │                   │                   │                   │ │ hemolysed    │  │
│ │ [Collect]    │ │                   │                   │                   │ │ [Re-order]   │  │
│ └──────────────┘ │                   │                   │                   │ └──────────────┘  │
└──────────────────┴───────────────────┴───────────────────┴───────────────────┴───────────────────┘

┌ Collect specimens · Patient 1 · 47 F · MRN 000123 ──────────────────────────────── [Esc] ┐
│ Test               Container          Collected by [Me ▾]      Time [08:42]              │
│ ☑ CBC              Lavender · 3 mL    Site [Left arm ▾]        Fasting ○ Yes ● No        │
│ ☑ CMP              Gold · 5 mL                                                           │
│ ☐ Lipid panel      not due today                                                         │
│ ──────────────────────────────────────────────────────────────────────────────────────   │
│ 2 tubes · 2 labels         [Print labels  L]    [Scan to confirm]    [Mark collected  ⏎] │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```
Specimens move left to right and each card shows its one next step. KPI tiles act as filters. Reject and Recollect
sit in the card menu and ask for a reason. Collecting opens a sheet, not a modal: tick the tests, tubes group by
container, print labels, scan to confirm. Every step has a keyboard path.

### 10.4 Patient registration wizard
```
New patient                                                       Draft saved · 10:42    [Close]
┌ Steps ─────────────────┬ 2 of 6 · Contact and address ──────────────┬ Possible duplicates ───────┐
│ ✓ 1 Identity           │ Mobile phone *  [+1 ▾] [(___) ___-____ ]   │ 1 match on name + DOB      │
│ ● 2 Contact and address│ E-mail          [                       ]  │ ┌────────────────────────┐ │
│ ○ 3 Insurance          │ Preferred contact  ● Text  ○ Call  ○ Mail  │ │ Patient 1 · 47 F       │ │
│ ○ 4 Guarantor, guardian│ Address *       [Start typing an address]  │ │ MRN ••0123 · same DOB  │ │
│ ○ 5 Consent, signature │ City, state     filled in from the ZIP     │ │ Last seen Dr A · Sep   │ │
│ ○ 6 Review             │ Language  [English ▾]   ☐ Interpreter      │ │ [Open existing]        │ │
│                        │ Emergency contact                          │ │ [Not the same person]  │ │
│ ⚠ Step 1 has 1 issue   │   Name [            ]  Relation [     ▾]   │ └────────────────────────┘ │
│   Date of birth ▸      │   Phone [+1 ▾] [(___) ___-____ ]           │ Checks as you type         │
└────────────────────────┴────────────────────────────────────────────┴────────────────────────────┘
                                              [Save draft]    [Back]    [Next: Insurance  ⏎]
```
Next validates the current step; a step with errors shows a badge that jumps to the field. The duplicate check runs
while name, DOB and phone are typed. The consent step takes the patient's signature for each consent type and version
on the tablet, or an upload. Each step has its own URL and the draft saves itself.

### 10.5 Permission matrix editor
```
Admin › Access › Roles and permissions            [Compare roles]   [Duplicate role]   [+ New role]
 /  Search permissions…    Module ▾    Show ● All ○ Granted ○ Differences       3 unsaved  [Review]
┌ Permission ──────────────────────────┬ Front desk ┬ MA, nurse ─┬ Provider ─┬ Approver ─┬ Auditor ┐
│ ▾ Scheduling · 25                    │ ◐ 22/25    │ ◐ 18/25    │ ◐ 9/25    │ · 0/25    │ ◐ read  │
│   View appointments                  │ ✓          │ ✓          │ ✓         │ ✓         │ ✓       │
│   Book and reschedule                │ ✓          │ ✓          │ ·         │ ·         │ ⊘       │
│   Manage all providers' calendars    │ ✓          │ ✓ ●        │ ·         │ ·         │ ⊘       │
│ ▾ Visit notes · 28                   │            │            │           │           │         │
│   Sign own notes                     │ ·          │ ·          │ ✓         │ ✓         │ ⊘       │
│   Approve other providers' notes  ⓘ  │ ·          │ ·          │ · → ✓ ●   │ ✓         │ ⊘       │
│   Re-open signed notes   needs: Sign │ ·          │ ·          │ !         │ ✓         │ ⊘       │
│ ▸ Billing · 14                       │            │            │           │           │         │
│ ▸ Inventory · 43                     │            │            │           │           │         │
└──────────────────────────────────────┴────────────┴────────────┴───────────┴───────────┴─────────┘
✓ granted  · not granted  ◐ some  ! no effect (needs a missing prerequisite)  ⊘ blocked  ● unsaved
```
Rows are plain-language permissions grouped by module, each with its description, what it needs and what includes it.
Group rows show counts and toggle the whole group. Edits are staged: **Review** lists every change and how many users
it affects before saving (P7). System roles are locked and can be duplicated. **Compare roles** hides the rows where
the roles agree. The rules behind it are in [access.md
§1](access.md#1-the-access-model-solace-keeps-and-what-it-fixes).

### 10.6 Settings shell (Admin)
```
Admin                                / Search settings…                        [Clinic Downtown ▾]
┌ Admin ────────────────────┬ Catalogs › Lab tests ───────────────────────────────────────────────┐
│ ORGANIZATION              │ Lab tests · 412 active · 6 missing lab code ⚠    [+ Add lab test]   │
│   Hubs · Clinics · Staff  │ Views: All · Missing lab code (6) · Custom requests (3) · Archived  │
│   Insurers · Devices      │                                                                     │
│   Holidays · Targets      │ ┌────────────────────────────────────────────────────────────────┐  │
│ CATALOGS                  │ │ Name            Lab code     Specimen   Results   Status       │  │
│ ▸ Lab tests          6 ⚠  │ │ CBC             ✓ mapped     Blood      22        ● Active     │  │
│   Imaging · Procedures    │ │ Lipid panel     ✓ mapped     Blood      9         ● Active     │  │
│   Vaccines · Results      │ │ Vitamin D       ⚠ missing    Blood      1         ● Active     │  │
│   Services · CPT · Prices │ └────────────────────────────────────────────────────────────────┘  │
│ ACCESS  Roles · Users     │                                                                     │
│ WORKFLOW  Transitions     │ A row opens a side sheet: details · results · used in · history     │
│ INTEGRATIONS              │ Unsaved changes keep you on the page: Save · Discard · Stay         │
│   e-Rx · Labs · Fax · SSO │                                                                     │
│   Payments · AI models    │                                                                     │
│ SYSTEM  Health · Audit    │                                                                     │
│   Deliveries · EHI export │                                                                     │
└───────────────────────────┴─────────────────────────────────────────────────────────────────────┘
URL /admin/catalogs/lab-tests?view=missing-lab-code — every page and saved view has a link
```
One shell for every admin page: grouped navigation, search across all settings and a URL for every page and saved
view. Every page uses the same table, side sheet and details-with-history pattern (§5.6). Groups and pages appear
only for users who may open them.

### 10.7 Phone — provider inbox and sign
```
┌ Inbox ────────────────── 9 ┐   ┌ ‹ Note · Patient 4 ────────┐   ┌ Sign note ────────────── ✕ ┐
│ [Needs me 9] Results Notes │   │ (P4) Patient 4 · 35 M      │   │ Patient 4 · Visit 26 Oct   │
│ ⚠ Patient 1 · K 6.4 H      │   │ ⚠ Penicillin · Ins. active │   │ J20.9 · 99213 · 1 Rx       │
│   08:12 · Acknowledge      │   │ Visit 26 Oct · Dr A        │   │ ✓ Checklist complete       │
│ ✎ Patient 4 · sign · 2d    │   │ HPI  3-day cough, fever…   │   │ ⚠ 1 warning (coding)       │
│ ✎ Patient 8 · sign · 1d    │   │ Assessment                 │   │                            │
│ ◆ Fax · 92% Patient 3      │   │   J20.9 Acute bronchitis   │   │ I attest this note is      │
│ ↻ Addendum · Patient 6     │   │ Plan  1 Rx · follow-up 1 wk│   │ accurate and complete.     │
│ ○ Booked · Patient 7       │   │ ⚠ 1 coding warning      ▸  │   │ Signing locks the note.    │
│                            │   │                            │   │                            │
│ ‹ swipe: Done   Snooze ›   │   │                            │   │                            │
├────────────────────────────┤   ├────────────────────────────┤   ├────────────────────────────┤
│ Today Inbox Sched Pts More │   │ [    Review and sign    ]  │   │ [Sign · confirm with PIN]  │
└────────────────────────────┘   └────────────────────────────┘   └────────────────────────────┘
```
On a phone the provider triages the Inbox (swipe for Done or Snooze), reads the note in read view and signs from a
summary sheet that needs the checklist to pass and a PIN or passkey. Full editing stays on tablet and desktop.

### 10.8 Sign — one pre-flight checklist
```
Sign visit note · Patient 4 · Visit 26 Oct · Dr A                                             [Esc]
┌ Before you sign ───────────────────────────────────┬ Summary ───────────────────────────────────┐
│ ✓ Chief complaint and HPI documented               │ Diagnoses     J20.9 · I10                  │
│ ✓ Vitals recorded · 08:40                          │ E/M           99213 · MDM low  [Change]    │
│ ✓ Medication safety checked · 10:41                │ Orders        CBC · Amoxicillin 500 mg     │
│ ✗ 1 problem still "to be decided"      [Fix ▸]     │ Chart updates 1 med · 1 problem  [View]    │
│ ⚠ I10 is billable but unspecific    [Review ▸]     │ Follow-up     1 week                       │
│ ✓ Orders mapped to the lab catalog                 │ Approver      Dr C (supervising)           │
│ ✓ e-Rx synced (1 prescription)                     │                                            │
│ ✓ AI content reviewed (3 sections)                 │                                            │
├────────────────────────────────────────────────────┴────────────────────────────────────────────┤
│ ☐ I attest this note is accurate and complete. Signing locks it; changes then need an addendum. │
│                                          [Cancel]    [Sign and send for approval · PIN]         │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```
Every finalize and sign check in one list. Blockers (✗) disable signing and each Fix jumps to the exact field;
warnings (⚠) allow signing. Coding warnings never block the clinical signature; they block claim submission.
AI-written sections must have been reviewed (P5). The same list appears when Next would finalize the plan.

### 10.9 Visit billing — ledger and claim check
```
Visit 26 Oct · Patient 1 · Well visit · Dr A      Journey ✓ ✓ ✓ ✓ Checkout ●      [Collect payment]
Summary · Note · Orders · [Billing] · Documents · History
Patient owes $25.00 · Insurance expected $180.00 · Paid $25.00 (copay)
┌ Charges and payments ──────────────────────────────────┬ Claim ─────────────────────────────────┐
│ 99396  Preventive visit, est.   1 × $190.00   Ins.     │ Primary    Payer A · ✓ eligible        │
│ 36415  Venipuncture             1 × $15.00    Ins.     │ Secondary  —                           │
│ 81002  Urinalysis               1 × $25.00    Self ✎   │ ✓ Diagnoses coded (2)                  │
│                           Total  $230.00               │ ✓ Rendering provider NPI               │
│ ────────────────────────────────────────────────────── │ ✗ Referring provider missing  [Fix]    │
│ 26 Oct 08:31  Copay · card ••42 · terminal 2  $25.00   │ Status     Not submitted               │
│ [+ Charge]  [Record payment]  [Send payment link]      │ [Check claim]   [Submit claim]         │
├────────────────────────────────────────────────────────┴────────────────────────────────────────┤
│ Claim timeline: generated → submitted → accepted or rejected → paid or denied · resubmit here   │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```
Charges, payments and the claim on one tab of the visit. The server computes the balance from every payment. **Check
claim** runs every claim rule and links each failure to its fix; after submission the claim keeps its status and
history here.

### 10.10 Merge duplicates
```
Patients › Merge duplicates                                    [Suggested pairs (12) ▾]    [Close]
┌ Keep (survivor) ─────────────────┬ Merge into it (duplicate) ─────┬ Result ──────────────────────┐
│ Patient 1 · 47 F · MRN ••0123    │ Patient 1 · 47 F · MRN ••0456  │                              │
│ ● DOB        same                │ ○ DOB        same              │ DOB        same              │
│ ● Mobile     ···-0101            │ ○ Mobile     ···-0199          │ Mobile     ···-0101 (+1 alt) │
│ ○ Address    Address A           │ ● Address    Address B         │ Address    Address B         │
│ ● Insurance  Payer A ✓           │ ○ Insurance  —                 │ Insurance  Payer A           │
│ ● Guardian   —                   │ ○ Guardian   —                 │ Guardian   —                 │
│ Records  6 visits · 3 notes      │ Records  1 visit · 1 document  │ 7 visits · 3 notes · 1 doc   │
└──────────────────────────────────┴────────────────────────────────┴──────────────────────────────┘
                    [Cancel]   [Review merge ▸]   next: a summary of what moves and what is archived
```
Pairs come from the duplicate detector. Each field shows both values and the user picks one; the result column
previews the merged record. **Review merge** lists what moves (visits, notes, documents, orders), what is archived
and the audit entry, then asks to confirm (P7).
