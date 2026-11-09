# TopBar

The top bar is the workspace's single 44px row: back to projects, the project, the view, and a few icon tools. It is the only chrome in a project; there is no second toolbar and no project header.

## Anatomy
Three grid columns (`1fr auto 1fr`), so the view switcher stays centred whatever the sides hold.
- **Left:** All projects (`IconButton`, caret-left), the project switcher trigger (`k-topbar__crumb`: the name in `ink` 500 with a caret), and, once a version exists, Versions (`IconButton`, clock-counter-clockwise).
- **Centre:** the view `Segmented`: Brief, Plan, Build, App.
- **Right:** Search (magnifying-glass, ⌘K), the Simple / Technical switch (a small `Segmented`, always visible so people who don't code can find it; ⇧⌘T), Layout (columns: a menu that folds and opens the panes, swaps sides with ⌘\ and resets the layout; see Panes) and the avatar (24px, `surface-active`, initials 11px 600).
- `canvas` ground, a 1px `line` under it, 8px side padding (the workspace gutter), 4px between icons, 16px between columns.
- Every icon carries its name, and its key, in a tooltip. The bar has no visible words except the project and the views.

## States
- **Drafting:** Brief selected; Plan, Build and App are `aria-disabled` with a short reason: "Approve the brief first", "Approve the plan first", "Nothing built yet". Never hide a locked view.
- **Planning (live):** Plan carries the ember `k-live` dot, the only heat in the bar, removed the moment the work ends.
- **Live:** every view open, App selected, Versions beside the name.
- **Simple / Technical:** a visible two-item switch, never hidden behind an icon or a menu; the choice is remembered. Switching never animates; content that differs crossfades in place.
- **Project trigger:** hover `surface-hover`, open `surface-active`, pressed scale 0.97 (`dur-press`).
- **Avatar:** hover and open add a 1px `line-control` ring and lift the initials to `ink`; pressed scale 0.94.
- **Focus:** the 2px `focus` ring at a 2px offset.

## Long names
The name stops at 200px and ends in an ellipsis; the bar never reflows and the view switcher never moves. A cut name shows its full text as a tooltip (`data-trunc`: the tooltip is set only when `scrollWidth > clientWidth`). The full name is also in the switcher. Checked at 1440, 1280, 1100 and 960px: nothing collapses, nothing overlaps.

## Motion
- Switching a view or the detail level: none. People do it dozens of times a day.
- Hover is a colour fade over `dur-hover`; press feedback is a small scale (`dur-press`, `ease-out`).
- The avatar menu is origin-aware from the avatar (see Menu); from the keyboard it shows no motion. Its Theme submenu opens to the left, because the menu sits at the right edge.
- Reduced motion: press scaling goes; colour changes stay.

## Simple vs Technical
The bar is the same in both; only the toggle's pressed state differs.

## Accessibility
- A `<header>`. The view switcher is a `role="group"` named "View" of `aria-pressed` buttons; arrow keys move inside it.
- Every icon-only control has an `aria-label` equal to its tooltip. The detail toggle is `aria-pressed`. The avatar is a button named "Account" with `aria-haspopup="menu"` and `aria-expanded`.
- Locked views use `aria-disabled` so the reason can open on hover and focus.

## Writing
- The project name is the person's own. Tooltips are one to three words, no full stop.

## Variants

- `k-topbar--phone`: below 760px the bar is one row that holds. Back, the project and the views stay; the other tools leave the bar (they wait in the account menu) and only the avatar's menu stays on the right.

## Markup
```html
<header class="k-topbar" data-view="simple">
  <div class="k-topbar__left">
    <button class="k-iconbtn" aria-label="All projects" data-tip="All projects">…</button>
    <button class="k-topbar__crumb" aria-haspopup="dialog" aria-expanded="false"><span class="k-topbar__name" data-trunc>Harbour Clinics</span>…</button>
  </div>
  <div class="k-seg" role="group" aria-label="View">…</div>
  <div class="k-topbar__right">
    <button class="k-iconbtn" aria-label="Search" data-tip="Search" data-tip-kbd="⌘K">…</button>
    <div class="k-seg k-seg--sm" role="group" aria-label="Detail"><button class="k-seg__item" aria-pressed="true">Simple</button><button class="k-seg__item">Technical</button></div>
    <div class="k-menu-anchor"><button class="k-iconbtn" aria-label="Layout" data-tip="Layout" aria-haspopup="menu" aria-expanded="false">…</button></div>
    <div class="k-menu-anchor"><button class="k-topbar__avatar" data-menu-trigger aria-haspopup="menu">AR</button><div class="k-menu k-menu--end">…</div></div>
  </div>
</header>
```
