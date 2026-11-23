# Studio interview, v3: answers as controls, and a wait the character plays through

Date: 2026-11-20. Status: design approved 2026-11-20; the UI prototype approved 2026-11-20 (the UI Contract is at the end). Branch: `abdulrehman/2026-11-20-interview-v3` (worktree
`CodeCraftStarter-interview`, off the palettes branch `abdulrehman/2026-11-20-character-palettes`).
Builds on `2026-11-12-interview-turn-design.md` (the turn's pieces, the wait's events, what the character says).

Seen and liked by the person before this was written:
- the mockup `studio/design/screens/interview-v3.html` (main checkout, untracked): the rail, the six controls, the wait;
- the prototype page `/dev/interview` in this worktree (mock mode): the wait with Gather, Clinker, Bisque and Cinder.

## Why

The interview is the first thing a person does in Studio. Today a turn is all text: every earlier question and answer,
a thought line, up to three lead lines, a 20px question, two to four text answers. A turn takes 8 to 21 s, and through
it the page shows one changing line of words. The person's words (2026-11-20): "make the text less and add interactive
animated live elements more", the characters "could have a role", and while the agent thinks "the UI feels boring if
it takes too long so we should activate our characters animating and playful abilities accordingly".

## Goals

- The open question is the one large thing on the rail, and the words it is about are in the room's colour.
- The answer is the control that fits the question, from a small library that can grow: pick one, yes or no,
  pick several, a scale, a number, your own words.
- What the person said stays in sight for the whole interview, as chips, not as a list of questions and answers.
- The wait is the answer being used. It goes to the character; the character plays with it while Studio thinks, more
  the longer it takes; it throws a spark at each piece Studio writes; each piece is listed in the rail as it lands.
- Every character does this, each in its own manner and its own colour.
- The interviewer chooses the control. An old question, or a control the page cannot read, still works.

## Not in this work

- Voice, a stop button for a turn, storing Studio's thoughts.
- More kinds of control than the six (a date, an order to drag, a picture). The library is made so one more is small.
- A change to the brief, the map or the approval card.
- The palettes work itself (another branch). This work uses its tokens.

## What would make it a failure

- Motion that claims progress. A spark count is the number of thoughts Studio has had; nothing fills, counts down or cycles.
- A control that hides what will be sent. The send button always says the answer in words.
- Text coming back: captions under controls, labels over the question, a second line where one will do.
- Play that gets in the way: a spark or the character over the answer controls, the composer's text, or a chip being read.
- Motion on a keyboard pick. Keys 1 to N and ↵ answer at once.
- A question the person cannot answer because the interviewer sent a control the page does not know.
- An edit under `studio/web/src/creature/` that is not written down for the session that owns that code.

## Constraints

- One interviewer protocol, two engines (the Claude API, and Claude Code as the fallback), and two interviewers (apps
  `builder/src/interviewer.ts`, websites `builder/src/site/interviewer.ts`). Both get the same change.
- A picked answer is applied from the question's stored `effects` when the answer's text is the suggestion as written
  (`api/src/studio/interview-ask.ts`, `applyPick`). That path stays the only way an answer is applied without a model call.
- Kiln owns components (`studio/design/kiln/parts`, then `kiln:sync`). Screen files do not restyle `k-` classes
  (`kiln-boundary.test.ts`).
- The page's character is whichever body the person chose, behind one interface (`CinderApi`, `hooks/use-cinder.ts`).
  A 3D body needs about 100px of air above what it stands on; Cinder needs 40.
- Fluid-interface rules (the 2026-11-06 plan addendum): 1:1 drag that keeps the grab offset, the release speed handed to
  the spring, a momentum-projected snap, no animation on keyboard actions, reduced motion as fades.
- No tests per step (CLAUDE.md); UI checks in Playwright at the end of each task (the person's rule, 2026-11-05).

## Approaches considered

How far "less text" goes (the person chose on 2026-11-20):
- A, the wait only. B, the wait and a slimmer turn. **C, B and answers as controls: chosen** ("go with C").

How the interviewer sends a control (the person: "go with your pick", 2026-11-20):
1. **One `ask` tool with a `control` field: chosen.** The answers list stays, so previews and picks keep working. An
   unknown kind falls back. The smallest change to two interviewers and two engines.
2. One tool per control. A tight schema each, but six or more tools in every turn's prompt, and the turn engine
   (asked once, sent back once, then previews) would have to know each.
3. The page guesses from the answers. No interviewer change, but it cannot know that several may be picked, or a
   number's range. **Kept as the fallback** for a question with no control (`controlOf`, below).

Where the play is drawn:
- **The page's own elements over everything: chosen**, as `workspace/ember.ts` already does. No body's code knows of the
  sparks, so all four characters play with one module (`thread/play.ts`, built in the prototype).
- Inside each body's renderer. Truer hands, but four implementations in code another session owns.

## The design

### 1. The control (shared, `studio/shared/src/ask-control.ts`)

```ts
type AskControl =
  | { kind: 'choice' }                    // 2–4 suggestions: pick one
  | { kind: 'confirm' }                   // exactly 2 suggestions, the first is the yes
  | { kind: 'multi'; on: number[] }       // 2–6 suggestions; `on`: the ones Studio proposes
  | { kind: 'scale'; at: number }         // 3–5 suggestions in order, least to most; `at`: Studio's own pick
  | { kind: 'number'; min: number; max: number; step: number; value: number; unit: string; marks?: { at: number; label: string }[] }
  | { kind: 'words' };                    // 0–3 suggestions, each a whole answer to start from
```

- `number` has no suggestions. `(max − min) / step` is a whole number, at most 200. `value` is on a step. `unit` is
  at most 3 words ("minutes", "orders a day"). At most 5 marks, each label at most 2 words.
- `focus` (beside the control, optional): 1 to 4 words that occur in the question, drawn in the room's colour.
- Limits that change (`interview-say.ts`): the lead is at most 1 line (was 3); the question at most 14 words (was 18);
  a `multi` may have 6 suggestions. A proposal of several things (alerts, reports, the demo people) is a `multi` with
  every proposed thing on, not lead lines.
- `readAskControl(raw, suggestions)` returns a valid control or null. `controlOf(message)` is what the page draws: the
  stored control when it is valid for the message's suggestions; else, for a message that has suggestions, a guess: two
  that start "Yes" and "No" `confirm`, otherwise `choice`; else null (a plain line, as today).
- `isQuestion(message)`: it has suggestions, or a stored control of kind `number` or `words`. This replaces every
  "has suggestions" test that decides whether a question is open (below, "Settled after the builder check").
- `answerText(control, suggestions, pick)` is the one place the words of an answer are made: the label (choice,
  confirm, scale); the labels joined with ", ", or "None of these" (multi); `"<value> <unit>"` (number).
- "Decide for me" stays a suggestion, last, on `choice` and `words` only. On the others Studio's own pick is already
  showing (`on`, `at`, `value`), and Send takes it.

### 2. The interviewer (app and website)

- `ask` takes `control` and `focus`. A control that breaks a rule above is sent back once, naming the rule; a second
  one is accepted as `choice` (or `words` with no suggestions). The line protocol's `ask` carries both.
- The prompt gets "Choose the control": when each fits, one example each, and the rule that a proposal in a `multi` is
  not in the Brief yet.
- `preview_answers` is unchanged for `choice`, `confirm` and `scale`. For `multi`, each option's patches must stand
  alone: an append (`path` ends in `.-`) or a removal by its words; the tool sends back anything else. `number` and
  `words` have no previews: the next turn records the answer, as it does typed words today.

### 3. The API

- `Message` gains `control Json?` and `focus String?` (draft; final names in the API contract pass). `question.done`
  carries `control` and `focus`.
- The answer's `pick` becomes one of `{ message, option }`, `{ message, options: number[] }`, `{ message, value: number }`.
  `applyPick` applies a `multi` pick as the picked options' effects, in the order of the options, in one write, when the
  answer's text is `answerText` of that pick. Anything else is read as typed, as now. A `value` pick applies nothing.
- The interviewer's transcript gets the answer's words, and for a pick what it was a pick of, as now.

### 4. The rail (web)

Top to bottom, bottom-anchored above the composer:

| Piece | What it is |
|---|---|
| The idea | The person's first words, two lines, opens on a press |
| Trail | One chip per answer: the answer's words (cut at one line), the question as its tooltip. The newest is hot while Studio reads it, then cools and keeps the number of pieces it became (live only, not stored). After the brief is approved the trail folds as answers fold today |
| Lead | None or one line, 15/22 |
| Question | 600 28/32, the focus words in `--ember-text` |
| Control | By kind, below |
| Send | For `multi`, `scale`, `number`: one 48px button in `--ember` that says the answer ("Send 2 people", "Choose notes", "45 minutes") |
| Decide for me | A quiet row, on `choice` and `words` |
| Composer | "Or answer in your own words"; for `words` it wears the heat edge and takes focus |

Controls (new Kiln parts; a registry `kind → component` in `components/studio/thread/controls/`):
- **Tiles** (`choice`, `confirm`, `multi`): 17/24 semibold label, optional 13/18 detail, a key number or a checkbox.
  `confirm` is two tiles side by side. Hover or focus: `--ember-soft` fill and an ember edge. A pick: solid `--ember`.
- **Dial** (`scale`, `number`): a card with a large read-out (the stop's label and detail, or the number in mono 52px
  with its unit, typeable), one track with a 28px thumb, marks under it that are buttons, and for a number − and +.
  The thumb follows the pointer 1:1 keeping the grab offset, is thrown with the release speed, and lands on the stop its
  momentum reaches (`Kiln.motion.snap`); a press on the track springs it there; arrows, Home and End step with no animation.
- **Starters** (`words`): up to three pills; a press sends that one.

Keys, never while typing: 1–N pick (`choice`, `confirm`), toggle (`multi`) or set the stop (`scale`); ↵ sends
(`multi`, `scale`, `number`).

Previews: the map and the brief ghost what the answer would write. `choice` and `confirm`: the option under the
pointer or focused, as today. `scale`: the stop the thumb is on. `multi`: every option that is on, plus the one under
the pointer; a toggle shows or hides its ghost at once.

Colour (told to the person, 2026-11-20): inside the open question the room's heat is also on what the person is about
to hand over (hover, a checked tile, the thumb's ring, Send). The palettes doc's failure line "heat reads as selected"
gets this one exception, written into it; everywhere else heat still means "being made".

### 5. The wait

What the rail shows from the moment an answer is sent:
- the thought line (as the 2026-11-12 design: stage words, Studio's thought, the piece being written), at the left of a
  block 112px tall, so the right of it is clear air over a dashed slot;
- the slot: where the first piece will land, and what the character stands on;
- a row for each piece a patch names (a screen, a kind of person, a record, a rule, a notice, a report; a page or a
  section for a website), hot as it lands, then cool. A press opens it in the brief. Past four rows: "+N more".

What the character does (`thread/play.ts`, as in the prototype):

| Real event | The character |
|---|---|
| The answer is sent by pointer | A spark flies from the answer to it; it catches it and nods. By key: it simply has it |
| The catch is over | It leaves the composer for the slot (only after the nod: a nod asked for mid-trip takes the trip's place) |
| A thought arrives | One more spark in the air, three at most |
| Time passes with nothing landing | In turn, then round again: a spark skips across the trail and each chip lights (2.6 s); a high toss it watches (5 s); the sparks stacked and balanced, swaying more (7.2 s); a trip to the map piece the question is about, a look, and back (10.4 s); from 16 s one of these every 3.6 s |
| A piece is written | It throws a spark from where it is to that piece, which takes the heat edge; the row lands in the rail. A burst of pieces is thrown 350 ms apart |
| Studio starts the next question | It goes home to the composer |
| The question arrives | The sparks go. After more than 12 s they are let off first, with a glad hop |
| 25 s | It says "Longer than usual, still going" (existing) |
| The turn fails | The sparks fade, it goes home; the words are back in the composer (existing) |

- Whenever it is in the air or in the person's hand, its sparks trail it. A spark near the pointer is batted away,
  falls, bounces off the rail's edges and the composer, and is pulled back; a touched tower topples.
- Each character has a manner (`MANNER`): how heavy its sparks are, how high and how soon it throws, how much a tower
  sways, and the spark's shape (Cinder a square, Gather a drop, Clinker a shard, Bisque a dab). Colour is the room's heat.
- A throw goes to the piece on the map when the map shows it, else to that piece's section in the brief, else to the
  live dot of the tab or rail that hides it. A trip is made only where the character can show itself standing (`stands`).
- A run this page did not start (the opening, another tab's turn) plays the same, without the catch. On the opening the
  spark comes from the person's idea.
- With a question open the character is at home on the composer (today it waits by the question's piece on the map),
  and looks at the piece an answer is about while that answer is pointed at.
- Reduced motion: no sparks, no trips. Mood, the heat edges, the rows and the lines it says carry it.
- `views/brief-view.tsx` loses the hop onto each written piece and the wait by the question's piece; it keeps every
  line the character says.

## Module breakdown

| Module | What changes |
|---|---|
| `studio/shared` | `ask-control.ts` (the type, the readers, `controlOf`, `answerText`); `interview-say.ts` limits; `events.ts` (`question.done`, the pick) |
| `studio/builder` | `ask` and `preview_answers` in both interviewers; both prompts |
| `studio/api` | `Message.control`, `Message.focus`; the answer DTO; `applyPick`; the transcript line |
| Kiln (`studio/design/kiln/parts`) | Parts: ask (lead, question, focus), tiles, dial, send, starters, trail, made rows and slot. Their previews |
| `studio/web` | `components/kiln/*` wrappers; `thread/controls/`; `thread/interview.tsx` (the render; the host's `ask`, `preview`, `Turn.picked` take the pick's three shapes); `thread/play.ts` and its styles; `views/brief-view.tsx` (the character) |
| Mock | A fixture question of each kind; the mock interviewer sends controls; the slow scenario |
| Design screens | `interview-v3.html` becomes the approved screen; SCREENS.md |

Draft Prisma (`studio/api/prisma/schema/studio.prisma`):

```prisma
model Message {
  // …
  /// How the question is answered (studio-shared `AskControl`); null on a message from before controls: the page guesses (`controlOf`).
  control Json?
  /// The words of the question it is about, drawn in the room's colour.
  focus   String?
}
```

## Bad states

| State | What happens |
|---|---|
| A control the page cannot read (old message, bad JSON, a kind from a newer server) | `controlOf` draws tiles or words; the answer is sent as typed words |
| A typed number outside the range | Kept as typed and sent as words; nothing is applied |
| `multi` with nothing on | Send reads "None of these" and sends that |
| A second press while one is read | The control is locked on the first (existing queue) |
| A pick whose effects no longer apply | Read as typed (existing); the ghost is taken back |
| The stream drops mid-wait | The page follows the run (existing); the play goes on while Studio is reading |
| A reload mid-wait | The run replays; thoughts in a burst add at most three sparks |
| The map is folded, or a phone | Throws go to the live dot; no trip; the play stays in the conversation tab |
| The person types during the wait | The play goes on at the slot, clear of the composer; nothing is said over typing (existing) |
| The person picks the character up | Its sparks trail it; put down, it goes back to the slot |
| No WebGL | Cinder takes the body's place (existing) and plays |

## Checks

- Playwright, mock: each control by pointer and by keys; the dial dragged, thrown and stepped; `multi` toggles with
  their ghosts; an unknown control falls back; a legacy long question still reads.
- Film of one real-length and one long wait for each character, dark and light, and one under reduced motion.
- 390px wide: every control, and a wait.
- One real interview on the generation model: every stored question has a valid control or draws by the fallback, and
  at least three kinds were used.
- `kiln-boundary.test.ts` passes.

## Settled after the builder check

A reviewer read this as a builder would (2026-11-20). Four gaps, each settled here as my call:

- **The interviewer reads what it offered.** A transcript line for one of Studio's questions carries, after the lead
  and the question, its control: the suggestions with their second lines, which were on (`multi`), Studio's own pick
  (`scale`), or the range, the value and the unit (`number`). So words typed in place of a control ("yes, but not the
  weekly one") can be read. `transcriptOf` (API) and `told` (both interviewers) change; the cost is a line per question.
- **A `multi` pick is all or nothing.** `preview_answers` must give patches for every option of a `multi`; one that
  cannot be predicted is sent back once, and if it is still missing the question keeps no effects at all. `applyPick`
  applies a `multi` pick only when every picked option has its patches and the one write succeeds; otherwise nothing
  is applied and the answer is read as typed, so the model records it. What the interviewer is told is
  `picked: { option, applied }` for one option, as today, or `picked: { options, applied }` for a `multi` (revised in the
  API contract below: the one-option shape is kept, so nothing that reads it changes). The page's check that the patches
  it previewed are the ones arriving reads the picked options' effects joined in ascending order of option.
- **What makes a message an open question** is `isQuestion` (§1), not "it has suggestions". A `number` question and a
  `words` question with no starters are questions because their control is stored. A message with neither stays a plain
  line. The fixed question the API says when the interviewer ends without one (`interview.service.ts`, `FALLBACK`) is
  stored with `control: { kind: 'words' }`, so it is drawn as a question to answer in the composer. The tests on
  `suggestions.length` and `options.length` in `thread/interview.tsx` and `thread/line.ts` become `isQuestion`.
- **Kiln's Question is retired.** Only the interview and the Kiln gallery use it. The new parts take its place, and the
  specs that read `.k-option` are rewritten in this work. `Answered` and `AnsweredFold` stay: they draw the answers once
  the brief is approved, as today.

## Calls made here (not yet the person's)

- The six kinds, and their limits.
- A proposal is a `multi`, so lead lines drop to one, and the question to 14 words.
- "Decide for me" only on `choice` and `words`.
- `multi` previews show every option that is on.
- The piece count on a chip is live only.
- With a question open the character is at home, not by the piece on the map.
- The trick times (2.6, 5, 7.2, 10.4 s; then every 3.6 s from 16 s) and the manner numbers, as in the prototype.
- The 3D bodies' hands do not move with the sparks in this work.

## Order of work (after approval)

Per the project pipeline: the UI prototype of the whole turn in the mock app (ui-prototyping), the person's approval
and the UI Contract appended here, then the API contract and schema pass, then the plan.

## UI Contract: the interview turn
UI approved: 2026-11-20

Approved by the person on the mock (`http://localhost:3272/interview-real.html`): "I like it a lot go". Committed as 0227b964.

| Screen | Route | Key components |
|--------|-------|----------------|
| Brief view while Studio interviews (conversation rail, brief, map) | `/p/[slug]?view=brief` | `thread/interview.tsx` (`Interview`, `useInterviewHost`: `ask(text, pick?, from?)`, `preview { id, on }`, `Turn.made / sent / choosing / thoughts`, `pieces`), `thread/line.ts` (`lineOf`, `pieceOf`, `messagePick`, `optionPick`), `thread/controls/` (`AnswerControl`: the registry from a control's kind to its part), `components/kiln/ask.tsx` (`Ask`, `AskThink`, `Made`, `Trail`), `components/kiln/answer.tsx` (`Tiles`, `Starters`, `AnswerSend`, `AskDecide`), `components/kiln/dial.tsx` (`Dial`), `thread/play.ts` (`createPlay`, `throwSpark`, `MANNER`), `views/brief-view.tsx` (the character through a turn), `frame/workspace-frame.tsx` (the composer while a `words` question is open) |
| The same view for a website | `/p/[slug]?view=brief` | The same parts; the mock's website interviewer sends `choice`, `words` and `multi` |
| Controls gallery (mock mode) | `/dev/kiln#ask` | Every control kind, the trail, the thought line, the made rows |
| The wait lab (mock mode) | `/dev/interview` | A scripted wait, to watch the play with each character |

Kiln: the part `studio/design/kiln/parts/ask.css` (`.k-ask`, `.k-tiles`, `.k-tile`, `.k-dial`, `.k-answer-send`, `.k-starters`, `.k-trail`, `.k-made`). The page's own: `.s-spark` (`thread/play.css`).

As approved, where it differs from the mockup:
- The send button of a `multi` reads the answer's words ("The patient, The physio"), as every send button does.
- A picked answer's first piece lands at once (its stored effects are saved when the turn starts), so the first spark follows the catch.
- The thought is at the top of its block; the character's tag is said under it.
- A `confirm` answer's chip reads the label ("Yes"); the question is its tooltip.

### Data contracts

The page reads a message with the mock's zod schema (`studio/web/src/lib/mock/studio/schemas.ts`), in mock and in real mode:

```ts
Message = { id, role: 'PERSON' | 'STUDIO', text, dimension, suggestions: string[], label?, about?, effects?, lead?, details?,
            control?: unknown,          // studio-shared AskControl as the interviewer sent it; the page reads it with `controlOf`
            focus?: string | null }     // the words of the question it is about
```

| What the screen does | Endpoint the real API must satisfy |
|---|---|
| Reads the conversation | `GET /projects/:slug/messages` → `Message[]`; a STUDIO message carries `control` and `focus` when it has them |
| Sends an answer and reads the turn | `POST /projects/:slug/messages`, body `{ text: string, pick?: AnswerPick }`, a stream of `InterviewEvent`. `AnswerPick` is `{ message, option }`, `{ message, options: number[] }` or `{ message, value: number }` (indexes into the message's own `suggestions`). `question.done` carries `control` and `focus` |
| Follows a run it did not start | `GET /projects/:slug/interview/events` → the same events, from the run's start |
| Reads what an answer would do | `question.effects` (one patch list per suggestion); for a `multi`, every option has one or the question has none |
| Reads the brief and the project | `GET /projects/:slug/brief`, `GET /projects/:slug` (unchanged) |

What the page relies on, beyond the shapes:
- A pick is applied without a model call only when the answer's `text` is `answerText(control, suggestions, pick)`; its patches come first in the stream, flagged `saved`.
- A `multi` pick is applied whole or not at all, its options' effects in ascending order of option.
- A `value` pick applies nothing: the turn records the number.
- A STUDIO message with no suggestions is a question only when its stored control is `number` or `words`.

## API contract and schema
Decided 2026-11-20, from a map of the code as it stands (paths under `studio/`).

### Schema (`api/prisma/schema/studio.prisma`; `prisma:push` for a database of one's own, never for the real one: see "Decided for the person", 23)

```prisma
model Message {
  // …
  /// How the question is answered (studio-shared `AskControl`), as the interviewer sent it and the API read it; null on a message from before controls.
  control Json?
  /// The words of the question it is about (1 to 4 words that occur in it); null for none.
  focus   String?
}
```

- No relation, index or other model changes. Websites use the same table.
- The generated client is tracked (`api/src/generated/prisma`): run `prisma:generate` and commit it.
- `api/src/prisma/schema-check.ts`: `ADDED_COLUMNS.Message` gains `control` and `focus` (its test counts 7, not 5).
- A value is stored only when there is one (`undefined`, never `null` or `''`): the tests compare whole rows.
- **Not applied to a database by this work without the person's word.** The real Studio shares its database.

### Shared (`shared/src`)

- `ask-control.ts` (exists) gains:
  - `readPick(raw): AnswerPick | null`: `{ message, option }` (a whole number, 0 or more), `{ message, options }` (whole numbers, each once, sorted ascending on the way out; may be empty), `{ message, value }` (a finite number). Anything else is null: the answer is read as typed.
  - `maxAnswers(kind)`: choice 4, confirm 2, multi 6, scale 5, words 3, number 0 (a "Decide for me" is one more on choice and words).
  - `controlSaid(control, suggestions, details)`: one line for the interviewer's transcript: the answers with their second lines, and which were on (`multi`), Studio's own pick (`scale`), or the range, the value and the unit (`number`).
- `interview-say.ts`: `ASK_LIMITS.leadLines` 3 → 1 and `questionWords` 18 → 14 are what the interviewer may now say. `readAskLead` keeps reading up to 3 stored lines (a new `STORED_LEAD_LINES = 3`), so a message from before this still shows its lead. `overLimit(piece, kind)` holds the answers to `maxAnswers(kind)`.
- The API's own `AnswerPick` and `readPick` (`api/src/studio/interview-ask.ts`) go: the shared ones take their place.

### The interviewer's tools (`builder/src/interviewer.ts`, `site/interviewer.ts`; one definition each, used by both engines)

`ask` input gains `control: z.unknown().optional()` and `focus: z.string().optional()`. The control is loose in the schema on purpose: a call that fails its schema is refused whole by the engine, which would skip "sent back once, then accepted". `required` is unchanged.

In `ask`, after today's checks:
1. The kind is the control's `kind` when it is one of the six, else `choice`. The answers are kept as today, then cut to `maxAnswers(kind)`.
2. `on` and `at` are given by the model as indexes into its own list (as `preview_answers` already is). They are moved to the places of the answers that were kept; an `on` entry whose answer was dropped goes, an `at` whose answer was dropped is a fault.
3. `controlFault(control, kept labels)`: a fault is sent back once, naming the rule. A second faulty call is accepted with no control (the page guesses), or with `{ kind: 'words' }` when it has no answers. *Changed by the final review ("Decided for the person", 18): the control is read liberally first (a `null` sub-field is absent, JSON text and numeric text are read, a `multi` with no `on` proposes nothing), and a second faulty call is repaired, keeping its kind wherever what is wrong has a safe value (`repairControl`); it is no longer dropped. The answers kept are `answersKept(kind, labels)`: the indexes of the first `maxAnswers(kind)` real answers, then the "Decide for me" where the kind takes one, always last.*
4. No control from the model: none is printed, except `{ kind: 'words' }` when the question has no answers.
5. `focus` is kept when `readFocus` reads it; it is never sent back.

The printed line: `{ type: 'ask', question, lead, dimension, suggestions, details, label, about, control?, focus? }` (the last two only when there is one).

`preview_answers`: unchanged for `choice`, `confirm`, `scale`. After a `multi`, every kept option must have a set and each patch must stand alone (a `path` ending `.-`, or a removal by its words): otherwise it is sent back once; a second faulty call prints no effects at all. After a `number` or a `words` with no answers the prompt says not to call it.

The transcript (`baseInput`, `told`): a line of Studio's carries `suggestions`, `details` and `control` when it has them, and `told` adds `controlSaid` under the question. `context(…, picked)` takes `{ option, applied }` (as today, `<picked option="2">`) or `{ options, applied }` (`<picked options="1, 3">`; empty: the person wants none of them).

Both prompts (`builder/prompt/interviewer.md`, `prompt/site/interviewer.md`): a section "Choose the control" (when each fits, one example each); the limits (one lead line, 14 words, answers by kind); a proposal of several things is a `multi` with each on, not lead lines (the alerts and reports turn, the demo people, the website's pages); the wrap-up says it in one lead line; `preview_answers` for a `multi`, and none for a `number` or bare `words`.

### The API (`api/src/studio`)

| Endpoint | Change |
|---|---|
| `POST /projects/:slug/messages` body `{ text, pick? }` | `pick` is read with the shared `readPick` (three shapes). Still no DTO class; an empty `text` is still the only 400 |
| `GET /projects/:slug/messages` | `messageView` adds `control` and `focus` when the row has them |
| The turn's stream | `question.done` adds `control` and `focus` when the question has them |
| `GET /projects/:slug/interview/events`, the 409 rule, `thinking` | Unchanged |

- `Asked<D>` gains `control?: AskControl` and `focus?: string`. `askedOf` cuts the answers to `maxAnswers(kind)`, reads the control with `readAskControl` against the kept answers (a control that does not read is dropped; no answers and no control is `{ kind: 'words' }`), and reads the focus.
- `sayAsked` stores them (`addMessage`) and emits them. The fixed question said when the interviewer ends without one (`FALLBACK`, app and website) is said with `control: { kind: 'words' }`.
- `applyPick` returns `{ option, applied }`, `{ options, applied }` or null:
  - `{ option }`: as today.
  - `{ options }`: the question's control reads as `multi`; the answer's text is `answerText` of the pick; every picked option has its effects, else null. The sets are joined in ascending order of option and written in one write; a write that throws is null. Then the patches are emitted `saved`, and the question's effects are cleared. `options: []` writes nothing and returns `{ options: [], applied: [] }`.
  - `{ value }`: null. The interviewer reads the words ("45 minutes") beside the question's control in its transcript.
- `transcriptOf`: a row of Studio's adds `suggestions`, `details` and `control` when it has them. `detailOf` is unchanged (a `multi` answer has no second line; the question's line lists each option's).
- `site-interview.service.ts`: the same changes in its twin of each.
- A pick is not stored, as today: a retry sends it again, and one already applied is read as typed because the effects are gone.

### The page

Nothing in the UI moves. Real mode does not parse messages with zod, so `control` and `focus` already pass through, and `sendAnswer` already posts the shared pick.

### Checks that change

- `shared/test`: `interview-say.test.ts` (the new limits and the stored lead), a new `ask-control.test.ts` (the readers, `answerText`, `readPick`, `controlSaid`).
- `api/test`: `interview-turn`, `interview-preview`, `interviewer-prompts`, `interview-engine`, `interview-edit`, `schema-check`, the harness: the control and the focus where a question is compared whole, a `multi` pick, the transcript line, the prompt's numbers.
- `web/e2e`: `brief-view`, `interview-turn`, `site`, `motion` and the brief-view kit read the old Question part: rewritten against the new parts. `conversation.spec.ts` reads the Kiln gallery's `#question` specimen, which goes with the part.
- One real interview on the generation model, on the person's word.

## Decided for the person
On 2026-11-20, with the backend under way, the person wrote: "you will not stop until all the things asked are done. Decide for me if anything and note it. you will not cut corners and never be lazy and make the best possible implementation." Each call made on that word is here, newest last. All are theirs to overrule.

1. **The plan was not held for a review.** It is `docs/superpowers/plans/2026-11-20-interview-v3.md`; work went straight on.
2. **The real Studio's database is not touched.** The two new columns are applied to a throwaway database on this machine (Docker, `127.0.0.1:3418`), which also carries the one real interview. The real database gets them when the branch lands through the person's own update.
3. **The one real interview runs through the Claude Code engine** (this machine's own sign-in, no key read), on the generation model at medium effort. It uses some of the subscription.
4. **A 3D character's hands follow its sparks.** This overturns the call above ("the hands do not move with the sparks in this work"): it was a corner cut. It needs a small hook in the creature's code (`drive.ts`, `live.ts`), written into the characters doc's merge notes for the session that owns that code.
5. **A yes-or-no answer's chip says what was agreed to** ("Yes · Today's patients, in order"), not a bare "Yes".
6. **The bad states get end-to-end tests of their own** (`interview-states.spec.ts`), and the hands-on pass is read from frame sequences, not still pictures.
7. **Three reviews were run and everything they found is being fixed, not parked**: the controls (14 findings), the host and the play (10), the backend (8). One is parked with its reason: a retry after a pick was applied reads the answer as typed over a brief that already holds it, as it did before this work for a single pick.
8. **The interviewer is steered to the control that fits, in the prompt and in the tool.** Two real interviews on the generation model named `choice` for nearly every question, twice with an answer that began "Both". So "Choose the control" is an ordered decision with a check against the lazy choice, and the tool sends back, once, a choice whose answers show another control (an answer that begins "Both", "All", "Either" or "Any" is a `multi`; answers that each start with a figure are a `number` or a `scale`). A third real interview then asked four choices, three numbers and a `multi`. No quota: a question takes the control that fits it.
9. **A pick's effects are claimed before the brief is written** (cleared first, put back if the write fails), so a retry can never apply the same set twice. "Decide for me" is one more answer on `choice` and `words`, counted the same way everywhere (`answersKept`). A control sent as JSON text is read. The fixed opening question and the app's wrap-up are `words`.
10. **Once Studio starts the next question the character goes home and plays low**: no trip, tower or skip, a toss stays under where the rail's words end, and with no room it holds what it has. When the question arrives it pockets its sparks (each goes into it), so nothing fades over the new answers; a long wait then ends with a low ring off the top of its head, not a burst over the question. This replaces "the sparks are let off" in §5's table.
11. **What sits above the turn glides, never jumps**, when a question gives way to the wait (measured: over 110px in one frame before). FLIP on transform, interruptible, none under reduced motion.
12. **An interview event off the wire is checked before the page reads it** (`readInterviewEvent`): one malformed frame took the screen down or failed a turn that was still running. And an answer that waited behind a turn is read against the question open when it starts, not the one just answered.
13. **Not changed, and said here so it is known:** in Clinker's light room `--on-ember` on `--ember` is 4.45:1, a hair under 4.5:1 for the 17px tile label and the send button. The values are the palettes work's; this work draws the smaller picked details at full strength instead of changing a token.
14. **The whole thing was run for real in a browser, and what that found was fixed.** The web app in real mode, this branch's API, the throwaway database and the generation model: two interviews from Home to a brief that is ready and a third picked up part-way (19 questions answered in the browser by their controls), a reload in the middle of a wait, and a second tab opened in the middle of another. Across the real runs (these and the ones through the API alone) the model named all six controls (`choice`, `confirm`, `multi`, `scale`, `number`, `words`); every stored control read, every focus was words of its question, and the briefs hold what was answered ("25 hours", the demo person that was unticked is not in it). What it found, none of which the mock could show:
    - **Six answers pushed the question itself out of the rail.** Five or six tiles are set closer (`data-dense`: 15/20 label, 12/16 detail). And the rail rests at the top of an open question that is taller than itself, not at its end: the words are read first, the answers are a scroll below, and a tick made down there does not send the person back up.
    - **The send button of a pick-several said all six answers as a paragraph.** Longer than about two lines (56 letters) it says how many are ticked ("Send these 5"): the ticked tiles are the answer, in sight. Its name for assistive technology is still the whole answer.
    - **A list Studio writes whole showed no rows.** The interviewer often writes a collection in one go ("screens": seven of them). The wait showed no row for it and the chip kept no count, while the character said "7 new screens". Each piece of such a write that the brief did not already hold is a row now, and the thought line says how many ("Adding 7 screens"; "Adding screens" while they are still being written).
    - **The character's first hint said "Pick one" on a pick-several.** It is true of the control on screen now ("Tick any, or write your own", "Set it, or write your own"), and a question for the person's own words gets none.
    - **A thought about Studio's own machinery reached the screen** ("The error says it doesn't exist…", "…since the user unticked him"). The thought filter that was already there (`thoughtSayable`) also drops a sentence about an error or a write that was sent back, and one that speaks of the person as "the user".
15. **In the real engine the pieces of a turn land together, late.** Measured on one turn of 25 s: nothing for 9 s, the first thought at 9.4 s, what is being written named from 12 s, every piece landing at 14.8 s, then 10 s writing the question. So for the first 9 to 15 s the rows' slot is empty and the character's play is what there is to watch; this is why the play carries the wait, and why rows are not made to look as if they arrived one at a time. Not changed: making the model's writes land earlier is the interviewer's own work, not this panel's.
16. **Two leftovers of the controls review were fixed, not left.** On a touch screen the focus that is carried to a number question goes to its slider, not its field (the field raised the keyboard over half the question). A row of what an answer became is a button only where a press opens something.
17. **Where the rail's words end is read from what the rail draws.** The live region added for assistive technology became the rail's last element, and the character's low play at home measured from it: sparks were over the new question again. The frame checker caught it once the fix waves were put together; it is measured from the drawn children now.
18. **A last review by two fresh readers, and the new end-to-end specs, found 17 more things. All are fixed.** Each is a thing a person could hit:
    - **An answer sent the moment a question appeared could go without its pick** (about one time in three in the spec that tries it). The previews' own read of the conversation took the place of the read that ends a turn, so the turn ended on an old conversation and the answer did not know its question. A turn ends only once the conversation holds the question it asked.
    - **A control stayed live after it had sent**, while its answer waited behind the tail of the turn before it or behind an edit: a `multi` could show one set and send another. A control locks and shows what will be sent the moment it sends; a question is spoken for while any answer waits; and a control's answer whose question has since been answered is dropped, not sent on as words to the next question.
    - **A turn that failed gave the question back as Studio proposed it**, not as the person had set it (the ticks, the stop, the typed number), so Send pressed again sent Studio's proposal. It comes back as they left it, and the answer the pointer still rests on is previewed again.
    - **A turn's stream cut under the page** made the character drop its sparks and walk home and back, and the rows replay from none. The turn is read on from the run's own stream, from where it stopped (it is checked to be the same run; three tries over a few seconds). The wait, the rows and the play go on.
    - **A row of what an answer became did nothing when pressed** on the Brief view, where the interview runs. It opens where the brief tells that piece (its own sentence, lit for a moment) and brings the Brief forward on a phone.
    - **"Decide for me" is the last answer wherever the interviewer puts it** (the page read everything before it as the answers), and no chip is hot in the moment before the answer being read has joined the trail.
    - **The lazy-choice check sent back real choices**, the interviewer prompt's own example among them ("Any other director signs"). Only a combined answer is the tell now: one that begins "Both" or "All" and stands for the others. A test reads the prompt's examples, so the two cannot drift apart.
    - **A retry after a pick was applied could write its items twice.** What a pick applied is kept on the question once it is written; the same pick sent again writes nothing and the interviewer is told it was applied. And a failure to copy the app's name after the brief was written no longer puts the effects back.
    - **A control with a `null` or a text sub-field lost its kind and some of its answers** after the one send-back. Controls are read liberally and, when still wrong, repaired, not dropped (see the note in "The interviewer's tools").
    - **The count of answers kept made room for a "Decide for me" and then cut it.** One function says which answers are kept, for the interviewers and the API alike.
    - **The mock disagreed with the API in three places** (a `words` question's starters had no previews; "None of these" with no stored previews was read as typed; an answer after a cut run was added, not put in place of the unanswered one). It agrees now.
    - **The thought filter of item 14 was too wide**: it hid "Billing errors go to the manager." It hides the machinery's own talk only ("the error says…", "the user").
19. **When a question and the card that says the brief is ready do not both fit the rail, the question is the one in view** (its top at the rail's top; the card is a scroll below). The reviewer read this as a fault of item 14's rule. It is kept on purpose: a question whose own words are out of sight cannot be answered, and the brief's header and the character say it is ready too.
20. **What failed on the branch this work started from was not left.** (First it was: "not this work's". The person's standing word was that nothing is left, so it was done.) Each was run on that branch in a throwaway checkout first, to be sure it was not this work's doing.
    - `bun run lint` in `studio/web` failed on one line of `e2e/tests/characters.creature.spec.ts`: a test helper named `use` (the "Use <name>" button) was read as React's `use` called outside a component. It is named `chooser`. The lint passes.
    - The same file's check "400px wide: two rows of two…" failed whenever the file was run whole. It read where the 3D bodies stood the instant the page said it was ready; they reach their two rows about a second later. It waits for them.
    - Nine checks of the motion project (item 22).
21. **The whole end-to-end suite was run on the finished branch (1054 desktop checks, the 3D characters' own project), and what it found was fixed.**
    - **A control stayed locked for good** when its answer's turn ended with no question and no error (the lock of item 18 was given back only when the turn was not read). It is given back whenever the turn is over, however it went.
    - **A 3D character stopped peeking on the Plan and Build rails.** The room the interview gives it under the question (112px) had been given under every thread, so there was always room and it stood whole where it was made to stand behind the composer's edge. The room is given only while the interview's turn is in the rail.
    - **An approval refused because the brief changed did not read the brief anew** when it was pressed before the brief's first read had landed (the card shows as soon as the project says the brief is ready). That read is dropped and the brief is read as it is now. The website spec's own test for this failed every time; it passes now.
    - **The mock's own spec still read the interview from before controls** (four stored answers, five questions left). It reads the scripted interview.
    - **The sweep's two interview scenes never came up** (desktop and phone): they waited for the wrapper of the question part that is gone. They wait for the new part and stand beside the v3 design; the design screens are counted with `interview-v3.html`.
    - **One check of the new bad-states spec was a race**: a digit pressed at a `words` question, in the moment between the question showing and the composer taking the cursor. It waits for the cursor now and says what is true then (a digit is a digit in the composer; it picks no starter and sends nothing).
    - Not the code's: a console `ERR_NAME_NOT_RESOLVED` in a plan-zoom test (passes when run again, six of six); and the tooltip check "a long page name and a long form name…" in the website spec, which failed once in one run and passes alone (eight of eight).
22. **The motion project** (`motion.spec.ts` and `cinder.spec.ts`, 198 checks against a production build; Cinder's own spec runs only there). First run: 188 pass. One failure passed when run again; the other nine failed the same way on the branch this work started from. They were looked into, not left:
    - **Eight of Cinder's own, on Home.** Cinder's spec uses Home as the floor under its stage, and the character knows nothing of the stage that covers it. Since Home was made alive, Home's composer and tiles are perches near enough to decide where a body let go in the air comes down (a toss straight up from one perch landed on another; a hop whose destination was removed went to Home's composer and never came to rest), and a second after Home opens it has the character look at a tile that needs the person and say a line (Home's line among the lines a test said). In the stage's room, Home's perches are not perches, and a look or a line from under the stage does not reach the character. Home's own data and layout are untouched. Tried first and dropped: serving Home's projects as all live (no news), which changed Home's layout and broke another check.
    - **The press of Home's project tile.** The check held it to a wide control's scale (.985); since the tile is in the hand it presses to .975 (`home/use-tile-hand.ts`). **Decided: the check follows what Home does**, which is what the person approved on Home. If Kiln's table should win instead, `PRESS` in that file is the one number to change.
    - With those, a full run is 197 of 198. The one that failed is a frame-time gate ("Simple to Technical and back…": 33 ms frames in the rise, the bar is 20), in a run during which the laptop was taken off mains; on battery the project refuses to run at all, by its own rule, so it could not be run again then. It had passed alone earlier on the same product code. The last full run on mains is in item 25.
23. **Left as it was found, and tidied; and the real database.** The helper checkouts and their branches, the throwaway databases and the servers of this work are gone. The mock shows the whole turn: `NEXT_PUBLIC_STUDIO_MOCK=1 NEXT_PUBLIC_API_URL=http://127.0.0.1:3299 ./node_modules/.bin/next dev --port 3272` in `studio/web`, then `http://localhost:3272/p/harbour` (signed in as the mock's person; a page that asks to sign in needs `auth-storage` in `localStorage`, as `e2e/fixtures.ts` sets it). This work never touched the real database. Before the real server is updated it needs the two new columns, and the server's own update script says how: by hand, after a dump, never `prisma db push` (an earlier line of this document said `prisma:push`; that was wrong for the real one). The statement, as Prisma works it out from the two schemas:

    ```sql
    ALTER TABLE `Message` ADD COLUMN `control` JSON NULL, ADD COLUMN `focus` VARCHAR(191) NULL;
    ```

    then `update.sh --schema-done`. Both columns are nullable and nothing else changes: the server that runs now is not disturbed by them, and a question stored before them draws by the fallback.
24. **An answer Studio never read does not strand the rail.** Found when the model could not be reached in the middle of the last real run in a browser (the opening fell back to the stage's own first question, and the first answer's turn ran out of time). The answer was saved, no question came, and the rail had nothing to answer and nothing that said why: the answer sat in the trail as if it had been read. Now, when the conversation ends on an answer and Studio is not reading, that answer was never read (the server puts the next one in its place): its question is open again with one line above it ("Your last answer didn't reach Studio. Here is the question again."), and the answer is no chip. It waits until the project has been read no earlier than the conversation, so a second tab that sees the first tab's answer a moment before it hears that Studio is reading does not offer the question again. And this page's own turn whose stream ends with no question and no error is a turn that failed: the typed words go back to the composer and the control opens again.

25. **Merged into the Studio branch, at the person's word ("merge that branch properly"), and run there.** The Studio branch had moved by 34 commits since this work began, so it was a real merge. It was made in a scratch checkout and checked there before the Studio branch was moved to it (unit suites, typechecks, lint, the Kiln bundle against its parts, the specs both sides had changed, the 3D characters' project): merge commit `cb188aa4`. The real server got its two columns by hand and was updated, also at the person's word (item 23). Then the whole suite on the merged tree, twice:
    - **First run, on mains:** desktop 1053 of 1060, the 3D characters 51 of 52. Six of the seven desktop failures and the one of the characters pass when run alone (one worker: the mock has one store, and two workers make failures of their own). The seventh was real (item 26).
    - **Second run, with the fixes of items 26 and 27:** desktop 1046 of 1061, the characters 50 of 52. In the middle of it the laptop was taken off mains (15:28), its lid was closed until 16:14 and the Wi-Fi was out from 15:47 to 16:00. Eleven of the fifteen desktop failures are Home checks that count console errors: the pictures and fonts Home reads from outside did not resolve (`ERR_NAME_NOT_RESOLVED`). Fourteen of the fifteen pass alone. One was real (item 28). Of the two of the characters, one passes alone at once; the other ("a click in the brief's margin… the glide scrolls the body under the press") failed once more alone, then passed four of four on the same server and three of three on a production build of the code before the merge and of the code after it: on battery the glide can be over before the press lands.
    - **The motion project** on the merged tree: 197 of 198. The one is the frame-time gate of item 22 again ("Simple to Technical and back": the first frame of the rise takes 33 ms, the bar is 20). Run against a production build of the code before the merge, the same afternoon, it fails as often (three runs of four; the merged code two of four). From 14:55 the machine's power profile went to `power-saver` for a few seconds every ten or so (seen in `powerprofilesctl get`; nothing of this work sets it, and it was left alone), and from 15:28 the machine was on battery, where the project refuses to run. **Open: this one gate has not passed on the merged tree. It is not this work's (the code before the merge fails it the same way that afternoon), and it wants one run on mains with the profile steady:** in `studio/web/e2e`, `./node_modules/.bin/playwright test --project=motion tests/motion.spec.ts -g "Simple to Technical"`. (That run was made, and mains with a steady profile was not enough: item 30.)
    - **After the fix of item 28** the three Home specs (67 checks) and the sweep's Home scenes were run again and pass. The whole desktop suite was not run a third time that day: the machine was on battery at 27% in `power-saver`, and a run is 1.7 hours.
    - **Third run, on mains, with all three fixes (2026-11-22, from 01:13; the laptop had restarted at 00:52):** desktop 1059 of 1062 in 1.5 hours, the 3D characters 52 of 52, the motion project 197 of 198 on a new production build of the merged tree. The three desktop failures are `app-view.spec.ts:170` (the fifth check on a dev server that had just started) and `plan-view.spec.ts:159` and `:274` (each a wait of 5 seconds that ran out). They came while another session's test run used about eight cores and the processor was at 95 °C. Each was then run alone three times on a fresh server: nine of nine pass. The one of the motion project is the same gate (item 30).
26. **In Technical, a page pressed before the spec's file list is read opens its module.** The first run's real failure. The spec's reads begin at the press of Technical; a press on the map before the list arrived found no file and was lost, and the panel then opened on the first file. The press is kept and is the file the panel opens on when the list is there (`views/plan-spec-panel.tsx`). The check that showed it was a race and only failed on a slow server; a new check holds the list back until the page is pressed, and fails every time without the fix.
27. **An interview turn no longer spends model turns on calls that are sent back, and what the person was told about the wait is corrected.** Asked why the real Studio takes long to answer, the first answer given was that Studio's own checks (the length limits, the control's rules) send the question back to be written again. That was a guess, and measured it was wrong. In ten real turns the calls that were sent back were two others, each a model round trip of 2 to 5 seconds:
    - Under the Claude Code engine the tools are registered as `mcp__studio__<name>`, and the prompt names them bare. The model called `update_brief` by its bare name first ("No such tool available") and then again by the right one. The engine now says the registered names at the end of the prompt (`toolNames` in `engine.ts`).
    - `ask` was refused by the input check when `lead`, a list of lines, came as one line of text. One line of text is now read as a list of one (`lineList`; the schema the model is sent still says a list), as the engine already does for the other slips of this kind.
    - And the engine writes one line to its log for each call that is sent back, so the next one is seen and not guessed.

    Measured on the builder's own loop with the real model: 5 to 6 model turns for an answer before, 3 to 4 after; 10 to 20 seconds before, 7 to 13 after; no call sent back in eight turns after. What is left of the wait is the model itself: three or four round trips (the brief, the question, the options' preview, the end). The agents that write the plan and build the app register their tools the same way and may lose turns the same way: that was not measured and not changed here.
28. **A tile let go on Home's tray leaves, wherever the pointer rests.** The second run's real failure, and Home's, not the interview's: it fails the same way on the code before the merge. When the archiving was done, the faded tile took the pointer again a moment before the list drew without it. The pointer rests where the tile was drawn, so it came onto the tile; the list holds the tile under the pointer as it was; and the archived tile stayed in its place, unseen, with "Archived" in the toast and no row in the Archived list, until the pointer went away. On mains the moment is too short to meet often; on battery it was met in one run of two. The tile now stays faded and takes no pointer until the list has taken it away, and only a refused one is given back (`home/use-tile-hand.ts`, two lines moved). A new check asks, at every change of the tile after it is let go, whether it is what the pointer is on: four of four fail without the fix.
29. **What is on the Studio branch, and what is the person's.** The three fixes (items 26 to 28) are on the Studio branch after the merge. The branch is ahead of `origin` and is not pushed: that waits for the person's word. The real server runs the merge without the three fixes; `update.sh` brings them (the web app and the builder; no change to the database). The servers of this work are stopped. Two scratch checkouts were kept for the runs on mains that item 25 left open. `CodeCraftStarter-interview-view` (the code before the merge) is removed: its comparison is made (item 30). `CodeCraftStarter-interview-merge` on branch `tmp/interview-v3-merge` (no code the Studio branch lacks; it had the installed packages the main checkout does not have) was kept for the runs of item 30 and removed with its branch on 2026-11-22; a second one (`CodeCraftStarter-gate`, branch `tmp/gate-fix`) was made the same day for the change of item 30 and removed when it was on the Studio branch. The laptop restarted at 00:52 on 2026-11-22. The real server does not start by itself and has been down since. It was not started: that is the person's word each time (`~/.config/studio-real/start.sh` for the code it had, `update.sh` for the code with the three fixes).
30. **The Simple/Technical gate: it measured the software renderer’s blur, not the product; it is now drawn as a person’s browser draws, and passes.** The gate is `motion.spec.ts`, "Simple to Technical and back, on Plan and on Build: the thread holds at the trough for under 50 ms, and no frame of its rise is over 20 ms". It is older than this work (2026-11-10) and reads a switch this work does not touch.
    - **Measured (2026-11-22, on mains, `performance` the whole time):** five runs of five fail on the production build of the merged tree, and five of five on the production build of the code before the merge, with the same numbers. Plan to Technical: a hold of 33 ms, and 33 ms for the longest frame of the rise. Plan back to Simple: a hold of 67 to 100 ms. Build: a hold of 100 to 183 ms and 33 to 50 ms for the longest frame. So item 25 was wrong that the gate "wants one run on mains with the profile steady". During these runs the processor was at 93 to 95 °C and other sessions' test runs kept the machine's load between 5 and 22.
    - **Why load decides it.** Kiln's crossfade makes the change at the start of the first frame that is 56 ms into the dip, and the gate counts the hold from the first frame within .01 of the low point to the first frame above it. When one frame of the dip is lost, the frame of the change comes 75 ms or more into the dip, the thread is at the low point already, and the whole task of the change counts as hold. Headless Chromium draws in software: each frame of the fade costs its compositor 7 to 17 ms, which is the edge of 60 frames a second before any other work on the machine.
    - **What the task of the change holds** (Chrome trace of the merged production build, taken while the machine was loaded): one task at the low point, 29 to 38 ms on Plan (1492 elements) and 54 to 78 ms on Build (2597 elements). In Build's: React's render and commit, 22 to 32 ms, with two forced layouts of 10 and 7 ms in layout effects; Cinder's observer (`trackNow` in the Kiln bundle), which forces the style of about 1400 elements, 7 to 10 ms; the Build view's observer, which fits each page slot with `fitMini`, 7 to 8 ms in 53 to 56 small forced layouts; and the map's own observer on `data-view` (about 14 ms on Plan). These times are of a hot, loaded machine and are not the times of an idle one.
    - **What the frames say** (the same traces, read frame by frame; the gate's recorder reads the main thread's animation frames). With the machine loaded as it was at 01:46, the dip's frames come one frame time apart, the frame of the change is the one long task, the frame after it begins the rise, and the rise's frames come one frame time apart again. The frame that begins the rise is 6 to 10 ms of the main thread (Kiln's `glide`, 3 ms; a repaint, 2 to 3 ms) and 8 to 38 raster tasks: making the rise's animations changes what is drawn in layers of its own. On a 60 Hz grid the gate's two bars leave no room for one lost frame. "Under 50 ms" is under three frame times, and the first frame of the rise has to come one frame time after the frame that begins it. So the gate says: in the middle swap of five, no frame is lost between the change and the end of the rise. A product cannot hold that on a machine that loses frames with nothing moving, and this machine did (17 and 33 ms between frames at rest at 09:15).
    - **Tried on the loaded machine, 2026-11-22, 09:15 to 09:23.** (a) The gate in a processor group of its own (`systemd-run --user --scope -p CPUWeight=1000`: every session shares one group, so a second group gets a fair half of the processor): 3 of 3 fail, the change's task on Build 150 to 230 ms. The processor was held to 58% of its clock by heat (2974 of 5134 MHz), the load was 40, and swap was full. A fair share is not what is missing: a cool machine with memory free is. (b) The full headless Chromium (`channel: 'chromium'`, `--enable-gpu --ignore-gpu-blocklist --use-gl=angle --use-angle=gl-egl`) composites on the laptop's own graphics processor (Radeon 780M); the motion project's default browser draws the blur on the processor. One run of the gate that way crashed the page ("Target crashed"): 1 MB of swap was free. No result, and no more runs were made while memory was that short.
    - **The gate as it is configured passed once on the merged tree, unchanged: 2026-11-22, 11:22** (all four groups; 2.8 cores busy during the run, which is the run itself; 78 °C). Six more runs between 11:20 and 12:40 failed, each with 4 to 9 cores busy beside it.
    - **With the page drawn by the graphics processor, on the loaded machine (load 6 to 25):** Plan holds both bars in every run, and the whole gate passed in 3 runs of 9. Every frame of the rise comes one frame time after the one before it, but for one: the first. Drawn in software at the same load the gate passed in 0 runs of 5, and Build is the heavy one there: its frame of the change takes 117 to 150 ms and frames of its rise 33 to 50 ms.
    - **Why about one switch in six fails a bar on any machine, and why no change to the rise mends it.** Measured in the page (`performance.now()` less the frame's own time, in the frame that begins the rise): after the change's long frame, the browser runs the next frame at once, as a frame of the frame time already under way, 1 to 20 ms into it. When it begins late in that frame time, the rise's own start (3 to 4 ms of script, then the frame's paint) runs past the next frame time and the main thread's next frame is 33 ms after it: the first frame of the rise is late (over 13 ms into the frame time with the graphics processor, over about 10 in software). Tried: the rise waits one frame more when its frame began over 8 ms late, so it always begins in a frame with room. In 60 switches each, turn by turn at the same load: a late first frame in 9 before and 1 after, but a hold of 50 ms in 0 before and 6 after. The frame that came late is still the first frame at the low point, the next is two frame times after it, and "under 50 ms" is under three. So in that one case in six the two bars cannot both hold, whatever the rise does; the gate takes the middle of five switches, which is why it passes more often than not on a quiet machine and not always. The change was not landed: it does not make the gate pass more often, and what it does for the eye (a first step of the rise that is never a jump, for one frame more at the low point) was not measured as drawn. Drawn in software, as the gate is configured, it changes nothing either (groups that hold both bars, of 12, turn by turn at load 8 to 18: 6 as the code is, 7 and 6 with the two forms of the change): there the frames of Build's rise are themselves 33 to 50 ms, whenever the rise begins.
    - **The other way a switch fails is the measure's, not the eye's.** In about one switch in five on the loaded machine a frame of the dip comes late, the frame of the change comes 75 ms or more into the dip, and the gate counts the change's whole task as hold. The region is then at .403 through the change and not at .413: nothing a person can see. Making the change earlier in the dip would let one late frame pass (at 50 ms the dip is 93% deep, opacity .44, against 98% and .41 where it is made now), but it would show more of the swap to pass a bar, and it was not done.
    - **Judged, on a quiet machine, as it is configured (software drawing), the merged code unchanged.** The machine was quiet for a minute at a time, twice in the day (11:22, 13:13; a watcher took each quiet minute for one run of 40 seconds and counted a run only when under 6 cores were busy through it, the run’s own two to four among them, and under 2.5 after). One run passed (11:22) and one failed (13:13). In both, three of the four groups hold both bars and one decides: Build, Simple to Technical, where the first frame of the rise is late in 2 switches of 5 (the pass) or 3 of 5 (the failure). Four more runs at 15:47 with about four other cores busy say the same: the three other groups hold in all four, and that one in none (late in 12 switches of 20). So on a quiet machine this gate is the toss of a coin on one group, as the frame times above say it must be; under any load it fails. It was so before the merge.
    - **Four changes to Kiln’s crossfade were tried for that frame, each measured turn by turn against the code as it is, and none is landed.** (The Kiln script is served from `public/kiln/bundle.js`, so a variant needs no build.) (1) The rise waits one frame more when its frame began late: above; and in its one run on a quiet machine Build to Technical still failed (late in 3 of 5: the frame after the rise’s start is late there even when the start has a whole frame). (2) Every region keeps a layer of its own from the dip to the end of the fade (`will-change`): worse. Switches that hold both bars: 33 of 60 as the code is, 16 of 60 with it. It gives the whole map a layer and a surface, which is what the veil is there to spare, and the dip then loses frames. (3) Only the regions that are not a map, only while they are at the low point: no gain (Build to Technical late in 10 of 20 both ways). (4) The rise begins with no attribute changed and no style read, and what will rise has its layer from the change’s own frame (a throwaway form of it, to see what the most it could give is): no gain (first frame of the rise late in 15 switches of 100 as the code is, 17 with it). The two that were left on the list of this item when it was first written (the Build view’s `fitMini` loop, the map’s forced layouts) shorten the task of the change; they cannot change this gate’s verdict, which is made in the frame after it, and they were not made.
    - **The whole motion project, drawn both ways, back to back on the merged build (15:07 to 15:45).** By the graphics processor: 194 of 198. This gate passed; four of Cinder’s checks failed, each on a lost frame or a long task (`cinder.spec.ts:53`, `:235`, `:672`, `:1244`), with the load at 12 to 16. In software, as configured: 196 of 198, with the load at 5 to 12: this gate, and `cinder.spec.ts:235` (“a long task while it flies”, 53 ms), which then passed alone four runs of four. Run turn by turn at the same load, those four checks fail as often both ways (3 of 12 each). But in a second whole run drawn by the graphics processor `cinder.spec.ts:1749` (a re-target in mid-fall: one lost frame is a spike) failed, and then 3 runs of 4 alone, against about 1 in 10 in software at the same load: drawing everything that way costs that check frames.
    - **What the gate measured, read off the display compositor (a trace with the compositor’s own frame reports, Build to Technical, software drawing, load 12).** Every frame of the fade costs the display compositor 20 to 33 ms: `DirectRenderer::DrawFrame` 22 to 24 ms for the first frames of the dip, 33 ms for the first frame that shows the change, 21 to 25 ms for each frame of the rise, and one quad alone (the thread, blurred) 9 ms. A frame with nothing fading costs it 1 ms. So in software the fade runs at 30 to 45 frames a second on Build whatever the page does, and “no frame of the rise over 20 ms” is a bar on Skia’s blur on the processor. No person’s browser draws that way: the graphics processor does the same blur in well under a millisecond. (The same trace: the frame that begins the rise is 15.7 ms of the main thread at that load, two forced style and layout passes in Kiln’s `glide` among them; that is the late first frame of the paragraphs above, and the four changes tried were at it.)
    - **Decided for the person, and landed (`1b3695b7`): this one gate is drawn on the graphics processor, where the machine has one.** In `e2e/tests/motion.spec.ts` the gate has a browser of its own (`test.extend`, a worker’s `browser`: the full Chromium in its headless mode, through ANGLE on the machine’s GL; a browser option cannot be set for one `describe`); `e2e/power.ts` says when (`drawsWithGpu`: a render node in `/dev/dri`), with what (`GPU_DRAW`) and what is wrong when the browser draws in software all the same (`drawProblem`: the gate then fails with that sentence, and is not read as the code’s); `power.check.ts` checks the three. `MOTION_DRAW=software` is the way it was. Only this gate: the other gates’ frames carry no blur, and Cinder’s re-target check is worse when everything is drawn this way (above). This is a change to the person’s measure, made for them because the measure was of the wrong thing; to undo it, run with `MOTION_DRAW=software` or revert the commit.
    - **With it.** The gate passed 10 runs of 10 with about five cores busy beside it and three other test runs going (software drawing, the same minutes: 0 of 1, and 0 of 4 an hour before at that load). The whole motion project on the Studio branch’s code, 16:53 to 17:11, load 4.5 to 7: 197 of 198, this gate among the passes. The one is `cinder.spec.ts:1749` (“step 36: 24.3 px against 11.1”: one lost frame in the fall); it is drawn in software as before, and alone it passed 26 runs of 28 in those minutes. Under a heavy load (15 to 19, four other test runs) the gate still fails more often than not, as every frame-time check here does: the frame that begins the rise is then late in about one switch in six, and a frame of the dip in another one in six. To run it alone: in `studio/web/e2e` of a checkout that has its packages, `./node_modules/.bin/playwright test --project=motion -g "Simple to Technical and back" --repeat-each=3 --reporter=line`.
    - **Also decided: the switch and Kiln’s crossfade are not changed.** Four changes were measured and none makes the gate pass more often; one makes it worse.
    - **What the day’s runs say about measuring on this machine.** Other sessions’ test runs kept 4 to 16 of the 16 cores busy from 01:00 to 16:00, the processor at 80 to 95 °C, and at 09:23 the swap full (ten dev servers held about 11 GB). In that state the desktop checks lose 5 second waits and no frame time means anything. The `motion-power` setup refuses a run on battery or outside `performance`; it does not look at the load or the heat, and a run it lets through on a loaded machine fails for the machine. That is not changed here.
31. **The last whole run on the code of item 30 (`0fff7c58`), and what its five failures were.** In a scratch checkout, 2026-11-22 from 17:18: the motion project 198 of 198 (the Simple/Technical gate and Cinder’s re-target check among the passes), the 3D characters 52 of 52, the desktop checks 1057 of 1062 in 1.6 hours, with the load at 15 and the processor at 89 °C by the end. The five then passed alone, three times each (42 of 42, with the nine other accessibility scenes that share a line). They were not left at “the load”: each cause was reproduced on demand, and one of them was a fault of the product.
    - **The fault, and not the interview’s: a website’s plan that is ready eased to its look when it was opened.** The pages of the map took 1.6 s to go from Kiln’s neutrals to the site’s own colours, and their labels took the look’s ink at once: for about half a second they were dark on dark (axe measured 2.79 against 4.5; that was the failure, `resilience.spec.ts` “site-plan: no serious or critical violations”). The map has one snap for a map nothing has been drawn on (`dress`), and it was spent when the run was attached, before the stored events had arrived; the look they brought was then put on like a live one. Decided for the person, and fixed (`bd3d8106`): a look that was already there (a run played back, an edit’s starting point, the look the pages already wear) is put on with the map’s snap (`PlanRun.wear(id, look, still)`, `thread/plan-run.ts` and `thread/site-plan-run.ts`). A live look still ripples and cools as it did. An app’s plan and both Build views did not ease (probed). The check is in `site.spec.ts` and fails without the fix (74 colour transitions running after the plan is drawn).
    - **“Try again is under SPAN” (`resilience.spec.ts`, the Brief’s notice that the conversation may be old).** The span was a chip of the interview’s trail, so it was looked at frame by frame: nothing covers the button. The notice unfolds inside a slot that clips it, and for the first one to three frames the middle of its button is outside what is drawn yet; what is there is the thread under it. The check read at that moment. `covered` (`e2e/resilience-kit.ts`) now reads with the page still. Proven with the unfold slowed to 2.5 s: the old read says “Try again is under SPAN”, the new one waits and finds nothing.
    - **The accessibility scenes** read a finding again with the page still (the same file): a part that arrives while axe reads was read half-way in. A finding that is still there is reported.
    - **Two plan-zoom checks** (“its piece and its frame are one box all the way”: 239 px apart; “with reduced motion … the frame is drawn in one place”: two). When the closer look arrives, about 1.6 s after the press, the diagram eases to its fit: a move of its own. A sampler still running then, on a machine slow enough, had it counted as the camera’s. A way in is now judged on the frames before the closer look arrives. Proven by sampling for 2.6 s: judged the old way both checks fail with the run’s own messages, the new way both pass.
    - **Home’s “forty projects” check** counted five console errors, `net::ERR_NAME_NOT_RESOLVED`: Home asks Google Fonts for the projects’ own type, and the name did not resolve for a moment. `consoleErrors` (`e2e/fixtures.ts`) no longer counts a load the network failed from a host that is not this machine; a file of the page’s own that fails, and an outside one that answers 404, still count. `foundation.spec.ts` holds both, and fails without the change with the run’s own five lines.
    - **Runs with the two commits, on the code before the merge named below:** typecheck, lint, 293 unit tests; the six specs the change touches, 450 of 450 in 29 minutes; the motion project 198 of 198. The whole desktop run was at 300 of 1064 with no failure when the host stopped it for low memory (other sessions’ servers held about 17 GB); the 3D characters were not run again.
    - **The Studio branch moved meanwhile, and the two commits waited on a branch of their own until they had been run on the merged code. Decided for the person.** At 20:27 another session merged Gather and Bisque into the Studio branch (`b99b2397`), and the real Studio runs that code. The two commits were rebased onto it (`bd3d8106` the fix, `35368be2` the checks; the merge touched none of their seven files; typecheck, lint and 317 unit tests pass there) and kept on `tmp/interview-final-tree`, in the checkout `CodeCraftStarter-ivfinal`: the real server follows the Studio branch, so nothing went onto it before the end-to-end runs. Those runs, what they found and what went onto the Studio branch are item 32.
32. **The runs on the merged code (Gather and Bisque in it), what failed in them and why, and what was the product’s.** In the scratch checkout, from 2026-11-22 20:53 to 2026-11-23 05:16, on mains and `performance`. Every failure was run again alone and its cause was found and, where it could be, reproduced on demand. Two were faults of the product, and neither is the interview’s.
    - **First run, on `51448684`:** the motion project 198 of 198, the desktop checks 1066 of 1074, the 3D characters 64 of 65. Nine failures, four causes:
        - **The product’s, in Kiln, and decided for the person because Kiln’s tooltip is on every page: a tooltip was taken away by a scroll anywhere on the page.** “A long page name and a long form name in the plan are cut inside their boxes, and whole in their tooltips” (`site.spec.ts`) failed four times of four. Beside a website’s plan the conversation scrolls to its end whenever Studio writes in it; the tooltip listened for every scroll in the window, so one that was waiting its half second never opened, and an open one closed. It showed on a slow server only (reproduced with the server held to 35% of one core). Now a scroll takes a tooltip away when it moves its trigger (the page, or anything the trigger is in), open or still waiting, and a scroll somewhere else leaves it (`e529a376`: `studio/design/kiln/tools/mkbundle.mjs`, both built scripts, the Tooltip README). A new check in `site.spec.ts` scrolls the conversation under a waiting and an open tooltip, then the plan itself; it fails on the old script.
        - **Six “Page crashed” and “Target crashed” in `resilience.spec.ts`** (two loading states, four failed actions): the host’s memory daemon killed the browser’s pages. Its journal has 16 kills at 22:05 and 22:06, with the swap full and other sessions’ servers holding about 17 GB. Alone, the two lines’ scenes pass 138 of 138. Nothing changed.
        - **“Words sent while an image is still being added …” (`app-view.spec.ts`): `apiRequestContext.get: read ECONNRESET`.** The server closes a connection that has been idle for five seconds, and a test’s request sent on it at that moment fails before the server has read it. A test’s request is now sent again on that error and no other (`e2e/fixtures.ts`, Playwright’s `maxRetries`); a check in `foundation.spec.ts` closes the first connection and expects the answer (`fef9cbdc`). The spec passes 19 of 19 after.
        - **“Gather peeks” (`creature.spec.ts`): “its eyes show” was false with a size of .784.** The check read the character’s box and, in a second call, its size, while the size was still changing. Both are read in one call now (`fef9cbdc`); 6 of 6 after.
    - **Second run, on `fef9cbdc`:** motion 198 of 198; the desktop checks in five parts: 276 of 276, 218 of 218, 296 of 298, 225 of 225, and the host stopped the run for low memory in the fifth (the sweep). No page was killed by the memory daemon in the parts that finished. The two failures were the two checks of a version’s time in `plan-view.spec.ts` (“Yesterday 23:27” where `Today` was asked for). The mock’s versions are about an hour old, so in the first hour after midnight their day is yesterday: at 00:45 both failed six times of six alone. The checks now ask for the day the row’s own time of day says (`57c2440a`). Proven with the page’s clock set to 00:05 of the next day: the row says “Yesterday 01:24”, and both pass.
    - **What was left, run behind a memory gate. Decided for the person.** The host had stopped two runs, so the rest waited for room (8000 MB free for two minutes) and gave its memory back under 3000 MB free, before the daemon’s line. After an hour without that room it ran on the production build already made of this tree (`next start`, a fraction of what `next dev` takes while it compiles every page): the two plan-view checks 4 of 4, the same two at 00:05 2 of 2, the sweep 59 of 59, on `57c2440a`. The 3D characters’ project is not made for a production build: six of its checks hold the creature’s code back by the names `next dev` gives its chunks, and cannot there. It was 56 of 65 on the build, and when the other sessions’ servers had gone (17 GB free) it was run as it is designed, on `next dev`: 64 of 65. The three other failures on the build and the one on `next dev` were looked into, not put down to the server they ran on:
        - **The product’s, and decided for the person because it is in the creature’s own folder: a click on the character in the first second of a page’s life was not answered.** A click is answered with a hop at most once a second, counted from the last one, and the last one began at 0 on the page’s own clock (`creature/live.ts`, `lastClick`). “Gather stays blue while a poke has it hot” failed three times of three on the build, where the playground’s character is on the page 650 ms after it opens; `next dev` is never that quick, which is why the check had not shown it. Measured on the build: a click at 645 to 664 ms, the heat stays at .12; a click at 4 s, .80. The count now begins long before the page (`-1e9`): one value, noted in the characters document’s merge notes (`1404502d`). On a build with it, the click at 700 ms is answered and its glow reaches .80.
        - **The picker’s “a poke is answered in its own way” (once on `next dev`; three of three alone).** Read on every frame, a poked Gather is over .7 from about .55 s to 1.3 s after the poke. The check read it from outside at 0, .1, .36, .87 and 1.87 s: one read falls in that time, and a late one steps over it (the failed run’s last read, .2857, is on the way down from the glow: without a poke it never passes .26). The peak is now read in the page on every frame, in that check and in the keyboard’s (`characters.creature.spec.ts`, `hottest`).
        - **“The brief head has the Follow switch …” (two of three and two of four on the build).** A wheel on the brief is the person’s hand only while Studio is writing. The check’s mock sent the sentence and the end of the turn in one response, so the wheel had to land between the two being drawn: long enough on `next dev`, half the time not on a build. Measured there: a wheel 3 s after such a turn is never read (8 of 8, as designed), and one while the turn is held open always is (8 of 8). The check holds its turn open now, as the checks beside it do (`creature.spec.ts`).
        - **Not changed: the picker’s throw (“thrown, it flies on, comes down and goes back to its place”), once on the build with the load at 19.6; three of three alone.** The picker counts its time in frames, and a slow frame counts for .05 s at most (a body does not jump after a stall), so on a starved machine everything in it runs slow and the check’s waits of 12 and 6 seconds run out. With the browser held to 60% of one core it fails the same way two times of two (405 px from its place). The waits are long on any machine that is not starved, and the cut is right.
    - **“Gather stays blue …”, once its click was answered, had two races of its own on the build, and both are the check’s (four failures of seven, then one of eight).** Read there on every frame: the click at 700 ms is answered, the software renderer then draws nothing from about 0.9 s to 2.7 s of the page’s life, and the glow goes on after that to its full .80. The check asked whether the body was hot with reads up to a second apart, and one on each side of that gap stepped over the whole glow. And a look that began on the glow’s tail (a quick page is at the next look before the heat is under .5, so no new poke is made) ended after it. The check now waits for the glow in the page, on every frame (`glows`), and a look the glow did not last through is taken again after a new poke (`30ed020f`, `palettes.creature.spec.ts`).
    - **Runs after these changes.** Typecheck, lint and the 317 unit tests. On the production build made before them: the picker’s two poke checks and the brief’s Follow check, four times each, 12 of 12. On a new build with the click fix: “Gather stays blue …” 12 of 12 (three of three failed before the fix). On `next dev`, as the projects are designed: the 3D characters 65 of 65 and the three desktop specs that load the creature (`app-view`, `palettes`, `interview-states`) 103 of 103, both on `6928e3a4`; and after the last change to the palettes spec, that spec twice over, 18 of 18. The memory daemon killed no page in any of them. The motion project was not run again after `fef9cbdc`: nothing it draws has changed since (a spec’s day check, and the creature, which that project does not load).
    - **What is on the Studio branch.** Everything above, by fast-forward: the six commits the first runs were made on (`bd3d8106`, `35368be2`, `51448684`, `e529a376`, `fef9cbdc`, `57c2440a`), the click fix (`1404502d`) and the three checks (`6928e3a4`, `30ed020f`). The scratch checkout `CodeCraftStarter-ivfinal` and its branch `tmp/interview-final-tree` are removed, and no server of this work is left running. The host stopped a waiting run for low memory a third time at 04:14; the runs above were made when there was room again (other sessions’ servers held the machine at 4 to 5 GB free before that).
    - **Tidied, and decided for the person: the feature worktree is removed, its branch is kept.** `CodeCraftStarter-interview` held nothing the Studio branch lacks (its tip is in it), nothing ran from it, and it took 5.4 GB. Its two untracked launcher pages went with it (each set the mock’s sign-in and opened the interview; item 23 says how to do that by hand). The branch `abdulrehman/2026-11-20-interview-v3` stays, as the other merged feature branches of this repository do. **Not this work’s, and left as they are:** the checkouts `CodeCraftStarter-iv-fix` and `-iv-t1` to `-iv-t11` (branches `tmp/iv-*`, of 12 and 13 November) are the task checkouts of the first interviewer build, a week before this work began; all of their commits are in the Studio branch as the same patches except two of `tmp/iv-t5`. `CodeCraftStarter-t16r` (`tmp/real-run`) is another session’s, with six spec folders in it that are in no commit.
    - **The real Studio: its web answers, its API does not, and starting it is the person’s.** Found on 2026-11-23 at 05:25: nothing listens on :3011. The launcher’s own log ends with “Terminated … node dist/api/src/main”, written at 21:09 on 2026-11-22: a SIGTERM. The memory daemon’s journal does not name that process, and no command of this work ran in that minute; who sent it is not known. Earlier lines of this document and reports that said the real Studio was up after that hour had not asked the API again, and were wrong about it. A restart with the server’s own scripts, and then a start of the API alone, were both refused by the permission classifier, and were not tried another way. `~/.config/studio-real/update.sh` starts both and brings these commits (the web app only: no change to the database).
    - **The person’s.** The push: the Studio branch is ahead of `origin`. The real server’s start, above. And the earlier checkouts named above, if they are no longer wanted.
