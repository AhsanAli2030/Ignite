# Studio's live creature: design

Date: 2026-11-15. Branch `abdulrehman/2026-11-15-live-creature`, off `abdulrehman/2026-11-05-studio-redesign`.


## Intent

Studio's on-screen character today is Cinder: a small pixel coal that hops between UI pieces, reacts, and shows short text tags. The person wants something that reads as a live being: a detailed character that stays on screen, is the one the person talks to, visibly does the work, and comes to them on its own. There may be a cast later; this covers one character.

Decided by the person on 2026-11-15:

| Question | Decision |
|---|---|
| Body | Drawn in the browser, not a streamed video person |
| Who | A new non-human creature |
| Art | Built in code, in 3D (three.js), no artist and no bought model |
| Talking | It speaks out loud with lip-sync; the person types or clicks |
| Mind | Body and voice of the agents that already run; no model of its own |
| Cinder | The creature takes over on Home and the workspace; Cinder is the fallback and keeps the still marks |
| Which creature | Gather, a drop of molten glass, chosen from three directions (`studio/design/kiln/prototypes/creature.html`). Clinker and Bisque stay as bodies |
| Swappable | The body can be swapped, so the person's own avatar can take its place someday |

Everything below those six rows is the design proposed from them, approved as a whole on 2026-11-15.

## What exists and is reused

Paths are from the repository root.

- **The driving interface.** `KilnCinderLive` in `studio/web/src/kiln/kiln.d.ts:5-33`: `work`, `home`, `sit`, `follow`, `mood`, `react`, `attend`, `say`, `hush`, `state`. Every screen reaches the character through one hook, `useCinder` in `studio/web/src/hooks/use-cinder.ts`.
- **The drivers, unchanged.** `brief-view.tsx`, `thread/plan-run.ts`, `thread/build-run.ts`, `thread/change.tsx`, `views/app-view.tsx`, `home/home-start.tsx`, `frame/workspace-frame.tsx` already tell the character where the work is, when to react and what to say.
- **Anchors.** `[data-cinder-perch]` on map pieces, cards and the composer (`map/flowmap.ts:145,244,257`).
- **Motion.** `window.Kiln.motion` (springs, `tracker`, `project`, `rubberband`, `run`): the one physics helper, already bound by the fluid-interface rules.
- **Words.** The interviewer's question stream (`question.delta` / `question.done` in `thread/interview.tsx:183-184`), run events (`studio/shared/src/events.ts`), the `say` queue rules in the Cinder README.
- **Server.** `studio/api/src/studio/sse.ts` streaming helper, global auth guards, `settings.service.ts` (`apiKeyPresent` pattern), mock routes under `studio/web/src/app/api/mock/studio/`.

## Approaches considered

1. **A new creature runtime behind the same interface (chosen).** A TypeScript module in `studio/web/src/creature/` implements `KilnCinderLive` plus `speak()`. `useCinder` returns the creature when 3D can run, else Cinder. No driver changes; Cinder's runtime and its 2,700-line physics spec are untouched.
2. **Extend Cinder's runtime with a second body.** Rejected: `cinder-runtime.js` is built around a 32×26 sprite and gravity hops (sizes and arcs are constants throughout), and three.js does not belong in Kiln's dependency-free bundle.
3. **Run Cinder invisibly as the navigator and draw the creature at its position.** Rejected: the creature is larger and floats; Cinder's clear-spot and hop maths would place it over text.

## Design

**Where it lives.** `studio/web/src/creature/`, loaded as a lazy chunk (`import('three')`) so three.js is not in the first load. Cinder shows until the chunk is ready, then cross-fades. Fallback to Cinder when WebGL is missing or its context is lost twice.

**The body contract.** Behaviour and body are separate. Everything about where it goes, what it attends to, what it says, drag and doze lives in `live.ts` and knows a body only as `CreatureBody` (`studio/web/src/creature/body.ts`): an `Object3D`, a size, `draw(frame)` and `dispose()`. Each frame the behaviour hands the body one `BodyFrame` of driving values (eyes, look, mouth, heat, turn, lift, squash, hand positions, carried) and the body poses itself. Gather, Clinker and Bisque share one helper for a body with floating hands and a painted face; a different body, such as a loaded 3D model, ignores the helper and maps the same values its own way (mouth to a jaw, look to a head bone). `creature(nameOrFactory)` swaps a body in place, keeping position, mood and attention. No model loader, plugin system or settings screen exists until the avatar's form is known.

**How it is drawn.** One small canvas (about 320 px square, device-pixel sharp), moved by `translate3d` in the existing character layer (`--layer-cinder`, under popovers). Not a full-window canvas: cheaper, and only transform and opacity animate. A DOM hit box follows the body for hover, press and drag. The face (eyes, lids, mouth) is drawn live, so expressions and lip-sync are exact. Floating hands point; no arm rig.

**How it moves.** It floats and glides on `Kiln.motion` springs between the same perches, interruptible from the live value, never covering text or controls. Same attention order as Cinder (carried, attend, typing, hovered control, its work, pointer, idle life), dozing, drag and throw. Renders at full rate only while moving or speaking, slower at rest, never in a hidden tab. Reduced motion: fades between places, face still, voice unaffected.

**What it says and when.** New rule, replacing "Studio's words are in the conversation; Cinder's are about the screen": the creature speaks Studio's words aloud, and the thread stays the written record. It speaks the interviewer's question (lead and question, not the choices), Studio's replies, results and failures; short screen facts stay as today. It does not read progress steps aloud. Typing or picking an answer cuts it off at once. Every line still comes from a real event or number.

**Acting on its own.** Only from real events, no timers for small talk: a failed build (goes to the error, says it), a question left open while the person is idle (comes to the composer), a finished app (points at Open), and the person's return to the tab after a run finished ("Built 6 pages while you were away").

**Voice.**
- Server: one endpoint in studio-api, `POST /speech` with `{ text }`, streaming audio from a text-to-speech service; the key stays on the server (`STUDIO_VOICE_KEY`, `STUDIO_VOICE_ID` in `studio/api/.env`), surfaced in Settings as present or not. Text is capped per call.
- Client: the question is spoken sentence by sentence as it streams; lip-sync is read from the audio itself (loudness and tone), so it works with any voice service.
- With no key, and in mock mode: the browser's built-in voice.
- A mute control on the creature, remembered per browser. Browsers block sound before the first click: until then it shows its words as text and a "sound off" state.
- No database change.
- Consequence to accept: Studio's questions are sent to the voice service. The service and the voice are chosen in an audition during step 3, and need a key from the person.

## Order of work

Each step ends in something the person can see. Steps follow the repo's process rules.

1. **This spec.**
2. **Creature directions (prototype).** One page with three creature designs, each shown idle, listening, working, speaking, pointing, delighted, needing help and asleep, on Studio's dark and light surfaces at real size, beside Cinder for scale. Published as an artifact, as the mascot directions were. The person picks one and names it.
3. **Live playground.** `/dev/creature` in studio-web with the chosen creature on mock screens: gliding to perches, drag and throw, attention, speaking a streamed question with the voice audition. The person approves; the UI Contract is appended to the spec.
4. **Contract pass.** Final shape of `speak()`, the speech endpoint and its mock, the events-to-behaviour table.
5. **Implementation plan** (superpowers:writing-plans), then build in this order:
   - a. Body: the creature replaces Cinder on Home and the workspace, silent, saying its lines as text tags. Cinder fallback.
   - b. Voice: endpoint, playback, lip-sync, mute, cut-off on typing.
   - c. Initiative: the four event-driven approaches above.
   - d. Docs: Kiln component page for the creature; Cinder README rule updated.

## Not in this work

A streamed photoreal avatar, microphone input, a mind of its own, more than one character, and Cinder's deferred embers idea. The interface leaves room for each.

## Verification

- Playground and real screens driven in a browser with Playwright, recorded as video or frame sequences: every move, interruption mid-glide, scroll, resize, pane fold, view switch, drag and throw, reduced motion.
- A creature e2e spec beside `studio/web/e2e/tests/cinder.spec.ts` covering placement (never over text or controls), interface parity with Cinder, the fallback, and speech cut-off.
- State matrix: 3D unavailable, context lost, chunk fails to load, voice key missing, speech endpoint 401, 500 and timeout, offline, sound blocked, tab hidden mid-sentence, two tabs, a question that arrives while it speaks.
- Existing `cinder.spec.ts` and `motion.spec.ts` still pass.
- A full mock run and one real run: interview, plan, build, with the creature speaking each question.

## State on 2026-11-15

Steps 1 and 2 are done. Step 3 is built without audio: `studio/web/src/creature/` and the playground `/dev/creature` (mock mode only), with Gather as the default body.

Decided on 2026-11-15: its name is Gather (it may change later), and its size beside Cinder is right.

Open, for the person:
- air above perches: the creature stands about 100 px above an edge, Cinder 40 px, so product perches need that much clear space or it settles on the nearest clear spot;
- reduced motion: the mouth still follows the voice while everything else holds still (this section said "face still");
- where it rests on the composer's edge (it takes the clearest spot nearest where it came from);
- the voice service and voice, which need a key.

## UI Contract: the live creature

Seen in the playground on 2026-11-15. The person confirmed the size and the name Gather. The three items under "Calls" were asked and not answered; they are the designer's calls and stand until the person says otherwise.

| Screen | Route | Key components |
|--------|-------|----------------|
| Playground | `/dev/creature` (mock mode only) | `app/(studio)/dev/creature/playground.tsx`, `creature/live.ts` (`live`, `CreatureLive`), `creature/body.ts` (`CreatureBody`, `BodyFrame`), `creature/bodies.ts` (Gather, Clinker, Bisque), `creature/stage.ts`, `creature/says.ts`, `creature/place.ts` |
| Home | `/` | `hooks/use-cinder.ts` (the one place a page gets its character), `components/studio/home/home-start.tsx` |
| Workspace | `/p/[slug]` | `hooks/use-cinder.ts`, `components/studio/frame/workspace-frame.tsx`, and the drivers that already steer Cinder |

No mock seam and no API: the creature is driven by signals the pages already produce.

**States**
- Loading: Cinder is there at once, as today. When the creature's code is ready it takes Cinder's place by a cross-fade, at the place and in the mood Cinder had.
- 3D cannot start, or its code does not load: Cinder stays. Nothing is said about it.
- The 3D context is lost: once, it comes back; twice, the creature leaves and Cinder returns, carrying on what the creature was doing.
- At rest about 30 draws a second; moving, speaking, carried or reacting, every frame; none off screen or in a hidden tab.
- Carried, thrown, dozing, woken, reacting (`nod`, `delight`, `startle`, `done`), saying a line: as the playground shows.
- A perch with no clear space above it: it settles on the nearest clear spot along that edge.
- Reduced motion: a fade between places, no bob, hop or fidget.
- Route change: one character, a fade out and a fade in at the next page's home.

**Calls**
- Under reduced motion the mouth still moves while it speaks; everything else holds still.
- Product layouts are not changed to make room above perches. Where it cannot sit where it was sent, the perch's own offset hint is adjusted; a layout change is raised with the person first.
- It rests on the clear spot of the composer's edge nearest where it came from.

**Rules kept**
- One character per page: while either body is shown, the static Cinder marks are not drawn.
- It never covers text or a control.
- `three` is in no first-load script.
- Cinder's runtime, the Kiln bundle and Cinder's own checks (`cinder.spec.ts`, `motion.spec.ts`) are untouched.

## State after "Gather in the product" (plan `2026-11-15-gather-in-product.md`)

Built: on Home and in the workspace Gather takes Cinder's place through `hooks/use-cinder.ts`, with Cinder as the fallback. Checks: `e2e/tests/creature.spec.ts` (project `creature`, 14 tests) and the sweep of every product screen `e2e/tests/shots/creature-sweep.spec.ts` (61 tests).

**Screens where Gather did not fit (as found by the sweep; since fixed by "Tight spots" below).** At full size it needs about 100 px above what it stands on. These screens have less, and no perch offset fixes them, so it covered something there:

| Screen | Sizes | What Gather covers |
|--------|-------|--------------------|
| Plan ready, website Plan ready | both | the right half of "Try another look" (the approval card ends 64 px above the composer) |
| Plan while planning | both | the map piece above the one being planned (pieces are 37 to 40 px apart) |
| Brief mid-interview, website Brief | 1024 wide | the "Decide for me" option (no map pane, so the composer is the perch) |
| Website Brief | 1440 wide | the Home node's words (the question note is 44 px under it) |
| Conversation folded to its rail | 1440 wide | 4 px of its hit box over brief text (rail 40 px wide, Gather 80) |

Also seen then, not failing a check: Build with the current page in the middle of a column covered the node above it (the same rule now applies there); on Brief ready, Built and App live its head overlaps an empty part of the card above the composer (unchanged: no text or control is under it).

The options put to the person: it sinks behind the edge so only its head shows (the designer's pick), it shrinks to fit, or the layouts make room. What was built is below; the sweep now has no expected failures, and every screen above passes its checks as written.

To check by hand on a real GPU: in software rendering the page presents no frame for 150 to 460 ms right after the swap.

## Tight spots: Gather peeks

Status: the designer's pick of the three options above. The person was shown the options and said "continue" without choosing, so this is built as the default and is theirs to overrule after seeing the frames.

**Rule.** Gather shows as much of itself as there is room for, and never more. The room is the clear height above the perch's top edge at the spot it stands on: up to the nearest text or control above it, or the top of the window, less a 6 px gap. With room for all of it, nothing changes. With less, it sits lower by the difference, and nothing of it is drawn below the perch's top edge, so it reads as standing behind the piece and looking over it.

**Details**
- The spot along the edge: a spot where all of it fits wins, as today. Otherwise the spot with the most room, nearest where it came from.
- A body says how much of itself must show for its eyes to be seen: one number in its layout (`peek`, in px from its top). Below that much room it still shows only what fits; covering is never the answer.
- The hit box is the part that shows.
- Its contact shadow is not drawn while it is sunk. The hands are cut at the same edge; no new hand poses.
- A hop or a reaction never lifts it above its room.
- Carried, it is whole. Let go, it sinks again where it lands.
- A line it says sits above the part that shows.
- Sinking and rising are one spring on one value, interruptible. Under reduced motion the value is set.
- The top of the window counts as something above it, so Home with projects is the same rule.

**Smaller, when peeking is not enough.** Seen in the first frames: between map pieces (37 to 41 px apart) only the dome of its head showed, and on the folded rail at 1440 wide (a 40 px rail, text 36 px beside it) nothing of it showed. So: where its eyes would not show at full size, or it is wider than its place, it is drawn smaller. It takes the largest of 1, 0.9, 0.8, 0.7 and 0.6 at which its eyes show; at 0.6 it shows what fits. A size it already has is kept until the room passes that size's threshold by 3 px (a size chosen fresh needs the exact threshold), so a layout that is moving does not flip it from one beat to the next. In the air (carried, or on its way to another place) it is full size. The size is one spring on one value, like the sinking, and is set under reduced motion. It is never drawn larger than 1.

**Checks.** Every screen of the sweep also checks that Gather is seen: its eyes show: the part that shows is at least its `peek` at the size it has (a size it already had may lack 3 px, see above). The sweep's marks for the map pieces, the composer under the answer options, the approval card and the question note are removed: those screens must pass `inside`, `over` and `near` as written. The folded rail at 1440 is a width problem and keeps its mark unless it now passes. One check is added for every screen: while Gather is sunk, its hit box ends at the perch's top edge.

## The view follows the work (design of 2026-11-18)

The person's words: "when we are planning or building and there are elements that are being built in the area that is not in the view and can be accessed after scrolling we do not know anythiing about that and gather also dont move to those when we should move those areas". I proposed what follows and they answered "yes I like like that". The pause and the line at the edge are my additions, approved with the rest.

### What happens today (survey of 2026-11-18)

- A run tells the character to work on the piece being made (`plan-run.ts` and `build-run.ts` `work(id)`). When the piece's top edge is outside the box that clips it, the character parks the trip, goes home, and walks to the piece only when it is scrolled into view (`creature/live.ts` `startTrip`, `waiting`). Nothing scrolls the canvas during a run: `build-run.ts` `light(id)` scrolls only on a click on a step.
- The map scrolls only when it does not fit (`data-pan`, set when the fit would be under 0.85). It has no method to bring a node into view and does not know when the person moved it.
- The thread sticks to its end while the person is within 80 px of it. The build's log follows its end and stops when the person scrolls up. The brief does not follow the sentence being written.
- The App view's "Follow Studio" moves the preview to the page a change is on, and pauses 10 s after the person navigates. Nothing scrolls inside the page.
- On a phone the tab that is not showing is `display: none`: the run's `work` returns early, and the tab bar has no sign of work on the other tab.
- Nothing tells a screen reader which piece is being planned or built.

### Design

One small piece, `workspace/follow-work.ts`, used by every run where it calls `work`.

1. **Follow by default.** When the piece being made is not in view, its scroller glides until the piece is, with room above it for the character. The character's parked trip then lands by itself. The glide is a spring on the scroll position, interruptible, and a jump under reduced motion. It brings the piece just into view, it does not centre it.
2. **The person's hand wins.** A wheel, a touch drag, a drag of the scrollbar or a scrolling key on a scroller stops any glide at once and pauses following for that scroller. Studio never moves a view the person is moving. Following comes back when the person presses Show, when they scroll the work back into view themselves, or when the next run starts. (Changed 2026-11-18, see below.)
3. **While paused, the person still knows.** A line sits at the edge of the pane nearest the work, with an arrow toward it: "Planning Invoices ↓ · Show", "Building Invoices → · Show". It is the pill pointing already draws over the preview ("Search is above · Show"), made one component. The character stands at that edge, working, and looks toward the piece. Show glides there and turns following back on.
4. **Several at once.** A build can have several pages in hand: the line names the one begun last and counts the rest ("Building Invoices and 2 more ↓"). What was finished out of view while paused is counted until it is seen ("2 pages built ↓").
5. **Where it applies.**

| Where | The scroller | The piece |
|---|---|---|
| Plan and Build, an app or a website | the map, when it does not fit | the page or record being made |
| Plan, a page zoomed into | the zoom's board, when it scrolls | the step or part being made |
| Brief, while it is written | the brief's body; the map beside it | the sentence being written; the screen it fires on the map |
| The conversation | the thread | the step or card that is live. Today it stops following past 80 px and says nothing: it gets the same line |
| App, during a change | the app itself, through the preview link's `reveal` | the part a note is on. A change with no notes names only its page, which "Follow Studio" already handles |
| Phone, the tab not showing | | a dot on that tab while work goes on there, and the same line above the tab bar; Show opens the tab |

6. **Never while the person is doing something there.** No glide while they are pointing, have a note open, are carrying the character, or have focus in a field inside that pane.
7. **Said, not only shown.** One polite status region per workspace says the piece when it changes ("Planning Invoices", "Building Invoices"), at most once a second.

The App view's "Follow Studio" switch and its 10 s pause stay as they are.

### What was built (2026-11-18)

`workspace/follow-work.ts` is the one piece; `workspace/work-line.ts` is the line (the part of the app that is out of view in `use-pointing.ts` draws it too). The runs call `followWork` where they sent the character (`plan-run.ts` `work`, `build-run.ts` `work`, the brief's `fire` and its sentences, the thread's live step), `workDone` when a piece is made and `workOver` when the run ends.

Choices where this spec was silent:
- One tick (120 ms, only while a piece is being made) decides everything: the glide, the line and the count. A piece is *in view* when its top edge is 30 px under the scroller's top (the character can stand on it) with a line's height of it showing; a glide is asked when it is not wholly in view with 36 px of room, and lands with room for a whole body (84 px). Pieces too tall for the pane only have their front brought in. A glide under way is bent toward the latest piece, so two pieces made close together are one move.
- The line comes after the piece has been out of view for 350 ms and goes 600 ms after it is in view again, so a piece that is in view for a moment never flashes one. The character goes to the piece at once, and to the line only while the piece is out of view.
- The person's hand is read from events on that scroller: a wheel, a touch drag, a press on its scrollbar (`mousedown` past its content), PageUp/PageDown/Home/End/arrows/space from inside it. Studio's own scrolls are never read as a hand, because nothing but those events pauses. It is paused for the run it happened in; it comes back on Show, when a scroll of the person's brings the work back into view (after it was out), and when another run's piece is told. (Changed 2026-11-18, see below.)
- Out of view while paused, a piece that finishes is counted ("1 page built") until some of it is in view; the count shows beside the piece being made ("Building My day · 1 page built"), and alone when none is. "and 2 more" counts the pages in hand besides the one being named (a website's parallel writers).
- The conversation keeps its end by itself (it sticks within 80 px) and does not glide; away from its end, with something live in it, it gets the line "Studio is working", and Show takes it to its end. It never moves the character (home is under it).
- The app is another document: `reveal` is its glide (a jump, or the app's own smooth scroll), asked once the part has been out of view, then a `scroll` of the room above the part for the character. Its scroll is the person's when the part moves, Studio did not ask, and the pointer is over the frame or the frame has the focus (Studio cannot see a wheel over a frame).
- A page zoomed into is followed through its diagram (`.s-pg`), which is all the zoom draws of the page; nothing in the zoom shows a part being made, so it has no finer piece to follow.
- On a phone, work on the tab that is not showing is a dot on that tab and the line above the composer (above the tab bar where the conversation is not showing); Show opens the tab. The conversation's "Studio is working" on the hidden Conversation tab, while the canvas shows the work, is only a dot.
- A line toward a piece above goes into the pane's head bar (Plan, Build, Brief), in its widest free stretch, with its words cut short with an ellipsis if they are too long for it (at least 110 px of them stay; else it is at the pane's top edge as before). The character stands on it.
- The line holds the name of the piece that was made for 600 ms until the next is named, and changes its words once a second at most.
- The status region is one `role="status"` in the body, from the workspace frame; the thread's "Studio is working" is said only when no other piece is.

## Following is the person's to switch (2026-11-18)

The person's words, after trying it: "the view follows the work by default but we coould also pause it or interaction could stopped following and then we could manually resume". What is built differs in two ways, and this changes it:

- **A Follow switch** on each pane that follows (the Plan and Build canvas head bar, the brief's head), as the App view's "Follow Studio" is: on by default, remembered per browser (`studio.workspace.follow-work`), named for a screen reader ("Follow the work"). Off: no glide, and the line at the edge still says where the work is, with Show.
- **After a pause, following comes back only when the person says so.** It no longer resumes by itself when the person scrolls the work back into view, or when a new run starts. It resumes on Show (which also glides there) or on the switch. While paused by the person's hand, the switch shows "Paused" and is one press from on.
- The App view's "Follow Studio" switch and its 10 s pause are not changed.

### What was built (2026-11-20)

`workspace/follow-switch.tsx` is the switch: the App view's markup (`k-switch`, with the App bar's label class), at the right end of the Plan, Build and Brief heads; its label reads "Follow", or "Paused" after the person's hand. Choices where this spec was silent:
- One setting for all three panes (`studio.workspace.follow-work`, `0` = off); the pause is the pane's: a scroller the person's hand (a wheel, a touch drag, a drag of the scrollbar, a scrolling key, a Tab into it, or a scroll Studio made for them with `holdWork`) has paused stays paused from run to run until Show or the switch, for as long as that pane is on the screen.
- The switch pressed: on goes off (a glide that following began stops; one Show asked for runs to its end); off, or paused here, goes on and lets go of the pane's scrollers, so the map glides to the work at the next tick.
- A press on a scroller itself (its margin, its scrollbar) only arms a pause: it becomes one when that scroller scrolls while the button is still down (a drag of the scrollbar, an overlay one too; a scroll of Studio's own glide is not read as one). A click in the margin pauses nothing. The switch's tip says "Paused by you" for every cause.
- Show lets go of every held scroller of its pane (the switch reports the whole pane) and glides there, and does not turn the switch on: with the switch off it is a look at the work, once.
- A phone has room for it in every head (the Plan's counts are cut shorter with an ellipsis), so the heads keep one place for it.
- The conversation is not a pane that follows (it keeps its end by itself) and is not touched by the switch.
- Pointing's Tab stepping scrolls a pane for the person, so it calls `holdWork` like the step link and a click on the brief's map, but only when the scroll moved the piece (a Tab to a piece that is already in view pauses nothing).
- A focus is the person's hand only within 200 ms of a Tab or Shift+Tab. Focus a script moves after another key (Esc closing the page zoom, a dialog or the command menu giving focus back) is not one.
- A scroll when no run is making anything is not a pause: following is about work being made, so there is nothing to follow and nothing to pause (a pause on every read between turns would leave it paused for good). A pause is made only while a run has the pane's scroller in hand.
- The running app's in-page reveal ("the part a note is on") keeps its own rules: it comes back when the part is scrolled back into view and when a new run starts. It is under the App view's "Follow Studio" and its 10 s pause, which this change does not touch.

## Not built

Voice (step 5b), initiative (5c), pointing (`2026-11-15-pointing-design.md`).
