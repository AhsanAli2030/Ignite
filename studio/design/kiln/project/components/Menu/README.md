# Menu

A menu is a short list of actions opened from a button: the project's actions, the account, a row's "more". Use it for three to twelve actions with no search; more than that is the command menu.

## Anatomy
- **Panel:** `surface-raised`, `radius-xl` (12), `shadow-overlay`, 6px inside, 4px below its trigger, 224 to 320px wide. Rows are `radius-sm` (6): 12 minus the 6px inset.
- **Row:** 28px (`control-sm`): a 16px slot (icon or check), the label, and an end slot (keys or a caret). 13px `text`; icons `text-muted`. A long label ends in an ellipsis.
- **Section label:** 12px 500 `text-muted`, sentence case. Only where a group needs a name ("Detail"); never one that repeats the trigger.
- **Separator:** 1px `line`, inset 8px, between groups only.
- **Checked row:** the check sits in the leading slot in `ink`, so labels stay aligned. A radio group closes the menu on pick.
- **Submenu row:** a caret-right at the end. The panel opens 8px beside the row, aligned to its first row; inside a right-aligned menu (`k-menu--end`) it opens to the left.
- **Destructive row:** `danger`, last, after a separator. It opens a Dialog; it never deletes on its own.

## States
- **Highlight:** `surface-active`, label `ink`, icon `text`. Pointer and keys share one highlight (the pointer focuses the row), it never fades, and leaving the panel clears it.
- **Checked:** the check in `ink`. **Submenu open:** the parent row stays highlighted.
- **Disabled:** `text-disabled`, `aria-disabled="true"`, still focusable; the tooltip says why ("Nothing built yet"). Picking it does nothing.
- **Danger highlight:** `danger-soft` fill, text stays `danger`.
- **Focus:** the highlight is the indicator for rows; the trigger keeps the 2px `focus` ring when focus returns to it.
- Forced states for specimens: `.is-hover`, `.is-focus`.

## Motion
- **Opened with the pointer:** origin-aware. Scale .97 to 1 and fade from the trigger's centre (`--k-origin`) over `dur-press` with `ease-out`; it leaves faster, over `dur-hover`. A submenu grows from its parent row.
- **Opened from the keyboard:** no motion, and Esc or Tab closes it instantly.
- Highlight and checks never animate.
- **Reduced motion:** the scale goes; the fade stays.

## Simple vs Technical
Keys (`k-kbds--hint`) show in Technical and hide in Simple; they still work. The panel narrows to fit.

## Accessibility
- Trigger: `aria-haspopup="menu"`, `aria-expanded`. Panel: `role="menu"`; rows are `menuitem`, `menuitemradio` with `aria-checked`, or `aria-haspopup="menu"` with `aria-expanded`.
- **Keys:** Enter, Space or ↓ opens on the first row (↑ on the last); ↓ ↑ wrap; Home, End; a letter jumps to the next row starting with it; → opens a submenu, ← or Esc closes it; Enter picks; Esc closes and returns focus; Tab closes.

## Writing
- One to three words: a verb and its object ("Copy link", "Open app") or a setting ("Theme").
- A destructive row ends in "…" because it asks first.
- A disabled reason is a short phrase, no full stop.

## Variants

- `k-menu__end--mono`: the end slot holds code (a path, an address): JetBrains Mono at 11px.

## Markup
```html
<div class="k-menu-anchor">
  <button class="k-btn k-btn--secondary" data-menu-trigger aria-haspopup="menu" aria-expanded="false"><span class="k-btn__label">Project</span></button>
  <div class="k-menu" role="menu" aria-label="Project">
    <button class="k-menu__item" role="menuitem"><svg class="k-i">…</svg><span class="k-menu__label">Swap sides</span><span class="k-menu__end"><span class="k-kbds k-kbds--hint">…</span></span></button>
    <div class="k-menu__sep" role="separator"></div>
    <button class="k-menu__item k-menu__item--danger" role="menuitem"><svg class="k-i">…</svg><span class="k-menu__label">Delete project…</span></button>
  </div>
</div>
```
