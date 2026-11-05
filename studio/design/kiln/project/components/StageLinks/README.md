# StageLinks

Stage links are the lines between pieces that refer to each other (an appointment points at a patient): sketched while nothing is made, flowing while either end is being made, solid once both are done.

## Anatomy

One SVG path per relation, laid over the board in the board's own pixels (no `viewBox`). Paths are 1.5px with sharp elbows and run from the piece that refers to the piece it points at, so the dashes flow toward the thing pointed at.

**Routing** comes from the two pieces' boxes, and is redone whenever a piece or the board changes size:

- **Side by side:** out of the near edge at the title line, across to the midpoint, then into the other piece's title line. Title lines stay put as a piece grows.
- **Stacked** (narrow boards): out of the near edge at the title line, 20px out, then straight down into the other piece's top edge.

## States

Set `data-state` on each `.k-stagelinks__path`. Derive it from the two pieces; do not store it.

- **sketched:** dashed `stage-line-strong`, a `3 5` dash.
- **hot:** `ember`, a `4 6` dash, flowing. Hot while *either* end is `firing`.
- **solid:** `stage-line-strong`, no dash, once *both* ends are `fired`.
- A link whose end is stopped or failed goes back to sketched. Nothing is hot unless something is being made.
- Links arriving with the plan (`is-entering`) fade in after the pieces.

## Motion

- **Flow:** `stroke-dashoffset` moves two dash periods (20px) every 900ms (`dur-breathe` × 0.375), linear and seamless. It stops the moment the piece cools.
- **Colour:** the stroke fades between states over `dur-enter`. The dash pattern changes at once.
- **Arrival:** a `dur-enter` fade, 1.5 entrances after the pieces, `dur-stream` apart.
- **Reduced motion:** hot links keep their ember dashes but stop flowing.

## Accessibility

Decorative (`aria-hidden="true"`). The relation is stated by the column in Technical (`patient_id → patients`) and by the records in Simple.

## Writing

Links carry no text.

## Markup

```html
<svg class="k-stagelinks" aria-hidden="true">
  <path class="k-stagelinks__path" data-state="hot" data-a="appointments" data-b="patients" d="M314 28 H293 V68 H272"/>
</svg>
```
