# Studio plan: a page, zoomed into

Date: 2026-11-13. Status: UI approved by eye on a prototype; ported to `feature/plan-page-zoom`, not yet merged. Target branch: `abdulrehman/2026-11-05-studio-redesign`.

## Why

A plan waits for approval as a map of pages. In Simple a press on a page did nothing (`plan-view.tsx`: `onPick` only worked in Technical, where it opens the spec file). A person who wants to look closer at one page before approving had nowhere to go.

## Goals

1. In Simple, a press on a page takes the person into that page, and back, without leaving the map.
2. What is there answers: what is on this page, what happens from it, what does it keep, and is anything open.
3. What the person says next is about that page (and the part or step they pressed).

## Non-goals

- Technical stays as it is: a piece opens its spec file.
- No second level (zooming into a part or a step).
- No real generation of the closer look (see "Not built").

## Anti-goals (each was built and rejected by the person, 2026-11-12 and 13)

- **A text card or list** (sections, fields, sentences): "we do not want this kind of text-based representation".
- **A picture of the page's UI** (the Build's `PageMini` drawn large, or parts in the app's look): "it makes the whole canvas look bad", "half baked page".
- **Document chrome** (a title block, section headings, a side panel, a footer): "useless headers", "zooming into a new UI".
- **Many kinds of thing at equal weight** (parts, fields, steps, a walk-through, questions, neighbours as separate lanes): "bloated".
- **Content at a fixed size in a corner of the canvas.**
- **Type that changes size from page to page.**

## Decided with the person

| When | Decision |
|---|---|
| 11-12 | The piece opens in place; the composer carries a chip "About <page>" |
| 11-12 | A zoom, not a card over a dimmed map |
| 11-13 | The zoom lands on a map of the page, made of what the app's map is made of |
| 11-13 | The page's job: what happens here, and what to decide |
| 11-13 | Diagrams, not text: the page's parts as ghost blocks, workflows as lines; "not so clear", never the app's UI |
| 11-13 | The diagram fits and is centred on its canvas by default |
| 11-13 | The closer look comes over for the mock only; against the API the page is drawn from the plan alone |

## What it is

### The zoom

- A press on a page's piece (or Enter on it) moves the camera into the piece. The page's diagram lies inside the piece: zooming in makes it large while the app's map goes past the pane's edges and fades.
- Both ride one move: the map is transformed so that the piece lands on the page's frame, the diagram so that the frame starts on the piece. The piece and the frame keep the same corner and width through the whole move. The scale is uniform, so nothing is stretched; the frame is the longer of the two.
- 280 ms, `var(--ease-out)`, transform and opacity only; the cross from one to the other takes the first 180 ms. The way out is the same move back, onto the piece of the page shown then.
- Opened from the keyboard nothing moves, in or out. With reduced motion it is a fade.
- While zoomed the map is `inert` and is given back exactly as it was (also when the view goes away mid-zoom).

### The diagram

Made of pieces, lines with a verb, and dashed marks. Its words are names and labels only.

- **The page**: a dashed frame with the page's icon, name and who it is for (its lane). In it, the page's parts stacked in the plan's order. Each part is a ghost of its kind: counts as tiles, a list as rows, a table as a grid, a search as a field, a form as fields and a button, a week as columns; bars where words will be. Outlines in Kiln's neutrals, never the app's look. A list or table that is cut fades out.
- **What happens**: from the part where it starts, a line with its verb to the state it leads to. A step this page's people take is followed on; a step someone else takes shows who, where it leads, and a dashed way on if it continues. The rule on a step (amber) and what it sets off are small labels under its verb. Verbs, arrows and states of the steps out of one state line up in columns.
- **What it keeps**: the page's records beside the frame, joined by one line into it. Each has its colour (the map's six), its name and how many details it keeps; pressed, it opens to every detail, with a kind where that says something (date, money, yes or no, the record it points to, its choices).
- **The journey**: the pages people come from above the frame and the pages they go to below it, on a line with the map's verb. Pressed, the camera is on that page.
- **What is open**: a small dashed mark on the part it concerns (or on the frame's head for the page as a whole), with a count. Pressed, a popover under that part's lines says what the plan leaves open, each with the change that would settle it as a button. The other parts go back while it is open. Esc closes it first; a press elsewhere closes it.

### Fit

The diagram is laid out at its own size, then drawn between 0.7× and 1.15× so that it fits the pane with 24px of air, and set in the middle both ways. It is fitted as each page is drawn and again whenever the pane or the diagram changes size (its lines arrive, a record opens), easing to the new fit. Below 0.7× the board scrolls. The narrow range keeps the words near one size from page to page.

### What is said next

- While zoomed the composer shows a chip "About <page>" that can be removed.
- A press on a part or a step narrows it ("About Today › the list", "About Today › Cancel") and puts the cursor in the composer. A second press clears it.
- A press on a change offered by a mark sends its sentence as the person's own words, through the composer's own path (so while Studio plans it is queued, as typed words are). The mark counts down and the note reads "Asked for: <change>".

### Keys

`Esc`: closes an open mark, else zooms out. `←` `→`: the page before and the next (reading order: lane by lane down the journey, Sign in last), at once. `Tab`: the ways out, then parts, marks, steps, records, neighbours. Arrow keys are left alone while typing.

## Data

**From the plan** (nothing new is read): the map (`MapData`: nodes, sections, records, edges, verbs, lanes, look) and the data model (`SpecModelView`: `workflows`, `roles`, `entities`), read with `useSpecModel` once a page is zoomed into.

- A page's record is the first its sections use; its steps are the `stateMachine` workflow whose `subject` is that record.
- "This page's people" is the role of the page's lane.
- A role expression's group other than `@STAFF` (`@FRONT`) is declared in `backend.groups`, which the model does not carry. It is read as the roles whose name starts with it. This is a guess and is marked so in the code.

**The closer look** (`lib/studio/closer.ts`), mock only:

```ts
type CloserAsk = { on?: string; q: string; fixes: { label: string; say: string }[] };   // on: a part's kind; none: the page
type CloserPart = { steps?: string[]; acts?: { label: string; to: string }[] };        // steps: workflow actions; to: a state, or what comes of it
type PageCloser = { parts: Record<string, CloserPart>; asks: CloserAsk[] };            // parts by kind
```

`GET /projects/:slug/spec/closer?page=<id>` → `PageCloser | null`. The mock answers Harbour's eight pages from `lib/mock/studio/harbour-closer.ts` (written by hand from Harbour's plan) after 1.6 s, and null for anything else. The page asks only in mock mode (`usePageCloser`: `enabled && MOCK`).

With no closer look (every page against the API, a website's page, another project): the steps this page's people can take hang on the page's main part (its first list, table, form or week), and there are no marks.

**What is sent**: `POST /projects/:slug/spec/edit` body `{ prompt, page?, section? }`. `page` is the zoomed page's path; `section` is the pressed part's id, `step:<action>`, or `act:<part>:<label>`. The API reads `prompt` and no more today (its body is an untyped record, so the extra keys are ignored, not refused).

## UI Contract: a page of the plan, zoomed into

UI approved: 2026-11-13

| Screen | Route | Key components |
|--------|-------|----------------|
| Plan view, Simple, a page zoomed into | `/p/[slug]?view=plan` | `views/plan-page-zoom.tsx` (`PlanPageZoom`, `Ghost`), `views/plan-view.tsx` (the press, the model read, the chip's page), `views/plan-view.css` (`s-pm`, `s-pg`, `s-gh`, `s-flow`), `frame/workspace-frame.tsx` (`setAbout`, `focusComposer`, `say`, the chip), `thread/plan.tsx` (`edit(text, about)`), `lib/studio/api.ts` (`usePageCloser`, `useEditSpec`), `lib/studio/closer.ts` |

Mock seam: `lib/mock/studio/harbour-closer.ts`, `app/api/mock/studio/projects/[slug]/spec/closer/route.ts`.

**States**
- Closer look being read (mock): the diagram from the plan is there at once; beside the frame's head a live dot and "Studio is taking a closer look"; lines and marks arrive and the diagram eases to its new fit.
- No closer look: plan-only diagram, no marks.
- A page with no record, or a record with no workflow: no lines. A page with no parts: the frame and its head.
- A website's page: its sections as ghosts, its form as what it keeps, its neighbours; no lines.
- A change asked for while Studio plans: queued; if the person then stops Studio, the words come back to the composer and the note still reads "Asked for" (known, small).
- Simple → Technical while zoomed: the zoom goes at once and the map is as it was.
- A narrow pane: what it keeps goes over the page; the board scrolls below 0.7×.

**Rules kept**
- No selector in the view's stylesheet reaches a Kiln class (`kiln-boundary.test.ts`): Kiln's icons carry the view's own class.
- The mock route is behind `mockRoute` (`gate.test.ts`).

## Not built

- **Real generation of the closer look.** It needs a format in the spec, an API read and a generation pass (Sonnet at medium effort, by the standing rule), with a decision on when it runs (with the plan, or on first zoom). Until then the marks and the per-part lines exist in the mock only.
- **Acting on `page` and `section`** in a plan edit.
- **The model's role groups**, in place of the name guess.
- The camera travelling between pages on `←` `→` (it crosses in place).

## Checks

`e2e/tests/plan-zoom.spec.ts` (desktop project, against the mock): the camera in and out holds the piece and the frame together; the diagram is centred and inside the pane on every page; Today's parts, lines, records and neighbours; a mark opens without moving a part, its change is sent and counted, Esc order; picks narrow the chip, move the cursor, and are sent; keyboard open, paging and focus; reduced motion; Technical unchanged; a website's page; no console errors. Rule tests: `kiln-boundary.test.ts`, `lib/mock/gate.test.ts`.
