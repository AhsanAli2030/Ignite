/* Studio screens: shared frame behaviour. Load in <head> AFTER kiln/bundle.js:
   <script src="kiln/bundle.js"></script><script src="shell.js"></script>
   - remembers the theme and Simple/Technical across screens
   - Shell.topbar({ state, view, name, links }) returns the workspace top bar (Kiln TopBar markup), the same on every screen
   - [data-detail="simple|technical"] switches the view everywhere; ⇧⌘T toggles it
   - [data-swap] or ⌘\ swaps the conversation and the panel (layout animation)
   - [data-go="file.html"] navigates; [ and ] step through the screens; the review bar at the bottom lists them all
   - [data-tab-btn="chat|panel"] switches the phone tabs */
(function () {
  var SCREENS = [
    ['home-first.html', 'Home · first visit'], ['home.html', 'Home'], ['signin.html', 'Sign in'],
    ['interview-v2.html', 'Interview · brief and map'], ['interview.html', 'Interview'], ['interview-a.html', 'Interview · A, the brief grows'], ['interview-b.html', 'Interview · B, focus'], ['interview-c.html', 'Interview · C, conversation'], ['brief-ready.html', 'Brief ready'],
    ['planning.html', 'Planning'], ['plan-ready.html', 'Plan ready'], ['site-plan.html', 'Website plan'],
    ['building.html', 'Building'], ['first-build.html', 'First build'],
    ['live.html', 'Live app'], ['needs-help.html', 'Needs help'], ['asleep.html', 'Preview asleep'],
    ['technical-plan.html', 'Technical · plan'], ['technical-build.html', 'Technical · build'],
    ['settings.html', 'Settings'], ['mobile.html', 'Phone'], ['cinder-live.html', 'Cinder playground'],
  ];
  var root = document.documentElement;
  function get(k, d) { try { return localStorage.getItem('studio-screens-' + k) || d; } catch (e) { return d; } }
  function put(k, v) { try { localStorage.setItem('studio-screens-' + k, v); } catch (e) {} }
  root.dataset.theme = get('theme', 'dark');
  root.dataset.view = get('view', 'simple');

  function here() { var f = location.pathname.split('/').pop() || 'index.html'; for (var i = 0; i < SCREENS.length; i++) if (SCREENS[i][0] === f) return i; return -1; }
  function go(file) { location.href = file; }

  /* ---- the top bar ---- */
  var LOCKS = {
    drafting:     { plan: 'Approve the brief first', build: 'Approve the plan first', app: 'Nothing built yet' },
    planning:     { build: 'Approve the plan first', app: 'Nothing built yet' },
    'plan-ready': { build: 'Approve the plan first', app: 'Nothing built yet' },
    building:     { app: 'Nothing built yet' },
    failed:       { app: 'Nothing built yet' },
    live:         {},
  };
  var LIVE = { planning: 'plan', building: 'build' };
  var LINKS = { brief: 'interview.html', plan: 'plan-ready.html', build: 'building.html', app: 'live.html' };
  function I(n, c) { return '<svg class="k-i' + (c ? ' ' + c : '') + '" aria-hidden="true"><use href="#ph-' + n + '"/></svg>'; }
  function topbar(o) {
    o = o || {}; var state = o.state || 'drafting', view = o.view || 'brief', locks = LOCKS[state] || {}, links = Object.assign({}, LINKS, o.links || {});
    var seg = ['brief', 'plan', 'build', 'app'].map(function (k) {
      var label = k === 'app' ? (o.site ? 'Site' : 'App') : k[0].toUpperCase() + k.slice(1);
      if (locks[k]) return '<button class="k-seg__item" aria-disabled="true" data-tip="' + locks[k] + '">' + label + '</button>';
      var dot = LIVE[state] === k ? '<span class="k-live"></span>' : '';
      return '<button class="k-seg__item" data-go="' + links[k] + '"' + (k === view ? ' aria-pressed="true"' : '') + '>' + dot + label + '</button>';
    }).join('');
    var tech = root.dataset.view === 'technical';
    return '<header class="k-topbar">' +
      '<div class="k-topbar__left">' +
        '<button class="k-iconbtn" aria-label="All projects" data-tip="All projects" data-go="home.html">' + I('caret-left') + '</button>' +
        '<button class="k-topbar__crumb" aria-haspopup="dialog" aria-expanded="false"><span class="k-topbar__name" data-trunc>' + (o.name || 'Harbour Clinics') + '</span>' + I('caret-down', 'k-i--sm') + '</button>' +
        (state === 'live' ? '<button class="k-iconbtn" aria-label="Versions" data-tip="Versions">' + I('clock-counter-clockwise') + '</button>' : '') +
      '</div>' +
      '<div class="k-seg" role="group" aria-label="View">' + seg + '</div>' +
      '<div class="k-topbar__right">' +
        '<button class="k-iconbtn" aria-label="Search" data-tip="Search" data-tip-kbd="⌘K">' + I('magnifying-glass') + '</button>' +
        '<div class="k-seg k-seg--sm k-topbar__detail" role="group" aria-label="Detail" data-tip="Simple or Technical" data-tip-kbd="⇧⌘T">' +
          '<button class="k-seg__item" data-detail="simple" aria-pressed="' + !tech + '">Simple</button>' +
          '<button class="k-seg__item" data-detail="technical" aria-pressed="' + tech + '">Technical</button></div>' +
        '<button class="k-iconbtn" aria-label="Swap sides" data-tip="Swap sides" data-tip-kbd="⌘\\" data-swap>' + I('arrows-left-right') + '</button>' +
        '<div class="k-menu-anchor"><button class="k-topbar__avatar" aria-label="Account" aria-haspopup="menu" aria-expanded="false" data-shell-account>AR</button></div>' +
      '</div></header>';
  }

  /* ---- behaviour ---- */
  function setView(v) {
    root.dataset.view = v; put('view', v);
    document.querySelectorAll('[data-detail]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-detail') === v)); });
    document.dispatchEvent(new CustomEvent('shell:view', { detail: v }));
  }
  function setTheme(t) { root.dataset.theme = t; put('theme', t); document.querySelectorAll('[data-shell-theme]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-shell-theme') === t)); }); }
  function swap() {
    var body = document.querySelector('.s-body'); if (!body) return;
    var kids = [].slice.call(body.children).filter(function (k) { return k.matches('.s-convo, .s-panel'); }), first = kids.map(function (k) { return k.getBoundingClientRect(); });
    body.classList.toggle('is-swapped'); put('swapped', body.classList.contains('is-swapped') ? '1' : '');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    kids.forEach(function (k, i) { var last = k.getBoundingClientRect(); k.animate([{ transform: 'translateX(' + (first[i].left - last.left) + 'px)' }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.77,0,.175,1)' }); });
  }
  /* the account menu: the tools that leave the bar on phones, plus theme and sign out */
  function accountMenu(btn) {
    var open = document.querySelector('.s-account[data-open]');
    if (open) { open.removeAttribute('data-open'); btn.setAttribute('aria-expanded', 'false'); return; }
    var other = document.querySelector('[role="menu"][aria-label="Account"]:not(.s-account)'); if (other) return;   // a screen with its own menu keeps it
    var m = btn.parentNode.querySelector('.s-account');
    if (!m) {
      var item = function (icon, label, attr, kbd) { return '<button class="k-menu__item" role="menuitem" ' + attr + '>' + I(icon) + '<span class="k-menu__label">' + label + '</span>' + (kbd ? '<span class="k-kbd">' + kbd + '</span>' : '') + '</button>'; };
      btn.insertAdjacentHTML('afterend', '<div class="k-menu k-menu--end s-account" role="menu" aria-label="Account">' +
        item('magnifying-glass', 'Search', 'data-shell-noop', '⌘K') + item('arrows-left-right', 'Swap sides', 'data-swap', '') +
        '<div class="k-menu__sep" role="separator"></div>' +
        item('moon', 'Dark theme', 'data-shell-theme="dark"', '') + item('sun', 'Light theme', 'data-shell-theme="light"', '') +
        '<div class="k-menu__sep" role="separator"></div>' + item('sign-out', 'Sign out', 'data-go="signin.html"', '') + '</div>');
      m = btn.parentNode.querySelector('.s-account');
    }
    m.setAttribute('data-open', ''); btn.setAttribute('aria-expanded', 'true');
  }
  document.addEventListener('click', function (e) {
    var acct = e.target.closest('[data-shell-account]'); if (acct) { accountMenu(acct); return; }
    var openMenu = document.querySelector('.s-account[data-open]');
    if (openMenu && !e.target.closest('.s-account')) { openMenu.removeAttribute('data-open'); var ab = document.querySelector('[data-shell-account]'); if (ab) ab.setAttribute('aria-expanded', 'false'); }
    else if (openMenu && e.target.closest('.k-menu__item')) setTimeout(function () { openMenu.removeAttribute('data-open'); }, 0);
    var t = e.target.closest('[data-detail]'); if (t && !t.closest('[data-local-detail]')) { setView(t.getAttribute('data-detail')); return; }
    t = e.target.closest('[data-swap]'); if (t) { swap(); return; }
    t = e.target.closest('[data-shell-theme]'); if (t) { setTheme(t.getAttribute('data-shell-theme')); return; }
    t = e.target.closest('[data-go]'); if (t && !t.getAttribute('aria-disabled')) { e.preventDefault(); go(t.getAttribute('data-go')); return; }
    t = e.target.closest('[data-tab-btn]'); if (t) { var b = document.querySelector('.s-body'); if (b) b.dataset.tab = t.getAttribute('data-tab-btn'); t.parentNode.querySelectorAll('[data-tab-btn]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); }); var th = document.querySelector('.s-thread'); if (t.getAttribute('data-tab-btn') === 'chat' && th) requestAnimationFrame(function () { th.scrollTop = th.scrollHeight; }); }
  });
  document.addEventListener('keydown', function (e) {
    var typing = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
    if (e.key === 'Escape') { var om = document.querySelector('.s-account[data-open]'); if (om) { om.removeAttribute('data-open'); var ab = document.querySelector('[data-shell-account]'); if (ab) { ab.setAttribute('aria-expanded', 'false'); ab.focus(); } return; } }
    if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 't') { e.preventDefault(); setView(root.dataset.view === 'technical' ? 'simple' : 'technical'); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === '\\') { e.preventDefault(); swap(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    var i = here();
    if (e.key === ']' && i >= 0 && i < SCREENS.length - 1) go(SCREENS[i + 1][0]);
    if (e.key === '[' && i > 0) go(SCREENS[i - 1][0]);
  });

  /* ---- the review bar ---- */
  function review() {
    var i = here(), bar = document.createElement('nav');
    bar.className = 's-review'; bar.setAttribute('aria-label', 'Screens');
    bar.innerHTML = '<a href="index.html">All screens</a>' +
      '<select aria-label="Jump to a screen">' + SCREENS.map(function (s, j) { return '<option value="' + s[0] + '"' + (j === i ? ' selected' : '') + '>' + (j + 1) + '. ' + s[1] + '</option>'; }).join('') + '</select>' +
      '<button data-step="-1"' + (i <= 0 ? ' disabled' : '') + '>Previous</button><button data-step="1"' + (i < 0 || i >= SCREENS.length - 1 ? ' disabled' : '') + '>Next</button>' +
      '<span class="grow"></span><span class="s-review__hint">[ and ] step through · ⇧⌘T Simple or Technical</span>' +
      '<button data-shell-theme="dark">Dark</button><button data-shell-theme="light">Light</button>';
    bar.querySelector('select').addEventListener('change', function (e) { go(e.target.value); });
    bar.addEventListener('click', function (e) { var b = e.target.closest('[data-step]'); if (b) go(SCREENS[i + (+b.getAttribute('data-step'))][0]); });
    document.body.appendChild(bar); setTheme(root.dataset.theme);
  }
  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('[data-shell-topbar]').forEach(function (el) { el.outerHTML = topbar(JSON.parse(el.getAttribute('data-shell-topbar') || '{}')); });
    var body = document.querySelector('.s-body'); if (body && get('swapped', '')) body.classList.add('is-swapped');
    var tabs = document.querySelector('.s-tabs');   // on phones Simple/Technical stays visible, beside the tabs
    if (tabs && !tabs.querySelector('[data-detail]')) tabs.insertAdjacentHTML('beforeend', '<div class="k-seg k-seg--sm" role="group" aria-label="Detail"><button class="k-seg__item" data-detail="simple">Simple</button><button class="k-seg__item" data-detail="technical">Technical</button></div>');
    setView(root.dataset.view);
    if (!document.body.hasAttribute('data-no-review')) review();
  });
  window.Shell = { screens: SCREENS, go: go, topbar: topbar, setView: setView, setTheme: setTheme, swap: swap };
})();
