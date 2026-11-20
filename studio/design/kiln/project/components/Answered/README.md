# Answered

An answered question folded to one line: the question, and the answer under it. The interview's open question, and the control that answers it, are the Ask part; this is what stays once the brief is approved and the answers are put away.

## Anatomy
- **The question:** on one line in `text-muted`, truncated, with the full text in the tooltip (`k-answered__q`).
- **The answer:** below it, in `text` (`k-answered__a`).
- **A check** at the start (`k-i--sm`).
- With something to open (the answer, to change it) it is a button; with nothing to open it is plain text.

## Variants
- `k-answered--full` on the `k-answered` line: the question is shown whole, up to two lines, and cut after the second (not after one). For a question that has no short form of its own.
- A fold: several answered lines under one disclosure ("3 answers", `k-msg__done`) that opens to the lines.

## States
- **Hover** (a pointer): `surface-hover`.
- **Pressed:** scales to 0.985 (press feedback). Reduced motion does not scale.
- **Focus:** the 2px `focus` ring at a 2px offset.

## Markup
```html
<button class="k-answered"><svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-check"/></svg><span><span class="k-answered__q" data-tip="When a patient misses an appointment, what should happen?">When a patient misses an appointment, what should happen?</span><span class="k-answered__a">Ask them to rebook</span></span></button>
```
