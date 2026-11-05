# ChangeCard

The record of one change made to a live app after the person asked for it: a title, the pages it touched, and what can be done with it. It also carries the "needs new data" hand-off, when a request cannot be done without changing what the app keeps.

## Anatomy
- **Title** 14/20 at 500 in `ink`: a name for the change ("Book appointment at the top of Today"), not the person's sentence. It wraps.
- **Badge**, right of the title, 12/16 at 500, a glyph and a word: Applying (ember spinner, `ember-text`), Live (`success`), Undone (muted), Didn't work (`danger`), Needs new data (muted).
- **Page chips** `k-change__page`: 24px, `surface-sunken`, `line` edge, `radius-sm`, opening the page. Technical adds the path in mono. Names truncate with an ellipsis inside the column; the tooltip holds the full name.
- **Footer** above a 1px `line` rule: Compare, Undo on the latest change or Restore on an older one (`data-latest="false"`), and the time on the right ("2m ago") in `text-muted`. Change number, duration and cost live in the time's tooltip ("Change 14 · 38s · $0.31"): they matter now and then, not on every glance.
- **One sentence** `k-change__say` 13/18 `text-secondary`, only where the badge is not enough: failed ("Nothing changed in the app.") and needs new data ("Patients don't keep an insurer yet.").
- **Needs new data** (`data-state="data"`): the title names the ask, and **Open the plan** opens the Plan view with the ask in the composer. Technical adds the data change in mono (`+ patients.insurer · text, optional`).

## States
Set with `data-state`, plus `data-latest`.
- **applying:** a breathing ember edge and glow (`shadow-heat`); the badge reads "Applying 0:12" with a running timer (`k-num`, `text-muted`); the page being changed carries an ember `k-live` dot in place of its glyph. The footer is folded away: there is nothing to do with a change until it lands.
- **applied:** a solid `line` edge and the actions. Just after applying (`data-fresh`) the heat flares once and cools.
- **undone:** transparent ground, title and chips in `text-muted`, only Compare stays.
- **stopped:** the person stopped it before it landed. Like undone, with the badge "Stopped" (`stop`); no actions, because nothing changed.
- **failed:** `danger-soft` ground, the one sentence, and Try again.
- Chips and buttons: hover, pressed and focus as in Button (`.is-hover`, `.is-active`, `.is-focus`).

## Motion
- **Breathe:** while applying, the glow runs 40% to 100% over `dur-breathe`, `ease-in-out`.
- **Cool:** on finishing, the glow flares to 100% and fades over `dur-cool` with `ease-cool`.
- **Crossfade:** badge words swap in place with a 2px blur over `dur-base`; the title colour fades.
- **Layout animation:** when the change lands, the footer unfolds (`grid-template-rows` 0fr to 1fr) with a fade over `dur-base`, `ease-out`.
- **Card arriving** (`k-change--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- Press feedback 0.97 on chips and buttons.
- Reduced motion: the glow stays lit without breathing, the card fades without rising, nothing flares.

## Simple vs Technical
Technical adds the page paths on the chips and the data change on the needs-new-data card. The time's tooltip is the same in both.

## Accessibility
- `role="group"` with `aria-labelledby` on the title; the badge sits in an `aria-live="polite"` region so "Live" or "Didn't work" is announced.
- Chips are buttons whose tooltip says where they go. The time is focusable (`tabindex="0"`) so its tooltip opens from the keyboard.
- Every status has a glyph and a word.

## Writing
- The title names the change as a thing ("Clinic name in every page header"), not "Updated the header".
- A failure says the app did not change. No apology.
- Only the latest change has Undo; an older one has Restore, whose tooltip says later changes stay in the history.

## Markup
```html
<div class="k-change" data-state="applied" data-latest="true" role="group">
  <div class="k-change__body">
    <div class="k-change__head"><p class="k-change__title">Book appointment at the top of Today</p><span class="k-change__badge">…badges…</span></div>
    <div class="k-change__pages"><button class="k-change__page" data-tip="Open Today">…file glyph…<span class="k-change__name">Today<span class="k-change__path">/today</span></span></button></div>
  </div>
  <div class="k-change__foot"><div class="k-change__clip">
    <div class="k-change__acts">…Compare, Undo, Restore…<span class="k-change__meta" tabindex="0" data-tip="Change 14 · 38s · $0.31">2m ago</span></div>
  </div></div>
</div>
```
