/* Harbour Clinics' first build, as data: the pages and their sections, the gates, the log, and what the stage
   looks like at any moment t (seconds of build time, 0 to END). One source of truth for building.html (which plays it)
   and first-build.html (whose replay scrubs back through it). Markup is Kiln's PageSketch, StepList and CheckList. */
(function () {
  var END = 138, START = '10:41:02';

  /* each page: written from w[0] to w[1], checked until c; Patients' check finds 2 type errors in its record page,
     fixed during fix[0]–fix[1], then re-checked until c. The eight pages and their order are SCREENS.md's one list. */
  var PAGES = [
    { key: 'today', name: 'Today', route: '/today', w: [2, 13], c: 17,
      secs: [['nav', 20], ['hero', 40, 'Today at Harbour Quay'], ['kpis', 28], ['list', 52, 3]] },
    { key: 'my-day', name: 'My day', route: '/my-day', w: [13, 23], c: 27,
      secs: [['nav', 20], ['hero', 40, 'My day'], ['list', 84, 4]] },
    { key: 'appointments', name: 'Appointments', route: '/appointments', w: [23, 36], c: 40,
      secs: [['nav', 20], ['hero', 40, 'This week'], ['table', 84]] },
    { key: 'patients', name: 'Patients', route: '/patients', w: [36, 52], c: 65, fix: [56, 62],
      secs: [['nav', 20], ['hero', 40, 'Patients'], ['table', 84]] },
    { key: 'clinics', name: 'Clinics', route: '/clinics', w: [52, 66], c: 70,
      secs: [['nav', 20], ['hero', 40, 'Six clinics'], ['list', 84, 4]] },
    { key: 'invoices', name: 'Invoices', route: '/invoices', w: [66, 78], c: 82,
      secs: [['nav', 20], ['kpis', 32], ['table', 92]] },
    { key: 'book', name: 'Book online', route: '/book', w: [78, 89], c: 93,
      secs: [['brand', 44, 'Book a physio appointment'], ['form', 104]] },
    { key: 'sign-in', name: 'Sign in', route: '/sign-in', w: [89, 95], c: 98,
      secs: [['brand', 40, 'Harbour Clinics'], ['form', 108]] },
  ];
  var N = PAGES.length, FIXED = PAGES.filter(function (p) { return p.fix; })[0];
  var SECTIONS = PAGES.reduce(function (n, p) { return n + p.secs.length; }, 0);

  /* the build's gates, after every page is written */
  var GATES = [
    { key: 'types', name: 'Types', plain: 'Code has no mistakes', t: [98, 105], unit: 'files', of: 214 },
    { key: 'build', name: 'Production build', plain: 'The app builds', t: [105, 118], unit: 'pages', of: N },
    { key: 'pages', name: 'Pages', plain: 'Pages open on any screen', t: [118, 130], unit: 'visits', of: N * 3,
      subs: [['Desktop', '1440 px', 118, 122], ['Phone', '390 px', 122, 126], ['Dark theme', '', 126, 130]] },
    { key: 'forms', name: 'Forms', plain: 'Forms save', t: [130, 134], unit: 'forms', of: 5 },
  ];
  var BOOT = [134, END];   /* starting the app */

  /* the replay's events: what was made, past tense (Simple, Technical) */
  var EVENTS = [[0, 'Started the build'], [17, 'Made the Today page'], [27, 'Made the My day page'], [40, 'Made the Appointments page'],
    [62, 'Fixed 2 small mistakes', 'Fixed 2 type errors'], [65, 'Made the Patients page'], [70, 'Made the Clinics page'],
    [82, 'Made the Invoices page'], [93, 'Made the Book online page'], [98, 'Made the Sign in page'],
    [134, 'Checked every page'], [END, 'Harbour Clinics is running']];

  /* the log, in the machine's words: [t, level, message]; phases are [t, '--', name, seconds] */
  var LOG = [
    [0, '--', 'Writing pages', 98],
    [0.4, 'info', 'Writing 8 pages from spec v1: 4 tables, 28 columns'],
    [2, 'info', 'Writing src/app/today/page.tsx'],
    [13, 'info', 'Wrote src/app/today/page.tsx · 4 sections · 142 lines'],
    [13.2, 'info', 'Writing src/app/my-day/page.tsx'],
    [16, 'info', 'tsc src/app/today: ok · eslint: ok'],
    [23, 'info', 'Wrote src/app/my-day/page.tsx · 3 sections · 104 lines'],
    [23.2, 'info', 'Writing src/app/appointments/page.tsx'],
    [26, 'info', 'tsc src/app/my-day: ok · eslint: ok'],
    [31, 'warn', 'src/app/appointments/page.tsx:3  Badge is imported but never used'],
    [36, 'info', 'Wrote src/app/appointments/page.tsx · 3 sections · 131 lines'],
    [36.2, 'info', 'Writing src/app/patients/page.tsx and src/app/patients/[id]/page.tsx'],
    [39, 'info', 'tsc src/app/appointments: ok · eslint: 1 warning'],
    [52, 'info', 'Wrote src/app/patients · 2 routes · 3 sections · 294 lines'],
    [52.2, 'info', 'Writing src/app/clinics/page.tsx'],
    [55, 'error', "src/app/patients/[id]/page.tsx:58:14  Property 'nextVisit' does not exist on type 'Patient'"],
    [55.1, 'error', "src/app/patients/[id]/page.tsx:71:9  Type 'string | null' is not assignable to type 'string'"],
    [56, 'info', 'Fixing 2 type errors in src/app/patients/[id]/page.tsx'],
    [62, 'info', 'Fixed 2 type errors in src/app/patients/[id]/page.tsx'],
    [64, 'info', 'tsc src/app/patients: ok · eslint: ok'],
    [66, 'info', 'Wrote src/app/clinics/page.tsx · 3 sections · 96 lines'],
    [66.2, 'info', 'Writing src/app/invoices/page.tsx'],
    [69, 'info', 'tsc src/app/clinics: ok · eslint: ok'],
    [78, 'info', 'Wrote src/app/invoices/page.tsx · 3 sections · 124 lines'],
    [78.2, 'info', 'Writing src/app/book/page.tsx'],
    [81, 'info', 'tsc src/app/invoices: ok · eslint: ok'],
    [89, 'info', 'Wrote src/app/book/page.tsx · 2 sections · 118 lines'],
    [89.2, 'info', 'Writing src/app/sign-in/page.tsx'],
    [92, 'info', 'tsc src/app/book: ok · eslint: ok'],
    [95, 'info', 'Wrote src/app/sign-in/page.tsx · 2 sections · 64 lines'],
    [97, 'info', 'tsc src/app/sign-in: ok · eslint: ok'],
    [98, '--', 'Checking', 7],
    [98.2, 'info', 'tsc --noEmit in apps/web'],
    [104, 'info', 'Checked 214 files, no type errors'],
    [105, '--', 'Building', 13],
    [105.2, 'info', 'next build: compiling 9 routes'],
    [110, 'info', 'Compiled /today, /my-day, /patients and /patients/[id] in 4.8s'],
    [114, 'warn', '/patients/[id] first load JS is 214 kB, over the 200 kB budget'],
    [117, 'info', 'Production build finished: 9 routes in 12.6s'],
    [118, '--', 'Crawling desktop', 4],
    [118.2, 'info', 'Visiting 8 pages at 1440 px wide'],
    [121, 'info', 'Desktop crawl finished: 8 visits, no console errors'],
    [122, '--', 'Crawling phone', 4],
    [122.2, 'info', 'Visiting 8 pages at 390 px wide'],
    [125, 'info', 'Phone crawl finished: 8 visits, no console errors'],
    [126, '--', 'Crawling dark', 4],
    [126.2, 'info', 'Visiting 8 pages in the dark theme'],
    [129, 'info', 'Dark crawl finished: 8 visits, no console errors'],
    [130, '--', 'Forms', 4],
    [130.2, 'info', 'Submitting 5 forms with example data'],
    [133, 'info', 'Book online, Sign in, New patient, New appointment, Record payment: saved'],
    [134, '--', 'Starting', 4],
    [134.2, 'info', 'Starting web on :4120 and api on :4121'],
    [137, 'info', 'Harbour Clinics answered on :4120 in 812 ms'],
  ];

  /* ---------- the state of everything at t ---------- */
  function pageAt(p, t) {
    var n = p.secs.length;
    if (t < p.w[0]) return { s: 'planned', k: -1, done: 0 };
    if (t < p.w[1]) { var k = Math.min(n - 1, Math.floor((t - p.w[0]) / (p.w[1] - p.w[0]) * n)); return { s: 'writing', k: k, done: k }; }
    if (p.fix && t >= p.fix[0] && t < p.fix[1]) return { s: 'fixing', k: n, done: n };
    if (t < p.c) return { s: 'checking', k: n, done: n };
    return { s: 'ready', k: n, done: n };
  }
  function gateAt(g, t) {
    if (t < g.t[0]) return { s: 'waiting', n: 0 };
    if (t >= g.t[1]) return { s: 'passed', n: g.of };
    return { s: 'running', n: Math.max(1, Math.floor((t - g.t[0]) / (g.t[1] - g.t[0]) * g.of)) };
  }
  function at(t) {
    var pages = PAGES.map(function (p) { return pageAt(p, t); });
    var gates = GATES.map(function (g) { return gateAt(g, t); });
    var ready = pages.filter(function (x) { return x.s === 'ready'; }).length;
    var drawn = pages.reduce(function (n, x) { return n + x.done; }, 0);
    var fixes = t >= FIXED.fix[1] ? 2 : 0;
    var say;
    if (t >= END) say = 'Harbour Clinics is running';
    else if (t >= BOOT[0]) say = 'Starting Harbour Clinics';
    else if (t >= GATES[0].t[0]) {
      var g = GATES.filter(function (x, i) { return gates[i].s === 'running'; })[0] || GATES[3];
      if (g.key === 'types') say = 'Checking the code for mistakes';
      else if (g.key === 'build') say = 'Putting the app together';
      else if (g.key === 'forms') say = 'Trying every form with example data';
      else say = t < 122 ? 'Opening every page on a desktop' : t < 126 ? 'Opening every page on a phone' : 'Opening every page in the dark theme';
    } else {
      var fixing = PAGES.filter(function (p, i) { return pages[i].s === 'fixing'; })[0];
      var writing = PAGES.filter(function (p, i) { return pages[i].s === 'writing'; })[0];
      var checking = PAGES.filter(function (p, i) { return pages[i].s === 'checking'; })[0];
      if (fixing) say = 'Fixing 2 small mistakes on the ' + fixing.name + ' page';
      else if (writing) say = 'Writing the ' + writing.name + ' page';
      else if (checking) say = 'Checking the ' + checking.name + ' page';
      else say = 'Getting the pages ready to write';
    }
    return { t: t, pages: pages, gates: gates, ready: ready, drawn: drawn, fixes: fixes, say: say,
      gatesPassed: gates.filter(function (x) { return x.s === 'passed'; }).length,
      booting: t >= BOOT[0] && t < END, done: t >= END };
  }

  /* ---------- PageSketch markup ---------- */
  var W = [[44, 18], [36, 14], [50, 20], [40, 16]];
  function real(sec) {
    var kind = sec[0], h = sec[1], x = '';
    if (kind === 'nav') return '<div class="k-pagesketch__real k-pagesketch__real--nav"><i class="k-pagesketch__d-pr" style="width:28px;height:6px"></i><i style="width:16px"></i><i style="width:16px"></i><i style="width:16px"></i><span class="k-pagesketch__d-av"></span></div>';
    if (kind === 'hero') return '<div class="k-pagesketch__real k-pagesketch__real--hero"><b>' + sec[2] + '</b><i style="width:60%"></i><i class="k-pagesketch__d-btn"></i></div>';
    if (kind === 'brand') return '<div class="k-pagesketch__real k-pagesketch__real--hero"><b>' + sec[2] + '</b><i style="width:40%"></i></div>';
    if (kind === 'kpis') return '<div class="k-pagesketch__real k-pagesketch__real--kpis">' + [0, 1, 2].map(function () { return '<span><i style="width:50%"></i><i class="k-pagesketch__d-pr" style="width:36%"></i></span>'; }).join('') + '</div>';
    if (kind === 'list') { for (var i = 0; i < sec[2]; i++) x += '<div class="k-pagesketch__row"><span class="k-pagesketch__d-av"></span><i style="width:' + W[i % 4][0] + '%"></i><i style="width:' + W[i % 4][1] + '%"></i></div>'; return '<div class="k-pagesketch__real k-pagesketch__real--list">' + x + '</div>'; }
    if (kind === 'table') { for (var j = 0; j < 5; j++) x += '<div class="k-pagesketch__row"><i></i><i></i><i></i></div>'; return '<div class="k-pagesketch__real k-pagesketch__real--table">' + x + '</div>'; }
    if (kind === 'form') return '<div class="k-pagesketch__real s-building-form"><i class="s-building-form__label" style="width:24%"></i><i class="s-building-form__field"></i><i class="s-building-form__label" style="width:30%"></i><i class="s-building-form__field"></i><i class="k-pagesketch__d-pr s-building-form__btn"></i></div>';
    return '';
  }
  function sketch(h) {
    var n = h <= 20 ? 1 : h <= 32 ? 2 : h <= 44 ? 3 : h <= 56 ? 4 : h <= 90 ? 5 : 6, ws = [36, 64, 44, 80, 60, 72], out = '';
    if (n === 1) return '<i style="width:36%"></i>';
    for (var i = 0; i < n; i++) out += '<i style="width:' + ws[(i + 1) % ws.length] + '%"></i>';
    return out;
  }
  var ST = ['planned', 'writing', 'checking', 'fixing', 'ready'];
  function tileHTML(p) {
    var n = p.secs.length, g = { fixing: 'warning', ready: 'check' };
    var status = ST.map(function (s) {
      var word = s[0].toUpperCase() + s.slice(1);
      return '<span class="k-pagesketch__st k-pagesketch__st--' + s + '"' + (s === 'planned' ? '' : ' aria-hidden="true"') + '>' + (g[s] ? '<svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-' + g[s] + '"/></svg>' : '') + word + '</span>';
    }).join('');
    var foot = {
      planned: n + ' sections', writing: 'Section <span class="k-num" data-n>1</span> of ' + n,
      checking: '<span class="k-mono">tsc · eslint</span>',
      fixing: '2 type errors · <span class="k-mono">page.tsx:58</span>',
      ready: p.fix ? 'Fixed 2 type errors' : '<span class="k-mono">tsc ok · eslint ok</span>',
    };
    return '<article class="k-pagesketch" data-state="planned" data-page="' + p.key + '" id="tile-' + p.key + '" aria-label="' + p.name + ' page">' +
      '<span class="k-pagesketch__glow" aria-hidden="true"></span>' +
      '<header class="k-pagesketch__head"><h4 class="k-pagesketch__name" data-trunc><span class="k-pagesketch__s">' + p.name + '</span><span class="k-pagesketch__t">' + p.route + '</span></h4>' +
      '<span class="k-pagesketch__status">' + status + '</span></header>' +
      '<div class="k-pagesketch__canvas">' +
        p.secs.map(function (s) { return '<div class="k-pagesketch__sec" data-state="raw" style="--k-h:' + s[1] + 'px"><div class="k-pagesketch__sk" aria-hidden="true">' + sketch(s[1]) + '</div>' + real(s) + '</div>'; }).join('') +
        '<div class="k-pagesketch__shot" aria-hidden="true">' + p.secs.map(function (s) { return '<div style="--k-h:' + s[1] + 'px">' + real(s) + '</div>'; }).join('') + '</div>' +
      '</div>' +
      '<div class="k-pagesketch__foot">' + ST.map(function (s) { return '<span class="k-pagesketch__f k-pagesketch__f--' + s + '"' + (s === 'planned' ? '' : ' aria-hidden="true"') + '>' + foot[s] + '</span>'; }).join('') + '</div>' +
    '</article>';
  }
  /* put one tile in its state at t; does nothing if it is already there */
  function applyTile(tile, st) {
    var sig = st.s + st.k; if (tile._sig === sig) return false; tile._sig = sig;
    var secs = tile.querySelectorAll('.k-pagesketch__sec');
    for (var i = 0; i < secs.length; i++) {
      var want = st.s === 'planned' ? (tile._kept && i < tile._kept ? 'drawn' : 'raw') : i < st.k ? 'drawn' : i === st.k ? 'firing' : 'raw';
      if (secs[i].dataset.state !== want) secs[i].dataset.state = want;
    }
    tile.dataset.state = st.s;
    tile.querySelectorAll('.k-pagesketch__st, .k-pagesketch__f').forEach(function (m) {
      var on = m.classList.contains('k-pagesketch__st--' + st.s) || m.classList.contains('k-pagesketch__f--' + st.s);
      if (on) m.removeAttribute('aria-hidden'); else m.setAttribute('aria-hidden', 'true');
    });
    var nEl = tile.querySelector('[data-n]'); if (nEl && st.s === 'writing') nEl.textContent = st.k + 1;
    return true;
  }

  /* ---------- StepList markup ---------- */
  var STEPS = PAGES.map(function (p) { return { key: p.key, page: p, l: ['Make the ' + p.name + ' page', 'Making the ' + p.name + ' page', 'Made the ' + p.name + ' page'], tool: 'put_page ' + p.key, secs: p.c - p.w[0] }; })
    .concat([{ key: 'check', l: ['Check that every page works', 'Checking that every page works', 'Checked that every page works'], tool: 'run_gates', secs: 38 },
             { key: 'start', l: ['Start Harbour Clinics', 'Starting Harbour Clinics', 'Started Harbour Clinics'], tool: 'start_app', secs: 4 }]);
  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done"><svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-check"/></svg></span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed"><svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-warning-circle"/></svg></span></span>';
  function stepsHTML() {
    return '<ol class="k-steps" aria-label="Build steps">' + STEPS.map(function (s, i) {
      return '<li class="k-step" data-s="next" data-step="' + s.key + '" style="--i:' + i + '">' + GLYPHS +
        '<span class="k-step__body"><span class="k-step__label">' + s.l[0] + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + s.tool + '</span></span></li>';
    }).join('') + '</ol>';
  }
  /* each step's state and sub-line at t */
  function stepsAt(S) {
    return STEPS.map(function (s, i) {
      if (s.page) {
        var p = S.pages[i], n = s.page.secs.length;
        if (p.s === 'planned') return { s: 'next' };
        if (p.s === 'ready') return { s: 'done' };
        return { s: 'live', sub: p.s === 'writing' ? 'Section <span class="k-num">' + (p.k + 1) + '</span> of <span class="k-num">' + n + '</span>' : p.s === 'fixing' ? 'Fixing <span class="k-num">2</span> small mistakes' : 'Checking it' };
      }
      if (s.key === 'check') return S.t < GATES[0].t[0] ? { s: 'next' } : S.t >= BOOT[0] ? { s: 'done' } : { s: 'live', sub: '<span class="k-num">' + S.gatesPassed + '</span> of <span class="k-num">4</span> checks' };
      return S.t < BOOT[0] ? { s: 'next' } : S.done ? { s: 'done' } : { s: 'live', sub: '' };
    });
  }
  /* set one step; the label crossfades with a 2px blur when it changes */
  var ARROW = '<svg class="k-i k-i--sm" aria-hidden="true"><use href="#ph-arrow-up-right"/></svg>';
  function applyStep(li, st, animate, link) {
    var s = STEPS.filter(function (x) { return x.key === li.dataset.step; })[0];
    if (li.dataset.s === st.s && li._sub === st.sub) return;
    var changed = li.dataset.s !== st.s; li.dataset.s = st.s; li._sub = st.sub;
    if (st.s === 'live') li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    li.querySelector('.k-step__sub').innerHTML = st.s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : (st.sub || '');
    li.querySelector('.k-step__detail').textContent = s.tool + (st.s === 'done' ? ' · ' + s.secs.toFixed(1) + 's' : '');
    if (!changed) return;
    var text = st.s === 'next' ? s.l[0] : st.s === 'done' ? s.l[2] : st.s === 'stopped' ? s.l[0] : s.l[1];
    var lab = li.querySelector('.k-step__label');
    var put = function () { lab.innerHTML = st.s === 'done' && s.page && link ? '<a class="k-step__link" href="' + link(s) + '"' + (link(s).charAt(0) === '#' ? '' : ' data-go="' + link(s) + '"') + '>' + text + ARROW + '</a>' : text; };
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return put();
    lab.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 100, fill: 'forwards' }).onfinish = function (e) {
      put(); var a = lab.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 140, fill: 'forwards' }); a.onfinish = function () { a.cancel(); e.target.cancel(); };
    };
  }

  /* ---------- CheckList markup: the gates ---------- */
  function I(n) { return '<svg class="k-i" aria-hidden="true"><use href="#ph-' + n + '"/></svg>'; }
  var WORD = { passed: 'Passed', running: 'Running', waiting: 'Waiting', failed: 'Failed' }, GL = { passed: 'check-circle', waiting: 'circle-dashed', failed: 'x-circle' };
  function gateGlyph(s) { return '<span class="k-checklist__glyph" data-tip="' + WORD[s] + '">' + (GL[s] ? I(GL[s]) : '<span class="k-live"></span>') + '<span class="k-sr">' + WORD[s] + '</span></span>'; }
  function gateNums(g, st) {   /* [Technical, Simple] */
    if (st.s === 'waiting') return ['', ''];
    if (st.s === 'running') return [g.key === 'types' ? '<span class="k-num">' + st.n + '</span> files' : '<span class="k-num">' + st.n + '</span> of <span class="k-num">' + g.of + '</span>', 'Checking'];
    return ['<span class="k-num">' + g.of + '</span> ' + g.unit, ''];
  }
  function gateSubs(g, t) {
    return g.subs.map(function (s) {
      var st = t < s[2] ? 'waiting' : t < s[3] ? 'running' : 'passed';
      return '<li class="k-checklist__sub" data-state="' + st + '">' + gateGlyph(st) + '<span>' + s[0] + (s[1] ? ' <span class="k-checklist__px">' + s[1] + '</span>' : '') + '</span><span class="k-checklist__n">' + (st === 'passed' ? '<span class="k-num">' + N + '</span> visits' : '') + '</span></li>';
    }).join('');
  }
  function gateCount(S) { return '<span class="k-checklist__tech"><span class="k-num">' + S.gatesPassed + '</span> of <span class="k-num">4</span> passed</span><span class="k-checklist__plain"><span class="k-num">' + S.gatesPassed + '</span> of <span class="k-num">4</span> done</span>'; }
  function checksHTML(S) {
    return '<section class="k-checklist" aria-label="Build checks"><div class="k-checklist__head"><h3 class="k-checklist__title">Checks</h3><span class="k-checklist__count" data-count>' + gateCount(S) + '</span></div><ul class="k-checklist__list">' +
      GATES.map(function (g, i) {
        var st = S.gates[i], n = gateNums(g, st);
        var name = '<span class="k-checklist__name"><span class="k-checklist__tech">' + g.name + '</span><span class="k-checklist__plain">' + g.plain + '</span></span><span class="k-checklist__n"><span class="k-checklist__tech">' + n[0] + '</span><span class="k-checklist__plain">' + n[1] + '</span></span>';
        return '<li class="k-checklist__item" data-state="' + st.s + '" data-gate="' + g.key + '">' + (g.subs
          ? '<button class="k-checklist__row" aria-expanded="true">' + gateGlyph(st.s) + name + '<svg class="k-i k-i--sm k-checklist__caret" aria-hidden="true"><use href="#ph-caret-right"/></svg></button><div class="k-checklist__more"><ul class="k-checklist__subs">' + gateSubs(g, S.t) + '</ul></div>'
          : '<div class="k-checklist__row k-checklist__row--static">' + gateGlyph(st.s) + name + '</div>') + '</li>';
      }).join('') + '</ul></section>';
  }

  function clock(t) { t = Math.floor(t); return t < 60 ? t + 's' : Math.floor(t / 60) + 'm ' + (t % 60) + 's'; }
  function wall(t) { var p = START.split(':').map(Number), s = p[0] * 3600 + p[1] * 60 + p[2] + Math.floor(t); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (x) { return ('0' + x).slice(-2); }).join(':'); }

  window.HarbourBuild = { END: END, N: N, PAGES: PAGES, SECTIONS: SECTIONS, GATES: GATES, BOOT: BOOT, EVENTS: EVENTS, LOG: LOG, STEPS: STEPS,
    at: at, tileHTML: tileHTML, applyTile: applyTile, stepsHTML: stepsHTML, stepsAt: stepsAt, applyStep: applyStep, clock: clock, wall: wall,
    checksHTML: checksHTML, gateGlyph: gateGlyph, gateNums: gateNums, gateSubs: gateSubs, gateCount: gateCount };
})();
