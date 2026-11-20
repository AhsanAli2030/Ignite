Kiln is the design system for Studio, where a person describes an app or website, Studio interviews them, plans it and builds it in front of them, and they keep changing it by talking. Version 3 is built from the Studio workspace prototype approved on 5 November 2026: graphite neutrals with dark first, Schibsted Grotesk, Phosphor Light icons, smaller radii, and heat that appears only where something is being made.

## Principles

- **Quiet chrome, hot work.** Graphite neutrals carry the interface. Heat (`ember` → `amber` → `spark`) means exactly one thing: *this is being made right now*. Things glow while they are made and cool to solid when they are done. If nothing is running, there is no heat on screen.
- **Every screen has one job.** One leading element per screen: the question being asked, the brief filling in, the stage, the running app. Everything around it is quiet.
- **The wait is the show.** A build is never a spinner. The stage shows the plan as outlines, then each piece firing and cooling, with the person's own data streaming in.
- **Show the work.** Every step Studio takes is something you can see: a step in the conversation, a piece on the stage, a line in the brief. Nothing happens off-screen.
- **Ask before it costs.** Interview with tappable answers before planning. Ask for approval before the plan is made and before the build. Don't ask about safe, reversible steps.
- **Fast feels trustworthy.** Things done many times a day don't animate. The last good state stays on screen while new work loads.
- **For people who don't code, too.** Every screen has a Simple view that says the same things in everyday words.

## The product, in one picture

A project is one workspace. The conversation sits on one side (left by default; the person can swap), and the thing being made sits on the other. Every pane can be widened by its edge or folded into a slim rail (Panes), so people shape the room to the work. The top bar switches the panel between four views, the same for apps and websites:

| View | What it shows | When it opens by itself |
|---|---|---|
| Brief | The brief filling in as the person answers; coverage; lint beside the section it concerns | While drafting |
| Plan | The stage: the data model, look and screens forming (apps); sitemap, words and look (websites) | When the brief is approved |
| Build | The stage: each page appearing, firing and cooling as it is written and checked | When the plan is approved |
| App (Site) | The running app in a device frame, following Studio as it changes things | When a build passes |

Views that have nothing yet stay visible and disabled, with a tooltip saying what unlocks them. Studio switches the view only when the project's state changes; the person may switch any time, and switching never animates.

## Two views: Simple and Technical

Studio is for developers and for people who have never written code. The same work has two views, picked the first time ("How much detail do you want to see?"), remembered, and switched from the top bar or ⌘K.

1. **Same work, different words.** Simple translates; it never hides that something happened, failed or needs a decision.
2. **Technical detail is one click away** wherever Simple simplifies: "Show technical details", with "Copy for a developer".
3. **Technical is for everyone.** Any person may switch to it and see the full detail of their own projects. Admin is only for Settings and seeing every project.
4. **Never changes:** approvals, Stop, failures, the heat, the running app.

| Technical | Simple |
|---|---|
| Tables, columns and types (`patient_id → patients`) | Things the app keeps, with example records (Amina Yusuf, Tue 10:30) |
| Spec files, the checker's issues | The plan in words, the problem in a sentence |
| Phases, gates, turns, cost | Steps in plain words: "Set up a place to keep patients" |
| Key hints (⌘↵, 1–4) | Hidden (the keys still work) |
| Raw error and log | What didn't happen and why, "Nothing is lost", Fix it for me |

## Voice and content

Studio speaks in the first person, plainly, about what it is doing and why. Short sentences. No exclamation marks, no emoji, no hype ("magic", "supercharge", "Great question").

- Narrate work as the outcome being made: "Setting up patients: names, contact details and notes". Never "Thinking…".
- Explain a choice in one clause: "I'm setting up the places your app keeps things first, so you can see the shape of it before I draw any screens."
- Ask about the business, not the stack: "Who will use it?", never "Which auth provider?". Each answer says what it will change: "I'll add the fee to their next invoice."
- Errors say what happened, what happens next, and whether anything was lost. Never "An error occurred", never apologies.
- Sentence case everywhere, including labels above lists. Never uppercase tracked labels. Buttons start with a verb; the same action keeps its name ("Approve the brief" → "Brief approved").
- No greeting headlines. A title names the thing: the project, the question, the page.
- Machine names stay machine-shaped, in mono (`starts_at`, `/today`); their summary beside them is human ("9 details").
- Numbers use real units and the middle dot: "4 kinds of things · 27 details". Tabular figures only on counters and timers; in Schibsted, tabular figures also widen `.` and `,`, so never put them on prose.

## Colour

Dark is the first theme and light is complete. Every text pairing holds 4.5:1 and every mark 3:1 in both.

- **Neutrals** are graphite, with at most a hint of warmth. Never cream.
- **Surfaces, back to front:** `canvas` (the ground and the conversation column) → `surface` (panels, cards, inputs) → `surface-sunken` (tracks, chips, code). Floating layers use `surface-raised`. Hover with `surface-hover`; mark the selection with `surface-active`.
- **Text:** `ink` for headings and the question, `text` for body, `text-secondary` for labels, `text-muted` for metadata (safe on `canvas`), `text-subtle` for placeholders on `surface` only, `text-disabled` for disabled only.
- **Lines:** `line` hairlines are the main elevation tool. `line-strong` edges inputs and secondary buttons. `line-control` edges controls whose edge is their only cue.
- **Primary:** off-white with dark text in dark, ink with white text in light. No brand colour on buttons.
- **Focus** is blue (`focus`), the only blue in the system, so it is never mistaken for heat or status.
- **Heat:** `ember` marks live work (dots, the spinner arc, a piece's edge, flowing links); `ember-text` for words; `ember-soft` behind a live row or something just written. `amber` is the hot core and lives on the stage. `spark` is white-hot, the first full build, once.
- **The stage** (`stage`, `stage-raised`, `stage-line`…) is dark in both themes, so heat always reads as light, and light mode keeps some of dark's drama.
- **Status:** `success`, `warning`, `danger`, each with a `-soft` ground; on the stage, `stage-danger` and `stage-warning`, which stay bright in both themes. Always a glyph and a word. A finished step uses an `ink` check, so green keeps its meaning (passed, live).

## Type

- **Schibsted Grotesk** for everything (`--font-sans`), **JetBrains Mono** for machine names, paths, keys and code (`--font-mono`). Both from Google Fonts; `bundle.css` loads them.
- Weights 400, 500 and 600 only. Hierarchy comes from size and colour, not weight.
- `hero` 44/48 for Home's one line and the build-finished moment. `display` 32/38 for the project name atop the brief. `title` 20/26 for the question and dialog titles. `heading` 15/22 at 600 for card titles. `subheading` 13/18 at 600 for panel headers.
- `body-lg` 15/23 for Studio's words in the conversation; `body` 14/20 for UI; `body-sm` 13/18 for descriptions and hints.
- `label` 13/18 at 500 for buttons and segments; `label-sm` 12/16 for small buttons and meta lines; `caption` 12/16.
- Negative tracking only from `title` up.

## Layout

- The workspace is a `canvas` ground with 8px gutters: a 44px top bar, the conversation column (`chat-width`, 420px) directly on the canvas, and the panel (`surface` or `stage`, `radius-2xl`, a 1px `line`) taking the rest.
- The conversation pads 16px and stacks turns 20px apart; the composer is pinned at the bottom with 4px around it.
- Density like Linear: 13–14px UI text, 28–32px controls, 28–36px rows. Generous space between groups, tight space inside them.
- On small screens the conversation and the panel become two tabs.

## Shape and elevation

- **Radii** scale with the object: `radius-xs` 4 (keys, checkboxes), `radius-sm` 6 (small buttons, segments, tooltips), `radius-md` 8 (buttons, inputs), `radius-lg` 10 (options, chips), `radius-xl` 12 (the composer, cards in the conversation, stage pieces, menus), `radius-2xl` 14 (panels, the stage). A nested radius is the outer one minus the inset.
- **Elevation** comes from surface steps and hairlines. Shadows: `shadow-primary` (primary buttons), `shadow-control` (secondary buttons, the selected segment), `shadow-raised` (the composer, a waiting approval), `shadow-overlay` (menus, toasts, tooltips, dialogs), `shadow-heat` (a piece being made), `shadow-stage` (finished pieces).

## Motion

Motion gives feedback, shows a change of state or keeps things in place. Decide by how often someone sees it.

| Frequency | Examples | Rule |
|---|---|---|
| Hundreds a day | answering with 1–4, ⌘K, switching views, sending | No animation |
| Tens a day | hover, a tooltip, expanding a step | Colour fades (`dur-hover`) and small transforms |
| Occasionally | a card arriving, a toast, an approval resolving, swapping sides | `dur-enter` in, `dur-exit` out, `ease-out` or `ease-drawer` |
| Rarely | the first full build | May celebrate, once (`spark`) |

The named motions, and where each one lives:

- **Press feedback:** everything pressable scales to 0.97 on `:active` (0.985 for wide options, rows and cards, 0.94 for icon buttons, Send and the rail's icon, 0.9 for checkboxes), on `transform` with `dur-press`. Segmented items too.
- **What the person moves runs on springs, not tweens** (`Kiln.motion`, one small spring and projection helper beside Cinder's runtime): a pane's edge, a toast being swiped, Cinder being carried. Feedback comes on the press and nothing is locked out; after a few pixels of hysteresis the thing follows the pointer 1:1, keeping the grab offset; past an edge it rubber-bands; on release the pointer's velocity goes to the spring, and the target is the one nearest the projected endpoint (`current + (v/1000)·d/(1−d)`, d = 0.998), so the sign of the velocity decides between committing and reversing. Springs are critically damped (response 0.3 to 0.4 s) unless the person threw it. Grabbing a thing in the middle of its spring goes on from the value drawn and the velocity it had.
- **What the person does not drag is a CSS transition**, never a keyframe animation, so it can be interrupted and turns round from the live value: menus, popovers and dialogs come in within 200ms on an ease-out and leave faster, growing from their trigger (a dialog stays centred); a toast leaves the way it came in; a pane that swaps sides slides on `transform`. What a key does does not animate (a menu or popover opened from the keyboard, the pill, a pane, the Simple/Technical swap). Anything Cinder may perch on moves by a transition or by `Kiln.motion.run`, never by `element.animate()`, so it is ridden from the first frame.
- **Orchestration** when an answer lands: the question fades out and rises 4px; the answer row enters; the brief piece fires (ember edge), is written, then shows a "Just added" tint that fades over `dur-highlight`; coverage counts up (number ticker); the next question enters with its answers **staggered** 35ms apart.
- **Crossfade with a 2px blur** for state swaps in place: Send to Stop, Approve to Approved, brief to stage on approval, and Simple to Technical: `Kiln.crossfade(change)` dips every `[data-k-fade]` region to .4 with the blur over `dur-hover`, makes the change at the trough, and brings them back (a dip, never a blank; only the regions whose content differs carry `data-k-fade`, never a preview, a map, the chrome or the composer; `{ regions }` adds elements for one change, as the sides swapping under reduced motion do); they stay live, so nothing is locked out, and a second press turns it round from where it is. The segmented control answers the press at once and its pill slides (`transform`, `dur-press`); the page crossfades a beat later. From the keyboard (⇧⌘T) the change is just made. A region too large to dip as a group (a pane with a map in it) says `data-k-fade="veil"`: it keeps its opacity and dips as a veil of its own colour over it, which looks the same and costs a software compositor less.
- **Heat on the stage:** raw pieces fade in **staggered**; a piece being made **breathes** (its glow alternates between 40% and 100% over `dur-breathe`); records stream in `dur-stream` apart, the newest name in amber; a finished piece **cools** from ember to a solid edge over `dur-cool` with `ease-cool`. Links are sketched, run as flowing ember dashes while either end is being made, and turn solid once both ends are done.
- **Layout animation** when the sides swap (`ease-in-out`, 360ms): each column slides to its new place.
- **Tooltips** grow from their trigger; the first waits 500ms, neighbours open at once.
- **Never:** `ease-in`, bounce, `transition: all`, animating width, height or position, motion on first paint except the piece being made, or anything that loops when nothing is running.
- **Reduced motion:** movement goes, fades stay: only opacity changes (the 2px blur is a kind of movement, so it goes too). Nothing scales, slides or springs (a pane folds, opens and springs back at once and fades in; a toast fades where it was let go; the pill fades onto the next item), spinners slow down, the glow stays lit without breathing, links stop flowing. The person's own hand still moves what it holds.

## States

- **Focus:** a 2px `focus` outline at a 2px offset on everything focusable. Inputs turn their edge `focus` and add a ring. The composer, focused most of the time, darkens its edge instead.
- **Disabled** says why, in a tooltip; use `aria-disabled` so the tooltip can open.
- **Loading you started** (a button): a spinner in the text colour. **Studio's work:** ember, on the exact thing being made.
- **Live:** an ember dot on the view, step or piece being changed, removed the moment the work ends.
- **Empty and rebuilding:** keep the last good state visible. No blank frames, no full-page skeletons after the first load.

## Errors, stopping and destructive actions

- **Keep the last good thing visible.** A failed build never blanks the app; it shows the last working version with a notice that opens the error.
- **Say it in the conversation:** what didn't happen, why, whether anything was lost, and the way forward (Fix it for me, Try again). The raw error is behind "Show technical details".
- **Stop is always one click away** while Studio works, and Esc stops from the composer. Stopping keeps everything made so far.
- **Friction matches what's lost:** reversible and small, do it and offer Undo in a toast; irreversible for one thing, an approval that names it; deleting an app, type its name.

## Iconography

- **Phosphor, Light weight**: thin filled outlines, crisp at 16px, in `currentColor`. 16px beside 14px text, 14px beside 12–13px, 24px in empty states.
- Kiln's runtime adds the sprite: `<svg class="k-i"><use href="#ph-check"/></svg>`. See the Icon component for the full set and how to add one.
- No emoji. No sparkles, wands or robots for AI: Studio is shown by what it does, and by Cinder.

## Cinder

Studio's one character is **Cinder**, a piece of coal in pixel art (see the Cinder component). It is graphite at rest, and its heat shows through its cracks and eyes only while Studio works, so it follows the same rule as the rest of the system. It has six moods (idle, listening, working, done, needs help, asleep), a 16px mark and a 24px portrait, and it reacts: its eyes follow the pointer, it listens while someone types, and a click puffs sparks.

Cinder **lives on the screen**. Each workspace page has one live Cinder (`Kiln.cinder.live({ home: '.k-composer' })`). It perches on the top edge of surfaces and hops between them with real pixel squash and stretch. It goes where the work is (`work`, `follow`) and pays attention to what you do: your pointer, what you're typing, an error that appears. Left alone it fidgets and then dozes. You can pick it up and drop it on a card. It never covers text or controls. It says a few words, about the screen, in a small tag beside it (`say`): what just changed, what you can do, where things stand.

It appears in a few places only: Home (on the composer, and working on the project being built), the stage footer while Studio works, the first finished build, a sleeping or failed preview, and empty states. It is never an avatar beside messages, never in buttons or menus, and never twice in one view. Cinder's few words are about the screen; the words in the conversation are Studio's.

## Accessibility

- **Keys:** ↵ sends, ⇧↵ adds a line, 1–9 answers, Esc stops (composer focused) and closes the top layer, ⌘↵ approves, ⌘K opens the command menu, arrows move inside segmented controls and menus.
- Status is never colour alone. Every icon-only control has a label and a tooltip. Checkboxes and radios are real inputs. Dialogs trap focus and return it.
- `line-strong` input edges are under 3:1 by design; those controls always carry a label, and their focus state is a full 3:1 ring.

## Using Kiln

Kiln v3 is CSS and a small script, with no framework:

1. Load the tokens stylesheet, then `components/bundle.css`, then `components/bundle.js`.
2. Set `data-theme="dark"` or `"light"` on `<html>` (or on any element, to theme a part of the page), and `data-view="simple"` or `"technical"`.
3. Use the `k-` classes as each component's guidelines show. `window.Kiln` gives `icon(name)`, `swap(button, html)` for in-place state swaps, the tooltip runtime for every `[data-tip]`, and `write(doc, options)`, which makes a brief something you write in (BriefPiece, Mention).

Studio's web app ports these components to React with Tailwind and shadcn, keeping the classes' look, states and motion exactly; the specimens here are the reference.

## What's in v3

- **Foundations:** colour, type, spacing, radii, shadows, motion, icons (Icon), Cinder.
- **Actions:** Button, IconButton, Segmented, Kbd.
- **Inputs:** TextField, Switch, Checkbox (with radio).
- **Conversation:** Composer, Ask, Answered, StudioMessage, StepList, ApprovalCard, ChangeCard, ErrorCard, Toast, Notice.
- **Brief:** BriefPanel, BriefSection, BriefPiece, Mention, RoleChip, RecordCard, Lifecycle, Coverage, LintNote. The brief is a document you write in, never a form: no Save buttons, and @ names the people, pages and records it is about.
- **Stage:** StageFrame, StagePiece, StageLinks, StageCounter, PageSketch, DeviceFrame, BuildReplay.
- **Navigation and overlays:** TopBar, Panes, Menu, ProjectSwitcher, CommandMenu, Dialog (with the phone sheet), VersionsPopover, Tooltip.
- **Home and settings:** HomeStart, ProjectList, ProjectTile, ProjectRow, StatusBadge, SettingsRow.
- **Technical:** FileTree, CodeBlock, SpecDoc, SchemaTable, LogView, CheckList.

Conventions every component follows: classes are `k-<component>` with `__part` and `--variant`; states can be forced with `.is-hover`, `.is-active` and `.is-focus` for specimens; anything that differs between views reads `[data-view]` on an ancestor; a part that keeps its own cursors (the composer, the live characters' hit boxes) carries `data-own-cursor`, so a page-wide cursor mode, which a screen turns on, leaves it and what is in it alone; the stage components re-point the surface and text tokens at the stage tokens inside themselves, so batch-1 controls placed on the stage just work. Each component's README lists the classes, `data-*` hooks and states the React port must keep.
