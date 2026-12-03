# Website Build page: the wall of pages

Date: 2026-12-03 · Status: built (uncommitted)

## Why
The website Build page split the stage 62/38. The page cards were on the left, and a permanent "Your site, live" window was on the right. The cards were the
interesting part (each is the real page, with code typing into the section being written) but they were small, and the same fact ("5 of 5 pages ready") was said
four times. A strip of the site's header above the cards also showed the site's own crash page whenever `/?studio-part=header` failed.

## Decisions (Ahsan)
- No live window beside the pages: the right column is gone.
- Cards extra large, **two to a row** (one row fits on a laptop; the board keeps the busy cards in view).
- A press on a live card **expands it in place**.
- The activity feed becomes a **one-line ticker** in the strip.

## What it is
- **Strip** (`site-stage.tsx` `Strip`, classes `s-ps-summary s-ss-bar`): the ring, "n of m pages ready", a line, and a bar; then the ticker (Now/Live/Ended, the newest
  `useSiteFeed` change, crossfading); then the design (dots and Aa, details in the tooltip), the agents count, and `Controls` (Skip, replay, Watch the build;
  `onOverview` is now optional and the wall passes none, so there is no Overview or Follow). The launch's steps show as a second row while the final checks run. The person's
  character watches from the strip (`followWork` key `site-strip`, `data-cinder-perch="center"`).
- **Wall**: `.s-ps-grid` with two columns (three at 1900 px or wider, one at 900 px or narrower), with no area frame. The header strip and the "Pages" header are gone.
- **Card** (`PageCard wide`): a 44 px bar (title, the address as a pill, Live or the phase), a 16:10 screen, and a section rail under it ("3 of 8 sections ·
  Writing Gallery"). A card at work gets an accent light running round its edge. Drawings made for small cards (wireframe, sections) are magnified to fill the screen. The code overlay
  (`site-page-live.css`) scales with the card's width.
- **Expand** (`site-page-focus.tsx`): the live window (`site-live-window.tsx`, whose follow toggle is now optional and which gained prev/next/close) grows out of its
  card over the dimmed, blurred wall, and goes back into the card. Esc closes it; ← and → move between live pages. Reduced motion: a fade.
- **Motion**: a page that goes live gets one light sweep across its screen. Every page ready while watched: the cards lift in a wave in reading order.

The app's Build page (`pages-studio.tsx`) is untouched. It shares `pages-studio.css` and `PageCard`, and every change is scoped to `.s-site` and `[data-wide]`.

## Follow-up (2026-12-04): pages fill in section by section
- **Watch the build** used to draw no real page at all (`use-site-film.ts` gave a replay no `liveBase`), so the cards were rows of section names until the end.
  A replay now uses the site as it runs now, from the moment the run's own site came up. Each card is the finished page: a section the replay has not reached
  is covered by a placeholder of its own size, one being written by its code (a solid panel), and a written one is the real section, ringed as it lands
  (`site-page-live.tsx` `replay`).
- **Live builds:** the kit's `Atmosphere` canvas (`sitekit/src/kit/depth/Atmosphere.tsx`, inside `Landscape`) threw on a box with no height (`y % 0` is NaN, so
  `createRadialGradient` throws). The header-only and chrome-only views (`?studio-part=header|chrome`) hide the page's main content, so a page with a
  `Landscape` crashed to "This page couldn't load", and the dev server fully reloaded the page each time. It now draws nothing until it has a box, and resizes with its own
  box. Reproduced in a Studio-origin frame, and the fix was proven there (a site gets it on its next build: the kit is copied in at scaffold).

## Follow-up 2 (2026-12-04): each section shows the moment it is done, measured on real builds
Before (two real builds): a card's live page first loaded in 25–100 s, `code` came in 1–3 bursts at the end of a section, `checking` took 15–30 s on one
shared type checker, so a page's sections were released together and the card showed the page only once it was whole.
- **Site compiled before the frames** (`site-worker.ts` `startLive`): `/` is fetched once before `site.live`. Wide cards load their page as soon as the site
  answers (`page-card.tsx`). Measured: Home 0.2–1.8 s, other pages 12–16 s (was 25–100 s).
- **Code streams as it is written** (`agent.ts` `eager` → `CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING`, which the bundled Claude Code reads as "send
  `eager_input_streaming` on every tool"; `build-run.ts` drafts every 0.8 s, the file's real end sent with `checking`, `sentLen` per try). Measured: a code
  event every ~1.2 s while a section is typed (was 1–3 at its end).
- **Type checks** (`live-types.ts`): warmed whatever the checks setting, two threads (`STUDIO_TYPE_THREADS`), each check to the least busy, each slow check logged
  in `build.log`. Measured median 5.6 s with two threads (one thread: 11–12 s, up to 10 queued). The header and footer, checked first while both threads
  load the site's types, still take 34–42 s.
- **The card plays each landing** (`site-page-live.tsx`): placeholder + Queued/Writing chip → its code typing (Writing, Checking, Fixing) → Written ✓ →
  wiped away upward once the bridge says the real section replaced its stub (`studio-bridge.tsx` `stub`) → a ring. One landing at a time per card, in the
  order the sections were done. Panels stop where the next one starts. A custom section is named by its id, never "Section".
- Seen live (florist build): Home's Intro, Story, Call to action and Timeline each landed on their own while the others were still Checking.
