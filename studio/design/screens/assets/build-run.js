/* Studio screens: Harbour Clinics' first build, made on the map (building, first-build, needs-help, technical-build).
   The panel is the Plan view's map (assets/flowmap.js) at its build stage, so nothing moves from Plan to Build: each page
   node fills with the real page as Studio writes it (assets/build-pages.js), part by part from the top (the plan dashed →
   the part being written with the ember edge → the real UI in Harbour's look), then cools to a solid miniature. Edges turn
   solid as both their pages are built. Then the checks, then Harbour Clinics starts: the pages light along the journey and
   cool in the same order, once, and Cinder burns white-hot (react('done')).
   The conversation keeps Kiln's StepList, Stop (a Notice: what isn't made yet, Carry on), the ErrorCard and the composer.
   Technical adds the checks (CheckList) and the log (LogView) beside the map, in one Shell.split.
   One live Cinder: it works on the page being written (on its node's top edge), nods as each page lands, works from home
   during the checks, and does 'done' once when the app runs. Needs help: it attends the failed page and startles, then
   works on the error card and on the page as it is fixed.

   Time is the build's own (seconds, 0 → 2m 18s), played faster than real: about 18 seconds from Approve to running.
   BuildRun.start({ mode: 'building' | 'built' | 'failed', at: seconds }) — building plays the run and ends in place in the
   first-build state; built (first-build.html) arrives as the app starts and plays the moment; failed (needs-help.html) stops
   at the Patients page. ?at=<seconds> (or ?at=end) freezes a moment; ?hold keeps it there. Load after kiln/bundle.js,
   shell.js, flowmap.js and build-pages.js. */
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

  /* ---------------- the pages, in SCREENS.md's order; the journey, in the order the app comes alive ---------------- */
  var WAVE = [0.5, 1.6];   // the start's wave: a page lights every 0.5s of build time and stays lit 1.6s
  function waveEnd(TL) { return TL.S + (JOURNEY.length - 1) * WAVE[0] + WAVE[1] + 0.2; }
  var ORDER = ['today', 'myday', 'appts', 'patients', 'clinics', 'invoices', 'book', 'signin'];
  var JOURNEY = ['signin', 'book', 'today', 'myday', 'invoices', 'appts', 'patients', 'clinics'];
  var FILE = { today: ['src/app/today/page.tsx', 142], myday: ['src/app/my-day/page.tsx', 104], appts: ['src/app/appointments/page.tsx', 131], patients: ['src/app/patients/page.tsx', 294],
    clinics: ['src/app/clinics/page.tsx', 96], invoices: ['src/app/invoices/page.tsx', 124], book: ['src/app/book/page.tsx', 118], signin: ['src/app/sign-in/page.tsx', 64] };
  var KEY = { today: 'today', myday: 'my-day', appts: 'appointments', patients: 'patients', clinics: 'clinics', invoices: 'invoices', book: 'book', signin: 'sign-in' };
  function nodeOf(id) { return D.nodes.filter(function (n) { return n.id === id; })[0]; }
  var PARTS = {}; ORDER.forEach(function (id) { PARTS[id] = BuildPages.count(id); });

  /* ---------------- the runs ----------------
     a page: w = [start, end] of writing (its parts one after another), c = checked by, fix = a fix inside the check,
     k0 = parts already written (a page written again from where it stopped), pre = its state before w ('failed'),
     fail = { t, part }: it can't finish that part. No w: built already. G = the checks start, S = the app starts, E = it runs. */
  function gatesFrom(G) { return [
    { key: 'types', name: 'Types', plain: 'Code has no mistakes', t: [G, G + 5], unit: 'files', of: 214 },
    { key: 'build', name: 'Production build', plain: 'The app builds', t: [G + 5, G + 15], unit: 'routes', of: 9 },
    { key: 'pages', name: 'Pages', plain: 'Pages open on any screen', t: [G + 15, G + 27], unit: 'visits', of: 24,
      subs: [['Desktop', '1440 px', G + 15, G + 19], ['Phone', '390 px', G + 19, G + 23], ['Dark theme', '', G + 23, G + 27]] },
    { key: 'forms', name: 'Forms', plain: 'Forms save', t: [G + 27, G + 31], unit: 'forms', of: 5 }]; }
  var FIRST = { name: 'first', pages: { today: { w: [2, 13], c: 15.5 }, myday: { w: [16.5, 24.5], c: 26.5 }, appts: { w: [27.5, 35.5], c: 37.5 }, patients: { w: [38.5, 48], c: 57, fix: [49.5, 55] },
      clinics: { w: [58.5, 71], c: 73 }, invoices: { w: [74, 81], c: 83 }, book: { w: [84, 92], c: 94 }, signin: { w: [95.5, 101], c: 102.5 } },
    G: 103, S: 134, E: 138, rate: function (t) { return t < 2 ? 3 : t < 103 ? 5.8 : t < 134 ? 24 : 3.5; } };   // a beat between pages: Cinder nods, then hops on
  /* needs-help: Patients couldn't finish its table (part 2: appointments keep no room); the other pages were written */
  var HELD = 103, FAILP = 2;
  function heldTL() { var p = {}; ORDER.forEach(function (id) { p[id] = id === 'patients' ? { pre: 'failed', k0: FAILP, w: [1e9, 1e9], c: 1e9 } : {}; }); return { name: 'held', pages: p, G: null, S: null, E: null, rate: function () { return 0; } }; }
  function fixTL() { var p = {}; ORDER.forEach(function (id) { p[id] = id === 'patients' ? { pre: 'failed', k0: FAILP, w: [107, 111], c: 113 } : {}; });
    return { name: 'fix', pages: p, G: 113, S: 144, E: 148, rate: function (t) { return t < 113 ? 3 : t < 144 ? 24 : 3.5; } }; }
  function retryTL() { var p = {}; ORDER.forEach(function (id) { p[id] = id === 'patients' ? { pre: 'failed', k0: FAILP, w: [104, 108], c: 1e9, fail: { t: 105.8, part: FAILP } } : {}; });
    return { name: 'retry', pages: p, G: null, S: null, E: 105.9, rate: function () { return 2.4; } }; }

  /* ---------------- the state of everything at t ---------------- */
  function pageAt(TL, id, t) {
    var p = TL.pages[id], n = PARTS[id], k0 = p.k0 || 0, r;
    if (!p.w) r = { s: 'built', k: n };
    else if (t < p.w[0]) r = p.pre === 'failed' ? { s: 'failed', k: k0, fail: k0 } : { s: 'raw', k: 0 };
    else if (p.fail && t >= p.fail.t) r = { s: 'failed', k: p.fail.part, fail: p.fail.part };
    else if (t < p.w[1]) { var k = k0 + Math.min(n - k0 - 1, Math.floor((t - p.w[0]) / (p.w[1] - p.w[0]) * (n - k0))); r = { s: 'firing', k: k, hot: k, ph: 'write' }; }
    else if (p.fix && t >= p.fix[0] && t < p.fix[1]) r = { s: 'firing', k: n, ph: 'fix' };
    else if (t < p.c) r = { s: 'firing', k: n, ph: 'check' };
    else r = { s: 'built', k: n };
    if (TL.S != null && r.s === 'built') {   // the app starts: a wave of heat runs along the journey, each page cooling behind it
      var j = JOURNEY.indexOf(id);
      if (t >= TL.S + j * WAVE[0] && t < TL.S + j * WAVE[0] + WAVE[1]) r = { s: 'firing', k: n, ph: 'start' };
    }
    return r;
  }
  function gateAt(g, t) {
    if (t < g.t[0]) return { s: 'waiting', n: 0 };
    if (t >= g.t[1]) return { s: 'passed', n: g.of };
    return { s: 'running', n: Math.max(1, Math.floor((t - g.t[0]) / (g.t[1] - g.t[0]) * g.of)) };
  }
  function at(TL, t) {
    var pages = {}; ORDER.forEach(function (id) { pages[id] = pageAt(TL, id, t); });
    var gates = TL.G != null ? gatesFrom(TL.G).map(function (g) { return gateAt(g, t); }) : null;
    var built = ORDER.filter(function (id) { return pages[id].s === 'built' || pages[id].ph === 'start'; }).length;
    return { t: t, pages: pages, gates: gates, built: built, routes: built + (pages.patients.s === 'built' || pages.patients.ph === 'start' ? 1 : 0),
      passed: gates ? gates.filter(function (x) { return x.s === 'passed'; }).length : 0, done: TL.E != null && TL.S != null && t >= TL.E };
  }
  function partsOf(st) {   // the parts' states for the miniature
    var a = []; for (var i = 0; i < st.n; i++) a.push(i < st.k ? 'in' : i === st.hot ? 'hot' : i === st.fail ? 'failed' : 'raw'); return a;
  }

  /* ---------------- the log, in the machine's words: [t, level, message] and phases [t, '--', name, seconds] ---------------- */
  function pageLog(id, p, extra) {
    var f = FILE[id], secs = PARTS[id] - 1, out = [[p.w[0], 'info', 'Writing ' + f[0] + (id === 'patients' ? ' and src/app/patients/[id]/page.tsx' : '')]];
    (extra || []).forEach(function (x) { out.push(x); });
    if (!p.fail) out.push([p.w[1], 'info', 'Wrote ' + (id === 'patients' ? 'src/app/patients · 2 routes' : f[0]) + ' · ' + secs + (secs === 1 ? ' section' : ' sections') + ' · ' + f[1] + ' lines'],
      [p.c - 0.5, 'info', 'tsc ' + f[0].replace('/page.tsx', '') + ': ok · eslint: ' + (id === 'appts' ? '1 warning' : 'ok')]);
    return out;
  }
  function gateLog(G, S) {
    return [[G, '--', 'Checking', 5], [G + 0.2, 'info', 'tsc --noEmit in apps/web'], [G + 4.6, 'info', 'Checked 214 files, no type errors'],
      [G + 5, '--', 'Building', 10], [G + 5.2, 'info', 'next build: compiling 9 routes'], [G + 9, 'info', 'Compiled /today, /my-day, /patients and /patients/[id] in 4.8s'],
      [G + 12, 'warn', '/patients/[id] first load JS is 214 kB, over the 200 kB budget'], [G + 14.6, 'info', 'Production build finished: 9 routes in 9.4s'],
      [G + 15, '--', 'Crawling desktop', 4], [G + 15.2, 'info', 'Visiting 8 pages at 1440 px wide'], [G + 18.6, 'info', 'Desktop crawl finished: 8 visits, no console errors'],
      [G + 19, '--', 'Crawling phone', 4], [G + 19.2, 'info', 'Visiting 8 pages at 390 px wide'], [G + 22.6, 'info', 'Phone crawl finished: 8 visits, no console errors'],
      [G + 23, '--', 'Crawling dark', 4], [G + 23.2, 'info', 'Visiting 8 pages in the dark theme'], [G + 26.6, 'info', 'Dark crawl finished: 8 visits, no console errors'],
      [G + 27, '--', 'Forms', 4], [G + 27.2, 'info', 'Submitting 5 forms with example data'], [G + 30.6, 'info', 'Book online, Sign in, New patient, New appointment, Record payment: saved'],
      [S, '--', 'Starting', 4], [S + 0.2, 'info', 'Starting web on :4120 and api on :4121'], [S + 3, 'info', 'Harbour Clinics answered on :4120 in 812 ms']];
  }
  var LOG_FIRST = (function () {
    var P = FIRST.pages, L = [[0, '--', 'Writing pages', 103], [0.4, 'info', 'Writing 8 pages from the plan: 9 routes, 4 tables']];
    ORDER.forEach(function (id) {
      var extra = id === 'appts' ? [[31, 'warn', 'src/app/appointments/page.tsx:3  Badge is imported but never used']]
        : id === 'patients' ? [[49.2, 'error', "src/app/patients/[id]/page.tsx:58:14  Property 'nextVisit' does not exist on type 'Patient'"], [49.3, 'error', "src/app/patients/[id]/page.tsx:71:9  Type 'string | null' is not assignable to type 'string'"],
          [49.5, 'info', 'Fixing 2 type errors in src/app/patients/[id]/page.tsx'], [55, 'info', 'Fixed 2 type errors in src/app/patients/[id]/page.tsx']] : null;
      L = L.concat(pageLog(id, P[id], extra));
    });
    return L.concat(gateLog(FIRST.G, FIRST.S)).sort(function (a, b) { return a[0] - b[0]; });
  })();
  var ERR_LINE = "src/app/patients/page.tsx:42:18  Property 'room' does not exist on type 'Appointment'";
  var LOG_HELD = (function () {   // the same run until Patients' table; the other pages go on; the checks wait
    var L = LOG_FIRST.filter(function (x) { return x[0] < 38.5 || (x[0] >= 57.5 && x[0] < 103); });
    L.push([38.5, 'info', 'Writing src/app/patients/page.tsx and src/app/patients/[id]/page.tsx'], [45.6, 'error', ERR_LINE],
      [45.8, 'info', 'Left src/app/patients for later: 1 type error, 2 of 4 parts written'], [103, '--', 'Waiting', 0], [103.1, 'info', 'Checks wait for /patients: 1 type error']);
    L[0] = [0, '--', 'Writing pages', 103];
    return L.sort(function (a, b) { return a[0] - b[0]; });
  })();
  var LOG_FIX = LOG_HELD.concat([[103.4, '--', 'Fixing', 10], [103.6, 'info', 'Adding room to appointments: schema, seed and types'], [106.8, 'info', 'Added appointments.room · seeded 36 rows'],
    [107, 'info', 'Writing src/app/patients/page.tsx from its table'], [111, 'info', 'Wrote src/app/patients · 2 routes · 3 sections · 294 lines'], [112.5, 'info', 'tsc src/app/patients: ok · eslint: ok']]).concat(gateLog(113, 144));
  var LOG_RETRY = LOG_HELD.concat([[103.4, '--', 'Trying again', 0], [104, 'info', 'Writing src/app/patients/page.tsx from its table'], [105.7, 'error', ERR_LINE]]);

  /* ---------------- Kiln markup ---------------- */
  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + I('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + I('warning-circle', 'k-i--sm') + '</span></span>';
  var STEPS = ORDER.map(function (id) { var n = nodeOf(id).name; return { key: id, page: true, l: ['Make the ' + n + ' page', 'Making the ' + n + ' page', 'Made the ' + n + ' page'], tool: 'put_page ' + KEY[id] }; })
    .concat([{ key: 'check', l: ['Check that every page works', 'Checking that every page works', 'Checked that every page works'], tool: 'run_gates' },
             { key: 'start', l: ['Start Harbour Clinics', 'Starting Harbour Clinics', 'Started Harbour Clinics'], tool: 'start_app' }]);
  function stepsHTML(enter) {
    return '<ol class="k-steps' + (enter ? ' k-steps--enter' : '') + '" aria-label="Build steps">' + STEPS.map(function (s, i) {
      return '<li class="k-step" data-s="next" data-k="' + s.key + '" style="--i:' + i + '">' + GLYPHS +
        '<span class="k-step__body"><span class="k-step__label">' + s.l[0] + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + s.tool + '</span></span></li>';
    }).join('') + '</ol>';
  }
  function approvedHTML(kind, line, rest, go) {
    return '<div class="k-approval" data-state="done" data-kind="' + kind + '" role="group" aria-label="' + line + '"><div class="k-approval__full"><div class="k-approval__in"><div class="k-approval__head"><h3 class="k-approval__title">' + line + '</h3></div></div></div>' +
      '<div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it" data-go="' + go + '">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">' + line + '<span class="k-approval__rest"> · ' + rest + '</span></span></span></button></div></div>';
  }
  function panelHTML() {
    return '<div class="k-briefpanel s-build-panel"><header class="k-briefpanel__head s-build-head"><h2 class="k-sr">Build</h2>' +
      '<div class="s-build-state" data-state="running">' +
        '<span class="s-build-state__run"><span class="k-live" aria-hidden="true"></span><span>Building</span><span class="s-build-clock k-num">0s</span></span>' +
        '<span class="s-build-state__stop">' + I('stop', 'k-i--sm') + '<span>Stopped</span></span>' +
        '<span class="s-build-state__fail">' + I('warning-circle', 'k-i--sm') + '<span>Didn’t finish</span></span>' +
        '<span class="s-build-state__done">' + I('check-circle', 'k-i--sm') + '<span>Live</span></span></div>' +
      '<span class="k-briefpanel__meta s-build-counts" aria-live="off"></span>' +
      '<button class="k-btn k-btn--primary k-btn--sm s-build-open" data-go="live.html" hidden><span class="k-btn__label">Open the app</span></button></header>' +
      '<div class="s-build-body"><section class="s-build-map" aria-label="The build, on the map of how the app flows"></section>' + sideHTML() + '</div></div>';
  }
  function sideHTML() {
    return '<section class="s-build-side" aria-label="Checks and log"><section class="k-checklist" aria-label="Build checks"></section>' +
      '<section class="k-log" data-theme="dark" data-filter="all" data-follow="on" aria-label="Build log">' +
        '<header class="k-log__bar"><div class="k-seg k-seg--sm k-log__seg" role="group" aria-label="Show"><button class="k-seg__item" data-f="all" aria-pressed="true">All <span class="k-num" data-n="all">0</span></button><button class="k-seg__item" data-f="warn" aria-pressed="false" data-tip="Warnings">' + I('warning', 'k-i--sm') + '<span class="k-sr">Warnings</span><span class="k-num" data-n="warn">0</span></button><button class="k-seg__item" data-f="error" aria-pressed="false" data-tip="Errors">' + I('x-circle', 'k-i--sm') + '<span class="k-sr">Errors</span><span class="k-num" data-n="error">0</span></button></div>' +
        '<span class="k-log__spacer"></span><span class="k-log__live"><span class="k-live"></span>Running</span>' +
        '<button class="k-iconbtn k-log__follow" aria-label="Follow" data-tip="Follow" aria-pressed="true">' + I('arrow-line-down') + '</button><button class="k-iconbtn k-log__copy" aria-label="Copy for a developer" data-tip="Copy for a developer">' + I('copy') + '</button></header>' +
        '<div class="k-log__body" role="log" aria-live="off" tabindex="0" aria-label="Log lines"><div class="k-log__empty">' + I('check-circle') + '<span>No errors</span></div></div>' +
        '<div class="k-log__jump"><button class="k-btn k-btn--secondary k-btn--sm" data-jump><span class="k-btn__label">' + I('arrow-down') + '<span data-new>Latest</span></span></button></div>' +
      '</section></section>';
  }
  function noticeHTML(text) {
    return '<div class="k-notice k-notice--info s-build-notice" role="status">' + I('info', 'k-notice__glyph') +
      '<p class="k-notice__text"><span class="k-sr">Note: </span>' + text + ' <button class="k-notice__action" data-act="resume">Carry on' + I('caret-right', 'k-i--sm') + '</button></p></div>';
  }
  function errHTML() {
    return '<div class="k-err s-build-err" data-state="error" role="alert">' +
      '<div class="k-err__full"><div class="k-err__in">' +
        '<div class="k-err__head"><span class="k-err__status"><span class="k-err__s" data-for="error">' + I('warning-circle', 'k-i--sm') + 'Didn’t work</span><span class="k-err__s" data-for="fixing"><span class="k-spinner k-spinner--heat"></span><span class="k-err__verb">Fixing it</span></span></span>' +
          '<span class="k-err__safe" tabindex="0" data-tip="Every page made so far is kept">' + I('shield-check', 'k-i--sm') + 'Nothing is lost</span></div>' +
        '<p class="k-err__what">I couldn’t finish the Patients page: appointments don’t keep a room yet.</p>' +
        '<div class="k-err__foot"><div class="k-err__swap"><div class="k-err__acts"><button class="k-btn k-btn--primary k-btn--sm" data-act="fix"><span class="k-btn__label">Fix it for me</span></button><button class="k-btn k-btn--secondary k-btn--sm" data-act="retry" data-tip="2 tries left"><span class="k-btn__label">Try again</span></button></div>' +
          '<p class="k-err__work">Adding a room to appointments</p></div>' +
          '<button class="k-err__more" aria-expanded="false" aria-controls="s-build-raw">' + I('caret-right', 'k-i--sm') + '<span>Show technical details</span></button></div>' +
        '<div class="k-err__raw" id="s-build-raw"><div class="k-err__raw-clip"><div class="k-err__raw-body">' +
          '<p class="k-err__ctx">build 1 · page /patients · attempt <span data-attempt>1</span> of 3</p><pre class="k-err__code k-mono">check failed: tsc --noEmit\nsrc/app/patients/page.tsx(42,18): error TS2339: Property \'room\' does not exist on type \'Appointment\'.\n1 error · build 1 · 1m 43s</pre>' +
          '<button class="k-btn k-btn--ghost k-btn--sm" data-act="copy-err"><span class="k-btn__label">' + I('copy', 'k-i--sm') + 'Copy for a developer</span></button></div></div></div>' +
      '</div></div>' +
      '<div class="k-err__done"><button class="k-answered k-err__line" data-tip="Show the Patients page" data-act="show-patients">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Fixed<span class="k-err__rest"> · added a room to appointments</span></span></span></button></div></div>';
  }

  /* ---------------- CheckList: the gates (Technical) ---------------- */
  var WORD = { passed: 'Passed', running: 'Running', waiting: 'Waiting', failed: 'Failed' }, GL = { passed: 'check-circle', waiting: 'circle-dashed', failed: 'x-circle' };
  function gateGlyph(s) { return '<span class="k-checklist__glyph" data-tip="' + WORD[s] + '">' + (GL[s] ? I(GL[s]) : '<span class="k-live"></span>') + '<span class="k-sr">' + WORD[s] + '</span></span>'; }
  function gateNums(g, st) {
    if (st.s === 'waiting') return ['', ''];
    if (st.s === 'running') return [num(st.n) + (g.key === 'types' ? ' files' : ' of ' + num(g.of)), 'Checking'];
    return [num(g.of) + ' ' + g.unit, ''];
  }
  function gateSubs(g, t) {
    return g.subs.map(function (s) {
      var st = t < s[2] ? 'waiting' : t < s[3] ? 'running' : 'passed';
      return '<li class="k-checklist__sub" data-state="' + st + '">' + gateGlyph(st) + '<span>' + s[0] + (s[1] ? ' <span class="k-checklist__px">' + s[1] + '</span>' : '') + '</span><span class="k-checklist__n">' + (st === 'passed' ? num(8) + ' visits' : '') + '</span></li>';
    }).join('');
  }
  function gateCount(n) { return '<span class="k-checklist__tech">' + num(n) + ' of ' + num(4) + ' passed</span><span class="k-checklist__plain">' + num(n) + ' of ' + num(4) + ' done</span>'; }
  function checksHTML(G, t) {
    var gates = gatesFrom(G == null ? 1e9 : G);
    return '<div class="k-checklist__head"><h3 class="k-checklist__title">Checks</h3><span class="k-checklist__count" data-count>' + gateCount(0) + '</span></div><ul class="k-checklist__list">' +
      gates.map(function (g) {
        var st = gateAt(g, t), n = gateNums(g, st);
        var name = '<span class="k-checklist__name"><span class="k-checklist__tech">' + g.name + '</span><span class="k-checklist__plain">' + g.plain + '</span></span><span class="k-checklist__n"><span class="k-checklist__tech">' + n[0] + '</span><span class="k-checklist__plain">' + n[1] + '</span></span>';
        return '<li class="k-checklist__item" data-state="' + st.s + '" data-gate="' + g.key + '">' + (g.subs
          ? '<button class="k-checklist__row" aria-expanded="false">' + gateGlyph(st.s) + name + I('caret-right', 'k-i--sm k-checklist__caret') + '</button><div class="k-checklist__more" hidden><ul class="k-checklist__subs">' + gateSubs(g, t) + '</ul></div>'
          : '<div class="k-checklist__row k-checklist__row--static">' + gateGlyph(st.s) + name + '</div>') + '</li>';
      }).join('') + '</ul>';
  }

  /* ---------------- state ---------------- */
  var S = { map: null, TL: FIRST, LOG: LOG_FIRST, t: 0, running: false, stopped: false, hold: false, mode: 'building', applied: {}, parts: {}, logAt: 0, counts: { all: 0, warn: 0, error: 0 }, unseen: 0,
    lastT: 0, raf: 0, ended: false, moved: {}, tries: 2, busy: false, fixing: null };
  var thread, composer, ta, sendBtn, hint, cinder, cgen = 0, split = null;
  ORDER.forEach(function (id) { S.parts[id] = []; for (var i = 0; i < PARTS[id]; i++) S.parts[id].push('raw'); });

  /* ---------------- the conversation ---------------- */
  function scrollThread(instant) { requestAnimationFrame(function () { thread.scrollTo({ top: thread.scrollHeight, behavior: RM || instant ? 'auto' : 'smooth' }); }); }
  function append(html, before) { var w = document.createElement('div'); w.innerHTML = html; var el = w.firstChild; thread.insertBefore(el, before || null); scrollThread(); return el; }
  function rise(el, d) { if (!RM) el.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 280, delay: d || 0, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' }); }
  function leave(el) { return el.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished.then(function () { el.remove(); }); }
  function crossfade(el, html) {
    if (RM) { el.innerHTML = html; return; }
    var a = el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 100, easing: 'ease', fill: 'forwards' });
    a.onfinish = function () { el.innerHTML = html; var b = el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 140, easing: 'ease', fill: 'forwards' }); b.onfinish = function () { b.cancel(); a.cancel(); }; };
  }
  function stream(text) {   // Studio's line: words stream in behind an ember caret
    var m = append('<div class="k-msg k-msg--streaming" aria-live="polite" aria-busy="true"><p class="k-msg__text"></p></div>'), p = $('.k-msg__text', m);
    if (RM) { p.textContent = text; m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy'); return Promise.resolve(m); }
    var words = text.split(' '), i = 0, caret = document.createElement('span'); caret.className = 'k-msg__caret'; caret.setAttribute('aria-hidden', 'true'); p.appendChild(caret);
    return new Promise(function (done) {
      (function next() {
        if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = (i ? ' ' : '') + words[i++]; p.insertBefore(w, caret); setTimeout(next, 34); }
        else { caret.remove(); m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy'); done(m); }
      })();
    });
  }
  function said(text) { return append('<div class="k-msg"><p class="k-msg__text">' + esc(text) + '</p></div>'); }
  function stepEl(k) { return $('.k-step[data-k="' + k + '"]', thread); }
  function setStep(k, s, sub, animate, secs) {
    var li = stepEl(k); if (!li) return;
    var st = STEPS.filter(function (x) { return x.key === k; })[0], label = $('.k-step__label', li);
    var text = s === 'live' ? st.l[1] : s === 'done' ? st.l[2] : st.l[0];
    var html = s === 'done' && st.page ? '<a class="k-step__link" href="#' + k + '" data-act="show" data-page="' + k + '">' + text + I('arrow-up-right', 'k-i--sm') + '</a>' : text;
    if (s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    var subHTML = s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : s === 'failed' ? '<span class="k-step__word">Didn’t finish</span>' : sub || '';
    if (li._sub !== subHTML) { li._sub = subHTML; $('.k-step__sub', li).innerHTML = subHTML; }
    $('.k-step__detail', li).textContent = st.tool + (s === 'done' && secs ? ' · ' + secs.toFixed(1) + 's' : s === 'failed' ? ' · 1 error' : '');
    if (li.dataset.s === s && li._html === html) return;
    li.dataset.s = s; li._html = html;
    if (animate) crossfade(label, html); else label.innerHTML = html;
  }
  var HINT = '<span class="k-kbd">Esc</span><span>to stop</span>';
  function busy(on) {
    S.busy = on; composer.toggleAttribute('data-busy', on);
    ta.placeholder = on ? 'Tell me what to change while I work' : 'Tell me what to change';
    hint.innerHTML = on ? HINT : ''; sendBtn.disabled = !ta.value.trim();
  }
  function topLive(on) {   // the top bar's Build view carries the ember dot only while Studio works
    $$('.k-topbar .k-seg[aria-label="View"] .k-seg__item[aria-pressed="true"], .s-tabs [data-tab-btn="panel"]').forEach(function (v) {
      var d = $('.k-live', v); if (on && !d) v.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
    });
    var side = $('.s-build-side'); if (side) Shell.paneLive(side, on);
  }

  /* ---------------- the head ---------------- */
  function fmt(t) { t = Math.floor(t); var m = Math.floor(t / 60); return (m ? m + 'm ' : '') + (t % 60) + 's'; }
  function head(state) { var h = $('.s-build-state'); if (h.dataset.state !== state) h.dataset.state = state; $('.s-build-open').hidden = state !== 'done'; }
  function counts(st) {
    var el = $('.s-build-counts'), t = tech(), html;
    if (st.done) html = t ? num(9) + ' routes<span class="s-build-c-more"> · ' + num(4) + ' tables</span> · ' + num(fmt(S.TL.E)) + '<span class="s-build-c-more"> · $1.84</span>'
      : num(8) + ' pages<span class="s-build-c-more"> · ' + num(4) + ' kinds of things</span><span class="s-build-c-time"> · <span class="s-build-c-in">built in </span>' + num(fmt(S.TL.E)) + '</span>';
    else html = t ? num(st.routes) + ' of ' + num(9) + ' routes' : num(st.built) + ' of ' + num(8) + ' pages';
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
    $('.s-build-clock').textContent = fmt(Math.min(st.t, S.TL.E || st.t));
  }

  /* ---------------- the map ---------------- */
  function content(n, stage) { return stage === 'build' ? BuildPages.html(n.id, S.parts[n.id]) : null; }
  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) { es.forEach(function (e) { BuildPages.fit(e.target); }); }) : null;
  function dress() {   // after the map renders: scale each page to its slot; Technical names each page's file in its tooltip
    $$('.s-fm-node__slot', S.map.board).forEach(function (s) { if (ro) ro.observe(s); else BuildPages.fit(s); });
    ORDER.forEach(tip);
  }
  function tip(id) {
    var n = S.map.node(id); if (!n) return;
    if (tech() && S.map.stage() === 'build') n.setAttribute('data-tip', (id === 'patients' ? 'src/app/patients · 2 routes' : FILE[id][0]) + (S.applied[id] && S.applied[id].s === 'built' ? ' · ' + FILE[id][1] + ' lines' : ''));
    else n.removeAttribute('data-tip');
  }
  function setParts(id, parts) {
    var slot = S.map.slot(id); S.parts[id] = parts;
    if (!slot) return;
    $$('.s-build-part', slot).forEach(function (p) { var b = parts[+p.dataset.p]; if (p.dataset.b !== b) p.dataset.b = b; });
  }

  /* ---------------- Cinder: on the page being written; home for the checks; done, once ---------------- */
  function work(el) {   // the build outpaces a walk across the map: the other pieces stop being stepping stones until it lands, so it leaps in one hop
    if (!cinder || !el) return; var g = ++cgen; cinder.mood('working');
    if (S.map && S.map.board.contains(el)) $$('[data-cinder-perch]', S.map.board).forEach(function (x) { if (x !== el) { x.removeAttribute('data-cinder-perch'); x.setAttribute('data-s-perch', ''); } });
    cinder.work(el).then(function () { if (g === cgen) perches(); });
  }
  function perches() { if (S.map) $$('[data-s-perch]', S.map.board).forEach(function (x) { x.removeAttribute('data-s-perch'); x.setAttribute('data-cinder-perch', ''); }); }
  function home(mood) { if (!cinder) return; ++cgen; perches(); cinder.mood(mood || 'idle'); cinder.home(); }

  /* ---------------- apply the state at t: the map, the steps, the head, the checks, the log ---------------- */
  function apply(animate) {
    var TL = S.TL, st = at(TL, S.t);
    ORDER.forEach(function (id) {
      var p = st.pages[id], was = S.applied[id] || {}, ph = p.ph || '';
      p.n = PARTS[id];
      var parts = partsOf(p);
      if (was.s !== p.s || was.ph !== ph) {
        if (p.s !== 'raw') S.map.wear(id, true); else S.map.wear(id, false);
        S.map.state(id, p.s);
        if (animate && p.s === 'firing' && ph === 'write' && was.ph !== 'write' && (!cinder || cinder.state().work !== S.map.node(id))) work(S.map.node(id));
      }
      /* its last part is landing (or its fix is done): Cinder nods, and sets off for the next page so it is there as that one is written */
      var fx = TL.pages[id].fix;
      if (animate && p.s === 'firing' && !S.moved[id] && (fx ? ph === 'check' && st.t >= fx[1] : ph === 'write' && p.k === p.n - 1)) {
        S.moved[id] = 1; if (cinder && !RM) cinder.react('nod');
        var nx = ORDER.filter(function (x) { return st.pages[x].s === 'raw'; })[0]; if (nx) work(S.map.node(nx));
      }
      if (parts.join() !== S.parts[id].join() || !was.s) setParts(id, parts);
      var tipped = !S.applied[id] || S.applied[id].s !== p.s; S.applied[id] = { s: p.s, ph: ph, k: p.k }; if (tipped) tip(id);
      /* its step */
      if (p.s === 'raw') setStep(id, 'next', '', animate);
      else if (p.s === 'failed') setStep(id, 'failed', '', animate);
      else if (p.s === 'built' || ph === 'start') { var w = TL.pages[id].w; setStep(id, 'done', '', animate, w ? TL.pages[id].c - w[0] : null); }
      else setStep(id, 'live', ph === 'write' ? esc(BuildPages.label(id, p.k)) + ' · ' + num(p.k + 1) + ' of ' + num(p.n) : ph === 'fix' ? 'Fixing ' + num(2) + ' small mistakes' : 'Checking it', animate);
    });
    /* the checks and the start */
    var G = TL.G, Sx = TL.S;
    if (G == null || st.t < G) setStep('check', 'next', '', animate);
    else if (st.t < Sx) { var gs = gatesFrom(G), i = st.gates.map(function (g) { return g.s; }).indexOf('running'); setStep('check', 'live', i < 0 ? '' : esc(gs[i].plain) + ' · ' + num(i + 1) + ' of ' + num(4), animate); }
    else setStep('check', 'done', '', animate, Sx - G);
    if (Sx == null || st.t < Sx) setStep('start', 'next', '', animate);
    else if (st.t < TL.E) setStep('start', 'live', '', animate);
    else setStep('start', 'done', '', animate, TL.E - Sx);
    if (animate && G != null && st.t >= G && S.lastT < G) home('working');   // the checks: Cinder works from home
    /* the live step stays in view */
    var live = $('.k-step[data-s="live"]', thread);
    if (animate && live && live !== S.liveStep) { S.liveStep = live; var tb = thread.getBoundingClientRect(), r = live.getBoundingClientRect(); if (r.bottom > tb.bottom - 56) thread.scrollTop += r.bottom - tb.bottom + 72; }
    counts(st);
    gates(st, animate); logTo(st.t, animate);
    S.lastT = st.t;
    return st;
  }

  /* the gates, in place: a gate changing state crossfades its glyph and number */
  function gates(st, animate) {
    var box = $('.s-build-side .k-checklist'); if (!box) return;
    if (!box.firstChild) box.innerHTML = checksHTML(S.TL.G, st.t);
    var gs = gatesFrom(S.TL.G == null ? 1e9 : S.TL.G);
    gs.forEach(function (g, i) {
      var it = $('[data-gate="' + g.key + '"]', box), gst = gateAt(g, st.t), sig = gst.s + gst.n + (g.subs ? gateSubs(g, st.t) : '');
      if (it._sig === sig) return; var turned = it.dataset.state !== gst.s; it._sig = sig;
      var put = function () {
        it.dataset.state = gst.s; var row = it.firstElementChild, n = gateNums(g, gst);
        $('.k-checklist__glyph', row).outerHTML = gateGlyph(gst.s);
        $('.k-checklist__n .k-checklist__tech', row).innerHTML = n[0]; $('.k-checklist__n .k-checklist__plain', row).textContent = n[1];
        if (g.subs) $('.k-checklist__subs', it).innerHTML = gateSubs(g, st.t);
      };
      if (!turned || !animate || RM) return put();
      it.setAttribute('data-swapping', ''); setTimeout(function () { put(); requestAnimationFrame(function () { it.removeAttribute('data-swapping'); }); }, 200);
    });
    $('[data-count]', box).innerHTML = gateCount(st.passed);
  }

  /* the log: lines arrive as the build passes them; the newest flashes; scrolling up pauses Follow */
  function wall(t) { var s = 10 * 3600 + 41 * 60 + 2 + Math.floor(t); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (x) { return ('0' + x).slice(-2); }).join(':'); }
  function logTo(now, animate) {
    var log = $('.s-build-side .k-log'); if (!log) return;
    var body = $('.k-log__body', log), html = '', L;
    while (S.logAt < S.LOG.length && S.LOG[S.logAt][0] <= now) {
      L = S.LOG[S.logAt++];
      if (L[1] === '--') { html += '<div class="k-log__phase" role="separator" aria-label="' + esc(L[2]) + '" data-i="' + (S.logAt - 1) + '"><span>' + esc(L[2]) + '</span><span class="k-log__rule"></span><span class="k-num"></span></div>'; continue; }
      S.counts.all++; if (L[1] !== 'info') S.counts[L[1]]++;
      var lvl = L[1] === 'warn' ? I('warning', 'k-i--sm') + '<span class="k-sr">Warning</span>' : L[1] === 'error' ? I('x-circle', 'k-i--sm') + '<span class="k-sr">Error</span>' : '';
      html += '<div class="k-log__line' + (animate ? ' is-new' : '') + '" data-level="' + L[1] + '"><time class="k-log__time">' + wall(L[0]) + '</time><span class="k-log__lvl">' + lvl + '</span><span class="k-log__msg">' + esc(L[2]) + '</span></div>';
      if (log.dataset.follow === 'off') S.unseen++;
    }
    if (html) {
      $('.k-log__empty', body).insertAdjacentHTML('beforebegin', html);
      ['all', 'warn', 'error'].forEach(function (k) { $('[data-n="' + k + '"]', log).textContent = S.counts[k]; });
      $('[data-new]', log).textContent = S.unseen ? S.unseen + ' new' : 'Latest';
      if (log.dataset.follow === 'on') body.scrollTop = body.scrollHeight;
      logEmpty();
    }
    $$('.k-log__phase', body).forEach(function (p) { var X = S.LOG[+p.dataset.i], n = $('.k-num', p); if (!n.textContent && X[3] && now >= X[0] + X[3]) n.textContent = X[3].toFixed(1) + 's'; });
  }
  function logEmpty() { var log = $('.s-build-side .k-log'), f = log.dataset.filter, none = f !== 'all' && !S.counts[f]; log.toggleAttribute('data-empty', none); if (none) $('.k-log__empty span', log).textContent = f === 'warn' ? 'No warnings' : 'No errors'; }
  function logReset() { var log = $('.s-build-side .k-log'); $$('.k-log__line, .k-log__phase', log).forEach(function (n) { n.remove(); }); S.logAt = 0; S.counts = { all: 0, warn: 0, error: 0 }; S.unseen = 0; }
  function logLive(on) {
    var log = $('.s-build-side .k-log'), f = $('.k-log__follow', log); log.toggleAttribute('data-live', on);
    if (on) { f.removeAttribute('aria-disabled'); f.setAttribute('data-tip', 'Follow'); } else { f.setAttribute('aria-disabled', 'true'); f.setAttribute('data-tip', S.ended ? 'The build has finished' : 'The build isn’t running'); }
  }
  function setFollow(on) { var log = $('.s-build-side .k-log'), body = $('.k-log__body', log); log.dataset.follow = on ? 'on' : 'off'; $('.k-log__follow', log).setAttribute('aria-pressed', String(on)); if (on) { S.unseen = 0; $('[data-new]', log).textContent = 'Latest'; body.scrollTop = body.scrollHeight; } }

  /* ---------------- running ---------------- */
  function loop(now) {
    if (!S.running) { S.raf = 0; return; }
    var dt = Math.min(0.1, (now - S.prev) / 1000); S.prev = now;
    S.t += dt * S.TL.rate(S.t);
    var end = S.TL.S != null ? Math.max(S.TL.E, waveEnd(S.TL)) : S.TL.E;
    if (end != null && S.TL.S != null && S.t >= S.TL.E && !S.doneFired) { S.doneFired = true; apply(true); finale(); }
    if (end != null && S.t >= end) { S.t = end; S.running = false; S.raf = 0; apply(true); return finished(); }
    apply(true);
    S.raf = requestAnimationFrame(loop);
  }
  function run(TL, LOG, t0) {
    if (TL !== S.TL) { S.TL = TL; if (LOG !== S.LOG) { logReset(); S.LOG = LOG; } }
    if (t0 != null) S.t = t0;
    S.running = true; S.stopped = false; S.doneFired = S.t >= (TL.E || 1e9);
    busy(true); head('running'); topLive(true); logLive(true);
    S.prev = performance.now(); if (!S.raf) S.raf = requestAnimationFrame(loop);
  }
  function finished() {   // a run reached its end: running (the first build), or failed again (Try again)
    if (S.TL.name === 'retry') return helpAgain();
    S.ended = true;
  }

  /* ---------------- the moment it runs: the pages cool along the journey, Cinder burns white-hot once, one line ---------------- */
  function finale(instant) {
    busy(false); head('done'); topLive(false); S.ended = true; logLive(false); liveTopbar();
    if (cinder) { ++cgen; cinder.mood('idle'); if (!instant && !RM) cinder.react('done'); }
    var err = $('.s-build-err'); if (err) { err.dataset.state = 'fixed'; }
    var line = 'It’s running. Try it, then tell me what to change.';
    if (instant) said(line); else stream(line);
  }

  /* ---------------- Stop and Carry on ---------------- */
  function stop() {
    if (!S.running) return;
    if (S.mode === 'failed') return backToHelp();
    S.running = false; S.stopped = true;
    var st = at(S.TL, S.t), cur = ORDER.filter(function (id) { return st.pages[id].s === 'firing' && st.pages[id].ph !== 'start'; })[0];
    if (cur) {   // the page being written stops: what it has is kept, the part in progress goes back to the plan
      var p = st.pages[cur]; p.n = PARTS[cur]; p.hot = -1;
      S.map.state(cur, 'stopped'); setParts(cur, partsOf(p)); S.applied[cur] = { s: 'stopped', ph: '', k: p.k };
    }
    ORDER.forEach(function (id) { if (S.map.state(id) === 'firing') { S.map.state(id, 'built'); S.applied[id] = { s: 'built', ph: '' }; } });   // the start, stopped: the pages are made
    var live = $('.k-step[data-s="live"]', thread); if (live) setStep(live.dataset.k, 'stopped', '', true);
    $$('.k-checklist__item[data-state="running"]').forEach(function (it) { it._sig = ''; it.dataset.state = 'waiting'; $('.k-checklist__glyph', it).outerHTML = gateGlyph('waiting'); $('.k-checklist__n .k-checklist__tech', it).innerHTML = ''; $('.k-checklist__n .k-checklist__plain', it).textContent = ''; });
    head('stopped'); topLive(false); busy(false); logLive(false);
    var left = ORDER.filter(function (id) { return st.pages[id].s === 'raw'; }).length, text;
    if (cur) text = 'Stopped. ' + nodeOf(cur).name + (left ? ' and the ' + (left === 1 ? 'page' : left + ' pages') + ' after it aren’t' : ' isn’t') + ' made yet. Nothing is lost.';
    else if (S.TL.S == null || st.t < S.TL.S) text = 'Stopped. Every page is made; the checks didn’t finish. Nothing is lost.';
    else text = 'Stopped. Every page is made and checked; Harbour Clinics isn’t running yet.';
    rise(append(noticeHTML(text)));
    home('idle');
  }
  function resume() {
    if (S.running || !S.stopped) return;
    $$('.s-build-notice', thread).forEach(leave);
    ORDER.forEach(function (id) { if (S.applied[id] && S.applied[id].s === 'stopped') S.applied[id] = { s: 'stopped-x' }; });
    $$('.k-checklist__item').forEach(function (it) { it._sig = ''; });
    run(S.TL, S.LOG);
    var st = at(S.TL, S.t), cur = ORDER.filter(function (id) { return st.pages[id].s === 'firing'; })[0];
    if (cur) work(S.map.node(cur)); else if (S.TL.G != null && S.t >= S.TL.G) home('working');
  }

  /* ---------------- needs help: Fix it for me, Try again ---------------- */
  function err() { return $('.s-build-err', thread); }
  function heat(verb, work_) {
    var e = err(); $('.k-err__verb', e).textContent = verb; $('.k-err__work', e).textContent = work_; e.dataset.state = 'fixing';
  }
  function fixIt() {   // Cinder works on the card while the room is added, then on Patients as it is written again (apply sends it)
    if (S.running || S.ended) return;
    S.fixing = 'fix'; heat('Fixing it', 'Adding a room to appointments');
    work(err());
    run(fixTL(), LOG_FIX, HELD);
  }
  function retry() {
    if (S.running || S.ended || !S.tries) return;
    S.fixing = 'retry'; S.tries--; heat('Trying again', 'Writing the Patients page again');
    var b = $('[data-act="retry"]', err()); if (b) b.setAttribute('data-tip', S.tries ? S.tries + (S.tries === 1 ? ' try left' : ' tries left') : 'No tries left');
    run(retryTL(), LOG_RETRY, HELD);
    work(S.map.node('patients'));
  }
  function helpAgain() {   // Try again failed the same way
    var a = $('[data-attempt]', thread); if (a) a.textContent = 3 - S.tries;
    if (!S.tries) { var b = $('[data-act="retry"]', err()); if (b) b.remove(); }
    backToHelp(true);
    var an = $('#s-build-announce'); if (an) an.textContent = 'Didn’t work again';
  }
  function backToHelp(again) {
    S.running = false; S.fixing = null;
    S.TL = heldTL(); S.t = HELD; if (S.LOG !== LOG_HELD) { logReset(); S.LOG = LOG_HELD; }
    ORDER.forEach(function (id) { S.applied[id] = null; });
    $$('.k-checklist__item').forEach(function (it) { it._sig = ''; });
    apply(false);
    err().dataset.state = 'error'; head('failed'); busy(false); topLive(false); logLive(false);
    if (cinder) { ++cgen; cinder.mood('help'); cinder.home(); if (again && !RM) cinder.attend(S.map.node('patients'), 1600); }
  }

  /* ---------------- the build passed: the project is live (App opens live.html), Versions lists the first build ---------------- */
  function liveTopbar() {
    var old = $('.k-topbar'); if (!old || old.dataset.live) return;
    var d = document.createElement('div');
    d.innerHTML = Shell.topbar({ state: 'live', view: 'build', links: { build: 'first-build.html', plan: S.techScreen ? 'technical-plan.html' : 'plan-ready.html' } });
    d.firstChild.dataset.live = '1'; old.replaceWith(d.firstChild);
    versions();
  }
  function versions() {
    var btn = $('.k-topbar [aria-label="Versions"]'); if (!btn || btn.closest('.k-versions-anchor')) return;
    var a = document.createElement('div'); a.className = 'k-versions-anchor'; btn.parentNode.insertBefore(a, btn); a.appendChild(btn);
    btn.setAttribute('data-ver-trigger', ''); btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false');
    a.insertAdjacentHTML('beforeend', '<div class="k-versions" role="dialog" aria-label="Versions"><ul class="k-versions__list"><li class="k-versions__row" aria-current="true">' + I('cube', 'k-versions__kind') +
      '<div class="k-versions__main"><span class="k-versions__title" data-trunc>First full build</span><span class="k-versions__when">Today, 10:43<span class="k-versions__tech"> · $1.84</span></span></div><span class="k-versions__status k-versions__status--live">Live</span></li></ul>' +
      '<button class="k-versions__all" type="button" data-go="live.html"><span>All versions</span>' + I('arrow-up-right', 'k-i--sm') + '</button></div>');
  }

  /* ---------------- a page named in a step: light it on the map ---------------- */
  function show(id) {
    var tab = $('[data-tab-btn="panel"]'); if (matchMedia('(max-width: 760px)').matches && tab) tab.click();
    var n = S.map.node(id); if (!n) return;
    Shell.unfold($('.s-build-map'));
    if (S.map.root.hasAttribute('data-pan')) n.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: RM ? 'auto' : 'smooth' });
    S.map.light('node:' + id); clearTimeout(show.t); show.t = setTimeout(function () { if (S.map.root.querySelector('.is-lit') === n) S.map.light(null); }, 1600);
  }

  /* ---------------- the composer ---------------- */
  function send() {
    var v = ta.value.trim(); if (!v) return;
    ta.value = ''; ta.style.height = ''; sendBtn.disabled = true;
    append('<div class="k-msg k-msg--you"><p class="k-msg__text"></p></div>').firstChild.textContent = v;
    if (S.mode === 'failed' && !S.ended && !S.running) { fixIt(); return; }   // anything said while it needs help is taken as "go ahead and fix it"
    var m = said(S.running ? 'I’ll make that change once the build is done.' : S.ended ? 'I’ll make that change in the running app.' : 'I’ll make that change when the build carries on.'); rise(m);
  }

  /* ---------------- mount ---------------- */
  function start(o) {
    o = o || {}; S.mode = o.mode || 'building'; S.techScreen = !!o.technical;
    var q = new URLSearchParams(location.search), qa = q.get('at');
    var AT = qa == null ? null : qa === 'end' ? 1e9 : +qa;
    S.hold = q.has('hold') || AT != null;
    document.querySelector('.s-app').classList.add('s-build');
    thread = $('.s-thread'); composer = $('.k-composer'); ta = $('.k-composer__input'); sendBtn = $('.k-send'); hint = $('.k-composer__hint');
    thread.innerHTML = '<div class="s-build-past">' + approvedHTML('brief', 'Brief approved', 'version ' + num(1), 'interview-v2.html#ready') +
      approvedHTML('plan', 'Plan approved', o.technical ? 'spec v2' : num(8) + ' pages', o.technical ? 'technical-plan.html' : 'plan-ready.html') + '</div>' +
      '<span class="k-sr" aria-live="polite" id="s-build-announce"></span>';
    $('.s-panel').innerHTML = panelHTML();
    var mapEl = $('.s-build-map'), intro = S.mode === 'building' && AT == null && !o.from;
    var init = {}; ORDER.forEach(function (id) { init[id] = intro ? 'planned' : 'raw'; }); D.records.forEach(function (r) { init['rec:' + r.id] = 'planned'; });
    S.map = FlowMap.mount(mapEl, { data: D, stage: intro ? 'plan' : 'build', look: D.look, state: init, content: content });
    if (intro) ORDER.forEach(function (id) { S.map.wear(id, true); });
    new MutationObserver(dress).observe(S.map.board, { childList: true }); dress();
    document.addEventListener('shell:view', function () { dress(); counts(at(S.TL, S.t)); });
    split = Shell.split($('.s-build-body'), { key: 'tbuild', a: mapEl, b: $('.s-build-side'), kind: 'line', def: 'calc(100% - 361px)', label: 'Resize the map and the checks',
      min: { a: 480, b: 320 }, fold: { a: { icon: 'flow-arrow', label: 'Map' }, b: { icon: 'list-checks', label: 'Checks and log' } } });
    cinder = Kiln.cinder.live({ home: '.k-composer, .s-body > .k-rail .k-rail__foot' });

    if (S.mode === 'failed') {   // needs-help: the run held at Patients
      S.TL = heldTL(); S.LOG = LOG_HELD; S.t = HELD;
      thread.insertAdjacentHTML('beforeend', '<div class="k-msg"><p class="k-msg__text">I’m starting with Today, because the front desk opens it all day.</p></div>' + stepsHTML(false) + errHTML());
      apply(false); head('failed'); busy(false); logLive(false);
      if (tech()) { openRaw(true); setTimeout(function () { scrollThread(true); }, 320); }
      scrollThread(true);
      cinder.mood('help');
      (async function () { await sleep(700); if (S.running || !cinder) return; cinder.attend(S.map.node('patients'), 1800); if (!RM) await cinder.react('startle'); cinder.mood('help'); })();
    } else if (S.mode === 'built' || AT != null || o.from != null) {   // first-build arrives as the app starts; ?at freezes a moment
      var t0 = AT != null ? Math.min(AT, waveEnd(FIRST)) : o.from != null ? o.from : FIRST.S;
      S.t = t0; S.TL = FIRST; S.LOG = LOG_FIRST;
      thread.insertAdjacentHTML('beforeend', '<div class="k-msg"><p class="k-msg__text">I’m starting with Today, because the front desk opens it all day.</p></div>' + stepsHTML(false));
      var st = apply(false);
      if (st.done) { S.doneFired = true; finale(true); }
      else if (S.hold) { head('running'); busy(true); logLive(true); topLive(true); var cur = ORDER.filter(function (id) { return st.pages[id].s === 'firing' && st.pages[id].ph !== 'start'; })[0]; if (cur) setTimeout(function () { work(S.map.node(cur)); }, 300); else cinder.mood('working'); }
      else { busy(true); head('running'); setTimeout(function () { run(FIRST, LOG_FIRST); }, RM ? 0 : 600); var c2 = ORDER.filter(function (id) { return st.pages[id].s === 'firing' && st.pages[id].ph !== 'start'; })[0]; if (c2) setTimeout(function () { work(S.map.node(c2)); }, 300); else cinder.mood('working'); }
      scrollThread(true);
    } else {   // building: the plan as it was approved, then the build stage, then the run
      head('running'); busy(true); topLive(true); counts(at(FIRST, 0)); cinder.mood('working');
      (async function () {
        await sleep(500);
        await S.map.fade(function () { ORDER.forEach(function (id) { S.map.state(id, 'raw'); S.map.wear(id, false); }); S.map.setStage('build'); });
        await stream('I’m starting with Today, because the front desk opens it all day.');
        append(stepsHTML(true)); work(S.map.node('today')); await sleep(RM ? 0 : 300);
        apply(false); run(FIRST, LOG_FIRST, 0);
      })();
    }

    /* events */
    document.addEventListener('click', function (e) {
      var t = e.target, c;
      if (t.closest('.k-stop')) { stop(); return; }
      if (t.closest('.k-send')) { send(); return; }
      if ((c = t.closest('[data-act]'))) {
        if (c.getAttribute('aria-disabled') === 'true') return;
        var a = c.dataset.act;
        if (a === 'resume') resume();
        else if (a === 'fix') fixIt();
        else if (a === 'retry') retry();
        else if (a === 'show') { e.preventDefault(); show(c.dataset.page); }
        else if (a === 'show-patients') show('patients');
        else if (a === 'copy-err' && !c.dataset.busy) { c.dataset.busy = 1; try { navigator.clipboard.writeText($('.k-err__code').textContent).catch(function () {}); } catch (x) {} Kiln.swap(c, I('check', 'k-i--sm') + 'Copied'); setTimeout(function () { Kiln.swap(c, I('copy', 'k-i--sm') + 'Copy for a developer'); delete c.dataset.busy; }, 2000); }
        return;
      }
      if (t.closest('.k-err__more')) { openRaw(!$('.k-err__raw').hasAttribute('data-open')); return; }
      /* the log */
      var log = t.closest('.k-log');
      if (log) {
        var f = t.closest('[data-f]');
        if (f) { $$('[data-f]', log).forEach(function (x) { x.setAttribute('aria-pressed', String(x === f)); }); log.dataset.filter = f.dataset.f; logEmpty(); return; }
        if (t.closest('.k-log__follow')) { if (!t.closest('[aria-disabled="true"]')) setFollow(log.dataset.follow !== 'on'); return; }
        if (t.closest('[data-jump]')) { setFollow(true); return; }
        var cp = t.closest('.k-log__copy');
        if (cp && !cp.dataset.busy) {
          var text = S.LOG.slice(0, S.logAt).map(function (L) { return L[1] === '--' ? '--- ' + L[2] + ' ---' : wall(L[0]) + ' ' + L[1].toUpperCase() + ' ' + L[2]; }).join('\n');
          try { navigator.clipboard.writeText(text).catch(function () {}); } catch (x) {}
          cp.dataset.busy = 1; Kiln.swap(cp, I('check')); cp.setAttribute('data-tip', 'Copied');
          setTimeout(function () { Kiln.swap(cp, I('copy')); cp.setAttribute('data-tip', 'Copy for a developer'); delete cp.dataset.busy; }, 1600);
        }
        return;
      }
      var row = t.closest('button.k-checklist__row');
      if (row) { var open = row.getAttribute('aria-expanded') === 'true', more = row.nextElementSibling; row.setAttribute('aria-expanded', String(!open)); more.hidden = open; if (!open) { more.classList.add('is-opening'); setTimeout(function () { more.classList.remove('is-opening'); }, 260); } return; }
      var v = t.closest('[data-ver-trigger]');
      if (v) { var pop = v.parentNode.querySelector('.k-versions'), op = !pop.hasAttribute('data-open'); pop.toggleAttribute('data-instant', e.detail === 0); pop.toggleAttribute('data-open', op); v.setAttribute('aria-expanded', String(op)); return; }
      if (!t.closest('.k-versions-anchor')) closeVersions();
    });
    var body = $('.s-build-side .k-log__body');
    body.addEventListener('scroll', function () {
      var log = $('.s-build-side .k-log'), atEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 4;
      if (!atEnd && log.dataset.follow === 'on' && log.hasAttribute('data-live')) setFollow(false); else if (atEnd && log.dataset.follow === 'off') setFollow(true);
    });
    body.addEventListener('animationend', function (e) { e.target.classList.remove('is-new'); });
    ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.isComposing) { e.preventDefault(); send(); }
      if (e.key === 'Escape' && S.running) { e.preventDefault(); stop(); }
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeVersions(); });
    document.addEventListener('shell:view', function (e) { if (err()) openRaw(e.detail === 'technical'); });
    document.addEventListener('shell:panes', function () {   // a pane folded: Cinder leaves what went out of sight
      var p = cinder && cinder.state().perch; if (p && !p.getClientRects().length) { ++cgen; cinder.home(); }
    });
    window.__build = { S: S, map: S.map, cinder: cinder, stop: stop, resume: resume, fix: fixIt, retry: retry, at: function (t) { return at(S.TL, t); }, apply: apply };
  }
  function openRaw(on) {   // the details unfold; a thread that was at its end stays there
    var e = err(); if (!e) return; var end = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 24;
    $('.k-err__raw', e).toggleAttribute('data-open', on); $('.k-err__more', e).setAttribute('aria-expanded', String(on));
    if (on && end) setTimeout(function () { scrollThread(); }, 320);
  }
  function closeVersions() { $$('.k-versions[data-open]').forEach(function (p) { p.removeAttribute('data-open'); p.previousElementSibling.setAttribute('aria-expanded', 'false'); }); }

  window.BuildRun = { start: function (o) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { start(o); }); else start(o); } };
})();
