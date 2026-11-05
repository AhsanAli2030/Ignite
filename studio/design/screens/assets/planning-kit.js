/* Studio screens · the Harbour Clinics plan on the stage. Shared by planning.html (the plan being made)
   and plan-ready.html (the finished plan). Kiln markup only; the behaviour follows the Kiln specimens for
   StageFrame, StagePiece, StageLinks, StageCounter, PageSketch, StepList, ApprovalCard and Composer.
   Load after kiln/bundle.js and shell.js. Layout classes live in planning-kit.css (s-planning-*). */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var icon = function (n, c) { return Kiln.icon(n, c); };
  var num = function (n) { return '<span class="k-num">' + n.toLocaleString('en-GB') + '</span>'; };
  var rep = function (n, s) { return new Array(n + 1).join(s); };

  /* ------------------------------------------------------------------ the plan (Harbour Clinics, brief v2) */
  var PIECES = {
    patients: { name: 'Patients', table: 'patients', area: 'p', low: true, ex: 12, bars: [80, 62, 72],
      recs: [['AY', 'Amina Yusuf', 'Since 2023', '#c9b8f0'], ['TO', 'Tom Okafor', 'Since 2025', '#9fd8c4'], ['LB', 'Lena Brandt', 'Since 2024', '#f2c49b'], ['RP', 'Rafael Pires', 'New', '#a9c7f2']],
      cols: [['name', 'text'], ['email', 'email'], ['phone', 'phone'], ['date_of_birth', 'date'], ['gp_consent', 'boolean'], ['notes', 'longText'], ['clinic_id', '→ clinics']],
      now: 'Setting up patients: names, contact details and notes', sub: 'Adding example patients', tool: 'add_table patients',
      step: ['Set up a place to keep patients', 'Setting up a place to keep patients', 'Set up a place to keep patients'] },
    clinics: { name: 'Clinics', table: 'clinics', area: 'c', low: true, ex: 6, bars: [70, 56, 64],
      recs: [['HQ', 'Harbour Quay', '8–20', '#d6d4d0'], ['WG', 'Westgate', '7–19', '#d6d4d0'], ['MR', 'Mill Road', '8–18', '#d6d4d0'], ['+3', '3 more', '', '#d6d4d0']],
      cols: [['name', 'text'], ['address', 'longText'], ['phone', 'phone'], ['opens_at', 'text'], ['closes_at', 'text']],
      now: 'Adding the six clinics and their opening hours', sub: 'Adding opening hours', tool: 'add_table clinics',
      step: ['Add the six clinics', 'Adding the six clinics', 'Added the six clinics'] },
    appointments: { name: 'Appointments', table: 'appointments', area: 'a', ex: 36, bars: [84, 70, 76, 52],
      recs: [['AY', 'Amina · with Dr Hale', 'Tue 10:30', '#c9b8f0'], ['TO', 'Tom · with Dr Osei', 'Tue 11:15', '#9fd8c4'], ['LB', 'Lena · with Dr Hale', 'Wed 09:00', '#f2c49b'], ['RP', 'Rafael · with Dr Kaur', 'Wed 14:45', '#a9c7f2']],
      cols: [['patient_id', '→ patients'], ['clinic_id', '→ clinics'], ['physio', 'text'], ['starts_at', 'datetime'], ['ends_at', 'datetime'], ['kind', 'enum · 3'], ['status', 'enum · 5'], ['deposit_paid', 'boolean'], ['appointment_reminder_sent_at', 'datetime'], ['notes', 'longText']],
      now: 'Adding example appointments across the six clinics', sub: 'Adding example appointments', tool: 'add_table appointments',
      step: ['Set up a place to keep appointments', 'Setting up a place to keep appointments', 'Set up a place to keep appointments'] },
    invoices: { name: 'Invoices', table: 'invoices', area: 'i', ex: 10, bars: [78, 60, 70],
      recs: [['AY', 'Amina Yusuf', '£55.00', '#c9b8f0'], ['TO', 'Tom Okafor', '£55.00', '#9fd8c4'], ['LB', 'Lena Brandt', '£20.00 deposit', '#f2c49b']],
      cols: [['appointment_id', '→ appointments'], ['amount', 'money'], ['paid_by', 'enum · 3'], ['status', 'enum · 3'], ['issued_on', 'date'], ['paid_on', 'date']],
      now: 'Setting up invoices and deposits', sub: 'Adding example invoices', tool: 'add_table invoices',
      step: ['Set up a place to keep invoices', 'Setting up a place to keep invoices', 'Set up a place to keep invoices'] },
  };
  var ORDER = ['patients', 'clinics', 'appointments', 'invoices'];
  var LINKS = [['appointments', 'patients'], ['appointments', 'clinics'], ['invoices', 'appointments']];

  /* the screens each role lands on: [kind, height] per section, as PageSketch draws them */
  var SCREENS = [   /* the one list of Harbour Clinics' pages (SCREENS.md), in its order */
    { key: 'today', name: 'Today', path: '/today', roles: 'Front desk', kind: 'dashboard', secs: [['nav', 20], ['hero', 44, 'Today at Harbour Quay'], ['kpis', 36], ['list', 40]] },
    { key: 'my-day', name: 'My day', path: '/my-day', roles: 'Physio', kind: 'list', secs: [['nav', 20], ['hero', 44, 'Your patients today'], ['list', 80]] },
    { key: 'appointments', name: 'Appointments', path: '/appointments', roles: 'Front desk', kind: 'calendar', secs: [['nav', 20], ['hero', 40, 'This week'], ['table', 84]] },
    { key: 'patients', name: 'Patients', path: '/patients', roles: 'Front desk', kind: 'list · record', secs: [['nav', 20], ['kpis', 36], ['table', 88]] },
    { key: 'clinics', name: 'Clinics', path: '/clinics', roles: 'Operations manager', kind: 'dashboard', secs: [['nav', 20], ['kpis', 36], ['table', 88]] },
    { key: 'invoices', name: 'Invoices', path: '/invoices', roles: 'Front desk', kind: 'list', secs: [['nav', 20], ['kpis', 36], ['table', 88]] },
    { key: 'book', name: 'Book online', path: '/book', roles: 'Patient', kind: 'public', secs: [['nav', 20], ['hero', 52, 'Book a physio'], ['list', 72]] },
    { key: 'sign-in', name: 'Sign in', path: '/sign-in', roles: 'Everyone', kind: 'form', secs: [['hero', 72, 'Sign in to Harbour Clinics'], ['list', 72]] },
  ];

  /* looks: the brief's own first, then two others for "Try another look" */
  var LOOKS = [
    { name: 'Clinical but warm', facts: 'Comfortable spacing · Rounded corners · Large touch targets', head: 'Fraunces', body: 'Inter', serif: true,
      c: { canvas: '#F6F8F7', surface: '#FFFFFF', ink: '#14211F', muted: '#5B6E6A', accent: '#1F7A6D', on: '#FFFFFF', soft: '#E1EFEB', rule: '#DCE5E2' }, radius: 10, pill: false },
    { name: 'Bright and friendly', facts: 'Roomy spacing · Round corners · Large touch targets', head: 'Nunito', body: 'Nunito Sans', serif: false,
      c: { canvas: '#FFFBF6', surface: '#FFFFFF', ink: '#1D2233', muted: '#626879', accent: '#C9482B', on: '#FFFFFF', soft: '#FBE7E0', rule: '#EDE5DC' }, radius: 16, pill: true },
    { name: 'Calm and premium', facts: 'Comfortable spacing · Soft corners · Large touch targets', head: 'Newsreader', body: 'Source Sans 3', serif: true,
      c: { canvas: '#F3F1EC', surface: '#FBFAF7', ink: '#1E1C19', muted: '#6B665E', accent: '#33476B', on: '#FFFFFF', soft: '#E3E8F0', rule: '#E2DED6' }, radius: 6, pill: false },
  ];
  var SWATCHES = [['Canvas', 'canvas'], ['Surface', 'surface'], ['Ink', 'ink'], ['Muted', 'muted'], ['Accent', 'accent']];

  var STEP = {
    look: { step: ['Choose a look', 'Choosing a look', 'Chose a look'], tool: 'set_look' },
    relook: { step: ['Choose another look', 'Choosing another look', 'Chose another look'], tool: 'set_look' },
    screens: { step: ['Plan the screens', 'Planning the screens', 'Planned the screens'], tool: 'plan_screens' },
    check: { step: ['Check that it all fits together', 'Checking that it all fits together', 'Checked that it all fits together'], tool: 'check_spec' },
  };

  /* "edit in words": what a typed change does to the plan */
  var EDITS = [
    { test: /insur|bupa|axa|paid by/i, key: 'invoices', col: ['insurer', 'text'], x: ['Bupa · £55.00', 'AXA · £55.00', 'Self-pay · £20.00'],
      step: ['Add the insurer to invoices', 'Adding the insurer to invoices', 'Added the insurer to invoices'], now: 'Adding the insurer to invoices' },
    { test: /./, key: 'patients', col: ['emergency_contact', 'text'], x: ['Contact: Sam Yusuf', 'Contact: Ada Okafor', 'Contact: Jo Brandt', 'Contact: Ana Pires'],
      step: ['Add an emergency contact to patients', 'Adding an emergency contact to patients', 'Added an emergency contact to patients'], now: 'Adding an emergency contact to patients' },
  ];

  /* ------------------------------------------------------------------ markup (Kiln classes, exactly) */
  function metaHTML(state, s, t) {
    function m(k, html) { return '<span class="k-stagepiece__m k-stagepiece__m--' + k + '"' + (k === state ? '' : ' aria-hidden="true"') + '>' + html + '</span>'; }
    return '<span class="k-stagepiece__meta">' + m('raw', 'Planned') + m('firing', 'Making') +
      m('fired', '<span class="k-stagepiece__s">' + s + '</span><span class="k-stagepiece__t">' + t + '</span><span class="k-stagepiece__c">Made</span>') +
      m('failed', icon('warning-circle', 'k-i--sm') + "Didn't finish") + m('stopped', 'Stopped') + '</span>';
  }
  function recHTML(r, fresh) { return '<div class="k-stagepiece__rec' + (fresh ? ' is-new' : '') + '" style="--k-i:0"><span class="k-stagepiece__av" style="--k-av:' + r[3] + '">' + r[0] + '</span><span class="k-stagepiece__name">' + r[1] + '</span><span class="k-stagepiece__x">' + r[2] + '</span></div>'; }
  function colHTML(c, fresh) { return '<div class="k-stagepiece__col' + (fresh ? ' is-new' : '') + '" style="--k-i:0"><span class="k-stagepiece__cn">' + c[0] + '</span><span class="k-stagepiece__ct">' + c[1] + '</span></div>'; }
  function barsHTML(b) { return '<div class="k-stagepiece__sketch" aria-hidden="true">' + b.map(function (w) { return '<i class="k-stagepiece__bar" style="width:' + w + '%"></i>'; }).join('') + '</div>'; }

  function pieceHTML(key, state, i) {
    var P = PIECES[key], made = state === 'fired';
    return '<div class="k-stagepiece' + (i != null ? ' is-entering' : '') + '" data-state="' + state + '" data-key="' + key + '" role="group" aria-label="' + P.name + '" style="grid-area:' + P.area + (i != null ? ';--k-i:' + i : '') + '"' + (P.low ? ' data-low' : '') + '>' +
      '<span class="k-stagepiece__glow" aria-hidden="true"></span>' +
      '<div class="k-stagepiece__head"><h4 class="k-stagepiece__title"><span class="k-stagepiece__s">' + P.name + '</span><span class="k-stagepiece__t">' + P.table + '</span></h4>' + metaHTML(state, P.ex + ' examples', P.ex + ' rows') + '</div>' +
      '<p class="k-stagepiece__reason"></p>' +
      '<div class="k-stagepiece__body"><div class="k-stagepiece__recs">' + (made ? P.recs.map(function (r) { return recHTML(r); }).join('') : '') + '</div>' +
      '<div class="k-stagepiece__cols">' + (made ? P.cols.map(function (c) { return colHTML(c); }).join('') : '') + '</div></div>' +
      barsHTML(P.bars) + '</div>';
  }

  function keepsHTML(state, entering) {
    var links = LINKS.map(function (l, i) { return '<path class="k-stagelinks__path' + (entering ? ' is-entering' : '') + '" data-state="' + (state === 'fired' ? 'solid' : 'sketched') + '" data-a="' + l[0] + '" data-b="' + l[1] + '" d=""' + (entering ? ' style="--k-i:' + i + '"' : '') + '/>'; }).join('');
    return '<div class="k-stageframe__canvas" style="--k-areas:\'p a c\' \'. i .\';--k-areas-narrow:\'a a p p\' \'i i c c\'">' +
      '<svg class="k-stagelinks" aria-hidden="true">' + links + '</svg>' +
      ['patients', 'appointments', 'clinics', 'invoices'].map(function (k, i) { return pieceHTML(k, state, entering ? i : null); }).join('') + '</div>';
  }

  function swatchesHTML(L) {
    return '<div class="k-briefsection__swatches">' + SWATCHES.map(function (s) {
      return '<span class="k-briefsection__swatch" style="--k-swatch:' + L.c[s[1]] + '"><span class="k-briefsection__chip"></span>' + s[0] + '<span class="k-briefsection__hex">' + L.c[s[1]] + '</span></span>';
    }).join('') + '</div>';
  }
  function appVars(L) {
    var c = L.c;
    return '--a-canvas:' + c.canvas + ';--a-surface:' + c.surface + ';--a-ink:' + c.ink + ';--a-muted:' + c.muted + ';--a-accent:' + c.accent + ';--a-on:' + c.on + ';--a-soft:' + c.soft + ';--a-rule:' + c.rule +
      ";--a-head:'" + L.head + "'," + (L.serif ? 'serif' : 'sans-serif') + ";--a-body:'" + L.body + "',sans-serif;--a-radius:" + L.radius + 'px;--a-btn:' + (L.pill ? '999px' : L.radius + 'px');
  }
  /* the look's insides: a screen of the app in its own colours and type, then the palette and the faces */
  function lookInner(L) {
    return '<div class="s-planning-app" style="' + appVars(L) + '" aria-label="A sample of the app in this look" role="img">' +
        '<div class="s-planning-app__bar"><span class="s-planning-app__brand">Harbour Clinics</span><span class="s-planning-app__site">Harbour Quay</span></div>' +
        '<p class="s-planning-app__h">Today at Harbour Quay</p><p class="s-planning-app__sub">Tuesday 12 November · 14 booked</p>' +
        '<div class="s-planning-app__list">' +
          '<div class="s-planning-app__row"><span class="s-planning-app__time">09:00</span><span class="s-planning-app__who"><b>Amina Yusuf</b><span>Assessment</span></span><span class="s-planning-app__tag">Checked in</span></div>' +
          '<div class="s-planning-app__row"><span class="s-planning-app__time">09:30</span><span class="s-planning-app__who"><b>Tom Okafor</b><span>Follow-up</span></span><span class="s-planning-app__btn">Check in</span></div>' +
          '<div class="s-planning-app__row"><span class="s-planning-app__time">10:15</span><span class="s-planning-app__who"><b>Lena Brandt</b><span>Sports massage</span></span><span class="s-planning-app__tag s-planning-app__tag--quiet">Booked</span></div>' +
        '</div></div>' +
      '<div class="s-planning-spec">' + swatchesHTML(L) +
        '<div class="s-planning-faces">' +
          '<div class="s-planning-face"><span class="s-planning-face__aa" style="font-family:\'' + L.head + '\',' + (L.serif ? 'serif' : 'sans-serif') + '">Aa</span><span><span class="s-planning-face__name">' + L.head + '</span><span class="s-planning-face__role">Headings</span></span></div>' +
          '<div class="s-planning-face"><span class="s-planning-face__aa" style="font-family:\'' + L.body + '\',sans-serif">Aa</span><span><span class="s-planning-face__name">' + L.body + '</span><span class="s-planning-face__role">Text</span></span></div>' +
        '</div>' +
        '<p class="k-briefsection__facts">' + L.facts + '</p>' +
        '<div><button class="k-btn k-btn--secondary k-btn--sm" data-act="look"><span class="k-btn__label">' + icon('arrows-clockwise', 'k-i--sm') + 'Try another look</span></button></div>' +
      '</div>';
  }
  function lookHTML(L, state) {
    return '<div class="k-stagepiece s-planning-lookpiece" data-state="' + state + '" data-key="look" role="group" aria-label="Look">' +
      '<span class="k-stagepiece__glow" aria-hidden="true"></span>' +
      '<div class="k-stagepiece__head"><h4 class="k-stagepiece__title"><span class="k-stagepiece__s" data-look-name>' + L.name + '</span><span class="k-stagepiece__t">theme.css</span></h4>' + metaHTML(state, '5 colours', '5 tokens · 2 fonts') + '</div>' +
      '<div class="s-planning-look" data-look>' + lookInner(L) + '</div>' +
      barsHTML([72, 54, 64, 40]) + '</div>';
  }

  var SK = { nav: [36], hero: [64, 44, 28], kpis: [52, 36], list: [80, 60, 72, 48], table: [90, 78, 84, 66, 72] };
  function realHTML(s) {
    var row = '<div class="k-pagesketch__row"><span class="k-pagesketch__d-av"></span><i style="width:44%"></i><i style="width:18%"></i></div>';
    switch (s[0]) {
      case 'nav': return '<div class="k-pagesketch__real k-pagesketch__real--nav"><i class="k-pagesketch__d-pr" style="width:28px;height:6px"></i><i style="width:16px"></i><i style="width:16px"></i><i style="width:16px"></i><span class="k-pagesketch__d-av"></span></div>';
      case 'hero': return '<div class="k-pagesketch__real k-pagesketch__real--hero"><b>' + s[2] + '</b><i style="width:60%"></i><i class="k-pagesketch__d-btn"></i></div>';
      case 'kpis': return '<div class="k-pagesketch__real k-pagesketch__real--kpis">' + rep(3, '<span><i style="width:50%"></i><i class="k-pagesketch__d-pr" style="width:36%"></i></span>') + '</div>';
      case 'list': return '<div class="k-pagesketch__real k-pagesketch__real--list">' + rep(3, row) + '</div>';
      default: return '<div class="k-pagesketch__real k-pagesketch__real--table">' + rep(5, '<div class="k-pagesketch__row"><i></i><i></i><i></i></div>') + '</div>';
    }
  }
  function secHTML(s) {
    var n = Math.max(1, Math.min(SK[s[0]].length, Math.floor((s[1] + 4) / 12)));
    return '<div class="k-pagesketch__sec" data-state="raw" style="--k-h:' + s[1] + 'px"><div class="k-pagesketch__sk" aria-hidden="true">' +
      SK[s[0]].slice(0, n).map(function (w) { return '<i style="width:' + w + '%"></i>'; }).join('') + '</div>' + realHTML(s) + '</div>';
  }
  function tileHTML(sc) {
    var st = function (k, html) { return '<span class="k-pagesketch__st k-pagesketch__st--' + k + '"' + (k === 'planned' ? '' : ' aria-hidden="true"') + '>' + html + '</span>'; };
    var f = function (k, html) { return '<span class="k-pagesketch__f k-pagesketch__f--' + k + '"' + (k === 'planned' ? '' : ' aria-hidden="true"') + '>' + html + '</span>'; };
    var n = sc.secs.length;
    return '<article class="k-pagesketch" data-state="planned" data-page="' + sc.key + '" aria-label="' + sc.name + ' page">' +
      '<span class="k-pagesketch__glow" aria-hidden="true"></span>' +
      '<header class="k-pagesketch__head"><h4 class="k-pagesketch__name"><span class="k-pagesketch__s">' + sc.name + '</span><span class="k-pagesketch__t">' + sc.path + '</span></h4>' +
        '<span class="k-pagesketch__status">' + st('planned', 'Planned') + st('writing', 'Writing') + st('checking', 'Checking') + st('fixing', icon('warning', 'k-i--sm') + 'Fixing') + st('ready', icon('check', 'k-i--sm') + 'Ready') + '</span></header>' +
      '<div class="k-pagesketch__canvas">' + sc.secs.map(secHTML).join('') + '</div>' +
      '<p class="s-planning-who"><span>' + sc.roles + '</span><span class="k-mono">' + sc.path + '</span></p>' +
      '<div class="k-pagesketch__foot">' + f('planned', n + ' sections · <span class="k-mono">' + sc.kind + '</span>') + f('writing', 'Section <span class="k-num" data-n>1</span> of ' + n) + f('checking', '<span class="k-mono">tsc · eslint</span>') + f('fixing', '') + f('ready', '<span class="k-mono">tsc ok · eslint ok</span>') + '</div>' +
      '</article>';
  }

  function counterHTML(c, s, t) { return '<span class="k-stagecounter"><b class="k-stagecounter__n k-num" data-c="' + c + '">0</b><span class="k-stagecounter__label"><span class="k-stagecounter__s">' + s + '</span><span class="k-stagecounter__t">' + t + '</span></span></span>'; }
  function tabHTML(pane, s, t, on, locked) {
    return '<button class="k-seg__item" data-pane="' + pane + '" aria-pressed="' + !!on + '"' + (locked ? ' aria-disabled="true" data-tip="' + locked + '"' : '') + '>' +
      (t ? '<span class="k-stageframe__s">' + s + '</span><span class="k-stageframe__t">' + t + '</span>' : s) + '</button>';
  }
  var LOCKED = { look: 'I choose a look once the data is planned', screens: 'The screens come after the look' };
  function stageHTML(o) {
    return '<section class="k-stageframe" data-state="' + o.state + '" aria-label="Plan">' +
      '<header class="k-stageframe__head"><h3 class="k-stageframe__title">Plan</h3><span class="k-stageframe__clock k-num">' + (o.clock || '') + '</span>' +
        '<div class="k-seg k-stageframe__tabs" role="group" aria-label="Plan view">' +
          tabHTML('keeps', 'What it keeps', 'Tables', o.pane === 'keeps') + tabHTML('look', 'Look', null, o.pane === 'look', o.locked && LOCKED.look) + tabHTML('screens', 'Screens', null, o.pane === 'screens', o.locked && LOCKED.screens) +
        '</div></header>' +
      '<div class="k-stageframe__floor" aria-hidden="true"></div>' +
      '<div class="k-stageframe__board">' +
        '<div class="s-planning-pane" data-pane="keeps"' + (o.pane === 'keeps' ? '' : ' hidden') + '>' + o.keeps + '</div>' +
        '<div class="s-planning-pane s-planning-pane--look" data-pane="look"' + (o.pane === 'look' ? '' : ' hidden') + '>' + o.look + '</div>' +
        '<div class="s-planning-pane" data-pane="screens"' + (o.pane === 'screens' ? '' : ' hidden') + '><div class="k-stageframe__grid">' + o.screens + '</div></div>' +
      '</div>' +
      '<footer class="k-stageframe__foot"><p class="k-stageframe__now" aria-live="polite"><span class="k-cinder" data-cinder="mark" data-scale="2" data-mood="' + o.mood + '"' + (o.listen ? ' data-cinder-listen=".k-composer__input"' : '') + '></span><span class="k-stageframe__say">' + o.say + '</span></p>' +
        '<div class="k-stageframe__counts">' + counterHTML('things', 'things', 'tables') + counterHTML('details', 'details', 'columns') + counterHTML('examples', 'examples', 'rows') + '</div></footer>' +
      '</section>';
  }

  var GLYPHS = '<span class="k-step__icon"><span class="k-step__g k-step__g--next"><span class="k-step__hollow"></span></span><span class="k-step__g k-step__g--live"><span class="k-spinner k-spinner--heat"></span></span><span class="k-step__g k-step__g--done">' + icon('check', 'k-i--sm') + '</span><span class="k-step__g k-step__g--stopped"><span class="k-step__square"></span></span><span class="k-step__g k-step__g--failed">' + icon('warning-circle', 'k-i--sm') + '</span></span>';
  function stepHTML(st, s, i, detail) {
    var label = s === 'next' ? st.step[0] : s === 'live' ? st.step[1] : st.step[2];
    return '<li class="k-step" data-s="' + s + '" data-k="' + st.k + '" style="--i:' + i + '"' + (s === 'live' ? ' aria-current="step"' : '') + '>' + GLYPHS +
      '<span class="k-step__body"><span class="k-step__label">' + label + '</span><span class="k-step__subwrap"><span class="k-step__subclip"><span class="k-step__sub"></span></span></span><span class="k-step__detail">' + (detail || st.tool) + '</span></span></li>';
  }

  var cardN = 0;
  function cardHTML(o) {
    var id = 's-planning-card-' + (++cardN);
    return '<div class="k-approval' + (o.enter ? ' k-approval--in' : '') + '" data-state="waiting" data-kind="plan" role="group" aria-labelledby="' + id + '">' +
      '<div class="k-approval__full"><div class="k-approval__in">' +
        '<div class="k-approval__head"><h3 class="k-approval__title" id="' + id + '">The plan is ready</h3><p class="k-approval__meta">' + num(4) + ' kinds of things · ' + num(o.details) + ' details · ' + num(SCREENS.length) + ' screens</p>' +
        '<p class="k-approval__detail">spec v' + o.version + ' · 4 tables · ' + o.details + ' columns · ' + o.cost + '</p></div>' +
        '<div class="k-approval__acts"><button class="k-btn k-btn--primary" data-act="approve"><span class="k-btn__label">Approve the plan and build <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span></button>' +
        '<button class="k-btn k-btn--secondary" data-act="look"><span class="k-btn__label">Try another look</span></button></div>' +
      '</div></div>' +
      '<div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it" data-act="open-plan">' + icon('check', 'k-i--sm') + '<span><span class="k-answered__a">Plan approved<span class="k-approval__rest"> · ' + num(SCREENS.length) + ' screens</span></span></span></button></div>' +
      '</div>';
  }
  function noticeHTML() {
    return '<div class="k-notice k-notice--info s-planning-notice" role="status">' + icon('info', 'k-notice__glyph') +
      '<p class="k-notice__text"><span class="k-sr">Note: </span>Stopped. Everything made so far is kept. <button class="k-notice__action" data-act="resume">Carry on' + icon('caret-right', 'k-i--sm') + '</button></p></div>';
  }

  /* ------------------------------------------------------------------ the stage at work */
  var S = { F: null, run: null, follow: true, look: 0, version: 1, cost: 0.84, clock: 0, t0: 0, timer: 0, queue: null,
    tally: { things: 0, details: 0, examples: 0 }, added: {}, steps: null };
  var piece = function (k) { return $('[data-key="' + k + '"]', S.F); };
  var fmt = function (s) { var m = Math.floor(s / 60); return (m ? m + 'm ' : '') + (s % 60) + 's'; };

  function tick(el, to) {
    var from = +el.dataset.v || 0; el.dataset.v = to;
    if (RM || from === to) { el.textContent = to.toLocaleString('en-GB'); return; }
    var t0 = performance.now();
    (function step(t) { var p = Math.min(1, (t - t0) / 260), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * e).toLocaleString('en-GB'); if (p < 1) requestAnimationFrame(step); })(t0);
  }
  function counts() { ['things', 'details', 'examples'].forEach(function (k) { tick($('[data-c="' + k + '"]', S.F), S.tally[k]); }); }
  /* a line changes with a 2px-blur crossfade: 120ms out, 180ms in */
  function crossfade(el, html, then) {
    if (RM) { el.innerHTML = html; if (then) then(); return Promise.resolve(); }
    return el.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 120, easing: 'ease', fill: 'forwards' }).finished.then(function () {
      el.innerHTML = html; if (then) then();
      return el.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished;
    });
  }
  function say(text) { var el = $('.k-stageframe__say', S.F); if (el.textContent === text) return; crossfade(el, text, function () { markCut(S.F); }); }
  function enter(el, delay, y) {
    return el.animate(RM ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(' + (y == null ? 4 : y) + 'px)', 'none'] }, { duration: 280, delay: delay || 0, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'backwards' }).finished;
  }
  function leave(el) { return el.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished.then(function () { el.remove(); }); }

  function setPiece(p, s) {
    p.dataset.state = s;
    $$('.k-stagepiece__m', p).forEach(function (m) { if (m.classList.contains('k-stagepiece__m--' + s)) m.removeAttribute('aria-hidden'); else m.setAttribute('aria-hidden', 'true'); });
  }
  /* a link is hot while either end is being made, solid once both are done, sketched otherwise */
  function updateLinks() {
    $$('.k-stagelinks__path', S.F).forEach(function (l) {
      var a = piece(l.dataset.a).dataset.state, b = piece(l.dataset.b).dataset.state;
      l.dataset.state = (a === 'firing' || b === 'firing') ? 'hot' : (a === 'fired' && b === 'fired') ? 'solid' : 'sketched';
    });
  }
  /* text cut by an ellipsis carries its full text as a tooltip (the visible spelling only) */
  function markCut(root) {
    $$('.k-stagepiece__title, .k-stagepiece__name, .k-stagepiece__cn, .k-stageframe__say, .k-pagesketch__name, .s-planning-who > span:first-child', root).forEach(function (el) {
      if (el.hasAttribute('data-tip') && !el.hasAttribute('data-cut')) return;
      if (el.scrollWidth > el.clientWidth + 1) { el.setAttribute('data-tip', el.innerText.trim()); el.setAttribute('data-cut', ''); }
      else if (el.hasAttribute('data-cut')) { el.removeAttribute('data-tip'); el.removeAttribute('data-cut'); }
    });
  }
  /* links leave a piece at its title line and enter the other's title line (side by side) or its top edge (stacked);
     a piece straight under another (Invoices under Appointments) gets one straight drop, as in the approved prototype */
  function route() {
    var cv = $('.k-stageframe__canvas', S.F); if (!cv || cv.offsetParent === null) return;
    var T = function (p) { var a = p.getBoundingClientRect(), t = $('.k-stagepiece__title', p).getBoundingClientRect(); return t.top + t.height / 2 - a.top; };
    var box = function (k) { var p = $('[data-key="' + k + '"]', cv); return p && { p: p, l: p.offsetLeft, t: p.offsetTop, r: p.offsetLeft + p.offsetWidth, b: p.offsetTop + p.offsetHeight }; };
    $$('.k-stagelinks__path', cv).forEach(function (l) {
      var A = box(l.dataset.a), B = box(l.dataset.b), d; if (!A || !B) return;
      var ac = (A.l + A.r) / 2, bc = (B.l + B.r) / 2;
      if (Math.abs(ac - bc) < 2 && (B.b <= A.t || B.t >= A.b)) d = 'M' + ac + ' ' + (B.b <= A.t ? A.t + ' V' + B.b : A.b + ' V' + B.t);
      else {
        var y0 = Math.round(A.t + T(A.p)), left = (B.l + B.r) < (A.l + A.r), x0 = left ? A.l : A.r;
        if (B.r <= A.l || B.l >= A.r) { var x1 = left ? B.r : B.l; d = 'M' + x0 + ' ' + y0 + ' H' + (x0 + x1) / 2 + ' V' + Math.round(B.t + T(B.p)) + ' H' + x1; }
        else { var x = left ? Math.max(B.l + 16, x0 - 20) : Math.min(B.r - 16, x0 + 20); d = 'M' + x0 + ' ' + y0 + ' H' + x + ' V' + (B.t >= A.b ? B.t : B.b); }
      }
      l.setAttribute('d', d);
    });
  }
  function watch() {
    var q = 0, go = function () { cancelAnimationFrame(q); q = requestAnimationFrame(function () { route(); markCut(S.F); }); }, ro = new ResizeObserver(go);
    ro.observe(S.F); $$('.k-stageframe__canvas, .k-stagepiece', S.F).forEach(function (p) { ro.observe(p); });
    document.addEventListener('shell:view', go);
    if (document.fonts) document.fonts.ready.then(go);
  }

  function showPane(k) {
    $$('.k-stageframe__tabs .k-seg__item', S.F).forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.pane === k)); });
    $$('.s-planning-pane', S.F).forEach(function (p) { p.hidden = p.dataset.pane !== k; });
    route(); markCut(S.F);
  }
  function unlock(k) { var b = $('[data-pane="' + k + '"]', S.F); b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); }
  /* the ember dot sits on the tab being made, and on the top bar's Plan view, only while Studio works */
  function liveOn(k) {
    $$('.k-stageframe__tabs .k-live', S.F).forEach(function (d) { d.remove(); });
    if (k) $('[data-pane="' + k + '"]', S.F).insertAdjacentHTML('afterbegin', '<span class="k-live"></span>');
    var view = $('.k-topbar .k-seg__item[aria-pressed="true"]');
    if (view) { var dot = $('.k-live', view); if (k && !dot) view.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!k && dot) dot.remove(); }
  }
  function frame(state) {
    S.F.dataset.state = state;
    $('.k-cinder', S.F).setAttribute('data-mood', state === 'running' ? 'working' : 'idle');
    if (state !== 'running') liveOn(null);
  }
  function clockStart() { clearInterval(S.timer); S.t0 = Date.now() - S.clock * 1000; var c = $('.k-stageframe__clock', S.F); var f = function () { S.clock = Math.round((Date.now() - S.t0) / 1000); c.textContent = fmt(S.clock); }; f(); S.timer = setInterval(f, 250); }
  function clockStop() { clearInterval(S.timer); }

  /* ---- the conversation side ---- */
  var thread = function () { return $('.s-thread'); };
  function scrollThread() { var t = thread(); requestAnimationFrame(function () { t.scrollTop = t.scrollHeight; }); }
  function append(html) { var t = thread(); t.insertAdjacentHTML('beforeend', html); scrollThread(); return t.lastElementChild; }
  function composer() { return $('.k-composer'); }
  var HINT_IDLE = '<span class="k-kbd">⌘</span><span class="k-kbd">↵</span><span>to approve</span>', HINT_BUSY = '<span class="k-kbd">Esc</span><span>to stop</span>';
  function busy(on) {
    var c = composer(); if (!c) return;
    if (on) c.setAttribute('data-busy', ''); else c.removeAttribute('data-busy');
    $('.k-composer__input', c).placeholder = on ? 'Tell me what to change while I work' : 'Ask for a change, like an emergency contact';
    $('.k-composer__hint', c).innerHTML = on ? HINT_BUSY : HINT_IDLE;
    $$('.s-planning-lookpiece [data-act="look"]', S.F).forEach(function (b) { if (on) { b.setAttribute('aria-disabled', 'true'); b.setAttribute('data-tip', 'Wait for this run to finish'); } else { b.removeAttribute('aria-disabled'); b.removeAttribute('data-tip'); } });
  }
  function streamText(text) {
    var m = append('<div class="k-msg k-msg--streaming" aria-live="polite" aria-busy="true"><p class="k-msg__text"></p></div>'), p = $('.k-msg__text', m);
    var words = text.split(' '), i = 0;
    return new Promise(function (done) {
      (function next() {
        if (i >= words.length) { m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy'); $('.k-msg__caret', p) && $('.k-msg__caret', p).remove(); return done(); }
        var caret = $('.k-msg__caret', p); if (caret) caret.remove();
        p.insertAdjacentHTML('beforeend', '<span class="k-msg__w">' + (i ? ' ' : '') + words[i++] + '</span><span class="k-msg__caret" aria-hidden="true"></span>');
        setTimeout(next, RM ? 0 : 28);
      })();
    });
  }

  /* ---- steps ---- */
  function stepEl(k) { return $('.k-step[data-k="' + k + '"]', S.steps); }
  function setStep(k, s, sub, detail) {
    var li = stepEl(k); if (!li) return;
    var st = li._st, label = $('.k-step__label', li), text = s === 'next' || s === 'stopped' ? st.step[0] : s === 'live' ? st.step[1] : st.step[2];
    if (s === 'live') { li._t0 = Date.now(); li.setAttribute('aria-current', 'step'); } else li.removeAttribute('aria-current');
    li.dataset.s = s;
    if (label.textContent !== text) crossfade(label, text);
    $('.k-step__sub', li).innerHTML = s === 'stopped' ? '<span class="k-step__word">Stopped</span>' : (sub || '');
    if (s === 'done') $('.k-step__detail', li).textContent = st.tool + ' · ' + ((Date.now() - (li._t0 || Date.now())) / 1000).toFixed(1) + 's';
    if (detail) $('.k-step__detail', li).textContent = detail;
  }
  function sub(k, html) { var li = stepEl(k); if (li && li.dataset.s === 'live') $('.k-step__sub', li).innerHTML = html; }
  function stepsList(defs, state, details, enter) {
    var ol = append('<ol class="k-steps' + (enter ? ' k-steps--enter' : '') + '">' + defs.map(function (d, i) { return stepHTML(d, state, i, details && details[i]); }).join('') + '</ol>');
    $$('.k-step', ol).forEach(function (li, i) { li._st = defs[i]; });
    S.steps = ol; return ol;
  }

  /* ---- tasks: each makes one thing and resolves false if stopped ---- */
  async function firePiece(key, run, edit) {
    var P = PIECES[key], p = piece(key), recs = $('.k-stagepiece__recs', p), cols = $('.k-stagepiece__cols', p);
    var stepKey = edit ? 'edit' : key, prev = S.added[key] || { things: 0, details: 0, examples: 0 };
    if (edit && !edit.used) { edit.used = true; P.cols = P.cols.concat([edit.col]); P.recs = P.recs.map(function (r, i) { return [r[0], r[1], edit.x[i] || r[2], r[3]]; }); }
    if (!prev.things) S.tally.things += 1;
    var mine = S.added[key] = { things: 1, details: 0, examples: 0 };
    /* making a piece again (after a stop, or for a change) counts only what goes beyond what it had */
    var grow = function (k, inc) { var before = Math.max(mine[k], prev[k]); mine[k] += inc; S.tally[k] += Math.max(mine[k], prev[k]) - before; };
    run.cur = { piece: p, step: stepKey };
    if (S.follow) showPane('keeps');
    recs.innerHTML = ''; cols.innerHTML = '';
    setPiece(p, 'firing'); updateLinks(); liveOn('keeps'); say(edit ? edit.now : P.now); setStep(stepKey, 'live'); counts();
    if (S.follow) p.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });   /* a narrow board keeps the piece being made in view */
    var n = Math.max(P.recs.length, P.cols.length), last = [], per = Math.floor(P.ex / P.recs.length);
    for (var i = 0; i < n; i++) {
      await wait(i === 0 ? 260 : 210); if (run.stopped) return false;
      last.forEach(function (r) { r.classList.remove('is-new'); }); last = [];
      if (P.recs[i]) { recs.insertAdjacentHTML('beforeend', recHTML(P.recs[i], true)); last.push(recs.lastElementChild); grow('examples', i === P.recs.length - 1 ? P.ex - per * i : per); }
      if (P.cols[i]) { cols.insertAdjacentHTML('beforeend', colHTML(P.cols[i], true)); last.push(cols.lastElementChild); grow('details', 1); }
      counts(); markCut(p);
      if (S.follow) p.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });
      sub(stepKey, edit ? 'Updating ' + P.name.toLowerCase() + ' · ' + num(Math.min(i + 1, P.recs.length)) + ' of ' + num(P.recs.length) : P.sub + ' · ' + num(mine.examples) + ' of ' + num(P.ex));
    }
    await wait(420); if (run.stopped) return false;
    last.forEach(function (r) { r.classList.remove('is-new'); });
    setPiece(p, 'fired'); updateLinks(); setStep(stepKey, 'done');
    return true;
  }
  async function fireLook(run, stepKey) {
    var L = LOOKS[S.look], p = piece('look'), body = $('[data-look]', p), fresh = p.dataset.state === 'raw';
    run.cur = { piece: p, step: stepKey };
    unlock('look'); liveOn('look'); if (S.follow) showPane('look');
    setPiece(p, 'firing'); say('Choosing a look: ' + L.name.toLowerCase()); setStep(stepKey, 'live', L.name);
    if (fresh) {   /* the first time, its parts arrive one by one */
      body.innerHTML = lookInner(L);
      $$('.s-planning-app, .k-briefsection__swatch, .s-planning-face, .k-briefsection__facts, .s-planning-spec > div:last-child', body).forEach(function (el, i) { enter(el, i * 70); });
    } else { crossfade($('[data-look-name]', p), L.name); await crossfade(body, lookInner(L)); }
    busy(true);
    await wait(1700); if (run.stopped) return false;
    setPiece(p, 'fired'); setStep(stepKey, 'done', L.name);
    return true;
  }
  async function planScreens(run) {
    var grid = $('[data-pane="screens"] .k-stageframe__grid', S.F);
    run.cur = { step: 'screens' };
    unlock('screens'); liveOn('screens'); if (S.follow) showPane('screens');
    say('Planning the screens each role lands on'); setStep('screens', 'live', num(grid.children.length) + ' of ' + num(SCREENS.length));
    for (var i = grid.children.length; i < SCREENS.length; i++) {
      await wait(i === 0 ? 200 : 170); if (run.stopped) return false;
      grid.insertAdjacentHTML('beforeend', tileHTML(SCREENS[i])); enter(grid.lastElementChild, 0, 6); markCut(grid);
      if (S.follow) grid.lastElementChild.scrollIntoView({ block: 'nearest', behavior: RM ? 'auto' : 'smooth' });
      sub('screens', num(i + 1) + ' of ' + num(SCREENS.length));
    }
    await wait(300); if (run.stopped) return false;
    setStep('screens', 'done'); return true;
  }
  async function check(run) {
    run.cur = { step: 'check' };
    say('Checking that it all fits together'); setStep('check', 'live');
    await wait(1000); if (run.stopped) return false;
    setStep('check', 'done'); return true;
  }

  async function go(tasks, from) {
    var run = S.run = { stopped: false, tasks: tasks, idx: from || 0 };
    $$('.s-planning-notice').forEach(leave);
    if (!from) S.clock = 0;
    busy(true); frame('running'); clockStart();
    for (; run.idx < tasks.length; run.idx++) {
      if (!(await tasks[run.idx](run)) || run.stopped) return false;
      if (run.idx < tasks.length - 1) { await wait(240); if (run.stopped) return false; }
    }
    S.run = null; clockStop(); frame('done'); busy(false); say('The plan is ready');
    if (S.queue) { var q = S.queue; S.queue = null; edit(q, true); return true; }
    append(cardHTML({ enter: true, details: S.tally.details, version: S.version, cost: '$' + S.cost.toFixed(2) }));
    return true;
  }
  function stop() {
    var run = S.run; if (!run || run.stopped) return;
    run.stopped = true; clockStop();
    if (run.cur && run.cur.piece && run.cur.piece.dataset.state === 'firing') { $$('.is-new', run.cur.piece).forEach(function (r) { r.classList.remove('is-new'); }); setPiece(run.cur.piece, 'stopped'); }
    if (run.cur) setStep(run.cur.step, 'stopped');
    updateLinks(); frame('stopped'); busy(false); say('Stopped. Everything made is kept');
    var n = append(noticeHTML()); enter(n);
  }
  function resume() {
    var run = S.run; if (!run || !run.stopped) return;
    go(run.tasks, run.idx);
  }

  /* a waiting card gives way when the plan changes: it folds to what the person chose, or leaves for their message */
  function dropCard(line) {
    $$('.k-approval[data-state="waiting"]', thread()).forEach(function (c) {
      if (!line) return leave(c);
      $('.k-answered__a', c).innerHTML = line; var ln = $('.k-approval__line', c); ln.removeAttribute('data-act'); ln.removeAttribute('data-tip'); c.dataset.state = 'done';
    });
  }

  /* "Try another look": the look fires again in place */
  function anotherLook() {
    if (S.run && !S.run.stopped) return;
    S.follow = true; dropCard('Asked for another look'); S.look = (S.look + 1) % LOOKS.length; S.version++; S.cost += 0.12;
    stepsList([Object.assign({ k: 'relook' }, STEP.relook), Object.assign({ k: 'check' }, STEP.check)], 'next', null, true);
    go([function (run) { return fireLook(run, 'relook'); }, check]);
  }
  /* "edit in words": the person's sentence, a short StepList, one piece changed in place */
  function edit(text, queued) {
    var E = EDITS.filter(function (e) { return e.test.test(text); })[0];
    if (!queued) append('<div class="k-msg k-msg--you"><p class="k-msg__text"></p></div>').firstChild.textContent = text;
    if (/look|colou?r|font|style|theme/i.test(text)) { if (S.run && !S.run.stopped) { S.queue = text; return; } return anotherLook(); }
    if (S.run && !S.run.stopped) { S.queue = text; return; }
    S.follow = true; dropCard(); S.version++; S.cost += 0.07;
    stepsList([{ k: 'edit', step: E.step, tool: 'add_column ' + PIECES[E.key].table + '.' + E.col[0] }, Object.assign({ k: 'check' }, STEP.check)], 'next', null, true);
    go([function (run) { return firePiece(E.key, run, E); }, check]);
  }

  function approve(card) {
    if (!card || card.dataset.state !== 'waiting') return;
    card.dataset.state = 'approving';
    Kiln.swap($('[data-act="approve"]', card), icon('check') + 'Approved');
    setTimeout(function () { card.dataset.state = 'done'; setTimeout(function () { Shell.go('building.html'); }, 700); }, 1000);
  }

  /* ---- wiring ---- */
  function wire() {
    S.F.addEventListener('click', function (e) {
      var b = e.target.closest('.k-stageframe__tabs [data-pane]'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
      S.follow = false; showPane(b.dataset.pane);
    });
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-act]'); if (!a || a.getAttribute('aria-disabled') === 'true') return;
      var act = a.dataset.act;
      if (act === 'approve') approve(a.closest('.k-approval'));
      else if (act === 'look') anotherLook();
      else if (act === 'resume') resume();
      else if (act === 'open-plan') showPane('keeps');
    });
    var c = composer(), ta = $('.k-composer__input', c), send = $('.k-send', c);
    var submit = function () { var t = ta.value.trim(); if (!t) return; ta.value = ''; send.disabled = true; ta.style.height = ''; edit(t); };
    ta.addEventListener('input', function () { send.disabled = !ta.value.trim(); });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey) { e.preventDefault(); submit(); }
      if (e.key === 'Escape' && c.hasAttribute('data-busy')) { e.preventDefault(); stop(); }
    });
    send.addEventListener('click', submit);
    $('.k-stop', c).addEventListener('click', stop);
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { var card = $('.k-approval[data-state="waiting"][data-kind="plan"]', thread()); if (card) { e.preventDefault(); approve(card); } }
    });
    /* phones: the conversation was hidden behind the Plan tab, so open it at its newest turn */
    document.addEventListener('click', function (e) { if (e.target.closest('[data-tab-btn="chat"]')) requestAnimationFrame(function () { var t = thread(); t.scrollTop = t.scrollHeight; }); });
    watch();
  }

  function mountStage(o) {
    var panel = $('.s-panel');
    panel.insertAdjacentHTML('beforeend', stageHTML(o));
    S.F = panel.lastElementChild;
    Kiln.cinder.mount($('.k-cinder', S.F));
  }

  /* plan-ready: the finished plan, cooled; the approval waits in the thread */
  function ready() {
    S.tally = { things: 4, details: 28, examples: 64 }; S.clock = 52;
    ORDER.forEach(function (k) { var P = PIECES[k]; S.added[k] = { things: 1, details: P.cols.length, examples: P.ex }; });
    var pane = (location.hash || '').slice(1); if (['keeps', 'look', 'screens'].indexOf(pane) < 0) pane = 'keeps';
    mountStage({ state: 'done', clock: fmt(S.clock), pane: pane, keeps: keepsHTML('fired'), look: lookHTML(LOOKS[0], 'fired'), screens: SCREENS.map(tileHTML).join(''), mood: 'idle', listen: true, say: 'The plan is ready' });
    $$('[data-c]', S.F).forEach(function (n) { n.dataset.v = S.tally[n.dataset.c]; n.textContent = S.tally[n.dataset.c]; });
    var defs = ORDER.map(function (k) { return { k: k, step: PIECES[k].step, tool: PIECES[k].tool }; }).concat([Object.assign({ k: 'look' }, STEP.look), Object.assign({ k: 'screens' }, STEP.screens), Object.assign({ k: 'check' }, STEP.check)]);
    var times = ['4.1s', '2.6s', '6.3s', '3.4s', '2.2s', '1.8s', '1.1s'];
    stepsList(defs, 'done', defs.map(function (d, i) { return d.tool + ' · ' + times[i]; }));
    append(cardHTML({ enter: false, details: 28, version: 1, cost: '$0.84' }));
    busy(false); wire(); updateLinks(); markCut(S.F);
    var t = thread(); t.style.scrollBehavior = 'auto'; t.scrollTop = t.scrollHeight; t.style.scrollBehavior = '';
  }

  /* planning: the brief crossfades away, the stage lights, and the plan is made in front of the person */
  function planning() {
    var brief = $('.s-panel > .k-briefpanel'), t = thread();
    t.style.scrollBehavior = 'auto'; t.scrollTop = t.scrollHeight; t.style.scrollBehavior = '';
    busy(true);
    setTimeout(async function () {
      mountStage({ state: 'running', clock: '0s', pane: 'keeps', locked: true, keeps: keepsHTML('raw', true), look: lookHTML(LOOKS[0], 'raw'), screens: '', mood: 'working', say: 'Laying out what the app keeps' });
      liveOn('keeps'); wire();
      var blur = RM ? {} : { filter: ['blur(2px)', 'blur(0)'] };
      S.F.animate(Object.assign({ opacity: [0, 1] }, blur), { duration: 280, easing: 'cubic-bezier(.23,1,.32,1)' });
      brief.animate(Object.assign({ opacity: [1, 0] }, RM ? {} : { filter: ['blur(0)', 'blur(2px)'] }), { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' }).finished.then(function () { brief.remove(); });
      clockStart(); updateLinks(); route();
      await streamText("I'm setting up the places your app keeps things first, so you can see the shape of it before I draw any screens.");
      var defs = ORDER.map(function (k) { return { k: k, step: PIECES[k].step, tool: PIECES[k].tool }; }).concat([Object.assign({ k: 'look' }, STEP.look), Object.assign({ k: 'screens' }, STEP.screens), Object.assign({ k: 'check' }, STEP.check)]);
      stepsList(defs, 'next', null, true);
      await wait(300);
      go(ORDER.map(function (k) { return function (run) { return firePiece(k, run); }; }).concat([function (run) { return fireLook(run, 'look'); }, planScreens, check]));
    }, 600);
  }

  window.PlanKit = { planning: planning, ready: ready, stop: stop, state: S };
})();
