"""Batch 3, Brief: BriefPanel, BriefSection, BriefPiece, RoleChip, RecordCard, Lifecycle, Coverage, LintNote.
Run: python3 kiln3/gen_brief.py   (writes preview.html + README.md into project/components/<Name>/).
Card heights come from brief_heights.json (measured from the rendered specimens)."""
import os, json, html as _h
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

sr = lambda t: f'<span class="k-sr">{t}</span>'
e = _h.escape
def grp(label, inner, style=''):
    return f'<div style="display:flex;flex-direction:column;gap:8px;min-width:0{style}"><span class="k-spec__label">{label}</span>{inner}</div>'
def tip_if(text, limit):  # a line that can be cut carries its full text in a tooltip
    return f' data-tip="{e(text)}"' if len(text) > limit else ''
def buttons(*bs):  # the try-it row: short verbs only
    return '<div class="k-spec__row">' + ''.join(
        f'<button type="button" class="k-btn k-btn--{"secondary" if n == 0 else "ghost"} k-btn--sm" data-{a}><span class="k-btn__label">{t}</span></button>'
        for n, (a, t) in enumerate(bs)) + '</div>'
PLAY = buttons(('play', 'Play'), ('reset', 'Reset'))

# ====================================================================== Harbour Clinics content
ROLES = [  # label, what they do (one short line), key, the screen they land on
    ('Front desk', 'Books and checks in', 'frontDesk', 'today'),
    ('Physio', 'Treats patients', 'physio', ''),
    ('Operations manager', 'Watches all clinics', 'manager', 'overview'),
    ('Patient', 'Books online', 'patient', 'bookOnline'),
]
LONG_ROLE = ('Regional operations manager', 'Watches every clinic in the north region', 'regionalManager', 'overview')
# records: name, key, who sees whose, fields (key, type, required); type: text | rel:<table> | enum:<n>
RECORDS = [
    ('Patients', 'patients', 'Each patient sees their own', [
        ('name', 'text', 1), ('email', 'email', 1), ('phone', 'phone', 1), ('date_of_birth', 'date', 0),
        ('gp_consent', 'boolean', 0), ('notes', 'longText', 0), ('clinic_id', 'rel:clinics', 1)]),
    ('Appointments', 'appointments', '', [
        ('patient_id', 'rel:patients', 1), ('clinic_id', 'rel:clinics', 1), ('physio', 'text', 1), ('starts_at', 'datetime', 1),
        ('ends_at', 'datetime', 1), ('kind', 'enum:3', 1), ('status', 'enum:5', 1), ('deposit_paid', 'boolean', 0),
        ('appointment_reminder_sent_at', 'datetime', 0), ('notes', 'longText', 0)]),
    ('Clinics', 'clinics', '', [
        ('name', 'text', 1), ('address', 'longText', 1), ('phone', 'phone', 0), ('opens_at', 'text', 0), ('closes_at', 'text', 0)]),
    ('Invoices', 'invoices', '', [
        ('appointment_id', 'rel:appointments', 1), ('amount', 'money', 1), ('paid_by', 'enum:3', 1), ('status', 'enum:3', 1),
        ('issued_on', 'date', 0), ('paid_on', 'date', 0)]),
]
LONG_RECORD = ('Physiotherapy treatment plans', 'treatment_plans', 'Each physio sees their own patients’ plans', [
    ('patient_id', 'rel:patients', 1), ('physio', 'text', 1), ('goal', 'longText', 1), ('sessions', 'number', 1), ('starts_on', 'date', 1), ('reviewed_on', 'date', 0)])
RULES = [
    ('A physio can’t be booked twice at the same time', 'validation'),
    ('Assessments need a £20 deposit before they are confirmed', 'validation'),
    ('Appointments can be moved or cancelled up to 24 hours before', 'permission'),
    ('A no-show keeps the deposit; cancelling 24 hours ahead refunds it', 'computation'),
    ('Patients get a reminder the day before', 'automation'),
]
NOTIFS = [
    'The patient hears when an appointment is confirmed or cancelled',
    'The clinic’s front desk hears when a patient books online',
    'The physio hears when a treatment note is a day overdue',
]
SCREENS = [  # title, who, kind
    ('Today, by clinic', 'Front desk', 'dashboard'),
    ('Diary', 'Front desk, Operations manager', 'calendar'),
    ('Patients and appointments', 'Front desk', 'list'),
    ('All six clinics this week', 'Operations manager', 'dashboard'),
    ('Book online', 'Patient', 'public'),
]
REPORTS = [
    ('Clinic use', 'Booked time against rota time', 'Operations manager'),
    ('No-show rate', 'No-shows over confirmed appointments', 'Operations manager'),
]
PERSONAS = [('Priya Shah', 'Front desk', 'frontDesk'), ('Tom Reilly', 'Physio', 'physio'), ('Ana Costa', 'Operations manager', 'manager'), ('Jamie Hart', 'Patient', 'patient')]
OPEN_Q = ['Does each clinic set its own opening hours?', 'Can a physio work at more than one clinic?']
NAME = 'Harbour Clinics'
LEDE = 'Bookings, check-in and billing for a group of six physiotherapy clinics.'
Q = 'What happens after a missed appointment'
ONE = 'A no-show keeps the deposit; cancelling 24 hours ahead refunds it'

# coverage: the ten parts in Simple words, with their weights (studio-shared DIMENSIONS)
DIMS = [('purpose', 'What it’s for', 8), ('roles', 'Who uses it', 12), ('records', 'What it keeps', 16), ('lifecycles', 'How things move', 12),
        ('rules', 'Rules', 10), ('screens', 'Screens', 12), ('notifications', 'Notifications', 6), ('reports', 'Reports', 6),
        ('design', 'Look', 10), ('demo', 'Example data', 8)]
FULL = {k: 100 for k, _, _ in DIMS}
def with_(**kw): d = dict(FULL); d.update(kw); return d
S62 = with_(lifecycles=83, screens=0, reports=0, design=0, demo=0)
PANEL = with_(screens=83, demo=0)
def cov(scores): return int(sum(scores[k] / 100 * w for k, _, w in DIMS) + 0.5)

# ====================================================================== pieces
ASK = 'Ask me about it'
def kb(*keys): return '<span class="k-kbds k-kbds--hint">' + ''.join(f'<span class="k-kbd">{k}</span>' for k in keys) + '</span>'

PLACEHOLDER = 'Write a detail, or @ to mention'
def body_html(text, label, fresh=False, extra_cls='', kind='', single=False):
    """A written piece is text you write in (Kiln.write): no editor, no Save. A rule's kind rides after the words, not editable."""
    kd = f'<span class="k-briefsection__kind" contenteditable="false">{kind}</span>' if kind else ''
    tag = 'span' if single else 'p'
    attrs = ' data-single' if single else f' aria-multiline="true" data-placeholder="{PLACEHOLDER}"'
    return (f'<{tag} class="k-briefpiece__text{" is-fresh" if fresh else ""}{extra_cls}" contenteditable="true" spellcheck="true" role="textbox" aria-label="{label}"{attrs}>'
            f'{text}{kd}</{tag}>')

def piece(text, label='Rule', edit='textarea', fresh=False, extra_cls='', variant='', kind='', after=''):
    return (f'<div class="k-briefpiece{variant}" data-state="written" data-label="{label}">'
            f'{body_html(text, label, fresh, extra_cls, kind, single=edit == "input")}{after}</div>')

def raw(what='Not discussed yet', now=False, firing=False, label='Rule', edit='textarea', final=None):
    """The slot a piece will fill. What is missing, and the next action as an icon button."""
    fin = f' data-final="{e(final)}"' if final else ''
    return (f'<div class="k-briefpiece" data-state="{"firing" if firing else "raw"}" data-ask="{"now" if now or firing else "next"}" data-edit="{edit}" data-label="{label}"{fin}>'
            f'<div class="k-briefpiece__raw"><span class="k-briefpiece__what">{what}</span>'
            f'<button type="button" class="k-iconbtn k-iconbtn--xs k-briefpiece__ask" aria-label="{ASK}" data-tip="{ASK}">{I("chat-circle")}</button>'
            f'<span class="k-briefpiece__writing k-sr">Writing</span></div></div>')

# ====================================================================== role chip, record card, lifecycle
def role_chip(r, cls='', hid=False, i=None):
    label, does, key, meta = r
    st = f' style="--k-i:{i}"' if i is not None else ''
    return (f'<button type="button" class="k-rolechip{cls}"{" hidden" if hid else ""}{st}><span class="k-rolechip__name">{label}</span>'
            f'<span class="k-rolechip__does"{tip_if(does, 22)}>{does}</span><span class="k-rolechip__meta"{tip_if(key + " · " + meta, 18)}>{key}{" · " + meta if meta else ""}</span></button>')

def field_row(k, t, req):
    if t.startswith('rel:'): tc = f'<span class="k-recordcard__ftype k-recordcard__ftype--rel">→ {t[4:]}</span>'
    elif t.startswith('enum:'): tc = f'<span class="k-recordcard__ftype">enum <span class="k-recordcard__fnote">· {t[5:]}</span></span>'
    else: tc = f'<span class="k-recordcard__ftype">{t}</span>'
    rq = f'<span class="k-recordcard__req">{I("check", "k-i--sm")}{sr("Required")}</span>' if req else '<span></span>'
    return f'<li class="k-recordcard__field"><span class="k-recordcard__fkey"{tip_if(k, 20)}>{k}</span>{tc}{rq}</li>'

def record_card(r, cls='', hid=False, i=None):
    name, key, owner, fields = r
    own = f'<span class="k-recordcard__own" data-tip="{e(owner)}">{I("lock-simple", "k-i--sm")}{sr(owner)}</span>' if owner else ''
    st = f' style="--k-i:{i}"' if i is not None else ''
    return (f'<article class="k-recordcard{cls}"{" hidden" if hid else ""}{st}><button type="button" class="k-recordcard__head"><span class="k-recordcard__name">{name}</span>'
            f'<span class="k-recordcard__key">{key}</span></button><p class="k-recordcard__sub"><span><span class="k-num">{len(fields)}</span> details</span>{own}</p>'
            f'<ul class="k-recordcard__fields" aria-label="Details">{"".join(field_row(*f) for f in fields)}</ul></article>')

def record_cards(rs, hide_last=False):
    return '<ul class="k-recordcards">' + ''.join(f'<li>{record_card(r, hid=(hide_last and n == len(rs) - 1), i=n)}</li>' for n, r in enumerate(rs)) + '</ul>'

def state(label, key, final=False, fresh=False):
    return (f'<span class="k-lifecycle__state{" k-lifecycle__state--final" if final else ""}{" is-fresh" if fresh else ""}"><span class="k-lifecycle__label">{label}</span>'
            f'<span class="k-lifecycle__key">{key}</span>{sr("(final)") if final else ""}</span>')

def lifecycle(title, states, branches, moves, fresh=None):
    """states: [(label, key, final)] in order; branches: [(from label, [(label, key)])]; moves: [(key, path, who, guard)]"""
    steps = ''.join(f'<li class="k-lifecycle__step">{state(l, k, f, fresh == k)}{I("arrow-right", "k-i--sm k-lifecycle__arrow") if n < len(states) - 1 else ""}</li>'
                    for n, (l, k, f) in enumerate(states))
    br = ''.join(f'<div class="k-lifecycle__branch">{I("arrow-bend-down-right", "k-i--sm")}<span>From {src}</span>' + ''.join(state(l, k, True, fresh == k) for l, k in ss) + '</div>'
                 for src, ss in branches)
    mv = ''
    if moves:
        mv = ('<ul class="k-lifecycle__moves" aria-label="Moves"><li class="k-lifecycle__move k-lifecycle__move--head"><span>Move</span><span>From → to</span><span>Who</span></li>'
              + ''.join(f'<li class="k-lifecycle__move"><span class="k-lifecycle__mkey">{k}</span><span class="k-lifecycle__mpath">{p}</span>'
                        f'<span class="k-lifecycle__who">{w}{f"<span class=k-lifecycle__guard>{g}</span>" if g else ""}</span></li>' for k, p, w, g in moves) + '</ul>')
    tt = f'<h4 class="k-lifecycle__title">{title}</h4>' if title else ''
    return f'<div class="k-lifecycle">{tt}<ol class="k-lifecycle__flow" aria-label="States">{steps}</ol>{br}{mv}</div>'

LC_APPT = dict(
    title='Appointments',
    states=[('Booked', 'BOOKED', 0), ('Checked in', 'CHECKED_IN', 0), ('Seen', 'SEEN', 1)],
    branches=[('Booked', [('Cancelled', 'CANCELLED'), ('Missed', 'MISSED')])],
    moves=[('check_in', 'Booked → Checked in', 'Front desk', ''), ('complete', 'Checked in → Seen', 'Physio', 'Needs a treatment note'),
           ('cancel', 'Booked → Cancelled', 'Front desk, Patient', 'Patients: 24 hours ahead'), ('mark_missed', 'Booked → Missed', 'Front desk', '')])
LC_INV = dict(
    title='Invoices',
    states=[('Open', 'OPEN', 0), ('Paid', 'PAID', 1)],
    branches=[('Open', [('Written off', 'WRITTEN_OFF')])],
    moves=[('record_payment', 'Open → Paid', 'Front desk', ''), ('write_off', 'Open → Written off', 'Operations manager', 'Needs a note')])
lc = lambda d, title=True, moves=True, **kw: lifecycle(d['title'] if title else None, d['states'], d['branches'], d['moves'] if moves else [], **kw)

# ====================================================================== coverage
COV_TIP = 'Ready to plan at 85%'
def coverage(scores, open_=False, extra='', pop=True):
    total = cov(scores)
    done = sum(1 for k, _, _ in DIMS if scores[k] >= 100)
    rows = ''
    for k, label, w in DIMS:
        s = scores[k]; lvl = 'full' if s >= 100 else ('part' if s > 0 else 'none')
        rows += (f'<li class="k-coverage__row" data-dim="{k}" data-level="{lvl}"><span class="k-coverage__glyph">{I("check", "k-i--sm k-coverage__g-full")}{I("circle-half", "k-i--sm k-coverage__g-part")}{I("circle-dashed", "k-i--sm k-coverage__g-none")}</span>'
                 f'<span class="k-coverage__dim">{label}<span class="k-coverage__dkey">{k}</span></span><span class="k-coverage__pct k-num">{s}%</span></li>')
    return (f'<div class="k-coverage{" is-open" if open_ else ""}"><button type="button" class="k-coverage__trigger{extra}" aria-expanded="{"true" if open_ else "false"}" aria-haspopup="true" data-tip="{COV_TIP}">'
            f'<b class="k-coverage__num k-num">{total}%</b>{sr(" covered")}<span class="k-coverage__meter" aria-hidden="true" style="--k-v:{total / 100}"><span class="k-coverage__track"><i class="k-coverage__fill"></i></span><i class="k-coverage__mark"></i></span></button>'
            + (f'<div class="k-coverage__pop" role="group" aria-label="Coverage"><div class="k-coverage__pophead"><h4 class="k-coverage__poptitle">Covered</h4>'
               f'<span class="k-coverage__popnote"><span class="k-num" data-done>{done}</span> of 10</span></div><ul class="k-coverage__rows">{rows}</ul></div>' if pop else '') + '</div>')

# ====================================================================== lint
APPROVE_TIP = 'Fix what blocks planning first'
def lint(level, text, entering=False):
    ent = ' is-entering' if entering else ''
    if level == 'blocking':
        return (f'<div class="k-lintnote k-lintnote--blocking{ent}" role="note">{I("warning-octagon")}<div class="k-lintnote__text">{sr("Blocks planning: ")}{text}</div>'
                f'<button type="button" class="k-btn k-btn--secondary k-btn--sm k-lintnote__act" data-lint-ask><span class="k-btn__label">{ASK}</span></button></div>')
    return (f'<div class="k-lintnote k-lintnote--advisory{ent}" role="note">{I("warning")}<div class="k-lintnote__text">{sr("Advice: ")}{text}</div>'
            f'<button type="button" class="k-iconbtn k-iconbtn--xs k-lintnote__act" aria-label="{ASK}" data-tip="{ASK}">{I("chat-circle")}</button></div>')
BLOCK = 'The app doesn’t keep visits'
ADV = 'Physio has no screen to land on'

# ====================================================================== sections
def section(icon, label, content, live=False, flag=None, bare=False):
    fl = ''
    if flag == 'blocking': fl = I('warning-octagon', 'k-i--sm k-briefsection__flag k-briefsection__flag--blocking') + sr('Blocks planning')
    if flag == 'advisory': fl = I('warning', 'k-i--sm k-briefsection__flag k-briefsection__flag--advisory') + sr('Has advice')
    return (f'<section class="k-briefsection"{" data-live" if live else ""}{" style=border-top:0" if bare else ""}><div class="k-briefsection__row"><h3 class="k-briefsection__label">{I(icon)}<span>{label}</span>{fl}'
            f'<span class="k-live k-briefsection__live" aria-hidden="true"></span></h3><div class="k-briefsection__content" aria-live="polite">{content}</div></div></section>')

def list_(items, label='Rule', kinds=None, fresh_i=None):
    return '<ul class="k-briefsection__list">' + ''.join(
        f'<li class="k-briefsection__item">{piece(t, label, kind=(kinds[n] if kinds else ""), fresh=(n == fresh_i))}</li>' for n, t in enumerate(items)) + '</ul>'

def chips(roles=ROLES, hide_last=False):
    return '<ul class="k-briefsection__chips">' + ''.join(f'<li>{role_chip(r, hid=(hide_last and n == len(roles) - 1), i=n)}</li>' for n, r in enumerate(roles)) + '</ul>'

def tile(title, sub, tech='', i=None):
    st = f' style="--k-i:{i}"' if i is not None else ''
    return (f'<li><button type="button" class="k-briefsection__tile"{st}><span class="k-briefsection__tile-title">{title}</span><span class="k-briefsection__tile-sub"{tip_if(sub, 24)}>{sub}</span>'
            + (f'<span class="k-briefsection__tile-tech">{tech}</span>' if tech else '') + '</button></li>')

def screens_tiles(items=SCREENS):
    return '<ul class="k-briefsection__tiles">' + ''.join(tile(t, w, k, i=n) for n, (t, w, k) in enumerate(items)) + '</ul>'
def reports_tiles():
    return '<ul class="k-briefsection__tiles k-briefsection__tiles--wide">' + ''.join(tile(t, m, 'roles: manager') for t, m, w in REPORTS) + '</ul>'
def persona_tiles():
    return '<ul class="k-briefsection__tiles">' + ''.join(tile(n, r, f'role: {k}', i=i) for i, (n, r, k) in enumerate(PERSONAS)) + '</ul>'

def look():
    sw = ''.join(f'<span class="k-briefsection__swatch" style="--k-swatch:{hx}"><span class="k-briefsection__chip"></span>{nm}<span class="k-briefsection__hex">{hx}</span></span>'
                 for nm, hx in [('Canvas', '#F6F8F7'), ('Ink', '#14211F'), ('Accent', '#1F7A6D')])
    return (piece('Clinical but warm: white space, a soft teal accent and large touch targets', 'Look') +
            f'<div class="k-briefsection__swatches">{sw}</div><p class="k-briefsection__facts">Fraunces and Inter · Comfortable spacing · Rounded corners</p>')

SEC = dict(users='users', keeps='archive', move='flow-arrow', rules='scales', screens='app-window', notif='bell-simple', reports='chart-bar', look='palette', demo='table', open='question')

def seg(view='simple'):
    s, t = ('true', 'false') if view == 'simple' else ('false', 'true')
    return (f'<div class="k-seg k-seg--sm" role="group" aria-label="Detail"><button type="button" class="k-seg__item" data-view-set="simple" aria-pressed="{s}">Simple</button>'
            f'<button type="button" class="k-seg__item" data-view-set="technical" aria-pressed="{t}">Technical</button></div>')

def brief_panel(roles=ROLES, records=RECORDS, height=None):
    secs = ''.join([
        section(SEC['users'], 'Who uses it', chips(roles)),
        section(SEC['keeps'], 'What it keeps', record_cards(records)),
        section(SEC['move'], 'How things move', lc(LC_APPT) + lc(LC_INV)),
        section(SEC['rules'], 'Rules', list_([t for t, _ in RULES], 'Rule', [k for _, k in RULES])),
        section(SEC['screens'], 'Screens', screens_tiles() + lint('advisory', ADV), flag='advisory'),
        section(SEC['notif'], 'Notifications', list_(NOTIFS, 'Notification')),
        section(SEC['reports'], 'Reports', reports_tiles()),
        section(SEC['look'], 'Look', look()),
        section(SEC['demo'], 'Example data', '<div data-fill>' + raw(label='Example data') + '</div>'),
        section(SEC['open'], 'Open questions', list_(OPEN_Q, 'Question')),
    ])
    hs = f' style="height:{height}px"' if height else ''
    return (f'<div class="k-briefpanel"{hs}><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 2</span>{coverage(PANEL)}</header>'
            f'<div class="k-briefpanel__body" data-crossfade><div class="k-briefpanel__intro"><h1 class="k-briefpanel__name">{piece(NAME, "Name", "input", variant=" k-briefpiece--name")}</h1>'
            f'<div class="k-briefpanel__lede">{piece(LEDE, "One line", "textarea", variant=" k-briefpiece--lede")}</div></div>{secs}</div></div>')

# ====================================================================== scripts
JS_CORE = r'''var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function $(s, el) { return (el || document).querySelector(s); }
function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
/* just written: switch the tint on for a frame, then off, so it fades over dur-highlight */
function fresh(el) { el.classList.add('is-fresh'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('is-fresh'); }); }); }
function enter(el) { el.classList.add('is-entering'); el.addEventListener('animationend', function () { el.classList.remove('is-entering'); }, { once: true }); }
'''

JS_VIEW = r'''/* Simple and Technical: the same work in other words, a crossfade with a 2px blur */
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-view-set]'); if (!b) return;
  var scope = b.closest('[data-view]'), v = b.dataset.viewSet; if (!scope || scope.dataset.view === v) return;
  if (!RM) $$('[data-crossfade]', scope).forEach(function (el) { el.animate({ opacity: [.2, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' }); });
  scope.dataset.view = v;
  $$('[data-view-set]', b.parentNode).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
});
'''

JS_PIECE = r'''/* a piece lands: the slot fades out, the content enters, the tint fades over dur-highlight */
function bodyHtml(label) {
  return '<p class="k-briefpiece__text" contenteditable="true" spellcheck="true" role="textbox" aria-multiline="true" aria-label="' + label + '" data-placeholder="Write a detail, or @ to mention"></p>';
}
async function fadeRaw(p) {
  var r = $('.k-briefpiece__raw', p); if (!r || RM) return;
  await r.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished; r.getAnimations().forEach(function (a) { a.cancel(); });
}
async function play(p, text) {
  if (p._busy || p.dataset.state !== 'raw') return; p._busy = true;
  p.dataset.ask = 'now'; await wait(700);
  p.dataset.state = 'firing'; await wait(RM ? 500 : 760);
  await fadeRaw(p);
  var body = $('.k-briefpiece__text', p);
  if (!body) { p.insertAdjacentHTML('afterbegin', bodyHtml(p.dataset.label || 'piece')); body = $('.k-briefpiece__text', p); }
  body.innerHTML = Kiln.write.render(text);
  p.dataset.state = 'written'; enter(body); fresh(body); p._busy = false;
}
function reset(p) { var b = $('.k-briefpiece__text', p); if (b) b.remove(); p._busy = false; p.dataset.state = 'raw'; p.dataset.ask = 'next'; }
/* writing in place: every written piece is text (Kiln.write); @ names a person, page or record of Harbour Clinics */
var THINGS = [
  { ref: 'role:desk', name: 'Front desk', kind: 'person', icon: 'user', tech: 'role · frontDesk', words: ['front desk'] },
  { ref: 'role:physio', name: 'Physio', kind: 'person', icon: 'user', tech: 'role · physio', words: ['physio', 'physios'] },
  { ref: 'role:patient', name: 'Patient', kind: 'person', icon: 'user', tech: 'role · patient', words: ['patient', 'patients'] },
  { ref: 'page:today', name: 'Today', kind: 'page', icon: 'squares-four', tech: '/today' },
  { ref: 'page:appts', name: 'Appointments', kind: 'page', icon: 'calendar-blank', tech: '/appointments' },
  { ref: 'rec:appt', name: 'Appointment', kind: 'record', icon: 'table', tech: 'Appointment', words: ['appointment', 'appointments'] },
  { ref: 'rec:invoice', name: 'Invoice', kind: 'record', icon: 'table', tech: 'Invoice', words: ['invoice', 'invoices'] },
];
var mkN = 0;
document.querySelectorAll('.k-spec section').forEach(function (sec) {
  Kiln.write(sec, { things: THINGS, make: function () { return '<div class="k-briefpiece" data-state="written" data-label="Sentence">' + bodyHtml('Sentence') + '</div>'; },
    leave: function (piece) { fresh($('.k-briefpiece__text', piece)); } });
});
document.addEventListener('click', function (e) {
  var ask = e.target.closest('.k-briefpiece__ask');
  if (ask) { var r = ask.closest('.k-briefpiece'); if (r.dataset.final) play(r, r.dataset.final); return; }
});
'''

JS_COVERAGE = r'''/* coverage: the ten parts and their weights (studio-shared); the number ticks and the bar fills with a transform */
var W = { purpose: 8, roles: 12, records: 16, lifecycles: 12, rules: 10, screens: 12, notifications: 6, reports: 6, design: 10, demo: 8 };
function tick(el, to, ms) {
  var from = parseInt(el.textContent, 10) || 0, t0 = performance.now();
  if (RM || from === to) { el.textContent = to + '%'; return; }
  (function step(t) { var p = Math.min(1, (t - t0) / ms), k = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * k) + '%'; if (p < 1) requestAnimationFrame(step); })(t0);
}
function setCoverage(c, sc) {
  var total = 0, done = 0;
  Object.keys(W).forEach(function (k) { total += sc[k] / 100 * W[k]; if (sc[k] >= 100) done++; });
  total = Math.round(total);
  tick($('.k-coverage__num', c), total, 280);
  $('.k-coverage__meter', c).style.setProperty('--k-v', total / 100);
  $$('.k-coverage__row', c).forEach(function (row) {
    var s = sc[row.dataset.dim]; row.dataset.level = s >= 100 ? 'full' : s > 0 ? 'part' : 'none'; $('.k-coverage__pct', row).textContent = s + '%';
  });
  $('[data-done]', c).textContent = done;
}
function covScores(c) { var o = {}; $$('.k-coverage__row', c).forEach(function (row) { o[row.dataset.dim] = parseInt($('.k-coverage__pct', row).textContent, 10); }); return o; }
function toggleCov(c, open) {
  var t = $('.k-coverage__trigger', c); open = open === undefined ? !c.classList.contains('is-open') : open;
  c.classList.toggle('is-open', open); t.setAttribute('aria-expanded', String(open));
}
document.addEventListener('click', function (e) {
  var t = e.target.closest('.k-coverage__trigger');
  $$('.k-coverage.is-open').forEach(function (c) { if (c.closest('[data-static]')) return; if ((!t || t.parentNode !== c) && !e.target.closest('.k-coverage__pop')) toggleCov(c, false); });
  if (t && !t.closest('[data-static]')) toggleCov(t.parentNode);
});
document.addEventListener('keydown', function (e) {
  if (e.key !== 'Escape') return;
  $$('.k-coverage.is-open').forEach(function (c) { if (c.closest('[data-static]')) return; toggleCov(c, false); $('.k-coverage__trigger', c).focus(); });
});
'''

L = lambda t: f'<span class="k-spec__label">{t}</span>'
def rows_grid(*pairs):
    return ('<div class="k-spec__panel"><div class="k-spec__grid" style="align-items:baseline;row-gap:16px">'
            + ''.join(f'{L(a)}<div style="min-width:0">{b}</div>' for a, b in pairs) + '</div></div>')
def cells(*pairs, w=216):
    return ('<div class="k-spec__panel"><div class="k-spec__row k-spec__row--top" style="gap:16px">'
            + ''.join(f'<div class="k-spec__cell" style="width:{w}px">{L(a)}<div style="display:grid;grid-template-columns:minmax(0,1fr);width:100%">{b}</div></div>' for a, b in pairs) + '</div></div>')
COL = 'display:flex;flex-direction:column;gap:24px'

# ====================================================================== 1. BriefPiece
def piece_preview():
    demo = f'<div class="k-spec__panel" data-piece-demo><div style="display:flex;flex-direction:column;gap:16px">{PLAY}{raw(Q, final="A missed appointment keeps the deposit and is marked Missed")}</div></div>'
    states = rows_grid(('Raw', raw()), ('Asking', raw(Q, now=True)), ('Writing', raw(Q, firing=True)),
                       ('New', piece(ONE, fresh=True)), ('Rest', piece(ONE)), ('Hover', piece(ONE, extra_cls=' is-hover')), ('Focus', piece(ONE, extra_cls=' is-focus')))
    mn = lambda ref, w: f'<span class="k-mention" contenteditable="false" data-ref="{ref}">{w}</span>'
    linked = f'A missed {mn("rec:appt", "appointment")} keeps the deposit; the {mn("role:desk", "front desk")} sees it on {mn("page:today", "Today")}'
    new = f'A {mn("new:Receptionist", "Receptionist")} answers the phone'
    note = (f'<div class="k-lintnote k-lintnote--advisory k-lintnote--new" role="note" contenteditable="false">{I("plus")}<div class="k-lintnote__text">{sr("Advice: ")}“Receptionist” isn’t in the app yet</div>'
            f'<button type="button" class="k-iconbtn k-iconbtn--xs k-lintnote__act" aria-label="{ASK}" data-tip="{ASK}">{I("chat-circle")}</button></div>')
    add = f'<div><div data-brief-lines>{piece(ONE)}</div><button type="button" class="k-briefadd is-hover">{I("plus", "k-i--sm")}<span>Add a detail</span></button></div>'
    editing = rows_grid(('Writing', piece(linked, extra_cls=' is-focus')), ('Empty', piece('', extra_cls=' is-focus')), ('Read', piece(new, fresh=True, after=note)), ('Add', add))
    body = f'''    <div data-view="technical" style="{COL}">
    {grp('Try it', demo)}
    {grp('States', states)}
    {grp('Write in it: click a sentence, ↵ for a new one, @ to mention', editing)}
    </div>'''
    script = JS_CORE + JS_PIECE + r'''document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-piece-demo]'); if (!d) return; var p = $('.k-briefpiece', d);
  if (e.target.closest('[data-play]')) play(p, p.dataset.final);
  if (e.target.closest('[data-reset]')) reset(p);
});'''
    return spec('<!-- @dsCard group="Brief" height=HPIECE width=1200 subtitle="Raw, asking, writing, written · write in place, @ mentions" -->', body, script)

# ====================================================================== 2. BriefSection
def section_preview():
    fr = lambda inner, w='': f'<div class="k-spec__panel" style="padding-top:0;padding-bottom:0{w}">{inner}</div>'
    rules = list_([t for t, _ in RULES[:3]], 'Rule', fresh_i=1) + raw(Q)
    screens = raw(firing=True, label='Screen') + lint('advisory', ADV)
    body = f'''    <div data-view="simple" style="{COL}">
    {grp('Simple', fr(section(SEC['rules'], 'Rules', rules, bare=True) + section(SEC['screens'], 'Screens', screens, live=True, flag='advisory')))}
    <div data-view="technical">{grp('Technical', fr(section(SEC['rules'], 'Rules', list_([t for t, _ in RULES[:3]], 'Rule', [k for _, k in RULES[:3]]), bare=True)))}</div>
    {grp('Narrow', fr(section(SEC['notif'], 'Notifications', list_(NOTIFS[:2], 'Notification'), bare=True), ';width:560px;max-width:100%'))}
    </div>'''
    return spec('<!-- @dsCard group="Brief" height=HSECTION width=1000 subtitle="Label column and content · partial, live, flagged, narrow" -->', body, JS_CORE + JS_PIECE, stack=True)

# ====================================================================== 3. RoleChip
def rolechip_preview():
    one = lambda extra, r=ROLES[0]: role_chip(r, extra)
    simple = f'<div class="k-spec__panel" data-demo-roles><div style="display:flex;flex-direction:column;gap:16px">{chips(ROLES, hide_last=True)}{PLAY}</div></div>'
    body = f'''    <div data-view="simple" style="{COL}">
    {grp('Simple', simple)}
    <div data-view="technical">{grp('Technical', '<div class="k-spec__panel">' + chips(ROLES) + '</div>')}</div>
    {grp('States', cells(('Hover', one(' is-hover')), ('Focus', one(' is-focus')), ('New', one(' is-fresh')), ('Long name', role_chip(LONG_ROLE)), w=164))}
    </div>'''
    script = JS_CORE + r'''document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-demo-roles]'); if (!d) return; var c = $('.k-rolechip[data-last]', d);
  if (e.target.closest('[data-play]') && c.hidden) { c.hidden = false; enter(c); fresh(c); }
  if (e.target.closest('[data-reset]')) c.hidden = true;
});'''
    body = body.replace('class="k-rolechip" hidden', 'class="k-rolechip" data-last hidden')
    return spec('<!-- @dsCard group="Brief" height=HROLE width=1000 subtitle="A role and what they do · Technical adds key and landing screen" -->', body, script, stack=True)

# ====================================================================== 4. RecordCard
def recordcard_preview():
    one = lambda extra, r=RECORDS[1]: record_card(r, extra)
    rs = [RECORDS[0], RECORDS[1], RECORDS[2], LONG_RECORD, RECORDS[3]]
    simple = f'<div class="k-spec__panel" data-demo-records><div style="display:flex;flex-direction:column;gap:16px">{record_cards(rs, hide_last=True)}{PLAY}</div></div>'
    body = f'''    <div data-view="simple" style="{COL}">
    {grp('Simple', simple)}
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start">
      <div data-view="technical">{grp('Technical', '<div class="k-spec__panel">' + record_cards([RECORDS[1]]) + '</div>')}</div>
      {grp('States', rows_grid(('Hover', one(' is-hover')), ('Focus', one(' is-focus')), ('New', one(' is-fresh'))))}
    </div></div>'''
    script = JS_CORE + r'''document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-demo-records]'); if (!d) return; var c = $('.k-recordcard[data-last]', d);
  if (e.target.closest('[data-play]') && c.hidden) { c.hidden = false; enter(c); fresh(c); }
  if (e.target.closest('[data-reset]')) c.hidden = true;
});'''
    body = body.replace('class="k-recordcard" hidden', 'class="k-recordcard" data-last hidden')
    return spec('<!-- @dsCard group="Brief" height=HRECORD width=1000 subtitle="A thing the app keeps · Technical lists its details" -->', body, script, stack=True)

# ====================================================================== 5. Lifecycle
def lifecycle_preview():
    simple = f'<div class="k-spec__panel" data-demo-lifecycle><div style="display:flex;flex-direction:column;gap:16px">{buttons(("play", "Play"))}{lc(LC_APPT)}{lc(LC_INV)}</div></div>'
    body = f'''    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start">
    <div data-view="simple">{grp('Simple', simple)}</div>
    <div data-view="technical">{grp('Technical', '<div class="k-spec__panel">' + lc(LC_APPT) + '</div>')}</div>
    </div>'''
    script = JS_CORE + r'''/* Studio draws it: the states arrive in reading order, the newest carries the tint */
document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-demo-lifecycle]'); if (!d || !e.target.closest('[data-play]')) return;
  var els = $$('.k-lifecycle__step, .k-lifecycle__branch > .k-lifecycle__state', d);
  els.forEach(function (el, n) { el.style.setProperty('--k-i', n); el.classList.remove('is-entering'); void el.offsetWidth; enter(el); });
  fresh(els[els.length - 1]);
});'''
    return spec('<!-- @dsCard group="Brief" height=HLIFE width=1000 subtitle="States joined by arrows · final states filled · branches" -->', body, script, stack=True)

# ====================================================================== 6. Coverage
def coverage_preview():
    demo = f'<div class="k-spec__panel" data-view="simple" data-demo-cov><div class="k-spec__row" style="justify-content:space-between">{PLAY}{coverage(S62)}</div></div>'
    cellc = lambda t, x: f'<div class="k-spec__cell">{L(t)}{x}</div>'
    states = (f'<div class="k-spec__panel" data-view="simple" data-static><div class="k-spec__row k-spec__row--top" style="gap:16px 32px">'
              f'{cellc("Rest", coverage(S62, pop=False))}{cellc("Past 85%", coverage(PANEL, pop=False))}{cellc("Hover", coverage(PANEL, extra=" is-hover", pop=False))}'
              f'{cellc("Focus", coverage(PANEL, extra=" is-focus", pop=False))}</div></div>')
    opened = lambda view, sc, w: f'<div class="k-spec__panel" data-view="{view}" data-static style="width:{w}px;height:384px;display:flex;justify-content:flex-end;align-items:flex-start;padding:12px">{coverage(sc, open_=True)}</div>'
    body = f'''    <div style="{COL}">
    {grp('Try it', demo)}
    {grp('States', states)}
    <div class="k-spec__row k-spec__row--top" style="gap:24px">
      {grp('Open', opened('simple', S62, 264))}
      {grp('Technical', opened('technical', PANEL, 328))}
    </div></div>'''
    script = JS_CORE + JS_COVERAGE + r'''var STEPS = [{ screens: 100 }, { reports: 100, demo: 100 }, { design: 100 }];
var BASE = { purpose: 100, roles: 100, records: 100, lifecycles: 83, rules: 100, screens: 0, notifications: 100, reports: 0, design: 0, demo: 0 };
document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-demo-cov]'); if (!d) return; var c = $('.k-coverage', d), b = $('[data-play]', d);
  if (e.target.closest('[data-reset]')) { d._step = 0; setCoverage(c, BASE); b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); return; }
  if (!e.target.closest('[data-play]') || b.getAttribute('aria-disabled')) return;
  d._step = d._step || 0; var sc = covScores(c); Object.assign(sc, STEPS[d._step++]); setCoverage(c, sc);
  if (d._step >= STEPS.length) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', 'All covered'); }
});'''
    return spec('<!-- @dsCard group="Brief" height=HCOV width=1000 subtitle="A number and a bar · the ten parts behind a click" -->', body, script, stack=True)

# ====================================================================== 7. LintNote
def lintnote_preview():
    visit = lifecycle('Visit', [('Booked', 'BOOKED', 0), ('Checked in', 'CHECKED_IN', 0), ('Seen', 'SEEN', 1)], [('Booked', [('Cancelled', 'CANCELLED'), ('Missed', 'MISSED')])], [])
    sec = section(SEC['move'], 'How things move', visit + '<div data-lint-slot>' + lint('blocking', BLOCK) + '</div>', flag='blocking', bare=True)
    approve = (f'<button type="button" class="k-btn k-btn--primary" data-approve aria-disabled="true" data-tip="{APPROVE_TIP}"><span class="k-btn__label">Approve the brief{kb("⌘", "↵")}</span></button>'
               '<button type="button" class="k-btn k-btn--ghost k-btn--sm" data-lint-reset><span class="k-btn__label">Reset</span></button>')
    demo = f'<div class="k-spec__panel" style="padding-top:0" data-view="technical" data-lint-demo>{sec}<div class="k-spec__row">{approve}</div></div>'
    var = lambda lvl, t: f'<div class="k-spec__panel" data-view="simple">{lint(lvl, t)}</div>'
    body = f'''    <div style="{COL}">
    {grp('Try it', demo)}
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:start">
      {grp('Blocking', var('blocking', BLOCK))}
      {grp('Advisory', var('advisory', ADV))}
    </div></div>'''
    script = JS_CORE + r'''function swapText(el, text) {
  if (RM) { el.textContent = text; return; }
  el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease', fill: 'forwards' }).finished.then(function () {
    el.textContent = text; el.getAnimations().forEach(function (a) { a.cancel(); });
    el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease' });
  });
}
function gateSet(d, ok) {
  var a = $('[data-approve]', d);
  if (ok) { a.removeAttribute('aria-disabled'); a.removeAttribute('data-tip'); }
  else { a.setAttribute('aria-disabled', 'true'); a.setAttribute('data-tip', ''' + json.dumps(APPROVE_TIP) + r'''); }
}
function flag(d, on) { var f = $('.k-briefsection__flag--blocking', d); if (f) f.style.display = on ? '' : 'none'; }
document.addEventListener('click', async function (e) {
  var d = e.target.closest('[data-lint-demo]'); if (!d) return;
  var slot = $('[data-lint-slot]', d), ask = e.target.closest('[data-lint-ask]');
  if (ask && slot.contains(ask) && !ask.getAttribute('aria-disabled')) {
    ask.setAttribute('aria-disabled', 'true'); ask.dataset.tip = 'Asked in the conversation'; Kiln.swap(ask, Kiln.icon('check', 'k-i--sm') + 'Asked');
    await wait(1600);
    var note = $('.k-lintnote', slot); if (!note) return;
    note.setAttribute('data-leaving', ''); await wait(RM ? 0 : 180); note.remove(); flag(d, false); gateSet(d, true);
  }
  if (e.target.closest('[data-lint-reset]') && !$('.k-lintnote', slot)) {
    slot.innerHTML = ''' + json.dumps(lint('blocking', BLOCK, entering=True)) + r'''; flag(d, true); gateSet(d, false);
    enter($('.k-lintnote', slot));
  }
});'''
    return spec('<!-- @dsCard group="Brief" height=HLINT width=1000 subtitle="Blocking or advisory, under its section · blocking switches Approve off" -->', body, script, stack=True)

# ====================================================================== 8. BriefPanel
def panel_preview():
    body = f'''    <div data-view="simple" data-demo-panel style="display:flex;flex-direction:column;gap:12px">
      <div class="k-spec__row">{seg()}{PLAY}</div>
      {brief_panel(height=720)}
    </div>'''
    script = JS_CORE + JS_PIECE + JS_COVERAGE + JS_VIEW + r'''var PERSONAS_HTML = ''' + json.dumps(persona_tiles()) + r''';
var RAW_HTML = ''' + json.dumps(raw(label='Example data')) + r''';
function withDemo(c, on) { var o = covScores(c); o.demo = on ? 100 : 0; return o; }
/* the last open part is asked about, fires, then the tiles arrive one after another and coverage ticks */
async function fill(d) {
  if (d._done || d._busy) return; d._busy = true;
  var f = $('[data-fill]', d), c = $('.k-coverage', d), p = $('.k-briefpiece', f), sec = f.closest('.k-briefsection'), body = $('.k-briefpanel__body', d);
  body.scrollBy({ top: sec.getBoundingClientRect().top - body.getBoundingClientRect().top - 120, behavior: RM ? 'auto' : 'smooth' });
  p.dataset.ask = 'now'; await wait(700);
  p.dataset.state = 'firing'; sec.setAttribute('data-live', '');
  await wait(RM ? 500 : 760); await fadeRaw(p);
  f.innerHTML = PERSONAS_HTML;
  $$('.k-briefsection__tile', f).forEach(function (t) { enter(t); fresh(t); });
  sec.removeAttribute('data-live'); setCoverage(c, withDemo(c, true));
  d._done = true; d._busy = false;
}
document.addEventListener('click', function (e) {
  var d = e.target.closest('[data-demo-panel]'); if (!d) return;
  if (e.target.closest('[data-reset]')) { if (d._busy) return; d._done = false; $('[data-fill]', d).innerHTML = RAW_HTML; setCoverage($('.k-coverage', d), withDemo($('.k-coverage', d), false)); return; }
  if (e.target.closest('[data-play]') || e.target.closest('[data-fill] .k-briefpiece__ask')) fill(d);
});'''
    return spec('<!-- @dsCard group="Brief" height=HPANEL width=1000 subtitle="The whole brief at real size · Harbour Clinics" -->', body, script, stack=True)

READMES = {}

READMES['BriefPanel'] = r'''
# BriefPanel

The brief panel is the right-hand side of the workspace while Studio interviews someone: the brief fills in live as they answer, and they can click any piece to change it.

## Anatomy
- **Header** (`topbar-height`, a `line` hairline under it): the version in `text-muted` on the left, Coverage on the right. The word "Brief" is a hidden `h2`, because the top bar's Brief tab already says it.
- **Intro:** the project name in `display` (32/38) and its one line as a lede (16/24, `text-muted`). Both are pieces you can click. 760px wide at most.
- **Sections:** ten BriefSections in this order: Who uses it, What it keeps, How things move, Rules, Screens, Notifications, Reports, Look, Example data, Open questions. 920px wide at most.
- **Surface:** `surface`, a 1px `line` edge, `radius-2xl`. The body scrolls; the header stays. Padding is `space-10` above and `space-12` at the sides; under 640px of panel width it drops to `space-6` / `space-5`, and under 560px of section width each label sits above its content.

## States
- **Drafting:** pieces raw, asking, writing and written as the interview goes (see BriefPiece). Coverage ticks as each one lands.
- **Lint:** a LintNote sits under the content it concerns; the section label carries the same glyph.
- **Approved:** the header reads "Version 2 · approved". Every piece stays editable; a change makes a new version.
- **Empty and rebuilding:** keep the last good brief on screen. Raw pieces are the empty state; there are no skeletons.

## Motion
- The panel never animates in.
- **Orchestration** per answer: the piece fires (ember edge), the slot fades out over `dur-exit`, the content enters (`dur-base`, 4px rise), the tint fades over `dur-highlight`, Coverage ticks. Tiles arrive **staggered** `dur-stream` apart.
- **Crossfade** with a 2px blur over 200ms between Simple and Technical. The header never moves.

## Simple vs Technical
Same sections, same order. Technical adds keys, types, kinds, moves and hex values.

## Accessibility
- The project name is the `h1`, the hidden "Brief" the `h2`, section labels `h3`s.
- Every piece is a real button named "Edit rule: …". Coverage opens on Enter or Space and closes on Esc.
- New content is announced once with `aria-live="polite"` on the section content.

## Writing
The brief is the content: no helper lines, no instructions. Sentence case. Pieces are short strings without a full stop. Nothing says "AI".

## Markup
```html
<div class="k-briefpanel">
  <header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 2</span><!-- Coverage --></header>
  <div class="k-briefpanel__body">
    <div class="k-briefpanel__intro"><h1 class="k-briefpanel__name"><!-- BriefPiece --></h1><div class="k-briefpanel__lede"><!-- BriefPiece --></div></div>
    <!-- BriefSection × 10 -->
  </div>
</div>
```
'''

READMES['BriefSection'] = r'''
# BriefSection

A brief section is one row of the brief: a label on the left and the pieces that answer it on the right, with a hairline between sections.

## Anatomy
- **Label column:** 168px, then `space-6`. A 16px icon in `text-muted` and the label at 14/20, weight 500, `text-secondary`. Long labels wrap.
- **Content column:** `space-5` above and below, `space-3` between its parts (pieces, then a lint note).
- **Hairline:** 1px `line` on top of every section.
- **Contents:**
  - Who uses it: RoleChips. What it keeps: RecordCards. How things move: Lifecycles.
  - Rules, Notifications, Open questions: BriefPieces with a 4px bullet (`k-briefsection__list`).
  - Screens, Reports, Example data: tiles, a title and one line (`k-briefsection__tiles`). The line is cut with an ellipsis and its full text goes in `data-tip`.
  - Look: a direction piece, three swatches, one line of facts.
- **Icons:** `users`, `archive`, `flow-arrow`, `scales`, `app-window`, `bell-simple`, `chart-bar`, `palette`, `table`, `question`.

## States
- **Complete:** pieces at rest. **Partial:** a raw BriefPiece takes the place of what is missing.
- **Live** (`data-live`): an ember `k-live` dot after the label while Studio writes here. The firing piece shows only its ember edge, so there is one dot, not two.
- **Flagged:** a 14px glyph after the label when a LintNote sits inside: `warning-octagon` in `danger`, or `warning` in `warning`, with a hidden word for screen readers.
- **Tiles:** hover `surface-hover` and a `line-strong` edge; pressed 0.985; focus the 2px `focus` ring; new the `ember-soft` tint.
- **Narrow:** below 560px of section width (a container query) the label sits above the content.

## Motion
Tiles enter **staggered** (`dur-stream`, `dur-base`, 4px rise). The live dot and flag appear with no animation.

## Simple vs Technical
Technical adds the rule kind in mono, the screen kind under each tile and the hex beside each swatch. Layout does not change.

## Accessibility
The label is an `h3`. Flag glyphs carry text for screen readers. Tiles and pieces are buttons.

## Writing
Labels name the thing in everyday words: "Who uses it", "What it keeps", "How things move". No description lines.

## Markup
```html
<section class="k-briefsection" data-live>
  <div class="k-briefsection__row">
    <h3 class="k-briefsection__label"><svg class="k-i">…</svg><span>Rules</span><span class="k-live k-briefsection__live"></span></h3>
    <div class="k-briefsection__content"><ul class="k-briefsection__list">…</ul></div>
  </div>
</section>
```
'''

READMES['BriefPiece'] = r'''
# BriefPiece

A brief piece is one editable part of the brief, through its whole life: not discussed yet, asked, written, then changed in place.

## The life of a piece
1. **Raw:** a dashed `line-strong` box (`radius-lg`, 36px) with what is missing in `text-muted`: "Not discussed yet", or the question itself. The next action is a 24px icon button on the right (`chat-circle`, tooltip "Ask me about it"). No other words.
2. **Asking:** the edge goes to `line-control`, the text to `text-secondary`, and the icon button looks pressed (`surface-active`, `ink`).
3. **Writing:** the edge turns solid `ember`, the text goes to `text` and the button goes. The section's live dot says the rest; screen readers hear "Writing".
4. **Written:** the slot fades out (`dur-exit`), the content enters (`dur-base`, 4px rise) on an `ember-soft` tint that fades over `dur-highlight`.
5. **Rest:** plain content. Hover fills `surface-hover` and shows a pencil.

## Writing in place
A brief is a document, not a form. A written piece is text: click anywhere in it and the caret lands there. There is no editor, no Save and no Cancel. The runtime is `Kiln.write(doc, { things, make, leave })`.
- **Type:** prose at 400 in `text-secondary`; the people, pages and records it names in `ink` at 600 (Mention). Section headings 600 13/20 in `text`, notes under a sentence 13/20 in `text-secondary`, Technical rows in mono with the key quieter than the value, the Add row and the placeholder in `text-subtle`.
- **Hover** lays a quiet ground, `surface-hover`. **The sentence you write in** keeps that ground and comes up to `text`; while you write, the others don't react to the pointer. No pencil, no ring around the words.
- **↵** starts a new sentence below, splitting at the caret. **⌫** at the start joins a sentence to the one above, and an empty one goes. **↑ ↓** cross between sentences, keeping the caret's column. **Esc** leaves. **⌘Z** undoes typing, and also a join, a split or a removal until you type again. Paste keeps words only; each pasted line becomes a sentence.
- **@** names a person, page or record (see Mention). Words Studio knows are linked for you when you leave the sentence: their hairline fades in.
- **New:** an empty sentence shows its placeholder, "Write a detail, or @ to mention", in `text-subtle`. An emptied sentence goes when you leave it. The name and the one line hold one line each (`data-single`): ↵ moves on, and an emptied name comes back.
- **Leaving a changed sentence** hands it to Studio. Your own words get no tint and no flourish: what Studio did is the feedback. Words it linked come in hot and cool to ink, what it changed on the map fires and cools, anything it can't settle becomes a LintNote under it, and Cinder nods only when one of those happened. The `ember-soft` tint is kept for sentences Studio writes.
- **Add a detail:** a quiet row (`k-briefadd`, `text-subtle`) under a section, shown on hover or while you write there, adds a sentence at its end.

## Motion
- **Crossfade** of the slot's edge and text colour over `dur-base`; the icon button fades out over `dur-exit`.
- **Press feedback** at 0.985.
- The tint is an overlay whose opacity alone changes, so nothing reflows. Only the piece being made animates.
- Reduced motion: no rise; the fades and the tint stay.

## Simple vs Technical
The same, except a rule shows its kind in mono after the words (not editable).

## Accessibility
A written piece is a `textbox` (`contenteditable`, `aria-multiline`) labelled by its section. While @ is open the textbox has `aria-expanded`, `aria-controls` and `aria-activedescendant` on the menu's options. The icon button has an `aria-label`. Announce what Studio writes once, in a polite live region outside the editable text.

## Writing
The raw slot says "Not discussed yet" or the question. Nothing else. Written words are the person's own; Studio never rewrites them without asking.

## Markup
```html
<div class="k-briefpiece" data-state="raw" data-ask="next" data-label="Rule">
  <div class="k-briefpiece__raw"><span class="k-briefpiece__what">Not discussed yet</span>
    <button type="button" class="k-iconbtn k-iconbtn--xs k-briefpiece__ask" aria-label="Ask me about it" data-tip="Ask me about it"><svg class="k-i">…</svg></button>
    <span class="k-briefpiece__writing k-sr">Writing</span></div>
</div>
<div class="k-briefpiece" data-state="written" data-label="Rule">
  <p class="k-briefpiece__text" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Rules" data-placeholder="Write a detail, or @ to mention">
    <span class="k-mention" contenteditable="false" data-ref="role:patient">Patients</span> get a reminder the day before</p>
</div>
<div data-brief-lines>…pieces…</div><button type="button" class="k-briefadd"><svg class="k-i k-i--sm">…</svg><span>Add a detail</span></button>
<!-- data-state: raw | firing | written | editing; data-ask: next | now -->
```
'''

READMES['RoleChip'] = r'''
# RoleChip

A role chip shows one kind of person who uses the app and what they do there, in one short line.

## Anatomy
- A `surface-sunken` chip, 1px `line` edge, `radius-lg`, padding 8px 12px.
- **Name** at weight 500 in `ink`; wraps to two lines at most.
- **What they do** at 13/18 in `text-muted`, one line. If it is cut, the full text goes in `data-tip`.
- Chips sit in a grid (`k-briefsection__chips`, columns of at least 148px, `space-2` apart). A chip is a button that opens the role.

## States
Rest; hover (`surface-hover`, `line-strong` edge); pressed (0.985, `dur-press`); focus (2px `focus` ring, 2px offset); new (`ember-soft` tint fading over `dur-highlight`).

## Motion
A new chip enters with a 4px rise over `dur-base`, **staggered** `dur-stream` apart, the tint fading behind it. Reduced motion: fades only.

## Simple vs Technical
Technical adds one mono line: the key and the screen they land on (`frontDesk · today`). The name line never changes, so chips keep their rhythm.

## Accessibility
A native `<button>`; its name is its text. The grid is a list.

## Writing
Name the role as the business does. The line starts with a verb, has no full stop, and fits in about 20 characters: "Books and checks in", "Treats patients".

## Markup
```html
<button type="button" class="k-rolechip">
  <span class="k-rolechip__name">Front desk</span>
  <span class="k-rolechip__does">Books and checks in</span>
  <span class="k-rolechip__meta">frontDesk · today</span>
</button>
```
'''

READMES['RecordCard'] = r'''
# RecordCard

A record card shows one kind of thing the app keeps: how many details it holds in Simple, every detail with its type in Technical.

## Anatomy
- A card with a 1px `line` edge, `radius-lg`, padding 8px 12px. The whole card is the button (a stretched button in its header).
- **Name** at weight 500 in `ink`, two lines at most.
- **Count:** "7 details" at 13/18 in `text-muted`, the number in `k-num`. When people see only their own, a `lock-simple` glyph follows, with the rule in its tooltip ("Each patient sees their own").
- **Technical rows** (12/20 mono): key, type, required check. A relation shows its target (`→ patients`), an enum its option count (`enum · 5`). A cut key carries its full name in `data-tip`.

## States
Rest; hover (`surface-hover`, `line-strong` edge); pressed (0.985); focus (2px `focus` ring around the card); new (`ember-soft` tint).

## Layout
`k-recordcards` is a grid: columns of at least 148px in Simple, 320px in Technical, where cards keep their own height.

## Motion
Cards enter with a 4px rise over `dur-base`, **staggered** `dur-stream` apart. Reduced motion: fades only.

## Simple vs Technical
Simple: name and count. Technical adds the table name in mono, the rows under a hairline, and the required check.

## Accessibility
The header is a `<button>`; the rows are a list labelled "Details". The lock and the check carry hidden words.

## Writing
Names are plural and plain (Patients, Appointments). Counts use real units. Keys are snake_case in mono.

## Markup
```html
<article class="k-recordcard">
  <button type="button" class="k-recordcard__head"><span class="k-recordcard__name">Patients</span><span class="k-recordcard__key">patients</span></button>
  <p class="k-recordcard__sub"><span><span class="k-num">7</span> details</span><span class="k-recordcard__own" data-tip="Each patient sees their own">…</span></p>
  <ul class="k-recordcard__fields"><li class="k-recordcard__field"><span class="k-recordcard__fkey">clinic_id</span><span class="k-recordcard__ftype k-recordcard__ftype--rel">→ clinics</span><span class="k-recordcard__req">…</span></li></ul>
</article>
```
'''

READMES['Lifecycle'] = r'''
# Lifecycle

A lifecycle shows how one kind of thing moves, such as an appointment going from Booked to Checked in to Seen, as small boxes joined by arrows.

## Anatomy
- **States:** outlined boxes (28px, `radius-md`, 1px `line-strong` edge), each followed by a 14px `text-subtle` arrow. A long label is cut with an ellipsis.
- **Final states** are filled with `surface-active` and carry a hidden "(final)".
- **Branches:** a row under the flow: `arrow-bend-down-right`, "From Booked", then the states it can go to.
- **Title:** the record's name at 13/18, when a section holds more than one lifecycle.
- **Moves** (Technical): under a hairline, one row per move: key in mono, path, who, and an optional guard line ("Needs a treatment note").

## Wrapping
The flow wraps like text; each arrow stays with the state before it. Below 400px of its own width the three parts of a move stack.

## States
Rest; new (the `ember-soft` tint on a state). States are not buttons: people change a lifecycle by telling Studio.

## Motion
When Studio draws a lifecycle the states enter **staggered** (`dur-stream`, `dur-base`, 4px rise) in reading order. Reduced motion: fades only.

## Simple vs Technical
Simple: labels only. Technical adds each state's key in mono and the moves.

## Accessibility
The flow is an ordered list labelled "States"; moves are a list. Final is said in words, not only by the fill.

## Writing
State labels are short, in the business's words. Move keys are snake_case verbs. Guards are fragments, no full stop.

## Markup
```html
<div class="k-lifecycle">
  <ol class="k-lifecycle__flow"><li class="k-lifecycle__step"><span class="k-lifecycle__state"><span class="k-lifecycle__label">Booked</span></span><svg class="k-i k-i--sm k-lifecycle__arrow">…</svg></li>…</ol>
  <div class="k-lifecycle__branch"><svg class="k-i k-i--sm">…</svg><span>From Booked</span><span class="k-lifecycle__state k-lifecycle__state--final">…</span></div>
</div>
```
'''

READMES['Coverage'] = r'''
# Coverage

Coverage tells the person how much of the brief Studio can plan from: a number and a bar, with the ten parts one click away.

## Anatomy
- **Trigger** (a 28px ghost button in the panel header): the number (13/18, weight 500, `ink`, `k-num`) and a 120×4 bar. Its tooltip says "Ready to plan at 85%".
- **Bar:** a `surface-active` track with an `ink` fill. The 85% mark is a 2px notch in `canvas` cut through the bar.
- **Popover** (`surface-raised`, `radius-xl`, `shadow-overlay`, 240px wide, 304px in Technical): "Covered" and "5 of 10", then one row per part: a glyph, its name in Simple words, its percent.
- **Glyphs:** `check` in `ink` (complete), `circle-half` (part), `circle-dashed` (nothing yet). Never colour alone.

## States
Trigger: rest; hover (`surface-hover`); pressed (0.97); focus (2px `focus` ring); open (`surface-active`).

## Motion
- The number **ticks** (ease-out count over `dur-enter`); the bar fills with `transform: scaleX()` over `dur-enter`, `ease-out`. Both start as the piece lands.
- The popover grows from its top-right corner: opacity and scale from 0.97, `dur-base` in, `dur-exit` out.
- Nothing animates on first paint. Reduced motion: the number and bar jump; the popover fades.

## Simple vs Technical
Technical adds each part's key in mono. The numbers are the same.

## Accessibility
The trigger is a button with `aria-expanded`; it reads "90% covered". The bar is `aria-hidden`. Esc or a click outside closes the popover and returns focus.

## Writing
Numbers only. Percent signs belong to the number.

## Markup
```html
<div class="k-coverage">
  <button type="button" class="k-coverage__trigger" aria-expanded="false" aria-haspopup="true" data-tip="Ready to plan at 85%">
    <b class="k-coverage__num k-num">90%</b><span class="k-sr"> covered</span>
    <span class="k-coverage__meter" aria-hidden="true" style="--k-v:.9"><span class="k-coverage__track"><i class="k-coverage__fill"></i></span><i class="k-coverage__mark"></i></span>
  </button>
  <div class="k-coverage__pop"><!-- li.k-coverage__row[data-level="full|part|none"] --></div>
</div>
```
'''

READMES['LintNote'] = r'''
# LintNote

A lint note is one sentence under the section it concerns: blocking when the plan can't be made from the brief as it is, advisory when something is probably missing.

## Variants
- **Blocking:** a `warning-octagon` in `danger` and the sentence in `text` on `danger-soft` (`radius-lg`, 36px), with "Ask me about it" (small secondary) on the right. Screen readers hear "Blocks planning:" first.
- **Advisory:** a `warning` in `warning` and the sentence in `text-muted`, no ground, with a 24px `chat-circle` icon button (tooltip "Ask me about it").
- The action asks the person in the conversation. Afterwards it reads "Asked" with a check, is `aria-disabled` and its tooltip says "Asked in the conversation". The note stays until the brief changes.

## The pairing with Approve the brief
Any blocking note switches "Approve the brief" off. The button uses `aria-disabled="true"` and the tooltip "Fix what blocks planning first". When the last blocking note goes, the button wakes up. Advisory notes never disable anything.

## Motion
A new note enters with a 4px rise over `dur-enter`. A resolved note fades over `dur-exit`. The section's flag glyph appears and goes with no animation.

## Simple vs Technical
The same sentence in both.

## Accessibility
`role="note"`. Blocking notes start with a hidden "Blocks planning:", advisory with "Advice:". The icon button has an `aria-label`.

## Writing
One sentence, in the business's words, without a full stop: "The app doesn't keep visits". No blame, no "Error". Details go to the conversation, not the note.

## Markup
```html
<div class="k-lintnote k-lintnote--blocking" role="note">
  <svg class="k-i">…</svg>
  <div class="k-lintnote__text"><span class="k-sr">Blocks planning: </span>The app doesn't keep visits</div>
  <button type="button" class="k-btn k-btn--secondary k-btn--sm k-lintnote__act"><span class="k-btn__label">Ask me about it</span></button>
</div>
```
'''

if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    hp = os.path.join(here, 'brief_heights.json')
    H = json.load(open(hp)) if os.path.exists(hp) else {}
    previews = dict(BriefPanel=panel_preview(), BriefSection=section_preview(), BriefPiece=piece_preview(), RoleChip=rolechip_preview(),
                    RecordCard=recordcard_preview(), Lifecycle=lifecycle_preview(), Coverage=coverage_preview(), LintNote=lintnote_preview())
    keys = dict(BriefPanel='HPANEL', BriefSection='HSECTION', BriefPiece='HPIECE', RoleChip='HROLE', RecordCard='HRECORD', Lifecycle='HLIFE', Coverage='HCOV', LintNote='HLINT')
    for name, pv in previews.items():
        write(name, pv.replace(keys[name], str(H.get(name, 1000))), READMES[name])
    print('wrote', ', '.join(previews))
