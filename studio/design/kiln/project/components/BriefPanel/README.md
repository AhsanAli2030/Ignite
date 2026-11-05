# BriefPanel

The brief panel is the right-hand side of the workspace while Studio interviews someone: the brief fills in live as they answer, and they can click any piece to change it.

## Anatomy
- **Header** (`topbar-height`, a `line` hairline under it): the version in `text-muted` on the left, Coverage on the right. The word "Brief" is a hidden `h2`, because the top bar's Brief tab already says it.
- **Intro:** the project name in `display` (32/38) and its one line as a lede (16/24, `text-muted`). Both are pieces you can click. 760px wide at most.
- **Sections:** ten BriefSections in this order: Who uses it, What it keeps, How things move, Rules, Screens, Notifications, Reports, Look, Example data, Open questions. 920px wide at most.
- **Surface:** `surface`, a 1px `line` edge, `radius-2xl`. The body scrolls; the header stays. Padding is `space-10` above and `space-12` at the sides; under 640px of panel width it drops to `space-6` / `space-5`, and under 560px of section width each label sits above its content.

## States
- **Drafting:** pieces raw, asking, writing and written as the interview goes (see BriefPiece). Coverage ticks as each one lands.
- **Lint:** a LintNote sits under the content it concerns; the section label carries the same glyph.
- **Approved:** the header reads "Version 2 · approved". Every piece stays editable; a change makes a new version.
- **Empty and rebuilding:** keep the last good brief on screen. Raw pieces are the empty state; there are no skeletons.

## Motion
- The panel never animates in.
- **Orchestration** per answer: the piece fires (ember edge), the slot fades out over `dur-exit`, the content enters (`dur-base`, 4px rise), the tint fades over `dur-highlight`, Coverage ticks. Tiles arrive **staggered** `dur-stream` apart.
- **Crossfade** with a 2px blur over 200ms between Simple and Technical. The header never moves.

## Simple vs Technical
Same sections, same order. Technical adds keys, types, kinds, moves and hex values.

## Accessibility
- The project name is the `h1`, the hidden "Brief" the `h2`, section labels `h3`s.
- Every piece is a real button named "Edit rule: …". Coverage opens on Enter or Space and closes on Esc.
- New content is announced once with `aria-live="polite"` on the section content.

## Writing
The brief is the content: no helper lines, no instructions. Sentence case. Pieces are short strings without a full stop. Nothing says "AI".

## Markup
```html
<div class="k-briefpanel">
  <header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 2</span><!-- Coverage --></header>
  <div class="k-briefpanel__body">
    <div class="k-briefpanel__intro"><h1 class="k-briefpanel__name"><!-- BriefPiece --></h1><div class="k-briefpanel__lede"><!-- BriefPiece --></div></div>
    <!-- BriefSection × 10 -->
  </div>
</div>
```
