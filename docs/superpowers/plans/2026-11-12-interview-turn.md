# Interview Turn Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the real interview readable and alive: questions in pieces, a wait that says what Studio is doing, Cinder that speaks, turns on the Claude API, and no model name in code.

**Architecture:** The page side is already built and approved against the mock (prototype commit on this branch). This plan promotes it: the interviewer writes questions in pieces and short notes, runs on the Claude API when a key is set (Claude Code otherwise) behind one line protocol, and the API relays, stores and replays a run's events. Models come from the environment.

**Tech Stack:** Bun, NestJS + Prisma (MySQL), Next.js app router, `@anthropic-ai/sdk` 1.3.0, `@anthropic-ai/claude-agent-sdk` 0.3.312, Playwright, Kiln runtime (plain JS).

**Spec:** `docs/superpowers/specs/2026-11-12-interview-turn-design.md` (read "UI Contract" and "API contract and schema" first; they are final).

## Global Constraints

- All paths are under `studio/` in the worktree `/home/festerduck/dev/chi/CodeCraftStarter-studio`, branch `abdulrehman/2026-11-05-studio-redesign`.
- No model name in `studio/builder/src` or `studio/api/src` outside the price table. Defaults live only in `studio/api/.env.example`: Sonnet 5.5 (`claude-sonnet-5-5`) at effort `medium` for every generation role, `claude-haiku-5-5` for the judge. Never an Opus model.
- Limits, verbatim from the spec: lead 0–3 lines of at most 20 words; question one sentence of at most 18 words; 2–4 suggestions; label at most 8 words; detail at most 16 words; note at most 8 words and 48 characters; thought at most 120 characters; the page sets a question as a title up to 24 words.
- Copy, exact: "Reading your answer", "Reading your idea", "Add more. Studio reads it next", "Pick one, or write your own", "Usually 10 to 20 seconds", "Longer than usual, still going", "Enough to plan now", "Studio is still reading your last answer."
- Cinder's lines are facts or the interviewer's own note. No separate model call for Cinder.
- Thoughts, notes and run events are never stored.
- Databases: tests use the throwaway container `studio-e2e-mysql` (127.0.0.1:3407). Never connect to 3306 or 4406.
- Never commit a change to the root `bun.lock` without asking the person first.
- Tests: no TDD suites. One runnable check per piece of non-trivial logic (`bun test`), and Playwright for what a person sees. E2E port per lane via `E2E_PORT`. One full e2e run at landing (Task 9), not per task.
- Before writing any code that calls the Claude API, load the `claude-api` skill and read `typescript/claude-api/tool-use.md` and `streaming.md`. Never guess an SDK name.
- `studio/web/public/demo.html` stays untracked.

## Review Focus

1. A thought or note that names a tool, or carries markup, reaches the API: the person must never see it; the stage words or the page's fact show instead. (Task 2 test.)
2. A stored message whose `lead` or `details` is not the expected list (null, a string, a list of numbers): the conversation still reads, with no lead and no second lines. (Task 4 test.)
3. `STUDIO_CLAUDE_AUTH=api-key` with a missing or refused key: the turn fails at once with the setup sentence and the person's words come back; it never hangs to the 240 s limit. (Task 5 test.)
4. A page reloaded in the middle of a turn, or a second tab: the open question is locked, the thought line follows the run, and a second answer is refused with the 409 sentence and given back. (Tasks 6 and 7 tests.)
5. The stream drops after some lead words and before the question: the turn is still being read on the server, so the page follows the run to its question, with no toast and nothing put back in the composer. Only when the run is really gone: the half-said lead and the thought line leave, one toast says so, the words are in the composer, Cinder goes back to listening. (Task 7 test; corrected after the whole-branch review.)

---

### Task 1: Models from the environment

**Files:**
- Create: `builder/src/models.ts`
- Modify: `builder/src/interviewer.ts`, `site/interviewer.ts`, `namer.ts`, `spec-run.ts`, `screens.ts`, `builder.ts`, `pages-run.ts`, `agent.ts`, `site/plan-run.ts`, `site/build-run.ts`, `site/change-run.ts`, `site/invent.ts` (all under `builder/src`); `shared/src/events.ts` (price fallback); `api/.env.example`
- Test: `api/test/models.test.ts`

**Interfaces:**
- Produces:
  - `type ModelRole = 'INTERVIEW' | 'PLAN' | 'BUILD' | 'FIX' | 'CHANGE' | 'JUDGE'`
  - `model(role: ModelRole): string` reads `STUDIO_MODEL_<role>`; throws `ModelUnset` when empty.
  - `effort(group: 'INTERVIEW' | 'GENERATE'): 'low' | 'medium' | 'high' | 'xhigh' | 'max'` reads `STUDIO_EFFORT_<group>`; throws `ModelUnset` when empty or not one of the five.
  - `modelProblem(roles: ModelRole[], efforts: ('INTERVIEW' | 'GENERATE')[]): string | null` → `"STUDIO_MODEL_PLAN is not set. Put it in studio/api/.env (see .env.example)."`
  - `priceOf(model: string): Price | null` in `shared/src/events.ts`; cost helpers return `number | null`.

Role of each constant today: interviewers → `INTERVIEW`; namer, spec (`MODEL`, `LOOK_MODEL`), screens, site plan (`CONTENT_MODEL`, `LOOK_MODEL`, `COMPOSER_MODEL`), invent → `PLAN`; site plan `JUDGE_MODEL` → `JUDGE`; `builder.ts` `MODEL`, `pages-run.ts` `WRITER`, site build `WRITER_MODEL` → `BUILD`; `pages-run.ts` `FIXER`, site build `FIXER_MODEL` → `FIX`; every `CHANGE_MODEL` and `site/change-run.ts` `MODEL` → `CHANGE`.

- [ ] **Step 1: Write the check** in `api/test/models.test.ts`: with the six model variables and two effort variables set, `model('PLAN')` returns the value; with `STUDIO_MODEL_PLAN` unset, `modelProblem(['PLAN'], [])` is the sentence above and `model('PLAN')` throws; `effort('GENERATE')` with value `"fast"` throws; `priceOf('no-such-model')` is `null`; `grep -rE "claude-(opus|sonnet|haiku|fable)" studio/builder/src studio/api/src` run from the test finds nothing.
- [ ] **Step 2: Run it** — `cd studio/api && bun test test/models.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Write `builder/src/models.ts`** and replace every model constant and every `effort: '…'` literal in the files above (`effort('INTERVIEW')` in the two interviewers, `effort('GENERATE')` elsewhere). Each entry point's `main` calls `modelProblem` with the roles it uses beside the existing `authProblem()` and prints `{ type: 'error', message }` then exits 1.
- [ ] **Step 4: Unknown model has no price.** `priceOf` returns `null`; the two `?? PRICES['claude-opus-5-5']` fallbacks go; where a cost is shown, `null` reads "cost unknown".
- [ ] **Step 5: `.env.example`** gains the eight variables with today's values.
- [ ] **Step 6: Run** `bun test` in `studio/api` and `studio/shared`. Expected: PASS. Then add the same eight lines to the local `studio/api/.env` (ask the person if the file cannot be edited).
- [ ] **Step 7: Commit** — `refactor(studio-builder): every model and effort comes from the environment`

### Task 2: Shared words and the two message fields

**Files:**
- Create: `shared/src/interview-say.ts`, `shared/test/interview-say.test.ts`
- Modify: `shared/src/index.ts` (export), `api/prisma/schema/studio.prisma`, `web/src/components/studio/thread/interview.tsx` (import `NOTE_MAX` from shared instead of its own constant)

**Interfaces:**
- Produces:
  - `ASK_LIMITS = { leadLines: 3, leadWords: 20, questionWords: 18, labelWords: 8, detailWords: 16, noteWords: 8 } as const`
  - `THOUGHT_MAX = 120`, `NOTE_MAX = 48`
  - `sayable(text: unknown, max: number): string | null` — trimmed text, or null when it is not a string, is empty, is longer than `max`, contains `<` or `` ` ``, or matches `/update_brief|preview_answers|\bask tool\b|\btools?\b|\bschema\b|\bjson\b|\bpatch(es)?\b|\blint\b|\bdimension\b|\bcoverage\b|\benum\b|\blifecycles?\b/i`
  - `lastSentence(text: string): string` — the newest whole sentence (ends in `.`, `?` or `!`), `''` when there is none yet
  - `readAskLead(raw: unknown): string[] | null` — a list of 1–3 non-empty strings, else null
  - `readAskDetails(raw: unknown, count: number): (string | null)[] | null` — a list of exactly `count` entries, each a non-empty string or null, with at least one string; else null
  - `overLimit(piece: { lead?: string[]; question: string; suggestions: { label: string; detail?: string }[] }): string | null` — the first limit broken, as a sentence the model can act on ("The question is 31 words; ask it in at most 18."), else null
  - `Message` rows gain `lead Json?` and `details Json?` (schema text in the spec).

- [ ] **Step 1: Write the check** `shared/test/interview-say.test.ts`: `sayable('I will call update_brief now', 120)` is null; `sayable('<b>hi</b>', 120)` is null; `sayable('  Two directors sign above $10,000  ', 120)` is the trimmed text; a 121-character thought is null; `lastSentence('One. Two is not done')` is `'One.'`; `readLead('x')`, `readLead([1])`, `readLead([])` are null and `readLead(['a','b'])` is the list; `readDetails(['d', null], 2)` passes and `readDetails(['d'], 2)` is null; `overLimit` names the question at 19 words, a 9-word label, a fourth lead line, and returns null at exactly the limits.
- [ ] **Step 2: Run** `cd studio/shared && bun test test/interview-say.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write `interview-say.ts`**, export it, add the two fields to `Message`, run `bun --cwd studio/api prisma:generate`.
- [ ] **Step 4: Run** the shared tests and `bunx tsc --noEmit -p studio/web`. Expected: PASS, clean.
- [ ] **Step 5: Commit** — `feat(studio-shared): what may be said in the interview, and a question's lead and details`

### Task 3: The interviewer writes the pieces

**Files:**
- Modify: `builder/src/interviewer.ts`, `builder/src/site/interviewer.ts`, `builder/prompt/interviewer.md`, the site interviewer's prompt under `builder/prompt/site/`
- Test: `api/test/interviewer-prompts.test.ts` (it already calls the tool handlers)

**Interfaces:**
- Consumes: `ASK_LIMITS`, `overLimit`, `NOTE_MAX` (Task 2); `model('INTERVIEW')`, `effort('INTERVIEW')` (Task 1).
- Produces (stdout lines, the protocol Task 4 reads):
  - `{ type: 'ask', question, lead: string[], dimension, suggestions: string[], details: (string | null)[], label, about }`
  - `{ type: 'brief.patch', …patch, note?: string }` — `note` on the first patch line of an `update_brief` call that gave one
  - input file: each transcript entry may carry `lead?: string[]`; `picked` may carry `detail?: string`

- [ ] **Step 1: Write the checks** in `interviewer-prompts.test.ts`: `ask` with a 30-word question returns an error result whose text is `overLimit`'s sentence, and the same call a second time is accepted and prints one `ask` line; an accepted `ask` with `lead: ['A.']` and `suggestions: [{ label: 'Yes', detail: 'It waits' }, { label: 'No' }]` prints `lead: ['A.']`, `suggestions: ['Yes', 'No']`, `details: ['It waits', null]`; `update_brief` with two patches and `note: 'Noted as a rule'` prints the note on the first patch line only; `context()` shows a transcript question with its lead before it and a picked answer as `Yes (It waits)`; both prompts contain the sentence "One question per turn." and the limits' numbers.
- [ ] **Step 2: Run** `cd studio/api && bun test test/interviewer-prompts.test.ts`. Expected: FAIL.
- [ ] **Step 3: Change the tools.** `ask` takes `{ lead?: string[], question, dimension, suggestions: { label, detail? }[], label?, about? }`; over a limit it is sent back once per turn (the existing `tooLongRejected` pattern, `MAX_WORDS` goes). `update_brief` takes `note?`. `preview_answers` is unchanged. `context()` and the input schema carry lead and detail. The website interviewer gets the same changes.
- [ ] **Step 4: Rewrite the "how to ask" part of both prompts**: one topic per turn; what was written down or the case in the lead lines; one question sentence; answers of a few words with an optional second line saying what the answer means; a `note` with `update_brief` saying, in the person's words, what was just written down. Include two worked examples built from the real transcript in the spec's "Why" (the $15,000 request; the look question, split into two turns).
- [ ] **Step 5: Run** the test. Expected: PASS.
- [ ] **Step 6: Commit** — `feat(studio-builder): the interviewer asks in pieces and says what it wrote down`

### Task 4: The API relays, stores and serves the pieces

**Files:**
- Modify: `api/src/studio/interview.service.ts`, `api/src/studio/site/site-interview.service.ts`, `api/src/studio/interview-ask.ts`, `api/src/studio/projects.service.ts` (`addMessage`, the messages read), `api/src/studio/projects.controller.ts` (`GET :slug/messages`)
- Test: `api/test/interview-turn.test.ts`

**Interfaces:**
- Consumes: the lines of Task 3; `sayable`, `readAskLead`, `readAskDetails`, `THOUGHT_MAX`, `NOTE_MAX` (Task 2).
- Produces: the `InterviewEvent` stream of the spec's UI Contract; `addMessage(projectId, m)` where `m` may carry `lead?: string[]` and `details?: (string | null)[]`; `Asked = { question, lead, dimension, suggestions, details, label, about }`.

- [ ] **Step 1: Write the checks** in `interview-turn.test.ts` (it drives `run` with a fake interviewer process): a `thinking` line "Two directors sign above $10,000." is emitted as `interview.thinking`; one that says "I will call update_brief" is not emitted; a patch line with `note: 'Noted as a rule'` is emitted with the note, and with a 60-character note it is emitted without one; an `ask` line with a lead streams the lead lines through `question.delta` (joined by `\n`), saves a message whose `text` is the question, `lead` and `details` are the lists, and emits `question.done` with `text`, `lead`, `details`; an `ask` line with no lead streams nothing and still emits `text`; a stored message whose `lead` is `"x"` is served with `lead: null` (Review Focus 2).
- [ ] **Step 2: Run** `cd studio/api && bun test test/interview-turn.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** in both services: the two new line kinds in `run`'s `onLine`; `say(project, asked, emit)` taking the whole `Asked`; the fallback question (no `ask` came) goes through the same `say` with an empty lead; the transcript handed to the interviewer carries each message's lead, and a picked answer's detail goes in `picked.detail`.
- [ ] **Step 4: Push the schema** to the test database only: `DATABASE_URL=<studio-e2e-mysql URL> bun --cwd studio/api prisma:push`. Run the test. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(studio-api): a turn carries Studio's thoughts, its notes and the question in pieces`

### Task 5: The interview on the Claude API

**Files:**
- Create: `builder/src/engine.ts`
- Modify: `builder/src/interviewer.ts`, `builder/src/site/interviewer.ts` (their `main`), `builder/package.json` (`@anthropic-ai/sdk` at `1.3.0`, the version `studio/api` pins)
- Test: `api/test/interview-engine.test.ts`

**Interfaces:**
- Consumes: `interviewTools(...)` handlers (Task 3), `model`, `effort` (Task 1), `lastSentence`, `sayable` (Task 2), `claudeAuth()` from `builder/src/auth.ts`.
- Produces:
  - `type EngineTool = { name: string; description: string; schema: z.ZodObject<z.ZodRawShape>; handler: (input: never) => Promise<{ content: { type: 'text'; text: string }[]; isError?: boolean }> }`
  - `type EngineRun = { system: string; prompt: string; tools: EngineTool[]; maxTurns: number; signal: AbortSignal; onThinking: (sentence: string) => void; done: () => boolean }` (`done`: the run has what it came for, e.g. the question was asked and previewed)
  - `type EngineResult = { ok: boolean; turns: number; spend: ModelSpend[]; costUsd: number | null; stopped?: 'refusal' | 'turns' | 'auth' | 'error'; message?: string }`
  - `runClaudeApi(r: EngineRun, client?: Anthropic): Promise<EngineResult>`
  - `runClaudeCode(r: EngineRun): Promise<EngineResult>` (today's Agent SDK run, with partial messages on so thinking is relayed the same way)
  - `engineFor(): typeof runClaudeApi` — `runClaudeApi` when `claudeAuth() === 'api-key'`, else `runClaudeCode`

- [ ] **Step 1: Read** the `claude-api` skill and its `typescript/claude-api/tool-use.md` and `streaming.md`.
- [ ] **Step 2: Write the checks** in `interview-engine.test.ts` with a stub client: a first response that calls a tool and a second that ends → the handler ran once, `ok` is true, `turns` is 2, `spend` sums both responses' token counts under the model's name; thinking deltas "One. Two" then ". Three." call `onThinking` with `'One.'` and then `'Three.'`, never more often than every 900 ms (inject the clock); a response with `stop_reason: 'refusal'` → `{ ok: false, stopped: 'refusal' }`; an `AuthenticationError` from the client → `{ ok: false, stopped: 'auth' }` with the message "The Claude API key was refused. Check ANTHROPIC_API_KEY in studio/api/.env." and no retry (Review Focus 3); `maxTurns` reached without `done()` → `stopped: 'turns'`.
- [ ] **Step 3: Run** `cd studio/api && bun test test/interview-engine.test.ts`. Expected: FAIL.
- [ ] **Step 4: Write `engine.ts`.** The API engine is one streamed Messages loop over the tools with the SDK's tool runner: adaptive thinking with summaries shown, `output_config.effort` from `effort('INTERVIEW')`, the system prompt cached, tool choice left to the model, `stop_reason` checked before any tool runs. Typed SDK errors only. The cost is `priceOf(model)` applied to the summed usage, `null` when the model has no price.
- [ ] **Step 5: Both interviewers' `main`** build their tools once as `EngineTool[]`, call `engineFor()`, print `{ type: 'thinking', text }` from `onThinking`, and print `usage` and `error` lines from the result exactly as they do today.
- [ ] **Step 6: Run** the test, then `interviewer-prompts.test.ts` and `interview-turn.test.ts`. Expected: PASS.
- [ ] **Step 7: The dependency.** Adding it to `builder/package.json` changes `bun.lock`. Stop and ask the person before committing the lockfile.
- [ ] **Step 8: Time one turn each way** (with the person's key in `studio/api/.env`): the same input file through `runClaudeCode` and `runClaudeApi`, printing milliseconds to the first line and to the `ask` line. Write both pairs of numbers into the ledger. This spends a few cents.
- [ ] **Step 9: Commit** — `feat(studio-builder): the interview runs on the Claude API when a key is set`

### Task 6: A run's events, kept while it runs

**Files:**
- Create: `api/src/studio/interview-runs.ts`
- Modify: `api/src/studio/studio.module.ts` (provider), `projects.controller.ts`, `projects.service.ts` (the `thinking` set goes), `interview.service.ts`, `site/site-interview.service.ts`
- Test: `api/test/interview-runs.test.ts`

**Interfaces:**
- Produces:
  - `type RunKind = 'opening' | 'turn' | 'edit'`
  - `class InterviewRuns { begin(projectId: string, kind: RunKind): { emit(e: InterviewEvent): void; end(): void }; live(projectId: string): RunKind | null; follow(projectId: string, on: (e: InterviewEvent) => void, onEnd: () => void): () => void }` — `follow` replays every event so far, then the live ones, then calls `onEnd`; with no run it calls `onEnd` at once; it returns the unsubscribe. A run is kept `KEEP_MS = 5000` after `end()`.
  - `GET /projects/:slug/interview/events` (event stream)
  - `POST :slug/messages` and `POST :slug/brief/edits` answer 409 `{ message: 'Studio is still reading your last answer.' }` while `live()` is not null
  - `Project.thinking` is `live()` being `'opening'` or `'turn'`

- [ ] **Step 1: Write the checks** in `interview-runs.test.ts`: a follower that joins after two events gets both, then a third as it is emitted, then `onEnd`; a follower that joins 1 s after `end()` gets everything and `onEnd`; 6 s after, `onEnd` at once and nothing else; `begin` while a run is live throws; `live()` is null after `end()`; an unsubscribed follower gets nothing more.
- [ ] **Step 2: Run** `cd studio/api && bun test test/interview-runs.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write `InterviewRuns`** and wire it: `openInterview`, `turn` and `edit` each `begin` a run, wrap their `emit` so events go to the run and to the request's own stream, and `end` it in a `finally`. The controller checks `live()` before it starts a turn or an edit.
- [ ] **Step 4: The stream route** uses `openSse` and `follow`, and unsubscribes when the client goes.
- [ ] **Step 5: Run** all of `studio/api`'s tests. Expected: PASS.
- [ ] **Step 6: Commit** — `feat(studio-api): a page that arrives in the middle of a run can follow it`

### Task 7: The page follows a run it did not start

**Files:**
- Modify: `web/src/lib/studio/api.ts`, `web/src/components/studio/thread/interview.tsx`, `web/src/lib/studio/failure.ts` (the 409 sentence), `web/src/app/api/mock/studio/projects/[slug]/messages/route.ts`, `web/src/app/api/mock/studio/projects/route.ts` (an opening run at real pace), `web/src/lib/mock/studio/real-shape.ts` (website questions in pieces)
- Create: `web/src/lib/mock/studio/runs.ts`, `web/src/app/api/mock/studio/projects/[slug]/interview/events/route.ts`, `web/e2e/tests/interview-turn.spec.ts`

**Interfaces:**
- Consumes: the routes of Task 6; the events of Task 4.
- Produces:
  - `followInterview(slug: string, signal?: AbortSignal): AsyncGenerator<InterviewEvent>` in `api.ts`
  - in `useInterviewHost`: `read(stream, start: { you: string; picked?: number; from: Line | null; task: string })`, the one reader both `run` (the page's own answer) and `follow` (a run it joined) use
  - mock `runs.ts` with the same `begin` / `live` / `follow` shape as Task 6

- [ ] **Step 1: Write the e2e spec** `interview-turn.spec.ts` (mock, `pace: 'real'` unless said):
  - "a turn never shows a caret alone": sample the thread every 200 ms from the pick to the next question; every sample has a thought line with words, or lead words, or the question.
  - "a real-shaped question is a short title with its lead and second lines": title at most three lines in a 420 px conversation; each option with a detail shows it; "Decide for me" is last and has no box.
  - "what was said stays in sight": after four answers, four rows and the idea are visible and there is no fold.
  - "Cinder works through the wait and says Studio's note": mood `working` at 1 s, 3 s and 5 s; the tag reads "Noted as a rule" after it lands; with the note removed from the mock event it reads "Updated".
  - "a page that loads in the middle of a turn follows it" (Review Focus 4): start a turn in one page, open a second; the second shows the thought line and a locked question, then the same next question; sending from the second while it runs is refused with "Studio is still reading your last answer." and the words stay in the composer.
  - "the stream drops while the lead is said" (Review Focus 5): abort after two `question.delta` events; the lead and thought line are gone, one toast, the answer is in the composer, Cinder's mood is `listening`.
  - "a new project's first wait": create a project at real pace; "Reading your idea" shows, Cinder is `working`, the first brief sentences appear before the first question.
  - "a long wait": `pace: 'slow'`; at 26 s the tag reads "Longer than usual, still going".
- [ ] **Step 2: Run** `E2E_PORT=<lane port> playwright test --project=desktop tests/interview-turn.spec.ts`. Expected: the follow, opening and 409 tests FAIL; the others PASS (the prototype has them).
- [ ] **Step 3: `followInterview` and `read`.** `useInterviewHost` follows when `p.thinking` and it has no turn of its own; it starts the turn at `'Reading your idea'` when the conversation has no question yet, else `'Reading your answer'`; a patch is applied to `live` only while the run's question is not yet in the messages; the open question is locked while the project is `thinking`. If the stream cannot be opened it polls as today.
- [ ] **Step 4: The 409** gives the words back to the composer with its sentence.
- [ ] **Step 5: Mock parity**: the mock's turn and a new project's opening go through `runs.ts`; the events route follows it; website questions get real-shaped entries for the dimensions its script asks.
- [ ] **Step 6: Run** the spec, then `brief-view`, `site`, `resilience` and `cinder` specs. Expected: PASS.
- [ ] **Step 7: Commit** — `feat(studio-web): the interview page follows any run, and says so when one is under way`

### Task 8: Cinder's voice moves into Kiln

**Files:**
- Modify: `design/kiln/tools/cinder-runtime.js`, `design/kiln/project/components/Cinder/README.md`, `design/kiln/parts/conversation.css`, `design/kiln/project/components/bundle.js` and `bundle.css` (rebuilt with `tools/mkbundle.mjs`), `web/public/kiln/bundle.js`, `web/src/kiln/kiln.css`, `web/src/kiln/kiln.d.ts`, `web/src/components/studio/cinder-says.tsx`, `web/src/components/studio/frame/frame.css`, `web/src/components/studio/views/brief-view.tsx`
- Test: `web/e2e/tests/cinder.spec.ts`

**Interfaces:**
- Produces on `KilnCinderLive`: `say(text: string, opts?: { ms?: number; once?: string; asked?: boolean }): void` and `hush(): void`, with the rules of the spec's Part 3 (one line at a time, the latest waiting line wins, `asked` is said at once, nothing over typing, `once` counts when shown). The tag is the runtime's own element, placed in the frame that places Cinder, outside the clipped layer, inside a `role="status"` region.
- `cinder-says.tsx` becomes two functions that call the runtime (`say`, `hush`); the follower loop and its CSS go.
- Kiln classes: `.k-option[data-quiet]`, `.k-turn`, `.k-lead`, `.k-cinder-says` replace `frame.css`'s `.s-ask .k-option[data-quiet]`, `.s-turn`, `.s-lead`, `.s-says`.

- [ ] **Step 1: Write the checks** in `cinder.spec.ts`: the tag's left edge stays within 1 px of Cinder's body edge plus 6 px through a hop's landing and through a pane resize; it is not shown while Cinder is in the air or carried; a second `say` while one shows is said after it, and `{ asked: true }` replaces it at once; with reduced motion it appears with no scale; the region's text is the line (for a screen reader).
- [ ] **Step 2: Run** the spec. Expected: FAIL.
- [ ] **Step 3: Move the tag into the runtime**, rewrite the README's rule ("Cinder never speaks" goes; Part 3's table and rules come in) and its wiring table, rebuild the bundle, copy it to `web/public/kiln/`, update `kiln.d.ts`.
- [ ] **Step 4: Move the CSS** into Kiln's conversation part and the vendored `kiln.css`; rename the classes in `interview.tsx`.
- [ ] **Step 5: Run** `cinder`, `brief-view` and `interview-turn` specs. Expected: PASS.
- [ ] **Step 6: Commit** — `feat(kiln): Cinder says a few words`

### Task 9: Landing

- [ ] **Step 1: One full e2e run**, desktop project, on a fresh server. Expected: all pass.
- [ ] **Step 2: Push the schema to the real Studio's database** (`studio-mysql`, 127.0.0.1:3408) only after the person says so; it adds two nullable columns.
- [ ] **Step 3: One real interview** on the API engine, five turns, in the `CodeCraftStarter-real` checkout after it is rebuilt: every stored question is within the limits or was set by the page's fallback; the usage ledger names only the models in `.env`; no thought or note shown names a tool. Record the time to the first thought and to the question for each turn.
- [ ] **Step 4: Film Cinder** through one slow turn and one opening, in dark, light, reduced motion and with the map folded; watch each film; fix what is wrong.
- [ ] **Step 5: Update** the ledger and the demo worktree.
