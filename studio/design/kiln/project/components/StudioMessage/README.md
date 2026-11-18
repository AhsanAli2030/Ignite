# StudioMessage

Studio's words in the conversation: body-lg text set directly on the canvas, with no bubble and no avatar, led by a line that names the task while Studio works. The person's own message sits beside it as a quiet block.

## Anatomy
- **Studio's text** `k-msg__text`: 15/23 in `text`, inset 8px so it lines up with answered questions. `text-wrap: pretty`.
- **Task line** `k-msg__think`: names the work in the person's terms ("Choosing what goes on the Today page"), never "Thinking…". Live, it is a breathing ember dot and one line of `text-secondary`, cut with an ellipsis if it runs long. When the words start it folds to **Thought for 4s**, a `text-muted` disclosure whose caret turns 90 degrees.
- **Summary** `k-msg__sum`: one or two plain sentences behind a 1px `line-strong` rule. Technical adds `k-msg__meta` in mono: turn, tools, time, cost.
- **Their message** `k-msg--you`: `surface`, 1px `line` edge, `radius-xl`, full width, 14/20. It can carry the page it was sent from as `k-msg__chip`: a browser glyph and the page name (`/path` in mono in Technical). The name truncates with an ellipsis; the tooltip ("Open Appointment reminders") holds it whole.

The chip has no "On" prefix: the glyph and its place under the message say it.

## States
- **Thinking:** only the task line (`data-state="live"`).
- **Streaming:** `k-msg--streaming`; each chunk is a `k-msg__w` span; an ember `k-msg__caret` (2×17px) trails the last word and goes when the text ends.
- **Done:** the disclosure and the text; no caret.
- **Opened:** `aria-expanded` on the button, `data-open` on `k-msg__sum`.
- **Disclosure and chip:** hover `surface-hover` with `text` (fine pointers, plus `.is-hover`); pressed 0.97; focus the 2px `focus` ring at 2px (`.is-focus`).

## Motion
- **Chunks** fade in over `dur-base`, `ease-out`, opacity only. Nothing else fades in on first paint.
- **Breathe:** the live dot and the caret, 100% to 25% over `dur-breathe`, only while Studio works.
- **Crossfade:** task line to disclosure over `dur-base` with a 2px blur; the hidden layer is `visibility: hidden`.
- **Layout animation:** the summary opens with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`; the caret turns over the same time.
- Press feedback 0.97 on the disclosure and the chip.
- Reduced motion: dot and caret hold still and lit, the caret does not turn, the summary fades instead of unfolding. Chunks still fade.

## Simple vs Technical
Technical adds the mono meta line in the summary and the page path on the chip. Nothing else changes.

## Accessibility
- The disclosure is a `<button>` with `aria-expanded` and `aria-controls` on the summary (ids are stripped from specimen copies).
- Streaming text sits in an `aria-live="polite"` region with `aria-busy="true"` until it ends, so it is read once.
- The chip is a button; its tooltip says where it goes. The caret is `aria-hidden`.

## Writing
- The task line names the thing being made. No "Thinking…", no "Analysing".
- Studio's words are short: what it made, and one clause of why when the why matters.
- The disclosure reads "Thought for 4s"; the time is a timer (`k-num`).
- The person's words are shown as typed.

## Variants

- `k-msg__chip--static`: a chip that is a label, not a button (an image that was removed). Same size and colours as the chips beside it; it does not answer hover or a press.
- `k-msg--folded`: a fold of earlier turns (a button, and a summary that opens the turns): the opened summary keeps their full width and edges.
- `k-msg--tight`: a thought that sits close to what follows it: no gap under a thought with no words under it (steps, a card follow), and words under a closed summary 4px closer.
- A `k-steps` placed in the summary (`k-msg__sum-body > .k-steps`) sits in its column: its glyphs line up with the thought's chevron.
- `k-turn`: one turn of a conversation, top to bottom: the thought, what is said before the question, the question. A column with 12px between its parts (closer than two turns are). Inside it the thought has no gap under it, and its live form may take two lines (the dot sits 1px down, the task wraps and is cut after the second, `text-wrap: pretty`); each new task comes in over 200ms (`ease-out`) from opacity 0 and a 2px blur, and with reduced motion it just changes.
- `k-lead`: the lines said before a question, one `k-msg` each, a column with 8px between them.
- `k-msg__notes` in `k-msg--you`: the notes of a request, an `ol` with 8px between them. Each `li` is a number (the page's own element) in the first column, then `k-msg__nlabel` (what it is about: 12/20 in `text-muted`, one line cut with an ellipsis) and `k-msg__ntext` (the words said about it: 14/20 in `text`, wrapping anywhere) in the second.


## Markup
```html
<div class="k-msg">
  <div class="k-msg__think" data-state="done">
    <span class="k-msg__layer k-msg__layer--live"><span class="k-msg__live"><span class="k-msg__dot"><span class="k-live"></span></span><span class="k-msg__task">Choosing what goes on the Today page</span></span></span>
    <span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false">…caret…<span>Thought for <span class="k-num">4s</span></span></button></span>
  </div>
  <div class="k-msg__sum"><div class="k-msg__clip"><div class="k-msg__sum-body"><p>Today comes first: the front desk opens it all day.</p></div></div></div>
  <p class="k-msg__text">I've made the Today page: who's in, who's next and who's late.</p>
</div>
<div class="k-msg k-msg--you">
  <p class="k-msg__text">Send the reminder a day earlier.</p>
  <button class="k-msg__chip" data-tip="Open Appointment reminders">…browser…<span class="k-msg__page">Appointment reminders<span class="k-msg__path">/appointment-reminders</span></span></button>
</div>
```
