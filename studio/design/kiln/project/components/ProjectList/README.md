# ProjectList

The project list is the second half of Home: every project a person has, newest change first, with four filters, so they can get back to what they were doing.

## Anatomy
- **Header:** the title `Projects` (`subheading`, `ink`) and a small segmented control: All, In progress, Live, Archived, each with its count in `text-muted` (`k-num`).
- **Rows:** ProjectRow, in one `surface` panel with a `line` edge and `radius-xl`, divided by hairlines.
- **Empty states:** the same panel, centred: a 24px icon in `text-muted`, one short line (`body` at 500, `text`), and one `k-btn--secondary k-btn--sm`. Nothing else.

## Filters
- **All** is every project that is not archived, so its count equals In progress plus Live.
- **In progress** is everything not yet live and not archived: drafting, ready, planning, plan ready, plan needs a fix, building, needs a fix.
- **Live** is projects whose build passed. A project with a sleeping preview is still live.
- **Archived** is archived projects, which stay out of the other three.
- Sorted by last change, newest first, whatever the filter. The choice lasts for the session; a reload goes back to All.

## States
- **Filtering never animates.** People flip filters many times a day; the rows change at once.
- **Every project is archived** (All is empty): "Nothing active" and `Show archived`.
- **A filter with no results:** "Nothing in progress", "Nothing live yet" or "Nothing archived", each with `Show all`.
- **The first visit** (no projects at all) is not a list state: HomeStart shows the composer and Cinder, and this component is not rendered.

## Motion
None of its own. The segmented control and rows keep their batch-1 and ProjectRow motion: colour fades on hover, press feedback.

## Accessibility
- The filters are a `role="group"` of toggle buttons (`aria-pressed`); arrows move inside the group. The list is a `<ul>`; hide filtered items with `hidden` so the divider rule and screen readers both follow.
- The count is part of each button's name ("In progress 5").
- An empty state is a heading and a button; focus moves to the selected filter if the button that was pressed disappears.

## Writing
- One line that says what is missing, then the way out. No explanation of how archiving works.
- "Show archived" and "Show all" use the filters' own words.

## Markup
```html
<section class="k-plist">
  <header class="k-plist__head">
    <h2 class="k-plist__title">Projects</h2>
    <div class="k-seg" role="group" aria-label="Show">
      <button class="k-seg__item" aria-pressed="true">All<span class="k-plist__n k-num">7</span></button>
      <button class="k-seg__item" aria-pressed="false">In progress<span class="k-plist__n k-num">5</span></button>
      …
    </div>
  </header>
  <ul class="k-prows">…</ul>
  <div class="k-plist__empty" hidden>
    <svg class="k-i k-i--lg">…</svg><h3 class="k-plist__empty-title">Nothing live yet</h3>
    <button class="k-btn k-btn--secondary k-btn--sm"><span class="k-btn__label">Show all</span></button>
  </div>
</section>
```
