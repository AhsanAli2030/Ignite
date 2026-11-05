/* Studio screens: Marrow & Grain's website plan, on the map (site-plan.html). A website has no roles, so its map is a
   sitemap: the home page on top, its three pages under it, each node its page plan in the site's own palette, and what it
   collects (its two forms) in the band below, lit from the sections that hold them. The conversation keeps the steps and
   the approval; a change in words re-plans the page it names, with heat; "Try another look" ripples a new palette across
   the pages. One live Cinder: idle at home; it works on the page being changed. Load after kiln/bundle.js, shell.js, flowmap.js. */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var num = function (n) { return '<span class="k-num">' + n + '</span>'; };
  var tech = function () { return document.documentElement.dataset.view === 'technical'; };

  var SAMPLE = 'I wrote these without facts from you';
  var LOOKS = [
    { name: 'Warm, nerdy, a little loud', canvas: '#F6F1EA', surface: '#FFFDF9', ink: '#2A1A12', muted: '#6B5A4E', accent: '#2F5D46', on: '#FFFFFF', rule: '#E4DACC', head: 'Bricolage Grotesque', body: 'Figtree' },
    { name: 'Dark roast, after hours', canvas: '#17110D', surface: '#221913', ink: '#F4E9DC', muted: '#B9A797', accent: '#E08A3C', on: '#17110D', rule: '#3A2C22', head: 'Space Grotesk', body: 'Figtree' }];
  var SITE = {
    name: 'Marrow & Grain', layout: 'tree', keeps: ['What it collects', 'forms'], look: LOOKS[0],
    nodes: [
      { id: 'home', depth: 0, name: 'Home', icon: 'house', route: '/', areas: '"h h" "o o" "c c" "b n"', secs: [
        { id: 'h', kind: 'hero', label: ['Hero', 'hero'], tip: ['Coffee roasted under a railway arch · Shop the coffee', 'hero · split-text, parallax'], uses: [] },
        { id: 'o', kind: 'ticker', label: ['Origins', 'origins'], tip: ['Kenya · Colombia · Ethiopia · Guatemala · Rwanda · Peru', 'ticker · marquee'], uses: [] },
        { id: 'c', kind: 'cards', label: ['This month', 'coffees'], n: 3, tip: ['Kiamabara, La Esperanza and Bensa, with prices', 'cards · tilt, stagger'], uses: [] },
        { id: 'b', kind: 'band', label: ['The café', 'cafe'], tip: ['Or come and drink it · Plan a visit', 'band · magnetic'], uses: [] },
        { id: 'n', kind: 'form', label: ['Newsletter', 'newsletter'], tip: ['New coffees, once a month', 'form · newsletter'], uses: ['newsletter'] }] },
      { id: 'coffees', depth: 1, idx: 0, name: 'Coffees', icon: 'storefront', route: '/coffees', areas: '"l" "s"', secs: [
        { id: 'l', kind: 'shop', label: ['The coffees', 'list'], n: 3, tip: ['Kiamabara, Kenya £13.50 · La Esperanza, Colombia £11.00 · Bensa, Ethiopia £12.50', 'list · stagger, tilt'], uses: [] },
        { id: 's', kind: 'story', label: ['How we roast', 'roast'], tip: ['Light enough to taste where it’s from', 'story · parallax'], uses: [] }] },
      { id: 'wholesale', depth: 1, idx: 1, name: 'Wholesale', icon: 'buildings', route: '/wholesale', areas: '"w" "n" "e"', secs: [
        { id: 'w', kind: 'cards', label: ['Why cafés choose us', 'why'], n: 3, flag: SAMPLE, tip: ['Training, equipment, consistency', 'cards · stagger'], uses: [] },
        { id: 'n', kind: 'nums', nums: ['42', '6 kg', '24 h'], tip: ['42 cafés · 6 kg minimum a week · 24 h from roast to door', 'stats · count-up'], uses: [] },
        { id: 'e', kind: 'form', label: ['Talk to Ollie', 'enquire'], tip: ['Tell us about your café and we’ll bring a tasting', 'form · wholesale'], uses: ['wholesale'] }] },
      { id: 'visit', depth: 1, idx: 2, name: 'Visit', icon: 'map-pin', route: '/visit', areas: '"t" "m" "m"', secs: [
        { id: 't', kind: 'text', label: ['Arch 7, Mina Road', 'hours'], tip: ['Mon–Fri 8–4 · Sat–Sun 9–4 · Saturday cuppings at 10', 'intro · reveal'], uses: [] },
        { id: 'm', kind: 'map', label: ['Find us', 'map'], tip: ['Arch 7, Mina Road, Bristol BS2 9YQ', 'map · still'], uses: [] }] },
    ],
    records: [
      { id: 'wholesale', col: 0, name: 'Wholesale enquiry', table: 'wholesale', n: 5, unit: 'fields', tip: 'Sends to trade@marrowandgrain.co.uk',
        rows: [['', 'Café name', 'required'], ['', 'Your name', 'required'], ['', 'Email', 'required'], ['', 'Coffee a week', 'optional'], ['', 'Anything else', 'optional']],
        cols: [['cafe', 'text'], ['name', 'text'], ['email', 'email'], ['volume', 'select · 4'], ['message', 'longText']] },
      { id: 'newsletter', col: 1, name: 'Newsletter', table: 'newsletter', n: 1, unit: 'field', tip: 'Sends to hello@marrowandgrain.co.uk', rows: [['', 'Email', 'required']], cols: [['email', 'email']] },
    ],
    edges: [{ id: 't1', a: 'home', b: 'coffees' }, { id: 't2', a: 'home', b: 'wholesale' }, { id: 't3', a: 'home', b: 'visit' }],
  };
  var PAGES = SITE.nodes.map(function (n) { return n.id; });
  var PAST = [['Is the site mostly for people buying beans to brew at home, or for cafés you could supply wholesale?', 'Both, but wholesale pays the bills'],
    ['Which three coffees are on the roaster now?', 'Kiamabara Kenya, La Esperanza Colombia, Bensa Ethiopia'], ['How lively should it feel?', 'Loud and fun']];
  var S = { map: null, busy: false, stop: null, version: 1, cost: 1.12, look: 0 };
  var thread, composer, ta, sendBtn, hint, cinder, steps;

  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + I('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + I('warning-circle', 'k-i--sm') + '</span></span>';
  function stepsHTML(defs, s, enter) {
    return '<ol class="k-steps' + (enter ? ' k-steps--enter' : '') + '">' + defs.map(function (d, i) {
      return '<li class="k-step" data-s="' + s + '" data-k="' + d.k + '" style="--i:' + i + '">' + GLYPHS + '<span class="k-step__body"><span class="k-step__label">' + (s === 'done' ? d.step[2] : d.step[0]) + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + d.tool + '</span></span></li>';
    }).join('') + '</ol>';
  }
  var cardN = 0;
  function cardHTML(enter) {
    var id = 's-plan-card-' + (++cardN);
    return '<div class="k-approval' + (enter ? ' k-approval--in' : '') + '" data-state="waiting" data-kind="plan" role="group" aria-labelledby="' + id + '">' +
      '<div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title" id="' + id + '">The plan is ready</h3><p class="k-approval__meta">' + num(4) + ' pages · ' + num(12) + ' sections · ' + num(2) + ' forms</p>' +
        '<p class="k-approval__detail">plan v' + S.version + ' · 4 pages · 12 sections · 2 forms · $' + S.cost.toFixed(2) + '</p></div>' +
        '<div class="k-approval__acts"><button class="k-btn k-btn--primary" data-act="approve"><span class="k-btn__label">Approve the plan and build <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span></button><button class="k-btn k-btn--secondary" data-act="look"><span class="k-btn__label">Try another look</span></button></div>' +
      '</div></div>' +
      '<div class="k-approval__done"><button class="k-answered k-approval__line">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Plan approved<span class="k-approval__rest"> · ' + num(4) + ' pages</span></span></span></button></div></div>';
  }

  function scrollThread() { requestAnimationFrame(function () { thread.scrollTo({ top: thread.scrollHeight, behavior: RM ? 'auto' : 'smooth' }); }); }
  function append(html) { thread.insertAdjacentHTML('beforeend', html); scrollThread(); return thread.lastElementChild; }
  function crossfade(el, html) {
    if (RM) { el.innerHTML = html; return Promise.resolve(); }
    return el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease', fill: 'forwards' }).finished.then(function () {
      el.innerHTML = html; return el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished;
    });
  }
  function step(k, s, label, sub) { var li = $('[data-k="' + k + '"]', steps); li.dataset.s = s; if (s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); crossfade($('.k-step__label', li), label); $('.k-step__sub', li).innerHTML = sub || ''; }
  function head(state) { $('.s-plan-state').dataset.state = state; }
  function counts() {
    var t = tech();
    $('.s-plan-counts').innerHTML = num(4) + (t ? ' routes' : ' pages') + ' · ' + num(12) + ' sections · ' + num(2) + ' forms';
  }
  function frame(running) {
    S.busy = running; head(running ? 'running' : 'ready');
    composer.toggleAttribute('data-busy', running);
    hint.innerHTML = running ? '<span class="k-kbd">Esc</span><span>to stop</span>' : '<span class="k-kbd">⌘</span><span class="k-kbd">↵</span><span>to approve</span>';
    ta.placeholder = running ? 'Tell me what to change while I work' : 'Ask for a change to the plan';
    var v = $('.k-topbar .k-seg__item[aria-pressed="true"]'); if (v) { var d = $('.k-live', v); if (running && !d) v.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!running && d) d.remove(); }
  }
  function fold(line) {
    $$('.k-approval[data-state="waiting"]', thread).forEach(function (c) {
      if (!line) return c.animate({ opacity: [1, 0] }, { duration: 180, fill: 'forwards' }).finished.then(function () { c.remove(); });
      $('.k-answered__a', c).innerHTML = line; c.dataset.state = 'done';
    });
  }
  function done(say) { frame(false); (say ? append('<div class="k-msg"><p class="k-msg__text">' + esc(say) + '</p></div>') : null); append(cardHTML(true)); if (cinder) { cinder.mood('idle'); cinder.home(); } }

  /* Try another look: the pages wear the new palette one after another */
  async function anotherLook() {
    if (S.busy) return;
    fold('Asked for another look'); S.look = (S.look + 1) % LOOKS.length; S.version++; S.cost += 0.21;
    var L = LOOKS[S.look], stopped = false; S.stop = function () { stopped = true; };
    steps = append(stepsHTML([{ k: 'look', step: ['Choose another look', 'Choosing another look', 'Chose another look'], tool: 'art_direct' }, { k: 'check', step: ['Check the plan', 'Checking the plan', 'Checked the plan'], tool: 'check_plan' }], 'next', true));
    frame(true); step('look', 'live', 'Choosing another look', esc(L.name));
    if (cinder) { cinder.mood('working'); cinder.work(S.map.node('home')); }
    for (var i = 0; i < PAGES.length; i++) {
      S.map.state(PAGES[i], 'firing'); S.map.wear(PAGES[i], L);
      await sleep(160); if (stopped) return;
      (function (x) { setTimeout(function () { if (S.map.state(x) === 'firing') S.map.state(x, 'planned'); }, 300); })(PAGES[i]);
    }
    S.map.setLook(L);
    await sleep(700); if (stopped) return;
    step('look', 'done', 'Chose another look', esc(L.name)); step('check', 'live', 'Checking the plan');
    await sleep(800); if (stopped) return;
    step('check', 'done', 'Checked the plan'); done('The pages are ' + L.name.charAt(0).toLowerCase() + L.name.slice(1) + ' now. That’s version ' + S.version + '.');
  }
  /* a change in words: the page it names is planned again, its section hot */
  async function change(text) {
    var m = append('<div class="k-msg k-msg--you"><p class="k-msg__text"></p></div>'); m.firstChild.textContent = text;
    if (S.busy) return;
    if (/look|dark|colou?r|font|style|palette/i.test(text)) return anotherLook();
    fold(); S.version++; S.cost += 0.06;
    var id = (/(home|coffees?|wholesale|visit)/i.exec(text) || [, 'wholesale'])[1].toLowerCase().replace(/^coffee$/, 'coffees'), n = SITE.nodes.filter(function (x) { return x.id === id; })[0];
    var sec = n.secs.filter(function (x) { return x.flag; })[0] || n.secs[0], i = n.secs.indexOf(sec), what = sec.label ? sec.label[0] : sec.tip[0];
    var stopped = false; S.stop = function () { stopped = true; };
    steps = append(stepsHTML([{ k: 'words', step: ['Rewrite ' + n.name + ': ' + what.toLowerCase(), 'Rewriting ' + n.name + ': ' + what.toLowerCase(), 'Rewrote ' + n.name + ': ' + what.toLowerCase()], tool: 'edit_section ' + n.id + '.' + sec.id }, { k: 'check', step: ['Check the plan', 'Checking the plan', 'Checked the plan'], tool: 'check_plan' }], 'next', true));
    frame(true); step('words', 'live', 'Rewriting ' + n.name + ': ' + what.toLowerCase());
    S.map.state(id, 'firing'); S.map.hot(id, i); if (cinder) { cinder.mood('working'); cinder.work(S.map.node(id)); }
    await sleep(1500); if (stopped) return;
    if (sec.flag) { delete sec.flag; sec.tip = [text.replace(/^on [^:]+:\s*/i, ''), sec.tip[1]]; S.map.redraw(); }
    S.map.state(id, 'planned'); if (cinder) cinder.react('nod');
    step('words', 'done', 'Rewrote ' + n.name + ': ' + what.toLowerCase()); step('check', 'live', 'Checking the plan');
    await sleep(800); if (stopped) return;
    step('check', 'done', 'Checked the plan'); done('I rewrote ' + n.name + ': ' + what.toLowerCase() + ', in your words. That’s version ' + S.version + '.');
  }
  function stop() {
    if (!S.busy || !S.stop) return; S.stop(); S.stop = null;
    $$('.k-step[data-s="live"]', thread).forEach(function (li) { li.dataset.s = 'stopped'; $('.k-step__sub', li).innerHTML = '<span class="k-step__word">Stopped</span>'; });
    PAGES.forEach(function (id) { if (S.map.state(id) === 'firing') S.map.state(id, 'planned'); });
    frame(false); done('Stopped. Everything made is kept.');
  }
  function approve(card) {
    if (!card || card.dataset.state !== 'waiting') return;
    card.dataset.state = 'approving'; Kiln.swap($('[data-act="approve"]', card), I('check') + 'Approved'); hint.innerHTML = '';
    setTimeout(function () { card.dataset.state = 'done'; }, 1000);
  }

  function start() {
    thread = $('.s-thread'); composer = $('.k-composer'); ta = $('.k-composer__input'); sendBtn = $('.k-send'); hint = $('.k-composer__hint');
    thread.innerHTML = '<div class="s-plan-answers">' + PAST.map(function (p) { return '<button class="k-answered">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + esc(p[0]) + '</span><span class="k-answered__a" data-trunc>' + esc(p[1]) + '</span></span></button>'; }).join('') + '</div>' +
      '<div class="k-approval" data-state="done" data-kind="brief" role="group" aria-label="Brief"><div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title">Ready to plan</h3></div></div></div><div class="k-approval__done"><button class="k-answered k-approval__line">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version <span class="k-num">3</span></span></span></span></button></div></div>' +
      '<div class="k-msg"><p class="k-msg__text">Wholesale gets its own page, with a form that goes to the trade inbox. I wrote its three reasons myself, so swap in your own before the site goes public.</p></div>';
    steps = append(stepsHTML([{ k: 'pages', step: ['', '', 'Wrote every page and its words'], tool: 'write_pages · 38.2s' }, { k: 'look', step: ['', '', 'Chose a look'], tool: 'art_direct · 41.0s' },
      { k: 'lay', step: ['', '', 'Laid out each page'], tool: 'compose ×4 · 22.6s' }, { k: 'check', step: ['', '', 'Checked the plan'], tool: 'check_plan · 2.9s' }], 'done'));
    append(cardHTML(false));
    $('.s-panel').innerHTML = '<div class="k-briefpanel s-plan-panel"><header class="k-briefpanel__head s-plan-head"><h2 class="k-sr">Plan</h2>' +
      '<div class="s-plan-state" data-state="ready"><span class="s-plan-state__run"><span class="k-live" aria-hidden="true"></span><span>Planning</span></span>' +
      '<span class="s-plan-state__stop">' + I('stop', 'k-i--sm') + '<span>Stopped</span></span><span class="s-plan-state__ready">' + I('check', 'k-i--sm') + '<span>Plan ready</span></span></div>' +
      '<span class="k-briefpanel__meta s-plan-counts"></span></header><div class="s-plan-body"><section class="s-plan-map" aria-label="The sitemap, each page with its plan"></section></div></div>';
    counts();
    S.map = FlowMap.mount($('.s-plan-map'), { data: SITE, stage: 'plan', state: 'planned', look: LOOKS[0] });
    PAGES.forEach(function (id) { S.map.wear(id, true); });
    var tx = thread; tx.style.scrollBehavior = 'auto'; tx.scrollTop = tx.scrollHeight; tx.style.scrollBehavior = '';
    hint.innerHTML = '<span class="k-kbd">⌘</span><span class="k-kbd">↵</span><span>to approve</span>';
    cinder = Kiln.cinder.live({ home: '.k-composer, .s-body > .k-rail .k-rail__foot' }); cinder.mood('idle');

    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-act]');
      if (a && a.getAttribute('aria-disabled') !== 'true') { if (a.dataset.act === 'approve') approve(a.closest('.k-approval')); else if (a.dataset.act === 'look') anotherLook(); return; }
      if (e.target.closest('.k-send')) submit();
      if (e.target.closest('.k-stop')) stop();
    });
    var submit = function () { var v = ta.value.trim(); if (!v) return; ta.value = ''; ta.style.height = ''; sendBtn.disabled = true; change(v); };
    ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); submit(); } if (e.key === 'Escape' && S.busy) { e.preventDefault(); stop(); } });
    document.addEventListener('keydown', function (e) { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { var card = $('.k-approval[data-state="waiting"][data-kind="plan"]', thread); if (card) { e.preventDefault(); approve(card); } } });
    document.addEventListener('shell:view', counts);
    document.addEventListener('click', function (e) { if (e.target.closest('[data-tab-btn="chat"]')) requestAnimationFrame(function () { thread.scrollTop = thread.scrollHeight; }); });
    window.__plan = { S: S, map: S.map, cinder: cinder };
  }
  window.SitePlan = { start: start };
})();
