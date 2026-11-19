# Studio screens: the brief

You are composing Studio's real screens out of Kiln, its finished design system. Studio is the product where a person describes an app or website; Studio interviews them, plans it, builds it in front of them, and they keep changing it by talking. These screens are what the person will approve before engineering builds them in React, so they are the final word on how Studio looks, reads and behaves. Work with deep care.

`S=/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/09b685bb-008a-440a-b337-40d8bfd0c5a1/scratchpad`. Use absolute paths.

## Read first
1. The design doc: `/home/festerduck/dev/chi/CodeCraftStarter-studio/docs/superpowers/specs/2026-11-05-studio-redesign-design.md`. It covers the structure: one workspace per project; the views Brief · Plan · Build · App; which status opens which view; the two approvals; Simple and Technical.
2. Kiln's brand book: `$S/kiln3/project/README.md`. Voice, colour, type, motion, Cinder.
3. The components you will use: `$S/kiln3/project/components/<Name>/preview.html` (the exact markup and classes) and `README.md` (the rules). Copy their markup and classes exactly.
   - Do not restyle a Kiln component.
   - Do not invent a new look for something Kiln already has.
   - Screen-local CSS is only for layout: grids, widths, spacing between components. Prefix it `s-<screen>-`.
   - If a screen needs something Kiln truly lacks, build it from Kiln tokens in the same spirit, and list it in your report.
4. The approved motion prototype `$S/kiln/studio-proto.html`. Its flow and motion were approved, and the screens are its grown-up version.
5. The real data shapes: `/home/festerduck/dev/chi/CodeCraftStarter-studio/studio/web/src/lib/mock/studio/schemas.ts` and `fixtures.ts`.

## The person's standards (they said these directly)
- **No AI-slop text.** Too much explanatory text is the main thing that makes a UI feel generated.
  - Say less. Let icons, tooltips (`data-tip`), layout, numbers and state carry meaning.
  - No helper sentences under self-evident things.
  - One short line for an empty state. One sentence for an error or an approval.
- **Nothing pops out of its container, nothing is congested.**
  - Long names truncate with `data-trunc`, which shows the full text in a tooltip only while it is cut.
  - Groups have air between them; their insides are tight.
  - Use the 4px grid only.
- **Cinder must feel in place and be interactive.** It is Studio's signature, a coal in pixel art.
  - Markup: `<span class="k-cinder" data-cinder="mark|portrait" data-mood="…" data-scale="2">`.
  - The runtime already makes its eyes follow the pointer, opens them on hover, listens while someone types (`data-cinder-listen`, scoped by `data-cinder-scope`), and puffs sparks on a click.
  - Set `data-mood` to change it live: idle, listening, working, done, help, asleep.
  - Rules:
    - at most one Cinder per view;
    - the mark is always `data-scale="2"` or more;
    - never beside every message, never in buttons, menus or the top bar.
  - Its mood must always tell the truth about what Studio is doing on that screen.
- **Fast and smooth, like Linear and Raycast.**
  - Frequent actions don't animate: answering with 1–4, switching views, ⌘K.
  - State changes use the approved motion: crossfade with a 2px blur, staggered entrances, heat that breathes and then cools.

## The shell (already built; use it, don't change it)
- Each screen is one file: `$S/screens/<name>.html`. Start from `$S/screens/_template.html`. Kiln assets are in `$S/screens/kiln/`; the frame is `$S/screens/shell.css` and `shell.js`.
- Workspace screens use the layout:
  - `.s-app` > top bar + `.s-body`;
  - `.s-body` holds `.s-convo` (with `.s-thread` and `.s-composer`) beside `.s-panel`;
  - `.s-tabs` for phones.
- Page screens (Home, Settings, sign-in) use `.s-app.s-app--page` and lay out their own content.
- The top bar is ALWAYS `<div data-shell-topbar='{"state":"…","view":"…"}'></div>`, so it is identical everywhere.
  - States: drafting, planning, plan-ready, building, live, failed.
  - Views: brief, plan, build, app.
  - Options: `"site":true` for a website project, `"name":"…"`, and `"links":{…}` to point a view at a specific screen.
- The shell handles:
  - theme, and Simple/Technical (`[data-detail]`, ⇧⌘T), both remembered across screens;
  - swap sides (`[data-swap]`, ⌘\);
  - `[data-go="file.html"]` navigation;
  - the phone tabs (`[data-tab-btn]`);
  - a review bar at the bottom that steps through all screens (`[` and `]`).

  Listen for `shell:view` if your screen must react to Simple/Technical beyond what `[data-view]` CSS already does.
- The interview's screen is `interview-v3.html`: one large question, the answer as the control that fits it, the trail, the wait. The other `interview*.html` files are earlier explorations. Its parts are Kiln's `Ask`.
- Screens connect into one clickable flow through `data-go`. For example, "Approve the brief" on `brief-ready.html` goes to `planning.html`; a running plan can finish in place and then offer the next step.
- Content: Harbour Clinics, six physiotherapy clinics.
  - Roles: front desk, physio, operations manager, patient.
  - Records: patients, appointments, clinics, invoices.
  - Other projects in the fixtures: Tidemark, Fieldnote, Atelier Tejo, Marrow & Grain, Lumen Weddings, Northfield School of Architecture.
  - Real names and numbers. No lorem.

## Files you own
Only the screen files named in your task (`$S/screens/<name>.html`), plus any helper files you need under `$S/screens/assets/<name>-*`. Do NOT edit `shell.css`, `shell.js`, `kiln/*`, `_template.html` or other agents' screens. Request shell changes in your report instead.

## Check (required)
Render with:
`cd $S && node screens/tools/shoot.mjs <name>.html [--w=1440 --h=900] [--theme=light] [--view=technical] [--out=shot/screens-<you>] [--wait=1500] [--full]`
Check every screen:
- at 1440×900, 1280×800 and 1100×760;
- in the light theme;
- in the Technical view;
- workspace screens also at 390×844 (phone tabs).

Look at every screenshot with Read. Fix:
- overflow and clipping;
- congestion;
- misalignment;
- too much text;
- anything that doesn't look like one product with the other screens.

Also script your interactions with Playwright (the package is at `$S/shot/node_modules/playwright`) and check they work. Any page error is a bug.

## Report back (short)
- Per screen: what it shows, how it behaves, where Cinder sits and in which moods.
- Anything Kiln or the shell lacked.
- Any decision you had to make about the product that the person should confirm.

## Harbour Clinics' pages (one list for every screen)
The interview plans these screens, so the plan, the build, the live app and the Technical views all use exactly these eight pages, in this order:

| Page | Path | Who | Kind |
|---|---|---|---|
| Today | `/today` | Front desk (lands here) | dashboard: today's appointments by clinic |
| My day | `/my-day` | Physio (lands here) | list: today's patients, in order |
| Appointments | `/appointments` | Front desk | calendar |
| Patients | `/patients` (and `/patients/[id]`) | Front desk | list and record |
| Clinics | `/clinics` | Operations manager (lands here) | all six clinics this week, opening hours |
| Invoices | `/invoices` | Front desk | list |
| Book online | `/book` | Patient (public) | public form |
| Sign in | `/sign-in` | Everyone | form |

The live app's menu for the front desk is Today, Appointments, Patients and Invoices. Changes asked for on live.html change these pages; they never add one of them as if it were new.
