# Checkbox

Checkboxes pick any number of options and radios pick exactly one; both are real `<input>` elements, styled.

## States
- **Off:** a 1.5px `line-control` edge on `surface` (3:1, because the edge is the only cue).
- **On:** a `primary` fill with an `on-primary` mark.
- **Mixed** (`indeterminate`): a bar, for "some of these".
- **Pressed:** the box scales to 0.9.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** `surface-sunken` with a `line` edge; checked becomes `surface-active` with a `text-disabled` mark.

## Motion
The tick draws in from the left over `dur-base` (a clip-path reveal); the radio dot grows from half size. Reduced motion shows the tick at once.

## In a row
The label sits to the right and the whole row is the target. A hint under the label only when it changes the choice ("About 20 of each").

## When to use which
Checkboxes apply on Save; for a setting that applies at once, use a Switch. Radios in rows for two to five exclusive options; for answers a person compares, the tiles of an Ask.

## Accessibility
Real inputs inside a `<label>`; radios share a `name` inside `role="radiogroup"` with an `aria-label`.

## Markup
```html
<label class="k-check-row"><input type="checkbox" class="k-checkbox" checked>Remind patients the day before</label>
```
