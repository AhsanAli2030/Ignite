# Lifecycle

A lifecycle shows how one kind of thing moves, such as an appointment going from Booked to Checked in to Seen, as small boxes joined by arrows.

## Anatomy
- **States:** outlined boxes (28px, `radius-md`, 1px `line-strong` edge), each followed by a 14px `text-subtle` arrow. A long label is cut with an ellipsis.
- **Final states** are filled with `surface-active` and carry a hidden "(final)".
- **Branches:** a row under the flow: `arrow-bend-down-right`, "From Booked", then the states it can go to.
- **Title:** the record's name at 13/18, when a section holds more than one lifecycle.
- **Moves** (Technical): under a hairline, one row per move: key in mono, path, who, and an optional guard line ("Needs a treatment note").

## Wrapping
The flow wraps like text; each arrow stays with the state before it. Below 400px of its own width the three parts of a move stack.

## States
Rest; new (the `ember-soft` tint on a state). States are not buttons: people change a lifecycle by telling Studio.

## Motion
When Studio draws a lifecycle the states enter **staggered** (`dur-stream`, `dur-base`, 4px rise) in reading order. Reduced motion: fades only.

## Simple vs Technical
Simple: labels only. Technical adds each state's key in mono and the moves.

## Accessibility
The flow is an ordered list labelled "States"; moves are a list. Final is said in words, not only by the fill.

## Writing
State labels are short, in the business's words. Move keys are snake_case verbs. Guards are fragments, no full stop.

## Markup
```html
<div class="k-lifecycle">
  <ol class="k-lifecycle__flow"><li class="k-lifecycle__step"><span class="k-lifecycle__state"><span class="k-lifecycle__label">Booked</span></span><svg class="k-i k-i--sm k-lifecycle__arrow">…</svg></li>…</ol>
  <div class="k-lifecycle__branch"><svg class="k-i k-i--sm">…</svg><span>From Booked</span><span class="k-lifecycle__state k-lifecycle__state--final">…</span></div>
</div>
```
