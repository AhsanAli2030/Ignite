# ProjectSwitcher

The project switcher opens from the project name in the top bar: find another project and switch to it, or reach the current project's Usage and Archive without going back to Home. Home is for browsing all of them.

## Anatomy
- **Trigger:** the top bar's `k-topbar__crumb`: the name in `ink` 500 with a caret, 200px at most. Open, it stays `surface-active`.
- **Panel:** a Menu panel, 296px, with a search row on top.
- **Search row:** 40px: a magnifying glass and a borderless input ("Find a project", placeholder `text-muted` on `surface-raised`), a 1px `line` under it that darkens to `line-control` on focus, as the composer does, instead of a ring.
- **Project row:** 32px: a 6px status mark, the name, one status word, a check slot. Marks: ember with its halo while building, `success` when live, a hollow `line-control` ring while drafting. Words: Building, Live, Drafting.
- **Current project:** name `ink` 500, the check. The cursor starts on it.
- **Project actions:** a section label with the current project's name, then Usage and Archive. **New project** last, after a separator.

## States
- **Cursor** (`aria-selected`): `surface-active`, name `ink`, status `text-secondary`. Pointer and arrows share one cursor; it never fades.
- **Searching:** rows that don't match disappear; the cursor goes to the first match.
- **No match:** one line, "No project called “Nightingale”". The cursor rests on New project, so Enter starts one.
- **Long names:** the name, the section label and the trigger end in an ellipsis; a cut name shows its full text as a tooltip (`data-trunc`). The status word never moves.
- Focus stays in the input; rows are chosen with `aria-selected`. Rows have no press scale: choosing one closes the panel.

## Motion
- **Pointer:** origin-aware, as every menu: scale .97 to 1 and fade from the trigger over `dur-press` with `ease-out`; out over `dur-hover`.
- **Keyboard:** no motion. Typing, the cursor and filtering never animate; the trigger's name changes at once.
- **Reduced motion:** the scale goes; the fade stays.

## Simple vs Technical
Keys (⇧⌘U Usage, ⌘N New project) show in Technical and hide in Simple. Everything else is the same.

## Accessibility
- Trigger: `aria-haspopup="dialog"`, `aria-expanded`. Panel: a labelled dialog with a `listbox` of `option` rows; the build wires `aria-activedescendant` from the input (cmdk does this).
- **Keys:** Enter or Space opens with the input focused; typing filters; ↓ ↑ move and wrap; Enter picks; Esc closes and returns focus; Tab closes.
- Status is a mark and a word, never colour alone.

## Writing
- One status word. "New project", "Usage" and "Archive" are the same words used elsewhere.
- The empty line names what was typed. No apology, no advice.

## Markup
```html
<div class="k-switcher-anchor">
  <button class="k-topbar__crumb" data-sw-trigger aria-haspopup="dialog" aria-expanded="false"><span class="k-topbar__name" data-trunc>Harbour Clinics</span>…</button>
  <div class="k-menu k-switcher" role="dialog" aria-label="Switch project">
    <div class="k-switcher__search">…<input placeholder="Find a project" aria-label="Find a project"></div>
    <div class="k-switcher__list" role="listbox">
      <div class="k-switcher__row" role="option" aria-current="true" aria-selected="true"><span class="k-switcher__dot k-switcher__dot--live"></span><span class="k-switcher__name" data-trunc>Harbour Clinics</span><span class="k-switcher__status">Building</span><svg class="k-i k-switcher__check">…</svg></div>
    </div>
    <div class="k-switcher__empty" role="status">No project called “<b data-q></b>”</div>
    <div class="k-menu__sep"></div>
    <div class="k-menu__item" role="option">…<span class="k-menu__label">New project</span></div>
  </div>
</div>
```
