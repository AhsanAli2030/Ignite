# TextField

A text field takes a short value that someone types, with its label above it and a hint or an error below.

## Anatomy
- **Label** above, 13/18 at 500 in `text-secondary`, 6px from the input. Every field has one; a placeholder is never the label.
- **Input:** 32px (`control-md`), `radius-md`, 14/20 text, 10px inset.
- **Hint** under the input, 12/16 in `text-muted`, linked with `aria-describedby`. Only when it changes what someone types.

## States
- **Rest:** `surface` fill with a `line-strong` edge.
- **Hover:** the edge darkens to `line-control` (`dur-hover`).
- **Focus:** the edge turns `focus` and gains a 1px ring.
- **Error:** the edge turns `danger` and the error replaces the hint, with a warning glyph. One sentence that says how to fix it. Check once typing pauses, never on every keystroke.
- **Disabled:** `surface-sunken`, `text-disabled`, and the reason in a tooltip on the field.

## Variants
- **Search** puts a 14px icon inside on the left and its shortcut on the right.
- **Mono** (`k-input--mono`) for keys and machine names.
- **Multi-line** (`textarea.k-input`) starts at 76px and resizes vertically.
- `k-input--trail`: room at the end for a control in `k-input-end` (a show or hide button in a password field): 36px of right padding.


## Behaviour
Clean as people type where the format is known: web addresses to lowercase and dashes, keys to UPPER_SNAKE.

## Accessibility
A real `<label for>`; hints and errors linked with `aria-describedby`; errors set `aria-invalid="true"`.

## Writing
Labels are nouns ("Web address"). Hints and errors are one short line with no full stop.

## Markup
```html
<div class="k-field">
  <label class="k-field__label" for="addr">Web address</label>
  <input class="k-input" id="addr" value="harbour-clinics" aria-describedby="addr-h">
  <span class="k-field__hint" id="addr-h">Lowercase letters, numbers and dashes</span>
</div>
```
