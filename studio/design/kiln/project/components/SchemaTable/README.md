# SchemaTable

SchemaTable is the Technical view of one table (one kind of thing the app keeps): its columns with type, default and relation, then its indexes, on one grid.

## Anatomy
- **Header** (44px): a table icon, the table name in mono `ink`, the column count (`9 columns`, `text-muted`, `k-num` on the number only), and a Copy icon button (tooltip "Copy for a developer").
- **One table, one grid:** Column, Type, Default, Relation, then an "Indexes" sub-header row and one row per index (name over the first two columns, its columns over the last two). Header and sub-header rows are 32px on `surface-sunken` in `text-secondary`; body rows are 32px with `line` hairlines.
- **Cells:** names mono in `text`; types and defaults mono 12/18 in `text-muted`. An empty default or relation is an empty cell.
- **Optional** columns end their type with a `?` in `text-muted` (tooltip "Optional", hidden word "optional"). The primary key is a 14px `key` icon after the name (tooltip "Primary key").
- **Relation** is a text button: `→ clinics.id` in mono `text-secondary`; it opens that table.
- **Overflow:** fixed layout (Type 128, Default 96, Relation 136, the name takes the rest). Every cell truncates with an ellipsis and carries the full text in `data-tip` while clipped (`appointment_reminder_sent_at`, `appointments_clinic_id_starts_at_idx`). Below 500px the table scrolls sideways inside its frame, so names keep room.

## States
- **Row hover:** `surface-hover` across the row (fine pointers only).
- **Relation:** hover moves it to `ink` with a `line-control` underline; pressed makes the underline `ink`; focus is the 2px `focus` ring at a 2px offset.
- **Just added** (`is-fresh`): an `ember-soft` ground, for the moment after Studio adds a column.
- **Live count:** the count is `aria-live="polite"`.

## Motion
New columns **stagger** in 40ms apart: each row rises 4px and fades in over `dur-enter` with `ease-out` while its `ember-soft` tint **cools** over `dur-highlight` with `ease-cool`. Nothing else animates. Reduced motion: the rise goes, the fade and the cooling stay.

## Simple vs Technical
Technical only. In Simple the same table is a card named for the thing ("Appointments") with example records and "9 details".

## Accessibility
Real `table`, `thead`, `th scope="col"` and a `th scope="colgroup"` for Indexes. Relations are buttons with visible text; Copy has an `aria-label`. Optional and primary key carry hidden words, never only a glyph.

## Writing
Machine names stay machine-shaped (`starts_at`, `clinics.id`); the count beside them is human ("9 columns", never "9 cols"). No captions, no explanations under indexes.

## Variants

- `k-schema__c--num` on a `th` or `td`: a number column, right-aligned so the digits line up.

## Markup
```html
<section class="k-schema" aria-label="appointments table">
  <header class="k-schema__head"><svg class="k-i"><use href="#ph-table"/></svg><h3 class="k-schema__name">appointments</h3>
    <span class="k-schema__meta" aria-live="polite"><span class="k-num">9</span> columns</span>
    <button class="k-iconbtn k-schema__copy" aria-label="Copy for a developer" data-tip="Copy for a developer">…</button></header>
  <div class="k-schema__scroll"><table class="k-schema__table">…
    <tr class="k-schema__row is-arriving" style="--i:0"><td class="k-schema__c-name" data-full="missed_at">missed_at</td>
      <td>timestamptz<span class="k-schema__opt" data-tip="Optional">?<span class="k-sr"> optional</span></span></td><td></td><td></td></tr>
  </table></div>
</section>
```
