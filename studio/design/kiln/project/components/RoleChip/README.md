# RoleChip

A role chip shows one kind of person who uses the app and what they do there, in one short line.

## Anatomy
- A `surface-sunken` chip, 1px `line` edge, `radius-lg`, padding 8px 12px.
- **Name** at weight 500 in `ink`; wraps to two lines at most.
- **What they do** at 13/18 in `text-muted`, one line. If it is cut, the full text goes in `data-tip`.
- Chips sit in a grid (`k-briefsection__chips`, columns of at least 148px, `space-2` apart). A chip is a button that opens the role.

## States
Rest; hover (`surface-hover`, `line-strong` edge); pressed (0.985, `dur-press`); focus (2px `focus` ring, 2px offset); new (`ember-soft` tint fading over `dur-highlight`).

## Motion
A new chip enters with a 4px rise over `dur-base`, **staggered** `dur-stream` apart, the tint fading behind it. Reduced motion: fades only.

## Simple vs Technical
Technical adds one mono line: the key and the screen they land on (`frontDesk · today`). The name line never changes, so chips keep their rhythm.

## Accessibility
A native `<button>`; its name is its text. The grid is a list.

## Writing
Name the role as the business does. The line starts with a verb, has no full stop, and fits in about 20 characters: "Books and checks in", "Treats patients".

## Markup
```html
<button type="button" class="k-rolechip">
  <span class="k-rolechip__name">Front desk</span>
  <span class="k-rolechip__does">Books and checks in</span>
  <span class="k-rolechip__meta">frontDesk · today</span>
</button>
```
