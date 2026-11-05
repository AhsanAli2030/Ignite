# Switch

A switch turns one setting on or off, and the change applies at once.

## States
- **Off:** a 1.5px `line-control` outline with a thumb in the same colour.
- **On:** a `primary` track with an `on-primary` thumb. No colour for on: it stays in the neutrals, so green keeps meaning "passed".
- **Pressed:** the thumb stretches 3px toward its travel, so it feels like it gives.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** a `line` outline and a `text-disabled` thumb; on becomes `surface-active`.

## Motion
The thumb slides 12px over `dur-base` with `ease-in-out`; the track colour crossfades with it. Reduced motion keeps it: it is a state change, not decoration.

## In a row
The label sits to the right and the whole row is the target. A hint under the label only when the name alone doesn't say what changes ("Show the page I'm changing").

## Accessibility
`role="switch"` with `aria-checked`. Applies immediately; confirm with a small toast when the effect isn't visible on screen. If the change needs Save, use a checkbox.

## Markup
```html
<label class="k-check-row"><button class="k-switch" role="switch" aria-checked="false"></button>Dark preview</label>
```
