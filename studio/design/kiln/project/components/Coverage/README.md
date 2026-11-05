# Coverage

Coverage tells the person how much of the brief Studio can plan from: a number and a bar, with the ten parts one click away.

## Anatomy
- **Trigger** (a 28px ghost button in the panel header): the number (13/18, weight 500, `ink`, `k-num`) and a 120×4 bar. Its tooltip says "Ready to plan at 85%".
- **Bar:** a `surface-active` track with an `ink` fill. The 85% mark is a 2px notch in `canvas` cut through the bar.
- **Popover** (`surface-raised`, `radius-xl`, `shadow-overlay`, 240px wide, 304px in Technical): "Covered" and "5 of 10", then one row per part: a glyph, its name in Simple words, its percent.
- **Glyphs:** `check` in `ink` (complete), `circle-half` (part), `circle-dashed` (nothing yet). Never colour alone.

## States
Trigger: rest; hover (`surface-hover`); pressed (0.97); focus (2px `focus` ring); open (`surface-active`).

## Motion
- The number **ticks** (ease-out count over `dur-enter`); the bar fills with `transform: scaleX()` over `dur-enter`, `ease-out`. Both start as the piece lands.
- The popover grows from its top-right corner: opacity and scale from 0.97, `dur-base` in, `dur-exit` out.
- Nothing animates on first paint. Reduced motion: the number and bar jump; the popover fades.

## Simple vs Technical
Technical adds each part's key in mono. The numbers are the same.

## Accessibility
The trigger is a button with `aria-expanded`; it reads "90% covered". The bar is `aria-hidden`. Esc or a click outside closes the popover and returns focus.

## Writing
Numbers only. Percent signs belong to the number.

## Markup
```html
<div class="k-coverage">
  <button type="button" class="k-coverage__trigger" aria-expanded="false" aria-haspopup="true" data-tip="Ready to plan at 85%">
    <b class="k-coverage__num k-num">90%</b><span class="k-sr"> covered</span>
    <span class="k-coverage__meter" aria-hidden="true" style="--k-v:.9"><span class="k-coverage__track"><i class="k-coverage__fill"></i></span><i class="k-coverage__mark"></i></span>
  </button>
  <div class="k-coverage__pop"><!-- li.k-coverage__row[data-level="full|part|none"] --></div>
</div>
```
