import os
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'project', 'components')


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


# ================================================================== StatusBadge
# api status -> (word, glyph, tone). glyph is an icon name, or 'dot' (building) or 'ring' (planning).
STATUS = {
    'DRAFTING':    ('Drafting',          'note-pencil',     'neutral'),
    'READY':       ('Ready to plan',     'circle-half',     'neutral'),
    'SPECCING':    ('Planning',          'ring',            'heat'),
    'SPEC_READY':  ('Plan ready',        'list-checks',     'neutral'),
    'SPEC_FAILED': ('Plan needs a fix',  'warning',         'danger'),
    'BUILDING':    ('Building',          'dot',             'heat'),
    'LIVE':        ('Live',              'check-circle',    'success'),
    'FAILED':      ('Needs a fix',       'warning-octagon', 'danger'),
    'ARCHIVED':    ('Archived',          'archive',         'muted'),
}
JOB = {
    'QUEUED':    ('Waiting',  'clock',        'neutral'),
    'RUNNING':   ('Running',  'dot',          'heat'),
    'PASSED':    ('Passed',   'check-circle', 'success'),
    'FAILED':    ('Failed',   'x-circle',     'danger'),
    'CANCELLED': ('Stopped',  'prohibit',     'neutral'),
}


def glyph_html(g):
    if g == 'dot':
        return '<span class="k-live"></span>'
    if g == 'ring':
        return '<span class="k-status__ring"></span>'
    return I(g, 'k-i--sm')


def badge(status, meta=None, table=STATUS, size='', word=None, tone=None, glyph=None, tech=False):
    """tech=True: the Technical view, where the raw API status rides in the badge's tooltip."""
    w, g, t = table[status]
    w = word or w; g = glyph or g; t = tone or t
    cls = f'k-status k-status--{t}' + (f' k-status--{size}' if size else '')
    m = f'<span class="k-status__meta"> · <span class="k-num">{meta}</span></span>' if meta else ''
    tip = f' data-tip="{status}"' if tech else ''
    return (f'<span class="{cls}" data-status="{status}"{tip}><span class="k-status__glyph" aria-hidden="true">{glyph_html(g)}</span>'
            f'<span class="k-status__text">{w}{m}</span></span>')


PMETA = {'DRAFTING': '62%', 'BUILDING': '2m'}
JMETA = {'RUNNING': '4m'}


def keyed(table, metas):
    return ''.join(f'<span class="k-status__key">{s}</span>{badge(s, metas.get(s), table)}' for s in table)


status_body = f'''    <div class="k-status__groups">
      <div class="k-status__list"><span class="k-spec__label">Project</span><span></span>{keyed(STATUS, PMETA)}</div>
      <div class="k-status__list"><span class="k-spec__label">Job</span><span></span>{keyed(JOB, JMETA)}</div>
    </div>
    <div class="k-spec__grid">
      <span class="k-spec__label">Sizes</span>
      <div class="k-spec__row" style="gap:24px">{badge('BUILDING', '2m')}{badge('BUILDING', '2m', size='sm')}</div>
      <span class="k-spec__label">Technical</span>
      <div class="k-status__tipped" data-view="technical"><span class="k-tip k-tip--static">SPEC_READY</span>{badge('SPEC_READY', tech=True)}</div>
      <span class="k-spec__label">Try it</span>
      <div class="k-status__demo" data-life>
        <span class="k-status__demo-badge">{badge('DRAFTING', '62%')}</span>
        <button class="k-btn k-btn--secondary k-btn--sm" data-next><span class="k-btn__label">Next</span></button>
      </div>
    </div>'''

status_script = '''var STEPS = [
  { s: 'DRAFTING', w: 'Drafting', g: 'note-pencil', t: 'neutral', m: '62%' },
  { s: 'READY', w: 'Ready to plan', g: 'circle-half', t: 'neutral' },
  { s: 'SPECCING', w: 'Planning', g: 'ring', t: 'heat' },
  { s: 'SPEC_READY', w: 'Plan ready', g: 'list-checks', t: 'neutral' },
  { s: 'BUILDING', w: 'Building', g: 'dot', t: 'heat', m: '0s' },
  { s: 'LIVE', w: 'Live', g: 'check-circle', t: 'success' }
];
function glyph(g) { return g === 'dot' ? '<span class="k-live"></span>' : g === 'ring' ? '<span class="k-status__ring"></span>' : Kiln.icon(g, 'k-i--sm'); }
function html(st) {
  return '<span class="k-status__glyph" aria-hidden="true">' + glyph(st.g) + '</span><span class="k-status__text">' + st.w +
    (st.m ? '<span class="k-status__meta"> · <span class="k-num">' + st.m + '</span></span>' : '') + '</span>';
}
document.querySelectorAll('[data-life]').forEach(function (demo) {
  var i = 0, timer = 0, secs = 0, btn = demo.querySelector('[data-next]'), badge = demo.querySelector('.k-status');
  function tick() { secs++; var m = badge.querySelector('.k-num'); if (m) m.textContent = secs < 60 ? secs + 's' : Math.floor(secs / 60) + 'm'; }
  btn.addEventListener('click', function () {
    i = (i + 1) % STEPS.length; var st = STEPS[i]; clearInterval(timer);
    badge.setAttribute('data-swapping', '');
    setTimeout(function () {
      badge.className = 'k-status k-status--' + st.t; badge.innerHTML = html(st);
      requestAnimationFrame(function () { badge.removeAttribute('data-swapping'); });
      if (st.s === 'BUILDING') { secs = 0; timer = setInterval(tick, 1000); }
    }, 180);
    btn.querySelector('.k-btn__label').textContent = i === STEPS.length - 1 ? 'Reset' : 'Next';
  });
});'''

write('StatusBadge', spec('<!-- @dsCard group="Home" height=1012 width=1000 subtitle="Project and job statuses · a glyph and a word · heat only while something is made" -->', status_body, status_script, stack=True), '''
# StatusBadge

A status badge says where a project or a job stands, as a glyph and a word, so it is never colour alone; use it in the project list, the project switcher and the settings page's running previews.

## Anatomy
- **Glyph** (14px, `k-status__glyph`): a Phosphor Light icon, or for work in progress a small mark made of the live dot.
- **Word** (`k-status__text`, `label` 13/18 at 500): plain words, sentence case. It truncates with an ellipsis if its column is too narrow.
- **Meta** (`k-status__meta`, 400): a counter or timer after a middle dot: `Drafting · 62%`, `Building · 2m`. Only the figure takes `k-num`.
- `k-status--sm` is the 12/16 size for dense lines.

## Statuses
Each project status has its own glyph shape, so the list reads without colour.

| API status | Simple | Glyph | Tone |
|---|---|---|---|
| `DRAFTING` | Drafting · 62% | `note-pencil` | neutral |
| `READY` | Ready to plan | `circle-half` | neutral |
| `SPECCING` | Planning | ring with a core | heat |
| `SPEC_READY` | Plan ready | `list-checks` | neutral |
| `SPEC_FAILED` | Plan needs a fix | `warning` | danger |
| `BUILDING` | Building · 2m | live dot | heat |
| `LIVE` (and `STOPPED`) | Live | `check-circle` | success |
| `FAILED` | Needs a fix | `warning-octagon` | danger |
| `ARCHIVED` | Archived | `archive` | muted |

Jobs use the same badge: `QUEUED` Waiting (`clock`), `RUNNING` Running (live dot, heat), `PASSED` Passed (`check-circle`), `FAILED` Failed (`x-circle`), `CANCELLED` Stopped (`prohibit`).

## Tone
- **Heat** (`k-status--heat`): only Planning, Building and a running job. The glyph is `ember`, the words `ember-text`, so it reads on `surface`, `canvas` and `ember-soft` in both themes. The live dot keeps its `rgba(255, 90, 0, .18)` halo. Nothing loops: the mark is lit, not pulsing. If nothing is running, no badge is hot.
- **Success** (`k-status--success`): `success` for glyph and word. Only Live and Passed.
- **Danger** (`k-status--danger`): `danger`, for both failures.
- **Muted** (`k-status--muted`): `text-muted`, for Archived.
- **Neutral**: glyph `text-muted`, word `text-secondary`.

## Motion
- **Crossfade with a 2px blur** when a status changes in place (Building to Live): set `data-swapping` on the badge, wait `dur-exit` (180ms), change the classes and contents, then remove the attribute; it comes back over `dur-base`. The exit is faster than the entrance.
- Nothing animates on first paint, on hover, or while the badge sits still. Under reduced motion the fade stays, and there is no movement to remove.

## Simple vs Technical
The badge looks the same in both. In Technical it carries the raw API status as its tooltip (`data-tip="SPEC_READY"`), so a developer can read the machine value on hover without a second word crowding a list. Set `data-tip` only in Technical.

## Accessibility
- The glyph is `aria-hidden`; the word carries the meaning, so a screen reader hears "Building · 2m".
- Status is never colour alone: every status has its own glyph shape and its own words.
- A badge is not interactive. If a status needs an action, put the action in the conversation, not on the badge.

## Writing
- One or two plain words, sentence case, no full stop. "Needs a fix", never "Error" or "Failed" for a project (a job may say Failed).
- Say what the person can do next: "Ready to plan", "Plan ready".
- Counters use the middle dot and real units: `62%`, `2m`, `14s`.

## Markup
```html
<span class="k-status k-status--heat" data-status="BUILDING">
  <span class="k-status__glyph" aria-hidden="true"><span class="k-live"></span></span>
  <span class="k-status__text">Building<span class="k-status__meta"> · <span class="k-num">2m</span></span></span>
</span>
```
''')


# ================================================================== ProjectRow / ProjectList data
# api status, name, kind, line, accent, meta, when, art
def art_app():
    return '''<svg viewBox="0 0 64 40" aria-hidden="true"><rect class="k-prow__side" x="0" y="0" width="13" height="40"/><rect class="k-prow__accent" x="3" y="6" width="7" height="2" rx="1"/><rect class="k-prow__ink" x="3" y="12" width="7" height="2" rx="1"/><rect class="k-prow__ink" x="3" y="17" width="7" height="2" rx="1"/><rect class="k-prow__block" x="17" y="5" width="14" height="10" rx="2"/><rect class="k-prow__block" x="33" y="5" width="14" height="10" rx="2"/><rect class="k-prow__block" x="49" y="5" width="11" height="10" rx="2"/><rect class="k-prow__accent" x="19" y="8" width="6" height="2" rx="1"/><rect class="k-prow__ink" x="19" y="11.5" width="9" height="1.5" rx=".75"/><polyline class="k-prow__trace" points="17,34 24,28 30,31 37,23 44,26 52,19 60,21"/></svg>'''


def art_site():
    return '''<svg viewBox="0 0 64 40" aria-hidden="true"><rect class="k-prow__accent" x="4" y="4" width="8" height="3" rx="1.5"/><rect class="k-prow__ink" x="36" y="4.5" width="6" height="2" rx="1"/><rect class="k-prow__ink" x="45" y="4.5" width="6" height="2" rx="1"/><rect class="k-prow__ink" x="54" y="4.5" width="6" height="2" rx="1"/><rect class="k-prow__wash" x="4" y="11" width="56" height="16" rx="2"/><rect class="k-prow__ink" x="8" y="14.5" width="26" height="3" rx="1.5"/><rect class="k-prow__ink" x="8" y="19.5" width="17" height="2" rx="1"/><rect class="k-prow__accent" x="8" y="23" width="9" height="2.5" rx="1.25"/><rect class="k-prow__block" x="4" y="30" width="17" height="7" rx="2"/><rect class="k-prow__block" x="23.5" y="30" width="17" height="7" rx="2"/><rect class="k-prow__block" x="43" y="30" width="17" height="7" rx="2"/></svg>'''


BOXES = {
    'app': [(4, 4, 12, 32), (20, 4, 18, 11), (42, 4, 18, 11), (20, 19, 40, 17)],
    'site': [(4, 4, 56, 6), (4, 13, 56, 12), (4, 28, 17, 8), (23, 28, 17, 8), (42, 28, 18, 8)],
}


def art_stage(layout, states):
    r = ''.join(f'<rect class="k-prow__piece--{s}" x="{x}" y="{y}" width="{w}" height="{h}" rx="2"/>' for (x, y, w, h), s in zip(BOXES[layout], states))
    return f'<svg viewBox="0 0 64 40" aria-hidden="true">{r}</svg>'


def prow(p, cls_extra='', attrs=''):
    st = p['status']
    kind = f'<span class="k-prow__kind" role="img" aria-label="Website" data-tip="Website">{I("globe", "k-i--sm")}</span>' if p['site'] else ''
    thumb = ''
    if p.get('art'):
        stage = p['art'] in ('plan', 'building', 'planning')
        art = {'app': art_app(), 'site': art_site(), 'plan': art_stage(p['layout'], ['raw'] * len(BOXES[p['layout']])),
               'planning': art_stage(p['layout'], ['raw', 'raw', 'hot', 'raw'][:len(BOXES[p['layout']])] if p['layout'] == 'app' else ['done', 'raw', 'hot', 'raw', 'raw']),
               'building': art_stage(p['layout'], ['done', 'done', 'hot', 'raw'] if p['layout'] == 'app' else ['done', 'done', 'hot', 'raw', 'raw'])}[p['art']]
        thumb = f'<span class="k-prow__thumb{" k-prow__thumb--stage" if stage else ""}" aria-hidden="true">{art}</span>'
    arch = ' k-prow--archived' if st == 'ARCHIVED' else ''
    return (f'<a class="k-prow{arch}{cls_extra}" href="#{p["slug"]}" style="--k-accent:{p["accent"]}"{attrs}>'
            f'<span class="k-prow__main"><span class="k-prow__title"><span class="k-prow__name">{p["name"]}</span>{kind}</span><span class="k-prow__line">{p["line"]}</span></span>'
            f'<span class="k-prow__status">{badge(st, p.get("meta"))}</span>'
            f'<span class="k-prow__when" data-tip="Edited {p["at"]}">{p["when"]}</span>{thumb}</a>')


def ago(n, u):
    return f'<span class="k-num">{n}{u}</span> ago'


P = {
    'lumen': dict(slug='lumen-weddings', name='Lumen Weddings', site=True, line='Wedding photography by Clara Hale, across England and Italy', accent='#8A5A6B', status='BUILDING', meta='2m', when=ago(6, 'm'), at='5 Nov at 13:54', art='building', layout='site', group='progress'),
    'harbour': dict(slug='harbour-clinics', name='Harbour Clinics', site=False, line='Bookings, check-in and billing for six physiotherapy clinics', accent='#1F7A6D', status='SPECCING', when=ago(14, 'm'), at='5 Nov at 13:46', art='planning', layout='app', group='progress'),
    'northfield': dict(slug='northfield-school-of-architecture', name='Northfield School of Architecture', site=True, line='The School of Architecture at Northfield University: undergraduate and master’s courses, research and an end-of-year show', accent='#3B5B7A', status='DRAFTING', meta='38%', when=ago(24, 'm'), at='5 Nov at 13:36', art=None, layout='site', group='progress'),
    'marrow': dict(slug='marrow-and-grain', name='Marrow &amp; Grain', site=True, line='A coffee roaster and café in Bristol, selling beans online', accent='#2F5D46', status='SPEC_READY', when=ago(3, 'h'), at='5 Nov at 10:58', art='plan', layout='site', group='progress'),
    'fieldnote': dict(slug='fieldnote', name='Fieldnote', site=False, line='Site inspections for a construction firm, from a phone', accent='#C2410C', status='FAILED', when=ago(5, 'h'), at='5 Nov at 09:12', art='app', layout='app', group='progress'),
    'tejo': dict(slug='atelier-tejo', name='Atelier Tejo', site=True, line='Architecture studio in Lisbon: quiet, light-filled homes', accent='#A4462A', status='LIVE', when=ago(1, 'd'), at='4 Nov at 16:20', art='site', layout='site', group='live'),
    'tidemark': dict(slug='tidemark', name='Tidemark', site=False, line='Work, time and attendance for product teams', accent='#4F46E5', status='LIVE', when=ago(3, 'd'), at='2 Nov at 11:05', art='app', layout='app', group='live'),
    'northwind': dict(slug='northwind-kitchen', name='Northwind Kitchen', site=False, line='Orders from 14 cafés to one central kitchen', accent='#C2410C', status='ARCHIVED', when='12 Oct', at='12 Oct at 17:40', art='app', layout='app', group='archived'),
    'copperleaf': dict(slug='copperleaf-lettings', name='Copperleaf Lettings', site=False, line='Tenancies, rent and repairs for a 400-home letting agency', accent='#2E5E4E', status='ARCHIVED', when='2 Sep', at='2 Sep at 09:30', art='app', layout='app', group='archived'),
    'brightside': dict(slug='brightside-tutors', name='Brightside Tutors', site=False, line='Matching tutors to families and tracking lessons', accent='#4F46E5', status='ARCHIVED', when='18 Aug', at='18 Aug at 14:15', art='app', layout='app', group='archived'),
}


def prows(items, attrs=''):
    li = ''.join(f'<li class="k-prows__item" data-group="{p["group"]}">{prow(p)}</li>' for p in items)
    return f'<ul class="k-prows"{attrs}>{li}</ul>'


# Truncated names and lines carry their full text as a tooltip; re-checked when a list changes size or the fonts arrive.
TRUNC_JS = '''function kTrunc() {
  document.querySelectorAll('.k-prow__name, .k-prow__line').forEach(function (el) {
    if (el.scrollWidth > el.clientWidth + 1) el.setAttribute('data-tip', el.textContent); else el.removeAttribute('data-tip');
  });
}
if (window.ResizeObserver) { var kRO = new ResizeObserver(kTrunc); document.querySelectorAll('.k-prows').forEach(function (l) { kRO.observe(l); }); }
if (document.fonts) document.fonts.ready.then(kTrunc);
kTrunc();
document.addEventListener('click', function (e) { if (e.target.closest('.k-prow')) e.preventDefault(); });'''


# ================================================================== ProjectRow
five = [P['lumen'], P['northfield'], P['tidemark'], P['fieldnote'], P['northwind']]
one = lambda p, extra='': f'<ul class="k-prows"><li class="k-prows__item">{prow(p, extra)}</li></ul>'

prow_body = f'''    <span class="k-spec__label">Statuses</span>
    <div style="max-width:800px">{prows(five)}</div>
    <div class="k-spec__grid" style="max-width:904px">
      <span class="k-spec__label">Rest</span>{one(P['tidemark'])}
      <span class="k-spec__label">Hover</span>{one(P['tidemark'], ' is-hover')}
      <span class="k-spec__label">Pressed</span>{one(P['tidemark'], ' is-active')}
      <span class="k-spec__label">Focus</span>{one(P['tidemark'], ' is-focus')}
      <span class="k-spec__label">600px</span><div style="max-width:600px">{prows([P['northfield'], P['lumen']])}</div>
      <span class="k-spec__label">360px</span><div style="max-width:360px">{prows([P['northfield'], P['fieldnote']])}</div>
    </div>'''

write('ProjectRow', spec('<!-- @dsCard group="Home" height=2196 width=1000 subtitle="One project: name, one line, status, last change, a drawn thumbnail · states · 600px and 360px" -->', prow_body, TRUNC_JS, stack=True), '''
# ProjectRow

A project row is one project in Home's list: the whole row is a link that opens the project's workspace, so a person can get back to what they were doing in one click.

## Anatomy
Four columns, 16px apart, on a 64px row (12px padding above and below a 40px thumbnail):
1. **Name and line.** The name is `heading` size in `ink`; a site carries a 14px `globe` after it (`text-muted`, tooltip and accessible name "Website"); an app carries nothing, because an app is the default. Under it, one line of `body-sm` in `text-muted`.
2. **Status** (148px): a StatusBadge. A building project shows the heat here, the live dot with `Building · 2m`.
3. **When it last changed** (80px, right-aligned): `6m ago`, `caption` in `text-muted`; its tooltip gives the exact time ("Edited 5 Nov at 13:54"). Figures take `k-num`. After a week it becomes a date (`12 Oct`).
4. **Thumbnail** (64 by 40, `radius-sm`): a drawn sketch of the app in its own accent colour, never a pretend screenshot, and no text in it. It appears only when there is something to show:
   - an app or a site that has been built (live, needs a fix, archived): the drawn app or site;
   - while planning, with a plan ready, or building: the stage in miniature on `stage`, with raw dashed outlines, finished pieces, and one piece with an `ember` edge for the piece being made;
   - while drafting: nothing. The column stays so statuses line up.

## Long text
The name and the line each stay on one line and truncate with an ellipsis. Whenever one is cut, it carries its full text as a tooltip (`data-tip`, set when `scrollWidth > clientWidth` and re-checked when the list resizes). A long status word truncates the same way inside its column, so status, time and thumbnail never touch.

## States
- **Rest:** transparent on the list's `surface`; rows are divided by a `line` hairline.
- **Hover** (fine pointers only): `surface-hover`, over `dur-hover`. Also forced with `.is-hover`.
- **Pressed:** scales to 0.985 over `dur-press` with `ease-out`, the wide-option press. Forced with `.is-active`.
- **Focus:** the 2px `focus` outline. The row is flush in a clipped panel, so the ring is drawn inside it (offset -2px). Forced with `.is-focus`.
- **Building:** the heat, only in the badge (live dot, `ember-text`) and the stage thumbnail's one ember piece. Several rows may build at once; each shows its own dot. Cinder never appears in a row.
- **Needs a fix:** the thumbnail keeps the last good version.
- **Archived:** the name steps down to `text-secondary`, the thumbnail goes grey at 55% and the badge is muted. Quiet, not hidden, and every colour still passes contrast.

## Width
Container queries on the list, not the screen:
- **Under 680px:** the thumbnail goes; name, status and time keep their columns.
- **Under 560px:** the status and the time drop under the name.

## Motion
- **Press feedback** (0.985, `dur-press`, `ease-out`) and a colour fade on hover (`dur-hover`). Nothing else moves.
- A row whose status changes (Building to Live) crossfades its badge with a 2px blur (see StatusBadge). The rest of the row does not animate.
- Nothing animates on first paint, and rows do not slide when the list is filtered.

## Simple vs Technical
Identical, except the badge's tooltip: in Technical it gives the raw API status.

## Accessibility
- The row is an `<a>` inside a `<li>`; its name, line, status and time read as one link. The thumbnail is `aria-hidden`; the globe is `role="img"` named "Website".
- Keys: Tab moves between rows, ↵ opens. Archive and other actions live in the project menu inside the workspace, not on the row.

## Writing
- The name is the project's own. The line is one sentence from the brief, no full stop.
- Times are relative and short: `2h ago`, `3d ago`, then a date.

## Markup
```html
<ul class="k-prows">
  <li class="k-prows__item">
    <a class="k-prow" href="/p/atelier-tejo" style="--k-accent:#A4462A">
      <span class="k-prow__main">
        <span class="k-prow__title"><span class="k-prow__name">Atelier Tejo</span><span class="k-prow__kind" role="img" aria-label="Website" data-tip="Website"><svg class="k-i k-i--sm">…</svg></span></span>
        <span class="k-prow__line">Architecture studio in Lisbon: quiet, light-filled homes</span>
      </span>
      <span class="k-prow__status"><!-- StatusBadge --></span>
      <span class="k-prow__when" data-tip="Edited 4 Nov at 16:20"><span class="k-num">1d</span> ago</span>
      <span class="k-prow__thumb" aria-hidden="true"><svg viewBox="0 0 64 40">…</svg></span>
    </a>
  </li>
</ul>
```
''')


# ================================================================== ProjectList
def counts(items):
    prog = sum(1 for p in items if p['group'] == 'progress'); live = sum(1 for p in items if p['group'] == 'live'); arch = sum(1 for p in items if p['group'] == 'archived')
    return prog + live, prog, live, arch


def empty(for_, icon, line, show, label):
    return (f'<div class="k-plist__empty" data-for="{for_}" hidden>{I(icon, "k-i--lg")}<h3 class="k-plist__empty-title">{line}</h3>'
            f'<button class="k-btn k-btn--secondary k-btn--sm" data-show="{show}"><span class="k-btn__label">{label}</span></button></div>')


EMPTIES = ''.join([
    empty('all-archived', 'archive', 'Nothing active', 'archived', 'Show archived'),
    empty('progress', 'funnel', 'Nothing in progress', 'all', 'Show all'),
    empty('live', 'funnel', 'Nothing live yet', 'all', 'Show all'),
    empty('archived', 'funnel', 'Nothing archived', 'all', 'Show all'),
])


def plist(items, filt='all', title='Projects', attrs=''):
    a, pg, lv, ar = counts(items)
    seg = lambda key, label, n: f'<button class="k-seg__item" data-filter="{key}" aria-pressed="{"true" if key == filt else "false"}">{label}<span class="k-plist__n k-num">{n}</span></button>'
    return f'''<section class="k-plist" data-plist data-filter="{filt}"{attrs}>
      <header class="k-plist__head"><h2 class="k-plist__title">{title}</h2><div class="k-seg" role="group" aria-label="Show">{seg('all', 'All', a)}{seg('progress', 'In progress', pg)}{seg('live', 'Live', lv)}{seg('archived', 'Archived', ar)}</div></header>
      {prows(items)}
      {EMPTIES}
    </section>'''


full = [P[k] for k in ['lumen', 'harbour', 'northfield', 'marrow', 'fieldnote', 'tejo', 'tidemark', 'northwind']]
only_arch = [P[k] for k in ['northwind', 'copperleaf', 'brightside']]
none_live = [P[k] for k in ['lumen', 'harbour', 'northfield', 'northwind']]

PLIST_JS = '''function initLists(root) {
  root.querySelectorAll('[data-plist]').forEach(function (list) {
    var segs = list.querySelectorAll('.k-seg__item'), items = list.querySelectorAll('.k-prows__item'), rows = list.querySelector('.k-prows');
    var empties = list.querySelectorAll('.k-plist__empty');
    function apply(f) {
      list.setAttribute('data-filter', f);
      segs.forEach(function (s) { s.setAttribute('aria-pressed', String(s.getAttribute('data-filter') === f)); });
      var shown = 0;
      items.forEach(function (li) {
        var g = li.getAttribute('data-group'), on = f === 'all' ? g !== 'archived' : g === f;
        li.hidden = !on; if (on) shown++;
      });
      rows.hidden = shown === 0;
      var want = shown ? '' : (f === 'all' && list.querySelector('[data-group="archived"]') ? 'all-archived' : f);
      empties.forEach(function (e) { e.hidden = e.getAttribute('data-for') !== want; });
    }
    list._apply = apply; apply(list.getAttribute('data-filter'));
  });
}
function bindLists(root) {
  root.addEventListener('click', function (e) {
    var s = e.target.closest('[data-filter].k-seg__item, [data-show]'); if (!s) return;
    var list = s.closest('[data-plist]'); if (list) list._apply(s.getAttribute('data-filter') || s.getAttribute('data-show'));
  });
}
document.querySelectorAll('.k-spec > [data-theme]').forEach(function (pane) { initLists(pane); bindLists(pane); });
''' + TRUNC_JS

list_body = f'''    <div style="max-width:800px">{plist(full)}</div>
    <div class="k-plist__pair">
      <div class="k-plist__case"><span class="k-spec__label">All archived</span>{plist(only_arch)}</div>
      <div class="k-plist__case"><span class="k-spec__label">No results</span>{plist(none_live, 'live')}</div>
    </div>'''

write('ProjectList', spec('<!-- @dsCard group="Home" height=1688 width=1000 subtitle="Filters with counts · rows · two empty states" -->', list_body, PLIST_JS, stack=True), '''
# ProjectList

The project list is the second half of Home: every project a person has, newest change first, with four filters, so they can get back to what they were doing.

## Anatomy
- **Header:** the title `Projects` (`subheading`, `ink`) and a small segmented control: All, In progress, Live, Archived, each with its count in `text-muted` (`k-num`).
- **Rows:** ProjectRow, in one `surface` panel with a `line` edge and `radius-xl`, divided by hairlines.
- **Empty states:** the same panel, centred: a 24px icon in `text-muted`, one short line (`body` at 500, `text`), and one `k-btn--secondary k-btn--sm`. Nothing else.

## Filters
- **All** is every project that is not archived, so its count equals In progress plus Live.
- **In progress** is everything not yet live and not archived: drafting, ready, planning, plan ready, plan needs a fix, building, needs a fix.
- **Live** is projects whose build passed. A project with a sleeping preview is still live.
- **Archived** is archived projects, which stay out of the other three.
- Sorted by last change, newest first, whatever the filter. The choice lasts for the session; a reload goes back to All.

## States
- **Filtering never animates.** People flip filters many times a day; the rows change at once.
- **Every project is archived** (All is empty): "Nothing active" and `Show archived`.
- **A filter with no results:** "Nothing in progress", "Nothing live yet" or "Nothing archived", each with `Show all`.
- **The first visit** (no projects at all) is not a list state: HomeStart shows the composer and Cinder, and this component is not rendered.

## Motion
None of its own. The segmented control and rows keep their batch-1 and ProjectRow motion: colour fades on hover, press feedback.

## Accessibility
- The filters are a `role="group"` of toggle buttons (`aria-pressed`); arrows move inside the group. The list is a `<ul>`; hide filtered items with `hidden` so the divider rule and screen readers both follow.
- The count is part of each button's name ("In progress 5").
- An empty state is a heading and a button; focus moves to the selected filter if the button that was pressed disappears.

## Writing
- One line that says what is missing, then the way out. No explanation of how archiving works.
- "Show archived" and "Show all" use the filters' own words.

## Markup
```html
<section class="k-plist">
  <header class="k-plist__head">
    <h2 class="k-plist__title">Projects</h2>
    <div class="k-seg" role="group" aria-label="Show">
      <button class="k-seg__item" aria-pressed="true">All<span class="k-plist__n k-num">7</span></button>
      <button class="k-seg__item" aria-pressed="false">In progress<span class="k-plist__n k-num">5</span></button>
      …
    </div>
  </header>
  <ul class="k-prows">…</ul>
  <div class="k-plist__empty" hidden>
    <svg class="k-i k-i--lg">…</svg><h3 class="k-plist__empty-title">Nothing live yet</h3>
    <button class="k-btn k-btn--secondary k-btn--sm"><span class="k-btn__label">Show all</span></button>
  </div>
</section>
```
''')


# ================================================================== HomeStart
# icon, chip label, what it puts in the composer, kind
ideas = [
    ('calendar-check', 'Clinic bookings', 'A booking tool for six physiotherapy clinics: the front desk books, physios see their day, and the operations manager sees every clinic', 'app'),
    ('clipboard-text', 'Site inspections', 'Site inspections from a phone, with photos, defects and sign-off by the site manager', 'app'),
    ('storefront', 'Bakery website', 'A website for a neighbourhood bakery: the menu, opening hours and orders for collection', 'site'),
]


def composer():
    return f'''<div class="k-composer k-composer--lg">
        <textarea class="k-composer__input" rows="2" placeholder="Who is it for, and what should it do?" aria-label="Describe what to build"></textarea>
        <div class="k-composer__bar">
          <div class="k-seg k-seg--sm" role="group" aria-label="Kind"><button class="k-seg__item" data-kind="app" aria-pressed="true">App</button><button class="k-seg__item" data-kind="site" aria-pressed="false">Website</button></div><div class="k-seg k-seg--sm" role="group" aria-label="Depth"><button class="k-seg__item" data-tip="About 5 questions">Quick</button><button class="k-seg__item" aria-pressed="true" data-tip="About 10 questions">Standard</button><button class="k-seg__item" data-tip="15 to 20 questions">Thorough</button></div>
          <span style="flex:1"></span>
          <span class="k-sendslot"><button class="k-send" aria-label="Start" data-tip="Start" data-tip-kbd="↵" disabled>{I('arrow-up')}</button></span>
        </div>
      </div>'''


def idea(icon, label, text, kind, cls='', extra=''):
    return f'<button class="k-hstart__idea{cls}" data-idea="{text}" data-kind="{kind}"{extra}>{I(icon, "k-i--sm")}{label}</button>'


def start_block(first, below=''):
    chips = ''.join(idea(*x) for x in ideas)
    cinder = '<span class="k-cinder k-hstart__cinder" data-cinder="portrait" data-scale="3" data-mood="idle" data-cinder-listen=".k-hstart--first .k-composer"></span>' if first else ''
    cls = 'k-hstart k-hstart--first' if first else 'k-hstart'
    return f'''<div class="{cls}">
      {cinder}<h1 class="k-hstart__hero">Describe the app or site you want</h1>
      {composer()}
      <div class="k-hstart__ideas" role="group" aria-label="Starter ideas">{chips}</div>
      {below}
    </div>'''


home_projects = [P[k] for k in ['lumen', 'northfield', 'fieldnote', 'tejo', 'tidemark', 'northwind']]
below = f'<div class="k-hstart__below">{plist(home_projects)}</div>'

idea_states = ''.join(f'<span class="k-spec__label">{lab}</span><div>{idea(*ideas[0], cls=cls, extra=extra)}</div>' for lab, cls, extra in [('Rest', '', ''), ('Hover', ' is-hover', ' tabindex="-1"'), ('Pressed', ' is-active', ' tabindex="-1"'), ('Focus', ' is-focus', ' tabindex="-1"')])
home_body = f'''    <span class="k-spec__label">With projects</span>
    <div class="k-hstart__frame">{start_block(False, below)}</div>
    <span class="k-spec__label">First visit</span>
    <div class="k-hstart__frame">{start_block(True)}</div>
    <div class="k-spec__grid">{idea_states}</div>'''

HOME_JS = PLIST_JS + '''
document.querySelectorAll('.k-spec > [data-theme]').forEach(function (pane) {
  /* each pane's Cinder listens to its own composer */
  pane.querySelectorAll('[data-cinder-listen]').forEach(function (c) { c.setAttribute('data-cinder-listen', '.k-spec > [data-theme="' + pane.getAttribute('data-theme') + '"] ' + c.getAttribute('data-cinder-listen')); });
  pane.addEventListener('click', function (e) {
    var idea = e.target.closest('.k-hstart__idea');
    if (idea) {
      var box = idea.closest('.k-hstart'); if (!box) return;
      var c = box.querySelector('.k-composer'), ta = c.querySelector('textarea');
      ta.value = idea.getAttribute('data-idea'); ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
      c.querySelectorAll('[data-kind]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-kind') === idea.getAttribute('data-kind'))); });
      return;
    }
    var seg = e.target.closest('.k-composer .k-seg__item');
    if (seg) seg.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === seg)); });
    var send = e.target.closest('.k-composer .k-send');
    if (send) start(send.closest('.k-composer'));
  });
  pane.querySelectorAll('.k-composer').forEach(function (c) {
    var ta = c.querySelector('textarea'), send = c.querySelector('.k-send');
    ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); start(c); } });
  });
});
function start(c) { var ta = c.querySelector('textarea'); if (!ta.value.trim()) return; ta.value = ''; c.querySelector('.k-send').disabled = true; }'''

write('HomeStart', spec('<!-- @dsCard group="Home" height=3070 width=1200 subtitle="Home at page width: one line, the large composer, three ideas, the list · the first visit, with Cinder" -->', home_body, HOME_JS, stack=True), '''
# HomeStart

HomeStart is the leading block of Home: one line, the large composer and three starter ideas, so a person can start something at once; the project list sits beneath it, and on a first visit the block stands alone with Cinder.

## Anatomy
Left-aligned in one 800px column, centred on the page, with `space-16` (64px) above the line:
1. **The line** (`hero`, 44/48 at 500, `ink`, `-0.025em`): "Describe the app or site you want". It names the page's one job. No greeting, no name, no "how it works", no stat cards. `text-wrap: balance` so a narrow screen breaks it evenly.
2. **The composer** (`k-composer k-composer--lg`, from batch 1), `space-6` below the line. Its placeholder asks for the two things Studio needs: "Who is it for, and what should it do?". Its bar carries App or Website and Quick, Standard or Thorough as small segmented controls (defaults App and Standard; the depth's question counts are tooltips), then Start, disabled until there is text, with ↵ in its tooltip.
3. **Three starter ideas** (`k-hstart__idea`), one row, `space-3` below the composer, aligned with its edge. Each is a 28px chip: a 14px icon and two words (`label` 13/18, `text-secondary`, a `line` edge, `radius-lg`). No label above them and no helper line: the chips say what they are. Choosing one fills the composer with a full sentence, puts the caret at the end, switches App or Website to match and enables Start. It does not send.
4. **The list** (ProjectList), `space-12` (48px) below the ideas.

## The first visit
No projects yet: the same block without the list, with Cinder above the line. Cinder is the portrait at scale 3, `idle`, left-aligned with the line and `space-5` above it, and `data-cinder-listen=".k-composer"`, so it looks up while the person types and settles 1.2 seconds after. Cinder replaces any welcome or explanation: there is no copy beside it. It appears only here on Home; with projects, Home has no Cinder (a building row already shows its own heat).

## States
- **Idea:** rest `text-secondary` with a `text-muted` icon; hover `surface-hover` and `text`, over `dur-hover`; pressed scales to 0.97 (`dur-press`, `ease-out`); focus is the 2px `focus` ring at a 2px offset.
- **Composer:** batch 1's states. Its edge darkens to `line-control` while focused; it is focused most of the time, so there is no blue ring.
- **Start:** disabled (`surface-active`, `text-disabled`) while the text is empty.
- **Narrow:** the line wraps, the composer fills the width, the chips wrap to a second row, and ProjectList's rows drop to its narrow layouts.

## Motion
Nothing animates on first paint. Chip hover is a colour fade; pressing a chip or Start is press feedback (0.97 and 0.94). Filling the composer is instant. Cinder's motion is its own (see Cinder).

## Simple vs Technical
Identical.

## Accessibility
- The line is the page's `h1`. The composer's textarea is labelled "Describe what to build"; App or Website and the depth are `role="group"` toggle button sets with `aria-pressed`.
- The ideas are buttons in a `role="group"` named "Starter ideas"; their icons are `aria-hidden`. ↵ in the composer starts; ⇧↵ adds a line.
- Cinder is decorative (`aria-hidden`).
- Focus lands in the composer when Home opens, so a person can type at once.

## Writing
- The line is plain and specific: what to describe, nothing else. Sentence case, no full stop.
- Chips are two words naming a real, small thing, different from each other: one app, one app for a phone, one site. The sentence they put in the composer says who it is for and what it does.
- The Start button is named for the action: Start.

## Markup
```html
<div class="k-hstart k-hstart--first">
  <span class="k-cinder k-hstart__cinder" data-cinder="portrait" data-scale="3" data-mood="idle" data-cinder-listen=".k-composer"></span>
  <h1 class="k-hstart__hero">Describe the app or site you want</h1>
  <div class="k-composer k-composer--lg">…</div>
  <div class="k-hstart__ideas" role="group" aria-label="Starter ideas">
    <button class="k-hstart__idea" data-kind="app" data-idea="A booking tool for six physiotherapy clinics…"><svg class="k-i k-i--sm">…</svg>Clinic bookings</button>
  </div>
</div>
```
''')


# ================================================================== SettingsRow
FAKE_KEY = 'sk-ant-api03-Xq7mT2vLd9RwHn4BzYc1'
MASK = 'sk-ant-••••••••••••••••••Yc1'


def text_col(label, key='', hint='', tag='span', after=''):
    k = f'<span class="k-srow__key">{key}</span>' if key else ''
    h = f'<p class="k-srow__hint">{hint}</p>' if hint else ''
    return f'<div class="k-srow__text"><{tag} class="k-srow__label">{label}{k}</{tag}>{h}{after}</div>'


def sw_row(label, hint, on, key=''):
    return f'''<div class="k-srow" data-apply>
          {text_col(label, key, hint)}
          <div class="k-srow__control"><span class="k-srow__saved" role="status"></span><button class="k-switch" role="switch" aria-checked="{on}" aria-label="{label}"></button></div>
        </div>'''


def num_row(label, key, unit, val, orig=None, invalid=False):
    orig = val if orig is None else orig
    inv = ' aria-invalid="true"' if invalid else ''
    err = f'<span class="k-field__error"{"" if invalid else " hidden"}>{I("warning-circle", "k-i--sm")}Enter a number above zero.</span>'
    return f'''<div class="k-srow">
          {text_col(label, key, tag='label', after=err)}
          <div class="k-srow__control"><span class="k-srow__num"><input class="k-input" type="number" inputmode="decimal" min="1" value="{val}" data-orig="{orig}" aria-label="{label}"{inv}><span class="k-srow__unit">{unit}</span></span></div>
        </div>'''


def foot(state='clean'):
    if state == 'clean':
        return '''<footer class="k-sgroup__foot"><button class="k-btn k-btn--ghost k-sgroup__discard" inert><span class="k-btn__label">Discard</span></button><button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Nothing to save yet" data-save><span class="k-btn__label">Save changes</span></button></footer>'''
    if state == 'dirty':
        return '''<footer class="k-sgroup__foot"><button class="k-btn k-btn--ghost k-sgroup__discard"><span class="k-btn__label">Discard</span></button><button class="k-btn k-btn--primary" data-save><span class="k-btn__label">Save changes</span></button></footer>'''
    if state == 'invalid':
        return '''<footer class="k-sgroup__foot"><button class="k-btn k-btn--ghost k-sgroup__discard"><span class="k-btn__label">Discard</span></button><button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Fix the highlighted field first" data-save><span class="k-btn__label">Save changes</span></button></footer>'''
    return f'''<footer class="k-sgroup__foot"><button class="k-btn k-btn--ghost k-sgroup__discard" inert><span class="k-btn__label">Discard</span></button><button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Everything is saved" data-save><span class="k-btn__label">{I('check')}Saved</span></button></footer>'''


def secret_row(state='masked'):
    if state == 'missing':
        miss = badge('FAILED', word='Missing', size='sm', glyph='warning-circle')
        return f'''<div class="k-srow">
          {text_col('API key ' + miss, 'ANTHROPIC_API_KEY', 'Builds wait until a key is added')}
          <div class="k-srow__control"><input class="k-input k-input--mono k-srow__text-input" type="password" placeholder="Paste a key" aria-label="API key" autocomplete="off"><button class="k-btn k-btn--secondary" aria-disabled="true" data-tip="Paste a key first"><span class="k-btn__label">Add key</span></button></div>
        </div>'''
    shown = state == 'shown'
    val = FAKE_KEY if shown else MASK
    return f'''<div class="k-srow" data-secret>
          {text_col('API key', 'ANTHROPIC_API_KEY')}
          <div class="k-srow__control"><span class="k-srow__secret"><code class="k-srow__secretval"{' data-shown' if shown else ''} data-mask="{MASK}" data-key="{FAKE_KEY}" aria-label="API key{'' if shown else ', hidden'}">{val}</code><button class="k-iconbtn k-srow__swap" data-copy aria-label="Copy the key" data-tip="Copy the key">{I('copy')}{I('check')}</button><button class="k-iconbtn k-srow__swap" data-reveal aria-pressed="{'true' if shown else 'false'}" aria-label="Show the key" data-tip="{'Hide the key' if shown else 'Show the key'}">{I('eye')}{I('eye-slash')}</button></span></div>
        </div>'''


def prev_row(name, up, ports, state='run'):
    st = badge('LIVE', up, word='Running', size='sm') if state == 'run' else badge('ARCHIVED', up, word='Idle', size='sm', glyph='moon', tone='neutral')
    return f'''<div class="k-srow" data-preview>
          {text_col(name, ports)}
          <div class="k-srow__control"><span class="k-srow__state" data-pstate>{st}</span><button class="k-btn k-btn--secondary k-btn--sm" aria-label="Stop {name}"><span class="k-btn__label">Stop</span></button></div>
        </div>'''


nav_items = [('claude', 'Claude access'), ('limits', 'Limits per build'), ('builds', 'Builds'), ('image', 'Builder image'), ('previews', 'Running previews')]
nav = ''.join(f'<a class="k-snav__item" href="#set-{k}"{" aria-current=\"true\"" if i == 0 else ""}>{t}</a>' for i, (k, t) in enumerate(nav_items))


def group(id_, title, body, desc='', attrs=''):
    d = f'<p class="k-sgroup__desc">{desc}</p>' if desc else ''
    return f'''<section class="k-sgroup" id="set-{id_}" aria-label="{title}"{attrs}>
            <header class="k-sgroup__head"><h2 class="k-sgroup__title">{title}</h2>{d}</header>
            <div class="k-sgroup__card">{body}</div>
          </section>'''


claude = f'''<div class="k-srow" data-apply>
              {text_col('Connect with', 'STUDIO_CLAUDE_AUTH', 'Sets who is billed', tag='label')}
              <div class="k-srow__control"><span class="k-srow__saved" role="status"></span><span class="k-srow__select"><select class="k-input" aria-label="Connect with"><option>Claude subscription</option><option selected>API key</option></select>{I('caret-up-down', 'k-i--sm')}</span></div>
            </div>
            {secret_row('masked')}'''
limits = num_row('Turns', 'limits.turns', '', 120) + num_row('Cost', 'limits.costUsd', 'USD', 18, 12) + num_row('Time', 'limits.minutes', 'minutes', 45) + foot('dirty')
builds = f'''<div class="k-srow" data-apply>
              {text_col('Builds at once', 'concurrency', 'More wait in a queue')}
              <div class="k-srow__control"><span class="k-srow__saved" role="status"></span><div class="k-seg" role="group" aria-label="Builds at once"><button class="k-seg__item k-num" aria-pressed="false">1</button><button class="k-seg__item k-num" aria-pressed="true">2</button><button class="k-seg__item k-num" aria-pressed="false">3</button><button class="k-seg__item k-num" aria-pressed="false">4</button></div></div>
            </div>
            {sw_row('Check the look after each build', 'Slower, but fixes what looks wrong', 'false', 'review')}'''
image = f'''<div class="k-srow">
              {text_col('Image tag', 'image.tag', 'Built 26h ago<span class="k-srow__tech"> · bun run studio:image</span>', tag='label')}
              <div class="k-srow__control"><input class="k-input k-input--mono k-srow__text-input" value="codecraft-builder:7f3c2e1" data-orig="codecraft-builder:7f3c2e1" aria-label="Image tag" spellcheck="false"></div>
            </div>
            {foot()}'''
previews = prev_row('Tidemark', '42m', ':4101 · :4102') + prev_row('Atelier Tejo', '5h 10m', ':4103 · :4104') + prev_row('Fieldnote', '12m', ':4105 · :4106', 'idle')

page = f'''<div class="k-set" data-view="simple">
      <div class="k-set__page">
        <h1 class="k-set__title">Settings</h1>
        <nav class="k-snav" aria-label="Settings sections">{nav}</nav>
        <div class="k-set__body">
          {group('claude', 'Claude access', claude)}
          {group('limits', 'Limits per build', limits, 'At a limit, a build stops and keeps its work.', ' data-form data-dirty')}
          {group('builds', 'Builds', builds)}
          {group('image', 'Builder image', image, attrs=' data-form')}
          {group('previews', 'Running previews', previews, 'Each stops after 30 idle minutes.')}
        </div>
      </div>
    </div>'''

navstates = '''<div class="k-spec__row" style="gap:8px"><a class="k-snav__item" href="#">Rest</a><a class="k-snav__item is-hover" href="#">Hover</a><a class="k-snav__item is-active" href="#">Pressed</a><a class="k-snav__item is-focus" href="#">Focus</a><a class="k-snav__item" href="#" aria-current="true">Current</a></div>'''


def mini(row, foot_html, attrs='data-form'):
    return f'''<section class="k-sgroup" {attrs}><div class="k-sgroup__card">{row}{foot_html}</div></section>'''


states = f'''<div class="k-set__states">
      <span class="k-spec__label">Section nav</span>{navstates}
      <span class="k-spec__label">Key shown</span><div class="k-sgroup__card">{secret_row('shown')}</div>
      <span class="k-spec__label">Key missing</span><div class="k-sgroup__card">{secret_row('missing')}</div>
      <span class="k-spec__label">Invalid</span>{mini(num_row('Cost', 'limits.costUsd', 'USD', 0, 12, True), foot('invalid'), 'data-form data-dirty')}
      <span class="k-spec__label">Saved</span>{mini(num_row('Time', 'limits.minutes', 'minutes', 60, 60), foot('saved'))}
      <span class="k-spec__label">Technical</span><div class="k-sgroup__card" data-view="technical">{num_row('Cost', 'limits.costUsd', 'USD', 12)}{prev_row('Tidemark', '42m', ':4101 · :4102')}</div>
    </div>'''

set_body = f'''{page}
    <span class="k-spec__label">States</span>
{states}'''

SET_JS = '''document.querySelectorAll('.k-spec > [data-theme]').forEach(function (pane) {
  var timers = new WeakMap();
  function flash(row) {
    var s = row.querySelector('.k-srow__saved'); if (!s) return;
    clearTimeout(timers.get(s)); s.innerHTML = Kiln.icon('check', 'k-i--sm') + 'Saved';
    requestAnimationFrame(function () { requestAnimationFrame(function () { s.setAttribute('data-show', ''); }); });
    timers.set(s, setTimeout(function () { s.removeAttribute('data-show'); timers.set(s, setTimeout(function () { s.innerHTML = ''; }, 200)); }, 1800));
  }
  pane.addEventListener('click', function (e) {
    /* section nav: the current section */
    var a = e.target.closest('.k-snav__item'); if (a) { e.preventDefault(); a.parentNode.querySelectorAll('.k-snav__item').forEach(function (x) { x.removeAttribute('aria-current'); }); a.setAttribute('aria-current', 'true'); return; }
    /* switches, segmented choices and selects apply at once */
    var sw = e.target.closest('.k-switch');
    if (sw) { sw.setAttribute('aria-checked', String(sw.getAttribute('aria-checked') !== 'true')); flash(sw.closest('.k-srow')); return; }
    var seg = e.target.closest('[data-apply] .k-seg__item');
    if (seg) { seg.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === seg)); }); flash(seg.closest('.k-srow')); return; }
    /* the secret: copy without showing, show on purpose */
    var rev = e.target.closest('[data-reveal]');
    if (rev) {
      var val = rev.closest('.k-srow').querySelector('.k-srow__secretval'), show = rev.getAttribute('aria-pressed') !== 'true';
      rev.setAttribute('aria-pressed', String(show)); rev.setAttribute('data-tip', show ? 'Hide the key' : 'Show the key');
      val.setAttribute('data-swapping', '');
      setTimeout(function () { val.textContent = show ? val.getAttribute('data-key') : val.getAttribute('data-mask'); val.toggleAttribute('data-shown', show); val.setAttribute('aria-label', show ? 'API key' : 'API key, hidden'); requestAnimationFrame(function () { val.removeAttribute('data-swapping'); }); }, 180);
      clearTimeout(rev._t); if (show) rev._t = setTimeout(function () { if (rev.getAttribute('aria-pressed') === 'true') rev.click(); }, 12000);
      return;
    }
    var cp = e.target.closest('[data-copy]');
    if (cp) { cp.setAttribute('data-done', ''); cp.setAttribute('data-tip', 'Copied'); setTimeout(function () { cp.removeAttribute('data-done'); cp.setAttribute('data-tip', 'Copy the key'); }, 1400); return; }
    /* stopping a preview: the badge says Stopped, the button stays Stop and turns off */
    var st = e.target.closest('[data-preview] .k-btn');
    if (st && !st.getAttribute('aria-disabled')) {
      var row = st.closest('[data-preview]');
      st.setAttribute('aria-busy', 'true'); if (!st.querySelector('.k-spinner')) st.insertAdjacentHTML('beforeend', '<span class="k-spinner"></span>');
      setTimeout(function () {
        st.removeAttribute('aria-busy'); st.setAttribute('aria-disabled', 'true'); st.setAttribute('data-tip', 'Opening the project starts it again');
        var ps = row.querySelector('[data-pstate] .k-status'); ps.setAttribute('data-swapping', '');
        setTimeout(function () { ps.className = 'k-status k-status--sm k-status--neutral'; ps.innerHTML = '<span class="k-status__glyph" aria-hidden="true">' + Kiln.icon('prohibit', 'k-i--sm') + '</span><span class="k-status__text">Stopped</span>'; requestAnimationFrame(function () { ps.removeAttribute('data-swapping'); }); }, 180);
      }, 700);
      return;
    }
    /* save and discard */
    var save = e.target.closest('[data-save]');
    if (save) { if (save.getAttribute('aria-disabled') === 'true') return; commit(save.closest('[data-form]')); return; }
    var dis = e.target.closest('.k-sgroup__discard');
    if (dis) { var g = dis.closest('[data-form]'); g.querySelectorAll('[data-orig]').forEach(function (i) { i.value = i.getAttribute('data-orig'); }); refresh(g); }
  });
  pane.addEventListener('change', function (e) { var sel = e.target.closest('select'); if (sel) flash(sel.closest('.k-srow')); });
  function refresh(g) {
    var inputs = g.querySelectorAll('[data-orig]'), dirty = false, bad = false;
    inputs.forEach(function (i) {
      var changed = i.value !== i.getAttribute('data-orig'), invalid = i.type === 'number' ? !(parseFloat(i.value) > 0) : !i.value.trim();
      dirty = dirty || changed; bad = bad || invalid;
      var err = i.closest('.k-srow').querySelector('.k-field__error');
      if (invalid) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      if (err) err.hidden = !invalid;
    });
    var save = g.querySelector('.k-btn--primary'), dis = g.querySelector('.k-sgroup__discard');
    clearTimeout(save._t); var lab = save.querySelector('.k-btn__label');
    if (lab.textContent.trim() === 'Saved') lab.innerHTML = 'Save changes';
    g.toggleAttribute('data-dirty', dirty); dis.inert = !dirty;
    if (dirty && !bad) { save.removeAttribute('aria-disabled'); save.removeAttribute('data-tip'); }
    else { save.setAttribute('aria-disabled', 'true'); save.setAttribute('data-tip', bad ? 'Fix the highlighted field first' : 'Nothing to save yet'); }
  }
  function commit(g) {
    var save = g.querySelector('.k-btn--primary');
    g.querySelectorAll('[data-orig]').forEach(function (i) { i.setAttribute('data-orig', i.value); });
    g.removeAttribute('data-dirty'); g.querySelector('.k-sgroup__discard').inert = true;
    save.setAttribute('aria-disabled', 'true'); save.setAttribute('data-tip', 'Everything is saved');
    Kiln.swap(save, Kiln.icon('check') + 'Saved');
    save._t = setTimeout(function () { Kiln.swap(save, 'Save changes'); save.setAttribute('data-tip', 'Nothing to save yet'); }, 1800);
  }
  pane.querySelectorAll('[data-form]').forEach(function (g) { g.addEventListener('input', function () { refresh(g); }); });
});'''

write('SettingsRow', spec('<!-- @dsCard group="Settings" height=3736 width=1000 subtitle="A section nav and groups of rows · switch, select, segmented, text, number with unit, a secret key, Save and Discard" -->', set_body, SET_JS, stack=True), '''
# SettingsRow

A settings row is one setting on an admin page: its name on the left, with a short hint only when the name does not say enough, and its control on the right, in a group with the settings that belong with it.

## Layout
- **Page:** the title (`title`), then a 188px section nav on the left (`k-snav`) and the groups on the right, 48px apart. The nav is sticky. Under 640px of page width the nav becomes a scrolling row above the groups, and each row's control drops under its text.
- **Group** (`k-sgroup`): a `heading` title, an optional one-line `body-sm` description in `text-muted`, then a `surface` card with a `line` edge and `radius-xl`. Groups are `space-8` apart. Rows are divided by hairlines.
- **Row** (`k-srow`, at least 56px, 16px side padding): the label (`label`, `ink`) on the left, the control on the right. A hint (`body-sm`, `text-muted`) appears only when it changes the decision ("Sets who is billed", "More wait in a queue"); a number's unit, a status badge or the control itself say the rest.
- **Section nav item** (`k-snav__item`, 32px, `radius-sm`): `text-secondary` at rest; hover `surface-hover` and `text`; the current section `surface-active` and `ink`. Pressed scales to 0.97. Focus is the 2px ring at a 2px offset.

## Controls
- **Switch** (batch 1): on or off. Applies at once.
- **Select** (`k-srow__select`): a real `<select>` styled as a `k-input`, with a `caret-up-down` icon. Applies at once. A choice of a few numbers (builds at once, 1 to 4) is a segmented control instead.
- **Text field** (`k-input`, mono for machine values such as an image tag, 264px and never wider than its row): applies on Save.
- **Number with a unit** (`k-srow__num`): an 88px right-aligned `k-input` with tabular figures and no spinner arrows, then the unit in `text-muted` ("USD", "minutes"; nothing when the label already names it, as with Turns). Applies on Save. A value that is empty or not above zero turns the field's edge `danger`, shows "Enter a number above zero." under the label, and keeps Save disabled.
- **Secret** (`k-srow__secret`): the value masked in a `surface-sunken` mono field with only its first and last characters showing; Copy copies without showing (its icon swaps to a check for 1.4 seconds, tooltip "Copied"); Show (`aria-pressed`) reveals it on purpose and hides it again after 12 seconds. A present key needs no badge: the masked value shows it is there. A missing key shows `Missing` in `danger` beside the label, one hint ("Builds wait until a key is added"), an empty field and `Add key`, which waits for text.

## Applying changes
- **At once:** switches, selects and segmented choices save as they change. Studio confirms with a toast; the specimen shows a quiet `Saved` with a check beside the control, fading in over `dur-enter` and out over `dur-exit`.
- **On Save:** text and number fields wait. The group's footer has Save, disabled (`aria-disabled`, tooltip "Nothing to save yet") until something changes. Then Discard appears to its left, so Save never moves (fade and a 4px slide over `dur-enter`; out over `dur-exit`). Save crossfades with a 2px blur to `Saved` with a check, then back to `Save changes` after 1.8 seconds. If a field is invalid, the tooltip says "Fix the highlighted field first".
- Each group with fields has its own footer, so saving Limits never touches the Builder image.

## Running previews
The project's name, and on the right its status with the time (`Running · 42m`, `Idle · 12m`) and Stop. Stop shows a spinner, then the badge crossfades to `Stopped` and Stop turns off, with the tooltip "Opening the project starts it again". The button keeps its name, so the row never says Stopped twice. Stopping loses nothing, so it asks no confirmation.

## Motion
- **Press feedback** on nav items and buttons; switch and segment motion from batch 1.
- **Crossfade with a 2px blur:** Save to Saved, a secret's mask to its value, a status to Stopped.
- **Inline confirmation** fades; nothing slides except Discard's 4px.
- Reduced motion: Discard keeps its fade and loses the slide; presses do not scale.

## Simple vs Technical
Technical adds each setting's key in mono after its label (`limits.costUsd`, `STUDIO_CLAUDE_AUTH`, `ANTHROPIC_API_KEY`), the command that rebuilds the image, and each preview's ports. The settings themselves are the same in both.

## Accessibility
- Every control has a label: the row's `<label>` for text, number and select, `aria-label` for a switch, a segmented group and icon buttons. A hint is linked with `aria-describedby`.
- A switch is `role="switch"` with `aria-checked`. The saved confirmation is `role="status"`.
- Disabled Save and Stop use `aria-disabled` so their tooltips can open and say why. Discard is `inert` while hidden.
- Settings are for admins: anyone else sees an empty state that says so, and the backend refuses the requests anyway.

## Writing
- Labels name the setting ("Turns", "Cost", "Builds at once"); a verb only where the setting is an action ("Check the look after each build").
- A hint is a fragment of at most six words, no full stop. A group description is one short sentence.
- Units are real and sit beside the number. Buttons: Save changes, Saved, Discard, Add key, Stop.
- Never "Click here to", never "Are you sure?".

## Markup
```html
<section class="k-sgroup" data-form>
  <header class="k-sgroup__head"><h2 class="k-sgroup__title">Limits per build</h2><p class="k-sgroup__desc">At a limit, a build stops and keeps its work.</p></header>
  <div class="k-sgroup__card">
    <div class="k-srow">
      <div class="k-srow__text"><label class="k-srow__label" for="cost">Cost<span class="k-srow__key">limits.costUsd</span></label></div>
      <div class="k-srow__control"><span class="k-srow__num"><input class="k-input" id="cost" type="number" min="1" value="12"><span class="k-srow__unit">USD</span></span></div>
    </div>
    <footer class="k-sgroup__foot">
      <button class="k-btn k-btn--ghost k-sgroup__discard" inert><span class="k-btn__label">Discard</span></button>
      <button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Nothing to save yet"><span class="k-btn__label">Save changes</span></button>
    </footer>
  </div>
</section>
```
''')
print('written')
