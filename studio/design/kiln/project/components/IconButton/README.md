# IconButton

An icon button is a square, quiet action for toolbars and rows; it always has an `aria-label` and a tooltip that repeats it.

## Variants
- **28px** (`control-sm`) in bars and panel headers, with a 16px icon.
- **24px** (`k-iconbtn--xs`) inside rows and chips, with a 14px icon.

## States
- **Rest:** `text-muted`, no fill.
- **Hover:** `text` on a `surface-hover` fill (`dur-hover`), fine pointers only.
- **Pressed:** scales to 0.94 (press feedback); small targets need a deeper press to be felt.
- **On:** a toggle that stays on (Follow Studio, a pin) uses `aria-pressed="true"`: `surface-active` fill and `ink` icon.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** `text-disabled`, no fill. Use `aria-disabled="true"` with a tooltip that says why ("Nothing to undo").

## Accessibility
`aria-label` and `data-tip` carry the same words. Use an icon button only where the icon is unmistakable (back, search, copy, undo, more); anything else gets a text button.

## Markup
```html
<button class="k-iconbtn" aria-label="Swap sides" data-tip="Swap sides"><svg class="k-i" aria-hidden="true"><use href="#ph-arrows-left-right"/></svg></button>
```
