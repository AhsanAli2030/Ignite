/* Studio screens: shared frame behaviour. Load in <head> AFTER kiln/bundle.js:
   <script src="kiln/bundle.js"></script><script src="shell.js"></script>
   - remembers the theme and Simple/Technical across screens
   - Shell.topbar({ state, view, name, links }) returns the workspace top bar (Kiln TopBar markup), the same on every screen
   - [data-detail="simple|technical"] switches the view everywhere; ⇧⌘T toggles it
   - [data-swap] or ⌘\ swaps the conversation and the panel (layout animation)
   - Shell.split() makes panes resizable and foldable; the conversation and the panel are one split on every workspace screen.
     The top bar's Layout menu folds and opens panes, swaps sides and resets the layout
   - [data-go="file.html"] navigates; [ and ] step through the screens; the review bar at the bottom lists them all
   - [data-tab-btn="chat|panel"] switches the phone tabs */
(function () {
  var SCREENS = [   // the flow, in order; earlier explorations last
    ['home-first.html', 'Home · first visit'], ['home.html', 'Home'], ['signin.html', 'Sign in'],
    ['interview-v2.html', 'Interview'],
    ['planning.html', 'Planning'], ['plan-ready.html', 'Plan ready'], ['site-plan.html', 'Website plan'],
    ['building.html', 'Building'], ['first-build.html', 'First build'], ['needs-help.html', 'Needs help'],
    ['live.html', 'Live app'], ['asleep.html', 'Preview asleep'],
    ['technical-plan.html', 'Technical · plan'], ['technical-build.html', 'Technical · build'],
    ['settings.html', 'Settings'], ['mobile.html', 'Phone'], ['cinder-live.html', 'Cinder playground'],
    ['interview-a.html', 'Earlier · interview A'], ['interview-b.html', 'Earlier · interview B'], ['interview-c.html', 'Earlier · interview C'],
    ['interview.html', 'Earlier · interview, first version'], ['brief-ready.html', 'Earlier · brief ready'],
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
  var LINKS = { brief: 'interview-v2.html#ready', plan: 'plan-ready.html', build: 'building.html', app: 'live.html' };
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
        '<div class="k-menu-anchor"><button class="k-iconbtn" aria-label="Layout" data-tip="Layout" aria-haspopup="menu" aria-expanded="false" data-shell-layout>' + I('columns') + '</button></div>' +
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
    var kids = [].slice.call(body.children).filter(function (k) { return k.matches('.s-convo, .s-panel, .k-rail') && k.getClientRects().length; }), first = kids.map(function (k) { return k.getBoundingClientRect(); });
    body.classList.toggle('is-swapped'); put('swapped', body.classList.contains('is-swapped') ? '1' : '');
    if (bodySplit) bodySplit.apply();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    kids.forEach(function (k, i) { var last = k.getBoundingClientRect(); k.animate([{ transform: 'translateX(' + (first[i].left - last.left) + 'px)' }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.77,0,.175,1)' }); });
  }
  /* ---- panes: drag an edge to resize, drag past a pane's minimum to fold it into a rail, double-click an edge to put it back.
     Shell.split(container, { key, a, b, kind: 'gap'|'line', min: { a, b }, def, fold: { a|b: { icon, label, foot } }, label, swapped, initial })
     a has the width (def until dragged), b takes the rest; only the sides in fold can fold, and one at a time. Sizes are remembered
     per key. A split that can't fit both minimums folds b (or a) by itself until there is room again. Fires shell:panes on a fold. */
  var RAIL = 40, SPLITS = [], bodySplit = null, desk = matchMedia('(min-width: 761px)');
  var RM = matchMedia('(prefers-reduced-motion: reduce)');
  function reveal(el) { if (el && el.animate) el.animate(RM.matches ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' }); }
  function panesChanged() {
    SPLITS.forEach(function (s) { s.apply(); });
    document.querySelectorAll('[data-pane-toggle]').forEach(function (b) { var k = b.getAttribute('data-pane-toggle').split(':'), s = SPLITS.filter(function (x) { return x.key === k[0]; })[0]; if (s) b.setAttribute('aria-checked', String(!s.folded(k[1]))); });
    document.dispatchEvent(new CustomEvent('shell:panes'));
  }
  function split(el, o) {
    var H = o.kind === 'line' ? 1 : 8, auto = null, rails = {}, sides = { a: o.a, b: o.b }, dragging = false, st;
    try { st = JSON.parse(get('pane-' + o.key, 'null')); } catch (e) {}
    st = st || (o.initial && o.initial()) || {};   // the first visit's layout is a suggestion; it is kept once someone changes it
    el.setAttribute('data-split', o.key);
    var h = document.createElement('div');
    h.className = 'k-split k-split--' + (o.kind || 'gap'); h.tabIndex = 0;
    h.setAttribute('role', 'separator'); h.setAttribute('aria-orientation', 'vertical'); h.setAttribute('aria-label', o.label);
    h.setAttribute('aria-valuemin', '0'); h.setAttribute('aria-valuemax', '100');
    o.a.after(h);
    ['a', 'b'].forEach(function (s) {
      var f = o.fold[s]; if (!f) return;
      var r = document.createElement('button');
      r.type = 'button'; r.className = 'k-rail' + (o.kind === 'line' ? ' k-rail--in' : ''); r.hidden = true; r.setAttribute('aria-label', f.label);
      r.innerHTML = '<span class="k-rail__icon" data-tip="' + f.label + '">' + I(f.icon) + '</span>' + (f.foot ? '<span class="k-rail__foot"></span>' : '');
      r.addEventListener('click', function () { api.open(s); });
      el.appendChild(r); rails[s] = r;
    });
    function mins() { return { a: o.min.a, b: typeof o.min.b === 'function' ? o.min.b() : o.min.b }; }
    function fold() { return st.fold || auto; }
    function sw() { return !!(o.swapped && o.swapped()); }
    function box() { var r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); }
    function apply() {
      var f = fold(), m = mins(), s = sw();
      var A = f === 'a' ? RAIL + 'px' : f === 'b' ? 'minmax(0, 1fr)' : 'minmax(' + m.a + 'px, ' + (st.w ? st.w + 'px' : o.def) + ')';
      var B = f === 'b' ? RAIL + 'px' : 'minmax(' + (f ? 0 : m.b) + 'px, 1fr)';
      el.style.setProperty('--split-cols', (s ? [B, H + 'px', A] : [A, H + 'px', B]).join(' '));
      ['a', 'b'].forEach(function (k) {
        var ord = (k === 'a') !== s ? 1 : 3;
        sides[k].style.order = ord; sides[k].toggleAttribute('data-folded', f === k);
        if (rails[k]) { rails[k].style.order = ord; rails[k].hidden = f !== k; if (f !== k) live(k, false); }
      });
      h.style.order = 2;
      h.setAttribute('aria-valuenow', f === 'a' ? 0 : f === 'b' ? 100 : st.w && box() ? Math.round(st.w / box() * 100) : 50);
    }
    function save() { put('pane-' + o.key, JSON.stringify({ w: st.w || null, fold: st.fold || null })); }
    function set(f, w, keep) {
      var was = fold();
      st.fold = f || null; if (w !== undefined) st.w = w; auto = null;
      apply(); if (!keep) save();
      var now = fold();
      if (now !== was) { if (was && !dragging) reveal(sides[was]); panesChanged(); }
    }
    function decide(pA) {   // pA: where the edge would leave a. Short of half a minimum the pane folds; short of the minimum it holds there
      var m = mins(), t = box(), pB = t - H - pA;
      if (o.fold.a && pA < m.a / 2) return ['a'];
      if (o.fold.b && pB < m.b / 2) return ['b'];
      return [null, Math.round(Math.max(m.a, Math.min(pA, t - H - m.b)))];
    }
    function widthA() { var f = fold(); return f === 'a' ? RAIL : f === 'b' ? box() - H - RAIL : sides.a.getBoundingClientRect().width; }
    h.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !desk.matches) return;
      e.preventDefault(); h.setPointerCapture(e.pointerId);
      dragging = true; h.setAttribute('data-dragging', ''); root.classList.add('k-resizing');
      var x0 = e.clientX, a0 = widthA(), w0 = st.w || null, dir = sw() ? -1 : 1;
      function move(ev) { var d = decide(a0 + (ev.clientX - x0) * dir); set(d[0], d[0] ? w0 : d[1], true); }   // folded on the way: it opens again at the width it had
      function up() {
        h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
        dragging = false; h.removeAttribute('data-dragging'); root.classList.remove('k-resizing'); save();
      }
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
    });
    h.addEventListener('dblclick', function () { set(null, null); reveal(sides.a); reveal(sides.b); });
    h.addEventListener('keydown', function (e) {   // the window-splitter pattern: arrows move it, Enter folds or opens its pane
      var dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (dir) { e.preventDefault(); var d = decide(widthA() + dir * (sw() ? -1 : 1) * (e.shiftKey ? 64 : 16)); set(d[0], d[1]); return; }
      if (e.key === 'Enter') { e.preventDefault(); set(fold() ? null : o.fold.a ? 'a' : 'b'); }
    });
    function fit() {   // too narrow for both minimums: fold by itself, and open again when there is room
      var want = null;
      if (desk.matches && !st.fold) { var m = mins(); if (box() < m.a + H + m.b) want = o.fold.b ? 'b' : o.fold.a ? 'a' : null; }
      if (want !== auto) { var was = fold(); auto = want; apply(); if (fold() !== was) panesChanged(); }
    }
    function live(k, on) {   // an ember dot on a folded pane's rail while Studio writes there
      var r = rails[k]; if (!r) return; var ic = r.firstChild, d = ic.querySelector('.k-live');
      if (on && !d && fold() === k) ic.insertAdjacentHTML('beforeend', '<span class="k-live" aria-hidden="true"></span>');
      if (!on && d) d.remove();
    }
    var api = {
      key: o.key, el: el, o: o, apply: apply, live: live,
      side: function (pane) { return pane === o.a ? 'a' : pane === o.b ? 'b' : null; },
      folded: function (k) { return fold() === k; },
      min: function () { var m = mins(), f = fold(); return f === 'a' ? RAIL + H + m.b : f === 'b' ? m.a + H + RAIL : m.a + H + m.b; },
      open: function (k) { var f = fold(); if (f !== k) return; if (auto === k && o.fold[k === 'a' ? 'b' : 'a']) set(k === 'a' ? 'b' : 'a'); else set(null); },   // no room for both: the other one folds
      toggle: function (k) { if (fold() === k) api.open(k); else set(k); },
      reset: function () { var i = (o.initial && o.initial()) || {}; set(i.fold || null, null); try { localStorage.removeItem('studio-screens-pane-' + o.key); } catch (e) {} },
    };
    SPLITS.push(api); apply();
    if ('ResizeObserver' in window) new ResizeObserver(fit).observe(el);
    desk.addEventListener('change', fit);
    return api;
  }
  function paneOf(pane) { for (var i = 0; i < SPLITS.length; i++) { var k = SPLITS[i].side(pane); if (k) return [SPLITS[i], k]; } return null; }
  function paneLive(pane, on) { var p = paneOf(pane); if (p) p[0].live(p[1], on); }
  function unfold(pane) { var p = paneOf(pane); if (p) p[0].open(p[1]); }

  /* ---- the top bar's menus: Layout (the panes, swap, reset) and Account (the tools that leave the bar on phones, theme, sign out) ---- */
  function closeMenus(focus) {
    document.querySelectorAll('.s-pop[data-open]').forEach(function (m) {
      m.removeAttribute('data-open'); var b = m.parentNode.querySelector('[aria-haspopup="menu"]');
      if (b) { b.setAttribute('aria-expanded', 'false'); if (focus) b.focus(); }
    });
  }
  function pop(btn, cls, html) {
    var m = btn.parentNode.querySelector('.' + cls), was = m && m.hasAttribute('data-open');
    closeMenus(); if (was) return;
    if (!m) { btn.insertAdjacentHTML('afterend', '<div class="k-menu k-menu--end s-pop ' + cls + '" role="menu" aria-label="' + btn.getAttribute('aria-label') + '"></div>'); m = btn.parentNode.querySelector('.' + cls); }
    m.innerHTML = html();   // built on open, so it shows things as they are now
    m.setAttribute('data-open', ''); btn.setAttribute('aria-expanded', 'true');
  }
  function kbds(keys) { return '<span class="k-menu__end"><span class="k-kbds k-kbds--hint">' + keys.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join('') + '</span></span>'; }
  function item(icon, label, attr, keys) { return '<button class="k-menu__item" role="menuitem" ' + attr + '>' + I(icon) + '<span class="k-menu__label">' + label + '</span>' + (keys ? kbds(keys) : '') + '</button>'; }
  var SEP = '<div class="k-menu__sep" role="separator"></div>';
  function layoutMenu() {
    var rows = SPLITS.slice().sort(function (x, y) { return (x === bodySplit ? 0 : 1) - (y === bodySplit ? 0 : 1); }).map(function (s) {
      return ['a', 'b'].filter(function (k) { return s.o.fold[k]; }).map(function (k) {
        return '<button class="k-menu__item" role="menuitemcheckbox" aria-checked="' + !s.folded(k) + '" data-pane-toggle="' + s.key + ':' + k + '" data-keep>' +
          '<span class="k-menu__lead">' + I('check', 'k-menu__check') + '</span><span class="k-menu__label">' + s.o.fold[k].label + '</span></button>';
      }).join('');
    }).join('');
    return rows + (rows ? SEP : '') + item('arrows-left-right', 'Swap sides', 'data-swap', ['⌘', '\\']) + item('arrow-counter-clockwise', 'Reset layout', 'data-pane-reset', null);
  }
  function accountMenu(btn) {
    var other = document.querySelector('[role="menu"][aria-label="Account"]:not(.s-account)'); if (other) return;   // a screen with its own menu keeps it
    pop(btn, 's-account', function () {
      return item('magnifying-glass', 'Search', 'data-shell-noop', ['⌘', 'K']) + item('arrows-left-right', 'Swap sides', 'data-swap', null) + SEP +
        item('moon', 'Dark theme', 'data-shell-theme="dark"', null) + item('sun', 'Light theme', 'data-shell-theme="light"', null) + SEP +
        item('sign-out', 'Sign out', 'data-go="signin.html"', null);
    });
  }
  document.addEventListener('click', function (e) {
    var acct = e.target.closest('[data-shell-account]'); if (acct) { accountMenu(acct); return; }
    var lay = e.target.closest('[data-shell-layout]'); if (lay) { pop(lay, 's-layout', layoutMenu); return; }
    var openMenu = document.querySelector('.s-pop[data-open]');
    if (openMenu && !e.target.closest('.s-pop')) closeMenus();
    else if (openMenu && e.target.closest('.k-menu__item:not([data-keep])')) setTimeout(closeMenus, 0);
    var pt = e.target.closest('[data-pane-toggle]');
    if (pt) { var pk = pt.getAttribute('data-pane-toggle').split(':'); SPLITS.forEach(function (s) { if (s.key === pk[0]) s.toggle(pk[1]); }); return; }
    if (e.target.closest('[data-pane-reset]')) { SPLITS.forEach(function (s) { s.reset(); }); return; }
    var t = e.target.closest('[data-detail]'); if (t && !t.closest('[data-local-detail]')) { setView(t.getAttribute('data-detail')); return; }
    t = e.target.closest('[data-swap]'); if (t) { swap(); return; }
    t = e.target.closest('[data-shell-theme]'); if (t) { setTheme(t.getAttribute('data-shell-theme')); return; }
    t = e.target.closest('[data-go]'); if (t && !t.getAttribute('aria-disabled')) { e.preventDefault(); go(t.getAttribute('data-go')); return; }
    t = e.target.closest('[data-tab-btn]'); if (t) { var b = document.querySelector('.s-body'); if (b) b.dataset.tab = t.getAttribute('data-tab-btn'); t.parentNode.querySelectorAll('[data-tab-btn]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === t)); }); var th = document.querySelector('.s-thread'); if (t.getAttribute('data-tab-btn') === 'chat' && th) requestAnimationFrame(function () { th.scrollTop = th.scrollHeight; }); }
  });
  document.addEventListener('keydown', function (e) {
    var typing = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
    if (e.key === 'Escape' && document.querySelector('.s-pop[data-open]')) { closeMenus(true); return; }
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
    var convo = body && body.querySelector(':scope > .s-convo'), panelEl = body && body.querySelector(':scope > .s-panel');
    if (convo && panelEl) bodySplit = split(body, {   // the conversation keeps its width across every screen
      key: 'chat', a: convo, b: panelEl, kind: 'gap', def: 'var(--chat-width)', label: 'Resize the conversation',
      min: { a: 320, b: function () { var s = SPLITS.filter(function (x) { return panelEl.contains(x.el); })[0]; return s ? s.min() : 400; } },
      fold: { a: { icon: 'chat-circle', label: 'Conversation', foot: true } },
      swapped: function () { return body.classList.contains('is-swapped'); },
    });
    var tabs = document.querySelector('.s-tabs');   // on phones Simple/Technical stays visible, beside the tabs
    if (tabs && !tabs.querySelector('[data-detail]')) tabs.insertAdjacentHTML('beforeend', '<div class="k-seg k-seg--sm" role="group" aria-label="Detail"><button class="k-seg__item" data-detail="simple">Simple</button><button class="k-seg__item" data-detail="technical">Technical</button></div>');
    setView(root.dataset.view);
    if (!document.body.hasAttribute('data-no-review')) review();
  });
  window.Shell = { screens: SCREENS, go: go, topbar: topbar, setView: setView, setTheme: setTheme, swap: swap, split: split, paneLive: paneLive, unfold: unfold };
})();
