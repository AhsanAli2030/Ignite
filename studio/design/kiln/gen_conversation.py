import os, re, json
ROOT = os.path.join(os.path.dirname(__file__), 'project', 'components')

def I(name, cls=''):
    return f'<svg class="k-i{(" " + cls) if cls else ""}" aria-hidden="true"><use href="#ph-{name}"/></svg>'

def ic(s):
    """[[name]] or [[name|class]] becomes an icon."""
    return re.sub(r'\[\[([a-z0-9-]+)(?:\|([a-z0-9 _-]+))?\]\]', lambda m: I(m.group(1), m.group(2) or ''), s)

def write(comp, preview, readme):
    d = os.path.join(ROOT, comp); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'preview.html'), 'w').write(ic(preview).strip() + '\n')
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

KBD = '<span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span>'
def lab(t): return f'<span class="k-spec__label">{t}</span>'
def n(x): return f'<span class="k-num">{x}</span>'
def btn(label, attr, icon='', kind='secondary'):
    return f'<button class="k-btn k-btn--{kind} k-btn--sm" {attr}><span class="k-btn__label">{("[[" + icon + "|k-i--sm]]") if icon else ""}{label}</span></button>'
def forced(html, cls):
    return re.sub(r'class="([^"]+)"', lambda m: f'class="{m.group(1)} {cls}" tabindex="-1"', html, count=1)

# =====================================================================  StudioMessage
def think(state, task, secs, summary, meta, open_=False):
    return f'''<div class="k-msg__think" data-state="{state}">
          <span class="k-msg__layer k-msg__layer--live"><span class="k-msg__live"><span class="k-msg__dot"><span class="k-live"></span></span><span class="k-msg__task">{task}</span></span></span>
          <span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="{str(open_).lower()}">[[caret-right|k-i--sm]]<span>Thought for <span class="k-num k-msg__secs">{secs}</span></span></button></span>
        </div>
        <div class="k-msg__sum"{' data-open' if open_ else ''}><div class="k-msg__clip"><div class="k-msg__sum-body"><p>{summary}</p><p class="k-msg__meta">{meta}</p></div></div></div>'''

TASK = 'Choosing what goes on the Today page'
SUM = 'Today comes first: the front desk opens it all day.'
META = 'turn 3 · read_brief, read_plan · 4.1s · $0.02'
DONE_TXT = "I've made the Today page: who's in, who's next and who's late."
STREAM_TXT = "I'm starting with Today, because the front desk opens it"
def msgchip(name, path, cls=''):
    return f'<button class="k-msg__chip{(" " + cls) if cls else ""}" data-tip="Open {name}">[[browser|k-i--sm]]<span class="k-msg__page">{name}<span class="k-msg__path">{path}</span></span></button>'
DONE_BTN = '<button class="k-msg__done" aria-expanded="false">[[caret-right|k-i--sm]]<span>Thought for <span class="k-num">4s</span></span></button>'

msg_body = f'''    <div class="k-spec__col">
      {lab('Thinking')}
      <div class="k-msg" data-view="simple">
        {think('live', TASK, '2s', SUM, META)}
      </div>
      {lab('Streaming')}
      <div class="k-msg k-msg--streaming" data-view="simple">
        {think('done', TASK, '2s', SUM, META)}
        <p class="k-msg__text">{STREAM_TXT}<span class="k-msg__caret" aria-hidden="true"></span></p>
      </div>
      {lab('Done')}
      <div class="k-msg-stage">
        <div class="k-msg" data-demo data-view="simple">
          {think('done', TASK, '4s', SUM, META)}
          <p class="k-msg__text">{DONE_TXT}</p>
        </div>
      </div>
      <div class="k-spec__row">{btn('Play', 'data-play', 'play')}</div>
      {lab('Opened · Technical')}
      <div class="k-msg" data-view="technical">
        {think('done', TASK, '4s', SUM, META, True)}
      </div>
      {lab('Their words · Technical')}
      <div class="k-msg k-msg--you" data-view="technical">
        <p class="k-msg__text">Send the reminder a day earlier.</p>
        {msgchip('Appointment reminders', '/appointment-reminders')}
      </div>
      <div class="k-spec__grid" data-view="simple">
        {lab('Hover')}<div class="k-spec__row">{forced(DONE_BTN, 'is-hover')}{msgchip('Today', '/today', 'is-hover')}</div>
        {lab('Focus')}<div class="k-spec__row">{forced(DONE_BTN, 'is-focus')}{msgchip('Today', '/today', 'is-focus')}</div>
      </div>
    </div>'''
msg_script = r'''var TASKS = ['Reading the brief', ''' + json.dumps(TASK) + r'''];
var TEXT = ''' + json.dumps(DONE_TXT) + r''';
document.addEventListener('click', function (e) {
  var d = e.target.closest('.k-msg__done'); if (!d) return;
  var m = d.closest('.k-msg'); if (!m) return;
  var sum = m.querySelector('.k-msg__sum'), open = sum.hasAttribute('data-open');
  if (open) sum.removeAttribute('data-open'); else sum.setAttribute('data-open', '');
  d.setAttribute('aria-expanded', String(!open));
});
document.querySelectorAll('.k-msg[data-demo]').forEach(function (m) {
  var think = m.querySelector('.k-msg__think'), sum = m.querySelector('.k-msg__sum'), text = m.querySelector('.k-msg__text'),
      task = m.querySelector('.k-msg__task'), secs = m.querySelector('.k-msg__secs'), done = m.querySelector('.k-msg__done'),
      play = m.parentNode.nextElementSibling.querySelector('[data-play]'), busy = false;
  function run() {
    if (busy) return; busy = true; play.setAttribute('aria-disabled', 'true');
    sum.removeAttribute('data-open'); done.setAttribute('aria-expanded', 'false');
    text.textContent = ''; m.classList.remove('k-msg--streaming');
    task.textContent = TASKS[0]; think.setAttribute('data-state', 'live');
    setTimeout(function () { task.textContent = TASKS[1]; }, 1000);
    setTimeout(function () {
      var caret = document.createElement('span'); caret.className = 'k-msg__caret'; caret.setAttribute('aria-hidden', 'true'); text.appendChild(caret);
      secs.textContent = '2s'; think.setAttribute('data-state', 'done'); m.classList.add('k-msg--streaming');
      var words = TEXT.split(' '), i = 0;
      (function next() {
        if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = words[i] + (i < words.length - 1 ? ' ' : ''); text.insertBefore(w, caret); i++; setTimeout(next, 46); }
        else { m.classList.remove('k-msg--streaming'); caret.remove(); busy = false; play.removeAttribute('aria-disabled'); }
      })();
    }, 2000);
  }
  play.addEventListener('click', run);
});'''
write('StudioMessage', spec('<!-- @dsCard group="Conversation" height=756 subtitle="Studio\'s words, the task line, the folded thinking, the person\'s message" -->', msg_body, msg_script), '''
# StudioMessage

Studio's words in the conversation: body-lg text set directly on the canvas, with no bubble and no avatar, led by a line that names the task while Studio works. The person's own message sits beside it as a quiet block.

## Anatomy
- **Studio's text** `k-msg__text`: 15/23 in `text`, inset 8px so it lines up with answered questions. `text-wrap: pretty`.
- **Task line** `k-msg__think`: names the work in the person's terms ("Choosing what goes on the Today page"), never "Thinking…". Live, it is a breathing ember dot and one line of `text-secondary`, cut with an ellipsis if it runs long. When the words start it folds to **Thought for 4s**, a `text-muted` disclosure whose caret turns 90 degrees.
- **Summary** `k-msg__sum`: one or two plain sentences behind a 1px `line-strong` rule. Technical adds `k-msg__meta` in mono: turn, tools, time, cost.
- **Their message** `k-msg--you`: `surface`, 1px `line` edge, `radius-xl`, full width, 14/20. It can carry the page it was sent from as `k-msg__chip`: a browser glyph and the page name (`/path` in mono in Technical). The name truncates with an ellipsis; the tooltip ("Open Appointment reminders") holds it whole.

The chip has no "On" prefix: the glyph and its place under the message say it.

## States
- **Thinking:** only the task line (`data-state="live"`).
- **Streaming:** `k-msg--streaming`; each chunk is a `k-msg__w` span; an ember `k-msg__caret` (2×17px) trails the last word and goes when the text ends.
- **Done:** the disclosure and the text; no caret.
- **Opened:** `aria-expanded` on the button, `data-open` on `k-msg__sum`.
- **Disclosure and chip:** hover `surface-hover` with `text` (fine pointers, plus `.is-hover`); pressed 0.97; focus the 2px `focus` ring at 2px (`.is-focus`).

## Motion
- **Chunks** fade in over `dur-base`, `ease-out`, opacity only. Nothing else fades in on first paint.
- **Breathe:** the live dot and the caret, 100% to 25% over `dur-breathe`, only while Studio works.
- **Crossfade:** task line to disclosure over `dur-base` with a 2px blur; the hidden layer is `visibility: hidden`.
- **Layout animation:** the summary opens with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`; the caret turns over the same time.
- Press feedback 0.97 on the disclosure and the chip.
- Reduced motion: dot and caret hold still and lit, the caret does not turn, the summary fades instead of unfolding. Chunks still fade.

## Simple vs Technical
Technical adds the mono meta line in the summary and the page path on the chip. Nothing else changes.

## Accessibility
- The disclosure is a `<button>` with `aria-expanded` and `aria-controls` on the summary (ids are stripped from specimen copies).
- Streaming text sits in an `aria-live="polite"` region with `aria-busy="true"` until it ends, so it is read once.
- The chip is a button; its tooltip says where it goes. The caret is `aria-hidden`.

## Writing
- The task line names the thing being made. No "Thinking…", no "Analysing".
- Studio's words are short: what it made, and one clause of why when the why matters.
- The disclosure reads "Thought for 4s"; the time is a timer (`k-num`).
- The person's words are shown as typed.

## Markup
```html
<div class="k-msg">
  <div class="k-msg__think" data-state="done">
    <span class="k-msg__layer k-msg__layer--live"><span class="k-msg__live"><span class="k-msg__dot"><span class="k-live"></span></span><span class="k-msg__task">Choosing what goes on the Today page</span></span></span>
    <span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false">…caret…<span>Thought for <span class="k-num">4s</span></span></button></span>
  </div>
  <div class="k-msg__sum"><div class="k-msg__clip"><div class="k-msg__sum-body"><p>Today comes first: the front desk opens it all day.</p></div></div></div>
  <p class="k-msg__text">I've made the Today page: who's in, who's next and who's late.</p>
</div>
<div class="k-msg k-msg--you">
  <p class="k-msg__text">Send the reminder a day earlier.</p>
  <button class="k-msg__chip" data-tip="Open Appointment reminders">…browser…<span class="k-msg__page">Appointment reminders<span class="k-msg__path">/appointment-reminders</span></span></button>
</div>
```
''')

# =====================================================================  StepList
GL = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">[[check|k-i--sm]]</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">[[warning-circle|k-i--sm]]</span></span>'
def step(s, label, sub='', detail='', link=None, i=0):
    l = f'<a class="k-step__link" href="#{link}">{label}[[arrow-up-right|k-i--sm]]</a>' if link else label
    return f'<li class="k-step" data-s="{s}" style="--i:{i}">{GL}<span class="k-step__body"><span class="k-step__label">{l}</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub">{sub}</span></span></span><span class="k-step__detail">{detail}</span></span></li>'
def steps(items, attr=''):
    return f'<ol class="k-steps"{attr}>' + ''.join(step(*it, i=k) for k, it in enumerate(items)) + '</ol>'

BUILD = [('done', 'Made the Today page', '', 'put_page today · 4.2s', 'today'),
         ('done', 'Made the Patients page', '', 'put_page patients · 5.8s', 'patients'),
         ('live', 'Making the Appointments page', f'Adding example appointments · {n(18)} of {n(36)}', 'put_page appointments · 3.4s', 'appointments'),
         ('next', 'Make the Invoices page', '', 'put_page invoices'),
         ('next', 'Check that every page works', '', 'run_checks')]
ENDS = [('Stopped', ('stopped', 'Make the Clinics page', '<span class="k-step__word">Stopped</span>', 'put_page clinics · 1.9s')),
        ('Failed', ('failed', 'Make the Reports page', '<span class="k-step__word">Didn\'t finish</span> · appointments have no room', 'run_checks reports · 1 error'))]
DEMO = [('Make the Today page', 'Making the Today page', 'Made the Today page', 'today'),
        ('Make the Patients page', 'Making the Patients page', 'Made the Patients page', 'patients'),
        ('Make the Appointments page', 'Making the Appointments page', 'Made the Appointments page', 'appointments'),
        ('Make the Invoices page', 'Making the Invoices page', 'Made the Invoices page', 'invoices'),
        ('Check that every page works', 'Checking that every page works', 'Checked that every page works', None)]

def stepcol(view, demo=False):
    play = f'<div class="k-spec__row">{btn("Play", "data-play", "play")}</div>' if demo else ''
    return f'''<div class="k-spec__col" data-view="{view}"{' data-run' if demo else ''}>
        {lab(view.capitalize())}
        {steps(BUILD, ' data-demo' if demo else '')}
        {play}
      </div>'''
def endcol(view):
    return f'<div class="k-spec__col" data-view="{view}">{lab("Stopped · Failed")}{steps([it for _, it in ENDS])}</div>'

steps_body = f'''    <div class="k-spec__row k-spec__row--top">
      {stepcol('simple', demo=True)}
      {stepcol('technical')}
    </div>
    <div class="k-spec__row k-spec__row--top">
      {endcol('simple')}
      {endcol('technical')}
    </div>'''
steps_script = r'''var DEMO = ''' + json.dumps([list(d) for d in DEMO]) + r''';
var ARROW = ''' + json.dumps(I('arrow-up-right', 'k-i--sm')) + r''';
document.querySelectorAll('[data-run]').forEach(function (col) {
  var list = col.querySelector('[data-demo]'), play = col.querySelector('[data-play]'), busy = false;
  function setLabel(li, text, link, animate) {
    var l = li.querySelector('.k-step__label');
    function put() { l.innerHTML = link ? '<a class="k-step__link" href="#' + link + '">' + text + ARROW + '</a>' : text; }
    if (!animate) return put();
    l.animate([{ opacity: 1, filter: 'blur(0)' }, { opacity: 0, filter: 'blur(2px)' }], { duration: 100, fill: 'forwards' }).onfinish = function () {
      put(); l.animate([{ opacity: 0, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 120, fill: 'forwards' }).onfinish = function (e) { e.target.cancel(); };
    };
  }
  function state(li, s, i, sub) {
    li.setAttribute('data-s', s);
    var d = DEMO[i], text = s === 'next' ? d[0] : s === 'live' ? d[1] : d[2];
    setLabel(li, text, s === 'next' ? null : d[3], s !== 'next');
    li.querySelector('.k-step__sub').innerHTML = sub || '';
  }
  play.addEventListener('click', function () {
    if (busy) return; busy = true; play.setAttribute('aria-disabled', 'true');
    var items = [].slice.call(list.children);
    list.classList.remove('k-steps--enter');
    items.forEach(function (li, i) { li.querySelector('.k-step__label').getAnimations().forEach(function (a) { a.cancel(); }); state(li, 'next', i); });
    void list.offsetWidth; list.classList.add('k-steps--enter');
    var t = 600;
    items.forEach(function (li, i) {
      setTimeout(function () {
        state(li, 'live', i, i === 2 ? 'Adding example appointments · <span class="k-num">0</span> of <span class="k-num">36</span>' : '');
        if (i === 2) { var k = 0, num = li.querySelector('.k-step__sub .k-num'), iv = setInterval(function () { k += 4; if (k >= 36) { k = 36; clearInterval(iv); } num.textContent = k; }, 80); }
      }, t);
      t += i === 2 ? 1000 : 600;
      setTimeout(function () { state(li, 'done', i); }, t);
    });
    setTimeout(function () { busy = false; play.removeAttribute('aria-disabled'); }, t);
  });
});'''
write('StepList', spec('<!-- @dsCard group="Conversation" height=1164 width=1000 subtitle="Outcome-shaped steps · next, live, done, stopped, failed" -->', steps_body, steps_script, stack=True), '''
# StepList

A short list of the steps Studio takes, worded as outcomes ("Made the Today page"), shown in the conversation while it plans or builds and kept afterwards as the record of what happened.

## Anatomy
- **Row** `k-step`: a 16px icon cell and the text, 6px by 8px of padding, `radius-md`, 2px apart in a `k-steps` list.
- **Label** 14/20: `text-muted` while next, `ink` while live, `text` once done. The wording follows the state (Make, Making, Made) and wraps; it never truncates, because the outcome is the content.
- **Sub-line** `k-step__sub`, 13/18 `text-muted`: what is happening now, as a number when there is one ("Adding example appointments · 18 of 36"), or the state word for stopped and failed.
- **Detail** `k-step__detail`, Technical only, 12/18 mono: the tool and its time (`put_page today · 4.2s`). A planned step shows only the tool; the hollow circle already says "planned".
- **Page link** `k-step__link`: a step that names a page that exists links to it, with a hairline underline and an up-right arrow on hover or focus.

## States
Set with `data-s` on the row.
- **next:** a dashed hollow circle, 1.5px `line-control`.
- **live:** an ember spinner (`k-spinner--heat`) on an `ember-soft` row; the sub-line unfolds.
- **done:** an `ink` check. A finished step is never green: green means passed or live.
- **stopped:** a 10px `text-muted` square and the word "Stopped". What was made before it is kept.
- **failed:** a `danger` warning circle on a `danger-soft` row, "Didn't finish" in `danger`, then the reason in a few words.
- **Link:** hover darkens the underline to `text-muted` and shows the arrow (`.is-hover`); pressed 0.97; focus the 2px `focus` ring.

## Motion
- **Stagger:** arriving steps (`k-steps--enter`) rise 4px and fade in over `dur-enter`, `ease-out`, `dur-stream` apart. Set `--i` on each row.
- **Crossfade:** the five glyphs are stacked in one cell and swap over `dur-base` with a 2px blur; the label swaps the same way. The row ground fades over `dur-base`.
- **Layout animation:** the sub-line opens with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`.
- The spinner turns only while the step is live.
- Reduced motion: steps fade without rising, the sub-line fades without unfolding, the spinner slows.

## Simple vs Technical
Technical adds the mono detail line to every step. Labels, glyphs and sub-lines are the same.

## Accessibility
- An ordered list; the live row has `aria-current="step"`.
- State is never the glyph alone: stopped and failed carry a word, live carries its sub-line. Add a visually hidden "Done:" if a label could be read either way.
- Page links are real anchors with a visible focus ring; the arrow is decoration.

## Writing
- Outcomes, never tool names: "Set up a place to keep patients", not "Create table patients".
- One subject through every state: Make, Making, Made the Today page.
- No trailing full stops. Counters use `k-num` and the middle dot.

## Markup
```html
<ol class="k-steps">
  <li class="k-step" data-s="done" style="--i:0">
    <span class="k-step__icon">…five stacked glyphs…</span>
    <span class="k-step__body">
      <span class="k-step__label"><a class="k-step__link" href="/today">Made the Today page…arrow…</a></span>
      <span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span>
      <span class="k-step__detail">put_page today · 4.2s</span>
    </span>
  </li>
</ol>
```
''')

# =====================================================================  ApprovalCard
def approval(kind, title, meta, yes, no, done_main, done_rest, tech='', danger=False, kbd=True):
    btn_cls = 'k-btn--danger' if danger else 'k-btn--primary'
    t = f'<p class="k-approval__detail">{tech}</p>' if tech else ''
    return f'''<div class="k-approval" data-state="waiting" data-kind="{kind}" role="group">
        <div class="k-approval__full"><div class="k-approval__in">
          <div class="k-approval__head"><h3 class="k-approval__title">{title}</h3><p class="k-approval__meta">{meta}</p>{t}</div>
          <div class="k-approval__acts"><button class="k-btn {btn_cls}" data-approve><span class="k-btn__label">{yes}{(" " + KBD) if kbd else ""}</span></button><button class="k-btn k-btn--secondary" data-keep><span class="k-btn__label">{no}</span></button></div>
        </div></div>
        <div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it">[[check|k-i--sm]]<span><span class="k-answered__a">{done_main}<span class="k-approval__rest"> · {done_rest}</span></span></span></button></div>
      </div>'''

BRIEF = approval('brief', 'The brief is ready to plan', f'{n("88%")} covered · nothing blocking · version {n(2)}', 'Approve the brief', 'Keep refining', 'Brief approved', f'version {n(2)}')
PLAN = approval('plan', 'The plan is ready', f'4 kinds of things · {n(27)} details · {n(6)} screens', 'Approve the plan and build', 'Try another look', 'Plan approved', f'{n(6)} screens',
                tech='spec v3 · 4 tables · 27 columns · $0.84')
RISK = approval('risk', 'Remove the phone number from patients', f'<span class="k-approval__risk">[[warning-octagon|k-i--sm]]Can\'t be undone</span> · {n(412)} numbers · text reminders stop',
                'Remove phone numbers', 'Keep phone numbers', 'Removed the phone number from patients', f'{n(412)} records', danger=True, kbd=False)
def resolved(c): return c.replace('data-state="waiting"', 'data-state="done"')

appr_body = f'''    <div class="k-spec__col">
      {lab('Brief')}
      <div data-view="simple" data-demo>{BRIEF}</div>
      {lab('Plan · Technical')}
      <div data-view="technical" data-demo>{PLAN}</div>
      {lab('Irreversible')}
      <div data-view="simple" data-demo>{RISK}</div>
      {lab('Approved')}
      <div data-view="simple">{resolved(PLAN)}</div>
      <div class="k-spec__row">{btn('Reset', 'data-reset', 'arrow-clockwise', 'ghost')}</div>
    </div>'''
appr_script = r'''document.querySelectorAll('[data-demo] .k-approval').forEach(function (c) {
  var b = c.querySelector('[data-approve]'); b.dataset.label = b.querySelector('.k-btn__label').innerHTML;
});
function approve(c) {
  if (c.dataset.state !== 'waiting') return;
  c.dataset.state = 'approving';
  Kiln.swap(c.querySelector('[data-approve]'), Kiln.icon('check') + (c.dataset.kind === 'risk' ? 'Removed' : 'Approved'));
  setTimeout(function () { c.dataset.state = 'done'; }, 1000);
}
document.addEventListener('click', function (e) {
  var a = e.target.closest('[data-approve]'); if (a && a.closest('[data-demo]')) approve(a.closest('.k-approval'));
  if (e.target.closest('[data-reset]')) e.target.closest('section').querySelectorAll('[data-demo] .k-approval').forEach(function (c) {
    var b = c.querySelector('[data-approve]'); b.querySelector('.k-btn__label').innerHTML = b.dataset.label;
    c.dataset.state = 'waiting'; c.classList.remove('k-approval--in'); void c.offsetWidth; c.classList.add('k-approval--in');
  });
});
document.addEventListener('keydown', function (e) {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { var c = document.querySelector('[data-demo] .k-approval[data-state="waiting"]:not([data-kind="risk"])'); if (c) { e.preventDefault(); approve(c); } }
});'''
write('ApprovalCard', spec('<!-- @dsCard group="Conversation" height=724 subtitle="Approve the brief, the plan, an irreversible change · folds to one line" -->', appr_body, appr_script), '''
# ApprovalCard

A card in the thread that stops Studio until the person decides: approve the brief before it plans, the plan before it builds, or an irreversible change to real data. It is the only thing in the thread with a raised shadow, so it reads as waiting for you.

## Anatomy
- **Title** `heading` 15/22 in `ink`: the situation or the exact change, not a question.
- **Facts** `k-approval__meta` 13/18 `text-muted`: one line, the numbers that decide it ("88% covered · nothing blocking · version 2"). Never a paragraph; if a fact does not change the decision, it is not on the card.
- **Actions** 32px, 8px apart, wrapping in a narrow column: the primary (or danger) and a secondary that keeps things as they are.
- The card: `surface`, 1px `line-strong` edge, `shadow-raised`, `radius-xl`, 16px padding.

## Variants
- **Brief:** Approve the brief (⌘↵) and Keep refining.
- **Plan:** Approve the plan and build (⌘↵) and Try another look.
- **Irreversible** (`data-kind="risk"`): the facts line opens with `k-approval__risk`, a `danger` octagon and "Can't be undone", then the count and the one consequence that matters ("412 numbers · text reminders stop"). The button is `k-btn--danger` with a specific verb. No key shortcut: a chord must never be one slip from deleting data.

## States
Set with `data-state`.
- **waiting:** as above.
- **approving:** the primary swaps to a check and "Approved" with `Kiln.swap` and holds for a beat.
- **done:** the card folds to one `k-answered` line ("Plan approved · 6 screens") that opens what was approved. Ground, edge and shadow fade out. A long line truncates with an ellipsis.
- Buttons take the Button states; the card adds none.

## Motion
- **Card arriving** (`k-approval--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- **Crossfade:** Approve to Approved is `Kiln.swap` (2px blur, `dur-base`).
- **Layout animation:** resolving folds the card (`grid-template-rows` 1fr 0fr to 0fr 1fr) over `dur-enter` while the two layers crossfade over `dur-base`; the hidden layer becomes `visibility: hidden`.
- Reduced motion: the card fades without rising; the fold becomes a fade.

## Simple vs Technical
The words and buttons are the same in both, as the brand book requires of approvals. Technical adds the key hint on the primary and one mono gate line in the machine's terms (`spec v3 · 4 tables · 27 columns · $0.84`). The danger variant never shows a key hint.

## Accessibility
- `role="group"` with `aria-labelledby` on the title. Move focus to the card only if the person is not typing.
- ⌘↵ (Ctrl+↵) approves the waiting card, except the danger variant.
- After approving, announce the line ("Plan approved") in an `aria-live="polite"` region.
- The danger variant has a glyph, the words "Can't be undone" and a named verb, so colour is never the only cue.

## Writing
- The primary keeps its name: "Approve the brief", then "Approved", then "Brief approved".
- Never "Confirm", "OK", "Yes" or "Are you sure?". The danger button is a verb and its object.
- Counts, coverage and versions are counters (`k-num`).

## Markup
```html
<div class="k-approval" data-state="waiting" data-kind="brief" role="group">
  <div class="k-approval__full"><div class="k-approval__in">
    <div class="k-approval__head"><h3 class="k-approval__title">The brief is ready to plan</h3><p class="k-approval__meta">88% covered · nothing blocking · version 2</p></div>
    <div class="k-approval__acts">…Approve the brief (primary, key hint)…Keep refining (secondary)…</div>
  </div></div>
  <div class="k-approval__done"><button class="k-answered k-approval__line">…check…<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version 2</span></span></span></button></div>
</div>
```
''')

# =====================================================================  ChangeCard
def badges():
    return ('<span class="k-change__badge">'
            '<span class="k-change__b" data-for="applying"><span class="k-spinner k-spinner--heat"></span>Applying<span class="k-num k-change__clock">0:12</span></span>'
            '<span class="k-change__b" data-for="applied">[[check|k-i--sm]]Live</span>'
            '<span class="k-change__b" data-for="undone">[[arrow-u-up-left|k-i--sm]]Undone</span>'
            '<span class="k-change__b" data-for="stopped">[[stop|k-i--sm]]Stopped</span>'
            '<span class="k-change__b" data-for="failed">[[warning-circle|k-i--sm]]Didn\'t work</span>'
            '<span class="k-change__b" data-for="data">[[database|k-i--sm]]Needs new data</span></span>')
PG = {'Today': '/today', 'Patients': '/patients', 'Appointments': '/appointments', 'Invoices': '/invoices', 'Appointment reminders': '/appointment-reminders'}
def chip(name, live=False, cls=''):
    g = '<span class="k-live"></span>' if live else '[[browser|k-i--sm]]'   # a page is always the browser glyph (file-text is the brief)
    return f'<button class="k-change__page{(" " + cls) if cls else ""}" data-tip="Open {name}">{g}<span class="k-change__name">{name}<span class="k-change__path">{PG[name]}</span></span></button>'
def chips(names, live=None):
    return '<div class="k-change__pages">' + ''.join(chip(x, live=(x == live)) for x in names) + '</div>'
ACTS = ('<button class="k-btn k-btn--ghost k-btn--sm k-change__compare" data-tip="See the page before and after"><span class="k-btn__label">[[columns|k-i--sm]]Compare</span></button>'
        '<button class="k-btn k-btn--ghost k-btn--sm k-change__undo" data-undo><span class="k-btn__label">[[arrow-u-up-left|k-i--sm]]Undo</span></button>'
        '<button class="k-btn k-btn--ghost k-btn--sm k-change__restore" data-restore data-tip="Put the app back as it was before this change. Later changes stay in the history."><span class="k-btn__label">[[clock-counter-clockwise|k-i--sm]]Restore</span></button>'
        '<button class="k-btn k-btn--secondary k-btn--sm k-change__retry" data-retry><span class="k-btn__label">[[arrow-clockwise|k-i--sm]]Try again</span></button>'
        '<button class="k-btn k-btn--secondary k-btn--sm k-change__plan" data-tip="Opens the plan with your request ready to send"><span class="k-btn__label">Open the plan[[arrow-right|k-i--sm]]</span></button>')
def change(state, title, pages, when, tip, latest=True, say='', tech='', live=None):
    body = (f'<p class="k-change__say">{say}</p>' if say else '') + (f'<p class="k-change__detail">{tech}</p>' if tech else '') + (chips(pages, live) if pages else '')
    meta = f'<span class="k-change__meta" tabindex="0" data-tip="{tip}">{when}</span>' if tip else f'<span class="k-change__meta">{when}</span>'
    return f'''<div class="k-change" data-state="{state}" data-latest="{str(latest).lower()}" role="group">
        <div class="k-change__body">
          <div class="k-change__head"><p class="k-change__title">{title}</p>{badges()}</div>
          {body}
        </div>
        <div class="k-change__foot"><div class="k-change__clip"><div class="k-change__acts">{ACTS}{meta}</div></div></div>
      </div>'''
c_applying = change('applying', 'Book appointment at the top of Today', ['Today'], '', '', live='Today')
c_latest = change('applied', 'Book appointment at the top of Today', ['Today'], '2m ago', 'Change 14 · 38s · $0.31')
c_older = change('applied', 'Clinic name in every page header', ['Today', 'Patients', 'Appointments', 'Appointment reminders'], '1h ago', 'Change 13 · 52s · $0.42', latest=False)
c_undone = change('undone', 'A bigger Check in button', ['Today'], '9m ago', 'Change 12 · 31s · $0.18')
c_failed = change('failed', 'Invoices as a printable PDF', ['Invoices'], '1m ago', 'Change 15 · 22s · $0.09', say='Nothing changed in the app.')
c_data = change('data', "Each patient's insurer on Today", None, 'just now', '', say="Patients don't keep an insurer yet.", tech='+ patients.insurer · text, optional')

chg_body = f'''    <div class="k-spec__col">
      {lab('Applying')}
      <div data-view="simple" data-demo>{c_applying}</div>
      <div class="k-spec__row">{btn('Play', 'data-play', 'play')}{btn('Reset', 'data-reset', 'arrow-clockwise', 'ghost')}</div>
      {lab('Applied')}
      <div data-view="simple">{c_latest}</div>
      {lab('Older · Technical')}
      <div data-view="technical">{c_older}</div>
      {lab('Undone')}
      <div data-view="simple">{c_undone}</div>
      {lab('Failed')}
      <div data-view="simple">{c_failed}</div>
      {lab('Needs data · Technical')}
      <div data-view="technical">{c_data}</div>
      <div class="k-spec__grid" data-view="simple">
        {lab('Hover')}<div>{chip('Today', cls='is-hover')}</div>
        {lab('Focus')}<div>{chip('Today', cls='is-focus')}</div>
      </div>
    </div>'''
chg_script = r'''document.querySelectorAll('.k-change').forEach(function (c) { c.__html = c.outerHTML; });
document.addEventListener('click', function (e) {
  var sec = e.target.closest('section'); if (!sec) return;
  if (e.target.closest('[data-reset]')) sec.querySelectorAll('.k-change').forEach(function (c) { if (c.__html) { var d = document.createElement('div'); d.innerHTML = c.__html; var f = d.firstElementChild; f.__html = c.__html; c.replaceWith(f); } });
  if (e.target.closest('[data-play]')) {
    var c = sec.querySelector('[data-demo] .k-change'); if (c.dataset.busy) return;
    c.dataset.busy = 1; c.dataset.state = 'applying'; delete c.dataset.fresh;
    var clock = c.querySelector('.k-change__clock'), s = 0; clock.textContent = '0:00';
    var iv = setInterval(function () { s++; clock.textContent = '0:' + String(s).padStart(2, '0'); }, 1000);
    setTimeout(function () {
      clearInterval(iv); c.dataset.state = 'applied'; c.dataset.fresh = '';
      var m = c.querySelector('.k-change__meta'); m.textContent = 'just now'; m.setAttribute('tabindex', '0'); m.setAttribute('data-tip', 'Change 16 · ' + s + 's · $0.24');
      var live = c.querySelector('.k-change__page .k-live'); if (live) live.outerHTML = Kiln.icon('browser', 'k-i--sm');
      delete c.dataset.busy;
    }, 2600);
    return;
  }
  var card = e.target.closest('.k-change'); if (!card || card.dataset.state !== 'applied') return;
  if (e.target.closest('[data-undo]')) card.dataset.state = 'undone';
  if (e.target.closest('[data-restore]')) card.dataset.state = 'undone';
});'''
write('ChangeCard', spec('<!-- @dsCard group="Conversation" height=1240 subtitle="One change to a live app · applying, applied, undone, failed, needs new data" -->', chg_body, chg_script), '''
# ChangeCard

The record of one change made to a live app after the person asked for it: a title, the pages it touched, and what can be done with it. It also carries the "needs new data" hand-off, when a request cannot be done without changing what the app keeps.

## Anatomy
- **Title** 14/20 at 500 in `ink`: a name for the change ("Book appointment at the top of Today"), not the person's sentence. It wraps.
- **Badge**, right of the title, 12/16 at 500, a glyph and a word: Applying (ember spinner, `ember-text`), Live (`success`), Undone (muted), Didn't work (`danger`), Needs new data (muted).
- **Page chips** `k-change__page`: 24px, `surface-sunken`, `line` edge, `radius-sm`, opening the page. Technical adds the path in mono. Names truncate with an ellipsis inside the column; the tooltip holds the full name.
- **Footer** above a 1px `line` rule: Compare, Undo on the latest change or Restore on an older one (`data-latest="false"`), and the time on the right ("2m ago") in `text-muted`. Change number, duration and cost live in the time's tooltip ("Change 14 · 38s · $0.31"): they matter now and then, not on every glance.
- **One sentence** `k-change__say` 13/18 `text-secondary`, only where the badge is not enough: failed ("Nothing changed in the app.") and needs new data ("Patients don't keep an insurer yet.").
- **Needs new data** (`data-state="data"`): the title names the ask, and **Open the plan** opens the Plan view with the ask in the composer. Technical adds the data change in mono (`+ patients.insurer · text, optional`).

## States
Set with `data-state`, plus `data-latest`.
- **applying:** a breathing ember edge and glow (`shadow-heat`); the badge reads "Applying 0:12" with a running timer (`k-num`, `text-muted`); the page being changed carries an ember `k-live` dot in place of its glyph. The footer is folded away: there is nothing to do with a change until it lands.
- **applied:** a solid `line` edge and the actions. Just after applying (`data-fresh`) the heat flares once and cools.
- **undone:** transparent ground, title and chips in `text-muted`, only Compare stays.
- **stopped:** the person stopped it before it landed. Like undone, with the badge "Stopped" (`stop`); no actions, because nothing changed.
- **failed:** `danger-soft` ground, the one sentence, and Try again.
- Chips and buttons: hover, pressed and focus as in Button (`.is-hover`, `.is-active`, `.is-focus`).

## Motion
- **Breathe:** while applying, the glow runs 40% to 100% over `dur-breathe`, `ease-in-out`.
- **Cool:** on finishing, the glow flares to 100% and fades over `dur-cool` with `ease-cool`.
- **Crossfade:** badge words swap in place with a 2px blur over `dur-base`; the title colour fades.
- **Layout animation:** when the change lands, the footer unfolds (`grid-template-rows` 0fr to 1fr) with a fade over `dur-base`, `ease-out`.
- **Card arriving** (`k-change--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- Press feedback 0.97 on chips and buttons.
- Reduced motion: the glow stays lit without breathing, the card fades without rising, nothing flares.

## Simple vs Technical
Technical adds the page paths on the chips and the data change on the needs-new-data card. The time's tooltip is the same in both.

## Accessibility
- `role="group"` with `aria-labelledby` on the title; the badge sits in an `aria-live="polite"` region so "Live" or "Didn't work" is announced.
- Chips are buttons whose tooltip says where they go. The time is focusable (`tabindex="0"`) so its tooltip opens from the keyboard.
- Every status has a glyph and a word.

## Writing
- The title names the change as a thing ("Clinic name in every page header"), not "Updated the header".
- A failure says the app did not change. No apology.
- Only the latest change has Undo; an older one has Restore, whose tooltip says later changes stay in the history.

## Markup
```html
<div class="k-change" data-state="applied" data-latest="true" role="group">
  <div class="k-change__body">
    <div class="k-change__head"><p class="k-change__title">Book appointment at the top of Today</p><span class="k-change__badge">…badges…</span></div>
    <div class="k-change__pages"><button class="k-change__page" data-tip="Open Today">…file glyph…<span class="k-change__name">Today<span class="k-change__path">/today</span></span></button></div>
  </div>
  <div class="k-change__foot"><div class="k-change__clip">
    <div class="k-change__acts">…Compare, Undo, Restore…<span class="k-change__meta" tabindex="0" data-tip="Change 14 · 38s · $0.31">2m ago</span></div>
  </div></div>
</div>
```
''')

# =====================================================================  ErrorCard
RAW = '''check failed: tsc --noEmit
src/pages/patients.tsx(42,18): error TS2339: Property 'room' does not exist on type 'Appointment'.
1 error · build 7 · 14.2s'''
def err(state='error', open_=False, tech=False):
    ctx = '<p class="k-err__ctx">build 7 · page /patients · failed after 14.2s</p>' if tech else ''
    return f'''<div class="k-err" data-state="{state}" role="group">
        <div class="k-err__full"><div class="k-err__in">
          <div class="k-err__head">
            <span class="k-err__status"><span class="k-err__s" data-for="error"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span>Didn't work</span><span class="k-err__s" data-for="fixing"><span class="k-spinner k-spinner--heat"></span><span class="k-err__verb">Fixing it</span></span></span>
            <span class="k-err__safe" tabindex="0" data-tip="The last working version is still running">[[shield-check|k-i--sm]]Nothing is lost</span>
          </div>
          <p class="k-err__what">I couldn't finish the Patients page: appointments don't keep a room yet.</p>
          <div class="k-err__foot">
            <div class="k-err__swap">
              <div class="k-err__acts"><button class="k-btn k-btn--primary k-btn--sm" data-fix><span class="k-btn__label">Fix it for me</span></button><button class="k-btn k-btn--secondary k-btn--sm" data-retry data-tip="1 try left"><span class="k-btn__label">Try again</span></button></div>
              <p class="k-err__work">Adding a room to appointments</p>
            </div>
            <button class="k-err__more" aria-expanded="{str(open_).lower()}">[[caret-right|k-i--sm]]<span>Show technical details</span></button>
          </div>
          <div class="k-err__raw"{' data-open' if open_ else ''}><div class="k-err__raw-clip"><div class="k-err__raw-body">
            {ctx}<pre class="k-err__code k-mono">{RAW}</pre>
            {btn('Copy for a developer', 'data-copy', 'copy', 'ghost')}
          </div></div></div>
        </div></div>
        <div class="k-err__done"><button class="k-answered k-err__line" data-tip="Open the Patients page">[[check|k-i--sm]]<span><span class="k-answered__a">Fixed<span class="k-err__rest"> · added a room to appointments</span></span></span></button></div>
      </div>'''
err_body = f'''    <div class="k-spec__col">
      {lab('Needs help')}
      <div data-view="simple" data-demo>{err()}</div>
      <div class="k-spec__row">{btn('Reset', 'data-reset', 'arrow-clockwise', 'ghost')}</div>
      {lab('Fixing · Technical')}
      <div data-view="technical">{err(state='fixing', open_=True, tech=True)}</div>
      {lab('Fixed')}
      <div data-view="simple">{err(state='fixed')}</div>
    </div>'''
err_script = r'''var RAW_TXT = ''' + json.dumps(RAW) + r''';
document.addEventListener('click', function (e) {
  var more = e.target.closest('.k-err__more');
  if (more) { var raw = more.closest('.k-err__in').querySelector('.k-err__raw'), open = raw.hasAttribute('data-open'); if (open) raw.removeAttribute('data-open'); else raw.setAttribute('data-open', ''); more.setAttribute('aria-expanded', String(!open)); }
  var cp = e.target.closest('[data-copy]');
  if (cp && !cp.dataset.busy) { cp.dataset.busy = 1; try { navigator.clipboard.writeText(RAW_TXT); } catch (x) {} Kiln.swap(cp, Kiln.icon('check', 'k-i--sm') + 'Copied'); setTimeout(function () { Kiln.swap(cp, Kiln.icon('copy', 'k-i--sm') + 'Copy for a developer'); delete cp.dataset.busy; }, 1800); }
});
document.querySelectorAll('[data-demo] .k-err').forEach(function (c) {
  var verb = c.querySelector('.k-err__verb'), work = c.querySelector('.k-err__work'), acts = c.querySelector('.k-err__acts'), timers = [], first = acts.innerHTML;
  function fix() { verb.textContent = 'Fixing it'; work.textContent = 'Adding a room to appointments'; c.dataset.state = 'fixing'; timers.push(setTimeout(function () { c.dataset.state = 'fixed'; }, 2400)); }
  function retry() {
    verb.textContent = 'Trying again'; work.textContent = 'Making the page again'; c.dataset.state = 'fixing';
    timers.push(setTimeout(function () { var r = acts.querySelector('[data-retry]'); if (r) r.remove(); c.dataset.state = 'error'; }, 1800));
  }
  c.addEventListener('click', function (e) { if (c.dataset.state !== 'error') return; if (e.target.closest('[data-fix]')) fix(); if (e.target.closest('[data-retry]')) retry(); });
  c.parentNode.nextElementSibling.querySelector('[data-reset]').addEventListener('click', function () {
    timers.forEach(clearTimeout); acts.innerHTML = first; c.dataset.state = 'error';
    c.classList.remove('k-err--in'); void c.offsetWidth; c.classList.add('k-err--in');
  });
});'''
write('ErrorCard', spec('<!-- @dsCard group="Conversation" height=768 subtitle="When Studio can\'t get past something alone · Fix it for me, Try again, technical details" -->', err_body, err_script), '''
# ErrorCard

A card in the thread for the moment Studio cannot get past something alone: one sentence of what did not happen and why, the way forward, and the raw error behind a disclosure.

## Anatomy
- **Status line:** Cinder's mark at `data-scale="2"` in the `help` mood (at 1 its drooping eyes do not read) and "Didn't work" in `danger` on the left; "Nothing is lost" with a shield in `text-muted` on the right, its tooltip saying the last working version is still running. This is the one place in the thread where Cinder appears, so the "needs help" moment reads as Studio asking, not as a system alarm. The word carries the status; the mark is decorative.
- **Sentence** `k-err__what` 14/20 in `ink`: what did not happen and why, in the person's terms. One sentence.
- **Foot:** **Fix it for me** (primary) and **Try again** (secondary), small, with **Show technical details** on the same row. Try again's tooltip counts what is left ("1 try left"); after the third attempt it is gone and Fix it for me stays.
- **Details** (opened): the raw error in mono on `surface-sunken`, selectable, and **Copy for a developer**, which swaps to "Copied" for two seconds.
- The card: `danger-soft`, 1px `line-strong` edge, `radius-xl`, 16px padding.

## States
Set with `data-state`.
- **error:** as above.
- **fixing:** the status crossfades to an ember spinner and "Fixing it" (or "Trying again") in `ember-text`, the ground becomes `ember-soft`, and the buttons give way to one line of what Studio is doing ("Adding a room to appointments"). Heat sits on the card, never on a button. Cinder leaves with the status: it shows only while Studio needs the person.
- **fixed:** the card folds to one quiet line, "Fixed · added a room to appointments", which opens the page.
- Disclosure: hover `surface-hover` with `text`, pressed 0.97, focus ring (`.is-hover`, `.is-active`, `.is-focus`).

## Motion
- **Card arriving** (`k-err--in`): rises 8px and fades in over `dur-enter`, `ease-out`.
- **Crossfade:** error to fixing swaps the status and the buttons with a 2px blur over `dur-base`; the ground changes over `dur-enter`.
- **Layout animation:** details unfold with `grid-template-rows` 0fr to 1fr and a fade over `dur-base`; resolving folds the card to one line over `dur-enter`.
- Cinder's `help` mood runs on its own ticker and stops when the card resolves.
- Reduced motion: the card fades without rising, folds become fades, Cinder holds still, the spinner slows.

## Simple vs Technical
Same sentence, same buttons, same "Nothing is lost". Technical opens the details by default and adds a mono context line (`build 7 · page /patients · failed after 14.2s`).

## Accessibility
- `role="alert"` when the card arrives, so it is announced once. The disclosure is a button with `aria-expanded` and `aria-controls`.
- Failure is the word "Didn't work", never colour alone; Cinder is `aria-hidden`. "Nothing is lost" is focusable so its tooltip opens from the keyboard. The raw error is selectable.
- After Fix it for me, move nothing; announce "Fixed" in a polite live region.

## Writing
- One sentence, first person, no jargon: what did not happen and why.
- Never "An error occurred", never an apology, no exclamation marks.
- "Fix it for me" and "Try again"; the resolved line starts with "Fixed" and says what changed.

## Markup
```html
<div class="k-err" data-state="error" role="alert">
  <div class="k-err__full"><div class="k-err__in">
    <div class="k-err__head">
      <span class="k-err__status"><span class="k-err__s" data-for="error"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="help"></span>Didn't work</span><span class="k-err__s" data-for="fixing">…spinner…Fixing it</span></span>
      <span class="k-err__safe" tabindex="0" data-tip="The last working version is still running">…shield…Nothing is lost</span>
    </div>
    <p class="k-err__what">I couldn't finish the Patients page: appointments don't keep a room yet.</p>
    <div class="k-err__foot">
      <div class="k-err__swap"><div class="k-err__acts">…Fix it for me, Try again…</div><p class="k-err__work">…</p></div>
      <button class="k-err__more" aria-expanded="false">…caret…Show technical details</button>
    </div>
    <div class="k-err__raw">…<pre class="k-err__code">…</pre>…Copy for a developer…</div>
  </div></div>
  <div class="k-err__done"><button class="k-answered k-err__line">…check…Fixed · added a room to appointments</button></div>
</div>
```
''')

# =====================================================================  Toast
GLYPH = {'success': '[[check-circle|k-toast__glyph]]', 'error': '[[warning-circle|k-toast__glyph]]',
         'build': '<span class="k-cinder k-toast__glyph" data-cinder="mark" data-scale="2" data-mood="done"></span>'}
def toast(kind, text, action='', dismiss=False, bar=False):
    act = f'<button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">{action}</span></button>' if action else ''
    dis = '<button class="k-iconbtn k-iconbtn--xs" aria-label="Dismiss" data-tip="Dismiss">[[x|k-i--sm]]</button>' if dismiss else ''
    b = '<span class="k-toast__bar"></span>' if bar else ''
    return f'<div class="k-toast k-toast--static" data-kind="{kind}" role="{"alert" if kind == "error" else "status"}">{GLYPH.get(kind, "")}<span class="k-toast__text">{text}</span>{act}{dis}{b}</div>'
TOASTS = {'neutral': ['neutral', 'Stopped. Everything so far is kept.', 4000, '', False],
          'success': ['success', 'Weekly summary turned on', 4000, '', False],
          'error': ['error', "Couldn't save your settings. Nothing changed.", 8000, '', True],
          'undo': ['neutral', 'Archived Marrow &amp; Grain', 6000, 'Undo', False],
          'build': ['build', 'Harbour Clinics is live', 6000, 'Open', False]}
toast_body = f'''    <div class="k-spec__col">
      {lab('Neutral')}
      {toast('neutral', TOASTS['neutral'][1])}
      {lab('Success')}
      {toast('success', TOASTS['success'][1])}
      {lab('Error')}
      {toast('error', TOASTS['error'][1], dismiss=True)}
      {lab('Undo')}
      {toast('neutral', TOASTS['undo'][1], action='Undo', bar=True)}
      {lab('First build')}
      {toast('build', TOASTS['build'][1], action='Open')}
      {lab('Try it')}
      <div class="k-toast-stage k-toast-demo">
        <div class="k-spec__row">{btn('Neutral', 'data-spawn="neutral"')}{btn('Success', 'data-spawn="success"')}{btn('Error', 'data-spawn="error"')}{btn('Undo', 'data-spawn="undo"')}{btn('Build', 'data-spawn="build"')}</div>
        <div class="k-toast-stack k-toast-stack--contained" aria-live="polite"></div>
      </div>
    </div>'''
toast_script = r'''var KINDS = ''' + json.dumps(TOASTS) + r''';
var GLYPH = { success: ['check-circle'], error: ['warning-circle'] };
var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
function flip(stack, fn) {
  var before = new Map(); [].forEach.call(stack.children, function (t) { before.set(t, t.getBoundingClientRect().top); });
  fn();
  if (reduce) return;
  [].forEach.call(stack.children, function (t) {
    if (!before.has(t)) return; var d = before.get(t) - t.getBoundingClientRect().top;
    if (d) t.animate([{ transform: 'translateY(' + d + 'px)' }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  });
}
function spawn(stack, o) {
  var kind = o[0], t = document.createElement('div');
  t.className = 'k-toast'; t.setAttribute('data-kind', kind); t.setAttribute('role', kind === 'error' ? 'alert' : 'status'); t.setAttribute('data-enter', ''); t.style.setProperty('--k-ms', o[2] + 'ms');
  t.innerHTML = (GLYPH[kind] ? Kiln.icon(GLYPH[kind][0], 'k-toast__glyph') : kind === 'build' ? '<span class="k-cinder k-toast__glyph" data-cinder="mark" data-scale="2" data-mood="done"></span>' : '') +
    '<span class="k-toast__text">' + o[1] + '</span>' +
    (o[3] ? '<button class="k-btn k-btn--ghost k-btn--sm" data-act><span class="k-btn__label">' + o[3] + '</span></button>' : '') +
    (o[4] ? '<button class="k-iconbtn k-iconbtn--xs" aria-label="Dismiss" data-x>' + Kiln.icon('x', 'k-i--sm') + '</button>' : '') +
    (o[3] === 'Undo' ? '<span class="k-toast__bar"></span>' : '');
  var live = [].filter.call(stack.children, function (x) { return !x.hasAttribute('data-exit'); });
  if (live.length >= 3) leave(stack, live[0]);
  flip(stack, function () { stack.appendChild(t); });
  var c = t.querySelector('.k-cinder'); if (c) Kiln.cinder.mount(c);
  void t.offsetWidth; t.removeAttribute('data-enter');
  var left = o[2], started = Date.now(), timer = setTimeout(function () { leave(stack, t); }, left);
  function pause() { clearTimeout(timer); left -= Date.now() - started; }
  function resume() { started = Date.now(); timer = setTimeout(function () { leave(stack, t); }, Math.max(left, 800)); }
  t.addEventListener('pointerenter', pause); t.addEventListener('pointerleave', resume); t.addEventListener('focusin', pause); t.addEventListener('focusout', resume);
  t.addEventListener('click', function (e) {
    if (e.target.closest('[data-x]')) leave(stack, t);
    if (e.target.closest('[data-act]')) { leave(stack, t); if (o[3] === 'Undo') setTimeout(function () { spawn(stack, ['neutral', 'Marrow &amp; Grain is back', 4000, '', false]); }, 120); }
  });
}
function leave(stack, t) {
  if (t.hasAttribute('data-exit')) return; t.setAttribute('data-exit', '');
  setTimeout(function () { flip(stack, function () { t.remove(); }); }, 180);
}
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-spawn]'); if (!b) return;
  spawn(b.closest('.k-toast-demo').querySelector('.k-toast-stack'), KINDS[b.dataset.spawn]);
});'''
write('Toast', spec('<!-- @dsCard group="Conversation" height=796 subtitle="Floating confirmations · neutral, success, error, Undo, the first build" -->', toast_body, toast_script), '''
# Toast

A floating confirmation of something that already happened ("Weekly summary turned on", "Archived Marrow & Grain"), with an optional action that reverses or follows it. Use it for small, reversible things; anything that needs a decision belongs in the conversation as a card.

## Variants
- **Neutral:** words only.
- **Success:** a `success` check-circle and the words.
- **Error:** a `danger` warning circle, the words and a dismiss button.
- **Undo:** a ghost small button at the end; a 2px hairline along the bottom runs out over the 6 seconds it stays, so there is no need to say how long.
- **First build:** Cinder's mark at `data-scale="2"` in the `done` mood in place of a glyph (at 1 its eyes do not read), "Harbour Clinics is live", and Open. Once per project, the first time a build passes; Cinder flashes white-hot and cools. Later builds use Success.
- `surface-raised`, `shadow-overlay`, `radius-xl`, 280px to 400px wide (never wider than the screen less 32px), 44px for one line; longer text wraps.

## Placement and timing
Bottom right (`layer-toast`), 16px from the edges, 8px apart, newest at the bottom; at most three, and a fourth removes the oldest. Neutral and success stay 4 seconds, Undo and the first build 6, an error 8. Hover or focus pauses the timer and the hairline.

## States
- Entering, resting and leaving are `data-enter`, no attribute and `data-exit`.
- Hovered or focused: the timer and the hairline pause (`.is-hover` forces it).
- The action and dismiss buttons take the Button and IconButton states.

## Motion
- **Enter:** slides up 24px and fades in over `dur-enter`, `ease-drawer`.
- **Exit:** the way it came in and faster: it fades and drops the same 24px over `dur-exit`, `ease-out`. Both are CSS transitions on the same properties, so a toast taken back mid-exit turns round from where it is.
- **Swipe** (Studio's toast.ts, on `Kiln.motion`): a press holds the timer (`data-held`, which also pauses the hairline) and the toast takes the pointer after 10px, keeping the grab offset, 1:1 to the right and resisting to the left (a rubber band). On release the projected endpoint (`project(v)`) decides: past 40% of its width it flies off carrying the speed, otherwise it springs back with it (critically damped). Grabbing it again while it springs, or while it leaves by itself, goes on from where it is drawn. Reduced motion: it follows the hand; let go and sent away it fades where it was let go, let go and put back it dips (`data-putback`, `dur-hover`), is put in its place while it is faint and comes back over `dur-base`. Nothing slides.
- **Layout animation:** the others slide into the room on the `translate` property over `dur-enter`, `ease-drawer` (a transition, not a Web Animation, so Cinder rides a toast that is moving).
- The hairline runs `scaleX` 1 to 0 linearly over the toast's time.
- Reduced motion: fades only; the hairline holds full; Cinder shows its cooled frame.

## Accessibility
- The stack is `aria-live="polite"`; each toast is `role="status"`, an error `role="alert"`.
- A toast does not leave while the pointer or focus is on it. Undo is reachable by keyboard and from the command menu.
- Status is glyph and words; Cinder is decorative and the words say the same. Dismiss has a label and a tooltip.
- Never put the only route to something in a toast.

## Writing
- Past tense and plain: "Archived Marrow & Grain". No "Successfully", no exclamation marks.
- Errors: what did not happen, then whether anything changed ("Nothing changed").
- The action is one verb: "Undo", "Open".

## Markup
```html
<div class="k-toast-stack" aria-live="polite">
  <div class="k-toast" role="status" data-kind="neutral" style="--k-ms:6000ms">
    <span class="k-toast__text">Archived Marrow &amp; Grain</span>
    <button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">Undo</span></button>
    <span class="k-toast__bar"></span>
  </div>
  <div class="k-toast" role="status" data-kind="build">
    <span class="k-cinder k-toast__glyph" data-cinder="mark" data-scale="2" data-mood="done"></span>
    <span class="k-toast__text">Harbour Clinics is live</span>
    <button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">Open</span></button>
  </div>
</div>
```
Add `data-enter` on insert and remove it on the next frame; add `data-exit` to leave, then remove the node after `dur-exit`. A Cinder added after load needs `Kiln.cinder.mount(el)`.
''')

# =====================================================================  Notice
def notice(kind, text, action='', tech=''):
    g = {'info': 'info', 'success': 'check-circle', 'warning': 'warning', 'danger': 'warning-circle'}[kind]
    word = {'info': 'Note', 'success': 'Done', 'warning': 'Warning', 'danger': 'Problem'}[kind]
    a = f' <button class="k-notice__action">{action}[[caret-right|k-i--sm]]</button>' if action else ''
    t = f'<span class="k-notice__tech">{tech}</span>' if tech else ''
    return f'<div class="k-notice k-notice--{kind}" role="{"alert" if kind == "danger" else "status"}">[[{g}|k-notice__glyph]]<p class="k-notice__text"><span class="k-sr">{word}: </span>{text}{a}{t}</p></div>'
LASTGOOD = ('warning', 'Showing the last working version.', 'See why')
ACTION = '<button class="k-notice__action">See why[[caret-right|k-i--sm]]</button>'
notice_body = f'''    <div class="k-spec__col">
      {lab('Info')}
      {notice('info', 'Pages appear here as each one is ready.')}
      {lab('Success')}
      {notice('success', 'The app is live.', 'Open it')}
      {lab('Warning · Technical')}
      <div data-view="technical">{notice(*LASTGOOD, tech='version 6 · build 7 failed at /patients')}</div>
      {lab('Danger')}
      {notice('danger', "I couldn't save your last answer.", 'Try again')}
      {lab('In a panel')}
      <div class="k-spec__panel k-notice-demo" data-view="simple">
        <div class="k-notice-slot" data-open><div class="k-notice-slot__clip"><div class="k-notice-slot__in">{notice(*LASTGOOD)}</div></div></div>
        <div class="k-notice-rows">
          <div class="k-notice-row"><span class="k-num">09:00</span><span>Amina Yusuf</span><span class="k-notice-row__what">Knee review</span></div>
          <div class="k-notice-row"><span class="k-num">09:30</span><span>Tom Okafor</span><span class="k-notice-row__what">Follow-up</span></div>
        </div>
      </div>
      <div class="k-spec__row">{btn('Hide', 'data-toggle')}</div>
      <div class="k-spec__grid">
        {lab('Hover')}<div>{forced(ACTION, 'is-hover')}</div>
        {lab('Focus')}<div>{forced(ACTION, 'is-focus')}</div>
      </div>
    </div>'''
notice_script = r'''document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-toggle]'); if (!b) return;
  var slot = b.closest('section').querySelector('.k-notice-slot'), open = slot.hasAttribute('data-open');
  if (open) slot.removeAttribute('data-open'); else slot.setAttribute('data-open', '');
  Kiln.swap(b, open ? 'Show' : 'Hide');
});'''
write('Notice', spec('<!-- @dsCard group="Conversation" height=748 subtitle="Inline banner · info, success, warning, danger · one sentence, an optional action" -->', notice_body, notice_script), '''
# Notice

An inline banner inside a panel or the thread that says one thing about the state of the work and, where useful, links to the next step: "Showing the last working version. See why".

## Variants
- **Info:** `surface-hover` with a 1px `line` edge and a `text-secondary` info glyph (Kiln has no info colour).
- **Success:** `success-soft`, `success` check-circle.
- **Warning:** `warning-soft`, `warning` triangle: something needs you, or the last good version is showing.
- **Danger:** `danger-soft`, `danger` warning circle: something failed.
- A glyph and one sentence, 14/20 `text`, `radius-lg`, 8px by 12px padding. It wraps; it never truncates.
- **Action** `k-notice__action`: a link-style button that ends the sentence, 500 in `ink`, a `line-control` hairline underline and a small caret. Two or three words.

## States
- **Action:** hover darkens the underline to `ink` (fine pointers, plus `.is-hover`); pressed 0.97; focus the 2px `focus` ring at 2px (`.is-focus`).
- **Appearing in a panel:** wrap it in `k-notice-slot` and set `data-open`. The content under it stays in place: the last good thing stays visible.

## Motion
- **Layout animation:** in a panel the banner unfolds with `grid-template-rows` 0fr to 1fr and a fade over `dur-enter`, `ease-out`, and leaves faster over `dur-exit`.
- Notices already on screen when a view opens do not animate. Press feedback 0.97 on the action.
- Reduced motion: the unfold becomes a fade.

## Simple vs Technical
Technical adds one mono line under the sentence (`version 6 · build 7 failed at /patients`). The sentence and the action are the same.

## Accessibility
- A visually hidden status word leads the sentence ("Warning: "); `role="status"`, or `role="alert"` for danger.
- The action is a real button or link with a visible focus ring.
- Glyph and text hold 4.5:1 on each `-soft` ground in both themes.

## Writing
- One sentence about what is true now ("Showing the last working version."), first person when it is Studio speaking.
- The action is a verb or a place: "See why", "Open it", "Try again".
- No "Warning!", no "Oops", no exclamation marks.

## Markup
```html
<div class="k-notice k-notice--warning" role="status">
  …warning glyph, class k-notice__glyph…
  <p class="k-notice__text"><span class="k-sr">Warning: </span>Showing the last working version. <button class="k-notice__action">See why…caret…</button></p>
</div>
```
''')
print('ok')
