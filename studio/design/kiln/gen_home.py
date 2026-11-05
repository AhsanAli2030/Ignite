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

A project row is one project as a dense list line: the whole row is a link that opens the project's workspace. Home draws its projects as ProjectTiles; it lists archived projects as rows, behind the Archived button, and narrow lists elsewhere (a project picker) use the row too.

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


# ================================================================== ProjectTile
def spage(body, cls='', dw=640):
    return f'<div class="k-ptile__page k-ptile__spec{cls}" style="--k-dw:{dw}px">{body}</div>'


def ssec(state, real, bars):
    return f'<div class="k-ptile__sec" data-state="{state}"><div class="k-ptile__real">{real}</div><div class="k-ptile__sk">' + ''.join(f'<i style="width:{w}%"></i>' for w in bars) + '</div></div>'


S_NAV = '<div class="k-ptile__spec-nav"><b></b><i></i><i></i><i></i></div>'
S_CARDS = '<div class="k-ptile__spec-row">' + '<div class="k-ptile__spec-card"><i></i><b></b></div>' * 3 + '</div>'
S_LIST = '<div class="k-ptile__spec-list"></div>'
S_TITLE = '<span class="k-ptile__spec-title"></span>'
S_PAGE = S_NAV + f'<div class="k-ptile__spec-body">{S_TITLE}{S_CARDS}{S_LIST}</div>'
MINIS = {
    'live': spage(S_PAGE), 'failed': spage(S_PAGE), 'archived': spage(S_PAGE),
    'drafting': spage(S_PAGE, ' k-ptile__spec--sketch'), 'planned': spage(S_PAGE, ' k-ptile__spec--plan'),
    'building': spage(ssec('drawn', S_NAV, [30]) + '<div class="k-ptile__spec-body">' + ssec('drawn', S_TITLE, [40]) + ssec('firing', S_CARDS, [70, 50]) + ssec('raw', S_LIST, [60, 45, 52]) + '</div>', ' k-ptile__spec--build', 900),
}
TSTATUS = {'drafting': 'DRAFTING', 'planned': 'SPEC_READY', 'building': 'BUILDING', 'live': 'LIVE', 'failed': 'FAILED', 'archived': 'ARCHIVED'}


def ptile(name, state, meta=None, nxt=None, aside=None, site=False, sm=False, tech='', cls='', idea=None, attrs=''):
    """One ProjectTile. sm: the shelf size (name and when). idea: a starter idea (a button that fills the composer)."""
    kind = f'<span class="k-ptile__kind" role="img" aria-label="Website" data-tip="Website">{I("globe", "k-i--sm")}</span>' if site and not idea else ''
    if idea or sm:
        foot = f'<span class="k-ptile__title"><span class="k-ptile__name" data-trunc>{name}</span>{kind}' + (f'<span class="k-ptile__aside">{aside}</span>' if aside else '') + '</span>'
    else:
        right = f'<span class="k-ptile__next">{nxt}{I("arrow-right")}</span>' if nxt else (f'<span class="k-ptile__aside">{aside}</span>' if aside else '')
        foot = f'<span class="k-ptile__title"><span class="k-ptile__name" data-trunc>{name}</span>{kind}</span><span class="k-ptile__meta">{badge(TSTATUS[state], meta)}{right}</span>'
    foot += f'<span class="k-ptile__tech">{tech}</span>' if tech else ''
    glow = '<span class="k-ptile__glow" aria-hidden="true"></span>' if state == 'building' else ''
    tag, a = ('button', f' type="button" data-idea="{idea}"') if idea else ('a', f' href="#{name.lower().replace(" ", "-")}"')
    return (f'<{tag} class="k-ptile{" k-ptile--sm" if sm or idea else ""}{cls}"{a}{"" if idea else f" data-state={chr(34)}{state}{chr(34)}"}{attrs}>'
            f'<span class="k-ptile__frame">{glow}<span class="k-ptile__mini" aria-hidden="true">{MINIS[state]}</span></span>'
            f'<span class="k-ptile__foot">{foot}</span></{tag}>')


TILE_JS = '''/* the page scales each miniature to its tile: --k-s = the miniature's width / its design width (--k-dw) */
var kRO = new ResizeObserver(function (es) { es.forEach(function (e) { var pg = e.target.querySelector('.k-ptile__page'); if (pg && e.target.clientWidth) pg.style.setProperty('--k-s', (e.target.clientWidth / parseFloat(pg.style.getPropertyValue('--k-dw'))).toFixed(4)); }); });
document.querySelectorAll('.k-ptile__mini').forEach(function (m) { kRO.observe(m); });
document.addEventListener('click', function (e) { if (e.target.closest('.k-ptile')) e.preventDefault(); });'''

AGO = lambda n, u: f'<span class="k-num">{n}{u}</span> ago'
T_STATES = [
    ptile('Northfield School of Architecture', 'drafting', '38%', 'Continue', site=True),
    ptile('Marrow &amp; Grain', 'planned', None, 'Review the plan', site=True),
    ptile('Harbour Clinics', 'building', '2m', aside='<span class="k-num">2</span> of <span class="k-num">8</span> pages'),
    ptile('Northwind Kitchen', 'failed', None, 'Fix it'),
]
tile_body = f'''    <span class="k-spec__label">In progress: drafting, plan ready, building, needs a fix</span>
    <ul class="k-ptile__specs">{''.join(f'<li>{x}</li>' for x in T_STATES)}</ul>
    <span class="k-spec__label">Live and archived (small)</span>
    <ul class="k-ptile__specs"><li>{ptile('Atelier Tejo', 'live', sm=True, site=True, aside=AGO(1, 'd'))}</li><li>{ptile('Tidemark', 'live', sm=True, aside=AGO(3, 'd'))}</li><li>{ptile('Brightside Tutors', 'archived', sm=True, aside='19 Oct')}</li><li>{ptile('Bakery website', 'live', idea='A website for a neighbourhood bakery')}</li></ul>
    <div class="k-spec__grid" style="grid-template-columns:88px repeat(3, minmax(0, 220px))">
      <span class="k-spec__label">States</span>
      <div>{ptile('Tidemark', 'live', None, 'Open', cls=' is-hover', attrs=' tabindex="-1"')}</div>
      <div>{ptile('Tidemark', 'live', None, 'Open', cls=' is-active', attrs=' tabindex="-1"')}</div>
      <div>{ptile('Tidemark', 'live', None, 'Open', cls=' is-focus', attrs=' tabindex="-1"')}</div>
      <span class="k-spec__label">Technical</span>
      <div data-view="technical">{ptile('Harbour Clinics', 'building', '2m', tech='harbour-clinics · build 3')}</div>
      <div data-view="technical">{ptile('Marrow &amp; Grain', 'planned', None, 'Review the plan', site=True, tech='marrow-and-grain · spec 2')}</div>
      <div style="max-width:196px">{ptile('Northwind Kitchen', 'failed', None, 'Fix it')}</div>
    </div>'''

write('ProjectTile', spec('<!-- @dsCard group="Home" height=1560 width=1000 subtitle="One project as a miniature of itself · the state told by the miniature · heat only while it is built" -->', tile_body, TILE_JS + '\n' + TRUNC_JS.replace("'.k-prow__name, .k-prow__line'", "'.k-ptile__name'").replace("'.k-prows'", "'.k-ptile__foot'"), stack=True), '''
# ProjectTile

A project tile is one project on Home, drawn as a miniature of itself: the state is told by the picture, not by words, and the whole tile opens the project's workspace.

## Anatomy
- **Frame** (`k-ptile__frame`): holds the miniature, the heat (`k-ptile__glow`) and nothing else. `radius-lg`.
- **Miniature** (`k-ptile__mini`): `radius-lg`, a `line` hairline drawn over the picture (so a light app and a dark one both get an edge), `aspect-ratio` 6:5 on the bench and 16:9 small. Inside, **the page** (`k-ptile__page`) is the person's app or site drawn at a design width (`--k-dw`, 640 to 1200px) in its own palette and type, scaled to the tile (`--k-s` = miniature width ÷ design width, set by the page and kept right with a ResizeObserver). In the product a live miniature is the app's screenshot; drafting, planned and building ones are drawn from the brief and the plan.
- **Words** (`k-ptile__foot`): the name (`heading` 15/22 at 600, `ink`; one line, `data-trunc`), a site's 14px `globe` (tooltip "Website"), then one line: a StatusBadge on the left and on the right the one thing to do next (`k-ptile__next`, `label` 13/18 at 500, `text-secondary`, a 14px `arrow-right`) or a quiet fact (`k-ptile__aside`, `caption`, `text-muted`): "2 of 8 pages".
- **Small** (`k-ptile--sm`, the shelf and the starter ideas): the miniature at 16:9, and one line: the name (13/18 at 500, `text`) and, on the right, when it last changed ("1d ago", its tooltip the exact time).

## States (`data-state` on the tile)
The miniature says where the project stands, in Kiln's own making language:

| State | API status | The miniature | Words |
|---|---|---|---|
| `drafting` | DRAFTING, READY | A dashed sketch in Kiln's neutrals on `surface-sunken`: only what the interview has settled is written (the name, the sections named so far); everything else is a dashed outline | Drafting · 38%, Continue |
| `planned` | SPEC_READY | The plan as sheets on the `stage`: its pages laid out in its own palette, every block a crisp outline, no words written yet | Plan ready, Review the plan |
| `building` | SPECCING, BUILDING | The page being made, on `stage-sunken`: finished sections in the app's colours, the section in the kiln with an `ember` edge and tint, the rest raw and dashed. The miniature's edge is `ember` and its glow breathes (40% to 100% over `dur-breathe`). **The only heat on Home** | Building · 2m, 2 of 8 pages |
| `live` | LIVE, STOPPED | The app or site itself, in its own brand, with its own data | Name, 1d ago |
| `failed` | FAILED, SPEC_FAILED | The last good version, untouched, with the miniature's edge in `danger`: one quiet mark | Needs a fix, Fix it |
| `archived` | ARCHIVED | Grey at 55% | (Home lists archived projects as ProjectRows) |

The sections of a page being made are `k-ptile__sec` with `data-state` `raw`, `firing` or `drawn`, each holding its real content (`k-ptile__real`) and its sketch (`k-ptile__sk`, bars in `stage-line`).

## Interaction
- **Hover** (fine pointers): the miniature's edge steps to `line-control` and the next step to `ink`, its arrow moving 2px, over `dur-hover`. Forced with `.is-hover`.
- **Pressed:** the frame scales to 0.985 (`dur-press`, `ease-out`). Forced with `.is-active`.
- **Focus:** the 2px `focus` ring 4px outside the whole tile. Forced with `.is-focus`.
- **Narrow** (a tile under about 220px): the next step drops under the status (container query on the words).

## Motion
- **Arriving with the page:** tiles fade in and rise 6px, staggered `dur-stream` apart (`data-enter` and `--k-i`).
- **Heat:** the building miniature's glow breathes while it builds. As the build moves on, the section in the kiln **cools** (its edge to transparent over `dur-cool`, `ease-cool`) while its real content fades in 8px low over `dur-enter`, and the next raw section fires.
- **Reduced motion:** the glow stays lit without breathing; tiles and sections fade without rising.

## Simple vs Technical
Technical adds one mono line under the words (`k-ptile__tech`, 11/16, `text-muted`): the slug and the job, `harbour-clinics · build 3`, or the preview's port. The StatusBadge carries the raw API status as its tooltip.

## Accessibility
- A project tile is an `<a>`; its name, status and next step read as one link. The miniature is `aria-hidden`; the globe is `role="img"` named "Website". A starter idea is a `<button>` with `data-idea`.
- Status is never the picture alone: the StatusBadge names it in words.

## Writing
- The next step is a verb and an object, two or three words: Continue, Review the plan, Fix it. Building has no step for the person; it says how far it is.
- No description line: the miniature shows what the project is.

## Markup
```html
<a class="k-ptile" href="/p/harbour-clinics" data-state="building">
  <span class="k-ptile__frame" data-cinder-perch>
    <span class="k-ptile__glow" aria-hidden="true"></span>
    <span class="k-ptile__mini" aria-hidden="true">
      <div class="k-ptile__page" style="--k-dw:1200px; --k-s:.42">
        <div class="k-ptile__sec" data-state="drawn"><div class="k-ptile__real">…the app's nav…</div><div class="k-ptile__sk"><i style="width:30%"></i></div></div>
        <div class="k-ptile__sec" data-state="firing">…</div>
      </div>
    </span>
  </span>
  <span class="k-ptile__foot">
    <span class="k-ptile__title"><span class="k-ptile__name" data-trunc>Harbour Clinics</span></span>
    <span class="k-ptile__meta"><!-- StatusBadge --><span class="k-ptile__aside">2 of 8 pages</span></span>
    <span class="k-ptile__tech">harbour-clinics · build 3</span>
  </span>
</a>
```
''')


# ================================================================== ProjectList
def bench(tiles):
    return '<ul class="k-plist__bench">' + ''.join(f'<li{" class=" + chr(34) + "k-plist__lead" + chr(34) if i == 0 else ""}>{t}</li>' for i, t in enumerate(tiles)) + '</ul>'


def plist(show_archived=False):
    arch_btn = f'<button class="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded="{"true" if show_archived else "false"}"><span class="k-btn__label">Archived<span class="k-plist__n k-num">1</span></span>{I("caret-down", "k-i--sm")}</button>'
    rows = f'<ul class="k-prows k-plist__archived"{"" if show_archived else " hidden"}><li class="k-prows__item">{prow(P["brightside"])}</li></ul>'
    return f'''<div class="k-plist" data-plist>
      <section class="k-plist__group"><header class="k-plist__head"><h2 class="k-plist__title">In progress<span class="k-plist__n k-num">4</span></h2></header>
        {bench([T_STATES[2], T_STATES[0], T_STATES[1], T_STATES[3]])}</section>
      <section class="k-plist__group"><header class="k-plist__head"><h2 class="k-plist__title">Live<span class="k-plist__n k-num">2</span></h2>{arch_btn}</header>
        <ul class="k-plist__shelf"><li>{ptile('Atelier Tejo', 'live', sm=True, site=True, aside=AGO(1, 'd'))}</li><li>{ptile('Tidemark', 'live', sm=True, aside=AGO(3, 'd'))}</li></ul>
        {rows}</section>
    </div>'''


PLIST_JS = TILE_JS + '''
document.addEventListener('click', function (e) {
  var b = e.target.closest('.k-plist__more'); if (!b) return;
  var open = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', String(open));
  b.closest('.k-plist__group').querySelector('.k-plist__archived').hidden = !open;
});
''' + TRUNC_JS.replace("'.k-prow__name, .k-prow__line'", "'.k-ptile__name, .k-prow__name, .k-prow__line'").replace("'.k-prows'", "'.k-plist'")

list_body = f'''    {plist()}
    <span class="k-spec__label">Archived open</span>
    <div style="max-width:720px">{plist(True)}</div>'''

write('ProjectList', spec('<!-- @dsCard group="Home" height=1900 width=1000 subtitle="Home’s projects · in progress on the bench, live on the shelf, archived behind one quiet button" -->', list_body, PLIST_JS, stack=True), '''
# ProjectList

The project list is Home below the composer: what is in progress sits on the bench, larger, with the one thing to do next; what is live sits on the shelf, smaller; archived projects wait behind one quiet button. A person sees at a glance what needs them and gets back to it in one click.

## Anatomy
- **Two groups**, `space-12` apart, each a header (`k-plist__head`: the title in `subheading` 13/18 at 600, `ink`, and its count in `text-muted`, `k-num`) `space-3` above its tiles.
- **In progress** (`k-plist__bench`): ProjectTiles on a five-column grid, 16px apart. The **lead** (`k-plist__lead`) spans two columns: the project being built, or else the newest. Each tile takes two rows of the bench through `subgrid`, so every miniature and every line of words lines up across the row; the lead's miniature is as tall as the ones beside it.
- **Live** (`k-plist__shelf`): small ProjectTiles on the same five columns, 20px between rows.
- **Archived:** a `k-btn--ghost k-btn--sm` at the right of the Live header, "Archived" with its count and a caret, `aria-expanded`. It shows the archived projects as ProjectRows under the shelf (`k-plist__archived`); the caret turns over.
- Sorted by last change, newest first, inside each group; the lead goes first.

## Groups
- **In progress** is everything not live and not archived: drafting, ready, planning, plan ready, plan needs a fix, building, needs a fix.
- **Live** is projects whose build passed; a sleeping preview is still live.
- **Archived** stays out of both.

## Width
Container queries on the list:
- **960px and wider:** five columns; the lead spans two.
- **Under 960px:** three columns; the lead spans the row with its miniature at 21:9; the shelf has four columns.
- **Under 560px:** one column of tiles at 16:10; the shelf has two.

## States
- **Nothing in progress:** the group is not rendered.
- **Nothing live:** the Live header, then one line in `text-muted`: "Nothing live yet".
- **No projects at all** is not a list state: Home shows the first visit (HomeStart with its ideas).
- Opening Archived does not animate; it is a reveal people use often.

## Motion
The tiles arrive with the page, staggered (see ProjectTile). Nothing else moves; filtering and opening Archived never animate.

## Accessibility
- Each group is a `<section>` named by its header; the tiles are a `<ul>`.
- The Archived button's name includes the count ("Archived 1") and it says whether it is open (`aria-expanded`, `aria-controls`).

## Writing
- The headers are plain: In progress, Live. No helper text.
- One short line when a group is empty.

## Markup
```html
<div class="k-plist">
  <section class="k-plist__group" aria-labelledby="bench">
    <header class="k-plist__head"><h2 class="k-plist__title" id="bench">In progress<span class="k-plist__n k-num">4</span></h2></header>
    <ul class="k-plist__bench"><li class="k-plist__lead"><!-- ProjectTile --></li><li>…</li></ul>
  </section>
  <section class="k-plist__group" aria-labelledby="shelf">
    <header class="k-plist__head"><h2 class="k-plist__title" id="shelf">Live<span class="k-plist__n k-num">2</span></h2>
      <button class="k-btn k-btn--ghost k-btn--sm k-plist__more" aria-expanded="false" aria-controls="archived"><span class="k-btn__label">Archived<span class="k-plist__n k-num">1</span></span><svg class="k-i k-i--sm">…</svg></button></header>
    <ul class="k-plist__shelf"><li><!-- ProjectTile k-ptile--sm --></li></ul>
    <ul class="k-prows k-plist__archived" id="archived" hidden><!-- ProjectRow --></ul>
  </section>
</div>
```
''')


# ================================================================== HomeStart
# chip label, what it puts in the composer, kind, the miniature state used in the specimen
ideas = [
    ('Clinic bookings', 'A booking tool for six physiotherapy clinics: the front desk books, physios see their day, and the operations manager sees every clinic', 'app'),
    ('Site inspections', 'Site inspections from a phone, with photos, defects and sign-off by the site manager', 'app'),
    ('Bakery website', 'A website for a neighbourhood bakery: the menu, opening hours and orders for collection', 'site'),
]


def composer(placeholder):
    return f'''<div class="k-composer">
        <textarea class="k-composer__input" rows="1" placeholder="{placeholder}" aria-label="Describe what to build"></textarea>
        <div class="k-composer__bar">
          <div class="k-seg k-seg--sm" role="group" aria-label="Kind"><button class="k-seg__item" data-kind="app" aria-pressed="true">App</button><button class="k-seg__item" data-kind="site" aria-pressed="false">Website</button></div>
          <div class="k-seg k-seg--sm k-hstart__depth" role="group" aria-label="Interview"><button class="k-seg__item" aria-pressed="false" data-tip="About 5 questions">Quick</button><button class="k-seg__item" aria-pressed="true" data-tip="About 10 questions">Standard</button><button class="k-seg__item" aria-pressed="false" data-tip="15 to 20 questions">Thorough</button></div>
          <span class="k-sendslot"><button class="k-send" aria-label="Start" data-tip="Start" data-tip-kbd="↵" disabled>{I('arrow-up')}</button></span>
        </div>
      </div>'''


def start_block(first):
    if not first:
        return f'<div class="k-hstart" style="max-width:600px">{composer("Start something new: who is it for, and what should it do?")}</div>'
    tiles = ''.join(f'<li>{ptile(n, "live", idea=t.replace(chr(34), ""))}</li>' for n, t, k in ideas)
    return f'''<div class="k-hstart" style="max-width:720px">
      <h1 class="k-hstart__ask">What do you want to make?</h1>
      {composer("Who is it for, and what should it do?")}
      <ul class="k-hstart__ideas" aria-label="Starter ideas">{tiles}</ul>
    </div>'''


home_body = f'''    <span class="k-spec__label">With projects: the composer alone, above the list</span>
    {start_block(False)}
    <span class="k-spec__label">First visit: Studio's first question, the composer, three ideas</span>
    {start_block(True)}
    <span class="k-spec__label">Technical: the interview's depth joins the bar</span>
    <div data-view="technical">{start_block(False)}</div>'''

HOME_JS = TILE_JS + '''
document.querySelectorAll('.k-spec > [data-theme]').forEach(function (pane) {
  pane.addEventListener('click', function (e) {
    var idea = e.target.closest('[data-idea]');
    if (idea) {
      var c = idea.closest('.k-hstart').querySelector('.k-composer'), ta = c.querySelector('textarea');
      ta.value = idea.getAttribute('data-idea'); ta.dispatchEvent(new Event('input', { bubbles: true })); ta.focus();
      return;
    }
    var seg = e.target.closest('.k-composer .k-seg__item');
    if (seg) seg.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === seg)); });
  });
  pane.querySelectorAll('.k-composer').forEach(function (c) {
    var ta = c.querySelector('textarea'), send = c.querySelector('.k-send');
    ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
  });
});'''

write('HomeStart', spec('<!-- @dsCard group="Home" height=1240 width=1000 subtitle="Starting something new · the composer above the projects · the first visit: Studio’s first question and three ideas as miniatures" -->', home_body, HOME_JS, stack=True), '''
# HomeStart

HomeStart is where a person starts something new from Home: a compact composer, the same one they will talk to Studio with in the workspace. With projects it stands alone above them; on a first visit it carries Studio's first question and three starter ideas drawn as what they would become.

## Anatomy
- **The composer** (`k-composer`, batch 1's workspace composer, not the large one). Its placeholder says what to do: "Start something new: who is it for, and what should it do?" (with projects) or "Who is it for, and what should it do?" (first visit). Its bar holds **App or Website** as a small segmented control (default App), then **Start** (`k-send`, disabled until there is text, ↵ in its tooltip).
- **The interview's depth** (`k-hstart__depth`: Quick, Standard, Thorough; the question counts are tooltips) shows in **Technical only**. Simple uses Standard; Studio can always be asked to keep it short.
- **With projects:** no headline. On Home the composer spans three of the bench's five columns, `space-12` below the top bar (the air Cinder needs to sit on it) and `space-12` above ProjectList.
- **First visit** (no projects): **the question** (`k-hstart__ask`, `display` 32/38 at 500, `ink`, `-0.02em`): "What do you want to make?", `space-5` above the composer; it is Studio's first question, in the interview's voice. Then **three starter ideas** (`k-hstart__ideas`), `space-8` below: small ProjectTiles that are buttons, each a miniature of what the idea would become and a two-word name. Choosing one fills the composer with a full sentence, puts the caret at the end, switches App or Website to match and enables Start. It does not send. The block is 720px wide, a little above the middle of the page.

## Cinder
Home has the live Cinder (`Kiln.cinder.live({ home: '.k-composer' })`), whose home is this composer.
- **First visit:** it sits on the composer, idle; it listens while someone types; it nods when an idea fills the composer; Start puts it to work.
- **With projects:** it works where the work is, on the building tile (`cinder.work(frame)`); when someone starts typing it comes home to the composer and listens; once the composer is left empty it goes back to work; Start puts it to work on the composer.
- It never covers the question, the bar or a tile's words: perches need 40px of air above them, which the layout gives.

## States
- **Composer:** batch 1's states; its edge darkens to `line-control` while focused.
- **Start:** disabled (`surface-active`, `text-disabled`) while empty; on Start the composer turns read-only while the project opens.
- **Narrow** (under 520px): the question drops to 24/30; two ideas show, side by side.

## Motion
Nothing in HomeStart animates on its own. The ideas arrive with the page (ProjectTile). Filling the composer is instant. Cinder's motion is its own.

## Simple vs Technical
Technical adds the depth control to the bar. Everything else is identical.

## Accessibility
- On a first visit the question is the page's `h1`; with projects the page's `h1` is visually hidden ("Home"). The textarea is labelled "Describe what to build"; App or Website and the depth are `role="group"` toggle sets with `aria-pressed`.
- The ideas are buttons in a list named "Starter ideas"; their miniatures are `aria-hidden`. ↵ starts; ⇧↵ adds a line.
- Focus lands in the composer when Home opens.

## Writing
- No greeting, no headline with projects. The first visit asks one plain question.
- Ideas are two words naming a real, small thing, different from each other: one app, one app for a phone, one site.
- The Start button is named for the action: Start.

## Markup
```html
<div class="k-hstart">
  <h1 class="k-hstart__ask">What do you want to make?</h1>          <!-- first visit only -->
  <div class="k-composer">
    <textarea class="k-composer__input" rows="1" placeholder="Who is it for, and what should it do?" aria-label="Describe what to build"></textarea>
    <div class="k-composer__bar">
      <div class="k-seg k-seg--sm" role="group" aria-label="Kind">…App, Website…</div>
      <div class="k-seg k-seg--sm k-hstart__depth" role="group" aria-label="Interview">…Quick, Standard, Thorough…</div>
      <span class="k-sendslot"><button class="k-send" aria-label="Start" data-tip="Start" data-tip-kbd="↵" disabled>…</button></span>
    </div>
  </div>
  <ul class="k-hstart__ideas" aria-label="Starter ideas">               <!-- first visit only -->
    <li><button class="k-ptile k-ptile--sm" type="button" data-idea="A booking tool for six physiotherapy clinics…" data-kind="app">…</button></li>
  </ul>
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
