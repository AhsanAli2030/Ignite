"""Kiln v3, Technical batch: previews and READMEs for FileTree, CodeBlock, SpecDoc, SchemaTable, LogView, CheckList.
Run: python3 kiln3/gen_technical.py   (CSS lives in kiln3/parts/technical.css)"""
import os, re, json, html

ROOT = os.path.join(os.path.dirname(__file__), 'project', 'components')
GROUP = 'Technical'
H = dict(FileTree=464, CodeBlock=1043, SpecDoc=1351, SchemaTable=770, LogView=1136, CheckList=1390)  # card heights, measured from the rendered specimens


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


def marker(comp, subtitle, width=1100):
    return f'<!-- @dsCard group="{GROUP}" height={H[comp]} width={width} subtitle="{subtitle}" -->'


def lab(s):
    return f'<span class="k-spec__label">{s}</span>'


def iconbtn(cls, icon, tip, attrs=''):
    return f'<button class="k-iconbtn {cls}" aria-label="{tip}" data-tip="{tip}"{attrs}>{I(icon)}</button>'


# a copy icon button: the icon crossfades to a check and back (Kiln.swap), the tooltip says Copied meanwhile
COPY_JS = '''function kCopy(btn, text) {
  if (btn.getAttribute('aria-disabled') || btn.dataset.busy) return; btn.dataset.busy = 1;
  try { navigator.clipboard && navigator.clipboard.writeText(text).catch(function () {}); } catch (_) {}
  var tip = btn.getAttribute('data-tip'); Kiln.swap(btn, Kiln.icon('check')); btn.setAttribute('data-tip', 'Copied');
  setTimeout(function () { Kiln.swap(btn, Kiln.icon('copy')); btn.setAttribute('data-tip', tip); delete btn.dataset.busy; }, 1600);
}'''

# truncated names: an element with data-full gets a tooltip holding the full text, only while it is clipped.
# The parts that clip carry data-clip; without any, the element itself is measured.
FIT_JS = '''function kFit() {
  document.querySelectorAll('[data-full]').forEach(function (el) {
    var p = el.querySelectorAll('[data-clip]'), over = false;
    [].forEach.call(p.length ? p : [el], function (c) { if (c.scrollWidth > c.clientWidth + 1) over = true; });
    if (over) el.setAttribute('data-tip', el.getAttribute('data-full')); else el.removeAttribute('data-tip');
  });
}
kFit(); if (document.fonts) document.fonts.ready.then(kFit); addEventListener('resize', kFit);'''


def path_parts(prefix, path):
    """A path that truncates in the middle: the folders give way first, from the left ("…/workflows/"), then the file name."""
    d, _, f = path.rpartition('/')
    dir_ = f'<span class="{prefix}__dir" data-clip>{d}/&lrm;</span>' if d else ''
    return f'<span class="{prefix}__path" data-full="{path}">{dir_}<span class="{prefix}__file" data-clip>{f}</span></span>'


# ======================================================================== FileTree
FT = [
    dict(t='dir', n='harbour-clinics', open=True, kids=[
        dict(t='file', n='brief.md'),
        dict(t='file', n='harbour-clinics.manifest.json', changed=True),
        dict(t='dir', n='modules', open=True, kids=[
            dict(t='file', n='patients.md'),
            dict(t='file', n='appointments.md', selected=True, changed=True),
            dict(t='file', n='clinics.md'),
            dict(t='file', n='invoices.md', live=True),
        ]),
        dict(t='dir', n='workflows', open=True, kids=[
            dict(t='file', n='appointment-reminders.workflow.json', changed=True),
            dict(t='file', n='invoice.workflow.json'),
        ]),
        dict(t='dir', n='screens', open=False, kids=[
            dict(t='file', n='today.md', changed=True),
            dict(t='file', n='patient.md'),
        ]),
    ]),
]
MARK_CHANGED = '<span class="k-filetree__mark" data-tip="Changed since version 1"><span class="k-filetree__changed"></span><span class="k-sr">changed</span></span>'
MARK_LIVE = '<span class="k-filetree__mark" data-tip="Writing"><span class="k-live"></span><span class="k-sr">Studio is writing this file</span></span>'


def ficon(name):
    return 'brackets-curly' if name.endswith('.json') else 'file-text'


def fname(name):
    """the stem in the row colour, the suffixes muted; a long name truncates at its end, the icon still says the type"""
    stem, dot, ext = name.partition('.')
    ext = f'<span class="k-filetree__ext">{dot}{ext}</span>' if dot else ''
    return f'<span class="k-filetree__name" data-full="{name}">{stem}{ext}</span>'


def flags(node):
    out = set()
    for k in node.get('kids', []):
        if k.get('changed'): out.add('changed')
        if k.get('live'): out.add('live')
        out |= flags(k)
    return out


def tree_items(nodes, depth=0, path=''):
    out = []
    for n in nodes:
        p = f'{path}{n["n"]}'
        if n['t'] == 'dir':
            fl = flags(n)
            bub = ''.join([MARK_LIVE if 'live' in fl else '', MARK_CHANGED if 'changed' in fl else ''])
            bub = f'<span class="k-filetree__marks k-filetree__marks--bubble">{bub}</span>' if bub else ''
            out.append(
                f'<li class="k-filetree__item" role="treeitem" aria-level="{depth + 1}" aria-expanded="{str(n["open"]).lower()}" tabindex="-1" style="--d:{depth}" data-path="{p}">'
                f'<div class="k-filetree__row">{I("caret-right", "k-i--sm k-filetree__caret")}{I("folder", "k-i--sm k-filetree__icon k-filetree__icon--closed")}{I("folder-open", "k-i--sm k-filetree__icon k-filetree__icon--open")}'
                f'{fname(n["n"])}{bub}</div>'
                f'<ul class="k-filetree__group" role="group">{tree_items(n["kids"], depth + 1, p + "/")}</ul></li>')
        else:
            marks = ''.join([MARK_LIVE if n.get('live') else '', MARK_CHANGED if n.get('changed') else ''])
            marks = f'<span class="k-filetree__marks">{marks}</span>' if marks else ''
            cls = 'k-filetree__item' + (' is-live' if n.get('live') else '')
            out.append(
                f'<li class="{cls}" role="treeitem" aria-level="{depth + 1}" aria-selected="{str(bool(n.get("selected"))).lower()}" tabindex="{0 if n.get("selected") else -1}" style="--d:{depth}" data-path="{p}">'
                f'<div class="k-filetree__row"><span class="k-filetree__spacer"></span>{I(ficon(n["n"]), "k-i--sm k-filetree__icon")}{fname(n["n"])}{marks}</div></li>')
    return ''.join(out)


def mini(label, name, li_cls='', row_cls='', sel=False, marks=''):
    return (f'{lab(label)}<ul class="k-filetree k-filetree--framed" role="presentation"><li class="k-filetree__item{li_cls}" role="presentation" aria-selected="{str(sel).lower()}" style="--d:0">'
            f'<div class="k-filetree__row{row_cls}"><span class="k-filetree__spacer"></span>{I(ficon(name), "k-i--sm k-filetree__icon")}{fname(name)}{marks}</div></li></ul>')


ft_body = f'''    <div class="k-spec__row k-spec__row--top" style="gap:20px">
      <div class="k-spec__cell" style="width:248px">
        <ul class="k-filetree k-filetree--framed" role="tree" aria-label="Spec files" style="width:100%">{tree_items(FT)}</ul>
        <button class="k-btn k-btn--secondary k-btn--sm" data-demo="write"><span class="k-btn__label">Write next</span></button>
      </div>
      <div class="k-spec__grid" style="flex:1 1 200px;min-width:0;grid-template-columns:56px minmax(0,1fr);gap:8px 12px">
        {mini('Rest', 'clinics.md')}
        {mini('Hover', 'clinics.md', row_cls=' is-hover')}
        {mini('Pressed', 'clinics.md', row_cls=' is-active')}
        {mini('Selected', 'patients.md', sel=True)}
        {mini('Focus', 'clinics.md', row_cls=' is-focus')}
        {mini('Changed', 'brief.md', marks='<span class="k-filetree__marks">' + MARK_CHANGED + '</span>')}
        {mini('Live', 'invoices.md', li_cls=' is-live', marks='<span class="k-filetree__marks">' + MARK_LIVE + '</span>')}
        {mini('Cooling', 'receipts.md', row_cls=' is-fresh')}
      </div>
    </div>'''
ft_script = FIT_JS + r'''
var NEXT = {};
function items(tree) { return [].filter.call(tree.querySelectorAll('[role=treeitem]'), function (li) { return !li.parentNode.closest('[aria-expanded="false"]'); }); }
function focusItem(tree, li) { tree.querySelectorAll('[role=treeitem]').forEach(function (x) { x.tabIndex = -1; }); li.tabIndex = 0; li.focus(); }
function toggle(li, open) {
  var was = li.getAttribute('aria-expanded') === 'true'; if (open === undefined) open = !was; if (open === was) return;
  li.setAttribute('aria-expanded', String(open));
  if (open) { var g = li.querySelector(':scope > .k-filetree__group'); g.classList.add('is-revealing'); g.addEventListener('animationend', function f(e) { if (e.target !== g) return; g.classList.remove('is-revealing'); g.removeEventListener('animationend', f); }); kFit(); }
}
function select(tree, li) { tree.querySelectorAll('[aria-selected]').forEach(function (x) { x.setAttribute('aria-selected', 'false'); }); li.setAttribute('aria-selected', 'true'); }
document.addEventListener('click', function (e) {
  var row = e.target.closest('.k-filetree__row'), tree = row && row.closest('[role=tree]'); if (!tree) return;
  var li = row.parentNode; focusItem(tree, li);
  if (li.hasAttribute('aria-expanded')) toggle(li); else select(tree, li);
});
document.addEventListener('keydown', function (e) {
  var li = e.target; if (!li.matches || !li.matches('[role=treeitem]')) return;
  var tree = li.closest('[role=tree]'), vis = items(tree), i = vis.indexOf(li), k = e.key, folder = li.hasAttribute('aria-expanded'), open = li.getAttribute('aria-expanded') === 'true', t = null;
  if (k === 'ArrowDown') t = vis[i + 1]; else if (k === 'ArrowUp') t = vis[i - 1]; else if (k === 'Home') t = vis[0]; else if (k === 'End') t = vis[vis.length - 1];
  else if (k === 'ArrowRight') { if (folder && !open) toggle(li, true); else if (folder) t = li.querySelector('[role=treeitem]'); else return; }
  else if (k === 'ArrowLeft') { if (folder && open) toggle(li, false); else t = li.parentNode.closest('[role=treeitem]'); }
  else if (k === 'Enter' || k === ' ') { if (folder) toggle(li); else select(tree, li); }
  else return;
  e.preventDefault(); if (t) focusItem(tree, t);
});
var MARK_CHANGED = ''' + json.dumps(MARK_CHANGED) + r''', MARK_LIVE = ''' + json.dumps(MARK_LIVE) + r''';
function nameHtml(n) { var j = n.indexOf('.'); return '<span class="k-filetree__name" data-full="' + n + '">' + n.slice(0, j) + '<span class="k-filetree__ext">' + n.slice(j) + '</span></span>'; }
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-demo="write"]'); if (!b || b.getAttribute('aria-disabled')) return;
  var pane = b.closest('[data-theme]'), tree = pane.querySelector('[role=tree]'), dir = tree.querySelector('[data-path$="modules"]'), list = dir.querySelector(':scope > .k-filetree__group');
  var q = NEXT[pane.dataset.theme] = NEXT[pane.dataset.theme] || ['reminders.md', 'receipts.md', 'refunds.md'];
  var done = tree.querySelector('.is-live');
  if (done) { done.classList.remove('is-live'); done.querySelector('.k-filetree__marks').innerHTML = MARK_CHANGED; done.classList.add('is-cooling'); setTimeout(function () { done.classList.remove('is-cooling'); }, 1600); }
  var name = q.shift(), li = document.createElement('li');
  li.className = 'k-filetree__item is-live is-arriving'; li.setAttribute('role', 'treeitem'); li.setAttribute('aria-selected', 'false'); li.tabIndex = -1; li.style.setProperty('--d', 2); li.dataset.path = 'harbour-clinics/modules/' + name;
  li.setAttribute('aria-level', 3);
  li.innerHTML = '<div class="k-filetree__row"><span class="k-filetree__spacer"></span>' + Kiln.icon('file-text', 'k-i--sm k-filetree__icon') + nameHtml(name) + '<span class="k-filetree__marks">' + MARK_LIVE + '</span></div>';
  list.appendChild(li); toggle(dir, true); kFit(); setTimeout(function () { li.classList.remove('is-arriving'); }, 1600);
  if (!q.length) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', 'Every file is written'); }
});'''

write('FileTree', spec(marker('FileTree', 'The spec folder · keys · live and changed files · long names'), ft_body, ft_script), '''
# FileTree

The file tree lists a project's generated spec folder in Technical view: folders that fold, files with a type icon, the file you are reading, the file Studio is writing right now, and the files that changed since the previous version.

## Anatomy
- **Rows** are 28px (`control-sm`) with `radius-sm`, a 14px caret (folders only), a 14px type icon, the name in mono (`code-sm`, 12/18), and marks on the right.
- **Names:** the stem is in the row colour, the suffixes are `text-muted` (`appointment-reminders` bright, `.workflow.json` quiet). A long name truncates at its end with an ellipsis (`appointment-reminders.wo…`); the type icon still says what it is, and while clipped the name carries the full text in `data-tip`.
- **Icons:** `folder` / `folder-open` for folders, `file-text` for markdown, `brackets-curly` for JSON, `file-code` for anything else Studio writes.
- **Indentation** is 16px per level. A 1px `line` guide runs under each open folder's caret; it becomes `line-strong` while the pointer is over the tree, and rows paint over it.
- **Marks:** the live dot (`k-live`) means Studio is writing that file; a 6px hollow ring in `text-muted` means it differs from the previous version. Both have a tooltip and a hidden word. A closed folder shows the marks of what it holds.

## States
- **Rest:** `text-secondary`.
- **Hover:** `surface-hover` fill, `text`; fine pointers only (`dur-hover`).
- **Pressed:** `surface-active` fill, and the row scales to 0.985 over `dur-press`.
- **Selected:** `surface-active` fill, `ink` text and icon, `aria-selected="true"`.
- **Focus:** the 2px `focus` ring at a 2px offset on the focused row (not its whole branch).
- **Live:** the file icon turns `ember-text` and the ember dot shows. Both go the moment the file is finished.
- **Cooling** (just written): `ember-soft` fades to nothing over `dur-highlight` with `ease-cool`.
- **Changed:** the hollow ring. Never colour alone.

## Motion
- **Open a folder:** the caret turns 90deg over `dur-hover` with `ease-out`, and the children fade in while rising 4px, also in `dur-hover`. Closing is instant. Nothing animates height.
- **Moving between files** with the arrows never animates.
- **A file arriving:** a 4px rise and fade (`dur-enter`), then the tint **cools** over `dur-highlight`. The previous live file cools the same way as its dot goes.
- Reduced motion: the caret does not turn and nothing rises; the fades stay.

## Simple vs Technical
Technical only. In Simple, the Plan view says the same in words and there is no file list.

## Accessibility
`role="tree"` with `treeitem` children, `aria-level`, `aria-expanded` on folders and `aria-selected` on files; nested lists are `role="group"`. One item is in the tab order (roving `tabindex`). Keys: Up and Down move, Right opens a folder or steps in, Left closes it or steps out, Home and End jump, Enter or Space opens the file or toggles the folder. Marks carry a hidden word.

## Writing
Real file names as they are on disk, never a friendly title. No counts on folders, no captions. Tooltips: "Writing", "Changed since version 1".

## Markup
```html
<ul class="k-filetree" role="tree" aria-label="Spec files">
  <li class="k-filetree__item" role="treeitem" aria-level="1" aria-expanded="true" style="--d:0">
    <div class="k-filetree__row">
      <svg class="k-i k-i--sm k-filetree__caret"><use href="#ph-caret-right"/></svg>
      <svg class="k-i k-i--sm k-filetree__icon k-filetree__icon--closed"><use href="#ph-folder"/></svg>
      <svg class="k-i k-i--sm k-filetree__icon k-filetree__icon--open"><use href="#ph-folder-open"/></svg>
      <span class="k-filetree__name" data-full="workflows">workflows</span>
    </div>
    <ul class="k-filetree__group" role="group">
      <li class="k-filetree__item is-live" role="treeitem" aria-level="2" aria-selected="false" style="--d:1">
        <div class="k-filetree__row"><span class="k-filetree__spacer"></span>
          <svg class="k-i k-i--sm k-filetree__icon"><use href="#ph-brackets-curly"/></svg>
          <span class="k-filetree__name" data-full="appointment-reminders.workflow.json">appointment-reminders<span class="k-filetree__ext">.workflow.json</span></span>
          <span class="k-filetree__marks"><span class="k-filetree__mark" data-tip="Writing"><span class="k-live"></span></span></span>
        </div>
      </li>
    </ul>
  </li>
</ul>
```
`--d` is the depth (0 at the root). The host sets `data-tip` from `data-full` while the name is clipped.
''')

# ======================================================================== CodeBlock
TOK = re.compile(r'("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|\b(true|false|null)\b|([{}\[\],:])|(\s+)|(.)')


def jl(s):
    out = []
    for m in TOK.finditer(s):
        st, colon, num, kw, pun, ws, other = m.groups()
        if st is not None:
            e = html.escape(st, quote=False)
            if colon: out.append(f'<span class="k-code__key">{e}</span><span class="k-code__pun">{colon}</span>')
            elif st.startswith('"$'): out.append(f'<span class="k-code__hot">{e}</span>')
            else: out.append(f'<span class="k-code__str">{e}</span>')
        elif num is not None: out.append(f'<span class="k-code__num">{num}</span>')
        elif kw is not None: out.append(f'<span class="k-code__kw">{kw}</span>')
        elif pun is not None: out.append(f'<span class="k-code__pun">{pun}</span>')
        else: out.append(html.escape(m.group(0), quote=False))
    return ''.join(out)


def line(n, text, hl=jl, extra='', tail=''):
    return f'<span class="k-code__line{extra}"><span class="k-code__ln" data-n="{n}"></span><span class="k-code__txt">{hl(text)}{tail}</span></span>'


def dline(kind, old, new, text):
    cls = {'add': ' k-code__line--add', 'rm': ' k-code__line--rm', 'ctx': ' k-code__line--ctx'}[kind]
    sign = {'add': '+', 'rm': '−', 'ctx': ''}[kind]
    sr = {'add': '<span class="k-sr">added: </span>', 'rm': '<span class="k-sr">removed: </span>', 'ctx': ''}[kind]
    return (f'<span class="k-code__line{cls}"><span class="k-code__ln" data-n="{old if old else ""}"></span><span class="k-code__ln" data-n="{new if new else ""}"></span>'
            f'<span class="k-code__sign" data-s="{sign}"></span><span class="k-code__txt">{sr}{jl(text)}</span></span>')


REMIND = '''{
  "kind": "schedule",
  "name": "appointmentReminders",
  "subject": "Appointment",
  "when": { "before": "startsAt", "offsets": ["P1D", "PT2H"] },
  "where": { "state": "BOOKED", "patient.email": { "not": null } },
  "effects": [
    { "notify": { "to": "$row.patient.user", "template": "appointment-reminder", "channels": ["email", "sms"] } },
    { "set": { "reminderSentAt": "$now" } }
  ]
}'''.split('\n')

INV = '''{
  "kind": "stateMachine",
  "name": "invoiceFlow",
  "subject": "Invoice",
  "initial": "DRAFT",
  "states": ["DRAFT", "SENT", "PAID", "OVERDUE"],
  "final": ["PAID"],
  "transitions": [
    {
      "action": "send",
      "from": "DRAFT",
      "to": "SENT",
      "roles": "@STAFF",
      "effects": [
        { "notify": { "to": "$row.patient.user" } }
      ]
    },
    {
      "action": "markPaid",
      "from": ["SENT", "OVERDUE"],
      "to": "PAID",
      "roles": "@STAFF"
    }
  ]
}'''.split('\n')

DIFF = [
    ('ctx', '  "name": "appointmentFlow",'), ('ctx', '  "subject": "Appointment",'),
    ('rm', '  "initial": "REQUESTED",'), ('rm', '  "states": ["REQUESTED", "CONFIRMED", "CANCELLED", "DONE"],'), ('rm', '  "final": ["CANCELLED", "DONE"],'),
    ('add', '  "initial": "BOOKED",'), ('add', '  "states": ["BOOKED", "CHECKED_IN", "SEEN", "MISSED", "CANCELLED"],'), ('add', '  "final": ["SEEN", "MISSED", "CANCELLED"],'),
    ('ctx', '  "transitions": ['),
    ('rm', '    { "action": "confirm", "from": "REQUESTED", "to": "CONFIRMED", "roles": "@STAFF" },'),
    ('add', '    { "action": "checkIn", "from": "BOOKED", "to": "CHECKED_IN", "roles": "@STAFF" },'),
    ('ctx', '    { "action": "finish", "from": "CHECKED_IN", "to": "SEEN", "roles": "PHYSIO" },'),
]


def diff_lines():
    o, n, out = 3, 3, []
    for k, t in DIFF:
        out.append(dline(k, o if k != 'add' else 0, n if k != 'rm' else 0, t))
        if k != 'add': o += 1
        if k != 'rm': n += 1
    return ''.join(out)


COPYBTN = iconbtn('k-code__copy', 'copy', 'Copy', ' data-copy')
COPY_WAIT = iconbtn('k-code__copy', 'copy', 'Ready when the file is written', ' data-copy aria-disabled="true"')


def code_head(path, icon, right=''):
    return f'<div class="k-code__head">{I(icon)}{path_parts("k-code", path)}{right}</div>'


cb_body = f'''    <div class="k-spec__cell" style="width:100%">
      {lab('File')}
      <figure class="k-code">
        {code_head('specs/harbour-clinics/workflows/appointment-reminders.workflow.json', 'brackets-curly', COPYBTN)}
        <div class="k-code__scroll" tabindex="0" role="region" aria-label="appointment-reminders.workflow.json"><pre class="k-code__pre"><code class="k-code__code">{''.join(line(i + 1, t) for i, t in enumerate(REMIND))}</code></pre></div>
      </figure>
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Writing')}
      <figure class="k-code" data-streaming data-stream>
        {code_head('workflows/invoice.workflow.json', 'brackets-curly', '<span class="k-code__status"><span class="k-live"></span>Writing</span>' + COPY_WAIT)}
        <div class="k-code__scroll" tabindex="0" role="region" aria-label="invoice.workflow.json, being written" style="--k-code-max:208px"><pre class="k-code__pre"><code class="k-code__code">{''.join(line(i + 1, t) for i, t in enumerate(INV[:14]))}{line(15, INV[14], tail='<span class="k-code__caret"></span>')}</code></pre></div>
      </figure>
      <button class="k-btn k-btn--secondary k-btn--sm" data-demo="stream"><span class="k-btn__label">Replay</span></button>
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Diff')}
      <figure class="k-code k-code--diff">
        {code_head('workflows/appointment.workflow.json', 'git-diff', '<span class="k-code__stat k-num" data-tip="4 added · 4 removed"><span class="k-code__plus">+4</span><span class="k-code__minus">−4</span></span>' + COPYBTN)}
        <div class="k-code__scroll" tabindex="0" role="region" aria-label="Changes to appointment.workflow.json"><pre class="k-code__pre"><code class="k-code__code">{diff_lines()}</code></pre></div>
      </figure>
    </div>'''
cb_script = COPY_JS + '\n' + FIT_JS + r'''
document.querySelectorAll('[data-stream] .k-code__scroll').forEach(function (s) { s.scrollTop = 1e5; });
var STREAM = ''' + json.dumps([jl(t) for t in INV]) + r''';
document.addEventListener('click', function (e) {
  var c = e.target.closest('[data-copy]');
  if (c) { var fig = c.closest('.k-code'); kCopy(c, [].map.call(fig.querySelectorAll('.k-code__line'), function (l) { var s = l.querySelector('[data-s]'); return (s ? s.dataset.s + ' ' : '') + l.querySelector('.k-code__txt').textContent; }).join('\n')); return; }
  var b = e.target.closest('[data-demo="stream"]'); if (!b || b.dataset.busy) return; b.dataset.busy = 1; b.setAttribute('aria-disabled', 'true');
  var fig = b.parentNode.querySelector('[data-stream]'), code = fig.querySelector('.k-code__code'), copy = fig.querySelector('[data-copy]'), n = 0;
  code.innerHTML = ''; fig.setAttribute('data-streaming', ''); copy.setAttribute('aria-disabled', 'true'); copy.setAttribute('data-tip', 'Ready when the file is written');
  var t = setInterval(function () {
    var old = code.querySelector('.k-code__caret'); if (old) old.remove();
    var l = document.createElement('span'); l.className = 'k-code__line is-new';
    l.innerHTML = '<span class="k-code__ln" data-n="' + (n + 1) + '"></span><span class="k-code__txt">' + STREAM[n] + '</span>';
    code.appendChild(l); n++; fig.querySelector('.k-code__scroll').scrollTop = 1e5;
    if (n < STREAM.length) l.querySelector('.k-code__txt').insertAdjacentHTML('beforeend', '<span class="k-code__caret"></span>');
    else { clearInterval(t); fig.removeAttribute('data-streaming'); copy.removeAttribute('aria-disabled'); copy.setAttribute('data-tip', 'Copy'); delete b.dataset.busy; b.removeAttribute('aria-disabled'); }
  }, 130);
});'''

write('CodeBlock', spec(marker('CodeBlock', 'A file · streaming with a caret · diff · long paths and lines'), cb_body, cb_script), '''
# CodeBlock

A code block shows one generated file or snippet in Technical view: its path, a Copy icon button, line numbers, a quiet syntax palette, and two special states, streaming while Studio writes and a diff against an earlier version.

## Anatomy
- **Header** (36px): a file-type icon, the path in mono (`code-sm`), and a Copy icon button (`k-iconbtn`, tooltip "Copy"). The icon and the extension say the language, so there is no language chip.
- **Path:** folders in `text-muted`, the file name in `text`. It truncates in the middle: the folders give way first, from the left (`…/workflows/appointment-reminders.workflow.json`), and only then the file name, at its end. While clipped it carries the full path in `data-tip`.
- **Body** on `surface-sunken` inside a `radius-lg` frame with a `line` ring. Code is mono 13/20; line numbers are 12px in `text-subtle`, in a sticky column so they stay put while you scroll sideways, and drawn by CSS so they are never copied.
- **Long lines scroll sideways** (`white-space: pre`, thin scrollbar). A line is never wrapped.
- **Palette**, tokens only: `ink` for `true`, `false`, `null`; `text-secondary` for keys; `success` for strings; `warning` for numbers; `text-muted` for punctuation; `ember-text` only for references Studio fills in (`"$row.patient.user"`).

## States
- **Copy:** rest, hover, pressed and focus follow IconButton. **Copied:** the icon crossfades with a 2px blur to a check and back after 1.6s; the tooltip says "Copied".
- **Streaming** (`data-streaming`): an ember dot and "Writing" in `ember-text` sit before Copy, and Copy is `aria-disabled` with the tooltip "Ready when the file is written". Each new line rises 4px and fades in over `dur-enter` while an `ember-soft` tint cools over `dur-highlight`; an ember caret breathes at the end of the last line. When Studio finishes, the caret and the status go.
- **Diff** (`k-code--diff`): two number columns (old, new), a sign column, added lines on `success-soft` with `+` in `success`, removed lines on `danger-soft` with `−` in `danger`, unchanged lines in `text-muted`. The sign and a hidden "added:" or "removed:" word carry it too. The header shows the totals (`+4 −4`), with the words in the tooltip.
- **Focus** on the scrolling body: the ring sits inside its edge (`outline-offset: -2px`).

## Motion
Streaming lines: **stagger** (about `dur-stream` × 2 apart), rise 4px, then **cool**. The caret breathes only while Studio writes. Copy: **crossfade** with a 2px blur. Reduced motion: lines fade without rising and the caret stays solid.

## Simple vs Technical
Technical only. In Simple, the same file is a sentence or a card, and "Show technical details" opens this block.

## Accessibility
The body is a focusable `role="region"` labelled with the file name, so the sideways scroll works from the keyboard. Copy has an `aria-label`. Line numbers and diff signs come from CSS. A streaming block is not a live region; "Writing" is plain text.

## Writing
Header paths are real paths. Streaming says "Writing". No captions, no language chip.

## Markup
```html
<figure class="k-code">
  <div class="k-code__head">
    <svg class="k-i"><use href="#ph-brackets-curly"/></svg>
    <span class="k-code__path" data-full="specs/harbour-clinics/workflows/appointment-reminders.workflow.json">
      <span class="k-code__dir" data-clip>specs/harbour-clinics/workflows/&lrm;</span><span class="k-code__file" data-clip>appointment-reminders.workflow.json</span>
    </span>
    <button class="k-iconbtn k-code__copy" aria-label="Copy" data-tip="Copy"><svg class="k-i"><use href="#ph-copy"/></svg></button>
  </div>
  <div class="k-code__scroll" tabindex="0" role="region" aria-label="appointment-reminders.workflow.json">
    <pre class="k-code__pre"><code class="k-code__code">
      <span class="k-code__line"><span class="k-code__ln" data-n="1"></span><span class="k-code__txt"><span class="k-code__pun">{</span></span></span>
    </code></pre>
  </div>
</figure>
```
The `&lrm;` after the last slash keeps it on the right while the folders truncate from the left. For a diff add `k-code--diff`, a second `k-code__ln`, a `k-code__sign data-s="+"` and `k-code__line--add`, `--rm` or `--ctx`.
''')

# ======================================================================== SpecDoc
C = lambda s: f'<code class="k-specdoc__c">{s}</code>'
MERMAID = ['stateDiagram-v2', '  [*] --> Booked', '  Booked --> CheckedIn: check in', '  CheckedIn --> Seen: finish', '  Booked --> Cancelled: cancel', '  Booked --> Missed: no show', '  Seen --> [*]']


def mm(s):
    if s.startswith('stateDiagram'): return f'<span class="k-code__kw">{s}</span>'
    body, _, lab_ = s.partition(': ')
    body = html.escape(body, quote=False).replace('--&gt;', '<span class="k-code__pun">--&gt;</span>').replace('[*]', '<span class="k-code__pun">[*]</span>')
    return body + (f'<span class="k-code__pun">:</span> <span class="k-code__str">{lab_}</span>' if lab_ else '')


def chev(d, x, y):  # an open arrowhead, drawn as a path so the figure needs no ids (Kiln.spec() strips them)
    pts = {'r': f'M{x - 6} {y - 4.5} L{x} {y} L{x - 6} {y + 4.5}', 'd': f'M{x - 4.5} {y - 6} L{x} {y} L{x + 4.5} {y - 6}'}[d]
    return f'<path class="k-specdoc__edge" d="{pts}"/>'


def node(x, y, w, label):
    return f'<rect class="k-specdoc__node" x="{x}" y="{y}" width="{w}" height="32" rx="8"/><text class="k-specdoc__nl" x="{x + w / 2}" y="{y + 16.5}">{label}</text>'


DIAGRAM = f'''<svg class="k-specdoc__diagram" viewBox="0 0 560 152" role="img" aria-label="Appointment states. A booked appointment is checked in, then seen. A booked appointment can also be cancelled, or missed.">
  <circle class="k-specdoc__start" cx="20" cy="46" r="5"/>
  <path class="k-specdoc__edge" d="M25 46 H44"/>{chev('r', 44, 46)}
  {node(44, 30, 92, 'Booked')}{node(224, 30, 92, 'Checked in')}{node(404, 30, 92, 'Seen')}
  <path class="k-specdoc__edge" d="M136 46 H224"/>{chev('r', 224, 46)}<text class="k-specdoc__el" x="180" y="37" text-anchor="middle">check in</text>
  <path class="k-specdoc__edge" d="M316 46 H404"/>{chev('r', 404, 46)}<text class="k-specdoc__el" x="360" y="37" text-anchor="middle">finish</text>
  <path class="k-specdoc__edge" d="M496 46 H529"/>{chev('r', 529, 46)}
  <circle class="k-specdoc__end" cx="536" cy="46" r="7"/><circle class="k-specdoc__end-dot" cx="536" cy="46" r="3.5"/>
  {node(44, 104, 72, 'Cancelled')}{node(224, 104, 72, 'Missed')}
  <path class="k-specdoc__edge" d="M80 62 V104"/>{chev('d', 80, 104)}<text class="k-specdoc__el" x="72" y="87" text-anchor="end">cancel</text>
  <path class="k-specdoc__edge" d="M128 62 V112 Q128 120 136 120 H224"/>{chev('r', 224, 120)}<text class="k-specdoc__el" x="176" y="112" text-anchor="middle">no show</text>
</svg>'''

VERS = [(3, 'Today 10:42', 'Added the missed state'), (2, '5 Nov 09:15', 'Added the 24 hour rule'), (1, '4 Nov 16:30', 'First draft')]
opts = ''.join(
    f'<button class="k-specdoc__opt" role="option" aria-selected="{str(v == 3).lower()}" data-v="{v}">{I("check", "k-i--sm")}'
    f'<span class="k-specdoc__opt-t">Version {v}</span><span class="k-specdoc__opt-w">{when}</span><span class="k-specdoc__opt-d">{what}</span></button>' for v, when, what in VERS)
COMPARE_TIP = 'Compare with version 1'

SD_DOC = f'''<article class="k-specdoc__doc">
          <h1 class="k-specdoc__h1">Appointments</h1>
          <p class="k-specdoc__p k-specdoc__lead">One visit by one patient, at one clinic, at one time.</p>
          <h2 class="k-specdoc__h2">States</h2>
          <p class="k-specdoc__p">An appointment changes state only through the actions below. <del class="k-specdoc__rm">Cancelling is always allowed.</del> <ins class="k-specdoc__add"><span class="k-sr">Added: </span>A patient can cancel up to 24 hours before the visit.</ins></p>
          <figure class="k-specdoc__fig" data-diagram>
            <div class="k-specdoc__figbar">{I('graph', 'k-i--sm')}<b>Appointment states</b>{iconbtn('k-iconbtn--xs', 'code', 'Show the source', ' data-src aria-pressed="false"')}</div>
            <div class="k-specdoc__canvas" tabindex="0" role="region" aria-label="Appointment states">{DIAGRAM}</div>
            <div class="k-specdoc__src"><div class="k-code k-code--bare"><div class="k-code__scroll" tabindex="0" role="region" aria-label="Diagram source"><pre class="k-code__pre"><code class="k-code__code">{''.join(line(i + 1, s, hl=mm) for i, s in enumerate(MERMAID))}</code></pre></div></div></div>
          </figure>
          <h2 class="k-specdoc__h2">Fields</h2>
          <div class="k-specdoc__tablewrap" tabindex="0" role="region" aria-label="Fields"><table class="k-specdoc__table">
            <thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Holds</th></tr></thead>
            <tbody>
              <tr><td>{C('starts_at')}</td><td>{C('timestamptz')}</td><td>When the visit begins</td></tr>
              <tr><td>{C('patient_id')}</td><td>{C('uuid → patients.id')}</td><td>Who is coming</td></tr>
              <tr><td>{C('clinic_id')}</td><td>{C('uuid → clinics.id')}</td><td>Where the visit happens</td></tr>
              <tr><td>{C('state')}</td><td>{C('enum')}</td><td>Booked, checked in, seen, missed or cancelled</td></tr>
              <tr class="k-specdoc__add-row"><td>{C('missed_at')}</td><td>{C('timestamptz')}</td><td><span class="k-sr">Added: </span>When a visit counted as missed</td></tr>
            </tbody>
          </table></div>
          <h2 class="k-specdoc__h2">Rules</h2>
          <ul class="k-specdoc__list">
            <li>The front desk books, moves and checks people in.</li>
            <li>Moving a visit keeps its history.</li>
            <li><ins class="k-specdoc__add"><span class="k-sr">Added: </span>A missed visit adds the no-show fee to the next invoice.</ins></li>
          </ul>
          <h3 class="k-specdoc__h3">Where it shows up</h3>
          <p class="k-specdoc__p">{C('/today')} lists a clinic's visits in time order.</p>
        </article>'''

sd_body = f'''    <div class="k-specdoc" data-doc>
      <header class="k-specdoc__head">
        {I('file-text')}{path_parts('k-specdoc', 'specs/harbour-clinics/modules/appointments.md')}
        <div class="k-specdoc__pick">
          <button class="k-btn k-btn--secondary k-btn--sm" aria-haspopup="listbox" aria-expanded="false"><span class="k-btn__label"><span data-ver>Version 3</span>{I('caret-up-down', 'k-i--sm')}</span></button>
          <div class="k-specdoc__menu" role="listbox" aria-label="Versions">{opts}</div>
        </div>
        {iconbtn('k-specdoc__compare', 'git-diff', COMPARE_TIP, ' aria-pressed="false"')}
      </header>
      <div class="k-specdoc__note" role="status">{I('git-diff', 'k-i--sm')}<span class="k-specdoc__plus k-num">+3</span><span class="k-specdoc__minus k-num">−1</span><span>since version 1</span></div>
      <div class="k-specdoc__body">
        {SD_DOC}
      </div>
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Empty')}
      <div class="k-specdoc"><div class="k-specdoc__empty"><span class="k-cinder" data-cinder="portrait" data-scale="2" data-mood="idle"></span><span>No spec yet</span></div></div>
    </div>'''
sd_script = FIT_JS + r'''
function menuOf(doc) { return doc.querySelector('.k-specdoc__menu'); }
function openMenu(doc, open) {
  var m = menuOf(doc), b = doc.querySelector('[aria-haspopup]'); if (!m) return;
  if (open) { m.setAttribute('data-open', ''); b.setAttribute('aria-expanded', 'true'); (m.querySelector('[aria-selected="true"]') || m.firstElementChild).focus(); }
  else { m.removeAttribute('data-open'); b.setAttribute('aria-expanded', 'false'); }
}
document.addEventListener('click', function (e) {
  var doc = e.target.closest('[data-doc]');
  document.querySelectorAll('[data-doc]').forEach(function (d) { if (d !== doc || !e.target.closest('.k-specdoc__pick')) openMenu(d, false); });
  if (!doc) return;
  var b = e.target.closest('[aria-haspopup]'); if (b) { openMenu(doc, !menuOf(doc).hasAttribute('data-open')); return; }
  var o = e.target.closest('.k-specdoc__opt');
  if (o) {
    menuOf(doc).querySelectorAll('.k-specdoc__opt').forEach(function (x) { x.setAttribute('aria-selected', String(x === o)); });
    doc.querySelector('[data-ver]').textContent = 'Version ' + o.dataset.v; openMenu(doc, false);
    var c = doc.querySelector('.k-specdoc__compare');
    if (o.dataset.v === '1') { doc.removeAttribute('data-compare'); c.setAttribute('aria-pressed', 'false'); c.setAttribute('aria-disabled', 'true'); c.setAttribute('data-tip', 'Nothing earlier to compare with'); }
    else { c.removeAttribute('aria-disabled'); c.setAttribute('data-tip', ''' + json.dumps(COMPARE_TIP) + r'''); }
    return;
  }
  var c = e.target.closest('.k-specdoc__compare');
  if (c && !c.getAttribute('aria-disabled')) { var on = c.getAttribute('aria-pressed') !== 'true'; c.setAttribute('aria-pressed', String(on)); if (on) doc.setAttribute('data-compare', ''); else doc.removeAttribute('data-compare'); return; }
  var s = e.target.closest('[data-src]');
  if (s) { var fig = s.closest('.k-specdoc__fig'), on = !fig.hasAttribute('data-source'); if (on) fig.setAttribute('data-source', ''); else fig.removeAttribute('data-source'); s.setAttribute('aria-pressed', String(on)); }
});
document.addEventListener('keydown', function (e) {
  var doc = e.target.closest && e.target.closest('[data-doc]'); if (!doc) return;
  if (e.key === 'Escape' && menuOf(doc).hasAttribute('data-open')) { openMenu(doc, false); doc.querySelector('[aria-haspopup]').focus(); }
  var o = e.target.closest('.k-specdoc__opt'); if (!o) return;
  var all = [].slice.call(menuOf(doc).querySelectorAll('.k-specdoc__opt')), i = all.indexOf(o);
  if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(i + 1, all.length - 1)].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(i - 1, 0)].focus(); }
});'''

write('SpecDoc', spec(marker('SpecDoc', 'A generated markdown spec · table · state diagram · versions and compare · empty', 1400), sd_body, sd_script), '''
# SpecDoc

SpecDoc is the reading view for one generated markdown file in Technical view: a comfortable column of prose, tables, code spans and diagrams, with a version picker and a Compare toggle in its header.

## Anatomy
- **Header** (`topbar-height`, 44px): the file icon, the path in mono (folders in `text-muted`, the file in `text`; it truncates in the middle like CodeBlock's and carries the full path in `data-tip` while clipped), a version picker (small secondary button) and a Compare icon button (`git-diff`, tooltip "Compare with version 1").
- **Reading column:** `max-width: 68ch`, centred, 15/23 in `text`, with `text-wrap: pretty`. The file title in `display` (32/38), section headings in `title` (20/26), sub-sections in `heading` (15/22 at 600), all in `ink`.
- **Code spans:** mono 12/18 on `surface-sunken` with a `line` ring and `radius-xs`; they never wrap.
- **Tables** sit in a `radius-lg` frame with a `line` ring: a `surface-sunken` header row, 13/18 cells, hairlines between rows. Below 440px they scroll sideways inside their frame; the page never widens.
- **Diagram figure:** a frame on `surface-sunken` with a 32px bar (icon, title, and an icon button that shows the source as a bare CodeBlock). The state diagram is an SVG drawn with tokens only: nodes on `surface` with a `line-strong` edge and `ink` labels, edges in `text-subtle`, transition names in mono `text-muted`. It keeps its natural size (labels stay 12px) and scrolls sideways in a narrow panel instead of shrinking.
- **Narrow** (the panel under 560px): the body padding drops from 32px to 20px, by container query.

## States
- **Version picker:** the list is `surface-raised` with `shadow-overlay` and `radius-xl`; items are `radius-md` (12 minus the 4px inset): a check on the one you are viewing, "Version 3", the time on the right in `text-muted`, and what changed in a few words under it.
- **Compare** (`aria-pressed`): the icon button takes `surface-active` and `ink`; a note bar appears under the header with the totals, `+3` in `success` and `−1` in `danger`, "since version 1". Added text goes on `success-soft`, removed text on `danger-soft` and struck through, and an added table row gets a `+` in `success`. Added and removed text carry a hidden "Added:" word. Picking version 1 turns Compare off and makes it `aria-disabled`, with the tooltip "Nothing earlier to compare with".
- **Empty:** before the plan is approved there is no spec. The frame holds Cinder (portrait, idle, scale 2) over "No spec yet" in `text-muted`. Nothing else.
- **Focus, hover, pressed:** as Button and IconButton. Menu items hover to `surface-hover` and press to `surface-active`.

## Motion
- **The version list** opens origin-aware from the top right: opacity and `scale(.97)` to 1 over `dur-base` with `ease-out`; it leaves faster (`dur-exit`).
- **Compare** fades the note bar in (`dur-base`); the highlights appear at once.
- Switching between the diagram and its source never animates. Reduced motion: the list only fades.

## Simple vs Technical
Technical only. In Simple the person reads the plan in words; "Show technical details" opens this document.

## Accessibility
The picker is a button with `aria-haspopup="listbox"` and `aria-expanded`; items are `role="option"` with `aria-selected`; Up and Down move, Enter picks, Esc closes and returns focus. Compare is a toggle with `aria-pressed` and an `aria-label`; the note bar is `role="status"`. The diagram has `role="img"` and a sentence as its label. Cinder is decorative; "No spec yet" is the text.

## Writing
Version rows: "Version 2", a time, and what changed in a few words ("Added the 24 hour rule"), never "v2" or a hash. The empty state is three words.

## Markup
```html
<div class="k-specdoc">
  <header class="k-specdoc__head">…path, version picker, compare…</header>
  <div class="k-specdoc__note" role="status">…</div>
  <div class="k-specdoc__body"><article class="k-specdoc__doc">
    <h1 class="k-specdoc__h1">Appointments</h1>
    <p class="k-specdoc__p">…<code class="k-specdoc__c">starts_at</code>…</p>
    <figure class="k-specdoc__fig"><div class="k-specdoc__figbar">…</div><div class="k-specdoc__canvas"><svg class="k-specdoc__diagram">…</svg></div></figure>
  </article></div>
</div>
<div class="k-specdoc"><div class="k-specdoc__empty"><span class="k-cinder" data-cinder="portrait" data-scale="2" data-mood="idle"></span><span>No spec yet</span></div></div>
```
Add `data-compare` to `.k-specdoc` to show `ins.k-specdoc__add`, `del.k-specdoc__rm` and `tr.k-specdoc__add-row`.
''')

# ======================================================================== SchemaTable
COLS = [  # name, type, optional, default, relation, primary key, fresh
    ('id', 'uuid', 0, 'uuid()', None, 1, 0),
    ('patient_id', 'uuid', 0, None, ('patients', 'id'), 0, 0),
    ('clinic_id', 'uuid', 0, None, ('clinics', 'id'), 0, 0),
    ('starts_at', 'timestamptz', 0, None, None, 0, 0),
    ('state', 'enum', 0, "'booked'", None, 0, 0),
    ('note', 'text', 1, None, None, 0, 0),
    ('appointment_reminder_sent_at', 'timestamptz', 1, None, None, 0, 0),
    ('missed_at', 'timestamptz', 1, None, None, 0, 1),
    ('no_show_fee', 'numeric(10,2)', 1, None, None, 0, 2),
]
IDX = [('appointments_pkey', 'id'), ('appointments_clinic_id_starts_at_idx', 'clinic_id, starts_at'), ('appointments_patient_id_idx', 'patient_id')]
COLGROUP = '<colgroup><col><col style="width:128px"><col style="width:96px"><col style="width:136px"></colgroup>'
OPT = '<span class="k-schema__opt" data-tip="Optional">?<span class="k-sr"> optional</span></span>'
PK = f'<span class="k-schema__pk" data-tip="Primary key">{I("key", "k-i--sm")}<span class="k-sr">primary key</span></span>'


def ref(rel, cls='', attrs=''):
    return f'<button class="k-schema__ref{cls}" data-tip="Open {rel[0]}"{attrs}>→ {rel[0]}.{rel[1]}</button>' if rel else ''


def schema_row(c, cls='', ref_cls='', ref_attrs=''):
    n, ty, opt, dflt, rel, pk, fresh = c
    cls = (cls + (' is-fresh' if fresh and not cls else '')).strip()
    return (f'<tr class="k-schema__row {cls}"{f" data-new={fresh}" if fresh else ""}><td class="k-schema__c-name" data-full="{n}">{n}{PK if pk else ""}</td>'
            f'<td data-full="{ty}">{ty}{OPT if opt else ""}</td><td>{dflt or ""}</td><td>{ref(rel, ref_cls, ref_attrs)}</td></tr>')


def schema(body_rows):
    idx = ''.join(f'<tr class="k-schema__row"><td class="k-schema__c-name" colspan="2" data-full="{a}">{a}</td><td colspan="2" data-full="{b}">{b}</td></tr>' for a, b in IDX)
    return f'''<section class="k-schema" data-table aria-label="appointments table">
        <header class="k-schema__head">{I('table')}<h3 class="k-schema__name">appointments</h3><span class="k-schema__meta" aria-live="polite"><span class="k-num">{len(COLS)}</span> columns</span>
          {iconbtn('k-schema__copy', 'copy', 'Copy for a developer', ' data-copy')}</header>
        <div class="k-schema__scroll"><table class="k-schema__table">{COLGROUP}
          <thead><tr><th scope="col">Column</th><th scope="col">Type</th><th scope="col">Default</th><th scope="col">Relation</th></tr></thead>
          <tbody>{body_rows}</tbody>
          <tbody><tr class="k-schema__sub"><th scope="colgroup" colspan="4">Indexes</th></tr>{idx}</tbody>
        </table></div>
      </section>'''


def one_row(label, c, **kw):  # the states need only Column, Type and Relation, so the name is never squeezed
    row = re.sub(r'<td></td>', '', schema_row(c, **kw), count=1)
    return f'{lab(label)}<div class="k-schema"><div class="k-schema__scroll"><table class="k-schema__table" style="min-width:360px"><colgroup><col><col style="width:128px"><col style="width:136px"></colgroup><tbody>{row}</tbody></table></div></div>'


sc_body = f'''    <div class="k-spec__cell" style="width:100%">
      {lab('Columns added')}
      {schema(''.join(schema_row(c) for c in COLS))}
      <button class="k-btn k-btn--secondary k-btn--sm" data-demo="replay"><span class="k-btn__label">Replay</span></button>
    </div>
    <div class="k-spec__grid" style="width:100%;grid-template-columns:56px minmax(0,1fr);gap:8px 12px">
      {one_row('Hover', ('clinic_id', 'uuid', 0, None, ('clinics', 'id'), 0, 0), cls='is-hover', ref_cls=' is-hover', ref_attrs=' tabindex="-1"')}
      {one_row('Pressed', ('invoice_id', 'uuid', 1, None, ('invoices', 'id'), 0, 0), ref_cls=' is-active', ref_attrs=' tabindex="-1"')}
      {one_row('Focus', ('physio_id', 'uuid', 1, None, ('staff', 'id'), 0, 0), ref_cls=' is-focus', ref_attrs=' tabindex="-1"')}
    </div>'''
sc_script = COPY_JS + '\n' + FIT_JS + r'''
document.addEventListener('click', function (e) {
  var c = e.target.closest('[data-copy]');
  if (c) { var t = c.closest('.k-schema'); kCopy(c, t.querySelector('.k-schema__name').textContent + '\n' + [].map.call(t.querySelectorAll('tbody tr'), function (r) { return [].map.call(r.cells, function (d) { return d.textContent.trim(); }).join(' | '); }).join('\n')); return; }
  var b = e.target.closest('[data-demo="replay"]'); if (!b) return;
  var t = b.parentNode.querySelector('[data-table]');
  t.querySelectorAll('[data-new]').forEach(function (r) { r.classList.remove('is-fresh', 'is-arriving'); r.style.setProperty('--i', r.dataset.new - 1); void r.offsetWidth; r.classList.add('is-arriving'); });
});'''

write('SchemaTable', spec(marker('SchemaTable', 'Columns, types, defaults, relations and indexes · new columns arrive and cool'), sc_body, sc_script), '''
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
''')

# ======================================================================== LogView
LOG = [
    ('phase', 'Checking', '12.4s'),
    ('10:42:07', 'info', 'Checking types with tsc --noEmit in apps/web'),
    ('10:42:11', 'info', 'Checked 214 files, no type errors'),
    ('10:42:11', 'info', 'Checking the API in apps/api'),
    ('10:42:17', 'warn', 'apps/web/src/app/today/page.tsx:3  Badge is imported but never used'),
    ('10:42:19', 'info', 'Checks passed: types'),
    ('phase', 'Seeding', '1.8s'),
    ('10:42:20', 'info', 'Creating 6 clinics: Harbour Quay, Westgate, Mill Road and 3 more'),
    ('10:42:20', 'info', 'Creating 48 patients'),
    ('10:42:21', 'info', 'Creating 212 appointments across 14 days'),
    ('10:42:21', 'warn', 'Skipped 2 invoices: the patient has no email address'),
    ('10:42:22', 'info', 'Created 37 invoices'),
    ('phase', 'Building', '38.2s'),
    ('10:42:23', 'info', 'next build: compiling 14 routes'),
    ('10:42:41', 'info', 'Compiled /today in 2.1s'),
    ('10:42:44', 'info', 'Compiled /patients and /patients/[id] in 3.4s'),
    ('10:43:01', 'info', 'Compiled /invoices in 1.7s'),
    ('10:43:02', 'warn', '/patients/[id] first load JS is 214 kB, over the 200 kB budget'),
    ('10:43:05', 'info', 'Production build finished: 14 pages in 38.2s'),
    ('phase', 'Crawling desktop', '8.1s'),
    ('10:43:06', 'info', 'Visiting /today at 1440 px wide'),
    ('10:43:07', 'info', '/today opened in 412 ms, no console errors'),
    ('10:43:08', 'info', 'Visiting /patients/[id] for Amina Yusuf'),
    ('10:43:09', 'info', '/patients/[id] opened in 601 ms, no console errors'),
    ('10:43:13', 'info', 'Desktop crawl finished: 8 visits, no errors'),
    ('phase', 'Crawling phone', None),
    ('10:43:14', 'info', 'Visiting /today at 390 px wide'),
    ('10:43:15', 'error', 'src/components/today/visit-row.tsx:22:9  Element is 412 px wide on a 390 px screen (/today, phone)'),
    ('10:43:16', 'info', 'Visiting /patients/[id] for Amina Yusuf'),
    ('10:43:17', 'error', "src/app/patients/[id]/page.tsx:58:14  Cannot read properties of undefined (reading 'nextVisit') at PatientPage (webpack-internal:///./src/app/patients/[id]/page.tsx:58:14)"),
]
NEXT_LOG = [
    ('info', 'Visiting /invoices at 390 px wide'), ('info', '/invoices opened in 462 ms, nothing wider than the screen'),
    ('info', 'Phone crawl finished: 6 visits, 2 errors'), ('phase', 'Crawling dark'),
    ('info', 'Visiting /today with the dark theme'), ('info', '/today opened in 398 ms, no console errors'),
    ('warn', '/patients/[id] has no dark variant for the visit chips'), ('info', 'Visiting /invoices with the dark theme'),
    ('info', '/invoices opened in 441 ms, no console errors'), ('info', 'Dark crawl finished: 4 visits, no errors'),
]
GLYPH = {'warn': 'warning', 'error': 'x-circle'}
WORD = {'warn': 'Warning', 'error': 'Error'}


def lvl(lv):  # info lines carry no glyph: the column stays, so every message starts on the same edge
    return f'<span class="k-log__lvl">{I(GLYPH[lv], "k-i--sm")}<span class="k-sr">{WORD[lv]}</span></span>' if lv in GLYPH else '<span class="k-log__lvl"></span>'


def log_el(item):
    if item[0] == 'phase':
        meta = f'<span class="k-num">{item[2]}</span>' if item[2] else ''
        return f'<div class="k-log__phase" role="separator" aria-label="{item[1]}"><span>{item[1]}</span><span class="k-log__rule"></span>{meta}</div>'
    t, lv, msg = item
    return f'<div class="k-log__line" data-level="{lv}"><time class="k-log__time">{t}</time>{lvl(lv)}<span class="k-log__msg">{html.escape(msg, quote=False)}</span></div>'


def count(lv, items):
    return sum(1 for x in items if x[0] != 'phase' and x[1] == lv)


def seg_item(f, icon, word, n, on=False):
    inner = f'All <span class="k-num" data-n="all">{n}</span>' if f == 'all' else f'{I(icon, "k-i--sm")}<span class="k-sr">{word}</span><span class="k-num" data-n="{f}">{n}</span>'
    tip = '' if f == 'all' else f' data-tip="{word}"'
    return f'<button class="k-seg__item" data-f="{f}" aria-pressed="{str(on).lower()}"{tip}>{inner}</button>'


def log_view(items, live=True, follow='on', h=None, demo=False):
    n = sum(1 for x in items if x[0] != 'phase')
    style = f' style="--k-log-h:{h}px"' if h else ''
    fattrs = f' data-follow-btn aria-pressed="{"true" if follow == "on" and live else "false"}"' + ('' if live else ' aria-disabled="true"')
    ftip = 'Follow' if live else 'The build has finished'
    return f'''<section class="k-log" data-theme="dark" data-filter="all" data-follow="{follow}"{" data-live" if live else ""}{" data-log" if demo else ""} aria-label="Build log">
      <header class="k-log__bar">
        <div class="k-seg k-seg--sm k-log__seg" role="group" aria-label="Show">{seg_item('all', '', 'All', n, True)}{seg_item('warn', 'warning', 'Warnings', count('warn', items))}{seg_item('error', 'x-circle', 'Errors', count('error', items))}</div>
        <span class="k-log__spacer"></span><span class="k-log__live"><span class="k-live"></span>Running</span>
        {iconbtn('k-log__follow', 'arrow-line-down', ftip, fattrs)}{iconbtn('k-log__copy', 'copy', 'Copy for a developer', ' data-copy')}
      </header>
      <div class="k-log__body" role="log" aria-live="off" tabindex="0" aria-label="Log lines"{style}>{''.join(log_el(i) for i in items)}<div class="k-log__empty" data-empty-msg>{I('check-circle')}<span>No errors</span></div></div>
      <div class="k-log__jump"><button class="k-btn k-btn--secondary k-btn--sm" data-jump><span class="k-btn__label">{I('arrow-down')}<span data-new>Latest</span></span></button></div>
    </section>'''


lv_body = f'''    <div class="k-spec__cell" style="width:100%">
      {lab('Running')}
      {log_view(LOG, demo=True, h=264)}
      <button class="k-btn k-btn--secondary k-btn--sm" data-demo="logs"><span class="k-btn__label">Stream</span></button>
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Scrolled up')}
      {log_view(LOG[:19], live=True, follow='off', h=168)}
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Finished')}
      {log_view(LOG, live=False, h=136)}
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Empty')}
      <section class="k-log" data-theme="dark" aria-label="Build log"><div class="k-log__none"><span class="k-cinder" data-cinder="portrait" data-scale="2" data-mood="idle"></span><span>No builds yet</span></div></section>
    </div>'''
lv_script = COPY_JS + r'''
var NEXT = ''' + json.dumps([[x[0], x[1]] for x in NEXT_LOG]) + r''';
var GL = { warn: 'warning', error: 'x-circle' }, WD = { warn: 'Warning', error: 'Error' };
function atEnd(b) { return b.scrollHeight - b.scrollTop - b.clientHeight < 24; }
function setFollow(log, on) {
  log.setAttribute('data-follow', on ? 'on' : 'off'); var fb = log.querySelector('[data-follow-btn]'); if (!fb.getAttribute('aria-disabled')) fb.setAttribute('aria-pressed', String(on));
  if (on) { var b = log.querySelector('.k-log__body'); b.scrollTop = b.scrollHeight; log.querySelector('[data-new]').textContent = 'Latest'; log._unseen = 0; }
}
function refresh(log) {
  var f = log.dataset.filter, body = log.querySelector('.k-log__body');
  var shown = f === 'all' ? body.querySelectorAll('.k-log__line').length : body.querySelectorAll('.k-log__line[data-level="' + f + '"]').length;
  if (shown) log.removeAttribute('data-empty'); else { log.setAttribute('data-empty', ''); log.querySelector('[data-empty-msg] span').textContent = 'No ' + (f === 'warn' ? 'warnings' : 'errors'); }
  ['all', 'warn', 'error'].forEach(function (k) { log.querySelector('[data-n="' + k + '"]').textContent = k === 'all' ? body.querySelectorAll('.k-log__line').length : body.querySelectorAll('.k-log__line[data-level="' + k + '"]').length; });
}
document.querySelectorAll('.k-log[data-filter]').forEach(function (log) {
  var body = log.querySelector('.k-log__body'); log._unseen = 0;
  if (log.dataset.follow === 'on') body.scrollTop = body.scrollHeight; else body.scrollTop = 120;
  body.addEventListener('scroll', function () { var end = atEnd(body); if (end !== (log.dataset.follow === 'on')) setFollow(log, end); });
});
document.addEventListener('click', function (e) {
  var log = e.target.closest('.k-log[data-filter]');
  if (log) {
    var f = e.target.closest('[data-f]');
    if (f) { log.dataset.filter = f.dataset.f; f.parentNode.querySelectorAll('[data-f]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === f)); }); refresh(log); if (log.dataset.follow === 'on') { var b = log.querySelector('.k-log__body'); b.scrollTop = b.scrollHeight; } return; }
    var fb = e.target.closest('[data-follow-btn]');
    if (fb) { if (!fb.getAttribute('aria-disabled')) setFollow(log, log.dataset.follow !== 'on'); return; }
    if (e.target.closest('[data-jump]')) { setFollow(log, true); return; }
    var c = e.target.closest('[data-copy]');
    if (c) { kCopy(c, [].map.call(log.querySelectorAll('.k-log__body > *'), function (l) { if (l.offsetParent === null) return null; if (l.classList.contains('k-log__phase')) return '--- ' + l.firstChild.textContent + ' ---'; var m = l.querySelector('.k-log__msg'); return m ? l.querySelector('time').textContent + ' ' + l.dataset.level.toUpperCase() + ' ' + m.textContent : null; }).filter(Boolean).join('\n')); return; }
  }
  var d = e.target.closest('[data-demo="logs"]'); if (!d || d.dataset.busy) return; d.dataset.busy = 1; d.setAttribute('aria-disabled', 'true');
  var lg = d.parentNode.querySelector('[data-log]'), body = lg.querySelector('.k-log__body'), i = 0, sec = 18; lg.setAttribute('data-live', '');
  var t = setInterval(function () {
    var it = NEXT[i++], el = document.createElement('div'); sec += 1;
    if (it[0] === 'phase') { el.className = 'k-log__phase'; el.setAttribute('role', 'separator'); el.innerHTML = '<span>' + it[1] + '</span><span class="k-log__rule"></span>'; }
    else { el.className = 'k-log__line is-new'; el.dataset.level = it[0]; el.innerHTML = '<time class="k-log__time">10:43:' + sec + '</time><span class="k-log__lvl">' + (GL[it[0]] ? Kiln.icon(GL[it[0]], 'k-i--sm') + '<span class="k-sr">' + WD[it[0]] + '</span>' : '') + '</span><span class="k-log__msg">' + it[1] + '</span>'; }
    body.insertBefore(el, body.querySelector('[data-empty-msg]'));
    if (lg.dataset.follow === 'on') body.scrollTop = body.scrollHeight; else { lg._unseen++; lg.querySelector('[data-new]').textContent = lg._unseen + ' new'; }
    refresh(lg);
    if (i >= NEXT.length) { clearInterval(t); lg.removeAttribute('data-live'); var fb = lg.querySelector('[data-follow-btn]'); fb.setAttribute('aria-pressed', 'false'); fb.setAttribute('aria-disabled', 'true'); fb.setAttribute('data-tip', 'The build has finished'); d.setAttribute('data-tip', 'The build has finished'); }
  }, 420);
});'''

write('LogView', spec(marker('LogView', 'The build log on the dark stage · levels · phases · follow · filter · empty'), lv_body, lv_script), '''
# LogView

LogView is the build's log stream in Technical view: monospace lines on the dark stage, each with a time and its message, a glyph only for warnings and errors, quiet dividers for the build's phases, a level filter, Follow, and Copy.

## Anatomy
- **The stage:** `stage` ground with a `stage-line` hairline, text in `stage-text`, times and phase names in `stage-muted`, `radius-xl`. The stage is dark in both themes, so the root carries `data-theme="dark"` and everything inside keeps its dark values on a light page.
- **Bar** (44px, one row): a small segmented filter (All, Warnings and Errors, each a count; Warnings and Errors are a glyph plus the count, with the word as a tooltip and hidden text), then, while the build runs, an ember dot with "Running" in `ember-text`, then two icon buttons: Follow (`arrow-line-down`, `aria-pressed`) and Copy ("Copy for a developer").
- **Lines:** a grid of time (`HH:MM:SS`, 60px), a 14px level column and the message, in mono 12/18. Info lines leave the level column empty, so warnings and errors stand out and every message starts on the same edge.
- **Long lines wrap** under the message column (`pre-wrap`, `overflow-wrap: anywhere`), never under the time; the log never scrolls sideways.
- **Levels never rely on colour:** warning is the `warning` triangle in `warning`, error is `x-circle` in `danger` on a `danger-soft` line with the message in `stage-ink`. Each glyph carries a hidden word.
- **Phase dividers:** the phase name (12/16 at 500, `stage-muted`), a `stage-line` hairline and, once the phase is done, its duration (`k-num`). They are separators, not headings.

## States
- **Following:** the newest line stays in view. **Scrolling up pauses it** (Follow turns off) and a button rises at the bottom: "Latest", or the number of new lines ("3 new"). Scrolling back down, Follow, or the button resumes.
- **Filtered:** only lines of that level show and the dividers hide; with none, "No errors" or "No warnings" with a `check-circle`.
- **Finished:** the dot and "Running" go, so a finished log has no heat. Follow becomes `aria-disabled` with the tooltip "The build has finished". The jump button is not offered.
- **Empty** (no build yet): the frame holds Cinder (portrait, idle, scale 2) over "No builds yet" in `stage-muted`. No bar.
- **Line hover:** `stage-raised` (fine pointers only). The scrolling body takes the focus ring inside its edge.

## Motion
- **The newest line flashes:** an `ember-soft` tint **cools** over `dur-highlight` with `ease-cool`. Lines do not slide. Scrolling to follow is instant.
- **The jump button** rises 4px and fades in over `dur-base` and leaves faster (`dur-exit`); it presses to 0.97.
- Copy: the icon **crossfades** with a 2px blur to a check and back.
- Filtering and Follow do not animate. Reduced motion: the flash stays and the button only fades.

## Simple vs Technical
Technical only. In Simple, the same moment is Studio's sentence in the conversation, and on failure what did not happen, why, and that nothing is lost; the raw log is behind "Show technical details".

## Accessibility
The body is `role="log"` with `aria-live="off"` (too fast to announce) and is focusable so it scrolls with the keys. The filter is a group of toggle buttons (`aria-pressed`) whose glyphs carry hidden words. Follow and Copy have `aria-label`s. Copy produces plain text: `10:43:17 ERROR path:line message`, with phases as `--- Crawling phone ---`.

## Writing
Messages are the machine's words, unchanged. Studio's own words are few: "Running", "Latest", "3 new", "No errors", "No builds yet". Phase names say what is happening: "Checking", "Seeding", "Building", "Crawling desktop".

## Markup
```html
<section class="k-log" data-theme="dark" data-filter="all" data-follow="on" data-live aria-label="Build log">
  <header class="k-log__bar">…filter, Running, Follow, Copy…</header>
  <div class="k-log__body" role="log" aria-live="off" tabindex="0">
    <div class="k-log__phase" role="separator"><span>Checking</span><span class="k-log__rule"></span><span class="k-num">12.4s</span></div>
    <div class="k-log__line" data-level="info"><time class="k-log__time">10:42:11</time><span class="k-log__lvl"></span><span class="k-log__msg">Checked 214 files, no type errors</span></div>
    <div class="k-log__line" data-level="warn"><time class="k-log__time">10:42:17</time>
      <span class="k-log__lvl"><svg class="k-i k-i--sm"><use href="#ph-warning"/></svg><span class="k-sr">Warning</span></span>
      <span class="k-log__msg">apps/web/src/app/today/page.tsx:3  Badge is imported but never used</span></div>
  </div>
  <div class="k-log__jump"><button class="k-btn k-btn--secondary k-btn--sm">…Latest</button></div>
</section>
```
Set `data-filter="warn"` or `"error"` to filter, and `data-follow="off"` to offer the jump.
''')

# ======================================================================== CheckList
GLYPHS = {'passed': ('check-circle', 'Passed'), 'failed': ('x-circle', 'Failed'), 'running': (None, 'Running'), 'waiting': ('circle-dashed', 'Waiting')}
TP = lambda tech, plain: f'<span class="k-checklist__tech">{tech}</span><span class="k-checklist__plain">{plain}</span>'
N = lambda x: f'<span class="k-num">{x}</span>'


def glyph(state):
    icon, word = GLYPHS[state]
    g = I(icon) if icon else '<span class="k-live"></span>'
    return f'<span class="k-checklist__glyph" data-tip="{word}">{g}<span class="k-sr">{word}</span></span>'


def sub(state, label, px='', n=''):
    px = f' <span class="k-checklist__px">{px}</span>' if px else ''
    return f'<li class="k-checklist__sub" data-state="{state}">{glyph(state)}<span>{label}{px}</span><span class="k-checklist__n">{n}</span></li>'


def err(loc_path, loc_n, msg):
    d, _, f = loc_path.rpartition('/')
    return f'<li class="k-checklist__err">{I("x-circle", "k-i--sm")}<span><span class="k-checklist__loc"><span>{d}/</span>{f}:{loc_n}</span><span class="k-checklist__msg">{html.escape(msg, quote=False)}</span></span></li>'


def item(state, name, plain_name, n_tech='', n_plain='', more=None, open_=False):
    head = f'{glyph(state)}<span class="k-checklist__name">{TP(name, plain_name)}</span><span class="k-checklist__n">{TP(n_tech, n_plain)}</span>'
    if more is None:
        return f'<li class="k-checklist__item" data-state="{state}"><div class="k-checklist__row k-checklist__row--static">{head}</div></li>'
    return (f'<li class="k-checklist__item" data-state="{state}"><button class="k-checklist__row" aria-expanded="{str(open_).lower()}">{head}{I("caret-right", "k-i--sm k-checklist__caret")}</button>'
            f'<div class="k-checklist__more"{"" if open_ else " hidden"}>{more}</div></li>')


PAGES_FAIL_MORE = (f'<div class="k-checklist__tech"><ul class="k-checklist__subs">{sub("passed", "Desktop", "1440 px", N(8) + " visits")}{sub("failed", "Phone", "390 px", N(2) + " errors")}{sub("waiting", "Dark theme")}</ul>'
                   f'<div class="k-checklist__box"><ul class="k-checklist__errs">{err("src/components/today/visit-row.tsx", "22:9", "Element is 412 px wide on a 390 px screen (/today, phone)")}'
                   + err("src/app/patients/[id]/page.tsx", "58:14", "Cannot read properties of undefined (reading 'nextVisit')") + '</ul>'
                   f'{iconbtn("k-iconbtn--xs k-checklist__copy", "copy", "Copy for a developer", " data-copy")}</div></div>'
                   f'<div class="k-checklist__plain"><p class="k-checklist__say">Two pages don\'t fit a phone screen. Nothing is lost.</p>'
                   f'<button class="k-btn k-btn--ghost k-btn--sm k-checklist__more-btn"><span class="k-btn__label">Show technical details</span></button></div>')
PAGES_OK_MORE = f'<ul class="k-checklist__subs">{sub("passed", "Desktop", "1440 px", N(8) + " visits")}{sub("passed", "Phone", "390 px", N(8) + " visits")}{sub("passed", "Dark theme", "", N(8) + " visits")}</ul>'

NAMES = dict(types=('Types', 'Code has no mistakes'), build=('Production build', 'The app builds'), pages=('Pages', 'Pages open on any screen'), forms=('Forms', 'Forms save'))
running_list = ''.join([
    item('passed', *NAMES['types'], f'{N(214)} files'),
    item('passed', *NAMES['build'], f'{N(14)} pages'),
    item('failed', *NAMES['pages'], f'{N(2)} errors', 'Problem', PAGES_FAIL_MORE, True),
    item('running', *NAMES['forms'], f'{N(3)} of {N(5)}', 'Checking'),
])
passed_list = ''.join([
    item('passed', *NAMES['types'], f'{N(214)} files'),
    item('passed', *NAMES['build'], f'{N(14)} pages'),
    item('passed', *NAMES['pages'], f'{N(24)} visits', '', PAGES_OK_MORE),
    item('passed', *NAMES['forms'], f'{N(5)} forms'),
])


def checklist(lst, done, total, demo=False):
    cnt = TP(f'{N(done)} of {N(total)} passed', f'{N(done)} of {N(total)} done')
    return (f'<section class="k-checklist" aria-label="Build checks"{" data-checks" if demo else ""}><div class="k-checklist__head"><h3 class="k-checklist__title">Checks</h3><span class="k-checklist__count" data-count>{cnt}</span></div>'
            f'<ul class="k-checklist__list">{lst}</ul></section>')


def state_row(label, cls, state, name, n):
    return (f'{lab(label)}<section class="k-checklist"><ul class="k-checklist__list"><li class="k-checklist__item" data-state="{state}"><button class="k-checklist__row {cls}" tabindex="-1" aria-expanded="false">'
            f'{glyph(state)}<span class="k-checklist__name">{name}</span><span class="k-checklist__n">{n}</span>{I("caret-right", "k-i--sm k-checklist__caret")}</button></li></ul></section>')


cl_body = f'''    <div class="k-spec__cell" style="width:100%">
      {lab('Running')}
      {checklist(running_list, 2, 4, demo=True)}
      <button class="k-btn k-btn--secondary k-btn--sm" data-demo="finish"><span class="k-btn__label">Finish</span></button>
    </div>
    <div class="k-spec__cell" style="width:100%">
      {lab('Passed')}
      {checklist(passed_list, 4, 4)}
    </div>
    <div class="k-spec__cell" style="width:100%" data-view="simple">
      {lab('Simple')}
      {checklist(running_list, 2, 4)}
    </div>
    <div class="k-spec__grid" style="width:100%;grid-template-columns:56px minmax(0,1fr);gap:8px 12px">
      {state_row('Hover', 'is-hover', 'passed', 'Pages', f'{N(24)} visits')}
      {state_row('Pressed', 'is-active', 'passed', 'Forms', f'{N(5)} forms')}
      {state_row('Focus', 'is-focus', 'waiting', 'Pages', '')}
    </div>'''
cl_script = COPY_JS + r'''
document.addEventListener('click', function (e) {
  var c = e.target.closest('[data-copy]');
  if (c && c.closest('.k-checklist')) { var it = c.closest('.k-checklist__item'); kCopy(c, it.querySelector('.k-checklist__name .k-checklist__tech').textContent + ': ' + [].map.call(it.querySelectorAll('.k-checklist__err'), function (x) { return x.querySelector('.k-checklist__loc').textContent + ' ' + x.querySelector('.k-checklist__msg').textContent; }).join('\n')); return; }
  var b = e.target.closest('button.k-checklist__row');
  if (b) {
    var open = b.getAttribute('aria-expanded') === 'true', more = b.nextElementSibling; if (!more) return;
    b.setAttribute('aria-expanded', String(!open)); more.hidden = open;
    if (!open) { more.classList.add('is-opening'); setTimeout(function () { more.classList.remove('is-opening'); }, 260); }
    return;
  }
  var d = e.target.closest('[data-demo="finish"]'); if (!d || d.getAttribute('aria-disabled')) return;
  var box = d.parentNode.querySelector('[data-checks]'), it = box.querySelector('[data-state="running"]'); if (!it) return;
  d.setAttribute('aria-disabled', 'true'); d.setAttribute('data-tip', 'Every check has finished'); it.setAttribute('data-swapping', '');
  setTimeout(function () {
    it.setAttribute('data-state', 'passed');
    var g = it.querySelector('.k-checklist__glyph'); g.setAttribute('data-tip', 'Passed'); g.innerHTML = Kiln.icon('check-circle') + '<span class="k-sr">Passed</span>';
    it.querySelector('.k-checklist__n .k-checklist__tech').innerHTML = '<span class="k-num">5</span> forms'; it.querySelector('.k-checklist__n .k-checklist__plain').textContent = '';
    box.querySelector('[data-count] .k-checklist__tech').innerHTML = '<span class="k-num">3</span> of <span class="k-num">4</span> passed';
    requestAnimationFrame(function () { it.removeAttribute('data-swapping'); });
  }, 200);
});'''

write('CheckList', spec(marker('CheckList', 'The build gates · passed, failed, running, waiting · failures open to file and line'), cl_body, cl_script), '''
# CheckList

CheckList shows the build's gates in Technical view (Types, Production build, Pages, Forms): one line each with a status glyph, the gate's name and one number, and, for a failure or a gate with parts, a detail that opens.

## Anatomy
- **Header** (44px): "Checks" and the count with `k-num` counters ("2 of 4 passed").
- **Row** (44px, one line): a 16px glyph, the name (14/20 at 500, `ink`, truncates), one number on the right (13/20, `k-num` on the figure: "214 files", "2 errors", "3 of 5"), and a caret when the row opens. Rows are separated by `line` hairlines.
- **Status is the glyph's shape**, with its word as a tooltip and hidden text, never colour alone:
  - *Passed*: `check-circle` in `success`; the number in `text-muted`.
  - *Failed*: `x-circle` in `danger`; the number ("2 errors") in `danger`.
  - *Running*: the ember dot on an `ember-soft` ground, the number in `ember-text`. It is the only heat in the list.
  - *Waiting*: `circle-dashed` in `text-subtle`, the name in `text-secondary`, no number.
- **Open detail:** the gate's parts (Desktop 1440 px, Phone 390 px, Dark theme), each a glyph, a name and a number; then the errors on `danger-soft`: `file:line` in mono `ink` with the folders in `text-muted`, and the message under it in `text-secondary`. Paths and messages wrap (`overflow-wrap: anywhere`) so nothing leaves the card. A Copy icon button sits in the box's top-right corner (tooltip "Copy for a developer").

## States
- **Row hover** (rows that open): `surface-hover`. **Pressed:** `surface-active`. Rows run edge to edge, so they do not scale. **Focus:** the 2px `focus` ring inside the row (`outline-offset: -2px`).
- **Open / closed:** `aria-expanded`; the caret turns 90deg.
- A waiting gate is not disabled: it still opens if it has parts.

## Motion
- **A gate changing state** (running to passed): a **crossfade with a 2px blur** of its glyph and number over `dur-base`, while the `ember-soft` ground **cools** away over `dur-cool` with `ease-cool`.
- **Opening a row:** the caret turns over `dur-hover`; the detail fades in and rises 4px over `dur-base` with `ease-out`. Closing is instant. Nothing animates height.
- Reduced motion: the caret does not turn and nothing rises; the fades stay.

## Simple vs Technical
Both are in the specimen. Under `data-view="simple"` the names become plain ("Pages open on any screen"), numbers go, a failure says "Problem" and a running gate "Checking". The open failure is one line ("Two pages don't fit a phone screen. Nothing is lost.") and a "Show technical details" button. Glyphs, the failure and the heat never change.

## Accessibility
Rows that open are `button`s with `aria-expanded`; the detail follows and is `hidden` when closed. Each glyph has a hidden word. Errors keep `file:line` in plain text so they can be selected. Copy has an `aria-label`.

## Writing
Gate names are the machine's: Types, Production build, Pages, Forms. One number per row, with its unit. Failures show counts ("2 errors"), never "Some errors". No detail sentences on the rows.

## Markup
```html
<section class="k-checklist" aria-label="Build checks">
  <div class="k-checklist__head"><h3 class="k-checklist__title">Checks</h3><span class="k-checklist__count"><span class="k-num">2</span> of <span class="k-num">4</span> passed</span></div>
  <ul class="k-checklist__list">
    <li class="k-checklist__item" data-state="failed">
      <button class="k-checklist__row" aria-expanded="true">
        <span class="k-checklist__glyph" data-tip="Failed"><svg class="k-i"><use href="#ph-x-circle"/></svg><span class="k-sr">Failed</span></span>
        <span class="k-checklist__name">Pages</span>
        <span class="k-checklist__n"><span class="k-num">2</span> errors</span>
        <svg class="k-i k-i--sm k-checklist__caret"><use href="#ph-caret-right"/></svg>
      </button>
      <div class="k-checklist__more">…parts, then <div class="k-checklist__box"><ul class="k-checklist__errs">…</ul>…copy…</div></div>
    </li>
  </ul>
</section>
```
''')
print('ok')
