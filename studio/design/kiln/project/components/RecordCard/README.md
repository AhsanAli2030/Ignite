# RecordCard

A record card shows one kind of thing the app keeps: how many details it holds in Simple, every detail with its type in Technical.

## Anatomy
- A card with a 1px `line` edge, `radius-lg`, padding 8px 12px. The whole card is the button (a stretched button in its header).
- **Name** at weight 500 in `ink`, two lines at most.
- **Count:** "7 details" at 13/18 in `text-muted`, the number in `k-num`. When people see only their own, a `lock-simple` glyph follows, with the rule in its tooltip ("Each patient sees their own").
- **Technical rows** (12/20 mono): key, type, required check. A relation shows its target (`→ patients`), an enum its option count (`enum · 5`). A cut key carries its full name in `data-tip`.

## States
Rest; hover (`surface-hover`, `line-strong` edge); pressed (0.985); focus (2px `focus` ring around the card); new (`ember-soft` tint).

## Layout
`k-recordcards` is a grid: columns of at least 148px in Simple, 320px in Technical, where cards keep their own height.

## Motion
Cards enter with a 4px rise over `dur-base`, **staggered** `dur-stream` apart. Reduced motion: fades only.

## Simple vs Technical
Simple: name and count. Technical adds the table name in mono, the rows under a hairline, and the required check.

## Accessibility
The header is a `<button>`; the rows are a list labelled "Details". The lock and the check carry hidden words.

## Writing
Names are plural and plain (Patients, Appointments). Counts use real units. Keys are snake_case in mono.

## Markup
```html
<article class="k-recordcard">
  <button type="button" class="k-recordcard__head"><span class="k-recordcard__name">Patients</span><span class="k-recordcard__key">patients</span></button>
  <p class="k-recordcard__sub"><span><span class="k-num">7</span> details</span><span class="k-recordcard__own" data-tip="Each patient sees their own">…</span></p>
  <ul class="k-recordcard__fields"><li class="k-recordcard__field"><span class="k-recordcard__fkey">clinic_id</span><span class="k-recordcard__ftype k-recordcard__ftype--rel">→ clinics</span><span class="k-recordcard__req">…</span></li></ul>
</article>
```
