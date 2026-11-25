# Ask

The interview's open question and the control that fits it. Studio asks one thing, large; the answer is tiles, a dial or starters; what was said is a row of chips; and while Studio reads an answer, each piece it writes lands as a row. One part file, `ask.css`, holds all of it. React: `ask.tsx` (`Ask`, `AskThink`, `Made`, `Trail`), `answer.tsx` (`Tiles`, `Starters`, `AnswerSend`, `AskDecide`) and `dial.tsx` (`Dial`). The preview shows every control kind.

## Anatomy, from the top of the rail
- **Trail** `k-trail__first` and `k-trail`: the person's idea in two lines (a `button` when it is longer, with `aria-expanded`; a press opens the rest), then one `k-trail__chip` per answer: a `k-trail__dot`, the answer's words cut at one line, and `k-trail__n`, the number of pieces it became, once it is known. The question is the chip's tooltip (`data-tip`). A chip is a `button` only when pressing it does something; with nothing to open it is a `span role="listitem"` with `tabindex="0"` (in a `role="list"`), so the keyboard still reaches its tooltip. With no answers yet (a first question, or an app's description, which never has any) `k-trail` keeps its place in the thread, so the spacing does not change, but it has no role and no name. A yes-or-no chip says what was agreed to: the label, then ` · ` and the option's second line ("Yes · Today's patients, in order"); what is sent is the label.
- **Lead** `k-ask__lead` 15/22 in `text-secondary`: none, or one line.
- **Question** `k-ask__q` 28/32 at 600 in `ink`. The words it is about sit in an `em`, in `ember-text`.
- **Control**, by kind of question:
  - **Tiles** `k-tiles` > `k-tile` for `choice`, `confirm` and `multi`. A tile has a key `k-tile__k` (the number, or a check box for a multi), a label `k-tile__t` 17/24 at 600 and an optional detail `k-tile__d` 13/18. `data-cols="2"` puts two side by side (yes or no, label at 22/28). `data-multi` makes each tile a checkbox.
  - **Dial** `k-dial` for `scale` and `number`: a read-out `k-dial__read`, one track `k-dial__track` with a fill, ticks and a 28px thumb, and marks `k-dial__mark` under it. A scale reads out the stop's words (`k-dial__t`, `k-dial__d`, `data-stop` on `k-dial__read`) in a `k-dial__stop`; every other stop's read-out is laid in the same place, hidden (`aria-hidden`), so the read-out is as tall as the tallest and the track never moves under a finger. A number reads out a mono 52px input `k-dial__n` and its unit `k-dial__u` in a `k-dial__row` (the unit wraps under a long number; a hidden second row holds the widest number), and has `k-dial__step` buttons (− and +) beside the track (`data-steps` on `k-dial__slide`). The field holds digits only: a leading minus only when the range goes below 0, a point only when the step is not whole; a paste is cut down to that. Empty or unreadable, it is `aria-invalid` and Send is blocked.
  - **Starters** `k-starters` > `k-starter` for `words`: up to three pills.
- **Send** `k-answer-send`: one button in `ember`, 48px at the least, for `multi`, `scale` and `number`. It says the answer in words and shows ↵. The words wrap and the button grows; they are never cut. A pick-several whose answer is longer than about two lines says how many are ticked instead ("Send these 5"): the ticked tiles are the answer, in sight, and the button's name for assistive technology (`aria-label`) is still the whole answer. With nothing to send (`data-blocked`: a number field that is empty) it is disabled, says "Type a number", and shows no ↵.
- **Decide for me** `k-ask__decide`: a quiet row under a `choice` (with its number key as `k-kbd--hint`) and under `words`. Sent, it is the answer: it goes solid `ember` like a picked tile (`data-picked`) and the rest step back.
- **The wait** replaces the question: `k-ask__think` (a `k-live` dot and the thought, in a block 112px tall with clear air at its right) and `k-made`, a row `k-made__row` per piece written (name, and its kind in `k-made__kind`), then `k-made__more` ("+2 more") past four. An empty `k-made` is the dashed slot the first piece will land in.

## States
Set with `data-*`. The part sets none itself: the page decides what is on, picked and sent.
- `data-on` on a `k-tile` or `k-dial__mark`: a multi tile that is checked (`aria-checked` too), or the mark of the stop the thumb is on.
- `data-picked` on a `k-tile`, `k-starter` or `k-ask__decide`: the answer that was sent. It goes solid `ember`; the key glyph and the detail are drawn at full `on-ember`.
- `data-locked` on `k-tiles`, `k-starters`, `k-dial` or `k-ask__decide`: an answer is being read. Nothing can be pressed, the buttons are `disabled`, and tiles, starters and the decide row that were not picked step back to 35%.
- `data-dense` on `k-tiles`: five or six answers. They are set closer (label 15/20, detail 12/16, 10px of padding, 6px apart), so the question, its answers and the send button are in one view of the rail.
- `data-quick` on `k-tiles` or `k-dial`: the last thing was a key. Nothing animates, at any depth (the tile's detail and check, the marks' colour).
- `data-blocked` on `k-answer-send`: there is nothing to send yet.
- `aria-disabled="true"` on `k-dial__step`: the range ends there. The button stays focusable and a press does nothing.
- `data-enter` on a piece of the turn: it rises in. `--i` is its place (35ms each).
- `data-hot` on `k-trail__chip`: Studio is reading this answer. Its dot breathes.
- `data-cool` on `k-made__row`: written. Without it the row is hot, as it lands.
- `data-touch` on `k-trail__chip`: a spark touched it. Set by the page for 80ms.
- `data-held` on `k-dial__track`: the thumb is held by one pointer (a second is ignored). Its ring widens from 4px to 7px.
- `data-swap` on `k-dial__read`: the read-out changes with a fade; a key leaves it off.
- `data-edge="start" | "end"` on `k-dial__mark`: a mark at an end of the track keeps to the track's edge, not the thumb's middle.
- `data-ask` on `k-composer`, or on the box it stands in: a `words` question is open. The composer wears the `ember` edge.
- `data-cinder-perch="right"` on `k-made`: the character stands on its top edge.
- **Hover** (a pointer, not touch) and **focus** on a tile: `ember-soft` fill and an `ember` edge; a single choice's key takes `ember` too. Hover on a starter is the same, and on a mark or the decide row the text goes to `ink`. A checked multi tile looks like a hovered one. A multi's box is drawn in `text-subtle` (3:1 or more on `surface-raised` in every palette and theme).
- **Focus:** the 2px `focus` ring at a 2px offset, on every button, and round the number field. The track shows it round the thumb. A question or the wait that holds the rail's focus (`tabindex="-1"`) shows none.
- **Pressed**, for a pointer, at once: scales to 0.98 (0.97 on a starter or chip, 0.94 on − and +); a mark or the decide row takes a fill. A key's press (Space) does not animate.

## Colour
Heat is `ember` and its partners, never a literal. Here it has two meanings:
- **What the person is about to hand over:** a hovered or checked tile, a starter's hover, the dial's thumb ring and fill, the Send button, a sent "Decide for me", the composer's edge on a `words` question.
- **Being made:** the hot chip and the hot made row, as everywhere else in Studio.

This is the one place heat means "selected" as well. Everywhere else it still means "being made".

## Keys
Never while typing in a field.
- **1 to N:** pick (`choice`, `confirm`), toggle (`multi`) or set the stop (`scale`). On a `choice` the "Decide for me" row takes the next number.
- **↵:** sends (`multi`, `scale`, `number`) from anywhere in the control, a focused tile, mark or − / + included, and from the body. From a control outside it (the top bar, the composer, another button) it is that control's own. On a `choice` or `confirm` it presses the focused tile. In the number input it sends too.
- **Space** presses the focused tile, mark or − / +; a multi's tile is a checkbox.
- Only one control on a page takes the keys: the one that holds focus, else the last that mounted and is not locked. None while a modal dialog is open or the page is `inert`, and none for a key something else has taken. A second answer from a question that has been answered is ignored until the control is unlocked (a failed turn).
- **← → ↑ ↓, Home, End, PageUp, PageDown** on the track: step with no animation.
- A `words` question takes no key; the composer has the cursor.

## Motion
- **Choosing:** a key lands at once (`data-quick`): no transition, no press scale, a typed digit or a toggle included. A press fades the other tiles to 35% (`dur-base`) and fills the picked one.
- **The thumb:** follows the pointer 1:1 and keeps where it was grabbed. On release it is thrown with the release speed and lands on the stop its momentum reaches (`Kiln.motion.snap`). A press on the track springs it there. The fill follows the thumb. The marks and − and + are presses that spring it to a stop; the arrow keys do not animate.
- **Arriving:** each piece rises 6px and fades in over `dur-enter`, `ease-out`, 35ms after the last.
- **The wait:** the thought changes with a 4px rise and fade (`dur-base`). A made row rises in hot, then cools over `dur-cool`. A chip rises 8px as it turns hot and cools the same way.
- **Reduced motion:** nothing rises or slides, it fades. The dots stop breathing. No press scale. The thumb goes where it is pressed on pointer down, to its stop on release, and is not thrown.
- **A cancelled press** (the system took the touch) puts the thumb back on the stop it had, with no throw, and keeps nothing. A thumb caught mid-glide is caught where it is drawn.

## Simple vs Technical
The same in both, except one hint: in Simple the number on the "Decide for me" row (`k-kbd--hint`) is hidden. The numbers on the tiles and the ↵ on Send are part of the control and stay. The keys work in both.

## Accessibility
- `k-ask` is a `role="group"` named by its question (`aria-labelledby`). While Studio reads it has no question, and its `label` names it ("Your answer"). In the interview it holds the rail's focus (`tabindex="-1"`, `carryRef`): focus that was in the question stays in the rail through the wait and moves to the next question's first control (or the number field, or the slider) when it arrives, never when the person's focus is elsewhere; a `words` question leaves it to the composer.
- `k-tiles` is a `group` named by the question. Multi tiles are `role="checkbox"` with `aria-checked`. The key glyph is `aria-hidden`.
- The track is `role="slider"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` (the stop's index) and `aria-valuetext` (the stop's words and its second line, or "45 minutes"). The number field is named with its unit ("How long is a first appointment? (minutes)"), so it is not the slider's name. Marks and − and + are buttons; the marks are out of the tab order, the keys on the track do the same. The thumb's ring is the focus mark.
- Send has `aria-keyshortcuts="Enter"`. − and + are labelled "Less" and "More".
- `k-ask__think` is not a live region (it changes with every piece). The page has one polite region, always mounted and visually hidden (`k-sr`): it says "Studio is reading your answer" once when a wait starts, and the question when it arrives. `k-made` is a labelled group ("What your answer became"; `Made`'s `label` names it otherwise, as an app's read does: "What Studio noted"); each chip has an `aria-label` with the answer, the pieces and the question. An empty `k-trail` is not a list (see Trail above).
- Colour is never the only cue: a picked tile also loses its neighbours, a checked tile also shows a check, a hot row is also the newest.

## Writing
- The question is one sentence of at most 14 words. The focus is a few of its words, copied exactly.
- A lead is one line, at most 20 words, or nothing.
- An answer's label is at most 8 words; its detail at most 16 and says what it will change. A choice has up to 4 answers, a confirm 2, a multi 6, a scale 5, starters 3; a number has none.
- The Send button says the answer, not "Send": "The patient, The physio", "Choose firm", "45 minutes". It wraps; it never cuts.
- A made row's name is the piece's own name; its kind is one lowercase word (rule, notice, record, screen).

## AskBatch: an app's round
An app's interview asks first, then plans (plan mode): a round of at most four questions, and at most one short follow-up round after it. React: `ask-batch.tsx` (`AskBatch`, `BatchAsk`, `BatchOptions`, `BatchOther`, `BatchReview`, `BatchQueue`, `BatchAnswered`), wired in Studio's `thread/batch.tsx`; stateless like the rest of this part (Other's open-or-shut aside).
- **The box** `k-batch` (a `section` named by its round: "Studio’s questions", or "A few follow-up questions"): `surface`, 1px `line-strong` edge, `shadow-raised`, `radius-2xl`, 4px in from the rail's edges. Studio docks it over the composer while the round waits, so it is in view however the conversation is scrolled; Cinder's home is its top edge then. `--k-batch-max` caps its height (the page sets it; past it the panel scrolls, the head, bar and foot stay). It rises in (`data-enter`) when the round arrives while the person watches. Every word in it is read whole: nothing is cut with an ellipsis.
- **Head** `k-batch__head`: where the person is, `k-batch__where` > `k-batch__now` (12/16 at 500, `text-secondary`, a polite live region): "Question 1 of 3" (a follow-up: "Follow-up 1 of 2") then, in `k-batch__header` (`text-muted`), " · Sign-in"; on the summary "Review your answers". At its end *Let Studio decide* `k-batch__decide`, a quiet underlined text button: it sends at once, with no answers (Studio keeps its pick on every question).
- **Bar** `k-batch__steps`: one 3px `k-batch__step` per question, 4px apart, `title` its header (the answers fly from them on Send). Passed (`data-s="done"`) `ember`; the open one (`now`) half lit; to come (`todo`) `line-strong`. `data-mark` says whose answer it holds (`studio` | `yours`).
- **Question** `k-batch__ask`: `k-batch__q` (16/24 at 600, `ink`) and why it matters, `k-batch__lead` (13/18 `text-muted`); then its answers, `k-batch__opts` (`radiogroup`, or `group` with `data-multi` on a pick-several), 6px apart: each `k-batch__opt` a full-width row (44px at the least, `radius-lg`, 1px `line` edge): `k-batch__tick` (an 18px radio; a 5px-cornered box on a pick-several) at the start, `k-batch__optlabel` (14/20 at 500, `ink`) with `k-batch__rec` "Recommended" (an 11/18 pill, `surface-active`) on Studio's pick, `k-batch__optdetail` (12/17 `text-muted`) under it, and `k-batch__key`, the number key that picks it (desk only). Chosen (`data-on`, `aria-checked`): `ember-soft` fill, an `ember` edge, the tick filled with a check. Studio's pick is chosen until the person chooses. A number keeps Kiln's dial (smaller inside the box), with `k-batch__pick` ("Recommended: 45 minutes") under it.
- **Other** `k-batch__opt--other`: a quiet dashed last row ("Other…", a pencil), which turns into `k-batch__opt--writing` when pressed: a one-line `k-batch__field` for the person's own words, ticked (`data-on`) once they are the answer; it stays open while it has words, and shuts on blur or Esc when empty.
- **Summary** (after the last question, not a tab): "Any question you didn’t change keeps Studio’s pick", then `k-batch__review`, one quiet framed list: a `k-batch__row` per question (its header `k-batch__rowq` 11/16, its answer `k-batch__rowa` 14/20, `k-batch__tag` "Studio’s pick" and `text-secondary` on a row that keeps it, `data-studio`), `k-batch__edit` ("Edit") at its end, which opens that question; then `k-batch__note` ("Anything else Studio should know? Optional", a `textarea.k-batch__field`). A follow-up's summary lists the first round's answers above its own, read only: `k-batch__earlier`, a small uppercase heading `k-batch__h` ("Your first answers", then "Now"), and a dashed `k-batch__review[data-earlier]` without Edit.
- **Foot** `k-batch__foot`: *Back* (ghost, `k-batch__back`, at the start; disabled on the first question), then *Skip* (ghost: this question keeps Studio's pick, and the next one opens) and *Next* (primary, ↵); on the summary *Send answers* (primary, ⌘↵; `aria-busy` and the spinner while the answers are on their way). Next and Send answers are two buttons in one place, not one that changes its words, and a press of Send answers within half a second of Next does nothing, so the summary is read before the answers go.
- **Keys**: 1–9 pick a row (a pick-one moves on after a beat), ↵ is Next, ⌘↵ sends from anywhere in the box; none of them while a field has the focus (a digit typed in Other is a digit).
- **While it is written** (`data-arriving`): the head says "Writing your questions · 2 so far" beside a breathing `k-live` dot, the bar's steps arrive one by one (the newest `live`, breathing `ember`), and the panel holds `k-batch__queue`: the questions so far, each `k-batch__queued` sliding up as it lands, its header small over it (`k-batch__qtab`), the newest whole at 16/24 `ink`, the earlier ones 14/20 `text-muted`. No foot, nothing to press.
- **Locked** (`data-locked`: the answers are on their way, or the project is not being drafted): the rows, fields and buttons are disabled; Back still moves, to read, unless the answers are on their way.
- **A round once answered** `k-answeredround` (a group, in the conversation): one line `k-answeredround__line` (a button with `aria-expanded`: a quiet done mark, "You answered 3 questions" or "3 questions, left to Studio", then in `text-muted` how many were left to Studio's pick and whether there is a note, and "Show"/"Hide" with a caret at its end). It opens (`data-open`, the rows' height and opacity easing) to `k-answeredround__rows`, a rule-edged list: per question its header (12/16 `text-muted`), the question whole (13/18 `text-secondary`) and the answer whole (14/20 `ink`, `text-secondary` with a `k-batch__tag` "Studio’s pick" when it kept it), the note last. Shut, its rows are `inert`.
- **The plan line** `k-planline` (Studio pins it at the top of an app's conversation): "Step 2 of 4 · Answer 3 questions" (`k-planline__step` `text-muted`, `k-planline__now` 13/18 at 500 `ink`) over a 3px `k-planline__bar` whose `k-planline__fill` is `--filled` of its width (`ember`; `warning` when a read stopped, `success` once the plan is ready to approve).
