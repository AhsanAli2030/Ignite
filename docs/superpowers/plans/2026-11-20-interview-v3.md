# Interview v3 (answers as controls) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The real interviewer names a control beside each question and the real API stores it and applies the three shapes of a pick, so the approved web prototype (commit 0227b964) works against the real backend as it does against the mock.

**Architecture:** One `ask` tool with a loose `control` field, checked with the shared readers in `studio/shared/src/ask-control.ts`; the API stores `control` and `focus` on `Message` and applies a pick from the question's stored effects; nothing in the UI moves. Tasks 2 to 6 own files that do not overlap and run in parallel after Task 1.

**Tech Stack:** TypeScript, bun (tests: `bun test`), zod, NestJS + Prisma 7 (MySQL), Next.js, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-20-interview-v3-design.md` (read "API contract and schema", "Settled after the builder check" and "UI Contract").

## Global Constraints

- Worktree `/home/festerduck/dev/chi/CodeCraftStarter-interview`, branch `abdulrehman/2026-11-20-interview-v3`. Paths below start at `studio/`.
- **Never** run `prisma:push`, `prisma migrate`, or anything that writes to a database. **Never** run the real model or start the real API. `prisma:generate` is allowed (it needs no database).
- Do not read any `.env` file. Do not run `bun install` at the repo root (it rewrites `bun.lock`).
- No edits under `web/src/creature/`. Never hand-edit `web/src/kiln/kiln.css` (it comes from `bun run kiln:sync`).
- A stored or emitted `control` / `focus` is present or absent, never `null` or `''`: the tests compare whole rows and events.
- No model name in code.
- No tests per step (project rule). Each task keeps the existing tests that pin what it changes green, adds the tests named in it, and ends by running the listed commands.
- Each task ends with one commit of its own files, the message in the repo's style (`feat(studio-api): …`), ending with the line `Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>`.
- A task edits only the files it lists. If a listed command fails in a file another task owns, report it; do not fix it.

## Review Focus

1. The model gives `on` / `at` as indexes into its own list while some answers were dropped (a blank label, the review chip, more than the kind allows): the control is remapped to the answers that were kept, never off by one and never a crash. Test in Task 2.
2. A `multi` pick whose `options` arrive unsorted, repeated or out of range: sorted when valid, otherwise read as typed with nothing applied. Tests in Tasks 1 and 3.
3. A message stored before this change with two or three lead lines: its lead still shows (`STORED_LEAD_LINES`). Test in Task 1.
4. `options: []` ("None of these"): nothing is written, the turn runs, and the interviewer is told none was wanted. Test in Task 3.
5. A control of the wrong shape, sent twice: the question still reaches the page and can be answered (no control, or `words` when it has no answers). Test in Task 2.

---

### Task 1: Shared readers and limits (runs first; everything else consumes it)

**Files:**
- Modify: `shared/src/ask-control.ts`, `shared/src/interview-say.ts`
- Test: `shared/test/ask-control.test.ts` (new), `shared/test/interview-say.test.ts`

**Interfaces — Produces:**
```ts
// ask-control.ts
export function readPick(raw: unknown): AnswerPick | null;   // { message, option } | { message, options (sorted ascending, each once, may be empty) } | { message, value }; else null
export function maxAnswers(kind: AskKind): number;            // choice 4, confirm 2, multi 6, scale 5, words 3, number 0
export function controlSaid(control: AskControl, suggestions: string[], details?: (string | null)[] | null): string;
// interview-say.ts
export const ASK_LIMITS = { leadLines: 1, leadWords: 20, questionWords: 14, suggestionsMax: 4, labelWords: 8, detailWords: 16, noteWords: 8 } as const;
export const STORED_LEAD_LINES = 3;                           // readAskLead reads up to this many
export function overLimit(piece: { lead?: string[]; question: string; suggestions: { label: string; detail?: string }[] }, kind?: AskKind): string | null;   // answers held to maxAnswers(kind ?? 'choice'), a "Decide for me" counted among them as today
```

`controlSaid` output, one line, exact forms:
- choice / confirm / words: `Answers: 1. Ask them to rebook (They get open times that week) | 2. Charge a £20 fee`
- multi: the same, prefixed `Answers, any number (you proposed 1, 3): `
- scale: prefixed `Answers, a scale from least to most (you proposed 2): `
- number: `Answer: a number of minutes, 15 to 90 in steps of 5 (you proposed 45)`
- words with no answers: `Answer: their own words`

- [ ] Implement the three functions and the limit changes.
- [ ] `ask-control.test.ts`: `controlFault` (one valid and one faulty per kind), `readAskControl`, `controlOf` (stored, the Yes/No guess, a plain line), `isQuestion` (a number, bare words, a plain line), `answerText` (each kind, `options: []` is `'None of these'`, a pick the control cannot make is null), `readFocus`, `readPick` (the three shapes; `options: [2, 0]` comes back `[0, 2]`; `[1, 1]`, `[-1]`, `[1.5]`, a string, both `option` and `options` are null), `maxAnswers`, `controlSaid` (the five forms above).
- [ ] `interview-say.test.ts`: the pinned numbers (lead 1, question 14), `readAskLead` still reads a stored 3-line lead and refuses 4, `overLimit` allows 6 answers for `multi` and 5 for `scale` and refuses 5 for `choice`.
- [ ] Run `bun test test/ask-control.test.ts test/interview-say.test.ts` in `shared`: all pass. Commit.

### Task 2: The interviewer's tools, transcript and prompts (app and website)

**Files:**
- Modify: `builder/src/interviewer.ts`, `builder/src/site/interviewer.ts`, `builder/prompt/interviewer.md`, `builder/prompt/site/interviewer.md`
- Test: `api/test/interviewer-prompts.test.ts`, `api/test/interview-engine.test.ts`

**Interfaces:**
- Consumes (Task 1): `controlFault`, `readAskControl`, `readFocus`, `maxAnswers`, `controlSaid`, `overLimit(piece, kind)`, `ASK_LIMITS`.
- Produces: the printed line `{ type: 'ask', question, lead, dimension, suggestions, details, label, about, control?, focus? }`; the input's transcript items accept `suggestions?: string[]`, `details?: (string | null)[] | null`, `control?: unknown`; `picked` accepts `{ option: number; applied: unknown[] } | { options: number[]; applied: unknown[] }`.

Per the spec's "The interviewer's tools":
- [ ] `ask` schema: add `control: z.unknown().optional()`, `focus: z.string().optional()`; `required` unchanged. Describe the six kinds in the tool description.
- [ ] `ask` handler, after today's checks, in this order: the kind (the control's when it is one of the six, else `choice`); answers kept as today then cut to `maxAnswers(kind)`; `on` and `at` moved from the model's own indexes to the kept answers' places (a dropped `on` entry goes; a dropped `at` is a fault); `controlFault` sent back once (own counter), a second fault accepted with no control, or `{ kind: 'words' }` when no answers are kept; no control and no answers prints `{ kind: 'words' }`; `focus` kept when `readFocus` reads it. `control` and `focus` are in the printed line only when there is one.
- [ ] `preview_answers`: after a `multi`, every kept option has a set and every patch is an append (`path` ends `.-`) or a removal by its words, else sent back once; a second faulty call prints `{ type: 'effects', effects: [] }`.
- [ ] `baseInput` transcript items and `told`: a line of Studio's with suggestions or a control is followed by `controlSaid(...)` on its own line. `context`: `<picked options="1, 3">` for a `multi` (1-based, as `<picked option="2">` is), and for `options: []` the words that the person wants none of them.
- [ ] Both prompts: a section "Choose the control" (when each kind fits, one example each); one lead line, a 14-word question, answers by kind; a proposal of several things is a `multi` with each on (the alerts and reports turn, the demo people, a website's pages), not lead lines; the wrap-up in one lead line; `preview_answers` for a `multi`, and none after a `number` or a `words` with no answers.
- [ ] Tests: update the pinned numbers and the ask-line shape; add: a `multi` with 6 answers is kept whole; `on: [0, 2]` with answer 1 dropped as blank becomes `on: [0, 1]` (Review Focus 1); a faulty control twice gives a line with no `control` and, with no answers, `{ kind: 'words' }` (Review Focus 5); `told` prints the `controlSaid` line; `<picked options="1, 3">`.
- [ ] Run `bun test test/interviewer-prompts.test.ts test/interview-engine.test.ts` in `api` and `bun run typecheck` in `builder`: pass. Commit.

### Task 3: The API: store, pick, transcript, schema

**Files:**
- Modify: `api/prisma/schema/studio.prisma`, `api/src/generated/prisma/**` (by `bun run prisma:generate` only), `api/src/prisma/schema-check.ts`, `api/src/studio/interview-ask.ts`, `api/src/studio/interview.service.ts`, `api/src/studio/site/site-interview.service.ts`, `api/src/studio/projects.service.ts`, `api/src/studio/projects.controller.ts`
- Test: `api/test/interview-turn.test.ts`, `interview-preview.test.ts`, `interview-edit.test.ts`, `schema-check.test.ts`, `interview-harness.ts`

**Interfaces:**
- Consumes (Task 1): `readPick`, `AnswerPick`, `readAskControl`, `readFocus`, `maxAnswers`, `answerText`, `STORED_LEAD_LINES`. (Task 2's printed line: read `control` and `focus` from it as unknown.)
- Produces: `Message.control Json?`, `Message.focus String?`; `messageView` and `question.done` carry them when present; `applyPick(...): Promise<{ option: number; applied: BriefPatch[] } | { options: number[]; applied: BriefPatch[] } | null>`; `transcriptOf` rows of Studio's carry `suggestions`, `details`, `control` when they have them.

Per the spec's "The API":
- [ ] Schema: the two columns; `prisma:generate`; `ADDED_COLUMNS.Message` gains `control`, `focus` (the test's count is 7).
- [ ] `interview-ask.ts`: delete the local `AnswerPick` and `readPick` (import the shared ones); `Asked<D>` gains `control?`, `focus?`; `askedOf` cuts to `maxAnswers(kind)`, reads the control against the kept answers (unreadable: dropped; no answers and no control: `{ kind: 'words' }`) and the focus; `sayAsked` stores and emits them when present; `applyPick` as the spec's three branches; `transcriptOf` adds the three fields.
- [ ] `projects.service.ts`: `addMessage` stores `control` and `focus` (undefined when absent); `messageView` returns them when present. `projects.controller.ts`: the shared `readPick`.
- [ ] Both services: pass the pick result to the interviewer as `picked`; `FALLBACK` said with `control: { kind: 'words' }`.
- [ ] Tests: update the whole-row and whole-event comparisons; add: a `multi` pick `{ options: [2, 0] }` whose text is `answerText` applies option 0's set then option 2's in one write and clears the effects; one picked option with no set applies nothing and is read as typed (Review Focus 2); `{ options: [] }` with the text `None of these` writes nothing and returns `{ options: [], applied: [] }` (Review Focus 4); a `{ value }` pick applies nothing; the transcript row of a `multi` question carries its control; the fallback question is stored with `{ kind: 'words' }`.
- [ ] Run `bun test test/interview-turn.test.ts test/interview-preview.test.ts test/interview-edit.test.ts test/schema-check.test.ts test/interview-runs.test.ts test/interview-save.test.ts` in `api` and `bunx tsc --noEmit -p .` in `api`: pass. Commit.

### Task 4: End-to-end specs of the Brief view and the interview turn

**Files:**
- Modify: `web/e2e/tests/brief-view.spec.ts`, `web/e2e/tests/interview-turn.spec.ts`, `web/e2e/brief-view-kit.ts`
- Setup: `bun install --frozen-lockfile` in `web/e2e` (its own lockfile); run with `E2E_PORT=3274`.

- [ ] Rewrite every assertion that reads the old Question part (`.k-question`, `.k-option`, `.k-answered` while the interview goes on) against the new parts: `.k-ask__q`, `.k-tile`, `.k-dial`, `.k-answer-send`, `.k-starters`, `.k-trail__chip`, `.k-made__row`. The scripted Harbour interview now asks, in order: choice ("Ask them to rebook" first), number, multi, confirm, scale, words (`web/src/lib/mock/studio/interview-script.ts`). Keep what each test proves; a test whose subject no longer exists (answers listed as rows during the interview) is rewritten for the trail's chips.
- [ ] Add to `interview-turn.spec.ts`: each of the six kinds answered by pointer and by keys sends the right pick (read the request body); a `multi` toggle shows and hides its ghost; the dial steps with the arrow keys and sends with Enter; the project `fieldnote` (a question with no control) is drawn as tiles and answers.
- [ ] Run `E2E_PORT=3274 bunx playwright test --project=desktop tests/brief-view.spec.ts tests/interview-turn.spec.ts` in `web/e2e`: pass. Commit.

### Task 5: End-to-end specs of websites and motion; the old Question part goes

**Files:**
- Modify: `web/e2e/tests/site.spec.ts`, `web/e2e/tests/motion.spec.ts`, `web/e2e/tests/conversation.spec.ts`, `web/src/app/(studio)/dev/kiln/gallery.tsx`, `web/src/components/studio/thread/thread.tsx`
- Delete: `web/src/components/kiln/question.tsx` (and the `k-question` / `k-option` rules in the Kiln part that holds them, through `merge.py` and `bun run kiln:sync`, if nothing else uses them)
- Setup: `bun install --frozen-lockfile` in `web/e2e`; run with `E2E_PORT=3276`.

- [ ] Remove the gallery's `#question` specimen and `Question` / `useAnswerKeys` wherever they are still imported (`thread.tsx`'s `answers` prop goes if nothing passes it). `bunx tsc --noEmit -p .` in `web` is clean and `bun test src/components/studio/kiln-boundary.test.ts` passes.
- [ ] Rewrite the assertions in the three specs that read the old part, as Task 4 does, for the website interview (the mock's website asks a choice, words, a multi, a choice) and for the motion checks (a key answer still animates nothing; a pointer answer's tile takes the picked state).
- [ ] Run `E2E_PORT=3276 bunx playwright test --project=desktop tests/site.spec.ts tests/conversation.spec.ts` and `--project=motion tests/motion.spec.ts` in `web/e2e`: pass. Commit.

### Task 6: Kiln's record of the new parts

**Files:**
- Create: `design/kiln/project/components/Ask/preview.html`, `design/kiln/project/components/Ask/README.md`
- Modify: `design/kiln/README.md` (the parts table gains `ask`; the palettes section gains the one exception: inside the open question heat is also on what the person is about to hand over), `design/screens/SCREENS.md` (the interview screen is `interview-v3.html`), `docs/superpowers/specs/2026-11-18-character-palettes-design.md` if it is in this branch (the same exception, one line under "What would make it a failure")

- [ ] The preview shows every control kind, the trail, the thought line and the made rows in dark and light, with the exact markup the React parts render (`web/src/components/kiln/ask.tsx`, `answer.tsx`, `dial.tsx`). The README lists each part's classes, states and `data-*` hooks, its keys, and its reduced-motion behaviour, as the other components' READMEs do.
- [ ] Open the preview headless (the harness `design/kiln/tools/harness.mjs` if it runs here) and look at it. Commit.

## Added 2026-11-20, on the person's word

The person, while Tasks 2 to 6 ran: "you will not stop until all the things asked are done. Decide for me if anything and note it. you will not cut corners and never be lazy and make the best possible implementation." So nothing below waits for a review, and each call I make for them is written in the spec's section "Decided for the person".

- One checkout allows one `next dev` (`.next/dev/lock`). End-to-end runs reuse the mock server on port 3272 (`E2E_PORT=3272`), one run at a time: Task 5 runs after Task 4, Task 9 after Task 5.
- The schema is applied to a throwaway database only (Docker `interview-v3-mysql`, `127.0.0.1:3418`, removed at the end). The real Studio's database is not touched by this work; it gets the two columns when the branch lands through the person's own update.

### Task 8: A 3D character's hands follow its sparks

The spec left "the 3D bodies' hands do not move with the sparks" as a call of mine; held to "no corners cut", it is one. A small hook in the creature's code, written down for the session that owns it (as the palettes' heat hook was).

**Files:** `web/src/creature/drive.ts`, `web/src/creature/live.ts`, `web/src/kiln/kiln.d.ts` (the optional method on `KilnCinderLive`), `web/src/hooks/character.ts` (forward it), `web/src/components/studio/thread/play.ts`, and the merge notes in `docs/superpowers/specs/2026-11-18-studio-characters-design.md` ("Merge notes: the creature's code").

**Interfaces — Produces:** `juggle?(on: boolean): [[number, number], [number, number]] | null` on the character's interface: `on` raises its two hands into the juggling pose (a new `HandPose` `'juggle'`, the hands alternating a little, one beat apart) and returns where the two hands are on the page (viewport px, left then right); `false` lets them go. Cinder (flat, no hands) has none.

- [ ] The pose and the input flag in `drive.ts`; the method in `live.ts`; forwarded by `hooks/character.ts`.
- [ ] `play.ts`: while it has sparks in the air it asks for the pose, and a spark leaves from and lands in the hand the body says it has there (`hold` uses those points when the body gives them; else today's estimate).
- [ ] Films of Gather, Clinker and Bisque juggling: each catch lands on a hand. The `creature` Playwright project still passes. The merge notes list the four touched places.

### Task 9: The bad states of the new rail, as end-to-end tests

**Files:** `web/e2e/tests/interview-states.spec.ts` (new).

One test for each row of the spec's "Bad states" table that a browser can show against the mock: a control the page cannot read is drawn by the fallback and answers; a typed number outside the range is sent as words; a `multi` with nothing on sends "None of these"; a second press while one is read does nothing; a turn that fails (the mock's forced 500) gives the words back to the composer, fades the sparks and sends the character home; the stream dropping mid-wait is followed to the question; a reload mid-wait replays to the same hot chip and rows; a second tab follows the first tab's turn; the person typing during the wait is never covered and loses nothing; reduced motion shows no `.s-spark`; a phone (390px) shows every control with no sideways scroll. Each with the character on the page.

### Task 10: The hands-on pass (the coordinator)

- [ ] Frame sequences (10 frames a second) of one real-length and one long wait for each of the four characters, dark and light, and one under reduced motion, read frame by frame for: a spark or the character over an answer control, the composer's text or a chip being read; a spark that lands away from its piece; a hand that is not where a catch lands; a jump in the rail's height. Fix what is found, properly.
- [ ] The real backend, end to end: the schema pushed to the throwaway database; the API of this branch started against it; the web in real mode; one whole interview in a browser on the generation model through the Claude Code engine (the machine's own sign-in; no key is read): every stored question has a valid control or draws by the fallback, at least three kinds are used, a `multi` pick and a number are answered, and the brief records them.

### Task 7: Landing checks (the coordinator, after Tasks 2 to 6)

- [ ] `bun test` in `shared`; `bun test test/` in `api`; `bun run typecheck` in `builder`; `bunx tsc --noEmit -p .` in `api` and `web`; `eslint` on the changed folders in `web`.
- [ ] One full `E2E_PORT=3274 bunx playwright test --project=desktop` in `web/e2e`; fix what this work broke.
- [ ] One review of the whole branch by a fresh reviewer; fix what is Important, park what is Minor.
- [ ] The real run is Task 10. The real Studio's own database and server are the person's to update when the branch lands.
