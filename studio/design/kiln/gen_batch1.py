import os, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, 'project', 'components')

def I(name, cls=''):
    return f'<svg class="k-i{(" " + cls) if cls else ""}" aria-hidden="true"><use href="#ph-{name}"/></svg>'

def K(*keys):
    return ''.join(f'<span class="k-kbd">{k}</span>' for k in keys)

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

def heads(*names):
    """Column heads for k-spec__states, padded to its six state columns."""
    cells = ''.join(f'<span class="k-spec__label">{n}</span>' for n in names)
    return '<span></span>' + cells + '<span></span>' * (6 - len(names))

def grp(label, html):
    """A specimen label hugging its example; groups sit 24px apart in a k-spec__col."""
    return f'      <div class="k-spec__group"><span class="k-spec__label">{label}</span>{html}</div>'

def pad(n):
    return '<span></span>' * n

# ---------------------------------------------------------------- Button
def btnrow(label, variant, text, why):
    b = lambda extra='': f'<button class="k-btn k-btn--{variant}{extra}"'
    lab = f'<span class="k-btn__label">{text}</span>'
    cells = [
        f'{b()}>{lab}</button>',
        f'{b(" is-hover")} tabindex="-1">{lab}</button>',
        f'{b(" is-active")} tabindex="-1">{lab}</button>',
        f'{b(" is-focus")} tabindex="-1">{lab}</button>',
        f'{b()} aria-disabled="true" data-tip="{why}">{lab}</button>',
        f'{b()} aria-busy="true" tabindex="-1">{lab}<span class="k-spinner"></span></button>',
    ]
    return f'      <span class="k-spec__label">{label}</span>' + ''.join(cells)

button_body = f'''    <div class="k-spec__states">
      {heads('Rest', 'Hover', 'Pressed', 'Focus', 'Disabled', 'Loading')}
{btnrow('Primary', 'primary', 'Continue', 'Answer the question first')}
{btnrow('Secondary', 'secondary', 'Undo', 'Nothing to undo')}
{btnrow('Ghost', 'ghost', 'Skip', 'This one is needed')}
{btnrow('Danger', 'danger', 'Delete app', 'Only the owner can delete it')}
    </div>
    <div class="k-spec__grid">
      <span class="k-spec__label">Sizes</span>
      <div class="k-spec__row"><button class="k-btn k-btn--primary k-btn--sm" data-tip="Small · 28px"><span class="k-btn__label">Continue</span></button><button class="k-btn k-btn--primary" data-tip="Default · 32px"><span class="k-btn__label">Continue</span></button><button class="k-btn k-btn--primary k-btn--lg" data-tip="Large · 40px"><span class="k-btn__label">Continue</span></button></div>
      <span class="k-spec__label">Icon, keys</span>
      <div class="k-spec__row"><button class="k-btn k-btn--primary"><span class="k-btn__label">Approve the brief <span class="k-kbds k-kbds--hint">{K('⌘', '↵')}</span></span></button><button class="k-btn k-btn--secondary"><span class="k-btn__label">{I('arrow-u-up-left')}Undo</span></button><button class="k-btn k-btn--ghost"><span class="k-btn__label">Open the app{I('arrow-up-right')}</span></button></div>
      <span class="k-spec__label">Try it</span>
      <div class="k-spec__row"><button class="k-btn k-btn--primary" data-demo="swap"><span class="k-btn__label">Approve the brief</span></button><button class="k-btn k-btn--secondary" data-demo="load"><span class="k-btn__label">Save changes</span><span class="k-spinner"></span></button></div>
    </div>'''
button_script = '''document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-demo]'); if (!b) return;
  if (b.dataset.demo === 'swap' && !b.dataset.done) { b.dataset.done = 1; Kiln.swap(b, Kiln.icon('check') + 'Brief approved'); setTimeout(function () { Kiln.swap(b, 'Approve the brief'); delete b.dataset.done; }, 2200); }
  if (b.dataset.demo === 'load' && !b.getAttribute('aria-busy')) { b.setAttribute('aria-busy', 'true'); setTimeout(function () { b.removeAttribute('aria-busy'); Kiln.swap(b, 'Saved'); setTimeout(function () { Kiln.swap(b, 'Save changes'); }, 1600); }, 1400); }
});'''
write('Button', spec('<!-- @dsCard group="Actions" height=BUTTON_H width=1000 subtitle="Primary, secondary, ghost, danger · 3 sizes · every state" -->', button_body, button_script, stack=True), '''
# Button

A button starts an action, and its label says exactly what happens: a verb first, in sentence case ("Approve the brief", "Keep refining", "Delete app"), never "OK", "Submit" or "Yes".

## Variants
- **Primary**: one per view. Off-white in dark, ink in light. Continue, Approve the brief.
- **Secondary**: the alternative beside a primary (Keep refining, Undo).
- **Ghost**: low-stakes actions in toolbars and footers (Skip, Open the app).
- **Danger**: only for the confirming step of something irreversible (Delete app), never the first button someone meets.

## Sizes
`k-btn--sm` 28px in rows and conversation cards, default 32px, `k-btn--lg` 40px for Home's start and phone dialogs.

## States
- **Hover** shifts the fill one step (colour only, `dur-hover`), on fine pointers only.
- **Pressed** scales to 0.97 over `dur-press` with `ease-out` (press feedback).
- **Focus** is the 2px `focus` ring at a 2px offset.
- **Disabled** goes to `surface-active` and `text-disabled` and says why in a tooltip of a few words ("Answer the question first"). Use `aria-disabled="true"`, not `disabled`, so the tooltip can open.
- **Loading** (something the person started): the label keeps its width and blurs out, and a spinner in the text colour takes its place. Studio's own work never shows on a button; it shows as heat where the work is.
- **Swap** (Approve the brief to Brief approved, Save changes to Saved): `Kiln.swap(button, html)` crossfades the label with a 2px blur over `dur-base`, so it reads as one thing changing.

## Keys
A trailing `k-kbds--hint` shows the shortcut (⌘↵ approves). Hints hide in the Simple view; the keys still work.

## Accessibility
A real `<button>`. Busy buttons carry `aria-busy="true"`; the spinner is decorative.

## Writing
Verb first, two or three words, no full stop. The same action keeps its name through the flow.

## Markup
```html
<button class="k-btn k-btn--primary"><span class="k-btn__label">Continue</span></button>
<button class="k-btn k-btn--secondary" aria-busy="true"><span class="k-btn__label">Save changes</span><span class="k-spinner"></span></button>
<button class="k-btn k-btn--primary" aria-disabled="true" data-tip="Answer the question first"><span class="k-btn__label">Continue</span></button>
```
''')

# ---------------------------------------------------------------- IconButton
def ib(icon, tip, extra='', attrs='', cls=''):
    return f'<button class="k-iconbtn{extra}" aria-label="{tip}" data-tip="{tip}"{attrs}>{I(icon, cls)}</button>'

def ibrow(label, icon, tip, xs=False, on_icon=None, on_tip=None):
    s = ' k-iconbtn--xs' if xs else ''
    c = 'k-i--sm' if xs else ''
    return (f'      <span class="k-spec__label">{label}</span>'
            + ib(icon, tip, s, cls=c) + ib(icon, tip, s + ' is-hover', ' tabindex="-1"', c) + ib(icon, tip, s + ' is-active', ' tabindex="-1"', c)
            + ib(on_icon or icon, on_tip or tip, s, ' aria-pressed="true"', c) + ib(icon, tip, s + ' is-focus', ' tabindex="-1"', c)
            + ib(icon, 'Nothing to undo' if icon == 'arrow-u-up-left' else 'Already removed', s, ' aria-disabled="true"', c))

iconbtn_body = f'''    <div class="k-spec__states k-spec__states--center">
      {heads('Rest', 'Hover', 'Pressed', 'On', 'Focus', 'Disabled')}
{ibrow('28px', 'arrow-u-up-left', 'Undo', on_icon='eye', on_tip='Follow Studio')}
{ibrow('24px', 'x', 'Remove', xs=True, on_icon='push-pin', on_tip='Pinned')}
      <span class="k-spec__label">Top bar</span><div class="k-spec__row" style="grid-column: span 6; justify-self: start; gap: 4px">{ib('caret-left', 'Back to projects')}{ib('magnifying-glass', 'Search')}{ib('arrows-left-right', 'Swap sides')}{ib('sidebar-simple', 'Hide the conversation')}{ib('arrow-square-out', 'Open in a new tab')}{ib('arrow-clockwise', 'Reload')}</div>
    </div>'''
write('IconButton', spec('<!-- @dsCard group="Actions" height=ICONBUTTON_H width=1000 subtitle="28 and 24px · every state · always labelled" -->', iconbtn_body), '''
# IconButton

An icon button is a square, quiet action for toolbars and rows; it always has an `aria-label` and a tooltip that repeats it.

## Variants
- **28px** (`control-sm`) in bars and panel headers, with a 16px icon.
- **24px** (`k-iconbtn--xs`) inside rows and chips, with a 14px icon.

## States
- **Rest:** `text-muted`, no fill.
- **Hover:** `text` on a `surface-hover` fill (`dur-hover`), fine pointers only.
- **Pressed:** scales to 0.94 (press feedback); small targets need a deeper press to be felt.
- **On:** a toggle that stays on (Follow Studio, a pin) uses `aria-pressed="true"`: `surface-active` fill and `ink` icon.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** `text-disabled`, no fill. Use `aria-disabled="true"` with a tooltip that says why ("Nothing to undo").

## Accessibility
`aria-label` and `data-tip` carry the same words. Use an icon button only where the icon is unmistakable (back, search, copy, undo, more); anything else gets a text button.

## Markup
```html
<button class="k-iconbtn" aria-label="Swap sides" data-tip="Swap sides"><svg class="k-i" aria-hidden="true"><use href="#ph-arrows-left-right"/></svg></button>
```
''')

# ---------------------------------------------------------------- Segmented
seg_body = f'''    <div class="k-spec__grid">
      <span class="k-spec__label">Views</span>
      <div class="k-seg" role="group" aria-label="View"><button class="k-seg__item">Brief</button><button class="k-seg__item" aria-pressed="true"><span class="k-live"></span>Plan</button><button class="k-seg__item" aria-disabled="true" data-tip="Approve the plan first">Build</button><button class="k-seg__item" aria-disabled="true" data-tip="Nothing built yet">App</button></div>
      <span class="k-spec__label">Detail</span>
      <div class="k-seg" role="group" aria-label="Detail"><button class="k-seg__item" aria-pressed="true">Simple</button><button class="k-seg__item">Technical</button></div>
      <span class="k-spec__label">Hover</span>
      <div class="k-seg" role="group" aria-label="Detail"><button class="k-seg__item" aria-pressed="true">Simple</button><button class="k-seg__item is-hover">Technical</button></div>
      <span class="k-spec__label">Small</span>
      <div class="k-seg k-seg--sm" role="group" aria-label="Plan view"><button class="k-seg__item" aria-pressed="true">What it keeps</button><button class="k-seg__item">Look</button><button class="k-seg__item">Screens</button></div>
      <span class="k-spec__label">Icons</span>
      <div class="k-seg" role="group" aria-label="Device"><button class="k-seg__item" aria-pressed="true" aria-label="Desktop" data-tip="Desktop">{I('monitor')}</button><button class="k-seg__item" aria-label="Tablet" data-tip="Tablet">{I('device-tablet')}</button><button class="k-seg__item" aria-label="Phone" data-tip="Phone">{I('device-mobile')}</button></div>
    </div>'''
seg_script = '''document.addEventListener('click', function (e) {
  var b = e.target.closest('.k-seg__item'); if (!b || b.getAttribute('aria-disabled')) return;
  b.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
});'''
write('Segmented', spec('<!-- @dsCard group="Actions" height=SEGMENTED_H subtitle="Views, detail, small and icon tabs · live dot · locked with a reason" -->', seg_body, seg_script), '''
# Segmented

A segmented control switches between a few views of the same thing: the project's views (Brief · Plan · Build · App), Simple and Technical, the stage's tabs, the preview's device.

## States
- **Selected** sits on `surface-raised` with a `line-strong` edge and `shadow-control`, on a `surface-sunken` track. Items are `radius-sm` inside a `radius-md` track (8 minus the 2px inset).
- **Hover** lifts an unselected label to `text`.
- **Live:** a view where Studio is working carries an ember `k-live` dot before its label, and loses it the moment the work ends.
- **Locked:** `aria-disabled="true"` plus a tooltip saying what unlocks it ("Approve the plan first"). Never hide a view because it is locked.

## Variants
Default (24px items), `k-seg--sm` (20px) for tabs inside a panel, and icon-only items, which carry `aria-label` and `data-tip`.

## Motion
People switch views dozens of times a day, so the new view appears at once; the control answers the press, and only the control moves. The selected item's raised surface is one element, the pill (`.k-seg__thumb`, added by `Kiln.seg`, which React's `Seg` renders itself): it slides to the item that becomes selected on `transform` alone over `dur-press`, `ease-out`, taking the new item's width as it goes (a scale from the old width), and an interrupted slide goes on from where the pill is drawn. From the keyboard (arrow keys) the pill is simply there. Under reduced motion it fades onto the next item. A group without a pill draws the selection on the item itself, as before. The hover colour fades (`dur-hover`); pressing an item scales it to 0.97.

## Accessibility
`role="group"` with an `aria-label`; items are buttons with `aria-pressed`. Tab reaches the group; arrow keys move between items.

## Writing
One or two words per item. Two to five items; more than that is a menu.

## Markup
```html
<div class="k-seg" role="group" aria-label="Detail"><button class="k-seg__item" aria-pressed="true">Simple</button><button class="k-seg__item">Technical</button></div>
```
''')

# ---------------------------------------------------------------- Kbd
kbd_body = f'''    <div class="k-spec__grid">
      <span class="k-spec__label">Keys</span>
      <div class="k-spec__row">{K('1')}{K('Esc')}{K('↵')}{K('⇧')}{K('⌘')}{K('Tab')}</div>
      <span class="k-spec__label">Together</span>
      <div class="k-spec__row"><span class="k-kbds">{K('⌘', 'K')}</span><span class="k-kbds">{K('⌘', '↵')}</span><span class="k-kbds">{K('⇧', '↵')}</span></div>
      <span class="k-spec__label">In a hint</span>
      <div class="k-spec__row" style="gap: 4px; font-size: 12px; line-height: 16px; color: var(--text-muted)">{K('1')}–{K('4')}<span style="margin-left: 2px">to answer</span></div>
      <span class="k-spec__label">In a button</span>
      <div class="k-spec__row"><button class="k-btn k-btn--primary"><span class="k-btn__label">Approve the brief <span class="k-kbds">{K('⌘', '↵')}</span></span></button></div>
    </div>'''
write('Kbd', spec('<!-- @dsCard group="Actions" height=KBD_H subtitle="Keycaps alone, together, in hints and buttons" -->', kbd_body), '''
# Kbd

A key hint shows the key that does something, as a small keycap in the mono face.

## Anatomy
One key per cap; a combination is a `k-kbds` group with 2px between caps (⌘ K). Symbols for modifiers (⌘ ⇧ ⌥ ↵), words for named keys (Esc, Tab). 18px tall, `radius-xs`, 11/16 mono at 500 in `text-muted` on `surface`, with a `line-strong` edge and a heavier bottom edge.

## Variants
Inside a button or tooltip the cap takes the label's colour at reduced opacity and a `currentColor` edge, so it never competes with the label.

## Simple vs Technical
Mark hints `k-kbd--hint` or `k-kbds--hint`: they hide in the Simple view, and the keys still work.

## The keys
1–9 answer a question, ↵ sends and ⇧↵ adds a line, Esc stops Studio while the composer is focused, ⌘↵ approves, ⌘K opens the command menu.

## Writing
Show a hint only where the key is not obvious and the moment calls for it ("1–4 to answer" while a question waits). Never "↵ to send".

## Markup
```html
<span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span>
```
''')

# ---------------------------------------------------------------- Tooltip
tip_body = f'''    <div class="k-spec__grid">
      <span class="k-spec__label">Label</span>
      <div class="k-spec__row"><span class="k-tip k-tip--static">Swap sides</span></div>
      <span class="k-spec__label">With keys</span>
      <div class="k-spec__row"><span class="k-tip k-tip--static">Command menu<span class="k-kbd">⌘K</span></span></div>
      <span class="k-spec__label">Reason</span>
      <div class="k-spec__row"><span class="k-tip k-tip--static">Approve the plan first</span></div>
      <span class="k-spec__label">Try it</span>
      <div class="k-spec__row" style="gap: 4px">{ib('caret-left', 'Back to projects')}{ib('magnifying-glass', 'Search')}<button class="k-iconbtn" aria-label="Command menu" data-tip="Command menu" data-tip-kbd="⌘K">{I('command')}</button>{ib('arrows-left-right', 'Swap sides')}{ib('arrow-square-out', 'Open in a new tab')}</div>
    </div>'''
write('Tooltip', spec('<!-- @dsCard group="Feedback" height=TOOLTIP_H subtitle="Label, keys, reason · the first waits, neighbours open at once" -->', tip_body), '''
# Tooltip

A tooltip names an icon-only control, shows its shortcut, or says why something is off, in a few words, after the pointer rests on it.

## Content
The control's name ("Swap sides"), its shortcut (`data-tip-kbd`), or the reason it is off ("Approve the plan first"). Never instructions, and never anything someone needs to act on.

## Motion
- **Origin-aware:** opacity and a scale from 0.97, `dur-tip` with `ease-out`, growing from the side nearest its trigger.
- The first tooltip waits 500ms. While one is open, or just after, neighbours open at once with no animation, so moving along a toolbar feels instant. The one being left disappears at once.
- Reduced motion keeps the fade and drops the scale.

## Look
`tooltip` fill, `on-tooltip` text, `radius-sm`, 12/16 at 500, `shadow-overlay`, at most 240px wide. Above the trigger, or below when there is no room.

## Accessibility
Add `data-tip` to any element and Kiln's runtime handles it: keyboard focus shows it, Esc hides it, and it is linked with `aria-describedby`. Touch shows nothing, so nothing essential lives only in a tooltip.

## Writing
Two to five words, sentence case, no full stop.

## Markup
```html
<button class="k-iconbtn" aria-label="Command menu" data-tip="Command menu" data-tip-kbd="⌘K">…</button>
```
- **Truncated text:** add `data-trunc` to anything that may be cut off with an ellipsis, on one line or by a line clamp. While it is actually cut, hovering or focusing it shows the full text as a tooltip; when it fits, nothing appears.
''')

# ---------------------------------------------------------------- TextField
tf_body = f'''    <div class="k-spec__grid k-spec__grid--top" style="max-width: 508px">
      <span class="k-spec__label">Rest</span>
      <input class="k-input" value="Harbour Clinics" aria-label="App name">
      <span class="k-spec__label">Hover</span>
      <input class="k-input is-hover" value="Harbour Clinics" aria-label="App name" tabindex="-1">
      <span class="k-spec__label">Focus</span>
      <input class="k-input is-focus" value="Harbour Clinics" aria-label="App name" tabindex="-1">
      <span class="k-spec__label">Disabled</span>
      <div class="k-input-wrap" data-tip="Set by your organisation"><input class="k-input" value="Priya Shah" aria-label="Owner" disabled></div>
      <span class="k-spec__label k-spec__label--text">Hint</span>
      <div class="k-field"><label class="k-field__label" for="tf1">Web address</label><input class="k-input" id="tf1" value="harbour-clinics" aria-describedby="tf1h"><span class="k-field__hint" id="tf1h">Lowercase letters, numbers and dashes</span></div>
      <span class="k-spec__label k-spec__label--text">Error</span>
      <div class="k-field"><label class="k-field__label" for="tf2">Web address</label><input class="k-input" id="tf2" value="Harbour Clinics!" aria-invalid="true" aria-describedby="tf2e"><span class="k-field__error" id="tf2e">{I('warning-circle', 'k-i--sm')}Use lowercase letters and dashes, like harbour-clinics</span></div>
      <span class="k-spec__label">Search</span>
      <div class="k-input-wrap">{I('magnifying-glass', 'k-i--sm')}<input class="k-input" placeholder="Search projects" aria-label="Search projects"><span class="k-input-end"><span class="k-kbds k-kbds--hint">{K('⌘', 'K')}</span></span></div>
      <span class="k-spec__label">Mono</span>
      <input class="k-input k-input--mono" value="SMTP_HOST" aria-label="Key">
      <span class="k-spec__label">Multi-line</span>
      <textarea class="k-input" placeholder="What should change?" aria-label="What should change?"></textarea>
    </div>'''
write('TextField', spec('<!-- @dsCard group="Inputs" height=TEXTFIELD_H subtitle="Rest, hover, focus, disabled · hint, error · search, mono, multi-line" -->', tf_body), '''
# TextField

A text field takes a short value that someone types, with its label above it and a hint or an error below.

## Anatomy
- **Label** above, 13/18 at 500 in `text-secondary`, 6px from the input. Every field has one; a placeholder is never the label.
- **Input:** 32px (`control-md`), `radius-md`, 14/20 text, 10px inset.
- **Hint** under the input, 12/16 in `text-muted`, linked with `aria-describedby`. Only when it changes what someone types.

## States
- **Rest:** `surface` fill with a `line-strong` edge.
- **Hover:** the edge darkens to `line-control` (`dur-hover`).
- **Focus:** the edge turns `focus` and gains a 1px ring.
- **Error:** the edge turns `danger` and the error replaces the hint, with a warning glyph. One sentence that says how to fix it. Check once typing pauses, never on every keystroke.
- **Disabled:** `surface-sunken`, `text-disabled`, and the reason in a tooltip on the field.

## Variants
- **Search** puts a 14px icon inside on the left and its shortcut on the right.
- **Mono** (`k-input--mono`) for keys and machine names.
- **Multi-line** (`textarea.k-input`) starts at 76px and resizes vertically.

## Behaviour
Clean as people type where the format is known: web addresses to lowercase and dashes, keys to UPPER_SNAKE.

## Accessibility
A real `<label for>`; hints and errors linked with `aria-describedby`; errors set `aria-invalid="true"`.

## Writing
Labels are nouns ("Web address"). Hints and errors are one short line with no full stop.

## Markup
```html
<div class="k-field">
  <label class="k-field__label" for="addr">Web address</label>
  <input class="k-input" id="addr" value="harbour-clinics" aria-describedby="addr-h">
  <span class="k-field__hint" id="addr-h">Lowercase letters, numbers and dashes</span>
</div>
```
''')

# ---------------------------------------------------------------- Switch
sw = lambda on, extra='', dis='': f'<button class="k-switch{extra}" role="switch" aria-checked="{on}" aria-label="Follow Studio"{dis}{" tabindex=\"-1\"" if extra else ""}></button>'
sw_body = f'''    <div class="k-spec__states k-spec__states--center">
      {heads('Rest', 'Pressed', 'Focus', 'Disabled')}
      <span class="k-spec__label">Off</span>{sw('false')}{sw('false', ' is-active')}{sw('false', ' is-focus')}{sw('false', '', ' disabled')}{pad(2)}
      <span class="k-spec__label">On</span>{sw('true')}{sw('true', ' is-active')}{sw('true', ' is-focus')}{sw('true', '', ' disabled')}{pad(2)}
    </div>
    <div class="k-spec__grid k-spec__grid--top">
      <span class="k-spec__label k-spec__label--text">In rows</span>
      <div class="k-spec__group" style="gap: 12px">
        <label class="k-check-row k-check-row--top"><button class="k-switch" role="switch" aria-checked="true"></button><span class="k-check-row__text">Follow Studio<span class="k-check-row__hint">Show the page I'm changing</span></span></label>
        <label class="k-check-row"><button class="k-switch" role="switch" aria-checked="false"></button>Dark preview</label>
      </div>
    </div>'''
sw_script = '''document.addEventListener('click', function (e) {
  var s = e.target.closest('.k-check-row'); if (!s) return; e.preventDefault();
  var b = s.querySelector('.k-switch'); b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'));
});'''
write('Switch', spec('<!-- @dsCard group="Inputs" height=SWITCH_H subtitle="Off and on · pressed, focus, disabled · in rows" -->', sw_body, sw_script), '''
# Switch

A switch turns one setting on or off, and the change applies at once.

## States
- **Off:** a 1.5px `line-control` outline with a thumb in the same colour.
- **On:** a `primary` track with an `on-primary` thumb. No colour for on: it stays in the neutrals, so green keeps meaning "passed".
- **Pressed:** the thumb stretches 3px toward its travel, so it feels like it gives.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** a `line` outline and a `text-disabled` thumb; on becomes `surface-active`.

## Motion
The thumb slides 12px over `dur-base` with `ease-in-out`; the track colour crossfades with it. Reduced motion keeps it: it is a state change, not decoration.

## In a row
The label sits to the right and the whole row is the target. A hint under the label only when the name alone doesn't say what changes ("Show the page I'm changing").

## Accessibility
`role="switch"` with `aria-checked`. Applies immediately; confirm with a small toast when the effect isn't visible on screen. If the change needs Save, use a checkbox.

## Markup
```html
<label class="k-check-row"><button class="k-switch" role="switch" aria-checked="false"></button>Dark preview</label>
```
''')

# ---------------------------------------------------------------- Checkbox (and radio)
cbx = lambda attrs, extra='': f'<input type="checkbox" class="k-checkbox{extra}" aria-label="Send a reminder"{attrs}>'
rdo = lambda name, attrs, extra='': f'<input type="radio" class="k-radio{extra}" name="{name}" aria-label="A little"{attrs}>'
cb_body = f'''    <div class="k-spec__states k-spec__states--center">
      {heads('Off', 'On', 'Mixed', 'Focus', 'Disabled')}
      <span class="k-spec__label">Checkbox</span>{cbx('')}{cbx(' checked')}{cbx(' data-indeterminate')}{cbx(' checked tabindex="-1"', ' is-focus')}<span class="k-spec__row">{cbx(' disabled')}{cbx(' disabled checked')}</span>{pad(1)}
      <span class="k-spec__label">Radio</span>{rdo('r0', '')}{rdo('r1', ' checked')}<span></span>{rdo('r2', ' checked tabindex="-1"', ' is-focus')}<span class="k-spec__row">{rdo('r3', ' disabled')}{rdo('r4', ' disabled checked')}</span>{pad(1)}
    </div>
    <div class="k-spec__grid k-spec__grid--top">
      <span class="k-spec__label k-spec__label--text">In rows</span>
      <div class="k-spec__group" style="gap: 12px">
        <label class="k-check-row"><input type="checkbox" class="k-checkbox" checked>Remind patients the day before</label>
        <label class="k-check-row"><input type="checkbox" class="k-checkbox">Ask why they cancel</label>
      </div>
      <span class="k-spec__label k-spec__label--text">A choice</span>
      <div class="k-spec__group" style="gap: 12px" role="radiogroup" aria-label="Demo data">
        <label class="k-check-row k-check-row--top"><input type="radio" class="k-radio" name="vol"><span class="k-check-row__text">A little<span class="k-check-row__hint">About 20 of each</span></span></label>
        <label class="k-check-row k-check-row--top"><input type="radio" class="k-radio" name="vol" checked><span class="k-check-row__text">A realistic amount<span class="k-check-row__hint">A few busy months</span></span></label>
      </div>
    </div>'''
cb_script = '''document.querySelectorAll('[data-indeterminate]').forEach(function (c) { c.indeterminate = true; });'''
write('Checkbox', spec('<!-- @dsCard group="Inputs" height=CHECKBOX_H subtitle="Checkbox and radio · real inputs · the tick draws in" -->', cb_body, cb_script), '''
# Checkbox

Checkboxes pick any number of options and radios pick exactly one; both are real `<input>` elements, styled.

## States
- **Off:** a 1.5px `line-control` edge on `surface` (3:1, because the edge is the only cue).
- **On:** a `primary` fill with an `on-primary` mark.
- **Mixed** (`indeterminate`): a bar, for "some of these".
- **Pressed:** the box scales to 0.9.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Disabled:** `surface-sunken` with a `line` edge; checked becomes `surface-active` with a `text-disabled` mark.

## Motion
The tick draws in from the left over `dur-base` (a clip-path reveal); the radio dot grows from half size. Reduced motion shows the tick at once.

## In a row
The label sits to the right and the whole row is the target. A hint under the label only when it changes the choice ("About 20 of each").

## When to use which
Checkboxes apply on Save; for a setting that applies at once, use a Switch. Radios in rows for two to five exclusive options; for answers a person compares, a Question.

## Accessibility
Real inputs inside a `<label>`; radios share a `name` inside `role="radiogroup"` with an `aria-label`.

## Markup
```html
<label class="k-check-row"><input type="checkbox" class="k-checkbox" checked>Remind patients the day before</label>
```
''')

# ---------------------------------------------------------------- Composer
def bar(left, hint='', send=True, extra=''):
    sendslot = (f'<span class="k-sendslot"><button class="k-send" aria-label="Send" data-tip="Send" data-tip-kbd="↵"{extra}>{I("arrow-up")}</button>'
                f'<button class="k-stop" data-tip="Stop" data-tip-kbd="Esc">Stop</button></span>')
    return f'<div class="k-composer__bar">{left}<span class="k-composer__hint k-kbds--hint">{hint}</span><span class="k-composer__rec"><span>0:00</span><span class="k-sr">Listening</span></span>{sendslot}</div>'
mic = f'<button class="k-iconbtn k-composer__mic" aria-label="Speak" data-tip="Speak">{I("microphone")}</button>'
clip = f'<button class="k-iconbtn" aria-label="Add images" data-tip="Add images">{I("paperclip")}</button>'
composer_body = f'''    <div class="k-spec__col">
{grp('Answering', f"""<div class="k-composer" data-demo>
        <textarea class="k-composer__input" rows="1" placeholder="Or answer in your own words" aria-label="Message"></textarea>
        {bar(mic, K('1') + '–' + K('4') + '<span>to answer</span>', extra=' disabled')}
      </div>""")}
{grp('With context', f"""<div class="k-composer">
        <div class="k-composer__chips"><span class="k-chip" data-tip="The page you're on · /settings/fees">{I('browser', 'k-i--sm')}<span class="k-chip__text">Cancellations, no-shows and late arrival fees</span><button aria-label="Remove the page" data-tip="Remove">{I('x', 'k-i--sm')}</button></span><span class="k-chip">{I('image', 'k-i--sm')}<span class="k-chip__text">clinic-front.jpg</span><button aria-label="Remove the photo" data-tip="Remove">{I('x', 'k-i--sm')}</button></span></div>
        <textarea class="k-composer__input" rows="1" aria-label="Message">Put this photo above the fees table</textarea>
        {bar(mic + clip)}
      </div>""")}
{grp('Working', f"""<div class="k-composer" data-busy>
        <textarea class="k-composer__input" rows="1" placeholder="Tell me what to change while I work" aria-label="Message"></textarea>
        {bar(mic, K('Esc') + '<span>to stop</span>')}
      </div>""")}
{grp('Listening', f"""<div class="k-composer" data-recording>
        <textarea class="k-composer__input" rows="1" aria-label="Message">Make the booking button say</textarea>
        {bar(mic.replace('"Speak"', '"Stop listening"')).replace('<span>0:00</span>', '<span>0:07</span>')}
      </div>""")}
{grp('Home', f"""<div class="k-composer k-composer--lg">
        <textarea class="k-composer__input" rows="2" placeholder="Describe the app or site you want" aria-label="Describe what to build"></textarea>
        <div class="k-composer__bar">
          <div class="k-seg k-seg--sm" role="group" aria-label="Kind"><button class="k-seg__item" aria-pressed="true">App</button><button class="k-seg__item">Website</button></div>
          <div class="k-seg k-seg--sm" role="group" aria-label="Depth"><button class="k-seg__item" data-tip="About 5 questions">Quick</button><button class="k-seg__item" aria-pressed="true" data-tip="About 10 questions">Standard</button><button class="k-seg__item" data-tip="15 to 20 questions">Thorough</button></div>
          <span class="k-sendslot"><button class="k-send" aria-label="Start" data-tip="Start" data-tip-kbd="↵">{I('arrow-up')}</button></span>
        </div>
      </div>""")}
    </div>'''
composer_script = '''document.querySelectorAll('[data-demo].k-composer').forEach(function (c) {
  var ta = c.querySelector('textarea'), send = c.querySelector('.k-send'), stop = c.querySelector('.k-stop'), mic = c.querySelector('.k-composer__mic'), hint = c.querySelector('.k-composer__hint'), idle = hint.innerHTML, t = 0, timer = 0;
  ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
  function go() { if (!ta.value.trim()) return; ta.value = ''; send.disabled = true; c.setAttribute('data-busy', ''); ta.placeholder = 'Tell me what to change while I work'; hint.innerHTML = '<span class="k-kbd">Esc</span><span>to stop</span>'; setTimeout(done, 2600); }
  function done() { c.removeAttribute('data-busy'); ta.placeholder = 'Or answer in your own words'; hint.innerHTML = idle; }
  ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } if (e.key === 'Escape' && c.hasAttribute('data-busy')) done(); });
  send.addEventListener('click', go); stop.addEventListener('click', done);
  mic.addEventListener('click', function () {
    if (c.hasAttribute('data-recording')) { c.removeAttribute('data-recording'); clearInterval(timer); return; }
    c.setAttribute('data-recording', ''); t = 0; var out = c.querySelector('.k-composer__rec span');
    out.textContent = '0:00'; timer = setInterval(function () { t++; out.textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }, 1000);
  });
});
document.addEventListener('click', function (e) { var b = e.target.closest('.k-seg__item'); if (b) b.parentNode.querySelectorAll('.k-seg__item').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); });'''
write('Composer', spec('<!-- @dsCard group="Conversation" height=COMPOSER_H subtitle="Answering, with context, working, listening, Home · type, send, speak" -->', composer_body, composer_script), '''
# Composer

The composer is where a person talks to Studio; it is pinned to the bottom of the conversation and always usable.

## States
- **Answering:** the placeholder offers typing instead of the suggested answers ("Or answer in your own words"); the hint shows 1–4.
- **With context:** chips above the text carry what Studio receives with the message: the page the person is on (path in the tooltip) and attached images. Each is removable; long names truncate at 240px.
- **Working:** Send becomes Stop in the same slot and the hint becomes Esc. Typing stays possible; never disable the composer while Studio works.
- **Listening:** the microphone fills with `danger-soft`; a red dot and a timer replace the hint. Words arrive in the text as they are heard.
- **Focus:** the edge darkens to `line-control` instead of a blue ring. The composer is focused most of the time, and a permanent ring would be noise.
- **Home (`k-composer--lg`):** 16/24 text, two lines tall, with App or Website and the depth as small segmented controls. Below about 360px the send button drops to its own line.

## Motion
Send to Stop is a crossfade with a 2px blur over `dur-base`. Sending itself never animates.

## Behaviour
↵ sends and ⇧↵ adds a line; Send is disabled only while the text is empty. The text grows up to eight lines, then scrolls.

## Simple vs Technical
Key hints hide in Simple; the keys still work.

## Accessibility
The textarea has an `aria-label`. Mic, attach, Send and Stop are labelled, with their keys in the tooltip (`data-tip-kbd`). The listening timer carries a hidden "Listening".

## Writing
The placeholder says what to do now, in the person's words; never "Type a message…". Hints only for keys the moment needs: 1–4 while a question waits, Esc while Studio works.

## Markup
```html
<div class="k-composer">
  <textarea class="k-composer__input" rows="1" placeholder="Or answer in your own words" aria-label="Message"></textarea>
  <div class="k-composer__bar">
    <button class="k-iconbtn k-composer__mic" aria-label="Speak" data-tip="Speak">…</button>
    <span class="k-composer__hint k-kbds--hint"><span class="k-kbd">1</span>–<span class="k-kbd">4</span><span>to answer</span></span>
    <span class="k-sendslot"><button class="k-send" aria-label="Send" data-tip="Send" data-tip-kbd="↵">…</button><button class="k-stop" data-tip="Stop" data-tip-kbd="Esc">Stop</button></span>
  </div>
</div>
```
''')

# ---------------------------------------------------------------- Question
def opt(i, t, d, pressed=False, extra=''):
    return f'<button class="k-option{extra}" aria-pressed="{str(pressed).lower()}" data-i="{i}"><span class="k-kbd k-kbd--hint">{i}</span><span><span class="k-option__title">{t}</span><span class="k-option__desc">{d}</span></span>{I("check", "k-option__tick")}</button>'
OPTS = [('Charge a no-show fee', "I'll add it to their next invoice."),
        ('Ask them to rebook', "I'll send them open times."),
        ('Flag them after two missed appointments in a row', 'The front desk sees it when they next book.'),
        ('Decide for me', "I'll pick what most clinics do.")]
BOOK = [('Online', "I'll add a booking page."), ('By phone', 'The front desk books them in.'), ('Decide for me', "I'll pick what most clinics do.")]
Q = 'When a patient misses an appointment, what should happen?'
q_body = f'''    <div class="k-spec__col">
{grp('Asking', f"""<div class="k-question" data-demo>
        <div class="k-question__meta"><span>Rules</span><span>·</span><span class="k-num">6 of about 10</span></div>
        <h2 class="k-question__title">{Q}</h2>
        <div class="k-options">{''.join(opt(i + 1, t, d) for i, (t, d) in enumerate(OPTS))}</div>
        <div class="k-question__foot"><button class="k-btn k-btn--ghost k-btn--sm"><span class="k-btn__label">Skip for now</span></button></div>
      </div>""")}
{grp('Hover, focus', f"""<div class="k-options">{opt(1, *BOOK[0], extra=' is-hover')}{opt(2, *BOOK[1], extra=' is-focus')}</div>""")}
{grp('Answered', f"""<div class="k-options" data-locked>{''.join(opt(i + 1, t, d, pressed=(i == 0)) for i, (t, d) in enumerate(BOOK))}</div>""")}
{grp('Collapsed', f"""<button class="k-answered">{I('check', 'k-i--sm')}<span><span class="k-answered__q" data-tip="{Q}">{Q}</span><span class="k-answered__a">Ask them to rebook</span></span></button>""")}
    </div>'''
q_script = '''document.querySelectorAll('.k-question[data-demo]').forEach(function (q) {
  var list = q.querySelector('.k-options');
  function pick(b) {
    if (list.hasAttribute('data-locked')) return;
    b.setAttribute('aria-pressed', 'true'); list.setAttribute('data-locked', '');
    setTimeout(function () { list.removeAttribute('data-locked'); b.setAttribute('aria-pressed', 'false'); }, 1800);
  }
  list.addEventListener('click', function (e) { var b = e.target.closest('.k-option'); if (b) pick(b); });
});
document.addEventListener('keydown', function (e) {
  if (!/^[1-4]$/.test(e.key) || /TEXTAREA|INPUT/.test(document.activeElement.tagName)) return;
  var q = document.querySelector('.k-question[data-demo]'); q.querySelectorAll('.k-option')[+e.key - 1].click();
});'''
write('Question', spec('<!-- @dsCard group="Conversation" height=QUESTION_H subtitle="One question, tappable answers, keys 1–4 · answered, then collapsed" -->', q_body, q_script), '''
# Question

A question asks one thing about the person's business and offers two to five answers they can tap, with typing always available in the composer below.

## Anatomy
- **Meta line:** the part of the brief it fills and a count ("Rules · 6 of about 10"), 12/16 at 500 in `text-muted`.
- **The question:** 20/26 at 500 in `ink`, about the business, never the stack ("Who will use it?", not "Which auth provider?").
- **Answers:** a title and one line that says what the answer will change ("I'll add it to their next invoice."). Long answers wrap; nothing truncates. The last is usually "Decide for me".
- **Skip for now:** a small ghost button, only when the question is optional.

## States
- **Hover:** `surface-hover` with a `line-strong` edge (`dur-hover`).
- **Pressed:** scales to 0.985 (press feedback); wide targets need a smaller press.
- **Focus:** the 2px `focus` ring at a 2px offset.
- **Answered:** the choice takes a 1.5px `ink` edge and a check; the others step back to 45% opacity while Studio writes it into the brief.
- **Collapsed:** the question leaves (fade and 4px rise, `dur-exit`) and a `k-answered` line takes its place: the question on one line in `text-muted` (truncated, full text in the tooltip) and the answer below. Click it to change the answer.

## Motion
Choosing never animates: keys and clicks land at once. The next question's answers enter staggered 35ms apart (`dur-enter`, `ease-out`).

## Simple vs Technical
The number keys hide in Simple; the keys still work.

## Accessibility
Answers are buttons with `aria-pressed`. 1–9 pick an answer while focus is not in a text field.

## Writing
One question, one sentence, ending in a question mark. Answer titles are a few words; the line under each says what Studio will do, in the first person.

## Markup
```html
<button class="k-option" aria-pressed="false"><span class="k-kbd k-kbd--hint">1</span><span><span class="k-option__title">Charge a no-show fee</span><span class="k-option__desc">I'll add it to their next invoice.</span></span><svg class="k-i k-option__tick" aria-hidden="true"><use href="#ph-check"/></svg></button>
```
''')

# ---------------------------------------------------------------- Icon
icons = sorted(json.load(open(os.path.join(HERE, '..', 'shot', 'ph-light.json'))))
cells = ''.join(f'<div class="k-spec__icon" data-tip="ph-{n}">{I(n)}<span>{n}</span></div>' for n in icons)
icon_body = f'''    <div class="k-spec__icons">{cells}</div>'''
write('Icon', spec(f'<!-- @dsCard group="Foundations" height=ICON_H width=1280 subtitle="Phosphor Light · {len(icons)} icons at 16px · filled outlines in currentColor" -->', icon_body, stack=True), f'''
# Icon

Kiln's icons are Phosphor in its Light weight: thin, filled outlines on a 256 grid that stay crisp at 16px and take the colour of their text.

## Use
`<svg class="k-i" aria-hidden="true"><use href="#ph-NAME"/></svg>`, or `Kiln.icon('NAME')` in script. Kiln's runtime adds the sprite of all {len(icons)} icons to the page.

## Sizes
16px (`k-i`) beside 14px text, 14px (`k-i--sm`) beside 12–13px text, 24px (`k-i--lg`) in empty states. Never between.

## Colour
Always `currentColor`, usually `text-muted` beside a label. Icons never get their own colours, except a status glyph beside its status word.

## Accessibility
Icons are decorative (`aria-hidden="true"`); the control around them carries the label.

## Never
Emoji, mixing sets, or icons that stand for AI (sparkles, wands, robots). Studio is shown by what it does, and by Cinder.

## Adding one
Take the Light weight from Phosphor (`@phosphor-icons/core`, `assets/light/<name>-light.svg`), drop its 256×256 transparent rect, and add it to the sprite in `bundle.js`.
''')

# Card heights, measured from the rendered specimens.
HEIGHTS = {"Button": 864, "IconButton": 222, "Segmented": 268, "Kbd": 206, "Tooltip": 221, "TextField": 604, "Switch": 250, "Checkbox": 332, "Composer": 764, "Question": 1002, "Icon": 1896}
for comp in ['Button', 'IconButton', 'Segmented', 'Kbd', 'Tooltip', 'TextField', 'Switch', 'Checkbox', 'Composer', 'Question', 'Icon']:
    p = os.path.join(ROOT, comp, 'preview.html'); s = open(p).read()
    open(p, 'w').write(s.replace(f'height={comp.upper()}_H', f'height={HEIGHTS.get(comp, 600)}'))
print('ok')
