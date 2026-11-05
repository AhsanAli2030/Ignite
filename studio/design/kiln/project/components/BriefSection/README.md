# BriefSection

A brief section is one row of the brief: a label on the left and the pieces that answer it on the right, with a hairline between sections.

## Anatomy
- **Label column:** 168px, then `space-6`. A 16px icon in `text-muted` and the label at 14/20, weight 500, `text-secondary`. Long labels wrap.
- **Content column:** `space-5` above and below, `space-3` between its parts (pieces, then a lint note).
- **Hairline:** 1px `line` on top of every section.
- **Contents:**
  - Who uses it: RoleChips. What it keeps: RecordCards. How things move: Lifecycles.
  - Rules, Notifications, Open questions: BriefPieces with a 4px bullet (`k-briefsection__list`).
  - Screens, Reports, Example data: tiles, a title and one line (`k-briefsection__tiles`). The line is cut with an ellipsis and its full text goes in `data-tip`.
  - Look: a direction piece, three swatches, one line of facts.
- **Icons:** `users`, `archive`, `flow-arrow`, `scales`, `app-window`, `bell-simple`, `chart-bar`, `palette`, `table`, `question`.

## States
- **Complete:** pieces at rest. **Partial:** a raw BriefPiece takes the place of what is missing.
- **Live** (`data-live`): an ember `k-live` dot after the label while Studio writes here. The firing piece shows only its ember edge, so there is one dot, not two.
- **Flagged:** a 14px glyph after the label when a LintNote sits inside: `warning-octagon` in `danger`, or `warning` in `warning`, with a hidden word for screen readers.
- **Tiles:** hover `surface-hover` and a `line-strong` edge; pressed 0.985; focus the 2px `focus` ring; new the `ember-soft` tint.
- **Narrow:** below 560px of section width (a container query) the label sits above the content.

## Motion
Tiles enter **staggered** (`dur-stream`, `dur-base`, 4px rise). The live dot and flag appear with no animation.

## Simple vs Technical
Technical adds the rule kind in mono, the screen kind under each tile and the hex beside each swatch. Layout does not change.

## Accessibility
The label is an `h3`. Flag glyphs carry text for screen readers. Tiles and pieces are buttons.

## Writing
Labels name the thing in everyday words: "Who uses it", "What it keeps", "How things move". No description lines.

## Markup
```html
<section class="k-briefsection" data-live>
  <div class="k-briefsection__row">
    <h3 class="k-briefsection__label"><svg class="k-i">…</svg><span>Rules</span><span class="k-live k-briefsection__live"></span></h3>
    <div class="k-briefsection__content"><ul class="k-briefsection__list">…</ul></div>
  </div>
</section>
```
