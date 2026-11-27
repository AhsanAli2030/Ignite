# Plan-mode interview, the interview film, the Brief drawer and the build film (apps)

> **2026-11-27:** the motion, the poster, the scene grammar, the role cards, Approve → Build and the app Ready card are now set by `2026-11-27-studio-motion-and-variety-design.md` §3 (UI Contract); where this note differs, that one wins.

Date: 2026-11-24. Branch: `ahsan/2026-11-24-studio-canvas`, on Abdul Rehman's tip `438b249c`
(`origin/abdulrehman/2026-11-24-studio-canvas`; a backup of the uncommitted tree was taken before the work began).
Scope: **apps only**. Websites keep today's interviewer (one question a turn), their Brief split (BriefDoc beside the
FlowMap) and their Build view.

This is the one design note for the four lanes of the request (the interview, the interview film, the layout, the build
film). The lane designs and the independent checks of them were written against `438b249c`; what matters of them is copied
here, with the checkers' corrections applied. Where a lane design and this note differ, this note wins.

**Updated 2026-11-25 (Ahsan): ask first, then plan.** After trying it, the interview "continued on its own": the open run
wrote the whole Brief with Studio's defaults and asked only what had no safe default, so it almost never asked. It now
reads, says what it understood, asks, and writes the plan only after the answers, in **at most two rounds**. Section 2.3
holds the decisions and 2.4 the flow; statements below that this overturns are marked **Superseded 2026-11-25** and kept
as history. Plan: `~/.claude/plans/1-in-this-i-ticklish-honey-of-f1a6b0cd-6444-440c-b756-f79403985f4f.md`.

## 1. What the person asked for

Ahsan (product owner), 2026-11-24, four changes to Studio's app flow:

1. **The Brief view.** The Brief document column beside the canvas goes; the canvas takes its space.
2. **An interview like Claude Code's plan mode.** The person writes what they want; Claude asks **at most one round** of
   questions, only when it genuinely needs to (none when the description is complete), then writes the complete Brief.
   Today it is one question per turn, 7 to 12 turns (`studio/builder/src/interviewer.ts`, with the tools `update_brief`,
   `ask` and `preview_answers`), a prompt agenda and a `<progress>` line that keeps it asking, coverage pacing, a look turn,
   a demo turn, and "always ask about sign-in".
   **Superseded 2026-11-25:** "at most one round … then writes the complete Brief" became ask first, then plan, in at most
   two rounds (2.3).
3. **The interview film.** While Claude works, the canvas plays a self-explanatory animated film of the app, in words
   anyone reads: the app's name and what it is, then its big modules, then its roles, then the workflows inside each
   module. The character performs it; the chat shows Claude thinking. The schema, the compiled workflows, the look and the
   demo rows are **prepared in the background but not shown**. Afterwards the person can ask for changes, and the film
   updates. Today the Brief canvas draws the technical world (workflows, tables, site map, look, demo data), and the LOOK
   job starts only after many turns.
4. **The build film after Approve.** "Database is being created" (the tables animate, gated on the real database push),
   then the demo data, the look, the site map, the pages, the launch. Today the Build view performs nothing the Brief drew
   (`use-theater.ts` cuts at 0, `from-brief.ts newOnly`), and "data ready" is only a file the web cannot see.

## 2. Decisions

### 2.1 Ahsan's (2026-11-24)

- **Modules:** Claude names them, in a new optional `Brief.modules` (2 to 6 product areas). An older Brief has none, and
  the film works them out from its records.
- **The question card:** tabbed, like Claude Code's: one card, a tab per question and a Review tab, 2 to 4 answers with
  Studio's pick already chosen, and "Other"; the buttons *Let Studio decide*, *Next* and *Send answers*.
- **At most 4 questions, exactly one round.** After the answers Claude always finishes; a blank answer keeps Studio's pick.
  **Superseded 2026-11-25:** at most 4 questions a round, at most two rounds (2.3). A blank answer still keeps Studio's pick.
- **Sign-in:** when the description does not say, Studio decides (staff are invited by an admin; customers and the public
  sign up themselves) and lists it under "Studio decided". A complete description gets no question at all.
  **Superseded 2026-11-25:** sign-in is asked when the description leaves it open, with that recommendation as the pick;
  "Studio decided" names it only when it was neither said nor asked. A complete description still gets no question.
- **Coordination:** build on Abdul Rehman's latest tip; bulk code in new files; small, named hooks in his files; Ahsan
  tells him which blocks we touch (section 7).

### 2.2 The planner's defaults (Ahsan's to overturn at review)

- The Brief is a **non-modal drawer, closed by default** (`?sheet=brief`).
- **The look is not shown during the interview**: no swatches and no "Try another look" on the app's card. The person
  changes the look by typing in the chat. (Still true. Since 2026-11-25 the look's feel or brand may also be *asked* in a
  round; it is still not *drawn* before Approve.)
- After the interview, **words in the chat are change requests**.
- **No database before Approve**, so "Database is being created" is true when it is said.
- The film stays in **Studio's colours** until the Build's Look scene.
- **At rest the camera stays on the last scene played** (no flight back to an overview).
- **No new test suites** (the repo's CLAUDE.md: no TDD). Existing suites are updated so they stay green.

### 2.3 Ahsan's (2026-11-25): ask first, then plan

- **Ask first, then plan,** like Claude Code before it writes a plan: read the idea, show what was understood, ask about
  everything important that is unclear (usually 2 to 4 questions), and write the plan only after the answers. Zero
  questions only when the description truly settles every topic below. "Everything should not be thought by himself."
- **Up to 2 rounds** (`MAX_ROUNDS = 2`): round 1 at most 4 questions; a short round 2 (at most 4) only when the answers
  opened something new, never again what round 1 asked; round 2's answers always finish.
- **Topics:** sign-in and accounts, the look and the brand, roles and what each may do, workflows and rules may all be
  asked. The demo data stays Studio's (never asked).
- **Animation:** a sticky plan-mode stepper in the chat (Reading your idea · Questions (n) · Writing the plan · Follow-up
  (n), only when asked · Ready to build), the read-back typing in, the questions sliding in one by one, each answer flying
  to the canvas piece it is about, and the film playing while the plan is written.
- **Prep:** the LOOK (look and demo data) starts after the run that writes the whole plan, not when the first round is shown.

### 2.4 The flow (as built, 2026-11-25)

1. **Open run** (`POST /studio/projects`, mode `open`): a 2 to 4 line read-back before any tool call, typed in on the page;
   then `update_brief` writes only the understanding, in film order (skeleton 1, the app's name, the one-liner in Studio's
   words, audience, context and industry, and the modules and roles the description makes clear). The canvas plays the
   intro, the modules and the roles meanwhile. Then `ask_batch` (round 1, at most 4); or, when nothing material is open,
   the whole Brief and `finish`.
2. **Answers run, round 1** (`POST :slug/answers`): apply the answers (a blank one is that question's Studio pick, which
   the run now writes), write the whole Brief in film order (the workflows play as later acts), then `finish`, or one
   follow-up `ask_batch` (round 2, at most 4, only new topics).
3. **Answers run, round 2:** apply, complete the Brief, always `finish` (no `ask_batch` tool).
4. The LOOK is asked for once per read (`lookOnce`), and starts only for a buildable Brief (`briefOpen`): in practice
   after the run that writes the whole plan. After `done`, words in the chat are change requests (an edit run with a reply).

## 3. What this overturns

These earlier written rulings are reversed for apps. Tests and mocks that encode them are **updated**, not worked around.
Each section below carries a one-line note pointing here.

- `2026-11-22-app-generator-merge.md` §4.3, ruling 1: "The interview is ours: one question a turn. His form is not wired."
  An app's interview is now one read and at most one round (his batched form, redrawn and narrowed to one round).
  **Superseded 2026-11-25:** one read, then at most two rounds (2.3).
- `2026-11-23-one-canvas-design.md` §3, decision 7 (the Brief canvas performs each turn's workflows, tables, screens, look
  and demo rows), decision 10 (workflows first, then the data model; the Build performs the workflows first) and
  decision 11 (the Brief's screens drawn as the site map before Approve). Decision 8's "nothing is drawn again at Approve"
  now holds only for what the film drew: the database, the demo data, the look and the site map are performed after Approve.
- `2026-11-23-brief-to-build-design.md` §1 (its interview statement, and "the Brief view's map shows them"), §3.3 (the Brief
  view's map is the plan's canvas; "how the Brief view is used does not change: the split and its folds") and §7.7 ("The
  Build view starts as the Brief's canvas": nothing is performed again at Approve).
- `2026-11-20-interview-v3-design.md`: its one-question rail and answer previews no longer apply to apps (websites keep
  them).
- `studio/README.md` §3.2's "Approve starts the look job again first; the build never designs a look itself": the Spec now
  starts beside a LOOK still running for its Brief and follows it (C8); Approve stops a LOOK made for another look key and
  queues none, and the Spec designs the look itself. §3.1, §3.2 and §3.3 were rewritten on 2026-11-25.

## 4. Contracts (single source of truth)

Verbatim from the approved plan, with the exact shapes the lanes need. `plan*` names already mean the Spec stage on the web
(`thread/plan.tsx usePlanHost`, `plan-run.ts PlanRun`), so the interview's new names say `batch`.

### C1 The Brief (`studio/shared/src/brief.ts`, `lint.ts`, `coverage.ts`)

- `moduleSchema = { key, label ≤40, summary ≤240 = '', roles: roleKey[], records: recordKey[] }`;
  `briefSchema.modules = z.array(moduleSchema).default([])` (right after `context`); `MODULES = { min: 2, max: 6 }`.
  A workflow belongs to a module through its `lifecycle.record`; every lifecycle record sits in exactly one module.

  ```ts
  export const moduleSchema = z.object({
    key,                                         // camelCase
    label: z.string().min(1).max(40),            // "Bookings", "Check-in", "Billing": the business's words
    summary: z.string().max(240).default(''),    // one sentence
    roles: z.array(key).default([]),             // Brief role keys
    records: z.array(key).default([]),           // Brief record keys
  });
  export type BriefModule = z.infer<typeof moduleSchema>;
  export const MODULES = { min: 2, max: 6 } as const;
  // briefSchema: ...context, modules: z.array(moduleSchema).default([]), roles, ...
  // demo.seed gains:
  checked: z.object({ ok: z.boolean(), errors: z.number().default(0), warnings: z.number().default(0) }).optional()
  ```
- `moduleProblems(b): string[]` → `[]` when `modules` is empty (old Briefs stay clean); else advisory `Modules` lint: a
  count outside 2 to 6, duplicate keys, unknown role or record refs, a lifecycle record in no module or in two. Never
  blocking. `APP_DOC.lintGroup` (doc-model.ts) += `Modules: 'how'`. The interviewer writes the modules before the roles
  and records they name (film order), so role refs are checked only once the Brief has roles, and record refs once it has
  records; otherwise every `update_brief` report would send the model a burst of advice (9 for Harbour's three modules)
  about what it is about to write. A finished Brief still gets every check.
- `modules` never invalidates prep: `lookKey`, `demoKey`, `seedKey`, the coverage `DIMENSIONS` and `APPROVE_AT = 85` are
  unchanged, and `modules` stays out of every one of them.
- `demo.seed.checked?: { ok, errors, warnings }` is the prelook's data check (C8). `describePatch('modules')` → "Areas:
  Bookings, Clinics, Billing".
- Older Briefs: the film derives modules (C7) and never writes them back.
- Coverage no longer measures what the person said (the interviewer's defaults reach 85 on their own): it stays only the
  line a buildable Brief crosses. `STAGES`, `DEPTH_QUESTIONS` and `questionsLeft` stop pacing apps; they stay exported for
  the per-turn interview (websites pace the same way in `site/coverage.ts`).

### C2 The interview protocol (`studio/shared/src/interview.ts`, `events.ts`, `patch.ts`)

**Shared types.**

- `MAX_ROUNDS = 2` (**2026-11-25**; was 1), `MAX_QUESTIONS = 4` a round (`SITE_MAX_ROUNDS` unchanged). `BATCH_KINDS =
  choice | confirm | multi | scale | number`: our AskControl kinds; the card's Other box replaces `words`. `BATCH_LIMITS =
  { headerChars: 16, optionsMin: 2, optionsMax: 4, scaleMin: 3, scaleMax: 4 }`. `FORM_LIMITS = { recapChars: 1200,
  summaryChars: 600, decided: 6, otherChars: 2000, noteChars: 4000 }` (the write caps).
- **Rounds (2026-11-25).** A questions form and its answers form carry `batch` (the round, from 1). Read leniently: any
  whole number from 1 reads; the cap (`MAX_ROUNDS`) is kept where the form is written (the API's delivery writes
  `batch = rounds asked + 1`). `roundsOf(messages) → InterviewRound[]` (`{ at, batch, recap, questions, answers: { at,
  answers, note } | null }`), oldest first: each questions form that reads, with the first answers form after it that
  answers it (by the questions message's id when the messages have ids, else by place). A round's `batch` is its **place**,
  so an older form that said 1 for every round still counts right. `interviewStateOf` reads the **latest** round: a second
  round asks and is worked on exactly as the first.
- `batchQuestionSchema { id, header (the tab label), question, lead, dimension, about, control, suggestions ≤4, pick }`:

  ```ts
  batchSuggestionSchema = { label: string 1..60, detail: string ≤160 = '' }
  batchQuestionSchema = {
    id: /^[a-z][a-zA-Z0-9]*$/ ≤40,  header: 1..16,  question: 1..240,  lead: ≤240 = '',
    dimension: DimensionKey | SiteDimensionKey,  about: '' | 'page:<screen>' | 'role:<role>' | 'rec:<record>',
    control: unknown → AskControl (first read as a per-turn question's is: JSON text is the object it holds, parseControl;
             `on`, `at` and the number fields may be text, looseControl; then readAskControl against the suggestions' labels),
    suggestions: batchSuggestion[] ≤4 = [],  pick: int ≥0 | null = null,
  }
  // refine: no "Decide for me" among the answers (the card has Let Studio decide); the kind is in BATCH_KINDS; answers:
  //         choice 2–4, confirm 2, multi 2–4, scale 3–4, number 0; the control reads (controlFault); choice and confirm
  //         need `pick` in range
  // transform: control → the AskControl it reads as; pick → null on multi/scale/number (they keep the pick in the control:
  //            multi `on`, scale `at`, number `value`)
  ```
- `batchAnswerSchema { id, selected[], value?, other }`; a question absent from the answers is blank, which is Studio's
  pick. `answersBodySchema { questionsId, answers ≤4, note ≤4000 }` (each answer's `other` ≤2000).
- Helpers: `studioPick(q)` ("Ask them to rebook", "The patient, The physio", "45 minutes"; a multi proposing nothing is
  "None"), `answerWords(q, a?) → { words, studio }`, and `answersText(questions, answers, note = '', batch = 1)` rewritten
  on `answerWords` ("Header: words", "Header: Studio’s pick (words)", "Also: note"); a follow-up round's (`batch` ≥ 2) lines
  are headed "Follow-up:" (2026-11-25).
- `messageFormSchema` is **lenient on read**:
  `questions { batch ≥1 = 1, recap, questions: BatchQuestion[] ≥1 }` · `answers { batch ≥1 = 1, questionsId, answers, note }` ·
  `done { summary, decided: string[], ready = false }`. The caps (two rounds since 2026-11-25, at most 4 questions, at most
  6 decided lines, the recap and summary lengths) are enforced where forms are written: the builder's tools, the API's delivery,
  `answersBodySchema`. Each question's own rules (`batchQuestionSchema`) apply on read too, so they may be loosened later
  but never tightened: a stored round that stopped reading would make its interview look unfinished. A 5daa526c-era
  questions form does not parse (it has no `control`), so an unfinished older interview reads as `legacy`, even though its
  answers form still parses: `interviewStateOf` counts an answers form as working or stalled only beside a questions form
  that reads. A 5daa526c-era done form still parses (`done`, `ready` false). `interviewQuestionSchema` and its kin stay for
  `site/needs.ts`.
- `InterviewEvent += say{text} · noted{text} · question{index, header, text} · retract · questions{id, batch, recap,
  questions} · interview.done{id, summary, decided, ready}`, replacing the 5daa526c variants (`questions.batch`: 1, or 2 for
  the follow-up; a missing or bad one reads as 1). `readInterviewEvent` validates
  all six (a `questions` whose questions do not all read is skipped whole; a `questions` and an `interview.done` need their
  id, the saved message's, never empty: the page keys the round's draft and the run's end by it).
  `INTERVIEW_READ_LIMIT_MS = 300_000` (one try of a read).
- `InterviewState = reading | asking | working | done | stalled | legacy` (`interviewStateOf(messages, thinking)`; its one
  change: an answers form counts as working or stalled only beside a questions form that reads, see above).
- `patch.ts BRIEF_ASKING = "Answer Studio’s questions first, or let Studio decide."`, used by the API's approve and
  messages routes, the mock's approve route and `web/src/lib/studio/failure.ts approveFailed`.

**The builder** (`studio/builder/src/interviewer.ts`, `writing.ts`, `engine.ts`, `prompt/interviewer.md`).

- Modes and tools (2026-11-25): `open` [update_brief, ask_batch, finish], maxTurns 20 · `answers` round 1 [update_brief,
  ask_batch, finish], 20 · `answers` round 2 [update_brief, finish], 20 (no `ask_batch`: there is no third round) · `edit`
  [update_brief], 6. *Superseded:* `answers` [update_brief, finish], 12.
- Input, open and answers: `{ mode, brief, version, description, legacy?, round?, batch?, earlier?, retry? }`. `round`
  (answers): which round was answered, 1 or 2 (held to `MAX_ROUNDS`); `batch`: that round `{ questions, answers, note }`
  (the note gains "Also said: …" for words the person sent after the answers); `earlier` (round 2): the rounds answered
  before it, oldest first, same shape; `retry`: the API's second try, whose `brief` holds what the first wrote, so the run
  writes only what is missing. Edit input unchanged.
- NDJSON out: `brief.patch · coverage · thinking · writing{path; 'ask_batch' | 'finish' when those calls start} · say ·
  noted · question · retract · questions{batch, recap, questions} · finish{summary, decided, ready} · usage · error`. The
  API counts the rounds itself and writes the form's `batch` from its own count.
- Exit codes: 0 finished · 3 asked · 2 neither · 1 crash (edit: 0 done, 2 nothing recorded).
- Streaming: `writingWatch` calls `more.tool?.(name)` on **every** tool_use start; `ask_batch` questions stream as they
  become whole (partial JSON); `EngineRun += onSay, onQuestion, onPatch, onTool`. The "a tool has started" flag (only the
  words before the first tool call are the read-back) lives in `interviewTools`, because the watch is made anew each model
  turn.
- `ask_batch` (2026-11-25) is held to the **understanding**, not the whole Brief: it is sent back, each time with a
  `retract` and for as long as it lasts (the run's turns bound it), while `understandingGaps(b, description)` is not empty
  (`app.name` written, `app.oneLiner` in Studio's words). It is also sent back (at most twice, each with a `retract`) for
  more than 4 questions, a bad tab, control or pick, filler, guest or social sign-in answers, two questions alike (≥0.6
  overlap), a question about the demo data (`dimension: 'demo'` or the words), or, in a follow-up, one that asks again what
  an earlier round asked (`askedBefore`, the same overlap). Past two send-backs the round is repaired (`repairRound`), not
  refused; an empty repaired round is told to finish. Sign-in, the look, roles, workflows and rules may all be asked.
  *Superseded (2026-11-24):* sent back while `finishGaps` was not empty (the Brief whole with its defaults first), and for
  questions about the look or about sign-in (the narrow pattern
  `/\b(sign[- ]?(in|up)|log[- ]?in|login|password|(create|get|make) (an |their )?accounts?|how \w+ \w+ get in)\b/i`). That
  pattern now only tells whether a round asked about sign-in (`SIGN_IN_QUESTION`, with `(?!\s+touch)`, `asksSignIn`).
- An open run's `update_brief` report says, once what it understood is written (`understood`: the name, the one-liner,
  the industry and at least one role), "`ask_batch`: … ask your round now"; otherwise `next` is `nextInFilm(b)`.
- `finishGaps(b, description, end?)`: coverage ≥85, lint not blocked, the skeleton compiles, every role has a way in, the
  one-liner is rewritten, 2 to 6 modules once there are 2 or more records, plus `moduleProblems` (listed once), and, with
  `end = { decided, signInSaid }`, `decided` names Studio's sign-in choice only when the person **neither said nor was
  asked** how people get in (`signInSaid`: `SAID_SIGN_IN` on the description, their own answers' words and notes, an older
  interview's lines, or `asksSignIn` over every round asked). At most two send-backs, then `skeletonOff`, and a sign-in
  line from the Brief's access (`signInWords`) is appended when the model named none; `finish` prints
  `ready: briefReady(brief)`.
- `context()` drops `<stage>`/`<progress>`; adds `<description>`, `<round asked="0|1|2" of="2" />`, one `<answers
  round="n">` per round answered (picked / wrote / blank = keep your pick; the follow-up's run reads round 1's too), and a
  `<task>` per stage: open = read back, write only the understanding, ask (or, when settled, the whole plan and finish);
  answers round 1 = read back, apply, write the whole plan in film order, finish or one follow-up; answers round 2 = apply,
  complete, finish; an older (legacy) interview = an open run with its answers so far; `RETRY` text first on a retry.
  `nextInFilm(b)` still guides the plan's writing order.
- The prompt (`prompt/interviewer.md`, 2026-11-25) opens with "ask first, then plan" (first run: understand, then ask;
  after the answers: plan; after a follow-up: always finish), has "What to ask" (the five topics; usually 2 to 4
  questions; zero only when the description settles every one), "Sign-in is worth asking" (with the recommended picks),
  and the look asked by feel or brand with "An original look, designed for this app" as an answer; never the demo data.
  *Superseded:* "defaults first", "Sign-in is Studio's call" and the ban on asking about the look.
- The plan is still written **in film order**: the app's name, one-liner and audience → `modules` → roles and access →
  records, lifecycles, actions and the skeleton → screens, notifications, reports, the design direction ("Studio designs an
  original look" unless described or answered) and one demo persona per role. The open run writes only the first part
  (leaving out what a question will decide, such as `access` when sign-in is asked). A 2 to 4 line read-back comes first in
  every open and answers run.
- Effort follows the documented env/Settings contract (no hidden `high` override); the bench decides (section 8).
- On the subscription engine a `PostToolUse` hook returning `{ continue: false }` stops the query after `questions` or
  `finish` (the usage still arrives); otherwise it runs on and costs a turn. As built it is behind an explicit
  `EngineRun.endOnDone` flag that only the app's reads set (websites keep HEAD's result handling and have no hook).

### C3 The API surface (`studio/api/src/studio/`)

| Route | Behaviour |
|---|---|
| `POST /studio/projects` (APP) | run `opening` → `InterviewService.read()` in the background; no 90 s `FIRST_QUESTION` fallback (deleted) |
| `POST :slug/answers` | run `answers` in the background; `questionsId` must be the **latest** round's (2026-11-25); 400 bad body · 409 busy / not asking / already answered (re-check `questionsId` *after* `beginRun`) · 404 SITE |
| `POST :slug/interview/retry` | only while `stalled` or `legacy` |
| `POST :slug/messages` (APP) | `done` (or `legacy` + ready Brief) → change request (PERSON msg, edit run, STUDIO reply, `edit.done`); `stalled`/`legacy` → PERSON msg + a read; `asking` → 409 `BRIEF_ASKING`; reading/working/approved → 409. SITE unchanged |
| `POST :slug/brief/approve` | 409 `BRIEF_ASKING` while asking — checked **before** `runs.live()`; keep `live()`/`hold()` adjacent |

- `RunKind = opening | turn | answers | edit`; a run settles on `question.done | edit.done | questions | interview.done`.
- `ProjectView += { interview: InterviewState | null, interviewError: string | null }`; `thinking` = a live
  `opening | turn | answers` run; APP `briefReady = approved || (briefReady(brief) && interview ∈ {done, legacy})`;
  `MessageView += form` (`formOf`: null for a form that does not read); `BriefView.left = null` for APP (API **and** mock).
- The prep gate stays `briefOpen` (= briefReady): `ask_batch` is accepted only once the Brief is complete with its defaults,
  so it is ready when the questions arrive. `read(p, emit, signal?, { onSaved })` calls `lookAfter(p)` right after
  `saveTurn` in the deliver hook; every app route that writes the Brief ends with `lookAfter(p)`.
  **Superseded 2026-11-25:** a round is now asked before the Brief is whole, so the Brief is not open when round 1 arrives,
  and its LOOK waits for the read that writes the plan. The gate is unchanged (`briefOpen`); `lookOnce(p)` asks for the
  look once per read (`onSaved` at delivery, else `after` the run).
- `readOf(rows, fallback)` (exported): `mode` answers when the latest round has answers, `round` its `batch`, `batch` that
  round, `earlier` every round answered before it; the delivery writes a round's `batch` as rounds asked + 1, and a round
  past `MAX_ROUNDS` is never written (the read ends as done on the Brief as it stands). The usage label of a follow-up's
  read ends " · follow-up".
- `read()`: patches are saved once, at delivery (or failure), then `onSaved`; one retry (the read-back `say` is relayed
  from attempt 0 only; between attempts a `retract` and the thought "Trying again"); a `finish` with `ready: false` is
  retried once, then `InterviewError(<gap lines>)` → `stalled`; a legacy project's description is its **first** PERSON
  message only; `edit(..., { reply: true })` adds Studio's reply. The website's `turn()` is untouched.

### C4 Web names

- `thread/interview.tsx`: rename `useInterviewHost` → `useTurnsHost` (it returns `batch: null as BatchState | null`) and
  `Interview` → `TurnsInterview`; new dispatchers `useInterviewHost(slug, p, giveBack)` and `Interview(props)` pick by
  `p.kind`; export `Turn`, `Thought` and `applied` (additive).
- New: `thread/batch-host.ts` (`useBatchHost`, `BatchState`, `ReadRun`, `BatchDraft` → localStorage
  `studio-batch-<questions message id>`; `import type` only from interview.tsx), `thread/batch-interview.tsx`
  (`BatchInterview`, `BatchApproval`), `thread/batch.tsx` (`BatchCard`), `components/kiln/ask-batch.tsx` (`AskBatch`,
  `BatchOther`, `BatchReview`, `.k-batch*`; the Review tab has a `.k-ask__q` title).
- 2026-11-25: `thread/plan-steps.tsx` (`PlanSteps`, `planStepsOf`; `.s-plan`, Kiln `.k-plansteps`): the sticky stepper.
  `BatchState += round` (the latest round waiting, with its `batch`), `rounds` (every round asked), `answered` (those with
  their answers). `BatchCard` titles a round with `batch > 1` "A few follow-up questions" (`FOLLOW_UP`) and its Review
  lists the earlier rounds' answers above its own; `BatchArriving` shows a round's tabs and questions sliding in as they
  stream.
- `BatchState` also exposes the Brief-compatible `live`, `reading`, `turn` (`made: []`, `choosing` from the first patch,
  `asked` at delivery), `edit`, and `open / ghost / preview / asking = null`, so brief-view and the canvas keep working.
- The composer (workspace-frame.tsx): always `words.begin(text)`; targeted words stay a silent Brief edit
  (`interview.edit(text, target)`) unless the interview is `done` (or `legacy` with a ready Brief), where they are a change
  request; untargeted words go to the open tab's Other, or the note on Review. The placeholder is the batch's only in answer
  mode (`done` reuses `PLACEHOLDER.change`). The Thread's `turn` prop also holds while `batch.state === 'asking'`.

### C5 The approval card (apps)

- `ApprovalCard` keeps its title **"The brief is ready to build"** (about ten specs assert it). Facts: `built(b)` ·
  `N% covered` · nothing blocking · version N. The "Ask for a change" label stays (it focuses the composer).
- New `children` → `.k-approval__body`: `.k-approval__summary`; `.k-approval__decided` (at most 6 lines, headed "Studio
  decided"); `.k-approval__ready`, Steps "Ready for the build" from `prepStateOf(brief, jobs)` (brief-prep.ts): Data model
  `N tables` (· checked) · Workflows `N workflows` · Look ready / "Being designed" · Demo data "R rows · P people" / "Being
  made".
- Items being prepared use `todo`, never `doing` (`data-s="live"` trips the Thread's LIVE selector). Open → `openBrief()`.
  No swatches and no "Try another look" for apps.

### C6 The drawer

- Open = `useWorkspace().sheet === 'brief'`. `Workspace.openBrief()` = one `replace({ view: 'brief', sheet: 'brief',
  job/watch/speed/from: null })` (on phones it also brings the panel tab forward); `setView(v ≠ brief)` drops
  `sheet=brief`; `?sheet=brief` alone resolves to view=brief.
- `views/brief-drawer.tsx` → `BriefToggle`, `BriefDrawer`, `underDrawer(el)`, `DRAWER_ID = 's-brief-drawer'`. Things drawn
  on `.s-brief-canvas` stay within `right: calc(12px + var(--s-brief-over))`.
- A non-modal `aside#s-brief-drawer` inside the panel, **kept mounted** (global `.s-brief-doc` reads, `Kiln.write` state and
  ghost sentences depend on it) and `hidden` after its exit transition (UsageSheet's pattern); a close icon button;
  `data-side` = the outer edge (it flips when the sides are swapped); width `clamp(320px, 42%, var(--chat-width))`, the
  whole panel on phones (no page widening); transform and opacity on `--ease-drawer`, opacity only under reduced motion;
  it reports its width (`onWidth`).
- BriefCanvas's `over` prop gives the Canvas a `clear` inset while ≥320 px of frame remain, and sets `--s-brief-over`.
  As built `over` is `{ px, side: 'left' | 'right' }`: the drawer at the right sets `--s-brief-over`, at the left (sides
  swapped) `--s-brief-over-left`; things on `.s-brief-canvas` keep `right: calc(12px + var(--s-brief-over, 0px))` and
  `left: calc(12px + var(--s-brief-over-left, 0px))` (10.6).
- Esc closes it when focus is anywhere in `.s-brief-stage` (the canvas's capture handler runs first); any close made by
  code moves focus to the toggle. Canvas presses and thread rows open the drawer, then scroll **only the drawer's own
  scroller** after two animation frames. Sparks and the character skip pieces under the drawer. Loading is a canvas-shaped
  ground. An app's Brief panel has a floor of about `320 + 320 + 64` px in the outer split (as built a soft floor, 10.6).

### C7 The film (`lib/studio/brief/film.ts`, the theater)

- `filmOf(brief, spec, name)` → `Film { intro, modules ≤6, roles, flows{module, caption, say}, actions, recordModule }`;
  `FILM_SCENES = intro | modules | roles | workflows`; `RegionKey += intro | modules | roles`; an app's Brief stage has
  `regions = FILM`; `world.ts drawn()` also gates `data` (and so skips ELK) and `pages`;
  `ROW_ONE = ['intro','modules','roles','workflows','data','demo','look']`, then `pages` (both views: the film's order is the
  build's order).
- Keys: `region:intro|modules|roles`, `intro` (with `intro:name|line|chip:i|story`), `module:<k>`, `role:<k>`, `lane:<k>`,
  `flows:<k>`; node ids `intro`, `m:<k>`, `r:<k>`, `ln:<k>`, `wf:list:<k>` (machine, state and move keys unchanged).
- Camera: `Target.zoom += 'scene'`, `SCENE_FLOOR = 0.55`, `MAX_ZOOM.scene = 0.9`. `Cue = { at, key, say?, scene?, aim?:
  number }`.
- The model, exactly:

  ```ts
  type FilmIntro  = { name; line; audience; industry; scale; today; goals };
  type FilmModule = { key; label; summary; records: string[]; things: string[]; roles: string[]; derived: boolean };
  type FilmRole   = { key; label; description; staff; gets: 'self' | 'invite' | 'created' | 'none' | null;
                      getsWords: 'Signs up themselves' | 'Invited by <labels>' | 'Their account is made for them' | 'Opens straight away' | '';
                      landsOn; landsOnTitle; does: string[] /* ≤4 */; persona /* the model only: not drawn in the interview */; modules: string[] };
  type FilmFlow   = { module; caption /* 'Each booking: Booked → In progress → Completed' */; say /* 'Booked → Completed' */ };
  type FilmAction = { key; label; roles; module; record | null };
  ```
- `filmOf` is pure and memoised on the Brief plus `spec.workflows`/`wfOrder` and the name; the Build view computes it once
  in `useBuildStage` and passes it in. Modules are `Brief.modules` (the first 6), else derived: one per lifecycle record of
  2 or more states, with its parent-relation children, the rest grouped as one ("Dogs, services and opening hours"), at
  most 6. Labels for camelCase keys use `kebab(k).replace(/-/g, ' ')`; workflow-model's `human` only for state keys; role
  overlap is compared through `manifestRole()` on both sides. A flow's module comes from its subject record.

### C8 The Build (`events.ts`, the theater)

- `JobEvent += { type: 'spec.db'; step: 'creating' | 'pushed' | 'loaded' | 'ready' | 'failed'; tables?, rows?, people?,
  reason?, fresh? }` (only `spec-run --mode build | edit`; the worker forwards it). `DbStep` sits beside `LaneState`.
- `Milestones += dbStart, dbPushed, db[], dbTold, compiled`; `Frame += db: DbFrame | null`; `unfilmed(reveal, brief,
  sitemapAt)`; `useTheater({…, oneRun})` with `oneRun = oneRunOf(plan, jobs).on` (the existing `lib/studio/one-run.ts`);
  `DatabaseSteps`.

  ```ts
  type DbEntry  = { at: number; step: DbStep; tables?; rows?; people?; reason?; fresh? };   // one told step, ms since Approve
  type DbState  = 'waiting' | 'creating' | 'loading' | 'ready' | 'failed';
  type DbFrame  = { state: DbState; failedAt: 0 | 1; fresh: boolean; tables: number; rows: number; people: number; reason?: string };
  Milestones += { dbStart: number | null; dbPushed: number | null; db: DbEntry[]; dbTold: boolean; compiled: boolean };
  // asOf keeps dbStart/dbPushed and the db steps told by t; dbTold and compiled are read once (a replay agrees from 0)
  ```
- Prepared during the interview (no database): prelook writes `demo.out.json` **first**, then `prelookCheck` runs
  `app:check <slug> --scope=data --json --strict-behaviour --spec=<job spec dir>` → `check.out.json` (keyed by `seedKey`,
  at most 20 issues), merged as `demo.seed.checked` when the keys match; it never throws, and a `demo.none` marker ends the
  Spec's wait when the demo half gives up. It never touches `specs/`, `gen-projects/` or a database. The worker lends a
  slot to an app SPEC whose own LOOK is running (`designing` = LOOK runs that are not cancelled); `briefAndPrep` follows
  the newest LOOK.
- `spec-run.ts loadData`: `creating {tables, fresh}` before `app:data` → `pushed` on
  `/^\s*db: seed\b|in sync with (your|the) (Prisma )?schema/i` (else just before `loaded`) → `loaded {rows, people}` (the
  old lane words stay) → `markDataReady` emits `ready`; `failed {reason}` on a refusal or a failure. `--mode edit` emits it
  too (the web ignores an edit's database through `spec.snapshot`).

## 5. The interview film: scenes, layout, timings

### 5.1 Scenes and their order

Since 2026-11-25 the open run writes only the understanding, so during the open run the film plays the intro, the modules
and the roles (as its patches stream) while round 1's questions arrive; the workflows (and the rest of the plan) arrive
with the answers run, over a stage that already drew modules and roles, and so play as **later acts** (5.4: a lane cue per
new module lane, then each machine).

1. **The app** (`intro`): the name typed in at display size, the one-liner, chips for the audience, industry and scale,
   and a two-card story ("Today" and "With <name>"). An idea-only Brief (a new project's name and idea) plays it at once,
   before the first patch.
2. **What it covers** (`modules`): one card per module: its index, its name, its summary, what it keeps, and the role
   dots of the people who work in it.
3. **Who uses it** (`roles`): one card per role, in the role's colour: on the team or from outside, how they get in,
   where they start, and up to four things they do. No demo persona.
4. **The workflows** (`workflows`): module lanes. Each lane's head has the module's name, summary and role dots; inside,
   its state machines (biggest first), each drawn state by state with a walking token and one plain caption; then a
   "One-step actions" list (actions, plus the spec's registration and procedure workflows by subject record).

The data model, the look, the demo data and the site map are computed and prepared, never drawn, during the interview.

### 5.2 Layout (`theater/film-world.ts` and `world.ts`)

| Constant | Value | Constant | Value |
|---|---|---|---|
| `SCENE_W` | 920 | `NARROW_W` | 600 |
| `SCENE_H` | 640 | `NARROW_PAD` | 32 |
| `SCENE_BAND` | 120 | `LANE_HEAD` | 120 |
| `SCENE_PAD` | 48 | `LANE_PAD` | 40 |
| `CARD_GAP` | 24 | `LANE_GAP` | 96 |
| `ROW_GAP` | 96 (headroom for the character) | `LIST_W` | 420 |
| `MACHINE_GAP` | 120 | `NARROW_SLOT` | 560 |

- Wide: `intro`, `modules` and `roles` sit in **fixed slots** at `x = i × (SCENE_W + GAP_X)`, y 0, whether drawn yet or not;
  the workflows, data, demo and look are packed left to right from `x = 3 × (SCENE_W + GAP_X)`; pages under row one.
- Narrow (viewport ≤760 px): every drawn region stacked at x 0 in `ROWS` order, 600 wide; an absent film scene keeps a
  `NARROW_SLOT` (or its reserve). The grow-only `Reserve` covers film boxes and lanes (`slots['lane:<k>']`), stores the
  layout mode, and drops what it kept when `narrow` flips.
- The intro box is bare (no heading band; one node `intro` at `(x + PAD, y + PAD)`, `(W − 2·PAD) × (H − 2·PAD)`). The
  modules box is headed "What it covers", the roles box "Who uses it", the lanes "The workflows".
- Card grids: `cols = n ≤ 3 ? n : n === 4 ? 2 : 3` (narrow: 1). Module card height: one row 300, two rows 228, narrow 200.
  Role card height: one row 360, two rows 260, narrow 260. Scene height `max(SCENE_H, BAND + rows·h + (rows − 1)·ROW_GAP +
  PAD)`; a single row is centred in the content area. Nodes `m:<k>` and `r:<k>` carry `n` (from 1) and `narrow`.
- Lanes: one per module that has machines or actions, in module order; machines side by side, biggest first, at
  `laneTop + LANE_HEAD`, then the `wf:list:<k>` list (key `flows:<k>`, title "One-step actions"); every lane as wide as the
  widest; lane height `LANE_HEAD + max(machines, list) + LANE_PAD`; lanes `LANE_GAP` apart; narrow lanes stack their
  machines. The lane node `ln:<k>` (z −2, machines at −1) holds `{ key: 'lane:<k>', label, summary, roles, w, h }`. A flow
  the film does not know falls back to `recordModule[record]`, else the first module. `flows:other` is kept where the
  input has no film.
- `world.ts` hoists `drawn`, wraps the data-model block in `drawn('data')` (ELK skipped) and the site-map block in
  `drawn('pages')`; `worldShape` includes the film and `narrow`. The data region's title becomes "The database" (C8).

### 5.3 The film's nodes (`theater/film-nodes.tsx`, Kiln)

- **All film text is at least 22 px** (22 × the 0.55 floor = 12.1 px on screen, the canvas's reading rule). The lane
  design's 20 px items are 22 px, and its 17 px items (a module's index, a role's "On the team"/"From outside") are raised
  to 22 px. Only the `world-*` classes animate (no new keyframes: reduced motion is already covered).
- `IntroNode`: padding-top 72 (headroom); the name 72/80 px weight 700 (narrow 56 px), typed in (`intro:name`); the
  one-liner 28/38 px, fades in (`intro:line`), three lines at most; the chips pop (`intro:chip:i`); the story rises
  (`intro:story`), one column when narrow.
- `ModuleNode`: a drawn box filling in (DrawBox r 16); the label 30/36 px weight 600 types in; the summary fades at 300 ms;
  "Keeps …" rises at 450 ms (Technical shows the record keys); the role chips rise at 600 ms.
- `RoleNode`: an inset top border in the role's colour; the label 30 px with its RoleDot; then "how they get in" (300 ms),
  "Starts on …" (450 ms) and "Can: …" (600 ms, two lines at most). Lit when the thread head's chip for its role is hovered.
- `LaneNode`: the label 36/44 px weight 600, the summary in one line, the role chips.
- `nodes.tsx` exports `DrawBox`, `RoleDot` and `Reveal`; RegionNode draws its heading only when it has a title; MachineNode
  shows the film caption in Simple. `inspect.tsx mark()` puts no tint on `intro` or `lane:`.

### 5.4 Acts, cues and timings (`brief/stage.ts`)

- Constants: `STEP`, `TOKEN_AFTER` and `ENTER` as today; `FLY 900`, `HOLD 900`, `CARD 450`, `ROLE 500` ms.
- `introBeat(at)`: `region:intro` and `intro` at `at`; `intro:name` `at + 150`; `intro:line` `at + 950`; `intro:chip:i`
  `at + 1600 + 220·i`; `intro:story` `at + 2400` (only the parts present). Cue `{ at: at + 250, key: 'intro', say:
  says.intro, scene: 'intro' }`.
- `modulesBeat(at)`: `region:modules` at `at` when new; the new cards `module:<k>` at `at + 300 + CARD·i` in film order; the
  cue 150 ms after the first card (`says.modules`, scene `modules`).
- `rolesBeat(at)`: the same with `ROLE` spacing (`says.roles`, scene `roles`).
- `laneBeat(at)`, per module in order: `region:workflows` at `at − 200` when new; `lane:<k>` at `at`; its new machines,
  biggest first, drawn from `at + 500` (`drawMachine`), the camera aiming at `flow:<k>` 300 ms before each; the lane's cue
  (the module's label, scene `workflows`) at `at + 150`; each machine's cue (`flows[k].say`) 150 ms after its card;
  `flows:<k>` 300 ms after the last machine. A lane with actions only aims at `lane:<k>`. The lane ends when its last token
  has walked half its way.
- Each new scene's pieces start `FLY` after its aim; a scene is held `HOLD` after its last piece enters.
- **The first write is one act** in film order (it runs when the previous stage drew no modules, roles, flows or tables and
  the next draws any, or the intro gained parts): its aim is the first new scene, its `aims` the later scenes and each
  machine; every cue names its aim by index (`Cue.aim`); `ms = max(reveal) + ENTER + 400`.
- **Later edits** play one act per changed scene, in film order: an intro that changed (cue "Now called <name>" when the
  name changed; an intro that gained parts is aimed at first and only its new parts are revealed); modules ("New: X", else
  "Changed here"); roles (the same); workflows per machine (a new machine's flow and its module are copied into the staged
  film first); a changed lane list (one act, aimed at `lane:<m>`); tables and pages only when drawn; the look only when
  drawn; the last act lands the next stage.
- Signatures of what plays: `introSig` (trimmed, trailing punctuation dropped, so a one-liner that only gained a full stop
  does not replay), `moduleSig` (label, summary, records, roles), `roleSig` (label, description, staff, gets, landsOn) and a
  narrow flow signature; late labels (screen titles, record labels, move labels) update silently.
- Reduced motion (`still()`): each cue is timed at its aim's cut, at 900 ms steps.
- What the character says (at most 40 characters, else a count): "Meet <name>"; "<n> parts: …" or "One part: X", else
  "<n> parts"; the role labels joined, else "<n> kinds of people"; "Changed here"; "New: <label>".

### 5.5 The director, the foot, the camera and the character

- `useDirector(…, { onShow(key, spark, words?), from })` → `scene`, `replay()`, `skip()`. An idea-only Brief plays the
  intro at once (`from: filmless`). The film is no longer paused while Studio works: scenes play as patches stream. At rest
  the camera stays on the last scene played; the foot's pressed button falls back to the first drawn film region.
  `BriefCanvasApi += replay(), playing()`, both read through refs.
- The foot: a Seg "Show on the canvas" App · Modules · Roles · Workflows · Overview (locked "Not written yet" until drawn,
  a live dot on the scene playing) and *Skip* (while playing) or *Play the film again* (at rest); an sr-only line
  "Playing: …". `brief-film.css`: the foot at z-index 5 with its children taking the pointer, offset on the right by
  `--s-brief-over` (and on the left by `--s-brief-over-left` when the sides are swapped; phones use 16 px side insets).
  `live.accent` is false during the interview (Studio's colours).
- The camera's `scene` kind frames `{ region: intro | modules | roles }` whole at `SCENE_FLOOR` or closer (`floorOf(t)`
  replaces the single floor); focus ids `m:<k>` and `r:<k>`; a piece right under a lane's head is framed from the lane's
  top; `hotOf` leaves lanes out.
- The character: `filmOwns = app && !narrow()`. On desktop the canvas director moves it (`onShow(key, spark, words?, n = 0,
  id)`), with mood **working** while Studio works and the cue captions said through cinder-says; the thread's play
  (`thread/play.ts`) runs only on phones and for websites. Competing speech in brief-view.tsx is gated while the film owns
  the character, and it goes home only when the run is over and the canvas is at rest.

## 6. The build film after Approve: order and gates

### 6.1 The order

The rail: **Workflows** (done from the start, "From your interview") → **Database** → **Demo data** → **Look** → **Site
map** → **Pages** → **Launch**. The `SceneKey 'data'` is kept and relabelled "Database". The camera opens on "The
database" (`first` defaults to `m.compiled ? 'data' : 'workflows'`).

### 6.2 The milestones (`milestones.ts`)

- `dbStart`: the first `spec.db creating`; older runs: the seed lane working with words matching `/into the
  database|rebuilding the app's database/i`; plan edits: the `spec.snapshot` time.
- `dbPushed`: the first `pushed`; plan edits: the snapshot time. `seedLoaded` is also set by the first `loaded`; plan
  edits: the snapshot time, for `seedLoaded` too (a plan edit starts from a database that exists).
- `db[]`: every told step; `dbTold = edit || db.length > 0`; `compiled` from the workflows lane done with `/from your
  brief/i`. Only the first of each counts. Lane fallback only for an untyped run that is not an edit: seed working
  `/refused the demo data/i` → a `failed` entry; seed done `/in the database/i` → a `loaded` entry with the rows from
  `/(\d+) rows in the database/`.
- `asOf` filters `db` by time and passes `dbTold` and `compiled` through unchanged.

### 6.3 The schedule (`schedule.ts`): each scene gated and held on a real moment

- `dbTimes(m)`: a run that never tells its database plays it as a **late cut-in from `m.specEnd.at`**, never back-dated;
  otherwise `start = dbStart ?? seedLoaded`, `pushed = dbPushed ?? seedLoaded`, `loaded = seedLoaded`.
- The queue: `compiled ? ['data','demo','look'] : ['workflows','data','demo','look']` (workflows first only for replays
  and Briefs without a skeleton), strictly in that order.
- Ready to start: workflows ← `workflowsDone`, data ← `dbStart`, demo ← `dbPushed`, look ← `m.look`. Never early.
- A performed beat is followed by a **live hold** until what it shows has happened: data until `dbPushed`, demo until
  `seedLoaded`. Hold beats are not scaled.
- `squeeze` still fits the performance before the site map (frame + 10 s), but never moves a start before its readiness;
  when it clamps a start it keeps `end ≥ start` and shifts the later beats. `finish()` cut-ins read the same readiness.
- With no workflows beat on a compiled run, every flow, state, move and token reveal is settled (−10000).

### 6.4 The director (`director.ts`) and the reveal (`reveal.ts`)

- Captions: the intro "Approved. First, the database."; the database (title "The database"): waiting "The database is
  created next, from your brief"; creating "Database is being created…" (or "Bringing the database up to date…" when not
  fresh); failed "The database refused the demo data: Studio is fixing the data model"; loading or ready "N tables and M
  links in the database"; a silent run keeps today's line. The demo data: "Loading the demo data: R rows, P people…" (or
  "Loading the demo data…"), then "R demo rows and P people you can sign in as, in the database". The rest is unchanged.
- `doneBy` from real milestones: Database is done only once `dbPushed` is known and its beat ended; Demo data once
  `seedLoaded` is known and its beat ended; Workflows done when compiled. Rail text: Database "Being created" while the
  last step is creating, else "N tables"; Workflows "From your interview" when compiled. A hold after a performed data or
  demo beat is rail-marked `playing` (a live wait on the database reads as being made, not as waiting).
- The planner's drafts are kept; the jump to the site map while a beat waits (director.ts, the live-beat rule) is gated
  while the run is compiled and holding.
- `dbFrame()`: the last told step → `creating` → creating, `pushed` → loading, `loaded`/`ready` → ready, `failed` → failed,
  none → waiting; `failedAt` 1 when a `pushed` came after the last `creating`; `fresh` = the last creating's `fresh !==
  false`; `tables` from creating, else the revealed tables; `rows`/`people` from loaded, else the spec's seed. Null outside
  the data and demo scenes (and the intro when it opens on the database), and for a run that never tells its database.
- `reveal.ts`: `region:data` at 0 when the database is the first scene, else at the first of its beat and its tables (the
  heading is there during a live wait); `lane:<k>` and `flows:<k>` are timed from their machines, and from `otherAt` in
  replays.

### 6.5 The Approve run is performed (`from-brief.ts`, `use-theater.ts`)

- `unfilmed(reveal, b, sitemapAt)` drops what the film drew (`/^(flow:|state:|move:|token:)/`, `flows:other`,
  `region:workflows`), keeps every other key, and adds the Brief's own screens: `page:<id>` at `max(sitemapAt, m.frame ??
  ∞) + min(i, 40)·45`, `area:<surface>` at `max(0, sitemapAt − 250)`. `newOnly` stays for runs over a world already built
  (plan edits).
- `useTheater({…, oneRun})`, `oneRun = oneRunOf(plan, jobs).on`: the live Approve run over the Brief's world performs
  everything but the plan and the workflows (`m` takes plan 0, workflowsDone 0, `compiled: true`, the Brief's look and seed
  at 0 when it has them; cut only by Skip or a stop). Plan edits and unapproved or two-step plans keep today's path: all
  made at 0 (with `dbStart`, `dbPushed`, `seedLoaded` 0 and `dbTold` true), cut at 0.

### 6.6 The Build canvas (`build-canvas.tsx`, `hud.tsx`)

- `REGION.intro = 'data'`; the 2.5 s `fit` intro stays only for runs that are not the film.
- `useBuildStage` returns `oneRun` and `edit`; the reveal is `oneRun ? unfilmed(…) : newOnly(…)`; keys an earlier run on the
  same canvas showed are carried over (Carry on, Try again); `useChanges` plays table changes only when `!oneRun`; before
  `th` exists on an approved one run, technical keys are hidden (no one-frame flash).
- Perch captions "Creating the database" and "Loading the demo data". `DatabaseSteps` (Kiln Steps, label "Database", class
  `s-bc__db`, top right, with 128 px of camera room above):

  | `DbFrame.state` | Create the tables | Load the demo data |
  |---|---|---|
  | waiting | todo "Create N tables" | todo "Load the demo data" |
  | creating | doing "Creating N tables" ("Updating N tables" when not fresh) | todo |
  | loading | done "N tables in the database" | doing "Loading R demo rows" |
  | ready | done | done "R demo rows loaded" |
  | failed | failedAt 0: failed · failedAt 1: done | failedAt 0: todo · failedAt 1: failed |

- The mock's compiled one run emits the seed lane and `spec.db` (creating at 2 s → pushed at 5 s → loaded at 8 s → ready at
  8.05 s); non-compiled runs tell theirs too; it follows a running LOOK (`lookAt`; a held LOOK never emits `done`), and
  `store.startSpec` lends the slot. The mock LOOK's seed gains `checked`.

## 7. Coordination with Abdul Rehman (the blocks this work edits)

Bulk code goes in new files. In his files only these named blocks change (Ahsan sends this list). The work lands in the
plan's phases: 1 the shared contracts, 2 the interview's builder and prompt, 3 the interview's API, thread and mock, 4 the
drawer, 5 the film, 6 the background prep and the build film, 7 the e2e specs, kits and docs.

- **The interview (Phase 3; `openBrief` and `setView` come with the drawer, Phase 4):** `thread/interview.tsx` (the rename
  and the dispatchers), `workspace-frame.tsx` (dispatch, placeholder, the `turn` prop, `openBrief`, `setView`),
  `kiln/approval.tsx` (`children`), Kiln `parts/{ask,conversation}.css` (regenerated with `merge.py`, never hand-merged),
  and the mock's store, fixtures, interview script and runs.
- **The drawer (Phase 4):** `brief-view.tsx` (head, body, `onMapPick`, the spot landing, `dotOf`/`targetOf`, `onWrote`,
  loading), `brief-canvas.tsx` (over/insets), `brief-view.css`, `command-menu.tsx`.
- **The film (Phase 5):** `canvas.tsx` (Target/MAX_ZOOM/floorOf, targetOf/itemOf, sigOf, hotOf, node types, the header
  comment), `nodes.tsx` (exports, RegionNode, MachineNode's caption, FlowsList's title), `theater/{types,world,links,show}.ts`,
  `inspect.tsx` (mark), `brief-canvas.tsx` (useDirector, the foot), `brief-view.tsx` (the character), `brief/stage.ts`.
- **The build film (Phase 6):** `theater/{schedule,director,use-theater,milestones,from-brief,reveal,types}.ts`,
  `build-canvas.tsx`, `hud.tsx`. (`theater/{types,milestones,director}.ts` already carry Phase 1's new types and empty
  defaults.)

## 8. Measurements (filled after the bench)

`bun --env-file=studio/api/.env studio/builder/src/interview-bench.ts --case=<case>`, answers left blank (Studio keeps its
picks; `--answers=picks` sends them). Since 2026-11-25 the bench runs open → answers (→ answers round 2) and reports the
rounds and the questions of each, so read "Questions asked" as "rounds · questions". Not run yet (paid). Today's per-turn
interview, for comparison: 7 to 12 questions, $0.44 to $0.78 an interview.

| Case | Questions asked | `update_brief` calls (film order?) | Seconds (open · answers) | $ (open · answers) | Ready | Modules |
|---|---|---|---|---|---|---|
| plumbing (complete description: expect 0 rounds) | | | | | | |
| todo | | | | | | |
| gym | | | | | | |
| walkers | | | | | | |

If the open read is far slower than about two minutes, or writes the Brief in one `update_brief`, the prompt's film-order
section and the effort are adjusted before merging, and the decision is written here.

## 9. Out of scope

Websites (their interview, Brief split and Build view); the unmerged `origin/abdulrehman/2026-11-22-voice` branch (it will
conflict in `thread/interview.tsx` and `workspace-frame.tsx` later); module sentences in BriefDoc, question pins on film
cards, personas on role cards and a thread "Create the database" step (follow-ups); the drawer from the Build and App views
and a Layout-menu "Brief" row; the Home depth picker (kept, ignored for apps); creating databases before Approve; the parked
app-generator UI.

## 10. As built

### 10.1 Shared contracts and the theater's types (Phase 1)

- `studio/shared`: C1 (`moduleSchema`, `MODULES`, `BriefModule`, `modules` after `context`, `demo.seed.checked`,
  `moduleProblems` and the advisory `Modules` lint, comments that `modules` stays out of `lookKey` and `demoKey`), C2
  (`MAX_ROUNDS = 1`, superseded by 2 on 2026-11-25 (10.10), `MAX_QUESTIONS = 4`, `BATCH_KINDS`, `BATCH_LIMITS`, `batchSuggestionSchema`, `batchQuestionSchema`,
  `batchAnswerSchema`, the lenient `messageFormSchema`, `answersBodySchema`, `studioPick`, `answerWords`, `answersText`,
  `describePatch('modules')`, the six interview events and `readInterviewEvent`, `INTERVIEW_READ_LIMIT_MS`,
  `BRIEF_ASKING`) and C8's `DbStep` and `spec.db` event. Coverage's pacing comments say apps no longer pace on it.
- Named beyond the contract, so later lanes share one set of caps and one type: `FORM_LIMITS = { recapChars: 1200,
  summaryChars: 600, decided: 6, otherChars: 2000, noteChars: 4000 }` (the write caps of C2) and the theater's `DbEntry`
  (one told database step).
- `answerWords`: an answer present but empty keeps Studio's pick, except on a multi, where nothing ticked is the person's
  own "None".
- From the stage's review: `interviewStateOf` counts an answers form only beside a questions form that reads, so an
  unfinished 5daa526c-era interview is `legacy`, not `stalled`; `moduleProblems` checks role and record refs only once the
  Brief has roles or records; `batchQuestionSchema` reads a control sent as JSON text or with text sub-fields (`parseControl`,
  `looseControl`) and refuses a "Decide for me" answer; `readInterviewEvent` refuses an empty id on `questions` and
  `interview.done`. The write caps have no shared helper yet: Phases 2 and 3 apply `MAX_ROUNDS`, `MAX_QUESTIONS` and
  `FORM_LIMITS` where they write a form (the interview design clips the recap, the summary and the decided lines there,
  it does not refuse them), and should share one helper beside `messageFormSchema` if both need the same code.
- The web: `RegionKey += intro | modules | roles`; `DbState`, `DbFrame`, `DbEntry`; `Milestones` and `Frame` gain the C8
  fields (`milestones.ts` starts them empty and `asOf` passes them through as of `t`; the director sets `frame.db = null`).
  No behaviour changes on the web yet. The mock's answers route and `answersTurn` read the new forms, and `APP_DOC.lintGroup`
  has `Modules: 'how'`.

### 10.2 The interview's builder and prompt (Phase 2)

Built as C2's 2026-11-24 text; what the ask-first change altered is in 10.10, and items it overturned are marked so.

- **The subscription stop.** The `PostToolUse` `{ continue: false }` stop was first keyed on `EngineRun.done()` for every
  run, which also ended website subscription runs right after their question. The fix put it behind an explicit
  `endOnDone` flag that **only the app's reads set**; the "a done run is ok whatever the SDK subtype" handling and the catch
  branch apply only under the flag, so website runs keep HEAD's result handling. It relies on Agent SDK 0.3.312 behaviour
  (probed 2026-11-05) and has no unit test (no SDK stub).
- **The sign-in patterns.** The refusal pattern was C2's narrow one plus `(?!\s+touch)` ("How do customers get in touch?"
  is not about sign-in), then widened in the fix to inflected verb forms (gets, created, making…), "their own accounts" and
  "without an account" (`SAID_SIGN_IN`); rarer false positives remain possible ("guests are invited by the couple", "get
  accounts receivable"). A sign-in question was refused only when the person never raised sign-in (`signInSaid`: the
  description, their own answers, their note, or an older interview's sign-in question). *Superseded 2026-11-25:* sign-in
  questions are no longer refused; the pattern only tells whether a round asked it.
- **finish.** `finishGaps(b, description, end?)` takes `end = { decided, signInSaid }` for the sign-in check, which
  `ask_batch` never passed. After two finish send-backs, when `decided` still names no way in, the builder appends one
  built from the Brief's access (`signInWords`), so "Studio decided" always includes sign-in when it was Studio's call.
- **ask_batch past two send-backs** was repaired and sent even with `finishGaps` left (bounded), with `skeletonOff` applied
  there too; the fix then kept sending a round back while `finishGaps` (after `skeletonOff`) was not empty, wider than C2's
  "at most twice". *Superseded 2026-11-25:* a round is held only to `understandingGaps` (10.10).
- **Read input `retry`** (beyond C2): the API's second try of a read sets it; the run is told (`RETRY`) that what the first
  try wrote is already in its `<brief>`, to write only what is missing and append nothing twice.
- `noted` is printed in edit mode too; the read-back (`say`) and questions never are. The filler and social sign-in answer
  patterns are narrower than 5daa526c's (whole labels and sign-in wording), so "Other staff" and "Social media accounts"
  are allowed answers.
- Extra exports: `readPlanInput`, `signInWords`, `saysSignIn(texts, legacy)`, the `PlanRead`, `Round`, `Line` and `ToolsIn`
  types; the bench exports `runRun`, `answersFor`, `readLine`, `noRun`, `callsSaid` and `runSaid`.
- The prompt's choice examples: the rewrite first left `interviewer.md` with no `- suggestions: [` example line, which
  `studio/shared/test/ask-control.test.ts` counts (at least 3 across the app and site prompts); the app prompt has one again.
- Open: no paid run; the bench (§8) and the effort decision wait on it.

### 10.3 The interview's API (Phase 3)

- **Relay.** `say` is relayed from the first try only, unless it said none, then the second try's, so a read never ends
  with no read-back on screen. `noted` and live `question` events skip `sayable`'s shop-talk filter (it would drop the
  person's own words such as "Tool" or "coverage"); they are put on one line, dropped if they hold markup, and cut with an
  ellipsis rather than dropped: `noted` at 120 characters, the header at 16, the question at 240.
- **State.** The interview state is read from the messages whenever the latest Brief is unapproved (DRAFTING and an archived
  drafting project too; the design said "while DRAFTING"); an approved Brief reports `done` without a query.
  `interviewError` is reported for `legacy` as well as `stalled`, so a failed "Finish the brief" read shows its reason. It
  is kept in memory only: after an API restart a stalled interview has `interviewError: null`, and the web says its own
  generic sentence.
- **Routes.** Besides `answers`, `POST messages` (app) and `POST interview/retry` re-check after `beginRun` (with
  `thinking = false`) and end the run with 409 when the interview moved on ("The interview moved on while that was sent.
  Reload the page." / "Nothing is waiting to be tried again."). `answers` and `interview/retry` return 404 "This project
  isn’t an app" for a website. The approve route calls `assertWritable` before the `BRIEF_ASKING` check, so an archived
  project is refused as archived first. Older projects (the seeded fieldnote and brightside-tutors, any drafting app with
  per-turn messages) read as `legacy` and wait for Try again (one open read that wraps them up) or the person's words; a
  legacy project with a ready Brief takes words as change requests.
- **Answers stored clean** (`addAnswers`): only answers to the round's questions; only labels the card offered (stale ones
  dropped, duplicates removed); one pick for choice, confirm and scale; a value only on a number question; `other` and the
  note trimmed. An answer that names nothing is blank (Studio's pick), except a multi sent with nothing ticked (the
  person's "None").
- **Delivery** enforces `MAX_ROUNDS`: a round past it is never written; the read ends as `done` on the Brief as it stands,
  `ready = briefReady(saved brief)`. **When the API ends a read itself** (that path, or two tries that delivered neither on
  a Brief approvable with what they wrote), `decided` carries a sign-in line built with `describePatch('access', …)` and the role labels (`decidedOf`; e.g.
  "Sign-in: Operations manager has an account from the start; Front desk is invited; Patient signs up themselves", without
  the builder's "by <inviter>" and "and" grouping). It cannot tell whether the person described sign-in, so the line is
  always written there, and none when the Brief has no sign-ups.
- **Change requests** (edit with reply) record usage as "Interview · change"; the request's own words are left out of the
  edit's transcript (they are the edit). The reply is "Done." plus up to 3 `describePatch` lines, "Done: the brief is
  updated." when only removals were made, or "Nothing in the brief needed to change for that."
- `lookAfter` is asked once per read (`lookOnce`: `onSaved` at delivery, else after the run), avoiding two near-concurrent
  `prepareLook` calls, whose busy check is not atomic.
- Form messages have `dimension: null`. Their text: questions = the recap plus a "Header: question" line each; done = the
  summary (or "The brief is written.") plus "Studio decided:" and a "- line" each. `readOf` is exported.
- The app's old per-turn tests in interview-turn and interview-preview were moved to the website (whose `turn()` is
  unchanged), not deleted. `task20.e2e.ts` was edited (app read wait up to 330 s) but not run.

### 10.4 The interview's thread on the web (Phase 3, web)

- The description is drawn with Kiln `Trail` (first line, two lines with expand, no chips), keeping `.k-trail__first` for
  brief-view's idea spark; a side effect is an empty `.k-trail` list in the accessibility tree (a Kiln follow-up: render
  the list only with items, and a `label` prop on `Made` so a phone's read says "What Studio noted").
- The thread is built in conversation order from the forms (`readBatch`): an answered round shows its read-back, an
  Answered line per question ("Studio’s pick: …" where kept) and the note; an older per-turn interview is one
  `AnsweredFold`; change requests are YouMsg and StudioLine pairs. The approval card always stays at the bottom, held
  ("Approve when Studio has made the change") while a change runs.
- `useBatchHost` returns the whole InterviewHost shape with `batch: BatchState`; the dispatcher returns the app or the
  website host. Words sent while Studio reads wait in view as YouMsg and go into the round's **note** when it arrives (not
  the first tab's Other); BriefDoc's "Ask me about it" always goes to the note while asking. Let Studio decide sends an
  empty answers list but keeps the note. After a successful `POST answers` the answers form goes into the messages cache at
  once (no flash). Next is a primary button; the foot hint reads "N of M" on a question tab and "Answers you didn’t change
  keep Studio’s pick" on Review. A 500 ms guard stops a double ↵; after sending, focus goes to the answered round (keyed by
  round id, so the server's copy does not remount it).
- The card uses `thread/controls` `AnswerControl`: multi, scale and number keep their answer only when their own send
  button fires, so moving on presses `.k-answer-send` programmatically (a coupling; that button still shows inside the
  card, a product question left open).
- **Kiln additions** beyond the plan's list: `k-noted` and `BatchNoted` (Studio's noted lines on desktop; phones get Kiln
  `Made` rows as the character's perch), `.k-approval__h` and `.k-approval__list`, `.k-approval__full:has(.k-approval__body)
  { max-height: 2400px }` (a tall card body is not cut when the fold runs narrow), and the `k-batch*` card. (2026-11-25 added
  `k-plansteps`, 10.10.) Kiln's rule "movement goes, fades stay" holds under reduced motion: the card still fades in, so the
  spec asserts no movement and that everything settles within 3 s.
- `prepStateOf` items read "<label> · <words>"; a part nothing is making reads "Designed after you approve" (data model,
  workflows, look) or "Made after you approve" (demo data); "· checked" shows only when the demo rows fit the Brief and
  their check passed. The host's placeholder is null when the interview takes changes (the frame maps it to
  `PLACEHOLDER.change`). A done interview whose Brief is not ready shows a warning Notice with Read the brief.
- Extra exports: `BatchApprovalCard` (the gallery's card without a Workspace), `STALLED`, `EMPTY_DRAFT`, and the pure
  `withAnswer`, `withOther`, `shownOn`, `bodyOf`, `readBatch`. The `#approval-plan` gallery specimens mount after `#approval`.
- Change runs: the "went" signal is `ok || heard` (the conversation holds the words). Open: while a change request runs,
  `approving` in workspace-frame.tsx should be false (today ⌘↵ and ⌘K offer Approve and the server refuses with a toast); a
  round answered in another tab leaves its `studio-batch-<id>` draft behind.

### 10.5 The interview in the mock (Phase 3, mock)

- The stalled reasons live in `store.ts` (`setStalled`/`stalledOf`, `globalThis.__studioStalled`), mirroring the API and
  avoiding an import cycle; `_scenario { reset }` clears them.
- The asking Harbour Brief is `BRIEFS.harbour` with the round's own effects taken out (`beforeRound`) and Studio's three
  picks written in (`withPicks`). Harbour's seed conversation, and every non-DRAFTING scenario, is the plan-mode done
  conversation; `TRANSCRIPTS.harbour`/`harbourMid` stay for the film's stage test; `REV` 12 re-seeds a running mock. The
  stalled scenario's Brief is a stopped read's first film write; `_scenario { interview: 'reading', fail: true }` stops a
  read after its first write with the API's "took too long" sentence. The messages route streams through a buffered
  `streamed()`. The mock's real pace is about 25 s a Harbour read (the API's 60 to 150 s); `slow` stretches the start.
- Dead code removed: turns.ts's app per-turn `app()` (`opening()` is website-only), interview-script.ts's `openStep` and
  `stepsLeft`, store.ts's `answeredCount`; the brief route and projectView no longer hold coverage back. The mock's approve
  route still accepts a stalled app with nothing blocking (the UI never offers it). Harbour's fixture has
  `access.signUp: []`, so its roles show no way in on the film (a fixture follow-up).

### 10.6 The Brief drawer (Phase 4)

- `over` on BriefCanvas is `{ px, side: 'left' | 'right' }`, not a number: the drawer at the right sets `--s-brief-over`, at
  the left (sides swapped) `--s-brief-over-left`; anything on `.s-brief-canvas` keeps `calc(12px + var(--s-brief-over,
  0px))` from the right and `calc(12px + var(--s-brief-over-left, 0px))` from the left (the film's foot uses both).
  BriefCanvas measures itself only while `over` is set, stores `{px, w}` so a new drawer width is framed at once, and gives
  the Canvas a `clear` inset only while 320 px (`ROOM`) of frame are left (below about a 1150 px window `clear` is off).
- `BriefDrawer` takes `side` (`data-side` flips with swapped sides; on phones it always slides from the right and covers the
  whole panel); `onWidth` is reported at once on open and close and 150 ms after a resize stops. `data-drawer="open"` sits
  on `.s-brief-stage`, not on the panel. The close `k-iconbtn` sits in its own bar row (the scroller's top padding is
  8 px). Motion uses UsageSheet's JS pattern (drawn closed for a commit, then `data-open`; hidden on `transitionend` with a
  320 ms fallback), not `@starting-style`; a closing drawer stays drawn one commit so focus can move to the toggle.
  `underDrawer()` treats a leaving drawer as covering nothing.
- **The soft panel floor:** an app Brief view's floor in the outer split = `max(400, min(704, body inner width − 8 −
  max(420, the saved conversation width from studio-pane-chat)))`, not a hard 704 px (which would narrow the conversation at
  1100 px and fold or overflow below about 1048 px). The body width comes from a ResizeObserver created in a layout effect;
  nothing reads layout during render; `--chat-width` is read as Kiln's 420 (`CHAT_WIDTH`).
- `setSheet(x)` with `x ≠ 'brief'`, while the address has `sheet=brief` and no valid `view=`, also writes `view=brief`, so
  closing the drawer never changes the view (covers the bare `?sheet=brief` link and every close path). Opening uses
  `setSheet('brief')`; the interview reaches `openBrief` through `useWorkspace()`. ⌘K reads "Close the brief" while open,
  else "Read the brief". For websites, Answered chips and the done card's Open also bring a phone's panel tab forward.
  The e2e helpers are `readBrief(page, path?)` and `withBrief(path)` (brief-view-kit.ts).
- Not done: the Layout-menu "Brief" row (out of scope); the toggle's `aria-expanded` background rule (it would restyle a
  Kiln button). To confirm: covered canvas cards can still take focus (WCAG 2.4.11); BriefDoc's live region is silent while
  the drawer is closed; while a project's kind is unknown the loading state is the canvas ground.

### 10.7 The interview film (Phase 5)

- **World.** Lanes and the fixed scene slots appear only where the world has a Brief and draws a film scene; otherwise the
  old row and `flows:other` stay. The workflow card's film caption shows only when the regions name a film scene, so the
  Build view keeps "5 states · 4 moves" in Simple. `RoleData` carries `n`. `filmOf` reads older stored Briefs defensively.
- **The phone layout** (numbers not in 5.2): cards 24 px apart (not 96: the character stays in the thread on phones),
  regions 160 px apart (not 340), the intro 600 × 940 (`NARROW_INTRO_H`, raised from 900 so the story is not cut), and no
  640 px minimum scene height. A module scene taller than its 560 px slot pushes the later scenes down when it arrives.
- **Wording.** Invites read "Invited by the manager", "… the manager or front desk" or "Invited by another physio"; one-step
  actions "Done on a booking", "Makes a booking" or "Done in one step"; sign-ups "Signs up · Makes their own account",
  placed by their profile record's module, else their role's, else the first. The intro says "Meet <name>" only when its
  scene is new; a rename "Now called <name>" ("A new name" over 40 characters); a reworded intro "Changed here"; lane cues
  the module's label; list acts "New: <items>" or "Changed here"; any cue over 40 characters is dropped.
  `says.modules([])`/`says.roles([])` are empty; `introSig` also drops a trailing comma, colon, semicolon or ellipsis.
- **Type.** Module, role and lane titles are 700 (5.3 said 600 for modules and lanes; Schibsted Grotesk is self-hosted
  only to 600, so they render the same). Module cards put the index inline before the label. Role cards begin "On the
  team"/"From outside"; Technical adds the role key and its way in. `RoleTag` gained size `lg` (15 px, 10 px dot); in the
  film the people sit on their own line, and lanes use `LANE_ITEM` 104 (was `FLOW_ITEM` 84) in both views.
- **Acts.** An app's `empty` is the canvas ground (`.s-brief-ground`), not null. Play the film again keeps
  `.s-brief-canvas` and `.theater[data-fitted]` mounted, hides the pieces, flies to the app and plays the first write from
  nothing; `replay()` sets `playing` at once, `skip()` also ends a waiting replay, a play with no acts sets `playing` false.
  There is no Play again for an app-only film; when its button goes while focused, focus moves to the App scene button.
  The sr-only "Playing: …" line is a sibling of `.s-brief-canvas` inside `section.s-brief-map`, not in the foot. When a
  rest aim is given and drawn, `fit` frames it even if the whole world fits (`Target.stay`; only BriefCanvas passes `rest`).
  `rest` is the last aim a play gave (on its end and on Skip).
- `sectionsOf().flows` keeps the full JSON of every workflow (build-canvas's `useChanges` reads it); the narrow "what
  plays" signature is a private `playOf` (states, ends, moves with `manifestRole`-normalised roles, module); a new `lists`
  section holds `flows:<part>`. The first-write trigger counts modules, roles, workflows, lists and tables, not pages. A
  cue's piece is chosen when it fires (`cueOn`). The modules act copies modules, `recordModule` and flows from the next
  film (not actions). A new workflow in a new lane gets a lane cue first, both on aim 0; it starts 900 ms after landing.
  Worked-out modules leave all their roles out of the signature; written modules keep them. `MAP_TEXT` excludes `lane:`
  and `intro`.
- **The character.** brief-view's turn effect records whether the film owned the character when the turn began, so a window
  crossing 760 px mid-turn ends the way it started. Gating `onWrote` with `!filmOwns()` also turns off the open drawer's
  follow ("Writing the brief ↓ · Show") on desktop apps while Studio writes. Facts: a module card shows "Part of the app"
  (Keeps, Who, Workflows), a role card "Who uses it" (Gets in, Starts on, Can).
- Extra exports: film.ts `REST`, `keyWords`, `recordKeyOf`, `introChips` (chips fixed by kind: audience 0, industry 1,
  scale 2), `introParts`, `hasStory`, `FilmGets`; film-world.ts its constants, `SCENES`, `isScene`, `Box`, `sceneBoxes`,
  `laneItems`, `laneBox`, `LaneOptions`; stage.ts `filmIn`, `Cue`, `FILM`, `filmless`, `ideaOnly` (`piecesOfRef` caches the
  linker in a WeakMap). Open: on workflow cards the role toggles (13 px) and RoleLines (14 px) read under 12 px at the 0.8
  floor; no browser check yet (the Phase 8 lab pass).

### 10.8 Background prep and database events (Phase 6, backend)

- **The data check files:** prelook writes `look.out.json` and `demo.out.json` with spec-run's `writeAtomic` (temp then
  rename; they were plain writes), so a Spec beside the LOOK never reads half a file. `check.out.json` is merged into
  `demo.out.json` as `checked` only when the check's key equals the rows' key (prelook merges it itself; `executeLook` is
  unchanged and the existing `writeBriefRow` merge carries it to `brief.demo.seed`). `demo.none` is written whenever the
  demo half ends without `demo.out.json`, including the "the Brief's rows still fit" early return.
- **The slot lend** covers website Specs (as before) and app Specs **with no prompt**: an app plan change follows no look
  and waits its turn. `designing` leaves out a cancelled LOOK (site ones too). At concurrency 1 an app Spec can run beside
  its LOOK and its one-run Build (3 runs, by design).
- **Approve and a running LOOK.** `prepFits` compares **`lookKey` only** (the stage asked for `demoKey` too on skeleton-1
  Briefs; that came from a design that queued a fresh LOOK, and with nothing queued it only threw away a fitting look, about
  60 s and $0.2; the Spec already refuses rows made for another data model, `rowsFromBrief`). Approve **only cancels a stale
  LOOK** (`stopStaleLook`, run before `prepareLook`'s fits check) and queues none: the Spec designs the look itself; a
  LOOK whose look still fits is followed. A stopped LOOK reads "Stopped at Approve: it was made for an earlier version of
  the brief" (status CANCELLED: `onCancel`/`cancel` take an optional reason, and `executeLook` keys its end on
  `run.stopKind === 'user'`). `briefAndPrep` does not follow a LOOK being stopped. A QUEUED LOOK cancelled by
  `briefAndPrep`, and the website's own Approve stop, still say "Cancelled by you".
- `spec.db pushed` is timely when Prisma's "in sync" line arrives (a separate process on the inherited pipe); modctl's
  "  db: seed …" may be buffered, and with neither line `pushed` is emitted just before `loaded` (to check on a real run).

### 10.9 The build film (Phase 6, web)

- `unfilmed(reveal, brief, sitemapAt, frame = null)` takes a 4th, optional argument (`m.frame`) for the Brief-only screens,
  and also drops `lane:` and `flows:<k>` keys. Once `useBuildStage` computes `film`, it goes to `revealOf` (`RevealInput.film`,
  a structural subset of `Film`).
- Lane-word fallbacks, `seedLoaded` included, apply only to runs that never send `spec.db` and are not edits.
  `doneBy.workflows` is true whenever `m.compiled`.
- **Strict scene order.** Database → Demo data → Look, strictly: late cut-ins in `finish()` wait for what their scene shows
  (database at pushed, demo at loaded), and a scene not ready blocks the ones after it (`break`, not `continue`), so the rail
  never goes backwards; a ready look is not moved ahead of an unready database in non-compiled runs (runs without a
  skeleton show Database, Demo data and Look as 2.5 s cut-ins after the site map). `squeeze` treats every live beat (waits
  and holds) as fixed and squeezes only what follows the last.
- **The cut rule:** a Skip or a stop ends waits and holds; a scene ready by the cut is squashed at it ("Show what is ready
  at once"); the others play as cut-ins in landing order; the Skip clamp runs before the cut-ins; `skipped` means
  `skipAt <= performedEnd`. use-theater's non-film path makes plan, workflowsDone, schemaDone, dbStart, dbPushed and
  seedLoaded all 0 (the look 0 once known), and the film's look is 0 whenever the Brief has one.
- Database and Demo data are ticked only when `dbTold` or `specEnd.ok`. `dbFrame` derives a state from the milestones when
  no step was told (an edit's database is ready at the snapshot), shows the failed line in the demo scene too, and before the
  rows load the demo caption reads "Loading the demo data…". After a refusal the Database item reads playing (two items can
  then read as playing). Captions beyond the spec: perch "Fixing the data model" on failure and "The tables are in the
  database" once pushed. `DatabaseSteps` uses the director's caption as its visible line (`.s-bc__db .s-bc__db-line`), so
  the owner's words show; a failed step's "Studio is fixing the data model" sub is dropped when the line ends with it. The
  director's captions are on screen only there (the intro opening on the database, the Database and Demo data scenes).
- **Active / unread:** the theater is withheld (`th: null`) while a finished one run's events are unread; technical keys are
  hidden first while the plan job is RUNNING or QUEUED, and also for an approved Brief whose plan job is not listed yet
  (`!plan`, only while SPECCING or BUILDING), computed from an empty schedule with the film's flags (`beforeFilm`). Reloading
  while the Spec runs hides the technical pieces until the events arrive.
- The optional agents.ts "Database" track ("Prisma · no AI") is in; it ignores an edit's `spec.db`. `useBuildStage` holds
  the current-run id in a Set (`earlier.on`), for the react-hooks immutability lint.
- **Mock:** compiled database loads at creating 2 s → pushed 8 s → loaded 13 s → ready 13.05 s from the plan's start (C8's
  6.6 said 2/5/8/8.05); `startSpec` always starts the plan 1.5 s after Approve, even beside a running or held LOOK
  (`lookAt` only for compiled plans: the LOOK's remaining seconds + 0.2, or null when held); the companion BUILD holds behind
  a held LOOK. First plans without a skeleton load their database after the checks.

### 10.10 Ask first, then plan (2026-11-25)

Ahsan's change (2.3, 2.4), across every layer:

- **Shared.** `MAX_ROUNDS = 2`; `roundsOf` and `InterviewRound`; `answersText(…, batch)` with "Follow-up:"; the forms'
  `batch` read leniently (≥ 1) and capped where written; `interviewStateOf` by the latest round; the `questions` event's
  `batch`.
- **Builder.** Tools per mode and round (C2): open and answers round 1 have `ask_batch`, round 2 does not; every app read
  has 20 turns. Input `round` and `earlier`. `ask_batch` held to `understandingGaps` (name and one-liner; sent back each
  time, bounded by the turns) instead of `finishGaps`; the sign-in and look refusals are gone; the demo-data refusal stays;
  a follow-up may not repeat an earlier round (`askedBefore`, `repairRound(sent, asked)`). The `update_brief` report tells
  an open run to ask once `understood`. `finish`'s sign-in `decided` line is required only when sign-in was neither said
  nor asked. `context()`/`taskOf` per stage; the prompt rewritten ("ask first, then plan", "What to ask", "Sign-in is worth
  asking", the look asked by feel). The bench runs open → answers (→ round 2).
- **API.** `readOf` gives `round`, `batch` and `earlier`; delivery writes `batch` = rounds asked + 1, at most 2;
  `POST :slug/answers` checks the latest round's id; the LOOK waits for a buildable Brief, so it starts after the run that
  writes the whole plan; Approve stays refused while asking.
- **Web.** The sticky stepper `plan-steps.tsx` (`.s-plan`, Kiln `k-plansteps`): Reading your idea · Questions (n) (or "No
  questions needed" once a plan was written without any) · Writing the plan · Follow-up (n), only once a follow-up exists ·
  Ready to build. The current step has heat and a live dot; nothing goes back to to-do; a stalled read stops where it was;
  none for `legacy` or once approved. The follow-up step sits **after** Writing the plan (the plan's deviation: the plan
  listed it before), because round 1's answers write the plan and may then open the follow-up. Questions slide in one by
  one as they stream (`BatchArriving`, the newest tab with a live dot); on Send each answer flies (`thread/fling.ts`) from
  its tab to the canvas piece its `about` names (`piecesOfRef`), else the app's intro card. A follow-up card is titled "A
  few follow-up questions" and its Review lists round 1's answers above its own.
- **Mock.** `openRun`: the read-back and the intro, modules and roles patches, then the questions; `answersRun`: the rest in
  film order, then the end, or with `_scenario { followUp: true }` a follow-up round of two (`batch` 2) whose answers
  always end it.
- **Film.** No structural change: the open run's patches play the intro, modules and roles during the questions; the
  answers run's workflows play as later acts (5.1).
- Websites are unchanged: one question a turn.
