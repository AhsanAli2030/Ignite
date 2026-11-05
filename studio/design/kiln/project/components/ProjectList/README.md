# ProjectList

The project list is Home below the composer: what is in progress sits on the bench, larger, with the one thing to do next; what is live sits on the shelf, smaller; archived projects wait behind one quiet button. A person sees at a glance what needs them and gets back to it in one click.

## Anatomy
- **Two groups**, `space-12` apart, each a header (`k-plist__head`: the title in `subheading` 13/18 at 600, `ink`, and its count in `text-muted`, `k-num`) `space-3` above its tiles.
- **In progress** (`k-plist__bench`): ProjectTiles on a five-column grid, 16px apart. The **lead** (`k-plist__lead`) spans two columns: the project being built, or else the newest. Each tile takes two rows of the bench through `subgrid`, so every miniature and every line of words lines up across the row; the lead's miniature is as tall as the ones beside it.
- **Live** (`k-plist__shelf`): small ProjectTiles on the same five columns, 20px between rows.
- **Archived:** a `k-btn--ghost k-btn--sm` at the right of the Live header, "Archived" with its count and a caret, `aria-expanded`. It shows the archived projects as ProjectRows under the shelf (`k-plist__archived`); the caret turns over.
- Sorted by last change, newest first, inside each group; the lead goes first.

## Groups
- **In progress** is everything not live and not archived: drafting, ready, planning, plan ready, plan needs a fix, building, needs a fix.
- **Live** is projects whose build passed; a sleeping preview is still live.
- **Archived** stays out of both.

## Width
Container queries on the list:
- **960px and wider:** five columns; the lead spans two.
- **Under 960px:** three columns; the lead spans the row with its miniature at 21:9; the shelf has four columns.
- **Under 560px:** one column of tiles at 16:10; the shelf has two.

## States
- **Nothing in progress:** the group is not rendered.
- **Nothing live:** the Live header, then one line in `text-muted`: "Nothing live yet".
- **No projects at all** is not a list state: Home shows the first visit (HomeStart with its ideas).
- Opening Archived does not animate; it is a reveal people use often.

## Motion
The tiles arrive with the page, staggered (see ProjectTile). Nothing else moves; filtering and opening Archived never animate.

## Accessibility
- Each group is a `<section>` named by its header; the tiles are a `<ul>`.
- The Archived button's name includes the count ("Archived 1") and it says whether it is open (`aria-expanded`, `aria-controls`).

## Writing
- The headers are plain: In progress, Live. No helper text.
- One short line when a group is empty.

## Markup
```html
<div class="k-plist">
  <section class="k-plist__group" aria-labelledby="bench">
    <header class="k-plist__head"><h2 class="k-plist__title" id="bench">In progress<span class="k-plist__n k-num">4</span></h2></header>
    <ul class="k-plist__bench"><li class="k-plist__lead"><!-- ProjectTile --></li><li>…</li></ul>
  </section>
  <section class="k-plist__group" aria-labelledby="shelf">
    <header class="k-plist__head"><h2 class="k-plist__title" id="shelf">Live<span class="k-plist__n k-num">2</span></h2>
      <button class="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded="false" aria-controls="archived"><span class="k-btn__label">Archived<span class="k-plist__n k-num">1</span></span><svg class="k-i k-i--sm">…</svg></button></header>
    <ul class="k-plist__shelf"><li><!-- ProjectTile k-ptile--sm --></li></ul>
    <ul class="k-prows k-plist__archived" id="archived" hidden><!-- ProjectRow --></ul>
  </section>
</div>
```
