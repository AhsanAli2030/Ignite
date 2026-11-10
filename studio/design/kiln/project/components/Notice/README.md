# Notice

An inline banner inside a panel or the thread that says one thing about the state of the work and, where useful, links to the next step: "Showing the last working version. See why".

## Variants
- **Info:** `surface-hover` with a 1px `line` edge and a `text-secondary` info glyph (Kiln has no info colour).
- **Success:** `success-soft`, `success` check-circle.
- **Warning:** `warning-soft`, `warning` triangle: something needs you, or the last good version is showing.
- **Danger:** `danger-soft`, `danger` warning circle: something failed.
- A glyph and one sentence, 14/20 `text`, `radius-lg`, 8px by 12px padding. It wraps; it never truncates.
- **Action** `k-notice__action`: a link-style button that ends the sentence, 500 in `ink`, a `line-control` hairline underline and a small caret. Two or three words.
- `k-notice__tech` is as wide as 60 characters and wraps anywhere: an error's own words are as long as they are.


## States
- **Action:** hover darkens the underline to `ink` (fine pointers, plus `.is-hover`); pressed 0.97; focus the 2px `focus` ring at 2px (`.is-focus`).
- **Appearing in a panel:** wrap it in `k-notice-slot` and set `data-open`. The content under it stays in place: the last good thing stays visible.

## Motion
- **Layout animation:** in a panel the banner unfolds with `grid-template-rows` 0fr to 1fr and a fade over `dur-enter`, `ease-out`, and leaves faster over `dur-exit`.
- Notices already on screen when a view opens do not animate. Press feedback 0.97 on the action.
- Reduced motion: the unfold becomes a fade.

## Simple vs Technical
Technical adds one mono line under the sentence (`version 6 · build 7 failed at /patients`). The sentence and the action are the same.

## Accessibility
- A visually hidden status word leads the sentence ("Warning: "); `role="status"`, or `role="alert"` for danger.
- The action is a real button or link with a visible focus ring.
- Glyph and text hold 4.5:1 on each `-soft` ground in both themes.

## Writing
- One sentence about what is true now ("Showing the last working version."), first person when it is Studio speaking.
- The action is a verb or a place: "See why", "Open it", "Try again".
- No "Warning!", no "Oops", no exclamation marks.

## Markup
```html
<div class="k-notice k-notice--warning" role="status">
  …warning glyph, class k-notice__glyph…
  <p class="k-notice__text"><span class="k-sr">Warning: </span>Showing the last working version. <button class="k-notice__action">See why…caret…</button></p>
</div>
```
