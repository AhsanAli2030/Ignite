# Ask

The interview's open question and the control that fits it. Studio asks one thing, large; the answer is tiles, a dial or starters; what was said is a row of chips; and while Studio reads an answer, each piece it writes lands as a row. One part file, `ask.css`, holds all of it. React: `ask.tsx` (`Ask`, `AskThink`, `Made`, `Trail`), `answer.tsx` (`Tiles`, `Starters`, `AnswerSend`, `AskDecide`) and `dial.tsx` (`Dial`). The preview shows every control kind.

## Anatomy, from the top of the rail
- **Trail** `k-trail__first` and `k-trail`: the person's idea in two lines (a `button` when it is longer, with `aria-expanded`; a press opens the rest), then one `k-trail__chip` per answer: a `k-trail__dot`, the answer's words cut at one line, and `k-trail__n`, the number of pieces it became, once it is known. The question is the chip's tooltip (`data-tip`).
- **Lead** `k-ask__lead` 15/22 in `text-secondary`: none, or one line.
- **Question** `k-ask__q` 28/32 at 600 in `ink`. The words it is about sit in an `em`, in `ember-text`.
- **Control**, by kind of question:
  - **Tiles** `k-tiles` > `k-tile` for `choice`, `confirm` and `multi`. A tile has a key `k-tile__k` (the number, or a check box for a multi), a label `k-tile__t` 17/24 at 600 and an optional detail `k-tile__d` 13/18. `data-cols="2"` puts two side by side (yes or no, label at 22/28). `data-multi` makes each tile a checkbox.
  - **Dial** `k-dial` for `scale` and `number`: a read-out `k-dial__read`, one track `k-dial__track` with a fill, ticks and a 28px thumb, and marks `k-dial__mark` under it. A scale reads out the stop's words (`k-dial__t`, `k-dial__d`, `data-stop` on `k-dial__read`). A number reads out a mono 52px input `k-dial__n` and its unit `k-dial__u`, and has `k-dial__step` buttons (− and +) beside the track (`data-steps` on `k-dial__slide`).
  - **Starters** `k-starters` > `k-starter` for `words`: up to three pills.
- **Send** `k-answer-send`: one 48px button in `ember` for `multi`, `scale` and `number`. It says the answer in words and shows ↵.
- **Decide for me** `k-ask__decide`: a quiet row under a `choice` (with its number key as `k-kbd--hint`) and under `words`.
- **The wait** replaces the question: `k-ask__think` (a `k-live` dot and the thought, in a block 112px tall with clear air at its right) and `k-made`, a row `k-made__row` per piece written (name, and its kind in `k-made__kind`), then `k-made__more` ("+2 more") past four. An empty `k-made` is the dashed slot the first piece will land in.

## States
Set with `data-*`. The part sets none itself: the page decides what is on, picked and sent.
- `data-on` on a `k-tile` or `k-dial__mark`: a multi tile that is checked (`aria-checked` too), or the mark of the stop the thumb is on.
- `data-picked` on a `k-tile` or `k-starter`: the answer that was sent. It goes solid `ember`.
- `data-locked` on `k-tiles`, `k-starters` or `k-dial`: an answer is being read. Nothing can be pressed, the buttons are `disabled`, and tiles and starters that were not picked step back to 35%.
- `data-quick` on `k-tiles`: the last thing was a key. Nothing animates.
- `data-enter` on a piece of the turn: it rises in. `--i` is its place (35ms each).
- `data-hot` on `k-trail__chip`: Studio is reading this answer. Its dot breathes.
- `data-cool` on `k-made__row`: written. Without it the row is hot, as it lands.
- `data-touch` on `k-trail__chip`: a spark touched it. Set by the page for 80ms.
- `data-held` on `k-dial__track`: the thumb is held. Its ring widens from 4px to 7px.
- `data-swap` on `k-dial__read`: the read-out changes with a fade; a key leaves it off.
- `data-edge="start" | "end"` on `k-dial__mark`: a mark at an end of the track keeps to the track's edge, not the thumb's middle.
- `data-ask` on `k-composer`, or on the box it stands in: a `words` question is open. The composer wears the `ember` edge.
- `data-cinder-perch="right"` on `k-made`: the character stands on its top edge.
- **Hover** (a pointer, not touch) and **focus** on a tile: `ember-soft` fill and an `ember` edge; a single choice's key takes `ember` too. Hover on a starter is the same. A checked multi tile looks like a hovered one.
- **Focus:** the 2px `focus` ring at a 2px offset, on every button. The track shows it round the thumb.
- **Pressed:** scales to 0.98 (0.97 on a starter or chip).

## Colour
Heat is `ember` and its partners, never a literal. Here it has two meanings:
- **What the person is about to hand over:** a hovered or checked tile, a starter's hover, the dial's thumb ring and fill, the Send button, the composer's edge on a `words` question.
- **Being made:** the hot chip and the hot made row, as everywhere else in Studio.

This is the one place heat means "selected" as well. Everywhere else it still means "being made".

## Keys
Never while typing in a field.
- **1 to N:** pick (`choice`, `confirm`), toggle (`multi`) or set the stop (`scale`). On a `choice` the "Decide for me" row takes the next number.
- **↵:** sends (`multi`, `scale`, `number`). In the number input it sends too.
- **← → ↑ ↓, Home, End, PageUp, PageDown** on the track: step with no animation.
- A `words` question takes no key; the composer has the cursor.

## Motion
- **Choosing:** a key lands at once (`data-quick`). A press fades the other tiles to 35% (`dur-base`) and fills the picked one.
- **The thumb:** follows the pointer 1:1 and keeps where it was grabbed. On release it is thrown with the release speed and lands on the stop its momentum reaches (`Kiln.motion.snap`). A press on the track springs it there. The fill follows the thumb. The marks and − and + are presses that spring it to a stop; the arrow keys do not animate.
- **Arriving:** each piece rises 6px and fades in over `dur-enter`, `ease-out`, 35ms after the last.
- **The wait:** the thought changes with a 4px rise and fade (`dur-base`). A made row rises in hot, then cools over `dur-cool`. A chip rises 8px as it turns hot and cools the same way.
- **Reduced motion:** nothing rises or slides, it fades. The dots stop breathing. No press scale. The thumb goes to its stop at once and is not thrown.

## Simple vs Technical
The same in both, except one hint: in Simple the number on the "Decide for me" row (`k-kbd--hint`) is hidden. The numbers on the tiles and the ↵ on Send are part of the control and stay. The keys work in both.

## Accessibility
- `k-ask` is a `role="group"` named by its question (`aria-labelledby`). While Studio reads, it has no question and no role.
- `k-tiles` is a `group` named by the question. Multi tiles are `role="checkbox"` with `aria-checked`. The key glyph is `aria-hidden`.
- The track is `role="slider"` with `aria-valuemin`, `aria-valuemax`, `aria-valuenow` (the stop's index) and `aria-valuetext` (the stop's words, or "45 minutes"). Marks and − and + are buttons; the marks are out of the tab order, the keys on the track do the same. The thumb's ring is the focus mark.
- Send has `aria-keyshortcuts="Enter"`. − and + are labelled "Less" and "More".
- `k-ask__think` is `role="status"`; `k-made` is a labelled group; each chip has an `aria-label` with the answer, the pieces and the question.
- Colour is never the only cue: a picked tile also loses its neighbours, a checked tile also shows a check, a hot row is also the newest.

## Writing
- The question is one sentence of at most 14 words. The focus is a few of its words, copied exactly.
- A lead is one line, at most 20 words, or nothing.
- An answer's label is at most 8 words; its detail at most 16 and says what it will change. A choice has up to 4 answers, a confirm 2, a multi 6, a scale 5, starters 3; a number has none.
- The Send button says the answer, not "Send": "The patient, The physio", "Choose firm", "45 minutes".
- A made row's name is the piece's own name; its kind is one lowercase word (rule, notice, record, screen).

## Markup
```html
<div class="k-ask" role="group" aria-labelledby="q">
  <p class="k-ask__lead">Missed appointments cost a clinic most of an hour.</p>
  <h2 id="q" class="k-ask__q">When a patient <em>misses an appointment</em>, what should happen?</h2>
  <div class="k-tiles" role="group" aria-label="When a patient misses an appointment, what should happen?">
    <button type="button" class="k-tile"><span class="k-tile__k" aria-hidden="true">1</span><span><span class="k-tile__t">Charge a no-show fee</span><span class="k-tile__d">I'll add it to their next invoice.</span></span></button>
  </div>
  <button type="button" class="k-ask__decide"><span class="k-kbd k-kbd--hint" aria-hidden="true">4</span>Decide for me</button>
</div>
```
A multi's tiles hold `data-multi` on `k-tiles`, and `role="checkbox" aria-checked` and `data-on` on each tile; a dial and the wait are in the preview.
