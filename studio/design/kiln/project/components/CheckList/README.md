# CheckList

CheckList shows the build's gates in Technical view (Types, Production build, Pages, Forms): one line each with a status glyph, the gate's name and one number, and, for a failure or a gate with parts, a detail that opens.

## Anatomy
- **Header** (44px): "Checks" and the count with `k-num` counters ("2 of 4 passed").
- **Row** (44px, one line): a 16px glyph, the name (14/20 at 500, `ink`, truncates), one number on the right (13/20, `k-num` on the figure: "214 files", "2 errors", "3 of 5"), and a caret when the row opens. Rows are separated by `line` hairlines.
- **Status is the glyph's shape**, with its word as a tooltip and hidden text, never colour alone:
  - *Passed*: `check-circle` in `success`; the number in `text-muted`.
  - *Failed*: `x-circle` in `danger`; the number ("2 errors") in `danger`.
  - *Running*: the ember dot on an `ember-soft` ground, the number in `ember-text`. It is the only heat in the list.
  - *Waiting*: `circle-dashed` in `text-subtle`, the name in `text-secondary`, no number.
- **Open detail:** the gate's parts (Desktop 1440 px, Phone 390 px, Dark theme), each a glyph, a name and a number; then the errors on `danger-soft`: `file:line` in mono `ink` with the folders in `text-muted`, and the message under it in `text-secondary`. Paths and messages wrap (`overflow-wrap: anywhere`) so nothing leaves the card. A Copy icon button sits in the box's top-right corner (tooltip "Copy for a developer").

## States
- **Row hover** (rows that open): `surface-hover`. **Pressed:** `surface-active`. Rows run edge to edge, so they do not scale. **Focus:** the 2px `focus` ring inside the row (`outline-offset: -2px`).
- **Open / closed:** `aria-expanded`; the caret turns 90deg.
- A waiting gate is not disabled: it still opens if it has parts.

## Motion
- **A gate changing state** (running to passed): a **crossfade with a 2px blur** of its glyph and number over `dur-base`, while the `ember-soft` ground **cools** away over `dur-cool` with `ease-cool`.
- **Opening a row:** the caret turns over `dur-hover`; the detail fades in and rises 4px over `dur-base` with `ease-out`. Closing is instant. Nothing animates height.
- Reduced motion: the caret does not turn and nothing rises; the fades stay.

## Simple vs Technical
Both are in the specimen. Under `data-view="simple"` the names become plain ("Pages open on any screen"), numbers go, a failure says "Problem" and a running gate "Checking". The open failure is one line ("Two pages don't fit a phone screen. Nothing is lost.") and a "Show technical details" button. Glyphs, the failure and the heat never change.

## Accessibility
Rows that open are `button`s with `aria-expanded`; the detail follows and is `hidden` when closed. Each glyph has a hidden word. Errors keep `file:line` in plain text so they can be selected. Copy has an `aria-label`.

## Writing
Gate names are the machine's: Types, Production build, Pages, Forms. One number per row, with its unit. Failures show counts ("2 errors"), never "Some errors". No detail sentences on the rows.

## Variants

- `k-checklist--flush`: no corners and no ring, a hairline under it: the first block of a column.

## Markup
```html
<section class="k-checklist" aria-label="Build checks">
  <div class="k-checklist__head"><h3 class="k-checklist__title">Checks</h3><span class="k-checklist__count"><span class="k-num">2</span> of <span class="k-num">4</span> passed</span></div>
  <ul class="k-checklist__list">
    <li class="k-checklist__item" data-state="failed">
      <button class="k-checklist__row" aria-expanded="true">
        <span class="k-checklist__glyph" data-tip="Failed"><svg class="k-i"><use href="#ph-x-circle"/></svg><span class="k-sr">Failed</span></span>
        <span class="k-checklist__name">Pages</span>
        <span class="k-checklist__n"><span class="k-num">2</span> errors</span>
        <svg class="k-i k-i--sm k-checklist__caret"><use href="#ph-caret-right"/></svg>
      </button>
      <div class="k-checklist__more">…parts, then <div class="k-checklist__box"><ul class="k-checklist__errs">…</ul>…copy…</div></div>
    </li>
  </ul>
</section>
```
