import os
ROOT = os.path.join(os.path.dirname(__file__), 'project', 'components')

def I(name, cls=''):
    return f'<svg class="k-i{(" " + cls) if cls else ""}" aria-hidden="true"><use href="#ph-{name}"/></svg>'

def write(comp, preview, readme):
    d = os.path.join(ROOT, comp); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'preview.html'), 'w').write(preview.strip() + '\n')
    open(os.path.join(d, 'README.md'), 'w').write(readme.strip() + '\n')

def spec(marker, body, script='', stack=False):
    cls = 'k-spec k-spec--stack' if stack else 'k-spec'
    return f'''{marker}
<div class="{cls}">
  <section data-theme="dark">
    <div class="k-spec__theme">Dark</div>
{body}
  </section>
</div>
<script>
Kiln.spec();
{script}
</script>'''

def kb(*keys, hint=True):
    c = 'k-kbds k-kbds--hint' if hint else 'k-kbds'
    return f'<span class="{c}">' + ''.join(f'<span class="k-kbd">{k}</span>' for k in keys) + '</span>'

# ------------------------------------------------------------------ shared script: a cut name shows its full text as a tooltip
TRUNC_JS = r'''
document.addEventListener('pointerover', function (e) {   // capture: runs before the tooltip runtime reads data-tip
  var t = e.target.closest && e.target.closest('[data-trunc]'); if (!t) return;
  if (t.scrollWidth > t.clientWidth) t.setAttribute('data-tip', t.textContent.trim()); else t.removeAttribute('data-tip');
}, true);'''

# ------------------------------------------------------------------ shared script: the menu behaviour
MENU_JS = r'''
var KEYS = false;
document.addEventListener('keydown', function () { KEYS = true; }, true);
document.addEventListener('pointerdown', function () { KEYS = false; }, true);
function all(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function ran(el, text) { if (!el) return; el.innerHTML = Kiln.icon('check', 'k-i--sm') + text; clearTimeout(el._t); el._t = setTimeout(function () { el.innerHTML = ''; }, 2600); }
function isOpen(a) { return !!a.querySelector(':scope > .k-menu[data-open]'); }
function panelOf(a) { return a.querySelector(':scope > .k-menu'); }
function trigOf(a) { return a.querySelector(':scope > [data-menu-trigger]'); }
function itemsOf(p) { return all('.k-menu__item', p).filter(function (i) { return i.closest('.k-menu') === p && i.offsetParent; }); }
function setOrigin(a) {
  var p = panelOf(a), t = trigOf(a); if (!t) return;
  var x = t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft;
  p.style.setProperty('--k-origin', Math.max(12, Math.min(p.offsetWidth - 12, x)) + 'px 0');
}
function closeSubs(p, keep) {
  all('.k-menu__sub', p).forEach(function (w) {
    var s = w.querySelector(':scope > .k-menu'), b = w.querySelector(':scope > .k-menu__item');
    if (s !== keep) { s.removeAttribute('data-open'); b.setAttribute('aria-expanded', 'false'); }
  });
}
function openSub(b, instant, focus) {
  var s = b.parentNode.querySelector(':scope > .k-menu'); closeSubs(b.closest('.k-menu'), s);
  if (instant) s.setAttribute('data-instant', ''); else s.removeAttribute('data-instant');
  s.setAttribute('data-open', ''); b.setAttribute('aria-expanded', 'true');
  if (focus) itemsOf(s)[0].focus({ preventScroll: true });
}
function openMenu(a, instant, which) {
  var p = panelOf(a); a.dataset.touched = 1; setOrigin(a);
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  p.setAttribute('data-open', ''); trigOf(a).setAttribute('aria-expanded', 'true');
  if (which) { var l = itemsOf(p); (which === 'last' ? l[l.length - 1] : l[0]).focus({ preventScroll: true }); }
}
function closeMenu(a, instant, ret) {
  var p = panelOf(a); a.dataset.touched = 1;
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  closeSubs(p); p.removeAttribute('data-open'); trigOf(a).setAttribute('aria-expanded', 'false');
  if (ret) trigOf(a).focus();
}
var buf = '', bt = 0;
function typeahead(p, cur, ch) {
  clearTimeout(bt); bt = setTimeout(function () { buf = ''; }, 600); buf += ch.toLowerCase();
  if (buf.length > 1 && buf.split('').every(function (c) { return c === buf[0]; })) buf = buf[0];   // the same key again cycles through rows starting with it
  var l = itemsOf(p), n = l.length, start = Math.max(0, l.indexOf(cur)) + (buf.length === 1 && cur ? 1 : 0);
  for (var k = 0; k < n; k++) {
    var it = l[(start + k) % n], lab = it.querySelector('.k-menu__label');
    if (lab && lab.textContent.trim().toLowerCase().indexOf(buf) === 0) { it.focus({ preventScroll: true }); return; }
  }
}
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-menu-trigger]');
  if (t && t.parentNode.classList.contains('k-menu-anchor')) {
    var a = t.parentNode, kbd = e.detail === 0;
    if (isOpen(a)) closeMenu(a, kbd); else openMenu(a, kbd, kbd ? 'first' : null);
    return;
  }
  var it = e.target.closest('.k-menu__item'); if (!it) return;
  var a = it.closest('.k-menu-anchor'); if (!a || it.getAttribute('aria-disabled') === 'true') return;
  if (it.getAttribute('aria-haspopup')) { openSub(it, e.detail === 0, e.detail === 0); return; }
  var lab = it.querySelector('.k-menu__label').textContent;
  if (it.getAttribute('role') === 'menuitemradio') {
    all('[role="menuitemradio"][data-group="' + it.dataset.group + '"]', it.closest('.k-menu')).forEach(function (r) { r.setAttribute('aria-checked', String(r === it)); });
  }
  closeMenu(a, e.detail === 0, true); ran(a.querySelector('.k-menu__ran'), (it.dataset.ran || lab));
});
document.addEventListener('keydown', function (e) {
  var a = e.target.closest && e.target.closest('.k-menu-anchor'); if (!a) return;
  var t = e.target.closest('[data-menu-trigger]'), p = e.target.closest('.k-menu'), it = e.target.closest('.k-menu__item'), main = panelOf(a);
  if (t && t.parentNode === a) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (isOpen(a)) { var l = itemsOf(main); (e.key === 'ArrowUp' ? l[l.length - 1] : l[0]).focus({ preventScroll: true }); }
      else openMenu(a, true, e.key === 'ArrowUp' ? 'last' : 'first');
    } else if (e.key === 'Escape' && isOpen(a)) { e.preventDefault(); closeMenu(a, true, false); }
    return;
  }
  if (!p) return;
  var l = itemsOf(p), i = l.indexOf(it), f = function (x) { x.focus({ preventScroll: true }); };
  if (e.key === 'ArrowDown') { e.preventDefault(); f(l[(i + 1) % l.length]); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); f(l[i <= 0 ? l.length - 1 : i - 1]); }
  else if (e.key === 'Home') { e.preventDefault(); f(l[0]); }
  else if (e.key === 'End') { e.preventDefault(); f(l[l.length - 1]); }
  else if (e.key === 'ArrowRight' && it && it.getAttribute('aria-haspopup')) { e.preventDefault(); openSub(it, true, true); }
  else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && p !== main) { e.preventDefault(); var w = p.parentNode; closeSubs(main); f(w.querySelector(':scope > .k-menu__item')); }
  else if (e.key === 'Escape') { e.preventDefault(); closeMenu(a, true, true); }
  else if (e.key === 'Tab') closeMenu(a, true, false);
  else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey) typeahead(p, it, e.key);
});
document.addEventListener('mouseover', function (e) {
  var it = e.target.closest('.k-menu__item'); if (!it || !it.closest('.k-menu-anchor')) return;
  var p = it.closest('.k-menu'); if (!p.hasAttribute('data-open')) return;
  if (document.activeElement !== it) it.focus({ preventScroll: true });
  if (it.getAttribute('aria-haspopup')) openSub(it, false, false); else if (!p.parentNode.classList.contains('k-menu__sub')) closeSubs(p);
});
document.addEventListener('mouseout', function (e) {
  var p = e.target.closest && e.target.closest('.k-menu'); if (!p || !p.hasAttribute('data-open') || KEYS || p.contains(e.relatedTarget)) return;
  if (p.contains(document.activeElement)) { p.setAttribute('tabindex', '-1'); p.focus({ preventScroll: true }); }   // clears the highlight, keeps the keys
});
document.addEventListener('pointerdown', function (e) {
  all('.k-menu-anchor').forEach(function (a) { if (a.dataset.touched && isOpen(a) && !a.contains(e.target)) closeMenu(a, false); });
});
'''

# ================================================================== menu rows (Menu, TopBar's avatar menu)
def check_item(label, group, checked, shortcut=None, extra=''):
    end = f'<span class="k-menu__end">{shortcut}</span>' if shortcut else ''
    return f'<button class="k-menu__item" role="menuitemradio" data-group="{group}" aria-checked="{"true" if checked else "false"}"{extra}><span class="k-menu__lead">{I("check", "k-menu__check")}</span><span class="k-menu__label" data-trunc>{label}</span>{end}</button>'

def menu_item(icon, label, shortcut=None, cls='', extra=''):
    end = f'<span class="k-menu__end">{shortcut}</span>' if shortcut else ''
    return f'<button class="k-menu__item{(" " + cls) if cls else ""}" role="menuitem"{extra}>{I(icon)}<span class="k-menu__label" data-trunc>{label}</span>{end}</button>'

# ================================================================== TopBar
LONG = 'Northfield School of Architecture'

def seg_view(state):
    tips = {'brief': 'Approve the brief first', 'build': 'Approve the plan first', 'app': 'Nothing built yet'}
    def b(key, label, pressed=False, live=False, off=None):
        dot = '<span class="k-live"></span>' if live else ''
        if off: return f'<button class="k-seg__item" data-view-btn="{key}" aria-disabled="true" data-tip="{off}">{label}</button>'
        pr = ' aria-pressed="true"' if pressed else ''
        return f'<button class="k-seg__item" data-view-btn="{key}"{pr}>{dot}{label}</button>'
    if state == 'drafting':
        items = [b('brief', 'Brief', True), b('plan', 'Plan', off=tips['brief']), b('build', 'Build', off=tips['build']), b('app', 'App', off=tips['app'])]
    elif state == 'planning':
        items = [b('brief', 'Brief'), b('plan', 'Plan', True, live=True), b('build', 'Build', off=tips['build']), b('app', 'App', off=tips['app'])]
    else:
        items = [b('brief', 'Brief'), b('plan', 'Plan'), b('build', 'Build'), b('app', 'App', True)]
    return '<div class="k-seg" role="group" aria-label="View">' + ''.join(items) + '</div>'

def theme_sub():
    return f'''<div class="k-menu__sub">
                <button class="k-menu__item" role="menuitem" aria-haspopup="menu" aria-expanded="false">{I('palette')}<span class="k-menu__label">Theme</span><span class="k-menu__end">{I('caret-right', 'k-i--sm')}</span></button>
                <div class="k-menu" role="menu" aria-label="Theme">
                  {check_item('Dark', 'theme', True)}
                  {check_item('Light', 'theme', False)}
                  {check_item('System', 'theme', False)}
                </div>
              </div>'''

def avatar_menu():
    return f'''<div class="k-menu-anchor">
            <button class="k-topbar__avatar" data-menu-trigger aria-haspopup="menu" aria-expanded="false" aria-label="Account">AR</button>
            <div class="k-menu k-menu--end" role="menu" aria-label="Account">
              {theme_sub()}
              <button class="k-menu__item" role="menuitem">{I('keyboard')}<span class="k-menu__label">Keyboard shortcuts</span><span class="k-menu__end">{kb('⌘', '/')}</span></button>
              <div class="k-menu__sep" role="separator"></div>
              <button class="k-menu__item" role="menuitem">{I('sign-out')}<span class="k-menu__label">Sign out</span></button>
            </div>
          </div>'''

def topbar(state, view, name='Harbour Clinics'):
    versions = f'<button class="k-iconbtn" aria-label="Versions" data-tip="Versions">{I("clock-counter-clockwise")}</button>' if state == 'live' else ''
    tech = 'true' if view == 'technical' else 'false'
    return f'''<header class="k-topbar" data-view="{view}">
          <div class="k-topbar__left">
            <button class="k-iconbtn" aria-label="All projects" data-tip="All projects">{I('caret-left')}</button>
            <button class="k-topbar__crumb" aria-haspopup="dialog" aria-expanded="false"><span class="k-topbar__name" data-trunc>{name}</span>{I('caret-down', 'k-i--sm')}</button>
            {versions}
          </div>
          {seg_view(state)}
          <div class="k-topbar__right">
            <button class="k-iconbtn" aria-label="Search" data-tip="Search" data-tip-kbd="⌘K">{I('magnifying-glass')}</button>
            <div class="k-seg k-seg--sm k-topbar__detail" role="group" aria-label="Detail" data-tip="Simple or Technical" data-tip-kbd="⇧⌘T"><button class="k-seg__item" data-detail="simple" aria-pressed="{'false' if tech == 'true' else 'true'}">Simple</button><button class="k-seg__item" data-detail="technical" aria-pressed="{tech}">Technical</button></div>
            <div class="k-menu-anchor"><button class="k-iconbtn" aria-label="Layout" data-tip="Layout" aria-haspopup="menu" aria-expanded="false">{I('columns')}</button></div>
            {avatar_menu()}
          </div>
        </header>'''

def row(label, bar, cls=''):
    return f'''    <div class="k-topbar__spec{cls}">
      <span class="k-spec__label">{label}</span>
      {bar}
    </div>'''

def ctl_states():
    crumb = lambda cls='', exp='false': f'<button class="k-topbar__crumb{cls}" aria-expanded="{exp}" tabindex="-1"><span class="k-topbar__name">Harbour Clinics</span>{I("caret-down", "k-i--sm")}</button>'
    av = lambda cls='', exp='false': f'<button class="k-topbar__avatar{cls}" aria-expanded="{exp}" aria-label="Account" tabindex="-1">AR</button>'
    hd = ''.join(f'<span class="k-spec__label">{t}</span>' for t in ['Rest', 'Hover', 'Pressed', 'Focus', 'Open'])
    return f'''    <div class="k-spec__states k-topbar__ctl">
      <span></span>{hd}
      <span class="k-spec__label">Project</span>{crumb()}{crumb(' is-hover')}{crumb(' is-active')}{crumb(' is-focus')}{crumb('', 'true')}
      <span class="k-spec__label">Account</span>{av()}{av(' is-hover')}{av(' is-active')}{av(' is-focus')}{av('', 'true')}
    </div>'''

topbar_body = '\n'.join([
    row('Drafting', topbar('drafting', 'simple')),
    row('Planning, Technical', topbar('planning', 'technical')),
    row('Live', topbar('live', 'simple')),
    row('960px, long name', topbar('live', 'simple', name=LONG), ' k-topbar__spec--960'),
    ctl_states(),
])
topbar_script = TRUNC_JS + MENU_JS + r'''
document.addEventListener('click', function (e) {
  var b = e.target.closest('.k-topbar [data-view-btn]');
  if (b) { if (b.getAttribute('aria-disabled')) return; all('[data-view-btn]', b.parentNode).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); return; }
  var d = e.target.closest('.k-topbar [data-detail]'); if (!d) return;
  all('[data-detail]', d.parentNode).forEach(function (x) { x.setAttribute('aria-pressed', String(x === d)); }); d.closest('.k-topbar').dataset.view = d.dataset.detail;
});'''

write('TopBar', spec('<!-- @dsCard group="Navigation" height=1064 width=1200 subtitle="The 44px bar · drafting, planning, live, long name" -->', topbar_body, topbar_script, stack=True), f'''
# TopBar

The top bar is the workspace's single 44px row: back to projects, the project, the view, and a few icon tools. It is the only chrome in a project; there is no second toolbar and no project header.

## Anatomy
Three grid columns (`1fr auto 1fr`), so the view switcher stays centred whatever the sides hold.
- **Left:** All projects (`IconButton`, caret-left), the project switcher trigger (`k-topbar__crumb`: the name in `ink` 500 with a caret), and, once a version exists, Versions (`IconButton`, clock-counter-clockwise).
- **Centre:** the view `Segmented`: Brief, Plan, Build, App.
- **Right:** Search (magnifying-glass, ⌘K), the Simple / Technical switch (a small `Segmented`, always visible so people who don't code can find it; ⇧⌘T), Layout (columns: a menu that folds and opens the panes, swaps sides with ⌘\\ and resets the layout; see Panes) and the avatar (24px, `surface-active`, initials 11px 600).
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
''')

# ================================================================== Menu
def menu_panel(view):
    s = view == 'technical'
    k = lambda *a: kb(*a) if s else ''
    return f'''<div class="k-menu" role="menu" aria-label="Project" data-open>
          {menu_item('arrow-square-out', 'Open app', k('⇧', '⌘', 'A'))}
          {menu_item('link-simple', 'Copy link', k('⇧', '⌘', 'L'))}
          {menu_item('arrows-left-right', 'Swap sides', k('⌘', '\\'))}
          <div class="k-menu__sep" role="separator"></div>
          <div class="k-menu__section" role="presentation">Detail</div>
          {check_item('Simple', 'detail', not s)}
          {check_item('Technical', 'detail', s, k('⇧', '⌘', 'T'))}
          <div class="k-menu__sep" role="separator"></div>
          {theme_sub()}
          {menu_item('export', 'Export', extra=' aria-disabled="true" data-tip="Nothing built yet"')}
          <div class="k-menu__sep" role="separator"></div>
          {menu_item('trash', 'Delete project…', cls='k-menu__item--danger', extra=' data-ran="Asks first"')}
        </div>'''

def menu_anchor(view):
    return f'''<div class="k-menu-anchor" data-view="{view}">
          <button class="k-btn k-btn--secondary" data-menu-trigger aria-haspopup="menu" aria-expanded="true"><span class="k-btn__label">Project{I('caret-down', 'k-i--sm')}</span></button>
          <span class="k-menu__ran" role="status"></span>
          {menu_panel(view)}
        </div>'''

STATES = [
    ('Rest', lambda: menu_item('arrow-square-out', 'Open app', kb('⇧', '⌘', 'A'))),
    ('Highlight', lambda: menu_item('link-simple', 'Copy link', kb('⇧', '⌘', 'L'), cls='is-hover')),
    ('Checked', lambda: check_item('Technical', 'x', True, kb('⇧', '⌘', 'T'))),
    ('Submenu', lambda: f'<button class="k-menu__item" role="menuitem" aria-haspopup="menu" aria-expanded="true">{I("palette")}<span class="k-menu__label">Theme</span><span class="k-menu__end">{I("caret-right", "k-i--sm")}</span></button>'),
    ('Disabled', lambda: menu_item('export', 'Export', extra=' aria-disabled="true" data-tip="Nothing built yet"')),
    ('Danger', lambda: menu_item('trash', 'Delete project…', cls='k-menu__item--danger')),
    ('Danger, hover', lambda: menu_item('trash', 'Delete project…', cls='k-menu__item--danger is-hover')),
    ('Long label', lambda: menu_item('arrow-square-out', f'Open {LONG}')),
]
def states_grid():   # one panel behind the rows; labels sit beside each row
    cells = ''.join(f'\n        <span class="k-spec__label" style="grid-row:{i}">{lab}</span>' + f(). replace('class="k-menu__item', f'style="grid-row:{i}" class="k-menu__item', 1) for i, (lab, f) in enumerate(STATES, 1))
    return f'''<div class="k-menu__states" data-view="technical" role="presentation">
        <div class="k-menu k-menu--static k-menu__states-bg" style="grid-row:1 / span {len(STATES)}"></div>{cells}
      </div>'''

menu_body = f'''    <div class="k-menu__spec">
      <div class="k-spec__cell k-menu__cell"><span class="k-spec__label">Technical</span>
        {menu_anchor('technical')}
      </div>
      <div class="k-spec__cell k-menu__cell"><span class="k-spec__label">Simple</span>
        {menu_anchor('simple')}
      </div>
      <div class="k-spec__cell"><span class="k-spec__label">Rows</span>
      {states_grid()}
      </div>
    </div>'''
write('Menu', spec('<!-- @dsCard group="Navigation" height=888 width=1000 subtitle="Keys, checks, submenu, disabled, destructive" -->', menu_body, TRUNC_JS + MENU_JS, stack=True), '''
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
''')


# ================================================================== ProjectSwitcher
PROJECTS = [
    ('Harbour Clinics', 'live', 'Building'),
    ('Tidemark', 'ok', 'Live'),
    ('Fieldnote', 'draft', 'Drafting'),
    ('Marrow &amp; Grain', 'ok', 'Live'),
    (LONG, 'draft', 'Drafting'),
]

def sw_row(name, dot, status, current):
    cur = ' aria-current="true"' if current else ''
    return f'<div class="k-switcher__row" role="option" data-name="{name}"{cur} aria-selected="false"><span class="k-switcher__dot k-switcher__dot--{dot}"></span><span class="k-switcher__name" data-trunc>{name}</span><span class="k-switcher__status">{status}</span>{I("check", "k-switcher__check")}</div>'

def sw_action(icon, label, ran, shortcut=''):
    end = f'<span class="k-menu__end">{shortcut}</span>' if shortcut else ''
    return f'<div class="k-menu__item" role="option" aria-selected="false" data-act data-ran="{ran}">{I(icon)}<span class="k-menu__label">{label}</span>{end}</div>'

def switcher(view, label, current='Harbour Clinics', query=''):
    s = view == 'technical'
    k = lambda *a: kb(*a) if s else ''
    rows = ''.join(sw_row(n, d, st_, n == current) for n, d, st_ in PROJECTS)
    return f'''<div class="k-spec__cell k-switcher__cell"><span class="k-spec__label">{label}</span>
        <div class="k-switcher-anchor" data-view="{view}">
          <button class="k-topbar__crumb" data-sw-trigger aria-haspopup="dialog" aria-expanded="true"><span class="k-topbar__name" data-sw-name data-trunc>{current}</span>{I('caret-down', 'k-i--sm')}</button>
          <span class="k-switcher__ran" role="status"></span>
          <div class="k-menu k-switcher" role="dialog" aria-label="Switch project" data-open>
            <div class="k-switcher__search">{I('magnifying-glass', 'k-i--sm')}<input type="text" placeholder="Find a project" aria-label="Find a project" autocomplete="off" spellcheck="false" value="{query}"></div>
            <div class="k-switcher__list" role="listbox" aria-label="Projects">{rows}</div>
            <div class="k-switcher__empty" role="status" data-trunc>No project called “<b data-q></b>”</div>
            <div class="k-menu__sep" role="separator"></div>
            <div class="k-menu__section" role="presentation" data-cur data-trunc>{current}</div>
            {sw_action('chart-bar', 'Usage', 'Usage', k('⇧', '⌘', 'U'))}
            {sw_action('archive', 'Archive', 'Archived')}
            <div class="k-menu__sep" role="separator"></div>
            {sw_action('plus', 'New project', 'New project', k('⌘', 'N'))}
          </div>
        </div>
      </div>'''

switcher_body = f'''    <div class="k-switcher__spec">
      {switcher('simple', 'Simple')}
      {switcher('technical', 'Technical, long name', current=LONG)}
      {switcher('simple', 'No match', query='Nightingale')}
    </div>'''
switcher_script = TRUNC_JS + r'''
function all(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function ran(el, text) { if (!el) return; el.innerHTML = Kiln.icon('check', 'k-i--sm') + text; clearTimeout(el._t); el._t = setTimeout(function () { el.innerHTML = ''; }, 2600); }
function panelOf(a) { return a.querySelector('.k-switcher'); }
function trigOf(a) { return a.querySelector('[data-sw-trigger]'); }
function isOpen(a) { return panelOf(a).hasAttribute('data-open'); }
function rowsOf(p) { return all('.k-switcher__row, .k-menu__item', p).filter(function (r) { return !r.hidden; }); }
function setSel(p, i) { var v = rowsOf(p); all('.k-switcher__row, .k-menu__item', p).forEach(function (r) { r.setAttribute('aria-selected', String(v.indexOf(r) === i)); }); p._i = i; }
function filter(p) {
  var inp = p.querySelector('input'), q = inp.value.trim().toLowerCase(), n = 0;
  all('.k-switcher__row', p).forEach(function (r) { var m = !q || r.dataset.name.toLowerCase().indexOf(q) > -1; r.hidden = !m; if (m) n++; });
  if (n) p.removeAttribute('data-empty'); else p.setAttribute('data-empty', '');
  p.querySelector('[data-q]').textContent = inp.value.trim();
  var rows = rowsOf(p), cur = rows.map(function (r) { return r.getAttribute('aria-current') === 'true'; }).indexOf(true);
  setSel(p, n ? Math.max(cur, 0) : rows.length - 1);     // nothing found: the cursor rests on New project
}
function open(a, instant) {
  var p = panelOf(a), t = trigOf(a); a.dataset.touched = 1;
  var x = t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft; p.style.setProperty('--k-origin', Math.max(12, Math.min(p.offsetWidth - 12, x)) + 'px 0');
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  p.querySelector('input').value = ''; filter(p);
  p.setAttribute('data-open', ''); t.setAttribute('aria-expanded', 'true'); p.querySelector('input').focus({ preventScroll: true });
}
function close(a, instant, ret) {
  var p = panelOf(a); a.dataset.touched = 1;
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  p.removeAttribute('data-open'); trigOf(a).setAttribute('aria-expanded', 'false'); if (ret) trigOf(a).focus();
}
function act(a, r, kbd) {
  var p = panelOf(a), name = a.querySelector('[data-sw-name]');
  if (r.classList.contains('k-switcher__row')) {
    all('.k-switcher__row', p).forEach(function (x) { x.removeAttribute('aria-current'); });
    r.setAttribute('aria-current', 'true'); name.textContent = r.dataset.name; p.querySelector('[data-cur]').textContent = r.dataset.name;
  } else ran(a.querySelector('.k-switcher__ran'), r.dataset.ran);
  close(a, kbd, true);
}
all('.k-switcher').forEach(filter);
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-sw-trigger]');
  if (t) { var a = t.parentNode; if (isOpen(a)) close(a, e.detail === 0); else open(a, e.detail === 0); return; }
  var r = e.target.closest('.k-switcher__row, .k-switcher .k-menu__item'); if (r) act(r.closest('.k-switcher-anchor'), r, e.detail === 0);
});
document.addEventListener('input', function (e) { var p = e.target.closest('.k-switcher'); if (p) filter(p); });
document.addEventListener('keydown', function (e) {
  var a = e.target.closest && e.target.closest('.k-switcher-anchor'); if (!a || !isOpen(a)) return;
  var p = panelOf(a), rows = rowsOf(p), n = rows.length;
  if (e.key === 'ArrowDown') { e.preventDefault(); setSel(p, (p._i + 1) % n); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); setSel(p, (p._i - 1 + n) % n); }
  else if (e.key === 'Enter') { e.preventDefault(); act(a, rows[p._i], true); }
  else if (e.key === 'Escape') { e.preventDefault(); close(a, true, true); }
  else if (e.key === 'Tab') close(a, true, false);
});
document.addEventListener('mousemove', function (e) {
  var r = e.target.closest('.k-switcher__row, .k-switcher .k-menu__item'); if (!r) return;
  var p = r.closest('.k-switcher'), i = rowsOf(p).indexOf(r); if (i !== p._i) setSel(p, i);
});
document.addEventListener('pointerdown', function (e) {
  all('.k-switcher-anchor').forEach(function (a) { if (a.dataset.touched && isOpen(a) && !a.contains(e.target)) close(a, false); });
});'''
write('ProjectSwitcher', spec('<!-- @dsCard group="Navigation" height=968 width=1000 subtitle="Find and switch · long name · no match" -->', switcher_body, switcher_script, stack=True), '''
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
''')

# ================================================================== CommandMenu
cmdk_inner = f'''<div class="k-cmdk__input">{I('magnifying-glass')}<input type="text" placeholder="Type a command or search" aria-label="Type a command or search" autocomplete="off" spellcheck="false" value="{{q}}"></div>
          <ul class="k-cmdk__list" role="listbox" aria-label="Commands"></ul>
          <div class="k-cmdk__empty" role="status" hidden>No commands match “<b data-q-text></b>”</div>'''
cmdk_body = f'''    <div class="k-cmdk__spec">
      <div class="k-dialog__bar"><button class="k-btn k-btn--secondary k-btn--sm" data-cmdk-open aria-haspopup="dialog"><span class="k-btn__label">Open {kb('⌘', 'K', hint=False)}</span></button></div>
      <div class="k-cmdk__stage" data-cmdk-stage>
        <div class="k-cmdk__scrim"></div>
        <div class="k-cmdk" role="dialog" aria-modal="true" aria-label="Command menu">
          {cmdk_inner.replace('{q}', '')}
        </div>
        <div class="k-cmdk__ran" role="status"></div>
      </div>
      <div class="k-cmdk__pair">
        <div class="k-spec__cell"><span class="k-spec__label">No match</span>
          <div class="k-cmdk k-cmdk--static" role="dialog" aria-label="Command menu, no match">
            {cmdk_inner.replace('{q}', 'invoce')}
          </div>
        </div>
        <div class="k-spec__cell"><span class="k-spec__label">Phone</span>
          <div class="k-cmdk k-cmdk--static k-cmdk--phone" role="dialog" aria-label="Command menu, phone">
            {cmdk_inner.replace('{q}', 'undo')}
          </div>
        </div>
      </div>
    </div>'''
cmdk_script = TRUNC_JS + r'''
function all(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function esc(c) { return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c; }
function hl(t, idx) {
  var set = {}, out = '', on = false; (idx || []).forEach(function (i) { set[i] = 1; });
  for (var i = 0; i < t.length; i++) {
    var m = !!set[i]; if (m && !on) { out += '<mark class="k-cmdk__m">'; on = true; } if (!m && on) { out += '</mark>'; on = false; }
    out += esc(t[i]);
  }
  return out + (on ? '</mark>' : '');
}
function find(t, q) {
  if (!q) return { idx: null, score: 0 };
  var tl = t.toLowerCase(), at = tl.indexOf(q), idx = [], j = 0, i;
  if (at > -1) { for (i = 0; i < q.length; i++) idx.push(at + i); return { idx: idx, score: at }; }
  for (i = 0; i < tl.length && j < q.length; i++) if (tl[i] === q[j]) { idx.push(i); j++; }
  return j === q.length ? { idx: idx, score: 100 + idx[idx.length - 1] - idx[0] } : null;
}
function cmds(box) {
  var st = box._st;
  return [
    { g: 'Actions', t: 'Approve the brief', i: 'check-circle', k: ['⌘', '↵'], r: 'Brief approved' },
    { g: 'Actions', t: 'Stop', i: 'stop', k: ['Esc'], r: 'Stopped' },
    { g: 'Actions', t: 'Undo “Reminder texts sent the evening before every appointment”', i: 'arrow-u-up-left', k: ['⌘', 'Z'], r: 'Undone' },
    { g: 'Views', t: 'Open brief', i: 'clipboard-text', r: 'Brief' },
    { g: 'Views', t: 'Open plan', i: 'tree-structure', r: 'Plan' },
    { g: 'Project', t: 'Switch to ' + (st.view === 'simple' ? 'Technical' : 'Simple'), i: 'code', f: function () { st.view = st.view === 'simple' ? 'technical' : 'simple'; }, r: function () { return st.view === 'technical' ? 'Technical' : 'Simple'; } },
    { g: 'Project', t: 'Swap sides', i: 'arrows-left-right', k: ['⌘', '\\'], r: 'Swapped' },
    { g: 'Project', t: 'Switch to ' + (st.theme === 'dark' ? 'light' : 'dark') + ' theme', i: st.theme === 'dark' ? 'sun' : 'moon', f: function () { st.theme = st.theme === 'dark' ? 'light' : 'dark'; }, r: function () { return st.theme === 'dark' ? 'Dark theme' : 'Light theme'; } },
    { g: 'Projects', t: 'Harbour Clinics', d: 'live', e: 'Building', r: 'Already here' },
    { g: 'Projects', t: 'Tidemark', d: 'ok', e: 'Live', r: 'Tidemark' },
    { g: 'Projects', t: 'Fieldnote', d: 'draft', e: 'Drafting', r: 'Fieldnote' },
    { g: 'Projects', t: 'Marrow & Grain', d: 'ok', e: 'Live', r: 'Marrow & Grain' },
    { g: 'Projects', t: 'Northfield School of Architecture', d: 'draft', e: 'Drafting', r: 'Northfield School of Architecture' }
  ];
}
function rowHtml(x, i) {
  var c = x.c, lead = c.d ? '<span class="k-cmdk__dot k-cmdk__dot--' + c.d + '"></span>' : Kiln.icon(c.i);
  var end = c.k ? '<span class="k-kbds">' + c.k.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join('') + '</span>' : (c.e || '');
  return '<li class="k-cmdk__row" role="option" aria-selected="false" data-i="' + i + '">' + lead + '<span class="k-cmdk__label" data-trunc>' + hl(c.t, x.m.idx) + '</span><span class="k-cmdk__end">' + end + '</span></li>';
}
function select(box, i) {
  var rows = all('.k-cmdk__row', box); box._i = i;
  rows.forEach(function (r, k) { r.setAttribute('aria-selected', String(k === i)); });
  var r = rows[i], l = box.querySelector('.k-cmdk__list'); if (!r) return;
  var t = r.offsetTop, b = t + r.offsetHeight;
  if (i === 0) l.scrollTop = 0; else if (t < l.scrollTop + 4) l.scrollTop = Math.max(0, t - 28); else if (b > l.scrollTop + l.clientHeight - 4) l.scrollTop = b - l.clientHeight + 6;
}
function render(box, keep) {
  var inp = box.querySelector('input'), q = inp.value.trim().toLowerCase(), list = box.querySelector('.k-cmdk__list'), empty = box.querySelector('.k-cmdk__empty');
  var hits = cmds(box).map(function (c) { var m = find(c.t, q); return m ? { c: c, m: m } : null; }).filter(Boolean), h = '';
  box._rows = [];
  var groups = ['Actions', 'Views', 'Project', 'Projects'].map(function (g) {
    var it = hits.filter(function (x) { return x.c.g === g; }); if (q) it.sort(function (a, b) { return a.m.score - b.m.score; });
    return { g: g, it: it, best: it.length ? it[0].m.score : 0 };
  }).filter(function (x) { return x.it.length; });
  if (q) groups.sort(function (a, b) { return a.best - b.best; });                             // while searching, the group with the best match comes first
  groups.forEach(function (x) {
    h += '<li class="k-cmdk__group" role="presentation">' + x.g + '</li>';
    x.it.forEach(function (y) { box._rows.push(y.c); h += rowHtml(y, box._rows.length - 1); });
  });
  list.innerHTML = h; if (q) list.setAttribute('data-q', ''); else list.removeAttribute('data-q');
  list.hidden = !hits.length; empty.hidden = !!hits.length; empty.querySelector('[data-q-text]').textContent = inp.value.trim();
  select(box, keep ? Math.min(box._i, box._rows.length - 1) : 0);
}
function stageOf(box) { return box.closest('[data-cmdk-stage]'); }
function openCmdk(stage) {
  var box = stage.querySelector('.k-cmdk'); stage.querySelector('.k-cmdk__scrim').hidden = false; box.hidden = false;
  box.querySelector('input').value = ''; render(box); box.querySelector('input').focus({ preventScroll: true });
}
function closeCmdk(stage, ret) {
  stage.querySelector('.k-cmdk').hidden = true; stage.querySelector('.k-cmdk__scrim').hidden = true;
  if (ret) stage.parentNode.querySelector('[data-cmdk-open]').focus({ preventScroll: true });
}
function toast(stage, text) {
  var t = stage.querySelector('.k-cmdk__ran'); t.innerHTML = Kiln.icon('check') + '<span>' + text + '</span>'; t.setAttribute('data-open', '');
  clearTimeout(t._t); t._t = setTimeout(function () { t.removeAttribute('data-open'); }, 2400);
}
function run(box, i) {
  var stage = stageOf(box), c = box._rows[i]; if (!stage || !c) return;
  closeCmdk(stage, true); if (c.f) c.f(); if (box.closest('[data-theme]')) stage.setAttribute('data-theme', box._st.theme);
  toast(stage, typeof c.r === 'function' ? c.r() : c.r);
}
all('.k-cmdk').forEach(function (box) { box._st = { view: 'simple', theme: box.closest('[data-theme]').getAttribute('data-theme') }; render(box); });
var pane = null;
document.addEventListener('pointerover', function (e) { var p = e.target.closest('[data-theme]'); if (p && p.parentNode.classList.contains('k-spec')) pane = p; });
document.addEventListener('click', function (e) {
  var o = e.target.closest('[data-cmdk-open]'); if (o) { openCmdk(o.closest('.k-cmdk__spec').querySelector('[data-cmdk-stage]')); return; }
  if (e.target.classList.contains('k-cmdk__scrim')) { closeCmdk(e.target.parentNode, true); return; }
  var r = e.target.closest('.k-cmdk__row'); if (r) run(r.closest('.k-cmdk'), +r.dataset.i);
});
document.addEventListener('input', function (e) { var b = e.target.closest('.k-cmdk'); if (b) render(b); });
document.addEventListener('mousemove', function (e) {
  var r = e.target.closest('.k-cmdk__row'); if (!r) return; var b = r.closest('.k-cmdk'); if (+r.dataset.i !== b._i) select(b, +r.dataset.i);
});
document.addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault(); var st = (pane || document).querySelector('[data-cmdk-stage]'); if (!st) return;
    if (st.querySelector('.k-cmdk').hidden) openCmdk(st); else closeCmdk(st, true); return;
  }
  var b = e.target.closest && e.target.closest('.k-cmdk'); if (!b) return;
  var n = b._rows.length, stage = stageOf(b);
  if (e.key === 'ArrowDown') { e.preventDefault(); select(b, Math.min(n - 1, b._i + 1)); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); select(b, Math.max(0, b._i - 1)); }
  else if (e.key === 'Enter') { e.preventDefault(); run(b, b._i); }
  else if (e.key === 'Escape') { e.preventDefault(); if (stage) closeCmdk(stage, true); else { b.querySelector('input').value = ''; render(b); } }
  else if (e.key === 'Tab') e.preventDefault();
});'''
write('CommandMenu', spec('<!-- @dsCard group="Navigation" height=960 width=1280 subtitle="⌘K · opens instantly" -->', cmdk_body, cmdk_script), '''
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
''')

# ================================================================== Dialog
def dlg_actions(secondary, primary, primary_cls='k-btn--primary', lg=False, primary_extra=''):
    sz = ' k-btn--lg' if lg else ''
    return f'''<div class="k-dialog__actions">
              <button class="k-btn k-btn--secondary{sz}" data-dialog-close><span class="k-btn__label">{secondary}</span></button>
              <button class="k-btn {primary_cls}{sz}" data-dialog-confirm{primary_extra}><span class="k-btn__label">{primary}</span></button>
            </div>'''

RESTORE_BODY = 'This undoes “Today leads the front desk menu” and one later change. Your patients and appointments stay.'

def dlg_frame(label, frame_cls, height, dialog_cls, panel_html):
    return f'''<div class="k-dialog__spec">
        <div class="k-dialog__bar"><span class="k-spec__label">{label}</span><button class="k-btn k-btn--secondary k-btn--sm" data-dialog-open aria-haspopup="dialog"><span class="k-btn__label">Open</span></button><span class="k-dialog__ran" role="status"></span></div>
        <div class="k-dialog__frame{frame_cls}" style="height:{height}px">
          <div class="{dialog_cls}" data-open>
            {panel_html}
          </div>
        </div>
      </div>'''

def confirm_panel_html(lg=False):
    return f'''<div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-label="Restore to before this change">
            <h2 class="k-dialog__title">Restore to before this change?</h2>
            <p class="k-dialog__body">{RESTORE_BODY}</p>
            {dlg_actions('Cancel', 'Restore', lg=lg, primary_extra=' data-autofocus data-ran="Restored"')}
          </div>'''

delete_panel_html = f'''<div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-label="Delete Harbour Clinics">
            <h2 class="k-dialog__title">Delete Harbour Clinics?</h2>
            <p class="k-dialog__body">Deletes 312 patients, 1,204 appointments and every version.</p>
            <label class="k-field k-dialog__field"><span class="k-field__label">Type <code>harbour-clinics</code> to confirm</span><input class="k-input k-input--mono" type="text" data-confirm-text="harbour-clinics" data-autofocus autocomplete="off" spellcheck="false"></label>
            {dlg_actions('Cancel', 'Delete project', 'k-btn--danger', primary_extra=' aria-disabled="true" data-tip="Type the name first" data-ran="Deleted"')}
          </div>'''

dialog_body = f'''    <div class="k-dialog__specs">
      {dlg_frame('Confirm', '', 248, 'k-dialog', confirm_panel_html())}
      {dlg_frame('Type to confirm', '', 312, 'k-dialog', delete_panel_html)}
      {dlg_frame('Phone', ' k-dialog__frame--phone', 360, 'k-dialog k-dialog--sheet', confirm_panel_html(lg=True))}
    </div>'''
dialog_script = r'''
function all(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function ran(el, text) { if (!el) return; el.innerHTML = Kiln.icon('check', 'k-i--sm') + text; clearTimeout(el._t); el._t = setTimeout(function () { el.innerHTML = ''; }, 3200); }
function specOf(x) { return x.closest('.k-dialog__spec'); }
function lock(d) {
  var i = d.querySelector('[data-confirm-text]'), b = d.querySelector('[data-dialog-confirm]'); if (!i) return;
  if (i.value === i.dataset.confirmText) { b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); } else { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', 'Type the name first'); }
}
function openDlg(d) {
  d.setAttribute('data-open', '');
  var f = d.querySelector('[data-autofocus]') || d.querySelector('button'); setTimeout(function () { if (f) f.focus({ preventScroll: true }); }, 0);
}
function closeDlg(d, text) {
  d.removeAttribute('data-open');
  var t = specOf(d).querySelector('[data-dialog-open]'); if (t) t.focus({ preventScroll: true });   // focus goes back to what opened it
  ran(specOf(d).querySelector('.k-dialog__ran'), text);
  setTimeout(function () { var i = d.querySelector('[data-confirm-text]'); if (i) { i.value = ''; lock(d); } }, 220);
}
all('.k-dialog').forEach(lock);
document.addEventListener('click', function (e) {
  var o = e.target.closest('[data-dialog-open]'); if (o) { openDlg(specOf(o).querySelector('.k-dialog')); return; }
  var d = e.target.closest('.k-dialog'); if (!d) return;
  if (e.target === d || e.target.closest('[data-dialog-close]')) return closeDlg(d, 'Nothing changed');
  var c = e.target.closest('[data-dialog-confirm]'); if (c && c.getAttribute('aria-disabled') !== 'true') closeDlg(d, c.dataset.ran);
});
document.addEventListener('input', function (e) { var d = e.target.closest('.k-dialog'); if (d) lock(d); });
document.addEventListener('keydown', function (e) {
  var d = e.target.closest && e.target.closest('.k-dialog'); if (!d || !d.hasAttribute('data-open')) return;
  if (e.key === 'Escape') { e.preventDefault(); closeDlg(d, 'Nothing changed'); }
  else if (e.key === 'Enter' && e.target.matches('[data-confirm-text]')) { var c = d.querySelector('[data-dialog-confirm]'); if (c.getAttribute('aria-disabled') !== 'true') { e.preventDefault(); closeDlg(d, c.dataset.ran); } }
  else if (e.key === 'Tab') {                                                                    // the trap: Tab and Shift Tab stay inside the dialog
    var f = all('button, input', d.querySelector('.k-dialog__panel')), first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});'''
write('Dialog', spec('<!-- @dsCard group="Overlays" height=1188 width=1100 subtitle="Confirm, type to confirm, phone sheet" -->', dialog_body, dialog_script), '''
# Dialog

A dialog stops the person to confirm something that matters, and nothing else: restoring an earlier version, deleting a project. It is not a place for forms, settings or news. If the action is small and reversible, do it and offer Undo in a toast.

## Variants
- **Confirm:** the title asks the question ("Restore to before this change?"), one or two short sentences say what changes and what stays, then Cancel and the primary, right-aligned. The primary is a verb for the action ("Restore").
- **Type to confirm:** for deleting an app. One line says what is lost, with real numbers ("Deletes 312 patients, 1,204 appointments and every version."). The field's label asks for the slug in mono; a `k-input--mono` takes it. The `k-btn--danger` button stays `aria-disabled` with the tooltip "Type the name first" until the text matches exactly, then enables with no animation.
- **Phone sheet (`k-dialog--sheet`):** below 640px the dialog is a sheet at the bottom: `radius-2xl` top corners, full width, 16px padding plus the safe area, `control-lg` buttons stacked full width.

## Anatomy
- **Backdrop:** `backdrop`, `layer-dialog`. A click closes the dialog.
- **Panel:** `surface-raised`, `radius-xl`, `shadow-overlay`, 440px (the window minus 32px at most), 24px padding. Title, 8px, body, 16px, field, 24px, actions 8px apart.
- **Title** 20/26 `ink`; it wraps rather than truncates. **Body** 14/20 `text-secondary`. Machine names in `code` (mono, `surface-sunken`).

## States
- **Primary** is `k-btn--primary`; a destructive confirm is `k-btn--danger`. The opener ("Delete project…") is an ordinary menu row: never red first.
- **Locked confirm:** `aria-disabled="true"`, `surface-active`, `text-disabled`; the tooltip says what unlocks it.
- **Focus:** the primary for a reversible confirm (Enter confirms), the input for type-to-confirm. Rings are the 2px `focus`.

## Motion
- **Enter:** the backdrop fades in over `dur-base`; the panel fades and scales from .96 to 1 over `dur-base` with `ease-out`. Opened with the pointer it grows from the point that was pressed: the app sets `--k-px` and `--k-py` (viewport pixels) on the panel and its `transform-origin` is that point on the centred panel; without them, from its centre. It stays centred (a 4% scale from a far point is a drift of a few pixels toward what opened it, not a slide). Opened or closed from the keyboard (`data-instant` on `.k-dialog`) it shows no motion.
- **Exit:** the same, faster (`dur-hover`).
- **Sheet:** slides up over `dur-base` with `ease-drawer`, down over `dur-hover`: a dialog is in within 200ms and out faster.
- **Reduced motion:** the scale and the slide go; the fades stay.

## Simple vs Technical
The same in both: confirmations never change.

## Accessibility
- `role="alertdialog"`, `aria-modal="true"`, a label matching the title, the body as `aria-describedby`.
- **Focus trap:** Tab and Shift Tab cycle inside; the page behind is inert. Esc closes. Enter in the field confirms once it matches.
- **Focus return:** closing returns focus to the opener, confirmed or not.
- A locked button stays focusable (`aria-disabled`) so its reason is read.

## Writing
- The title is the question and names the thing ("Delete Harbour Clinics?"). Never "Are you sure?".
- Body: one or two short sentences, real numbers, what is lost and what stays. No exclamation marks.
- Buttons: "Cancel", then a verb for the action ("Restore", "Delete project").

## Markup
```html
<div class="k-dialog" data-open>
  <div class="k-dialog__panel" role="alertdialog" aria-modal="true" aria-label="Delete Harbour Clinics">
    <h2 class="k-dialog__title">Delete Harbour Clinics?</h2>
    <p class="k-dialog__body">Deletes 312 patients, 1,204 appointments and every version.</p>
    <label class="k-field k-dialog__field"><span class="k-field__label">Type <code>harbour-clinics</code> to confirm</span><input class="k-input k-input--mono"></label>
    <div class="k-dialog__actions">
      <button class="k-btn k-btn--secondary"><span class="k-btn__label">Cancel</span></button>
      <button class="k-btn k-btn--danger" aria-disabled="true" data-tip="Type the name first"><span class="k-btn__label">Delete project</span></button>
    </div>
  </div>
</div>
<!-- phone: class="k-dialog k-dialog--sheet", and k-btn--lg on the buttons -->
```
''')

# ================================================================== VersionsPopover
def vrow(kind, title, when, tech, status='', restore=False, current=False, undone=False, hover=False):
    icon = 'cube' if kind == 'build' else 'pencil-simple'
    end = ''
    if status == 'live': end = '<span class="k-versions__status k-versions__status--live">Live</span>'
    if status == 'undone': end = f'<span class="k-versions__status">{I("arrow-u-up-left", "k-i--sm")}Undone</span>'
    if restore: end = f'<button class="k-iconbtn k-iconbtn--xs k-versions__restore" type="button" aria-label="Restore to before this" data-tip="Restore to before this">{I("arrow-counter-clockwise")}</button>'
    cls = 'k-versions__row' + (' is-hover' if hover else '')
    attrs = (' aria-current="true"' if current else '') + (' data-undone' if undone else '')
    return f'''<li class="{cls}"{attrs}>{I(icon, 'k-versions__kind')}<div class="k-versions__main"><span class="k-versions__title" data-trunc>{title}</span><span class="k-versions__when">{when}<span class="k-versions__tech"> · {tech}</span></span></div>{end}</li>'''

def versions(view, label, hover_row=False):
    rows = [
        vrow('change', 'Reminder texts sent the evening before every appointment', 'Today, 10:42', '$0.31', status='live', current=True),
        vrow('change', 'Today leads the front desk menu', 'Today, 09:15', '$0.12', restore=True, hover=hover_row),
        vrow('change', 'Prices shown in the diary', 'Yesterday, 17:30', '$0.08', status='undone', undone=True),
        vrow('change', 'Clinics page added', 'Yesterday, 11:02', '$0.27', restore=True),
        vrow('build', 'First full build', 'Mon 3 Nov, 16:48', '$1.84'),
    ]
    return f'''<div class="k-spec__cell k-versions__cell"><span class="k-spec__label">{label}</span>
        <div class="k-versions-anchor" data-view="{view}">
          <button class="k-iconbtn" data-ver-trigger aria-haspopup="dialog" aria-expanded="true" aria-label="Versions" data-tip="Versions">{I('clock-counter-clockwise')}</button>
          <span class="k-versions__ran" role="status"></span>
          <div class="k-versions" role="dialog" aria-label="Versions" data-open>
            <ul class="k-versions__list">{''.join(rows)}</ul>
            <button class="k-versions__all" type="button"><span>All versions</span>{I('arrow-up-right', 'k-i--sm')}</button>
          </div>
        </div>
      </div>'''

versions_body = f'''    <div class="k-versions__spec">
      {versions('simple', 'Simple')}
      {versions('technical', 'Technical, hover', hover_row=True)}
    </div>'''
versions_script = TRUNC_JS + r'''
function all(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }
function ran(el, text) { if (!el) return; el.innerHTML = Kiln.icon('check', 'k-i--sm') + text; clearTimeout(el._t); el._t = setTimeout(function () { el.innerHTML = ''; }, 3200); }
function panelOf(a) { return a.querySelector('.k-versions'); }
function trigOf(a) { return a.querySelector('[data-ver-trigger]'); }
function isOpen(a) { return panelOf(a).hasAttribute('data-open'); }
function open(a, instant) {
  var p = panelOf(a), t = trigOf(a); a.dataset.touched = 1;
  var x = t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft; p.style.setProperty('--k-origin', Math.max(12, Math.min(p.offsetWidth - 12, x)) + 'px 0');
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  p.setAttribute('data-open', ''); t.setAttribute('aria-expanded', 'true');
  if (instant) { var f = p.querySelector('button'); if (f) f.focus({ preventScroll: true }); }
}
function close(a, instant, ret) {
  var p = panelOf(a); a.dataset.touched = 1;
  if (instant) p.setAttribute('data-instant', ''); else p.removeAttribute('data-instant');
  p.removeAttribute('data-open'); trigOf(a).setAttribute('aria-expanded', 'false'); if (ret) trigOf(a).focus();
}
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-ver-trigger]');
  if (t) { var a = t.parentNode; if (isOpen(a)) close(a, e.detail === 0); else open(a, e.detail === 0); return; }
  var r = e.target.closest('.k-versions__restore');
  if (r) { var a = r.closest('.k-versions-anchor'); close(a, e.detail === 0, true); ran(a.querySelector('.k-versions__ran'), 'Asks first'); return; }
  var s = e.target.closest('.k-versions__all');
  if (s) { var a = s.closest('.k-versions-anchor'); close(a, e.detail === 0, true); ran(a.querySelector('.k-versions__ran'), 'Build view'); }
});
document.addEventListener('keydown', function (e) {
  var a = e.target.closest && e.target.closest('.k-versions-anchor'); if (!a || !isOpen(a)) return;
  if (e.key === 'Escape') { e.preventDefault(); close(a, true, true); }
});
document.addEventListener('focusout', function (e) {
  var a = e.target.closest && e.target.closest('.k-versions-anchor'); if (!a || !a.dataset.touched || !isOpen(a)) return;
  if (e.relatedTarget && !a.contains(e.relatedTarget)) close(a, true, false);
});
document.addEventListener('pointerdown', function (e) {
  all('.k-versions-anchor').forEach(function (a) { if (a.dataset.touched && isOpen(a) && !a.contains(e.target)) close(a, false); });
});'''
write('VersionsPopover', spec('<!-- @dsCard group="Overlays" height=896 width=800 subtitle="Builds and changes · Live, Undone, restore" -->', versions_body, versions_script, stack=True), '''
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
''')
