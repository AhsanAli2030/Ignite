# Studio interview: the turn, readable and alive

Date: 2026-11-12. Status: draft for approval. Branch: `abdulrehman/2026-11-05-studio-redesign`.

## Why

The interview is the first thing a person does in Studio. Against the real API it fails twice:

1. **The wait is dead.** A turn takes 8–21 s (measured on the real server; the opening takes 5–90 s). Until the first word of the next question, the thread shows a bare blinking caret (`thread/interview.tsx`, `<StudioLine text="" streaming />`). Nothing says what Studio is doing or what the person can do. During the opening Cinder sits idle on the composer while Studio works.
2. **The question cannot be read.** The interviewer writes one block of text: recap, scenario, sometimes two questions, then "Right?". The page sets all of it as the question title at 500 20px/26px. A real question is 40–60 words, so the title is a seven-line wall. Answers are long compound sentences, all at weight 500, and "Decide for me" looks like any other answer. In the answers fold the question is cut to one line, so a 50-word question shows its first six words.

Both come from one cause: the screens were designed and tested against mock data (a 9-word question, 3-word answers, a 0.4 s reply). The real interviewer has a different shape and a different speed.

Evidence: real text rendered in the real component, `q-dark-real.png` beside `q-dark-mock.png` (session scratchpad, to be copied to `studio/design/screens/audit/` if wanted).

## Goals

- A person can tell at a glance, in every turn: what Studio just did, what it is asking, and what they can answer.
- No moment of the interview shows only a caret. While Studio works, the page says what it is doing, truthfully, and Cinder shows it.
- The first landing (the opening) shows the person's one line becoming the start of a brief while they watch.
- The mock carries real-shaped text and a real-length wait, so this cannot regress unseen.

## Non-goals

- Reading an edit the person wrote into the brief (it has no thread line by design).
- A stop button for an interview turn.
- A progress count in the thread. The Brief head already says "About 3 more questions".

## Anti-goals

- Fake activity. No cycling labels, no progress that is not tied to a real event. Cinder's mood must tell the truth (Kiln rule).
- More words. The fix for hierarchy is structure and limits, not labels and captions.
- Cinder crossing the screen every turn.

## Part 1: the turn's layout

One turn reads top to bottom, and only one line is bright:

| Piece | What it is | Type |
|---|---|---|
| What was said | The person's idea, then every question with its answer, in sight for the whole interview (decided 2026-11-12: nothing the person said is put away while they are still saying it). Folded to "9 answers" only once the brief is approved | question 13/18 muted, answer 14/20 text |
| Thought | "Thought for 9s", opens to what Studio took from the answer (Part 2) | 13/18 secondary |
| Lead | Up to 3 short lines: what Studio wrote down, the scenario, or what it proposes. Each on its own line | 15/23 regular, text |
| Question | One sentence, one question | 500 20/26 ink (unchanged) |
| Answers | A short label, and an optional second line saying what it means | label 500 14/20 ink, detail 13/18 muted |
| Decide for me | Last, set apart from the answers, quieter: it hands the choice over, it is not an answer | ghost row |
| Composer | "Or answer in your own words" | unchanged |

The Question component already has the answer detail line (`QuestionOption.d`) and the thread already has the lead line (`Line.preface`). The real interviewer never fills them.

### The interviewer writes the pieces

The `ask` tool (`builder/src/interviewer.ts`, and its website twin) takes the pieces instead of one string:

- `lead`: 0–3 lines, each at most 20 words.
- `question`: one sentence, at most 18 words, one question mark. One topic per turn.
- `suggestions`: 2–4, each a label of at most 8 words with an optional `detail` of at most 16 words. One idea per answer, no "; and also".

The tool enforces the limits the way it already enforces `MAX_WORDS`: it sends the call back once with the reason, then accepts. The prompt (`builder/prompt/interviewer.md`, site prompt) is rewritten to match, with real examples.

### The page never trusts the limits

- A question over 24 words (the page allows a sentence that runs a little over the interviewer's 18), and every long question stored before this change, is not set at title size. If its last sentence is a question of its own, that sentence is the title and the rest is read before it; otherwise all of it is read as lead text (15/23) above the answers. One rule covers old transcripts and a model that ignores the limit.
- A past turn shows its short question and the answer. For an old message the question falls back to the map `label`, then to two lines of the text. What Studio said before a past question is not kept in the list: it is in the brief by then.
- The lead streams in as text; the question and its answers rise in whole (the existing 35 ms stagger). Today's word-by-word stream is cosmetic: the API chunks finished text (`api/src/studio/interview-ask.ts`).

### Draft data

- `Message`: add `lead Json?` (string list) and `details Json?` (one entry per suggestion, null for none; the same shape as `effects`). `text` stays the question sentence and `suggestions` stays the list of labels, so picks by index, effects and the transcript keep working.
- `question.done` carries `lead` and `details`. Final names are fixed in the API contract pass.

## Part 2: the wait

### What the thread says

The bare caret is replaced by Kiln's thought line (`StudioLine think`, already used by change turns):

| Moment | The line |
|---|---|
| Answer sent | "Reading your answer" (opening: "Reading your idea") |
| Studio reasoning | Studio's own thought, in its words, replaced about once a second |
| Brief being written | Names the piece: "Adding the Approvals screen" |
| Past 25 s | The thought line keeps Studio's thought; Cinder says "Longer than usual, still going" (Part 3) |
| Question arrives | Folds to "Thought for 9s"; opens to what it took from the answer |

The composer hint during a turn says the person can keep writing ("Add more. Studio reads it next"); queued words already work.

A thought is a sentence and the conversation is narrow: the line takes two lines before it is cut, and the interviewer's thoughts are relayed a sentence at a time.

Motion: the task text swaps with a 200 ms opacity cross-fade and 2 px blur, `--ease-out`; nothing else moves. A pick by key 1–N triggers no animation of its own. Reduced motion: the text swaps with no blur.

### What Cinder does

- **Truthful mood.** `working` whenever Studio is thinking: a turn, and the opening (idle today).
- **No travel on send.** It works where it already waits: the question's note on the map, or the composer, directly under the thought line.
- **Paced by real events.** It glances at each new thought (`attend`), hops to each piece as it is written (built), nods when the question lands (built), then waits by the new question (built). A quiet stream is a quiet Cinder.
- It says a few words (Part 3). Reduced motion: moods only, and its tag appears with no scale.

### What makes it true

- **Thoughts.** The interviewer streams thought summaries (`thinking: { type: 'adaptive', display: 'summarized' }`, partial messages), as `builder/src/agent.ts` does for `change.thinking`. A new live event, relayed and never stored. When the model does not think, the line keeps its stage words.
- **The opening streams.** Today the opening question is written in the background with no events and the page polls `thinking`. The API keeps the opening run's events for that run and serves them to the page (replay, then live). The page reads them with the same reader as a turn, so the brief, the map and Cinder come alive with no new page code. If the stream cannot be opened the page falls back to today's poll.

### Bad states

| State | What happens |
|---|---|
| Stream drops before the question | The turn goes on being read on the server (a closed page does not cancel it): the page follows the run to its question, with no toast and nothing put back. Only when the run is really gone: one toast, the words back in the composer, Cinder back to listening |
| Stream drops after the question | Not a failure (existing) |
| Offline when sending | Existing behaviour; the thought line never starts |
| Opening falls back to the fixed question | Thought line folds as normal; no error shown |
| Opening takes the full 90 s | Slow note at 25 s; the fixed question arrives |
| Reload during the opening | The stream replays from the start, then goes live |
| Second pick while one is read | Existing queue |
| Narrow window, map folded | Cinder works at the composer |

## Part 3: Cinder says

Decided by the person on 2026-11-12: Cinder speaks. This replaces the rule "Cinder never speaks" (Kiln README, 2026-11-05).

A small tag beside Cinder, in the mono its numbers use, holds a few words. The division is strict: **Studio's words are in the conversation; Cinder's are about the screen** (what just changed, what the person can do, where things stand). Cinder never asks or answers a question of the interview.

| When | Cinder says |
|---|---|
| The first question a person ever sees | "Pick one, or write your own" (once ever) |
| The first wait a person ever sees | "Usually 10 to 20 seconds" (once ever) |
| A wait past 25 s | "Longer than usual, still going" |
| It lands on a piece the answer changed | "New screen", "2 new screens", "Updated" (a website: page) |
| The brief gets enough in it, while the person is here | "Enough to plan now" |
| The person clicks Cinder | Where the brief stands: "62% covered, about 4 to go" |

Rules:
- Every line is true and comes from a real event or a real number. No small talk, no tips on a timer.
- One line at a time. A line that comes while another is said waits for it (the latest waiting line wins); only a line the person asked for (a click) is said at once.
- Nothing is said while the person is typing.
- The tag sits beside Cinder on the side with room inside the pane it is in, steps out while Cinder is in the air or in a hand, and is announced to screen readers (`role="status"`); Cinder itself stays decorative.
- Motion: in over 180 ms from the side Cinder is on, out over 120 ms. Reduced motion: no scale.

Two sources, in this order (decided 2026-11-12):

1. **Live, from Studio.** When the interviewer writes an answer into the brief it may add a `note`: what it would tell the person it just wrote down, in a few words ("They will get a message"). It comes in the same call as the patch, so it costs no extra request and no extra wait, and it is about something that really happened. Cinder says it at the piece it lands on, or where it is when the change touched nothing on the map.
2. **A fact the page has.** With no note (no API key, an old run, a note that runs past 48 characters or names a tool), Cinder says the plain fact: "New screen", "Updated". The hints, the wait lines and the click line are always facts.

A separate model call only for Cinder is not built: the interview stream already carries what Cinder needs.

In the prototype the tag follows Cinder from outside Kiln's runtime (`components/studio/cinder-says.tsx`). When approved it becomes `cinder.say(text, opts)` in the runtime, and the Kiln README's rule and wiring table are rewritten.

## Found on the way: folded cards kept their open height

In Firefox (and by the grid spec, Safari) a folded approval or error card stayed as tall as its open form, leaving about 66 px of empty space under "Brief approved" and "Plan approved". The hidden part sat in a `0fr` row beside a `1fr` row, and the spec sizes the `1fr` row from it. Fixed in Kiln (`parts/conversation.css`, the bundle, and the vendored `kiln.css`): once the fold has played, the hidden part has no height of its own. Two approved lines in a row now sit 4 px apart, as a list. Known limit: in Firefox the fold holds its height for the 280 ms of the animation and then drops; Chrome animates it. The full fix is one wrapper per part so each folds in its own single-row grid.

## Decided 2026-11-12: how Studio talks to Claude

- **Interview turns use the Claude API directly** (`@anthropic-ai/sdk`, streaming, the same three tools), billed to an API key. The first token, the thoughts and the brief patches reach the page as they are produced instead of after a Claude Code process has started and finished. Measure one turn each way before and after.
- **Claude Code stays as the fallback** when no key is set (`STUDIO_CLAUDE_AUTH=subscription`), and stays the engine for planning, building and changes, which need its file tools.
- **No model name in code.** Every model and effort comes from an environment variable, read in one place per package and listed in `.env.example`; a run that needs one that is not set stops at once and says which. Today `studio/builder/src` names a model in about 20 places across 13 files (interviewer, site interviewer, namer, spec, screens, look, builder, pages, change, site plan, site build, invent, judge). Defaults in `.env.example` keep today's choices: Sonnet 5.5 at medium effort for generation, Haiku 5.5 for the small judge, never Opus.
- The price table in `studio/shared/src/events.ts` stays one table keyed by model, and a model it does not know is shown as "cost unknown", not priced as another model.

## Build order

0. **Models from the environment.** One config module per package, `.env.example`, the stop-and-say check.
1. **Web only.** Thought line from events that already exist, Cinder truth and place, composer hint, slow note. Mock: real-length fixtures and a slow scenario. This alone removes the bare caret.
2. **The turn's pieces.** Shared types, builder tool and prompts (app and site), API storage and events, mock parity, Question and fold.
3. **The interview on the Claude API.** Streaming turn with the three tools, thoughts and notes relayed and filtered, Claude Code as the fallback.
4. **The opening stream and replay by run.** API, web, fallback.

Per the project pipeline: prototype steps 1 and 2 in mock first (ui-prototyping), approve, then the API contract and schema pass, then the plan.

## Checks

- Playwright, mock slow scenario: no frame of a turn shows a caret alone; the thought line's words change only on an event.
- Real-length fixtures: question title never exceeds three lines at a 420 px conversation; a legacy 50-word message renders at 15/23.
- Film of Cinder through one slow turn and one opening (dark, light, reduced motion, map folded).
- One real run on Sonnet 5.5 medium: every stored question within the limits, or rendered by the fallback.

## Settled after the builder check

- **The thought row is live only.** It is not stored. It stays above the question it led to until the next turn or a reload, and it shows "Thought for Ns" only when it has something to open to (Studio's last thought). No schema for it.
- **Stage words from a patch.** A small table names the pieces a person knows (a screen, a kind of person, a record, a rule, a notice, a report; for a website a page or a section). Every other patch says "Writing it into the brief". The latest event wins, and a name stays at least 600 ms so a batch of patches does not flicker.
- **Thoughts are filtered.** A thought that names a tool or uses the words the interviewer's prompt bans in questions is not shown; the stage words stay. Applied where the thought is relayed, so no page ever receives one.
- **What the interviewer reads back.** Its transcript carries the lead with the question, and a picked answer carries its detail with its label. A pick is still matched by its label.
- **Replay is by run, not only the opening.** The API keeps a run's events while it runs and the project read says a run is under way for turns too. A page that loads in the middle of a turn shows the thought line and a locked question instead of an open one (today it shows the old question as if nothing were happening, and a second answer can be sent). Kept in memory, dropped when the run ends.
- **Replay never applies a patch twice.** Patches are saved when the question is asked. Before that, the brief on the server has none of them, so a replay from the start is right. Once the run's question is in the messages the page reads the brief and takes only the previews from the stream.

## Calls made here (not yet the person's)

- Studio's thoughts show to everyone, in Simple too, as change turns do. The alternative is stage words only, with thoughts in Technical.
- No seconds counter while waiting.
- No part label or count above the question.
- "Decide for me" is set apart and quieter.
- The limits: lead 3 × 20 words, question 18 words, answer label 8 words, detail 16 words.
- The question keeps 500 20/26; it is the limit that fixes the wall, not a smaller size.

## UI Contract: the interview turn
UI approved: 2026-11-12

| Screen | Route | Key components |
|--------|-------|----------------|
| Brief view while Studio interviews (conversation, brief, map) | `/p/[slug]?view=brief` | `thread/interview.tsx` (`Interview`, `useInterviewHost`), `thread/line.ts` (`lineOf`, `shortOf`, `taskOf`), `kiln/question.tsx`, `kiln/msg.tsx` (`StudioLine` with `think`), `kiln/answered.tsx`, `views/brief-view.tsx` (Cinder's place, mood and lines), `studio/cinder-says.tsx`, `frame/workspace-frame.tsx` (composer hint), `frame/frame.css` |

Mock seam: `lib/mock/studio/real-shape.ts` (real-shaped questions, thoughts, notes, pace), `app/api/mock/studio/projects/[slug]/messages/route.ts`, `_scenario` with `pace: 'real' | 'slow'`.

### Data contracts

**The conversation** — `GET /projects/:slug/messages` → `Message[]` (`messageSchema`). New, both optional and null on old rows:
- `lead: string[] | null`: the lines said before the question.
- `details: (string | null)[] | null`: each suggestion's second line, by index.
- `text` is the question sentence; `suggestions` the answer labels.

**One turn** — `POST /projects/:slug/messages` `{ text, pick? }` → an event stream of `InterviewEvent`, in this order:

| Event | Shape | The page |
|---|---|---|
| `interview.thinking` | `{ text }` | The thought line's words; Cinder glances at it. Live, never stored |
| `brief.patch` | `BriefPatch & { note?: string }` | The brief and map change; the thought line names the piece; Cinder says `note` (at most 48 characters), else its own fact |
| `coverage` | as today | as today |
| `question.delta` | `{ text }` | The lead lines as they are said, a line break between two |
| `question.done` | `{ id, dimension, suggestions, label?, about?, text?, lead?, details? }` | The question in its pieces. Without `text`, what streamed is the question (a run from before the pieces) |
| `question.effects` | as today | as today |
| `error` | as today | as today |

**The project** — `GET /projects/:slug` → `thinking: boolean`: Studio is writing the opening question, and (new) a turn is being read for this project.

**A run's events again** — a stream of the same events for the run under way (the opening, or a turn after a reload): replayed from its start, then live, ended when the run ends. Path and shape are fixed in the API contract below.

## API contract and schema
Final for this work. Nothing here is stored except the two new message fields.

### Schema (`studio/api/prisma/schema/studio.prisma`, applied with `prisma db push`)

```prisma
model Message {
  // …as today…
  /// The short lines Studio said before the question, in order (a list of strings); null on a message from before questions had pieces.
  lead    Json?
  /// Each suggestion's second line, by index (a list of strings and nulls, the shape of `effects`); null when none has one.
  details Json?
}
```

No new model, relation or index: both are read with the message they belong to (`@@index([projectId, createdAt])` already serves that read). Thoughts, notes and a run's events are never stored.

### The interviewer's tools (`studio/builder/src/interviewer.ts`, `site/interviewer.ts`)

| Tool | Input | Rule |
|---|---|---|
| `update_brief` | `{ patches, note? }` | `note`: at most 8 words, what it would tell the person it just wrote down |
| `ask` | `{ lead?: string[], question, dimension, suggestions: { label, detail? }[], label?, about? }` | `lead` 0–3 lines of at most 20 words; `question` one sentence of at most 18 words; 2–4 suggestions, `label` at most 8 words, `detail` at most 16. Over a limit: sent back once with the reason, then accepted |
| `preview_answers` | as today (by suggestion index) | unchanged |

What it reads back: its transcript carries each of its questions with its lead, and a picked answer with its detail.

### Two engines, one line protocol

The interviewer process prints the same JSON lines whichever engine runs it:

| Line | Shape | New |
|---|---|---|
| `thinking` | `{ text }`: the newest whole sentence of its summarized thinking, at most once every 900 ms | yes |
| `brief.patch` | a patch, with `note?` on the first patch of an `update_brief` that gave one | `note` |
| `coverage` | as today | |
| `ask` | `{ question, lead, dimension, suggestions: string[], details: (string \| null)[], label, about }` | `lead`, `details` |
| `effects`, `error`, `usage` | as today | |

- **Claude API engine** (when `STUDIO_CLAUDE_AUTH=api-key`): `@anthropic-ai/sdk`, one streamed Messages loop over the three tools (the handlers `interviewTools` already has), adaptive thinking with summaries shown, the system prompt and tools cached, at most 10 model turns (4 for an edit), stopped on SIGTERM. A refusal or a turn limit is the existing "stopped before asking" error. `usage` is priced from the response's token counts and the shared price table.
- **Claude Code engine** (subscription): the Agent SDK run as today, with partial messages on so `thinking` lines come the same way.

### The API (`studio/api/src/studio`)

| Route | Change |
|---|---|
| `GET /projects/:slug/messages` | Each message carries `lead` and `details` |
| `POST /projects/:slug/messages` (event stream) | Emits `interview.thinking`, `brief.patch` with `note`, `question.delta` for the lead lines, `question.done` with `text`, `lead`, `details`. **409** with "Studio is still reading your last answer." when a run is under way for the project |
| `POST /projects/:slug/brief/edits` | Same 409 |
| `GET /projects/:slug` | `thinking` is true while any interview run (opening, turn) is under way |
| `GET /projects/:slug/interview/events` (event stream, new) | The run under way: its events from the start, then live, then the stream ends. No run: ends at once, with nothing |

- **Runs in memory.** One record per project while a run goes: its kind, its events so far, who is listening. `emit` appends and fans out. Dropped 5 s after the run ends. This replaces `ProjectsService.thinking`.
- **What may be said.** One function passes a thought or a note only if it names no tool and none of the words the prompt bans in questions, and is within its length (thought 120 characters, note 48). What does not pass is not sent.
- **Saving.** `addMessage` takes `lead` and `details`. Patches are still saved when the question is asked, so a replay from the start never applies one twice: a page that finds the run's question already in its messages takes only `question.effects` from the stream.

### Models from the environment (`studio/api/.env`, passed to every builder run)

| Variable | For |
|---|---|
| `STUDIO_MODEL_INTERVIEW` | both interviewers |
| `STUDIO_MODEL_PLAN` | namer, spec, screens, look, a website's content, look and composer, the inventor |
| `STUDIO_MODEL_BUILD` | page and site writers, the app builder |
| `STUDIO_MODEL_FIX` | the fixers |
| `STUDIO_MODEL_CHANGE` | changes to a running app or site |
| `STUDIO_MODEL_JUDGE` | the small judge |
| `STUDIO_EFFORT_INTERVIEW`, `STUDIO_EFFORT_GENERATE`, `STUDIO_EFFORT_SMALL` | the effort each group runs at (`SMALL`: the namer and the small judge, which ran at `low`) |

One module in the builder (`models.ts`) reads them; a run that needs one that is not set stops before it starts and names the variable. `.env.example` holds today's values. No model name is left in `studio/builder/src` or `studio/api/src` outside the price table.

### The page, beyond the prototype

- A project that says `thinking` with no turn of this page's own opens `GET …/interview/events` and reads it as a turn: the thought line, the brief, the map and Cinder follow it; the open question is locked meanwhile. If the stream cannot be opened the page polls as today.
- A 409 gives the person's words back to the composer with the sentence above.
- Mock parity: the mock serves the same stream for a turn under way.

### Kiln

- `cinder.say(text, { ms, once, asked })` moves into the runtime (the tag rides Cinder's own frame; today's outside follower lags it by one), with the README's rule and wiring table rewritten.
- The Question's quiet option and the turn's spacing move from `frame.css` into Kiln's conversation part.
