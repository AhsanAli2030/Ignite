# writes planning.html and plan-ready.html (they share the thread's history and the composer)
import re, os
S = '/tmp/claude-1000/-home-festerduck-dev-chi-CodeCraftStarter/09b685bb-008a-440a-b337-40d8bfd0c5a1/scratchpad'
ck = '<svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-check"/></svg>'
def ans(q, a): return f'<button class="k-answered">{ck}<span><span class="k-answered__q" data-trunc>{q}</span><span class="k-answered__a" data-trunc>{a}</span></span></button>'
HISTORY = '\n        '.join([
  '<div class="s-planning-answers">' + ''.join([
    ans('What should the app be called?', 'Harbour Clinics'),
    ans('Who will use it?', 'Front desk, physios, the operations manager and patients'),
    ans('When is an online booking confirmed?', 'Once a £20 deposit is paid'),
    ans('What should a physio see first each morning?', 'Today’s patients, in order'),
    ans('What should Harbour feel like?', 'Clinical but warm, with big touch targets'),
  ]) + '</div>',
  '<div class="k-approval" data-state="done" data-kind="brief" role="group" aria-label="Brief"><div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title">The brief is ready to plan</h3><p class="k-approval__meta"><span class="k-num">88%</span> covered · nothing blocking · version <span class="k-num">2</span></p></div></div></div>'
  f'<div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it" data-go="brief-ready.html">{ck}<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version <span class="k-num">2</span></span></span></span></button></div></div>',
])
STUDIO = '<div class="k-msg"><p class="k-msg__text">I’m setting up the places your app keeps things first, so you can see the shape of it before I draw any screens.</p></div>'
def composer(busy):
    hint = '<span class="k-kbd">Esc</span><span>to stop</span>' if busy else '<span class="k-kbd">⌘</span><span class="k-kbd">↵</span><span>to approve</span>'
    ph = 'Tell me what to change while I work' if busy else 'Ask for a change, like an emergency contact'
    return (f'<div class="k-composer"{" data-busy" if busy else ""}>'
      f'<textarea class="k-composer__input" rows="1" placeholder="{ph}" aria-label="Message"></textarea>'
      '<div class="k-composer__bar"><button class="k-iconbtn k-composer__mic" aria-label="Speak" data-tip="Speak"><svg class="k-i" aria-hidden="true"><use href="#ph-microphone"/></svg></button>'
      f'<span class="k-composer__hint k-kbds--hint">{hint}</span><span class="k-composer__rec"><span>0:00</span><span class="k-sr">Listening</span></span>'
      '<span class="k-sendslot"><button class="k-send" aria-label="Send" data-tip="Send" data-tip-kbd="↵" disabled><svg class="k-i" aria-hidden="true"><use href="#ph-arrow-up"/></svg></button><button class="k-stop" data-tip="Stop" data-tip-kbd="Esc">Stop</button></span></div></div>')

def page(title, topbar, panel, studio, busy, script, extra_head=''):
    return f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio · {title}</title>
<link rel="stylesheet" href="kiln/tokens.css"><link rel="stylesheet" href="kiln/bundle.css"><link rel="stylesheet" href="shell.css">
<!-- the app's own faces, for the look specimen only -->
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500;6..72,600&family=Nunito+Sans:wght@400;600&family=Nunito:wght@600;700&family=Source+Sans+3:wght@400;600&display=swap">
<link rel="stylesheet" href="assets/planning-kit.css">
<script src="kiln/bundle.js"></script><script src="shell.js"></script><script src="assets/planning-kit.js"></script>{extra_head}
</head>
<body class="k-root">
<div class="s-app">
  <div data-shell-topbar='{topbar}'></div>
  <div class="s-body">
    <section class="s-convo" aria-label="Conversation">
      <div class="s-thread">
        {HISTORY}
        {studio}
      </div>
      <div class="s-composer">{composer(busy)}</div>
    </section>
    <section class="s-panel" aria-label="Plan">{panel}</section>
  </div>
  <div class="s-tabs"><div class="k-seg"><button class="k-seg__item" data-tab-btn="chat">Conversation</button><button class="k-seg__item" data-tab-btn="panel" aria-pressed="true">Plan</button></div></div>
</div>
<script>{script}</script>
</body>
</html>
'''

# planning: the approved brief is on screen first, then crossfades to the stage
brief = open(f'{S}/briefpanel.html').read()
brief = brief.replace(' style="height:720px"', '', 1)
brief = brief.replace('<span class="k-briefpanel__meta">Version 2</span>', '<span class="k-briefpanel__meta">Version 2 · approved</span>', 1)
brief = brief.replace('<b class="k-coverage__num k-num">90%</b>', '<b class="k-coverage__num k-num">88%</b>', 1).replace('--k-v:0.9"', '--k-v:0.88"', 1)
# the approved brief lists the one set of Harbour Clinics pages (SCREENS.md), with nothing left to advise
i = brief.find('Today, by clinic'); a0 = brief.rfind('<section class="k-briefsection"', 0, i); b0 = brief.find('</section>', i) + 10
pages = [('Today', 'Front desk', 'dashboard'), ('My day', 'Physio', 'list'), ('Appointments', 'Front desk', 'calendar'), ('Patients', 'Front desk', 'list'),
         ('Clinics', 'Operations manager', 'dashboard'), ('Invoices', 'Front desk', 'list'), ('Book online', 'Patient', 'public'), ('Sign in', 'Everyone', 'form')]
tiles = ''.join(f'<li><button type="button" class="k-briefsection__tile" style="--k-i:{n}"><span class="k-briefsection__tile-title">{t}</span><span class="k-briefsection__tile-sub">{w}</span><span class="k-briefsection__tile-tech">{k}</span></button></li>' for n, (t, w, k) in enumerate(pages))
brief = brief[:a0] + ('<section class="k-briefsection"><div class="k-briefsection__row"><h3 class="k-briefsection__label"><svg class="k-i" aria-hidden="true"><use href="#ph-app-window"/></svg><span>Screens</span><span class="k-live k-briefsection__live" aria-hidden="true"></span></h3>'
  f'<div class="k-briefsection__content" aria-live="polite"><ul class="k-briefsection__tiles">{tiles}</ul></div></div></section>') + brief[b0:]
open(f'{S}/screens/planning.html', 'w').write(page('Planning', '{"state":"planning","view":"plan"}', brief, '', True,
  "document.addEventListener('DOMContentLoaded', function () { PlanKit.planning(); });"))
open(f'{S}/screens/plan-ready.html', 'w').write(page('Plan ready', '{"state":"plan-ready","view":"plan"}', '', STUDIO, False,
  "document.addEventListener('DOMContentLoaded', function () { PlanKit.ready(); });"))
print('ok')
