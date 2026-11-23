# StepList

A short list of the steps Studio takes, worded as outcomes ("Made the Today page"), shown in the conversation while it plans or builds and kept afterwards as the record of what happened.

## Anatomy
- **Row** `k-step`: a 16px icon cell and the text, 6px by 8px of padding, `radius-md`, 2px apart in a `k-steps` list.
- **Label** 14/20: `text-muted` while next, `ink` while live, `text` once done. The wording follows the state (Make, Making, Made) and wraps; it never truncates, because the outcome is the content.
- **Sub-line** `k-step__sub`, 13/18 `text-muted`: what is happening now, as a number when there is one ("Adding example appointments · 18 of 36"), or the state word for stopped and failed.
- **Detail** `k-step__detail`, Technical only, 12/18 mono: the tool and its time (`put_page today · 4.2s`). A planned step shows only the tool; the outline already says "planned".
- **Page link** `k-step__link`: a step that names a page that exists links to it, with a hairline underline and an up-right arrow on hover or focus.

## States
Set with `data-s` on the row. The glyphs are the marks (`k-mark`, `data-s`), one family drawn small, never a row of ticks.
- **next:** an 8px outline, 1.5px `line-control`.
- **live:** a 6px `ember` dot with its 3px halo, breathing as the thought's dot does, on an `ember-soft` row; the sub-line unfolds.
- **done:** a 6px `ink` dot. A finished step is never green: green means passed or live.
- **stopped:** a 7px `text-muted` square and the word "Stopped". What was made before it is kept.
- **failed:** a `danger` warning circle (the one glyph of the family that is an icon: a failure is plainly marked) on a `danger-soft` row, "Didn't finish" in `danger`, then the reason in a few words.
- A scene of a build's rail takes the same marks, and two of its own: **waiting**, an 8px `ember` outline; **skipped**, an 8px dash in `text-subtle`.
- **Link:** hover darkens the underline to `text-muted` and shows the arrow (`.is-hover`); pressed 0.97; focus the 2px `focus` ring.

## Motion
- **Stagger:** arriving steps (`k-steps--enter`) rise 4px and fade in over `dur-enter`, `ease-out`, `dur-stream` apart. Set `--i` on each row.
- **Crossfade:** the five glyphs are stacked in one cell and swap over `dur-base` with a 2px blur; the label swaps the same way. The row ground fades over `dur-base`.
- **Layout animation:** the sub-line opens with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`.
- The live mark breathes only while the step is live.
- Reduced motion: steps fade without rising, the sub-line fades without unfolding, the live mark stays lit without breathing.

## Simple vs Technical
Technical adds the mono detail line to every step. Labels, glyphs and sub-lines are the same.

## Accessibility
- An ordered list; the live row has `aria-current="step"`.
- State is never the glyph alone: stopped and failed carry a word, live carries its sub-line. Add a visually hidden "Done:" if a label could be read either way.
- Page links are real anchors with a visible focus ring; the arrow is decoration.

## Writing
- Outcomes, never tool names: "Set up a place to keep patients", not "Create table patients".
- One subject through every state: Make, Making, Made the Today page.
- No trailing full stops. Counters use `k-num` and the middle dot.

## Markup
```html
<ol class="k-steps">
  <li class="k-step" data-s="done" style="--i:0">
    <span class="k-step__icon">…five stacked glyphs…</span>
    <span class="k-step__body">
      <span class="k-step__label"><a class="k-step__link" href="/today">Made the Today page…arrow…</a></span>
      <span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span>
      <span class="k-step__detail">put_page today · 4.2s</span>
    </span>
  </li>
</ol>
```
