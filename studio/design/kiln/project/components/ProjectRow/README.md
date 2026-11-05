# ProjectRow

A project row is one project as a dense list line: the whole row is a link that opens the project's workspace. Home draws its projects as ProjectTiles; it lists archived projects as rows, behind the Archived button, and narrow lists elsewhere (a project picker) use the row too.

## Anatomy
Four columns, 16px apart, on a 64px row (12px padding above and below a 40px thumbnail):
1. **Name and line.** The name is `heading` size in `ink`; a site carries a 14px `globe` after it (`text-muted`, tooltip and accessible name "Website"); an app carries nothing, because an app is the default. Under it, one line of `body-sm` in `text-muted`.
2. **Status** (148px): a StatusBadge. A building project shows the heat here, the live dot with `Building · 2m`.
3. **When it last changed** (80px, right-aligned): `6m ago`, `caption` in `text-muted`; its tooltip gives the exact time ("Edited 5 Nov at 13:54"). Figures take `k-num`. After a week it becomes a date (`12 Oct`).
4. **Thumbnail** (64 by 40, `radius-sm`): a drawn sketch of the app in its own accent colour, never a pretend screenshot, and no text in it. It appears only when there is something to show:
   - an app or a site that has been built (live, needs a fix, archived): the drawn app or site;
   - while planning, with a plan ready, or building: the stage in miniature on `stage`, with raw dashed outlines, finished pieces, and one piece with an `ember` edge for the piece being made;
   - while drafting: nothing. The column stays so statuses line up.

## Long text
The name and the line each stay on one line and truncate with an ellipsis. Whenever one is cut, it carries its full text as a tooltip (`data-tip`, set when `scrollWidth > clientWidth` and re-checked when the list resizes). A long status word truncates the same way inside its column, so status, time and thumbnail never touch.

## States
- **Rest:** transparent on the list's `surface`; rows are divided by a `line` hairline.
- **Hover** (fine pointers only): `surface-hover`, over `dur-hover`. Also forced with `.is-hover`.
- **Pressed:** scales to 0.985 over `dur-press` with `ease-out`, the wide-option press. Forced with `.is-active`.
- **Focus:** the 2px `focus` outline. The row is flush in a clipped panel, so the ring is drawn inside it (offset -2px). Forced with `.is-focus`.
- **Building:** the heat, only in the badge (live dot, `ember-text`) and the stage thumbnail's one ember piece. Several rows may build at once; each shows its own dot. Cinder never appears in a row.
- **Needs a fix:** the thumbnail keeps the last good version.
- **Archived:** the name steps down to `text-secondary`, the thumbnail goes grey at 55% and the badge is muted. Quiet, not hidden, and every colour still passes contrast.

## Width
Container queries on the list, not the screen:
- **Under 680px:** the thumbnail goes; name, status and time keep their columns.
- **Under 560px:** the status and the time drop under the name.

## Motion
- **Press feedback** (0.985, `dur-press`, `ease-out`) and a colour fade on hover (`dur-hover`). Nothing else moves.
- A row whose status changes (Building to Live) crossfades its badge with a 2px blur (see StatusBadge). The rest of the row does not animate.
- Nothing animates on first paint, and rows do not slide when the list is filtered.

## Simple vs Technical
Identical, except the badge's tooltip: in Technical it gives the raw API status.

## Accessibility
- The row is an `<a>` inside a `<li>`; its name, line, status and time read as one link. The thumbnail is `aria-hidden`; the globe is `role="img"` named "Website".
- Keys: Tab moves between rows, ↵ opens. Archive and other actions live in the project menu inside the workspace, not on the row.

## Writing
- The name is the project's own. The line is one sentence from the brief, no full stop.
- Times are relative and short: `2h ago`, `3d ago`, then a date.

## Markup
```html
<ul class="k-prows">
  <li class="k-prows__item">
    <a class="k-prow" href="/p/atelier-tejo" style="--k-accent:#A4462A">
      <span class="k-prow__main">
        <span class="k-prow__title"><span class="k-prow__name">Atelier Tejo</span><span class="k-prow__kind" role="img" aria-label="Website" data-tip="Website"><svg class="k-i k-i--sm">…</svg></span></span>
        <span class="k-prow__line">Architecture studio in Lisbon: quiet, light-filled homes</span>
      </span>
      <span class="k-prow__status"><!-- StatusBadge --></span>
      <span class="k-prow__when" data-tip="Edited 4 Nov at 16:20"><span class="k-num">1d</span> ago</span>
      <span class="k-prow__thumb" aria-hidden="true"><svg viewBox="0 0 64 40">…</svg></span>
    </a>
  </li>
</ul>
```
