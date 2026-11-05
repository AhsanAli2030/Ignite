# Icon

Kiln's icons are Phosphor in its Light weight: thin, filled outlines on a 256 grid that stay crisp at 16px and take the colour of their text.

## Use
`<svg class="k-i" aria-hidden="true"><use href="#ph-NAME"/></svg>`, or `Kiln.icon('NAME')` in script. Kiln's runtime adds the sprite of all 161 icons to the page.

## Sizes
16px (`k-i`) beside 14px text, 14px (`k-i--sm`) beside 12–13px text, 24px (`k-i--lg`) in empty states. Never between.

## Colour
Always `currentColor`, usually `text-muted` beside a label. Icons never get their own colours, except a status glyph beside its status word.

## Accessibility
Icons are decorative (`aria-hidden="true"`); the control around them carries the label.

## Never
Emoji, mixing sets, or icons that stand for AI (sparkles, wands, robots). Studio is shown by what it does, and by Cinder.

## Adding one
Take the Light weight from Phosphor (`@phosphor-icons/core`, `assets/light/<name>-light.svg`), drop its 256×256 transparent rect, and add it to the sprite in `bundle.js`.
