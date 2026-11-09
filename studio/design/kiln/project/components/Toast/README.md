# Toast

A floating confirmation of something that already happened ("Weekly summary turned on", "Archived Marrow & Grain"), with an optional action that reverses or follows it. Use it for small, reversible things; anything that needs a decision belongs in the conversation as a card.

## Variants
- **Neutral:** words only.
- **Success:** a `success` check-circle and the words.
- **Error:** a `danger` warning circle, the words and a dismiss button.
- **Undo:** a ghost small button at the end; a 2px hairline along the bottom runs out over the 6 seconds it stays, so there is no need to say how long.
- **First build:** Cinder's mark at `data-scale="2"` in the `done` mood in place of a glyph (at 1 its eyes do not read), "Harbour Clinics is live", and Open. Once per project, the first time a build passes; Cinder flashes white-hot and cools. Later builds use Success.
- `surface-raised`, `shadow-overlay`, `radius-xl`, 280px to 400px wide (never wider than the screen less 32px), 44px for one line; longer text wraps.

## Placement and timing
Bottom right (`layer-toast`), 16px from the edges, 8px apart, newest at the bottom; at most three, and a fourth removes the oldest. Neutral and success stay 4 seconds, Undo and the first build 6, an error 8. Hover or focus pauses the timer and the hairline.

## States
- Entering, resting and leaving are `data-enter`, no attribute and `data-exit`.
- Hovered or focused: the timer and the hairline pause (`.is-hover` forces it).
- The action and dismiss buttons take the Button and IconButton states.

## Motion
- **Enter:** slides up 24px and fades in over `dur-enter`, `ease-drawer`.
- **Exit:** the way it came in and faster: it fades and drops the same 24px over `dur-exit`, `ease-out`. Both are CSS transitions on the same properties, so a toast taken back mid-exit turns round from where it is.
- **Swipe** (Studio's toast.ts, on `Kiln.motion`): a press holds the timer (`data-held`, which also pauses the hairline) and the toast takes the pointer after 10px, keeping the grab offset, 1:1 to the right and resisting to the left (a rubber band). On release the projected endpoint (`project(v)`) decides: past 40% of its width it flies off carrying the speed, otherwise it springs back with it (critically damped). Grabbing it again while it springs, or while it leaves by itself, goes on from where it is drawn. Reduced motion: it follows the hand; let go and sent away it fades where it was let go, let go and put back it dips (`data-putback`, `dur-hover`), is put in its place while it is faint and comes back over `dur-base`. Nothing slides.
- **Layout animation:** the others slide into the room on the `translate` property over `dur-enter`, `ease-drawer` (a transition, not a Web Animation, so Cinder rides a toast that is moving).
- The hairline runs `scaleX` 1 to 0 linearly over the toast's time.
- Reduced motion: fades only; the hairline holds full; Cinder shows its cooled frame.

## Accessibility
- The stack is `aria-live="polite"`; each toast is `role="status"`, an error `role="alert"`.
- A toast does not leave while the pointer or focus is on it. Undo is reachable by keyboard and from the command menu.
- Status is glyph and words; Cinder is decorative and the words say the same. Dismiss has a label and a tooltip.
- Never put the only route to something in a toast.

## Writing
- Past tense and plain: "Archived Marrow & Grain". No "Successfully", no exclamation marks.
- Errors: what did not happen, then whether anything changed ("Nothing changed").
- The action is one verb: "Undo", "Open".

## Markup
```html
<div class="k-toast-stack" aria-live="polite">
  <div class="k-toast" role="status" data-kind="neutral" style="--k-ms:6000ms">
    <span class="k-toast__text">Archived Marrow &amp; Grain</span>
    <button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">Undo</span></button>
    <span class="k-toast__bar"></span>
  </div>
  <div class="k-toast" role="status" data-kind="build">
    <span class="k-cinder k-toast__glyph" data-cinder="mark" data-scale="2" data-mood="done"></span>
    <span class="k-toast__text">Harbour Clinics is live</span>
    <button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">Open</span></button>
  </div>
</div>
```
Add `data-enter` on insert and remove it on the next frame; add `data-exit` to leave, then remove the node after `dur-exit`. A Cinder added after load needs `Kiln.cinder.mount(el)`.
