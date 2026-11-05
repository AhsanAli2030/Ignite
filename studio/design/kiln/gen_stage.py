"""Stage batch: StageFrame, StagePiece, StageLinks, StageCounter, PageSketch, DeviceFrame, BuildReplay.
Run: python3 gen_stage.py  (writes preview.html and README.md for each; CSS lives in parts/stage.css)"""
import os, json
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'project', 'components')

def I(name, cls=''):
    return f'<svg class="k-i{(" " + cls) if cls else ""}" aria-hidden="true"><use href="#ph-{name}"/></svg>'

def write(comp, preview, readme):
    d = os.path.join(ROOT, comp); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'preview.html'), 'w').write(preview.strip() + '\n')
    open(os.path.join(d, 'README.md'), 'w').write(readme.strip() + '\n')

def spec(marker, body, script='', stack=False):
    c = 'k-spec k-spec--stack' if stack else 'k-spec'
    return f'''{marker}
<div class="{c}">
  <section data-theme="dark" data-view="simple">
    <div class="k-spec__theme">Dark</div>
{body}
  </section>
</div>
<script>
Kiln.spec();
{script}
</script>'''

def lab(s): return f'<span class="k-spec__label">{s}</span>'

# ------------------------------------------------------------------ data (Harbour Clinics)
PIECES = {
    'patients': dict(title='Patients', table='patients', x=[80, 62, 72], ex=12,
        recs=[('AY', 'Amina Yusuf', 'Since 2023', '#c9b8f0'), ('TO', 'Tom Okafor', 'Since 2025', '#9fd8c4'), ('LB', 'Lena Brandt', 'Since 2024', '#f2c49b'), ('RP', 'Rafael Pires', 'New', '#a9c7f2')],
        cols=[('id', 'uuid'), ('name', 'text'), ('email', 'text'), ('phone', 'text'), ('born_on', 'date'), ('notes', 'text'), ('created_at', 'timestamptz')],
        fail=("Contact details didn't check out", 'phone: unknown type "tel" · spec/data.json:41')),
    'clinics': dict(title='Clinics', table='clinics', x=[70, 56, 64], ex=6,
        recs=[('HQ', 'Harbour Quay', '8–20', '#d6d4d0'), ('WG', 'Westgate', '7–19', '#d6d4d0'), ('MR', 'Mill Road', '8–18', '#d6d4d0'), ('+3', '3 more', '', '#d6d4d0')],
        cols=[('id', 'uuid'), ('name', 'text'), ('address', 'text'), ('opens_at', 'time'), ('closes_at', 'time')],
        fail=("Opening hours didn't add up", 'closes_at < opens_at · spec/data.json:77')),
    'appointments': dict(title='Appointments', table='appointments', x=[84, 70, 76, 52], ex=36,
        recs=[('AY', 'Amina · with Dr Hale', 'Tue 10:30', '#c9b8f0'), ('TO', 'Tom · with Dr Osei', 'Tue 11:15', '#9fd8c4'), ('LB', 'Lena · with Dr Hale', 'Wed 09:00', '#f2c49b'), ('RP', 'Rafael · with Dr Kaur', 'Wed 14:45', '#a9c7f2')],
        cols=[('id', 'uuid'), ('patient_id', '→ patients'), ('clinic_id', '→ clinics'), ('physio_id', '→ users'), ('starts_at', 'timestamptz'), ('ends_at', 'timestamptz'), ('status', 'enum · 5'), ('notes', 'text'), ('fee', 'money')],
        fail=("Visit statuses weren't clear", 'status: enum has no values · spec/data.json:112')),
    'invoices': dict(title='Invoices', table='invoices', x=[78, 60, 70], ex=10,
        recs=[('AY', 'Amina Yusuf', '£55.00', '#c9b8f0'), ('TO', 'Tom Okafor', '£55.00', '#9fd8c4'), ('LB', 'Lena Brandt', '£20.00 fee', '#f2c49b')],
        cols=[('id', 'uuid'), ('patient_id', '→ patients'), ('appointment_id', '→ appointments'), ('amount', 'money'), ('status', 'enum · 3'), ('issued_at', 'timestamptz')],
        fail=("Fees didn't match the visits", 'appointment_id: no match · spec/data.json:140')),
    'reminders': dict(title='Appointment reminders', table='appointment_reminders', x=[76, 58, 66], ex=72,
        recs=[('AY', 'Amina Yusuf', 'SMS', '#c9b8f0'), ('TO', 'Tom Okafor', 'Email', '#9fd8c4'), ('LB', 'Lena Brandt', 'SMS', '#f2c49b')],
        cols=[('id', 'uuid'), ('appointment_reminder_sent_at', 'timestamptz'), ('appointment_id', '→ appointments'), ('channel', 'enum · 2')],
        fail=("Send times had no time zone", 'appointment_reminder_sent_at: no time zone · spec/data.json:163')),
}

# ------------------------------------------------------------------ shared markup
def rec_html(r, i=0, new=False):
    return (f'<div class="k-stagepiece__rec{" is-new" if new else ""}" style="--k-i:{i}"><span class="k-stagepiece__av" style="--k-av:{r[3]}">{r[0]}</span>'
            f'<span class="k-stagepiece__name">{r[1]}</span><span class="k-stagepiece__x">{r[2]}</span></div>')

def col_html(c, i=0, new=False):
    return (f'<div class="k-stagepiece__col{" is-new" if new else ""}" style="--k-i:{i}"><span class="k-stagepiece__cn">{c[0]}</span>'
            f'<span class="k-stagepiece__ct">{c[1]}</span></div>')

def piece(key, state, rows=None, area='', low=False, compact=False, attrs=''):
    """One stage piece. rows: how many records/columns are visible (None = all). area: its grid area on a board."""
    P = PIECES[key]
    k = 0 if state == 'raw' else (max(len(P['recs']), len(P['cols'])) if rows is None else rows)
    kr = min(k, len(P['recs'])); kc = min(k, len(P['cols']))
    newest = state == 'firing'
    recs = ''.join(rec_html(r, j, newest and j == kr - 1) for j, r in enumerate(P['recs'][:kr]))
    cols = ''.join(col_html(c, j, newest and j == kc - 1) for j, c in enumerate(P['cols'][:kc]))
    body = f'<div class="k-stagepiece__body"><div class="k-stagepiece__recs">{recs}</div><div class="k-stagepiece__cols">{cols}</div></div>'
    bars = ''.join(f'<i class="k-stagepiece__bar" style="width:{x}%"></i>' for x in P['x'])
    def m(s, inner):
        hid = '' if s == state else ' aria-hidden="true"'
        return f'<span class="k-stagepiece__m k-stagepiece__m--{s}"{hid}>{inner}</span>'
    meta = (m('raw', 'Planned') + m('firing', 'Making')
            + m('fired', f'<span class="k-stagepiece__s">{P["ex"]} examples</span><span class="k-stagepiece__t">{P["ex"]} rows</span><span class="k-stagepiece__c">Made</span>')
            + m('failed', I('warning-circle', 'k-i--sm') + "Didn't finish") + m('stopped', 'Stopped'))
    reason = f'<p class="k-stagepiece__reason"><span class="k-stagepiece__s">{P["fail"][0]}</span><span class="k-stagepiece__t">{P["fail"][1]}</span></p>'
    sty = (f'grid-area:{area}' if area else '') + (f';--k-low:{low}' if isinstance(low, str) else '')
    sattr = f' style="{sty}"' if sty else ''
    cls = 'k-stagepiece' + (' k-stagepiece--compact' if compact else '')
    return (f'<div class="{cls}" data-state="{state}" data-key="{key}" role="group" aria-label="{P["title"]}"{sattr}{" data-low" if low else ""}{attrs}>'
            f'<span class="k-stagepiece__glow" aria-hidden="true"></span>'
            f'<div class="k-stagepiece__head"><h4 class="k-stagepiece__title"><span class="k-stagepiece__s">{P["title"]}</span><span class="k-stagepiece__t">{P["table"]}</span></h4><span class="k-stagepiece__meta">{meta}</span></div>'
            f'{reason}{body}<div class="k-stagepiece__sketch" aria-hidden="true">{bars}</div></div>')

def counter(n, simple, tech, key='', idle=False):
    ic = ' k-stagecounter--idle' if idle else ''
    dc = f' data-c="{key}"' if key else ''
    return (f'<span class="k-stagecounter{ic}"><b class="k-stagecounter__n k-num"{dc} data-v="{n}">{n:,}</b>'
            f'<span class="k-stagecounter__label"><span class="k-stagecounter__s">{simple}</span><span class="k-stagecounter__t">{tech}</span></span></span>')

def link(state, a, b):
    """d is routed from the two pieces' boxes at run time (see route() below)."""
    return f'<path class="k-stagelinks__path" data-state="{state}" data-a="{a}" data-b="{b}" d=""/>'

def links_svg(paths):
    return f'<svg class="k-stagelinks" aria-hidden="true">{"".join(paths)}</svg>'

# the board of three pieces: staggered in a row when wide, appointments above the two it points at when narrow
AREAS3 = "--k-areas:'p a c';--k-areas-narrow:'. a a .' 'p p c c'"
def board3(states, rows, link_states, ch=None):
    pcs = (piece('patients', states['patients'], rows.get('patients'), 'p', low=True)
           + piece('appointments', states['appointments'], rows.get('appointments'), 'a')
           + piece('clinics', states['clinics'], rows.get('clinics'), 'c', low=True))
    lk = links_svg([link(link_states[0], 'appointments', 'patients'), link(link_states[1], 'appointments', 'clinics')])
    return f'<div class="k-stageframe__canvas" style="{AREAS3}{f";--k-ch:{ch}px" if ch else ""}">{lk}{pcs}</div>'

def btn(label, act, icon=None, variant='secondary', extra=''):
    return (f'<button class="k-btn k-btn--{variant} k-btn--sm" data-act="{act}"{extra}><span class="k-btn__label">{I(icon, "k-i--sm") if icon else ""}{label}</span></button>')

def viewseg():
    return ('<div class="k-seg k-seg--sm" role="group" aria-label="Detail" data-viewseg><button class="k-seg__item" aria-pressed="true" data-v="simple">Simple</button>'
            '<button class="k-seg__item" aria-pressed="false" data-v="technical">Technical</button></div>')

# ------------------------------------------------------------------ shared script
ENGINE = r'''
var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
var PIECES = __PIECES__;
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
/* number ticker: ease-out cubic, about 260ms a bump; no movement when motion is reduced */
function tick(el, to, d) {
  var from = +el.dataset.v || 0; el.dataset.v = to;
  if (RM || from === to) { el.textContent = to.toLocaleString('en-GB'); return; }
  var t0 = performance.now(), dur = d || 260;
  (function step(t) { var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * e).toLocaleString('en-GB'); if (p < 1) requestAnimationFrame(step); })(t0);
}
/* a line of narration changes with a 2px-blur crossfade: 120ms out, 180ms in */
function say(el, text) {
  var o = el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease', fill: 'forwards' });
  return o.finished.then(function () { el.textContent = text; markCut(el.parentNode); el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease', fill: 'forwards' }); });
}
function setState(p, s) {
  p.dataset.state = s;
  $$('.k-stagepiece__m', p).forEach(function (m) { if (m.classList.contains('k-stagepiece__m--' + s)) m.removeAttribute('aria-hidden'); else m.setAttribute('aria-hidden', 'true'); });
}
function recHTML(r) { return '<div class="k-stagepiece__rec is-new" style="--k-i:0"><span class="k-stagepiece__av" style="--k-av:' + r[3] + '">' + r[0] + '</span><span class="k-stagepiece__name">' + r[1] + '</span><span class="k-stagepiece__x">' + r[2] + '</span></div>'; }
function colHTML(c) { return '<div class="k-stagepiece__col is-new" style="--k-i:0"><span class="k-stagepiece__cn">' + c[0] + '</span><span class="k-stagepiece__ct">' + c[1] + '</span></div>'; }
function clearRows(p) { $('.k-stagepiece__recs', p).innerHTML = ''; $('.k-stagepiece__cols', p).innerHTML = ''; }
/* a link is hot while either end is being made, solid once both are done, sketched otherwise */
function updateLinks(root) {
  $$('.k-stagelinks__path', root).forEach(function (l) {
    var a = $('[data-key="' + l.dataset.a + '"]', root).dataset.state, b = $('[data-key="' + l.dataset.b + '"]', root).dataset.state;
    l.dataset.state = (a === 'firing' || b === 'firing') ? 'hot' : (a === 'fired' && b === 'fired') ? 'solid' : 'sketched';
  });
}
/* text cut by an ellipsis carries its full text as a tooltip */
function markCut(root) {
  $$('.k-stagepiece__title, .k-stagepiece__name, .k-stagepiece__cn, .k-stagepiece__reason, .k-stageframe__say, .k-pagesketch__name', root).forEach(function (el) {
    if (el.hasAttribute('data-tip') && !el.hasAttribute('data-cut')) return;
    if (el.scrollWidth > el.clientWidth + 1) { el.setAttribute('data-tip', el.innerText.trim()); el.setAttribute('data-cut', ''); }
    else if (el.hasAttribute('data-cut')) { el.removeAttribute('data-tip'); el.removeAttribute('data-cut'); }
  });
}
/* links leave a piece at its title line and enter the other piece's title line (side by side) or its top edge (stacked) */
function route(cv) {
  var T = function (p) { var a = p.getBoundingClientRect(), t = $('.k-stagepiece__title', p).getBoundingClientRect(); return t.top + t.height / 2 - a.top; };
  var box = function (k) { var p = $('[data-key="' + k + '"]', cv); return p && { p: p, l: p.offsetLeft, t: p.offsetTop, r: p.offsetLeft + p.offsetWidth, b: p.offsetTop + p.offsetHeight }; };
  $$('.k-stagelinks__path', cv).forEach(function (l) {
    var A = box(l.dataset.a), B = box(l.dataset.b), d; if (!A || !B) return;
    var y0 = Math.round(A.t + T(A.p)), left = (B.l + B.r) < (A.l + A.r), x0 = left ? A.l : A.r;
    if (B.r <= A.l || B.l >= A.r) { var x1 = left ? B.r : B.l; d = 'M' + x0 + ' ' + y0 + ' H' + (x0 + x1) / 2 + ' V' + Math.round(B.t + T(B.p)) + ' H' + x1; }
    else { var x = left ? Math.max(B.l + 16, x0 - 20) : Math.min(B.r - 16, x0 + 20); d = 'M' + x0 + ' ' + y0 + ' H' + x + ' V' + (B.t >= A.b ? B.t : B.b); }
    l.setAttribute('d', d);
  });
}
function watch(cv) {
  var q = 0, go = function () { cancelAnimationFrame(q); q = requestAnimationFrame(function () { route(cv); markCut(cv); }); }, ro = new ResizeObserver(go);
  ro.observe(cv); $$('.k-stagepiece', cv).forEach(function (p) { ro.observe(p); });
}
/* one pane per theme: some parts are shown once only, the stage being dark in both */
function boot() {
  $$('.k-spec > [data-theme="light"] [data-dark-only], .k-spec > [data-theme="dark"] [data-light-only]').forEach(function (n) { n.remove(); });
  $$('.k-stageframe__canvas').forEach(watch); markCut();
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-viewseg] .k-seg__item'); if (!b) return;
  b.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
  var pane = b.closest('[data-theme]'); pane.setAttribute('data-view', b.dataset.v); markCut(pane);
});
/* make one piece: raw to firing, records streaming in (the newest in amber), then it cools. Resolves false if stopped. */
async function fire(p, key, run, hooks) {
  var P = PIECES[key], recs = $('.k-stagepiece__recs', p), cols = $('.k-stagepiece__cols', p), n = Math.max(P.recs.length, P.cols.length), prev = [];
  hooks = hooks || {}; setState(p, 'firing'); if (hooks.start) hooks.start();
  for (var i = 0; i < n; i++) {
    await wait(i === 0 ? 260 : 210); if (run.stopped) return false;
    prev.forEach(function (r) { r.classList.remove('is-new'); }); prev = [];
    if (P.recs[i]) { recs.insertAdjacentHTML('beforeend', recHTML(P.recs[i])); prev.push(recs.lastElementChild); }
    if (P.cols[i]) { cols.insertAdjacentHTML('beforeend', colHTML(P.cols[i])); prev.push(cols.lastElementChild); }
    var per = Math.floor(P.ex / P.recs.length);   /* the last record carries the remainder, so the total is exact */
    if (hooks.row) hooks.row(P.recs[i] ? (i === P.recs.length - 1 ? P.ex - per * i : per) : 0, P.cols[i] ? 1 : 0);
  }
  await wait(420); if (run.stopped) return false;
  prev.forEach(function (r) { r.classList.remove('is-new'); });
  setState(p, 'fired'); if (hooks.done) hooks.done();
  return true;
}
function again(b) { b.removeAttribute('aria-busy'); b.querySelector('.k-btn__label').innerHTML = Kiln.icon('arrow-counter-clockwise', 'k-i--sm') + 'Replay'; }
'''.replace('__PIECES__', json.dumps({k: dict(recs=v['recs'], cols=v['cols'], ex=v['ex']) for k, v in PIECES.items()}))

# ================================================================== StagePiece
SP_COLS = [('Raw', 'patients', 'raw', None, ' data-play'), ('Firing', 'patients', 'firing', 3, ''), ('Fired', 'patients', 'fired', None, ''),
           ('Failed', 'patients', 'failed', 3, ''), ('Stopped', 'reminders', 'stopped', 2, '')]
def sp_row(view):
    return ''.join(f'<div data-view="{view}">{piece(key, st, rows, attrs=a)}</div>' for _, key, st, rows, a in SP_COLS)

sp_body = f'''    <div class="k-spec__row">{btn('Play', 'play', 'play')}</div>
    <div class="k-stageframe k-stageframe--ground k-stagepiece-spec">
      {''.join(lab(c[0]) for c in SP_COLS)}
      {sp_row('simple')}
      <div data-dark-only style="display:contents">{sp_row('technical')}</div>
    </div>'''
sp_script = ENGINE + r'''
document.addEventListener('click', async function (e) {
  var b = e.target.closest('[data-act="play"]'); if (!b || b.getAttribute('aria-busy') === 'true') return;
  var ps = $$('[data-play]', b.closest('[data-theme]'));
  b.setAttribute('aria-busy', 'true');
  ps.forEach(function (p) { clearRows(p); setState(p, 'raw'); });
  await wait(600);
  var run = { stopped: false };
  await Promise.all(ps.map(function (p) { return fire(p, 'patients', run); }));
  again(b);
});
boot();
'''
write('StagePiece', spec('<!-- @dsCard group="Stage" height=1060 width=1240 subtitle="Raw, firing, fired, failed, stopped · Simple records, Technical columns" -->', sp_body, sp_script, stack=True), r'''
# StagePiece

A stage piece is one planned thing on the stage (a table, in an app): it starts as a dashed outline, glows while Studio makes it, and cools to a solid card with the person's own data in it.

## Anatomy

- **Head:** the name (`heading`, 15/22 at 600) and a meta word on the right (`label-sm`). A long name ends in an ellipsis and carries the full name as a tooltip; the meta never shrinks.
- **Body:** Simple shows example records (24px avatar with initials on a soft colour, the name, a right-aligned detail). Technical shows columns in `code-sm` mono: name left, type right, relations as `→ patients`. Long names and column names end in an ellipsis with a tooltip.
- **Sketch:** three quiet bars in `stage-line`, shown while the piece is raw, and under the rows a stop left.
- **Glow:** a layer outside the edge that carries `shadow-heat`.
- **Compact** (`k-stagepiece--compact`): the head only, for link diagrams and dense boards. Its fired meta is "Made".
- Width comes from its board cell (272px by default, `--k-piece-w`).

## States

Set `data-state` on `.k-stagepiece`.

- **raw:** 1.5px dashed `stage-line-strong` edge, no fill, name in `stage-muted`. No visible meta: the dashed outline says planned ("Planned" is read to screen readers only).
- **firing:** solid `ember` edge on `stage-raised`, the glow lit, name in `stage-ink`, "Making" in `amber`. Rows stream in; the newest (`is-new`) has a 13% ember tint and an `amber` name.
- **fired:** solid `stage-line` edge on `stage-raised` with `shadow-stage`. The meta is the count: "12 examples" (Technical "12 rows").
- **failed:** solid `stage-danger` edge, a warning glyph and "Didn't finish", then one line of why. The last good rows stay below. Technical spells the why in mono with the file and line; cut text shows in full as a tooltip.
- **stopped:** dashed again, "Stopped", the rows already made kept, and the sketch for the rest.
- A piece that arrives with the plan (`is-entering`, `--k-i` for its place in line) fades in 6px low, staggered.

`stage-danger` is the only status colour on the stage. Status words stay `stage-text`; the glyph carries the colour.

## Motion

- **Breathe:** the glow's inner layer goes 40% to 100% opacity over `dur-breathe`, `ease-in-out`.
- **Cool:** on the way to fired, border and shadow change over `dur-cool` with `ease-cool`, and the glow's outer layer fades over the same time. The breath is paused, not removed, so the cool starts from the brightness it had.
- **Stream:** each row enters over `dur-base`, `ease-out`, 6px low, `dur-stream` after the one before.
- **Highlight:** the newest row's tint fades over `dur-highlight` when the next row lands.
- **Crossfade** with a 2px blur between the meta's spellings: `dur-exit` out, `dur-base` in.
- Nothing animates on first paint except a piece being made.
- **Reduced motion:** the glow stays lit without breathing; rows and arrivals fade without moving.

## Simple vs Technical

`data-view` on any ancestor. Simple shows records and the plain name; Technical shows columns, the mono table name, "rows" in the count and the machine reason.

## Accessibility

- `role="group"` with `aria-label` set to the name. Only the current meta is exposed; the others carry `aria-hidden="true"`, switched with `data-state`.
- State is never colour alone: the edge style, plus "Making", a count, "Didn't finish" with a glyph, or "Stopped".
- Avatars are decorative; the name carries the meaning.

## Writing

- Name the thing in plain words ("Patients"). Machine names only in Technical, in mono.
- Meta is one word or one count: "Making", "12 examples", "Didn't finish", "Stopped".
- The reason is one short line that says what went wrong. No apology.

## Markup

```html
<div class="k-stagepiece" data-state="fired" role="group" aria-label="Patients">
  <span class="k-stagepiece__glow" aria-hidden="true"></span>
  <div class="k-stagepiece__head">
    <h4 class="k-stagepiece__title"><span class="k-stagepiece__s">Patients</span><span class="k-stagepiece__t">patients</span></h4>
    <span class="k-stagepiece__meta"><span class="k-stagepiece__m k-stagepiece__m--fired">…</span><!-- raw, firing, failed, stopped: aria-hidden --></span>
  </div>
  <p class="k-stagepiece__reason">…</p>
  <div class="k-stagepiece__body">
    <div class="k-stagepiece__recs">
      <div class="k-stagepiece__rec"><span class="k-stagepiece__av" style="--k-av:#c9b8f0">AY</span><span class="k-stagepiece__name">Amina Yusuf</span><span class="k-stagepiece__x">Since 2023</span></div>
    </div>
    <div class="k-stagepiece__cols">
      <div class="k-stagepiece__col"><span class="k-stagepiece__cn">patient_id</span><span class="k-stagepiece__ct">→ patients</span></div>
    </div>
  </div>
  <div class="k-stagepiece__sketch"><i class="k-stagepiece__bar" style="width:80%"></i></div>
</div>
```
''')

# ================================================================== StageCounter
def sc_ground(inner): return f'<div class="k-stageframe k-stageframe--ground k-stagecounter-spec">{inner}</div>'
def sc_plan(ns, idle=False):
    return sc_ground(counter(ns[0], 'things', 'tables', 'things', idle) + counter(ns[1], 'details', 'columns', 'details', idle) + counter(ns[2], 'examples', 'rows', 'examples', idle))

sc_body = f'''    <div class="k-spec__row">{btn('Add', 'bump', 'plus')}{btn('Reset', 'reset', None, 'ghost')}</div>
    <div class="k-spec__grid" style="grid-template-columns:88px 1fr 1fr">
      <span></span>{lab('Simple')}{lab('Technical')}
      {lab('Idle')}<div data-view="simple" data-demo>{sc_plan((0, 0, 0), True)}</div><div data-view="technical" data-demo>{sc_plan((0, 0, 0), True)}</div>
      {lab('Plan')}<div data-view="simple">{sc_plan((4, 27, 1204))}</div><div data-view="technical">{sc_plan((4, 27, 1204))}</div>
      {lab('Build')}<div style="grid-column:span 2">{sc_ground(counter(2, 'of 6 pages', 'of 6 pages') + counter(11, 'sections', 'sections') + counter(2, 'fixes', 'fixes'))}</div>
    </div>'''
sc_script = ENGINE + r'''
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b) return;
  var go = b.dataset.act === 'bump';
  $$('[data-demo] .k-stagecounter', b.closest('[data-theme]')).forEach(function (c, i) {
    var n = $('.k-stagecounter__n', c), to = go ? (+n.dataset.v || 0) + [1, 7, 12][i % 3] : 0;
    c.classList.toggle('k-stagecounter--idle', to === 0); tick(n, to);
  });
});
'''
write('StageCounter', spec('<!-- @dsCard group="Stage" height=704 width=1000 subtitle="Footer counters with tabular figures · they tick up" -->', sc_body, sc_script, stack=True), r'''
# StageCounter

A stage counter is one live number with its label, in the stage footer, ticking up as pieces are made ("27 details").

## Anatomy

- **Number:** the `stat` style (20/24 at 500, -0.01em) in `stage-ink`, with tabular figures (`k-num`) so it does not shift as it changes. Thousands take a comma ("1,204").
- **Label:** 12/16 in `stage-muted`, 6px to the right, on the same baseline. One or two words.
- Counters sit in a row, 24px apart. Three is the most a footer carries.

## States

- **Idle:** nothing made yet: the number is `stage-muted`. It turns `stage-ink` the moment it first counts.
- **Counting:** the number ticks to its new value.
- **Settled:** `stage-ink`, still.
- The frame sets idle for you in its planned state; outside a frame use `k-stagecounter--idle`.

## Motion

- **Number ticker:** the figure counts from the old value to the new one, ease-out cubic, about 260ms a bump. Bumps in a row retarget it. Nothing moves.
- Colour between idle and counting fades over `dur-base`.
- **Reduced motion:** the number changes at once.

## Simple vs Technical

| Simple | Technical |
|---|---|
| things | tables |
| details | columns |
| examples | rows |

Build counters read the same in both: "of 6 pages", "sections", "fixes".

## Accessibility

- A counter reads as its number and label ("27 details"). Do not announce ticks: leave counters out of live regions; the frame's narration (`aria-live="polite"`) speaks.
- A number is never shown without its label.

## Writing

- Labels are plural nouns, lower case after the number, no full stop.
- Real units, digits, a comma for thousands.

## Markup

```html
<span class="k-stagecounter">
  <b class="k-stagecounter__n k-num">27</b>
  <span class="k-stagecounter__label"><span class="k-stagecounter__s">details</span><span class="k-stagecounter__t">columns</span></span>
</span>
```
''')

# ================================================================== StageLinks
MINI = "--k-cols:2;--k-piece-w:160px;--k-gap:34px;--k-areas:'p i'"
def mini(a_state, b_state, link_state):
    pa = piece('patients', a_state, None, 'p', compact=True)
    pb = piece('invoices', b_state, None, 'i', low='20px', compact=True)
    lk = links_svg([link(link_state, 'invoices', 'patients')])
    return f'<div class="k-stageframe__canvas" style="{MINI}">{lk}{pa}{pb}</div>'

def mini_cell(label, a, b, ls):
    return f'<div class="k-spec__cell" style="align-items:stretch">{lab(label)}<div class="k-stageframe k-stageframe--ground" style="padding:16px">{mini(a, b, ls)}</div></div>'

sl_body = f'''    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:16px">
      {mini_cell('Sketched', 'raw', 'raw', 'sketched')}
      {mini_cell('Hot', 'fired', 'firing', 'hot')}
      {mini_cell('Solid', 'fired', 'fired', 'solid')}
    </div>
    <div class="k-spec__row" data-dark-only>{btn('Play', 'play', 'play')}</div>
    <div class="k-stageframe k-stageframe--ground" data-demo data-dark-only>{board3({'patients': 'raw', 'appointments': 'raw', 'clinics': 'raw'}, {}, ('sketched', 'sketched'))}</div>'''
sl_script = ENGINE + r'''
document.addEventListener('click', async function (e) {
  var b = e.target.closest('[data-act="play"]'); if (!b || b.getAttribute('aria-busy') === 'true') return;
  var root = $('[data-demo]', b.closest('[data-theme]')), run = { stopped: false };
  b.setAttribute('aria-busy', 'true');
  $$('.k-stagepiece', root).forEach(function (p) { clearRows(p); setState(p, 'raw'); }); updateLinks(root);
  await wait(600);
  var order = ['patients', 'clinics', 'appointments'];
  for (var i = 0; i < order.length; i++) {
    await fire($('[data-key="' + order[i] + '"]', root), order[i], run, { start: function () { updateLinks(root); }, done: function () { updateLinks(root); } });
    await wait(240);
  }
  again(b);
});
boot();
'''
write('StageLinks', spec('<!-- @dsCard group="Stage" height=690 width=1240 subtitle="Sketched, hot and solid links between pieces · a board that plays through them" -->', sl_body, sl_script, stack=True), r'''
# StageLinks

Stage links are the lines between pieces that refer to each other (an appointment points at a patient): sketched while nothing is made, flowing while either end is being made, solid once both are done.

## Anatomy

One SVG path per relation, laid over the board in the board's own pixels (no `viewBox`). Paths are 1.5px with sharp elbows and run from the piece that refers to the piece it points at, so the dashes flow toward the thing pointed at.

**Routing** comes from the two pieces' boxes, and is redone whenever a piece or the board changes size:

- **Side by side:** out of the near edge at the title line, across to the midpoint, then into the other piece's title line. Title lines stay put as a piece grows.
- **Stacked** (narrow boards): out of the near edge at the title line, 20px out, then straight down into the other piece's top edge.

## States

Set `data-state` on each `.k-stagelinks__path`. Derive it from the two pieces; do not store it.

- **sketched:** dashed `stage-line-strong`, a `3 5` dash.
- **hot:** `ember`, a `4 6` dash, flowing. Hot while *either* end is `firing`.
- **solid:** `stage-line-strong`, no dash, once *both* ends are `fired`.
- A link whose end is stopped or failed goes back to sketched. Nothing is hot unless something is being made.
- Links arriving with the plan (`is-entering`) fade in after the pieces.

## Motion

- **Flow:** `stroke-dashoffset` moves two dash periods (20px) every 900ms (`dur-breathe` × 0.375), linear and seamless. It stops the moment the piece cools.
- **Colour:** the stroke fades between states over `dur-enter`. The dash pattern changes at once.
- **Arrival:** a `dur-enter` fade, 1.5 entrances after the pieces, `dur-stream` apart.
- **Reduced motion:** hot links keep their ember dashes but stop flowing.

## Accessibility

Decorative (`aria-hidden="true"`). The relation is stated by the column in Technical (`patient_id → patients`) and by the records in Simple.

## Writing

Links carry no text.

## Markup

```html
<svg class="k-stagelinks" aria-hidden="true">
  <path class="k-stagelinks__path" data-state="hot" data-a="appointments" data-b="patients" d="M314 28 H293 V68 H272"/>
</svg>
```
''')

# ================================================================== StageFrame
TAB_TIPS = ("I suggest a look once the data is planned", "The screens come after the look")
def tabs_html(mode, labels=('What it keeps', 'Tables'), others=('Look', 'Screens'), aria='Plan view', tips=TAB_TIPS):
    live = '<span class="k-live"></span>' if mode == 'running' else ''
    first = f'<button class="k-seg__item" aria-pressed="true">{live}<span class="k-stageframe__s">{labels[0]}</span><span class="k-stageframe__t">{labels[1]}</span></button>'
    rest = ''
    for o, tip in zip(others, tips):
        if mode == 'done':
            rest += f'<button class="k-seg__item" aria-pressed="false">{o}</button>'
        else:
            rest += f'<button class="k-seg__item" aria-pressed="false" aria-disabled="true" data-tip="{tip}" data-tip-off="{tip}">{o}</button>'
    return f'<div class="k-seg k-stageframe__tabs" role="group" aria-label="{aria}">{first}{rest}</div>'

MOOD = {'running': 'working', 'failed': 'help'}
def counts_html(c, build=False):
    idle = c == (0, 0, 0)
    if build:
        return counter(c[0], 'of 6 pages', 'of 6 pages', 'pages') + counter(c[1], 'sections', 'sections', 'sections') + counter(c[2], 'fixes', 'fixes', 'fixes')
    return counter(c[0], 'things', 'tables', 'things') + counter(c[1], 'details', 'columns', 'details') + counter(c[2], 'examples', 'rows', 'examples')

def frame(state, board, clock, say_text, counts, tabs, title='Plan', extra='', build=False):
    return (f'<section class="k-stageframe" data-state="{state}" aria-label="{title}"{extra}>'
            f'<header class="k-stageframe__head"><h3 class="k-stageframe__title">{title}</h3><span class="k-stageframe__clock k-num">{clock}</span>{tabs}</header>'
            f'<div class="k-stageframe__floor" aria-hidden="true"></div><div class="k-stageframe__board">{board}</div>'
            f'<footer class="k-stageframe__foot"><p class="k-stageframe__now" aria-live="polite"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="{MOOD.get(state, "idle")}"></span>'
            f'<span class="k-stageframe__say">{say_text}</span></p>'
            f'<div class="k-stageframe__counts">{counts_html(counts, build)}</div></footer></section>')

RAW3 = {'patients': 'raw', 'clinics': 'raw', 'appointments': 'raw'}
SAY_PLANNED = 'Starts when you approve the brief'
sf_planned = frame('planned', board3(RAW3, {}, ('sketched', 'sketched'), ch=249), '', SAY_PLANNED, (0, 0, 0), tabs_html('planned'), extra=' data-demo')
sf_states = [
    frame('running', board3({'patients': 'fired', 'clinics': 'fired', 'appointments': 'firing'}, {'appointments': 3}, ('hot', 'hot')), '1m 12s', 'Adding example appointments', (3, 15, 45), tabs_html('running')),
    frame('done', board3({'patients': 'fired', 'clinics': 'fired', 'appointments': 'fired'}, {}, ('solid', 'solid')), '1m 48s', 'The plan is ready', (3, 21, 54), tabs_html('done')),
    frame('stopped', board3({'patients': 'fired', 'clinics': 'fired', 'appointments': 'stopped'}, {'appointments': 2}, ('sketched', 'sketched')), '1m 12s', 'Stopped. Everything made is kept', (3, 14, 36), tabs_html('stopped')),
    frame('failed', board3({'patients': 'fired', 'clinics': 'fired', 'appointments': 'failed'}, {'appointments': 3}, ('sketched', 'sketched')), '1m 12s', "I couldn't finish Appointments. Nothing is lost", (3, 14, 36), tabs_html('failed')),
]
sf_body = f'''    <div class="k-spec__row">{viewseg()}{btn('Play', 'run', 'play')}{btn('Stop', 'stop', 'stop', 'secondary', ' aria-disabled="true" data-tip="Nothing is running"')}{btn('Reset', 'reset', 'arrow-counter-clockwise', 'ghost', ' aria-disabled="true" data-tip="Nothing to reset"')}</div>
    {sf_planned}
    <div data-dark-only style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(560px,100%),1fr));gap:16px">{''.join(sf_states)}</div>'''
sf_script = ENGINE + r'''
var ORDER = ['patients', 'clinics', 'appointments'];
var NOW = { patients: 'Setting up patients', clinics: 'Adding the six clinics', appointments: 'Adding example appointments' };
var fmt = function (s) { var m = Math.floor(s / 60); return (m ? m + 'm ' : '') + (s % 60) + 's'; };
function mood(f, m) { $('.k-cinder', f).setAttribute('data-mood', m); }
function setTabs(f, mode) {
  var t = $$('.k-seg__item', f), dot = $('.k-live', t[0]);
  if (mode === 'running' && !dot) t[0].insertAdjacentHTML('afterbegin', '<span class="k-live"></span>');
  if (mode !== 'running' && dot) dot.remove();
  t.slice(1).forEach(function (b) {
    if (mode === 'done') { b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); }
    else { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', b.dataset.tipOff); }
  });
}
function bump(f, key, n) { var el = $('[data-c="' + key + '"]', f); tick(el, (+el.dataset.v || 0) + n); }
function ctl(pane, act, off, tip) {
  var b = $('[data-act="' + act + '"]', pane);
  if (off) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', tip); } else { b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); }
}
function controls(pane, s) { ctl(pane, 'run', s === 'running', 'Running'); ctl(pane, 'stop', s !== 'running', 'Nothing is running'); ctl(pane, 'reset', s === 'planned', 'Nothing to reset'); }
function frameState(f, pane, s) { f.dataset.state = s; setTabs(f, s); mood(f, s === 'running' ? 'working' : 'idle'); controls(pane, s); }
function clock(f, t) { $('.k-stageframe__clock', f).textContent = t == null ? fmt(Math.round((Date.now() - f._t0) / 1000)) : t; }
function resetFrame(f, pane) {
  if (f._run) f._run.stopped = true; clearInterval(f._timer);
  $$('.k-stagepiece', f).forEach(function (p) { clearRows(p); setState(p, 'raw'); }); updateLinks(f);
  $$('[data-c]', f).forEach(function (n) { n.textContent = '0'; n.dataset.v = 0; });
  clock(f, ''); $('.k-stageframe__say', f).textContent = 'Starts when you approve the brief'; frameState(f, pane, 'planned');
}
async function runFrame(f, pane) {
  resetFrame(f, pane);
  var run = f._run = { stopped: false }, sayEl = $('.k-stageframe__say', f), board = $('.k-stageframe__canvas', f);
  frameState(f, pane, 'running'); f._t0 = Date.now(); clock(f); f._timer = setInterval(function () { clock(f); }, 250);
  await wait(900); if (run.stopped) return;
  for (var i = 0; i < ORDER.length; i++) {
    var key = ORDER[i], ok = await fire($('[data-key="' + key + '"]', board), key, run, {
      start: function () { updateLinks(board); bump(f, 'things', 1); say(sayEl, NOW[ORDER[i]]); },
      row: function (ex, d) { if (ex) bump(f, 'examples', ex); if (d) bump(f, 'details', d); },
      done: function () { updateLinks(board); }
    });
    if (!ok) return; await wait(240); if (run.stopped) return;
  }
  clearInterval(f._timer); clock(f); frameState(f, pane, 'done'); say(sayEl, 'The plan is ready');
}
function stopFrame(f, pane) {
  if (!f._run || f._run.stopped || f.dataset.state !== 'running') return;
  f._run.stopped = true; clearInterval(f._timer);
  $$('.k-stagepiece[data-state="firing"]', f).forEach(function (p) { $$('.is-new', p).forEach(function (r) { r.classList.remove('is-new'); }); setState(p, 'stopped'); });
  updateLinks(f); frameState(f, pane, 'stopped'); say($('.k-stageframe__say', f), 'Stopped. Everything made is kept');
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-act]'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
  var pane = b.closest('[data-theme]'), f = $('[data-demo]', pane), a = b.dataset.act;
  if (a === 'run') runFrame(f, pane); else if (a === 'stop') stopFrame(f, pane); else if (a === 'reset') resetFrame(f, pane);
});
boot();
'''
write('StageFrame', spec('<!-- @dsCard group="Stage" height=2222 width=1240 subtitle="The stage panel: planned, running, done, stopped, failed · wide and at panel width" -->', sf_body, sf_script, stack=True), r'''
# StageFrame

The stage frame is the dark panel where the plan and the build take shape: a header, the board, a floor that glows while anything runs, and a footer where Cinder and one line of narration say what is happening. Use it for the Plan and Build views.

## Anatomy

- **Header** (44px): the title ("Plan" or "Build", `subheading`), the elapsed time ("1m 12s", tabular figures, `stage-muted`, hidden before the first run) and small segmented tabs on the right. The tab being made carries an ember `k-live` dot.
- **Board:** the pieces (`k-stagepiece`) on a grid with their links (`k-stagelinks`) over them, or page tiles (`k-pagesketch`) in Build. It scrolls if the content is taller than the panel.
- **Floor:** a radial ember glow behind the bottom of the board (60% by 280px, ember at 11%).
- **Footer** (56px): the Cinder mark at scale 2 (32×24, the smallest that reads its mood), one line of narration, and the counters (`k-stagecounter`) on the right.
- `stage` with a 1px `stage-line` edge and `radius-2xl`, dark in both themes. Batch-1 parts inside it keep their own rules: the frame re-points the surface and text tokens at the stage tokens.

## Layout

The frame is a size container (`k-stage`). The board sets its arrangement as grid areas:

- **Wide** (950px and up): `--k-areas` on three 272px columns, 42px apart; pieces marked `data-low` sit 40px lower (the stagger).
- **Narrow** (below 950px, down to the 560px panel): `--k-areas-narrow` on four columns of at most 128px, 16px apart, so a piece spans two. The three-piece plan becomes `". a a ." "p p c c"`: Appointments above the two pieces it points at. Links re-route.
- Build tiles fill as many columns of 240px or more as fit.
- The narration ends in an ellipsis when it does not fit, with the full line as a tooltip.

## States

Set `data-state` on `.k-stageframe`. Pieces carry their own state; the frame owns the clock, Cinder, the floor and the counters' colour.

| State | Cinder | Narration | Floor | Counters |
|---|---|---|---|---|
| planned | idle | Starts when you approve the brief | off | `stage-muted` zeros |
| running | working | what is being made ("Adding example appointments") | lit, breathing | ticking |
| done | idle | The plan is ready | cooled | still |
| stopped | idle | Stopped. Everything made is kept | out | still |
| failed | help | I couldn't finish Appointments. Nothing is lost | out | still |

- **Planned:** loaded but not lit. Pieces are raw; Look and Screens are `aria-disabled` with a tooltip saying what unlocks them.
- **Failed:** the last good state stays on the board and the failed piece says why. The way forward (Fix it for me, Try again) lives in the conversation.
- Only running shows heat: an ember dot, a flowing link, a breathing glow, a working Cinder.

## Motion

- **Light:** the floor fades in over two `dur-enter`, then breathes (60% to 100% over `dur-breathe`, `ease-in-out`).
- **Cool:** when the work ends the floor fades over `dur-cool` with `ease-cool`; on stop or failure it goes out in two `dur-exit`. The breath is paused, not removed.
- **Narration:** a **crossfade** with a 2px blur, 120ms out and 180ms in. Counters use the **number ticker**.
- **Cinder:** its mood changes at once; its own ticker draws it (see Cinder).
- Switching tabs never animates. Nothing animates on first paint.
- **Reduced motion:** the floor stays lit without breathing; Cinder holds still in its mood.

## Simple vs Technical

Tab labels, piece contents and counter labels follow `data-view` on any ancestor. The narration, the clock, Cinder and the heat never change.

## Accessibility

- `<section aria-label="Plan">`. The narration is `aria-live="polite"`; counters and the clock are not live. Cinder is decorative: the narration says the same in words.
- The tabs are a segmented group. Disabled tabs use `aria-disabled` so the tooltip can say what unlocks them.
- Heat is never the only signal: the narration and the pieces' meta say the same thing.

## Writing

- One short line. Narrate the outcome being made ("Adding example appointments"), never "Thinking…".
- Stopped and failed say what happened and that nothing is lost. No apology, no exclamation mark.
- The clock is a time only ("1m 12s"); the narration carries the verb.

## Markup

```html
<section class="k-stageframe" data-state="running" aria-label="Plan">
  <header class="k-stageframe__head">
    <h3 class="k-stageframe__title">Plan</h3><span class="k-stageframe__clock k-num">1m 12s</span>
    <div class="k-seg k-stageframe__tabs" role="group" aria-label="Plan view">…</div>
  </header>
  <div class="k-stageframe__floor" aria-hidden="true"></div>
  <div class="k-stageframe__board">
    <div class="k-stageframe__canvas" style="--k-areas:'p a c';--k-areas-narrow:'. a a .' 'p p c c'">links, then pieces with grid-area p, a, c</div>
  </div>
  <footer class="k-stageframe__foot">
    <p class="k-stageframe__now" aria-live="polite"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="working"></span><span class="k-stageframe__say">Adding example appointments</span></p>
    <div class="k-stageframe__counts">three k-stagecounter</div>
  </footer>
</section>
```
''')

# ================================================================== PageSketch
PAGES = {
    'today': dict(name='Today', path='/today', secs=[('nav', 20, None), ('hero', 52, 'Today at Harbour Quay'), ('list', 68, None)]),
    'patients': dict(name='Patients', path='/patients', secs=[('nav', 20, None), ('kpis', 36, None), ('table', 84, None)]),
    'calendar': dict(name='Calendar', path='/calendar', secs=[('nav', 20, None), ('hero', 44, 'This week'), ('table', 76, None)]),
    'invoices': dict(name='Invoices', path='/invoices', secs=[('nav', 20, None), ('kpis', 36, None), ('table', 84, None)]),
    'clinics': dict(name='Clinics', path='/clinics', secs=[('nav', 20, None), ('list', 68, None), ('kpis', 36, None)]),
    'appointments': dict(name='Appointments', path='/appointments', secs=[('nav', 20, None), ('hero', 52, 'Appointments this week'), ('list', 68, None)]),
}
SK = {'nav': [36], 'hero': [64, 44, 28], 'list': [80, 60, 72, 48], 'kpis': [52, 36], 'table': [90, 78, 84, 66, 72]}

def real(kind, title=None):
    r = 'k-pagesketch__real k-pagesketch__real--' + kind
    if kind == 'nav':
        return f'<div class="{r}"><i class="k-pagesketch__d-pr" style="width:28px;height:6px"></i><i style="width:16px"></i><i style="width:16px"></i><i style="width:16px"></i><span class="k-pagesketch__d-av"></span></div>'
    if kind == 'hero':
        return f'<div class="{r}"><b>{title}</b><i style="width:60%"></i><i class="k-pagesketch__d-btn"></i></div>'
    if kind == 'list':
        row = lambda a, b: f'<div class="k-pagesketch__row"><span class="k-pagesketch__d-av"></span><i style="width:{a}%"></i><i style="width:{b}%"></i></div>'
        return f'<div class="{r}">{row(44, 18)}{row(36, 14)}{row(50, 20)}</div>'
    if kind == 'kpis':
        c = '<span><i style="width:50%"></i><i class="k-pagesketch__d-pr" style="width:36%"></i></span>'
        return f'<div class="{r}">{c * 3}</div>'
    rows = ''.join('<div class="k-pagesketch__row"><i></i><i></i><i></i></div>' for _ in range(5))
    return f'<div class="{r}">{rows}</div>'

def status_html(state):
    parts = [('planned', 'Planned'), ('writing', 'Writing'), ('checking', 'Checking'), ('fixing', I('warning', 'k-i--sm') + 'Fixing'), ('ready', I('check', 'k-i--sm') + 'Ready')]
    return ''.join(f'<span class="k-pagesketch__st k-pagesketch__st--{k}"{"" if k == state else " aria-hidden=\"true\""}>{v}</span>' for k, v in parts)

def foot_html(state, n, k, fixed):
    parts = [('planned', f'{n} sections'), ('writing', f'Section <span class="k-num" data-n>{k + 1}</span> of {n}'), ('checking', '<span class="k-mono">tsc · eslint</span>'),
             ('fixing', '2 type errors · <span class="k-mono">page.tsx:41</span>'), ('ready', 'Fixed 2 type errors' if fixed else '<span class="k-mono">tsc ok · eslint ok</span>')]
    return ''.join(f'<span class="k-pagesketch__f k-pagesketch__f--{key}"{"" if key == state else " aria-hidden=\"true\""}>{t}</span>' for key, t in parts)

def tile(key, state, k=0, fixed=False, extra=''):
    """state: planned | writing | checking | fixing | ready. k = sections already drawn while writing."""
    P = PAGES[key]; n = len(P['secs']); secs = ''; shot = ''
    for i, (kind, h, title) in enumerate(P['secs']):
        if state == 'planned': st = 'raw'
        elif state == 'writing': st = 'drawn' if i < k else ('firing' if i == k else 'raw')
        else: st = 'drawn'
        bars = ''.join(f'<i style="width:{w}%"></i>' for w in SK[kind])
        secs += f'<div class="k-pagesketch__sec" data-state="{st}" style="--k-h:{h}px"><div class="k-pagesketch__sk" aria-hidden="true">{bars}</div>{real(kind, title)}</div>'
        shot += f'<div style="--k-h:{h}px">{real(kind, title)}</div>'
    return (f'<article class="k-pagesketch" data-state="{state}" data-page="{key}" aria-label="{P["name"]} page"{extra}>'
            f'<span class="k-pagesketch__glow" aria-hidden="true"></span>'
            f'<header class="k-pagesketch__head"><h4 class="k-pagesketch__name"><span class="k-pagesketch__s">{P["name"]}</span><span class="k-pagesketch__t">{P["path"]}</span></h4><span class="k-pagesketch__status">{status_html(state)}</span></header>'
            f'<div class="k-pagesketch__canvas">{secs}<div class="k-pagesketch__shot" aria-hidden="true">{shot}</div></div>'
            f'<div class="k-pagesketch__foot">{foot_html(state, n, k, fixed)}</div></article>')

def build_frame(tiles, extra=''):
    f = frame('running', f'<div class="k-stageframe__grid">{tiles}</div>', '48s', 'Writing the Invoices page', (1, 10, 2),
              tabs_html('done', ('Pages', 'Pages'), ('Look', 'Checks'), 'Build view'), title='Build', build=True, extra=extra)
    return f.replace('<button class="k-seg__item" aria-pressed="true">', '<button class="k-seg__item" aria-pressed="true"><span class="k-live"></span>', 1)

ps_wide = build_frame(''.join([tile('today', 'ready', fixed=True), tile('patients', 'fixing'), tile('calendar', 'checking'),
                               tile('invoices', 'writing', k=1), tile('clinics', 'planned'), tile('appointments', 'planned', extra=' data-demo')]), ' data-dark-only')
ps_narrow = build_frame(''.join([tile('today', 'ready', fixed=True), tile('patients', 'fixing'), tile('invoices', 'writing', k=1), tile('clinics', 'planned')]))
ps_body = f'''    <div class="k-spec__row">{viewseg()}<span data-dark-only>{btn('Play', 'play', 'play')}</span></div>
    {ps_wide}
    <div class="k-spec__cell" data-light-only style="align-items:stretch">{lab('At 560px')}<div style="width:560px">{ps_narrow}</div></div>'''
ps_script = ENGINE + r'''
function setTile(t, s) {
  t.dataset.state = s;
  $$('.k-pagesketch__st, .k-pagesketch__f', t).forEach(function (m) {
    var on = m.classList.contains('k-pagesketch__st--' + s) || m.classList.contains('k-pagesketch__f--' + s);
    if (on) m.removeAttribute('aria-hidden'); else m.setAttribute('aria-hidden', 'true');
  });
}
document.addEventListener('click', async function (e) {
  var b = e.target.closest('[data-act="play"]'); if (!b || b.getAttribute('aria-busy') === 'true') return;
  var t = $('[data-demo]', b.closest('[data-theme]')), secs = $$('.k-pagesketch__sec', t), n = $('[data-n]', t);
  b.setAttribute('aria-busy', 'true');
  secs.forEach(function (s) { s.dataset.state = 'raw'; }); setTile(t, 'planned');
  await wait(600); setTile(t, 'writing');
  for (var i = 0; i < secs.length; i++) { n.textContent = i + 1; secs[i].dataset.state = 'firing'; await wait(800); secs[i].dataset.state = 'drawn'; await wait(160); }
  setTile(t, 'checking'); await wait(1200);
  setTile(t, 'fixing'); await wait(1500);
  setTile(t, 'ready');
  again(b);
});
boot();
'''
write('PageSketch', spec('<!-- @dsCard group="Stage" height=1464 width=1000 subtitle="A page written section by section: writing, checking, fixing, ready" -->', ps_body, ps_script, stack=True), r'''
# PageSketch

A page sketch is the Build view's unit: one page of the app as a tile that is written section by section, checked, fixed and cooled, then replaced by its screenshot.

## Anatomy

- **Head:** the page name (`heading`; Technical spells it as its route in mono, `/today`) and a status word on the right (`label-sm`).
- **Canvas:** a small page (160px tall, `radius-md`, `stage-sunken` with a `stage-line` edge) holding the sections in order, 4px apart. Each section has two layers in one box: the **sketch** (dashed edge, `stage-line` bars) and the **real section**, drawn small in the app's own palette (nav, hero, list, KPI cards, table).
- **Screenshot:** a third layer over the canvas, shown once the page is ready.
- **Foot** (Technical only): the checks in one `caption` line, with machine names in mono.
- `radius-xl`, 12px padding; it shares the piece's edge, glow and cooling. Drawn sections use the app's colours (`--k-app-*` on the canvas), never Kiln's.
- In a Build frame tiles fill as many columns of 240px or more as fit: three at 900px, two at 560px.

## States

Set `data-state` on `.k-pagesketch`; each section has its own `data-state`: `raw`, `firing` or `drawn`.

- **planned:** dashed `stage-line-strong` edge, name in `stage-muted`, every section raw. No visible status: the outline says it ("Planned" is read to screen readers).
- **writing:** ember edge and breathing glow. Sections go raw, firing (solid `ember` edge, 10% ember tint, a soft halo), drawn. "Writing" in `amber`. Technical foot: "Section 2 of 3".
- **checking:** every section drawn, still hot. "Checking" in `amber`. Technical: `tsc · eslint`.
- **fixing:** still hot, a warning glyph and "Fixing" in `amber`. Technical: "2 type errors · `page.tsx:41`".
- **ready:** cools to solid (`stage-line`, `shadow-stage`), a check in `stage-ink` and "Ready"; the screenshot fades in. Technical keeps what happened: "Fixed 2 type errors" or `tsc ok · eslint ok`.
- Heat is `amber`, not `warning`: a page being fixed is still being made. The glyph and the word carry the meaning.

## Motion

- **Fire one by one:** a section's edge lights over `dur-base`; when drawn, the sketch fades out and the real section fades in 4px low over `dur-enter` with `ease-out`, while the edge cools over `dur-cool` with `ease-cool`.
- **Breathe and cool** on the tile are the StagePiece's.
- **Crossfade** with a 2px blur for the status and foot (`dur-exit` out, `dur-base` in).
- **Screenshot:** fades in over `dur-enter`, one `dur-enter` after the tile starts to cool. It leaves faster.
- **Reduced motion:** the glow stays lit without breathing; sections fade without the rise.

## Simple vs Technical

Simple: the name and one status word. Technical: the route in mono and the checks in the foot. The heat is the same.

## Accessibility

- `<article aria-label="Today page">`. Only the current status and foot are exposed (`aria-hidden` on the rest, switched with `data-state`).
- Sketch, drawn sections and screenshot are decorative.
- Status is a word, plus a glyph for fixing and ready: never colour alone.

## Writing

- The page name as the person knows it ("Today").
- Status is one word: Writing, Checking, Fixing, Ready. The frame's narration says the rest.

## Markup

```html
<article class="k-pagesketch" data-state="writing" aria-label="Invoices page">
  <span class="k-pagesketch__glow" aria-hidden="true"></span>
  <header class="k-pagesketch__head">
    <h4 class="k-pagesketch__name"><span class="k-pagesketch__s">Invoices</span><span class="k-pagesketch__t">/invoices</span></h4>
    <span class="k-pagesketch__status"><span class="k-pagesketch__st k-pagesketch__st--writing">Writing</span>…</span>
  </header>
  <div class="k-pagesketch__canvas">
    <div class="k-pagesketch__sec" data-state="drawn" style="--k-h:20px">
      <div class="k-pagesketch__sk"><i style="width:36%"></i></div>
      <div class="k-pagesketch__real k-pagesketch__real--nav">…</div>
    </div>
    <div class="k-pagesketch__shot">…</div>
  </div>
  <div class="k-pagesketch__foot"><span class="k-pagesketch__f k-pagesketch__f--writing">Section 2 of 3</span>…</div>
</article>
```
''')

# ================================================================== DeviceFrame
APP_ROWS = [('09:00', 'LB', 'Lena Brandt', 'with Dr Hale', 'Checked in', True), ('10:30', 'AY', 'Amina Yusuf', 'with Dr Hale', 'Arriving', False),
            ('11:15', 'TO', 'Tom Okafor', 'with Dr Osei', 'Booked', False), ('14:45', 'RP', 'Rafael Pires', 'with Dr Kaur', 'Booked', False)]
def app():
    rows = ''.join(f'<div class="k-deviceframe__approw"><time>{t}</time><i>{a}</i><span>{n}<small>{d}</small></span><em{" data-on" if on else ""}>{s}</em></div>' for t, a, n, d, s, on in APP_ROWS)
    return ('<div class="k-deviceframe__app" role="img" aria-label="Harbour Clinics, the Today page: 14 booked, 3 checked in, 2 waiting, then the next appointments">'
            '<div class="k-deviceframe__appnav" aria-hidden="true"><span class="k-deviceframe__appmenu"></span><b>Harbour Clinics</b><span class="k-deviceframe__applinks"><span data-on>Today</span><span>Calendar</span><span>Patients</span><span>Invoices</span></span><span class="k-deviceframe__appme">SO</span></div>'
            '<div class="k-deviceframe__appmain" aria-hidden="true"><div class="k-deviceframe__apptitle"><b>Today at Harbour Quay</b><span>Tuesday 10 November</span></div>'
            '<div class="k-deviceframe__appstats"><span>Booked<b>14</b></span><span>Checked in<b>3</b></span><span>Waiting<b>2</b></span></div>'
            f'<div class="k-deviceframe__approws">{rows}</div></div></div>')

def devbtn(dev, icon, label, on):
    return f'<button class="k-seg__item" aria-pressed="{str(on).lower()}" aria-label="{label}" data-tip="{label}" data-dev="{dev}">{I(icon)}</button>'

def picker(name='Today', path='/today', cls='', style=''):
    c = f' {cls}' if cls else ''
    tab = ' tabindex="-1"' if cls else ''
    return (f'<button class="k-deviceframe__page{c}"{style}{tab} aria-haspopup="listbox" aria-label="Page: {name}, {path}">{I("browser", "k-i--sm")}'
            f'<span class="k-deviceframe__page-name">{name}</span><span class="k-deviceframe__page-path">{path}</span>{I("caret-up-down", "k-i--sm")}</button>')

# one overlay per state, so a frame never shows more than one Cinder
OVERLAYS = {
    'following': '<div class="k-deviceframe__live" role="status"><span class="k-live"></span><span>Editing <b>Today</b></span></div>',
    'updating': '<div class="k-deviceframe__notice" role="status"><span class="k-spinner k-spinner--heat"></span><span>Updating Today</span></div>',
    'failed': ('<div class="k-deviceframe__notice" role="status"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span>'
               '<span>Today didn\'t build</span><span class="k-deviceframe__more">This is the last working version</span></div>'),
    'asleep': ('<div class="k-deviceframe__sleep" role="status"><span class="k-cinder" data-cinder="portrait" data-mood="asleep" data-scale="3"></span>'
               '<h4 class="k-deviceframe__sleep-title">The preview is asleep</h4>'
               f'<button class="k-btn k-btn--secondary k-btn--sm" data-act="wake"><span class="k-btn__label">{I("power", "k-i--sm")}Wake it</span><span class="k-spinner"></span></button></div>'),
}
def device(state, dev='desktop'):
    over = OVERLAYS.get(state, '')
    return (f'<div class="k-deviceframe" data-state="{state}" data-device="{dev}" data-want="{state}">'
            f'<div class="k-deviceframe__bar">'
            f'<div class="k-seg" role="group" aria-label="Device size">{devbtn("desktop", "monitor", "Desktop", dev == "desktop")}{devbtn("tablet", "device-tablet", "Tablet", dev == "tablet")}{devbtn("phone", "device-mobile", "Phone", dev == "phone")}</div>'
            f'<button class="k-iconbtn k-deviceframe__reload" aria-label="Reload the preview" data-tip="Reload">{I("arrow-clockwise")}</button>'
            f'{picker()}'
            f'<span class="k-deviceframe__switch"><button class="k-switch" role="switch" aria-checked="true" aria-label="Follow Studio" data-tip="Follow Studio"></button><span class="k-deviceframe__switch-label">Follow Studio</span></span>'
            f'<button class="k-iconbtn" aria-label="Open in a new tab" data-tip="Open in a new tab">{I("arrow-square-out")}</button></div>'
            f'<div class="k-deviceframe__ground"><div class="k-deviceframe__device"><span class="k-deviceframe__edge" aria-hidden="true"><i></i></span>'
            f'<div class="k-deviceframe__screen">{app()}</div>{over}</div></div></div>')

def dcell(label, state, dev='desktop', dark_only=True):
    return f'<div class="k-spec__cell" style="align-items:stretch;min-width:0"{" data-dark-only" if dark_only else ""}>{lab(label)}{device(state, dev)}</div>'
def pcell(l, cls='', name='Today', path='/today'):
    return f'<div class="k-spec__cell">{lab(l)}{picker(name, path, cls, ' style="width:200px;flex:none"')}</div>'

df_body = f'''    <div class="k-spec__row k-spec__row--top" style="gap:24px">{pcell('Rest')}{pcell('Hover', 'is-hover')}{pcell('Pressed', 'is-active')}{pcell('Focus', 'is-focus')}{pcell('Long', '', 'Appointments this week', '/appointments/this-week')}</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(520px,100%),1fr));gap:20px 16px">
      {dcell('Live', 'live')}
      {dcell('Following', 'following')}
      {dcell('Updating', 'updating')}
      {dcell('Failed', 'failed', dark_only=False)}
      {dcell('Asleep', 'asleep', dark_only=False)}
      {dcell('Phone', 'following', 'phone')}
    </div>'''
df_script = r'''
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
$$('.k-spec > [data-theme="light"] [data-dark-only]').forEach(function (n) { n.remove(); });
/* a cut page name keeps its full text as a tooltip */
$$('.k-deviceframe__page').forEach(function (b) { var n = $('.k-deviceframe__page-name', b), p = $('.k-deviceframe__page-path', b); if (n.scrollWidth > n.clientWidth + 1 || p.scrollWidth > p.clientWidth + 1) b.setAttribute('data-tip', n.textContent + ' · ' + p.textContent); });
document.addEventListener('click', function (e) {
  var f = e.target.closest('.k-deviceframe'); if (!f) return;
  var d = e.target.closest('[data-dev]');
  if (d) { $$('[data-dev]', f).forEach(function (x) { x.setAttribute('aria-pressed', String(x === d)); }); f.dataset.device = d.dataset.dev; return; }
  var rl = e.target.closest('.k-deviceframe__reload');
  if (rl) { rl.classList.remove('is-spinning'); void rl.offsetWidth; rl.classList.add('is-spinning'); return; }
  var sw = e.target.closest('.k-deviceframe__switch');
  if (sw) {
    var b = $('.k-switch', sw), on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', String(on));
    if (f.dataset.want === 'following') f.dataset.state = on ? 'following' : 'live';
    return;
  }
  var w = e.target.closest('[data-act="wake"]');
  if (w && w.getAttribute('aria-busy') !== 'true') {
    w.setAttribute('aria-busy', 'true'); $('.k-cinder', f).setAttribute('data-mood', 'idle');
    setTimeout(function () { f.dataset.state = 'live'; f.dataset.want = 'live'; w.removeAttribute('aria-busy'); }, 1500);
  }
});
'''
write('DeviceFrame', spec('<!-- @dsCard group="Stage" height=1936 width=1200 subtitle="The running app in a frame: live, following, updating, failed, asleep, phone" -->', df_body, df_script, stack=True), r'''
# DeviceFrame

The device frame holds the running app in the App view: a toolbar above, the app inside a frame that can be desktop, tablet or phone size, and the states that tell the person what Studio is doing to it.

## Anatomy

- **Toolbar** (44px, `surface`, a `line` hairline): Desktop, Tablet and Phone as an icon-only segmented control with tooltips, a reload IconButton, the page picker, the Follow Studio switch with its label, and an IconButton that opens the app in a new tab. Below 520px the switch's label hides and its tooltip carries the name.
- **Page picker:** shaped like an address bar: a 14px browser glyph, the page name in `ink`, its path in mono, a caret. The path gives way first; a long name ends in an ellipsis and the picker's tooltip holds both in full.
- **Ground:** `surface-sunken`, 16px around the device.
- **Device:** the app in a `radius-xl` frame with a `line-strong` hairline and `shadow-raised`. Desktop fills the width, tablet is 480px, phone 232px; the height does not change.
- **The app** is the person's own (the specimen draws Harbour Clinics' Today page). It answers to its container, so it re-flows at phone width.

## States

Set `data-state` on `.k-deviceframe`. Each state has at most one overlay, so a frame never shows more than one Cinder.

- **live:** the app as it is.
- **following:** Studio is changing this page. A 2px `ember` line with a soft wash runs along the top edge and breathes, and a pill says "Editing Today" with a `k-live` dot. Turning Follow Studio off puts the frame back to live.
- **updating:** the last working version stays, dimmed to 55%, under a strip with an ember spinner: "Updating Today". The frame is never blank.
- **failed:** the last working version stays at full strength under a strip with the Cinder mark in `help` (scale 2): "Today didn't build", then "This is the last working version" in `text-muted` (hidden below 400px).
- **asleep:** the app drops to 30% behind a card: the Cinder portrait asleep (scale 3), "The preview is asleep" and **Wake it**. Waking opens Cinder's eyes, sets the button busy (`aria-busy`) and returns to live when the app answers.
- **Sizes:** `data-device` (desktop, tablet, phone) combines with any state.
- Controls: hover `surface-hover`, pressed (scale 0.985 on the picker), focus (the 2px `focus` ring), and a `line-control` hover edge on the picker.

## Motion

- **Following:** the ember line fades in over `dur-enter` and **breathes** (55% to 100% over `dur-breathe`, `ease-in-out`), paused rather than removed.
- **Overlays** enter with opacity and a 4px rise over `dur-enter`, `ease-out`, and leave faster (`dur-exit`).
- **Dimming:** the screen's opacity over `dur-base`. **Reload:** the glyph turns once over `dur-enter`.
- Switching the size never animates.
- **Reduced motion:** the line stays lit without breathing; overlays fade without the rise; the glyph does not turn; Cinder holds still.

## Accessibility

- The toolbar is a group of labelled controls; the size control is a segmented group. The switch is `role="switch"` with an accessible name.
- The app is a `role="img"` with a description in the specimen; a real preview is an iframe with a title.
- Overlays are `role="status"` and hidden with `visibility` when off. Cinder is decorative: the words beside it say the same.

## Writing

- One short line per overlay: "Editing Today", "Updating Today", "Today didn't build", "The preview is asleep". Button: "Wake it".
- The page name is the person's word for it.

## Markup

```html
<div class="k-deviceframe" data-state="failed" data-device="desktop">
  <div class="k-deviceframe__bar">
    <div class="k-seg" role="group" aria-label="Device size">…</div>
    <button class="k-iconbtn k-deviceframe__reload" aria-label="Reload the preview">…</button>
    <button class="k-deviceframe__page"><span class="k-deviceframe__page-name">Today</span><span class="k-deviceframe__page-path">/today</span></button>
    <span class="k-deviceframe__switch"><button class="k-switch" role="switch" aria-checked="true" aria-label="Follow Studio"></button><span class="k-deviceframe__switch-label">Follow Studio</span></span>
    <button class="k-iconbtn" aria-label="Open in a new tab">…</button>
  </div>
  <div class="k-deviceframe__ground">
    <div class="k-deviceframe__device">
      <span class="k-deviceframe__edge"><i></i></span>
      <div class="k-deviceframe__screen">the app</div>
      <div class="k-deviceframe__notice" role="status"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span><span>Today didn't build</span><span class="k-deviceframe__more">This is the last working version</span></div>
    </div>
  </div>
</div>
```
''')

# ================================================================== BuildReplay
EV = [(0, 'Started the build', 'Started the build'), (9, 'Picked the look', 'Picked the look'), (21, 'Made the Patients page', 'Made the Patients page'),
      (42, 'Made the Today page', 'Made the Today page'), (65, 'Made the Invoices page', 'Made the Invoices page'), (91, 'Checked every page', 'Checked every page'),
      (104, 'Fixed 2 small mistakes', 'Fixed 2 type errors'), (123, 'Put the app together', 'Put the app together'), (138, 'The app is running', 'The app is running')]
DUR = 138
def fmt(s): return f'{s // 60}:{s % 60:02d}'
def ev_idx(t):
    k = 0
    for i, e in enumerate(EV):
        if e[0] <= t: k = i
    return k

def replay(state='paused', t=42, track='', demo=False):
    k = ev_idx(t)
    if state == 'disabled':
        why = 'Replay opens when the build finishes'
        lab_ = f'<p class="k-buildreplay__label">{why}</p>'
        tr = f'<div class="k-buildreplay__track" role="slider" aria-label="Build replay" aria-disabled="true" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" data-tip="{why}"><div class="k-buildreplay__rail"></div></div>'
        pl = f'<button class="k-iconbtn k-buildreplay__play" aria-label="Play the replay" aria-disabled="true" data-tip="{why}">{I("play", "k-i--play")}{I("pause", "k-i--pause")}</button>'
        time = ''
    else:
        ticks = ''.join(f'<span class="k-buildreplay__tick{" is-passed" if e[0] <= t else ""}" style="--k-t:{e[0] / DUR:.4f}" data-tip="{fmt(e[0])} · {e[1]}"></span>' for e in EV)
        tr = (f'<div class="k-buildreplay__track{(" " + track) if track else ""}" role="slider" tabindex="0" aria-label="Build replay" aria-valuemin="0" aria-valuemax="{DUR}" aria-valuenow="{t}" '
              f'aria-valuetext="{fmt(EV[k][0])}, {EV[k][1]}" style="--k-p:{t / DUR:.4f}"><div class="k-buildreplay__rail">{ticks}<span class="k-buildreplay__head"></span></div></div>')
        verb = 'Pause' if state == 'playing' else 'Play'
        pl = f'<button class="k-iconbtn k-buildreplay__play" aria-label="{verb} the replay" data-tip="{verb} the replay" data-tip-kbd="Space">{I("play", "k-i--play")}{I("pause", "k-i--pause")}</button>'
        lab_ = f'<p class="k-buildreplay__label"><span class="k-buildreplay__s" data-ls>{EV[k][1]}</span><span class="k-buildreplay__t" data-lt>{EV[k][2]}</span></p>'
        time = f'<span class="k-buildreplay__time k-num"><span class="k-buildreplay__seq">{k + 1} of {len(EV)}</span><span data-time>{fmt(t)}</span> / {fmt(DUR)}</span>'
    demo_attr = f' data-demo data-t="{t}"' if demo else ''
    return (f'<div class="k-buildreplay" data-state="{state}"{demo_attr} role="group" aria-label="Replay of the build">'
            f'{lab_}<div class="k-buildreplay__row">{pl}{tr}{time}</div></div>')

def rtile(key, s, e, t0):
    n = len(PAGES[key]['secs'])
    if t0 < s: st, k = 'planned', 0
    elif t0 < e: st, k = 'writing', min(n - 1, int((t0 - s) / (e - s) * n))
    else: st, k = 'ready', n
    return tile(key, st, k=k, extra=f' data-s="{s}" data-e="{e}"')

br_ground = (f'<div class="k-stageframe k-stageframe--ground"><div class="k-stageframe__grid">'
             + rtile('patients', 9, 21, 42) + rtile('today', 21, 42, 42) + rtile('invoices', 42, 65, 42) + '</div></div>')
br_states = [('Playing', replay('playing', 78)), ('Hover', replay('paused', 42, 'is-hover')), ('Focus', replay('paused', 42, 'is-focus')),
             ('Dragging', replay('paused', 65, 'is-drag')), ('Finished', replay('paused', 138)), ('Not ready', replay('disabled'))]
br_grid = ''.join(f'<div class="k-spec__cell" style="align-items:stretch;min-width:0">{lab(a)}{b}</div>' for a, b in br_states)
br_body = f'''    <div class="k-spec__row">{viewseg()}</div>
    {br_ground}
    {replay('paused', 42, demo=True)}
    <div data-dark-only style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(400px,100%),1fr));gap:20px 16px">{br_grid}</div>'''
br_script = r'''
var EV = __EV__, DUR = __DUR__;
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
$$('.k-spec > [data-theme="light"] [data-dark-only]').forEach(function (n) { n.remove(); });
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-viewseg] .k-seg__item'); if (!b) return;
  b.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
  b.closest('[data-theme]').setAttribute('data-view', b.dataset.v);
});
function fmt(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
function idx(t) { var k = 0; for (var i = 0; i < EV.length; i++) if (EV[i][0] <= t) k = i; return k; }
function setTile(t, s) {
  t.dataset.state = s;
  $$('.k-pagesketch__st, .k-pagesketch__f', t).forEach(function (m) {
    var on = m.classList.contains('k-pagesketch__st--' + s) || m.classList.contains('k-pagesketch__f--' + s);
    if (on) m.removeAttribute('aria-hidden'); else m.setAttribute('aria-hidden', 'true');
  });
}
/* the pages on the stage as they were at time t: planned, being written section by section, or ready */
function syncTiles(pane, t) {
  $$('.k-pagesketch[data-s]', pane).forEach(function (tile) {
    var s = +tile.dataset.s, e = +tile.dataset.e, secs = $$('.k-pagesketch__sec', tile), st, k;
    if (t < s) { st = 'planned'; k = 0; } else if (t < e) { st = 'writing'; k = Math.min(secs.length - 1, Math.floor((t - s) / (e - s) * secs.length)); } else { st = 'ready'; k = secs.length; }
    var sig = st + k; if (tile._sig === sig) return; tile._sig = sig;
    secs.forEach(function (x, i) { x.dataset.state = st === 'planned' ? 'raw' : st === 'ready' ? 'drawn' : i < k ? 'drawn' : i === k ? 'firing' : 'raw'; });
    setTile(tile, st); var n = $('[data-n]', tile); if (n) n.textContent = k + 1;
  });
}
function init(r) {
  var track = $('.k-buildreplay__track', r), rail = $('.k-buildreplay__rail', r), play = $('.k-buildreplay__play', r), pane = r.closest('[data-theme]'), ticks = $$('.k-buildreplay__tick', r);
  var st = { t: +r.dataset.t, playing: false, raf: 0, last: 0, k: -1 };
  var apply = function (k) { $('[data-ls]', r).textContent = EV[k][1]; $('[data-lt]', r).textContent = EV[k][2]; };
  function fadeLabel(k) {
    var lab = $('.k-buildreplay__label', r);
    lab.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease' }).finished.then(function () {
      apply(k); lab.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease' });
    });
  }
  function render(anim) {
    var k = idx(st.t);
    track.style.setProperty('--k-p', st.t / DUR);
    ticks.forEach(function (x, i) { x.classList.toggle('is-passed', EV[i][0] <= st.t); });
    $('[data-time]', r).textContent = fmt(st.t); $('.k-buildreplay__seq', r).textContent = (k + 1) + ' of ' + EV.length;
    track.setAttribute('aria-valuenow', Math.round(st.t)); track.setAttribute('aria-valuetext', fmt(EV[k][0]) + ', ' + EV[k][1]);
    if (k !== st.k) { st.k = k; if (anim) fadeLabel(k); else apply(k); }
    syncTiles(pane, st.t);
  }
  function pause() { st.playing = false; cancelAnimationFrame(st.raf); r.dataset.state = 'paused'; play.setAttribute('aria-label', 'Play the replay'); play.dataset.tip = 'Play the replay'; }
  function loop(now) {
    if (!st.playing) return;
    st.t = Math.min(DUR, st.t + (now - st.last) / 1000 * 10); st.last = now; render(true);
    if (st.t >= DUR) pause(); else st.raf = requestAnimationFrame(loop);
  }
  function start() {
    if (st.t >= DUR) st.t = 0; st.playing = true; r.dataset.state = 'playing'; play.setAttribute('aria-label', 'Pause the replay'); play.dataset.tip = 'Pause the replay';
    st.last = performance.now(); st.raf = requestAnimationFrame(loop); render(true);
  }
  function toggle() { if (st.playing) pause(); else start(); }
  function tFromX(x) { var rc = rail.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - rc.left) / rc.width)) * DUR; }
  function snap(t) { var best = 0, d = 1e9; EV.forEach(function (e, i) { var dd = Math.abs(e[0] - t); if (dd < d) { d = dd; best = i; } }); return EV[best][0]; }
  function jump(dir) {
    var t = st.t, k;
    if (dir > 0) { for (k = 0; k < EV.length; k++) if (EV[k][0] > t + .001) break; st.t = EV[Math.min(k, EV.length - 1)][0]; }
    else { for (k = EV.length - 1; k >= 0; k--) if (EV[k][0] < t - .001) break; st.t = EV[Math.max(k, 0)][0]; }
  }
  play.addEventListener('click', toggle);
  track.addEventListener('pointerdown', function (e) {
    pause(); track.setPointerCapture(e.pointerId); track.classList.add('is-drag'); st.t = snap(tFromX(e.clientX)); render(false); track.focus(); e.preventDefault();
  });
  track.addEventListener('pointermove', function (e) { if (track.classList.contains('is-drag')) { st.t = snap(tFromX(e.clientX)); render(false); } });
  ['pointerup', 'pointercancel'].forEach(function (n) { track.addEventListener(n, function () { track.classList.remove('is-drag'); }); });
  track.addEventListener('keydown', function (e) {
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowUp') { pause(); jump(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowDown') { pause(); jump(-1); }
    else if (k === 'Home') { pause(); st.t = 0; } else if (k === 'End') { pause(); st.t = DUR; }
    else if (k === ' ') { toggle(); } else return;
    e.preventDefault(); render(false);
  });
  render(false);
}
$$('.k-buildreplay[data-demo]').forEach(init);
'''.replace('__EV__', json.dumps([[a, b, c] for a, b, c in EV])).replace('__DUR__', str(DUR))
write('BuildReplay', spec('<!-- @dsCard group="Stage" height=1362 width=1000 subtitle="Scrub back through a finished build · the stage follows" -->', br_body, br_script, stack=True), r'''
# BuildReplay

Build replay sits under the stage once a build has finished and lets the person scrub back through it: a track with a tick for every event, an amber playhead, play and pause, and the time. The stage above shows the build as it was at that moment.

## Anatomy

- **Label:** the current event ("Made the Today page", `body`, `stage-text`). One line, cut with an ellipsis.
- **Row:** a play and pause IconButton, the **track**, and the time ("0:42 / 2:18", tabular figures, `caption`). Technical puts the event number in mono before the time ("4 of 9").
- **Track:** a pill on `stage-sunken` with a `stage-line` hairline, 8px tall inside a 28px target. The played part fills with `stage-line`. Each event is a 2px tick (`stage-line-strong`, `stage-muted` once passed) with a larger invisible target and a tooltip ("0:21 · Made the Patients page"). The **playhead** is a 12px `amber` dot with a soft amber halo and a `stage` gap around it.
- The strip is `stage` with a 1px `stage-line` edge and `radius-2xl`, part of the stage, dark in both themes.

## States

- **Paused:** the play glyph; the playhead rests on an event.
- **Playing:** the pause glyph; the playhead moves at ten times real speed and the label changes as events pass.
- **Hover** (track): upcoming ticks brighten to `stage-muted`; the playhead's halo grows. **Dragging** (`is-drag`): the playhead shrinks to 0.9.
- **Focus:** the 2px `focus` ring at a 2px offset around the track.
- **Finished:** the playhead on the last event; play restarts from the start.
- **Not ready** (`data-state="disabled"`): the build has not finished. One line says so, the track is empty, there is no time, and the controls are `aria-disabled` with the same words as a tooltip.

## Behaviour

- **Dragging or clicking** the track snaps to the nearest event: the replay moves between events, not pixels.
- **← →** (or ↑ ↓) jump to the previous or next event, **Home** and **End** to the first and last, **Space** plays or pauses. Each pauses first. The label, time and stage update at once.
- While replaying, the stage's narration shows the same label, with pieces and pages back in the state they had.

## Motion

- Jumping (drag, keys, clicks) **never animates**.
- During playback the playhead is set each frame, and the label **crossfades** with a 2px blur (120ms out, 180ms in) on a new event.
- Playhead hover and press change over `dur-hover` and `dur-press`, `ease-out`.
- **Reduced motion:** playback still moves (the person asked for it); the press shrink is dropped.

## Simple vs Technical

Technical adds the event number. Event wording can differ: "Fixed 2 small mistakes" in Simple, "Fixed 2 type errors" in Technical.

## Accessibility

- The track is `role="slider"` with `aria-valuemin`, `aria-valuemax` (seconds), `aria-valuenow`, `aria-valuetext` ("0:42, Made the Today page") and an `aria-label`. One tab stop.
- The play button's name follows its state ("Play the replay", "Pause the replay") and its tooltip shows Space.
- Announce the label when someone jumps, not every event during playback.

## Writing

- Events say what was made, past tense, real names: "Made the Today page", "Put the app together".
- Time is `m:ss`. The label never repeats the time.

## Markup

```html
<div class="k-buildreplay" data-state="paused" role="group" aria-label="Replay of the build">
  <p class="k-buildreplay__label">Made the Today page</p>
  <div class="k-buildreplay__row">
    <button class="k-iconbtn k-buildreplay__play" aria-label="Play the replay">…</button>
    <div class="k-buildreplay__track" role="slider" tabindex="0" aria-label="Build replay" aria-valuemin="0" aria-valuemax="138" aria-valuenow="42" aria-valuetext="0:42, Made the Today page" style="--k-p:.304">
      <div class="k-buildreplay__rail"><span class="k-buildreplay__tick" style="--k-t:.152"></span>…<span class="k-buildreplay__head"></span></div>
    </div>
    <span class="k-buildreplay__time k-num">0:42 / 2:18</span>
  </div>
</div>
```
''')
