# VersionsPopover

The versions popover lists every build and change Studio has made to the project, newest first, and lets a person go back to the moment before any of them. It opens from the history icon beside the project name, once a first version exists.

## Anatomy
- **Trigger:** `IconButton`, clock-counter-clockwise, tooltip "Versions". Absent while drafting or planning.
- **Panel:** 348px, `surface-raised`, `radius-xl`, `shadow-overlay`, 6px inside. No header: the trigger names it.
- **Row:** 48px, `radius-sm`. A 16px kind icon (pencil: change; cube: build), the title (13px, one line, ellipsis) over the time (12px `text-muted`), and an end slot.
- **End slot:** one of "Live" (`success` with a 6px dot, the current version), "Undone" (`text-muted` with arrow-u-up-left; its title muted too), or the restore icon button.
- **Restore:** `IconButton` xs, arrow-counter-clockwise, tooltip "Restore to before this". It appears on hover or focus of an older row; never on the current version or the first build. It opens the confirm Dialog.
- **Footer:** "All versions" with arrow-up-right after a 1px `line`; opens the Build view's history.

## States
- **Row hover and focus-within:** `surface-active`; the restore button fades in over `dur-hover`. On touch screens it is always visible.
- **Long title:** ends in an ellipsis and shows its full text as a tooltip (`data-trunc`). The end slot never moves.
- **Footer:** `text-secondary`; hover and focus `surface-active` and `ink`.
- Rows are not selectable; there is no checked state.

## Motion
- **Pointer:** origin-aware from the icon: scale .97 to 1 and fade over `dur-press` with `ease-out`; out over `dur-hover`.
- **Keyboard:** no motion.
- New versions appear at the top without moving the rest.
- **Reduced motion:** the scale goes; fades stay.

## Simple vs Technical
Technical adds each version's cost to the time line ("$0.31", proportional figures: it is prose, not a counter). The rest is the same.

## Accessibility
- Trigger: `aria-haspopup="dialog"`, `aria-expanded`. Panel: a labelled dialog with a list.
- Restore is a real button with an `aria-label`, so Tab reaches it in order. Esc closes and returns focus to the icon; tabbing out closes.
- "Live" and "Undone" are a mark and a word, never colour alone.

## Writing
- A title is the change as a short noun phrase ("Clinics page added"). Times are plain ("Today, 10:42", "Mon 3 Nov, 16:48").
- "Restore to before this" is the action's name in the tooltip; the dialog asks it as a question.

## Variants

- `button.k-versions__row`: a row that is itself a button (an inbox's, which opens what it holds) is a plain button that fills the row, with no hover or focus ground (those are for a row that holds a control, such as Restore). Keyboard focus draws a 2px `focus` ring inside the row.

## Markup
```html
<div class="k-versions-anchor">
  <button class="k-iconbtn" data-ver-trigger aria-haspopup="dialog" aria-expanded="false" aria-label="Versions" data-tip="Versions">…</button>
  <div class="k-versions" role="dialog" aria-label="Versions">
    <ul class="k-versions__list">
      <li class="k-versions__row" aria-current="true"><svg class="k-i k-versions__kind">…</svg><div class="k-versions__main"><span class="k-versions__title" data-trunc>Clinics page added</span><span class="k-versions__when">Today, 10:42</span></div><span class="k-versions__status k-versions__status--live">Live</span></li>
      <li class="k-versions__row">…<button class="k-iconbtn k-iconbtn--xs k-versions__restore" aria-label="Restore to before this" data-tip="Restore to before this">…</button></li>
    </ul>
    <button class="k-versions__all"><span>All versions</span>…</button>
  </div>
</div>
```
