# CommandMenu

The command menu is ⌘K: one box to run any action, open a view, change a setting or jump to a project from the keyboard. It opens the way Raycast does, instantly.

## Anatomy
- **Backdrop:** `backdrop` over the window, `layer-dialog`. A click closes the menu.
- **Panel:** `surface-raised`, `radius-xl`, `shadow-overlay`, 560px wide (the window minus 32px at most), centred, 96px from the top.
- **Input:** 52px, 16/24 in `ink`, a magnifying glass, placeholder "Type a command or search" in `text-muted`. A 1px `line` under it that darkens to `line-control` on focus.
- **Results:** sentence-case groups (Actions, Views, Project, Projects); 36px rows in a 6px inset, `radius-sm`. A row is a 16px icon (or a status mark for a project), the label, and at the right its keys or one status word. A long label ends in an ellipsis and shows its full text as a tooltip (`data-trunc`); the keys never move. The list scrolls past 344px.
- **No footer.** Arrows, Enter and Esc are what every command menu does; the keys a command has sit on its row.
- **Empty:** one line, "No commands match “invoce”", `text-muted` with the query in `ink`. No icon, no advice.

## States
- **Selected row:** `surface-active`, label `ink`, icon `text`. The pointer moves it on mouse move (not on scroll); arrows move it too. It never fades.
- **Searching:** labels turn `text-muted`; the letters you typed stay `ink`. Fuzzy, in order ("tch" finds "Switch to Technical"); contiguous matches first. Groups with no match go.
- **Running:** Enter or a click closes the menu; a toast-like line confirms in a word or two ("Brief approved"): in from below over `dur-enter` with `ease-drawer`, out over `dur-exit`.
- **Flipping commands** rename after running: "Switch to Technical" becomes "Switch to Simple".
- **Disabled commands** stay in the list in `text-disabled`.

## Motion
- Never animates in or out: it opens hundreds of times a day, so backdrop and panel appear in the same frame.
- Selection, filtering and scrolling never animate.
- Only the confirming line moves; under reduced motion it fades in place.

## Simple vs Technical
The same in both. Keys show in both: this is where people learn them.

## Accessibility
- `role="dialog"` with `aria-modal`; a `listbox` of `option` rows with `aria-selected`; focus stays in the input and the build wires `aria-activedescendant`.
- **Keys:** ⌘K (Ctrl K) opens and closes; typing filters; ↓ ↑ move (↑ stops at the top); Enter runs; Esc closes and returns focus; Tab is held inside.

## Writing
- Commands are a verb and an object, sentence case, no full stop. Project rows are the name.
- The empty line names the query. The confirmation is a word or two.

## Markup
```html
<div class="k-cmdk__scrim"></div>
<div class="k-cmdk" role="dialog" aria-modal="true" aria-label="Command menu">
  <div class="k-cmdk__input"><svg class="k-i">…</svg><input placeholder="Type a command or search" aria-label="Type a command or search"></div>
  <ul class="k-cmdk__list" role="listbox">
    <li class="k-cmdk__group" role="presentation">Actions</li>
    <li class="k-cmdk__row" role="option" aria-selected="true"><svg class="k-i">…</svg><span class="k-cmdk__label" data-trunc>Approve the brief</span><span class="k-cmdk__end"><span class="k-kbds">…</span></span></li>
  </ul>
  <div class="k-cmdk__empty" role="status" hidden>No commands match “<b></b>”</div>
</div>
```
