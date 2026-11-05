/* Studio screens: Harbour Clinics' plan, made on the map (planning.html, plan-ready.html, technical-plan.html).
   The panel is the flow map from the interview (assets/flowmap.js) at the plan stage: Studio plans on it. The records
   fill the "What it keeps" lane, then each page plan fills its node (heat on the one being made, its sections appearing
   one by one, then a slow cool), then the pages wear Harbour's look, then a check. The conversation keeps Kiln's
   StepList, Stop and the ApprovalCard. A change in the composer re-plans the pieces it touches, with heat.
   One live Cinder: it works on the piece being made, nods as each lands, and goes home when the plan is ready.
   PlanRun.start({ mode: 'planning' | 'ready', spec: true (technical-plan: the spec beside the map), changed: true (one
   change already made: version 2), next: 'building.html' }). Load after kiln/bundle.js, shell.js and flowmap.js. */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var tech = function () { return document.documentElement.dataset.view === 'technical'; };
  var num = function (n) { return '<span class="k-num">' + n + '</span>'; };
  var D = FlowMap.HARBOUR;

  /* ---------------- the interview so far (interview-v2.html#ready) ---------------- */
  var FIRST = 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.';
  var PAST = [['What does it need to keep track of?', 'Patients, appointments, clinics and invoices'], ['How does an appointment go from booked to done?', 'Booked, checked in, seen. Or cancelled or missed'],
    ['What must never happen?', 'A physio booked twice at once'], ['Can patients change their own bookings?', 'Up to 24 hours before'], ['What should the front desk see first?', 'Today’s appointments, by clinic'],
    ['What should Harbour Clinics feel like?', 'Clinical but warm'], ['When a patient misses an appointment, what should happen?', 'Ask them to rebook'],
    ['What should a physio see first each morning?', 'Today’s patients, in order'], ['Who should hear when an appointment changes?', 'The patient, by text']];

  /* ---------------- the plan's steps, in outcomes (Make, Making, Made) ---------------- */
  var STEP = {
    keeps: { step: ['Set up what the app keeps', 'Setting up what the app keeps', 'Set up what the app keeps'], tool: 'add_table ×4', t: '3.1s' },
    pages: { step: ['Plan the eight pages', 'Planning the eight pages', 'Planned the eight pages'], tool: 'plan_page ×8', t: '7.2s' },
    look: { step: ['Choose a look', 'Choosing a look', 'Chose a look'], tool: 'set_look', t: '1.4s' },
    relook: { step: ['Choose another look', 'Choosing another look', 'Chose another look'], tool: 'set_look' },
    check: { step: ['Check that it all fits together', 'Checking that it all fits together', 'Checked that it all fits together'], tool: 'check_spec', t: '0.9s' },
  };
  var REC_ORDER = ['patients', 'appointments', 'clinics', 'invoices'];
  var PAGE_ORDER = ['today', 'myday', 'appts', 'patients', 'clinics', 'invoices', 'book', 'signin'];   // SCREENS.md's one list
  var LOOKS = [D.look,
    { name: 'Bright and friendly', canvas: '#FFFBF6', surface: '#FFFFFF', ink: '#1D2233', muted: '#626879', accent: '#C9482B', on: '#FFFFFF', soft: '#FBE7E0', rule: '#EDE5DC', head: 'Nunito', body: 'Nunito Sans', serif: false },
    { name: 'Calm and premium', canvas: '#F3F1EC', surface: '#FBFAF7', ink: '#1E1C19', muted: '#6B665E', accent: '#33476B', on: '#FFFFFF', soft: '#E3E8F0', rule: '#E2DED6', head: 'Newsreader', body: 'Source Sans 3', serif: true }];

  /* "change it in words": what a typed change does to the plan. fire: the pieces it re-plans, hot: the part it touched */
  var CONTACTS = ['Sam Yusuf', 'Ada Okafor', 'Jo Brandt', 'Ana Pires'];
  var EDITS = [
    { test: /insur|bupa|axa|paid by/i, step: ['Add the insurer to invoices', 'Adding the insurer to invoices', 'Added the insurer to invoices'], tool: 'add_column invoices.insurer',
      say: 'Invoices now keep the insurer.', fire: ['rec:invoices', 'invoices'], details: 1,
      apply: function () { var r = rec('invoices'); r.cols.push(['insurer', 'text', true]); r.rows.forEach(function (x, i) { x[2] = ['Bupa', 'AXA', 'Self-pay', 'Bupa'][i]; }); sec('invoices', 't').tip = ['Every invoice and its insurer, open ones first', 'table · invoices + insurer']; },
      hot: [['rec:invoices', -1], ['invoices', 1]] },
    { test: /\bpaid\b|takings|taken|money|revenue|how much/i, step: ['Show what’s been paid on Today', 'Showing what’s been paid on Today', 'Showed what’s been paid on Today'], tool: 'put_page today',
      say: 'Today now shows what’s been paid so far, beside the visit counts.', fire: ['today'], details: 0,
      apply: function () { var c = sec('today', 'c'); c.nums.push('£1,240'); c.tip = ['Booked 14 · Checked in 3 · Waiting 2 · Paid £1,240', 'stats · appointments today, invoices paid today']; c.uses = ['appointments', 'invoices']; },
      hot: [['today', 0]] },
    { test: /./, step: ['Add an emergency contact to patients', 'Adding an emergency contact to patients', 'Added an emergency contact to patients'], tool: 'add_column patients.emergency_contact',
      say: 'Patients now keep an emergency contact, and a patient’s page shows it.', fire: ['rec:patients', 'patients'], details: 1,
      apply: function () { var r = rec('patients'); r.cols.push(['emergency_contact', 'text', true]); r.rows.forEach(function (x, i) { x[2] = CONTACTS[i]; x[4] = 'phone'; }); var s = sec('patients', 'r'); s.tip = ['One patient: visits, invoices and an emergency contact', 'record · /patients/[id] + emergency_contact']; },
      hot: [['rec:patients', -1], ['patients', 2]] },
  ];
  function rec(id) { return D.records.filter(function (r) { return r.id === id; })[0]; }
  function node(id) { return D.nodes.filter(function (n) { return n.id === id; })[0]; }
  function sec(id, s) { return node(id).secs.filter(function (x) { return x.id === s; })[0]; }

  /* ---------------- Kiln markup ---------------- */
  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + I('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + I('warning-circle', 'k-i--sm') + '</span></span>';
  function stepHTML(k, st, s, i, detail) {
    return '<li class="k-step" data-s="' + s + '" data-k="' + k + '" style="--i:' + i + '"' + (s === 'live' ? ' aria-current="step"' : '') + '>' + GLYPHS +
      '<span class="k-step__body"><span class="k-step__label">' + (s === 'done' ? st.step[2] : s === 'live' ? st.step[1] : st.step[0]) + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + (detail || st.tool) + '</span></span></li>';
  }
  function answeredHTML(q, a) { return '<button class="k-answered" data-go="interview-v2.html#ready">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + esc(q) + '</span><span class="k-answered__a" data-trunc>' + esc(a) + '</span></span></button>'; }
  function pastHTML() {
    return '<div class="k-msg s-plan-fold"><div class="k-msg__think" data-state="done"><span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false" aria-controls="s-plan-past">' +
      I('caret-right', 'k-i--sm') + '<span><span class="k-num">' + PAST.length + '</span> answers</span></button></span></div>' +
      '<div class="k-msg__sum" id="s-plan-past"><div class="k-msg__clip"><div class="s-plan-past"><div class="k-msg k-msg--you"><p class="k-msg__text">' + esc(FIRST) + '</p></div>' +
      PAST.map(function (p) { return answeredHTML(p[0], p[1]); }).join('') + '</div></div></div></div>' +
      '<div class="k-approval" data-state="done" data-kind="brief" role="group" aria-label="Brief"><div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title">Ready to plan</h3></div></div></div>' +
      '<div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it" data-go="interview-v2.html#ready">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version <span class="k-num">1</span></span></span></span></button></div></div>';
  }
  var cardN = 0;
  function cardHTML(enter) {
    var id = 's-plan-card-' + (++cardN);
    return '<div class="k-approval' + (enter ? ' k-approval--in' : '') + '" data-state="waiting" data-kind="plan" role="group" aria-labelledby="' + id + '">' +
      '<div class="k-approval__full"><div class="k-approval__in">' +
        '<div class="k-approval__head"><h3 class="k-approval__title" id="' + id + '">The plan is ready</h3><p class="k-approval__meta">' + num(8) + ' pages · ' + num(4) + ' kinds of things · ' + num(S.tally.details) + ' details</p>' +
        '<p class="k-approval__detail">spec v' + S.version + ' · 8 routes · 4 tables · ' + S.tally.details + ' columns · $' + S.cost.toFixed(2) + '</p></div>' +
        '<div class="k-approval__acts"><button class="k-btn k-btn--primary" data-act="approve"><span class="k-btn__label">Approve the plan and build <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span></button>' +
        '<button class="k-btn k-btn--secondary" data-act="look"><span class="k-btn__label">Try another look</span></button></div>' +
      '</div></div>' +
      '<div class="k-approval__done"><button class="k-answered k-approval__line" data-act="open-plan">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Plan approved<span class="k-approval__rest"> · ' + num(8) + ' pages</span></span></span></button></div></div>';
  }
  function noticeHTML() {
    return '<div class="k-notice k-notice--info s-plan-notice" role="status">' + I('info', 'k-notice__glyph') +
      '<p class="k-notice__text"><span class="k-sr">Note: </span>Stopped. Everything made so far is kept. <button class="k-notice__action" data-act="resume">Carry on' + I('caret-right', 'k-i--sm') + '</button></p></div>';
  }
  function panelHTML(spec) {
    return '<div class="k-briefpanel s-plan-panel"><header class="k-briefpanel__head s-plan-head"><h2 class="k-sr">Plan</h2>' +
      '<div class="s-plan-state" data-state="ready">' +
        '<span class="s-plan-state__run"><span class="k-live" aria-hidden="true"></span><span>Planning</span><span class="s-plan-clock k-num">0s</span></span>' +
        '<span class="s-plan-state__stop">' + I('stop', 'k-i--sm') + '<span>Stopped</span></span>' +
        '<span class="s-plan-state__ready">' + I('check', 'k-i--sm') + '<span>Plan ready</span></span></div>' +
      '<span class="k-briefpanel__meta s-plan-counts" aria-live="off"></span></header>' +
      '<div class="s-plan-body">' + '<section class="s-plan-map" aria-label="The plan, on the map of how the app flows"></section>' + (spec ? '<section class="s-plan-spec" aria-label="Spec"></section>' : '') + '</div></div>';
  }

  /* ---------------- state ---------------- */
  var S = { map: null, run: null, queue: null, version: 1, cost: 0.84, look: 0, clock: 0, timer: 0, steps: null, tally: { pages: 0, things: 0, details: 0 }, next: 'building.html' };
  var thread, composer, ta, sendBtn, hint, cinder, cgen = 0;

  /* ---------------- the head: Planning (ember dot, clock) · Stopped · Plan ready, and the counts ---------------- */
  function head(state) { var h = $('.s-plan-state'); if (h.dataset.state !== state) h.dataset.state = state; }
  function fmt(s) { var m = Math.floor(s / 60); return (m ? m + 'm ' : '') + (s % 60) + 's'; }
  function clockStart() { clearInterval(S.timer); var t0 = Date.now() - S.clock * 1000, c = $('.s-plan-clock'); var f = function () { S.clock = Math.round((Date.now() - t0) / 1000); c.textContent = fmt(S.clock); }; f(); S.timer = setInterval(f, 250); }
  function clockStop() { clearInterval(S.timer); }
  function counts() {
    var el = $('.s-plan-counts'), t = tech(), L = t ? [['route', 'routes'], ['table', 'tables'], ['column', 'columns']] : [['page', 'pages'], ['kind of thing', 'kinds of things'], ['detail', 'details']];
    if (!el.firstChild || el.dataset.view !== String(t)) {
      el.dataset.view = String(t);
      el.innerHTML = ['pages', 'things', 'details'].map(function (k) { return '<span data-c="' + k + '" class="k-num">0</span> <span data-u="' + k + '"></span>'; }).join(' · ');
      $$('[data-c]', el).forEach(function (n) { n.dataset.v = S.tally[n.dataset.c]; n.textContent = S.tally[n.dataset.c]; });
    }
    ['pages', 'things', 'details'].forEach(function (k, i) { var u = $('[data-u="' + k + '"]', el), w = L[i][S.tally[k] === 1 ? 0 : 1]; if (u.textContent !== w) u.textContent = w; });
    $$('[data-c]', el).forEach(function (n) { tick(n, S.tally[n.dataset.c]); });
  }
  function tick(el, to) {   // the number ticker: ease-out cubic, about 260ms a bump
    var from = +el.dataset.v || 0; el.dataset.v = to;
    if (RM || from === to) { el.textContent = to; return; }
    var t0 = performance.now();
    (function step(t) { var p = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * e); if (p < 1) requestAnimationFrame(step); })(t0);
  }

  /* ---------------- the conversation ---------------- */
  function scrollThread() { requestAnimationFrame(function () { thread.scrollTo({ top: thread.scrollHeight, behavior: RM ? 'auto' : 'smooth' }); }); }
  function append(html) { thread.insertAdjacentHTML('beforeend', html); scrollThread(); return thread.lastElementChild; }
  function rise(el, d) { if (!RM) el.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 280, delay: d || 0, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' }); }
  function leave(el) { return el.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished.then(function () { el.remove(); }); }
  function crossfade(el, html) {
    if (RM) { el.innerHTML = html; return Promise.resolve(); }
    return el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease', fill: 'forwards' }).finished.then(function () {
      el.innerHTML = html; return el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished;
    });
  }
  function stream(text) {   // Studio's line: words stream in behind an ember caret
    var m = append('<div class="k-msg k-msg--streaming" aria-live="polite" aria-busy="true"><p class="k-msg__text"></p></div>'), p = $('.k-msg__text', m);
    if (RM) { p.textContent = text; m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy'); return Promise.resolve(); }
    var words = text.split(' '), i = 0, caret = document.createElement('span'); caret.className = 'k-msg__caret'; caret.setAttribute('aria-hidden', 'true'); p.appendChild(caret);
    return new Promise(function (done) {
      (function next() {
        if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = (i ? ' ' : '') + words[i++]; p.insertBefore(w, caret); setTimeout(next, 32); }
        else { caret.remove(); m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy'); done(); }
      })();
    });
  }
  function stepsList(defs, s, details, enter) {
    var ol = append('<ol class="k-steps' + (enter ? ' k-steps--enter' : '') + '">' + defs.map(function (d, i) { return stepHTML(d[0], d[1], s, i, details && details[i]); }).join('') + '</ol>');
    $$('.k-step', ol).forEach(function (li, i) { li._st = defs[i][1]; li._t0 = 0; });
    S.steps = ol; return ol;
  }
  function setStep(k, s, sub) {
    var li = $('.k-step[data-k="' + k + '"]', S.steps); if (!li) return;
    var st = li._st, label = $('.k-step__label', li), text = s === 'live' ? st.step[1] : s === 'done' ? st.step[2] : st.step[0];
    if (s === 'live' && li.dataset.s !== 'live') li._t0 = Date.now();
    if (s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    li.dataset.s = s;
    if (label.textContent !== text) crossfade(label, text);
    $('.k-step__sub', li).innerHTML = s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : sub || '';
    if (s === 'done') $('.k-step__detail', li).textContent = st.tool + ' · ' + ((Date.now() - (li._t0 || Date.now())) / 1000).toFixed(1) + 's';
  }
  function sub(k, html) { var li = $('.k-step[data-k="' + k + '"]', S.steps); if (li && li.dataset.s === 'live') $('.k-step__sub', li).innerHTML = html; }
  var HINT = { idle: '<span class="k-kbd">⌘</span><span class="k-kbd">↵</span><span>to approve</span>', busy: '<span class="k-kbd">Esc</span><span>to stop</span>' };
  function busy(on) {
    composer.toggleAttribute('data-busy', on);
    ta.placeholder = on ? 'Tell me what to change while I work' : 'Ask for a change, like an emergency contact';
    hint.innerHTML = on ? HINT.busy : $('.k-approval[data-state="waiting"]', thread) ? HINT.idle : '';
    $$('[data-act="look"]', thread).forEach(function (b) { if (on) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', 'Wait for this run to finish'); } else { b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); } });
  }
  function topLive(on) {   // the top bar's Plan view carries the ember dot only while Studio works
    var v = $('.k-topbar .k-seg__item[aria-pressed="true"]'); if (!v) return; var d = $('.k-live', v);
    if (on && !d) v.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
  }

  /* ---------------- Cinder works on the piece being made, nods as it lands ---------------- */
  function work(el) { if (!cinder || !el) return; ++cgen; cinder.mood('working'); cinder.work(el); }
  function landed() { if (cinder && !RM) cinder.react('nod'); }
  async function rest(delight) {
    if (!cinder) return; var g = ++cgen;
    cinder.mood('idle'); await cinder.home(); if (g !== cgen) return;
    if (delight) cinder.react('delight');
  }

  /* ---------------- the run: tasks make one thing each and resolve false when stopped ---------------- */
  async function fireRec(id, run) {
    var r = rec(id), key = 'rec:' + id, n = tech() ? r.cols.length : r.rows.length, cols = r.cols.length;
    run.cur = key; S.map.fill(key, 0); S.map.state(key, 'firing'); work(S.map.record(id));
    if (!run.counted[key]) { run.counted[key] = 1; S.tally.things++; counts(); }
    sub('keeps', esc(r.name) + ' · ' + num(REC_ORDER.indexOf(id) + 1) + ' of ' + num(4));
    var shown = $$('.s-fm-row1:not([data-hide]), .s-fm-col:not([data-hide])', S.map.record(id)).length || n;   // stream the rows that show, then the rest at once
    for (var i = 0; i < Math.min(n, shown); i++) { await sleep(i ? 100 : 160); if (run.stopped) return false; S.map.fill(key, i + 1); }
    await sleep(200); if (run.stopped) return false;
    if (!run.counted[key + ':d']) { run.counted[key + ':d'] = 1; S.tally.details += cols; counts(); }
    S.map.fill(key); S.map.state(key, 'planned'); landed();
    return true;
  }
  async function firePage(id, run) {
    var n = node(id), k = n.secs.length;
    run.cur = id; S.map.fill(id, 0); S.map.state(id, 'firing'); work(S.map.node(id));
    sub('pages', esc(n.name) + ' · ' + num(PAGE_ORDER.indexOf(id) + 1) + ' of ' + num(8));
    for (var i = 0; i < k; i++) { await sleep(i ? 150 : 220); if (run.stopped) return false; S.map.fill(id, i + 1); }
    await sleep(240); if (run.stopped) return false;
    S.map.fill(id); S.map.state(id, 'planned'); landed();
    if (!run.counted[id]) { run.counted[id] = 1; S.tally.pages++; counts(); }
    return true;
  }
  async function fireLook(run, k) {   // the pages wear the look one after another: a ripple of heat across the map
    var L = LOOKS[S.look];
    run.cur = 'look'; setStep(k, 'live', esc(L.name)); work(S.map.node('today'));
    S.map.setLook(D.look);
    for (var i = 0; i < PAGE_ORDER.length; i++) {
      var id = PAGE_ORDER[i];
      S.map.state(id, 'firing'); S.map.wear(id, L === D.look ? true : L);
      await sleep(100); if (run.stopped) { S.map.state(id, 'planned'); return false; }
      (function (x) { setTimeout(function () { if (S.map.state(x) === 'firing') S.map.state(x, 'planned'); }, 260); })(id);
    }
    await sleep(500); if (run.stopped) return false;
    setStep(k, 'done', esc(L.name)); landed();
    return true;
  }
  async function check(run) {
    run.cur = 'check'; setStep('check', 'live');
    await sleep(700); if (run.stopped) return false;
    setStep('check', 'done'); return true;
  }
  function group(k, fns) {   // a step made of several pieces: it is live from the first, done after the last
    return fns.map(function (fn, i) { return async function (run) { if (i === 0) setStep(k, 'live'); var ok = await fn(run); if (ok && i === fns.length - 1) setStep(k, 'done'); return ok; }; });
  }
  async function go(tasks, from) {
    var run = S.run = S.run && S.run.tasks === tasks ? S.run : { tasks: tasks, idx: 0, counted: {} };
    run.stopped = false; run.idx = from || 0;
    $$('.s-plan-notice', thread).forEach(leave);
    busy(true); head('running'); topLive(true); clockStart();
    for (; run.idx < tasks.length; run.idx++) {
      if (!(await tasks[run.idx](run)) || run.stopped) return false;
      await sleep(70); if (run.stopped) return false;
    }
    S.run = null; clockStop(); head('ready'); topLive(false); busy(false);
    if (S.queue) { var q = S.queue; S.queue = null; change(q, true); return true; }
    append(cardHTML(true)); busy(false);
    rest(true);
    return true;
  }
  function stop() {
    var run = S.run; if (!run || run.stopped) return;
    run.stopped = true; clockStop();
    var c = run.cur;
    if (c && c !== 'look' && c !== 'check' && S.map.state(c) === 'firing') S.map.state(c, 'stopped');
    PAGE_ORDER.forEach(function (id) { if (S.map.state(id) === 'firing') S.map.state(id, 'planned'); });
    var live = $('.k-step[data-s="live"]', S.steps); if (live) setStep(live.dataset.k, 'stopped');
    head('stopped'); topLive(false); busy(false);
    rise(append(noticeHTML()));
    rest(false);
  }
  function resume() {
    var run = S.run; if (!run || !run.stopped) return;
    var live = $('.k-step[data-s="stopped"]', S.steps); if (live) setStep(live.dataset.k, 'live');
    go(run.tasks, run.idx);
  }

  /* ---------------- a change in words: the pieces it touches are planned again, with heat ---------------- */
  function dropCard(line) {
    $$('.k-approval[data-state="waiting"]', thread).forEach(function (c) {
      if (!line) { leave(c); return; }
      $('.k-answered__a', c).innerHTML = line; var ln = $('.k-approval__line', c); ln.removeAttribute('data-act'); c.dataset.state = 'done';
    });
  }
  function change(text, queued) {
    if (!queued) append('<div class="k-msg k-msg--you"><p class="k-msg__text"></p></div>').firstChild.textContent = text;
    if (S.run && !S.run.stopped) { S.queue = text; return; }
    if (/look|colou?r|font|style|theme|bright|friendly|premium/i.test(text)) return anotherLook(true);
    var E = EDITS.filter(function (e) { return e.test.test(text); })[0];
    dropCard(); S.version++; S.cost += 0.07;
    stepsList([['edit', { step: E.step, tool: E.tool }], ['check', STEP.check]], 'next', null, true);
    go([async function (run) {
      setStep('edit', 'live'); run.cur = E.fire[0];
      E.apply(); S.map.redraw();
      E.fire.forEach(function (id) { S.map.state(id, 'firing'); });
      E.hot.forEach(function (h) { var id = h[0], parts = id.indexOf('rec:') === 0 ? $$('.s-fm-row1, .s-fm-col', S.map.record(id.slice(4))) : []; S.map.hot(id, h[1] < 0 ? parts.length - 1 : h[1]); });
      var main = E.fire[E.fire.length - 1]; work(main.indexOf('rec:') === 0 ? S.map.record(main.slice(4)) : S.map.node(main));
      S.tally.details += E.details; counts();
      await sleep(1500); if (run.stopped) return false;
      E.fire.forEach(function (id) { S.map.state(id, 'planned'); }); landed();
      setStep('edit', 'done'); return true;
    }, check, async function () { await stream(E.say + ' That’s version ' + S.version + '.'); return true; }]);
  }
  function anotherLook(fromWords) {
    if (S.run && !S.run.stopped) return;
    dropCard(fromWords ? null : 'Asked for another look'); S.look = (S.look + 1) % LOOKS.length; S.version++; S.cost += 0.12;
    stepsList([['relook', STEP.relook], ['check', STEP.check]], 'next', null, true);
    go([function (run) { return fireLook(run, 'relook'); }, check, async function () { await stream('The pages are ' + LOOKS[S.look].name.toLowerCase() + ' now. That’s version ' + S.version + '.'); return true; }]);
  }
  function approve(card) {
    if (!card || card.dataset.state !== 'waiting') return;
    card.dataset.state = 'approving';
    Kiln.swap($('[data-act="approve"]', card), I('check') + 'Approved');
    hint.innerHTML = '';
    setTimeout(function () { card.dataset.state = 'done'; setTimeout(function () { Shell.go(S.next); }, 700); }, 900);
  }
  function send() {
    var v = ta.value.trim(); if (!v) return;
    ta.value = ''; ta.style.height = ''; sendBtn.disabled = true; change(v);
  }

  /* ---------------- the finished plan, as it stands (plan-ready, technical-plan) ---------------- */
  function finished(o) {
    PAGE_ORDER.forEach(function (id) { S.map.state(id, 'planned'); S.map.wear(id, true); });
    REC_ORDER.forEach(function (id) { S.map.state('rec:' + id, 'planned'); });
    S.tally = { pages: 8, things: 4, details: 28 };
    var defs = [['keeps', STEP.keeps], ['pages', STEP.pages], ['look', STEP.look], ['check', STEP.check]];
    stepsList(defs, 'done', defs.map(function (d) { return d[1].tool + ' · ' + d[1].t; }));
    if (o.changed) {
      var E = EDITS[EDITS.length - 1];
      append('<div class="k-approval" data-state="done" data-kind="plan" role="group" aria-label="Plan, version 1"><div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title">The plan is ready</h3></div></div></div>' +
        '<div class="k-approval__done"><button class="k-answered k-approval__line">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Asked for a change<span class="k-approval__rest"> · version <span class="k-num">1</span></span></span></span></button></div></div>');
      append('<div class="k-msg k-msg--you"><p class="k-msg__text">Add an emergency contact for each patient</p></div>');
      stepsList([['edit', { step: E.step, tool: E.tool }], ['check', STEP.check]], 'done', [E.tool + ' · 2.3s', 'check_spec · 1.0s']);
      E.apply(); S.map.redraw(); S.tally.details += E.details; S.version = 2; S.cost = 0.91;
      append('<div class="k-msg"><p class="k-msg__text">' + esc(E.say) + ' That’s version 2.</p></div>');
    }
    counts(); head('ready');
    append(cardHTML(false)); busy(false);
  }

  /* ---------------- planning: the map as the interview left it, then the plan made on it ---------------- */
  async function planning() {
    PAGE_ORDER.forEach(function (id) { S.map.state(id, 'planned'); });
    head('running'); counts(); busy(true); clockStart();
    await sleep(600);
    await S.map.fade(function () {
      S.map.ids().forEach(function (id) { S.map.state(id, 'raw'); S.map.fill(id, 0); });
      S.map.setStage('plan');
    });
    await stream('I’m planning each page where it sits on your map, starting with what the app keeps.');
    stepsList([['keeps', STEP.keeps], ['pages', STEP.pages], ['look', STEP.look], ['check', STEP.check]], 'next', null, true);
    await sleep(240);
    go(group('keeps', REC_ORDER.map(function (id) { return function (run) { return fireRec(id, run); }; }))
      .concat(group('pages', PAGE_ORDER.map(function (id) { return function (run) { return firePage(id, run); }; })))
      .concat([function (run) { return fireLook(run, 'look'); }, check]));
  }

  /* ---------------- mount ---------------- */
  function start(o) {
    o = o || {}; S.next = o.next || 'building.html';
    thread = $('.s-thread'); composer = $('.k-composer'); ta = $('.k-composer__input'); sendBtn = $('.k-send'); hint = $('.k-composer__hint');
    thread.innerHTML = pastHTML();
    $('.s-panel').innerHTML = panelHTML(o.spec);
    S.map = FlowMap.mount($('.s-plan-map'), {
      data: D, stage: o.mode === 'planning' ? 'brief' : 'plan', look: D.look,
      onPick: function (key) { if (o.spec && PlanSpec.pick(key)) Shell.unfold($('.s-plan-spec')); },   // Technical: a piece opens its file beside the map
    });
    if (o.spec) {   // the map and the spec: one split, either can be widened or folded into a rail; a narrow panel folds the spec first
      Shell.split($('.s-plan-body'), { key: 'tplan', a: $('.s-plan-map'), b: $('.s-plan-spec'), kind: 'line', def: 'calc(100% - 361px)', label: 'Resize the map and the spec',
        min: { a: 560, b: 320 }, fold: { a: { icon: 'flow-arrow', label: 'Map' }, b: { icon: 'file-text', label: 'Spec' } } });
      PlanSpec.mount($('.s-plan-spec'));
    }
    if (o.mode !== 'planning') { finished(o); var tx = thread; tx.style.scrollBehavior = 'auto'; tx.scrollTop = tx.scrollHeight; tx.style.scrollBehavior = ''; }
    cinder = Kiln.cinder.live({ home: '.k-composer, .s-body > .k-rail .k-rail__foot' });
    cinder.mood(o.mode === 'planning' ? 'working' : 'idle');

    /* events */
    document.addEventListener('click', function (e) {
      var t = e.target, c;
      if ((c = t.closest('.s-plan-fold .k-msg__done'))) { var open = c.getAttribute('aria-expanded') !== 'true'; c.setAttribute('aria-expanded', String(open)); $('#s-plan-past').toggleAttribute('data-open', open); return; }
      if ((c = t.closest('[data-act]'))) {
        if (c.getAttribute('aria-disabled') === 'true') return;
        var a = c.dataset.act;
        if (a === 'approve') approve(c.closest('.k-approval'));
        else if (a === 'look') anotherLook(false);
        else if (a === 'resume') resume();
        else if (a === 'open-plan') S.map.light(null);
        return;
      }
      if (t.closest('.k-send')) { send(); return; }
      if (t.closest('.k-stop')) { stop(); return; }
    });
    ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); send(); }
      if (e.key === 'Escape' && composer.hasAttribute('data-busy')) { e.preventDefault(); stop(); }
    });
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { var card = $('.k-approval[data-state="waiting"][data-kind="plan"]', thread); if (card) { e.preventDefault(); approve(card); } }
    });
    document.addEventListener('click', function (e) { if (e.target.closest('[data-tab-btn="chat"]')) requestAnimationFrame(function () { thread.scrollTop = thread.scrollHeight; }); });
    document.addEventListener('shell:view', function () { counts(); });
    document.addEventListener('shell:panes', function () {   // a pane folded: Cinder leaves what went out of sight
      var p = cinder.state().perch; if (p && !p.getClientRects().length) { ++cgen; cinder.home(); }
    });
    if (o.mode === 'planning') planning();
    window.__plan = { S: S, map: S.map, cinder: cinder, stop: stop };
  }

  window.PlanRun = { start: start, LOOKS: LOOKS };
})();
