/* Studio screens: the flow map engine (assets/flowmap.js + assets/flowmap.css). One map from Brief to Build.
   The interview draws Harbour Clinics as a flow map (interview-v2.html: a lane per role, screens as nodes, the journey as
   edges with small verbs, rules as labels). This engine draws the same map for the later stages, in the same visual
   language and with the same idioms (copied from interview-v2, renamed s-fm-*): dashed = undecided, an ember edge that
   breathes = being made right now, then a slow cool to a solid hairline.

   Stages
     brief   the map as the interview left it: small nodes (icon, name, what happens there), no gate, no records.
     plan    every screen node is its page plan: the page's sections stacked like a small wireframe. Sign in is a gate
             across the three staff lanes, before their pages (Book online stays outside it: it is public). The records
             ("what it keeps") are a fifth lane, each record in the row of the page named after it.
     build   the same geometry as plan, so nothing moves; each node's slot takes the real page miniature (see content()).
   The grid (orientation, lanes, rows) is computed for plan/build in every stage, so a node never moves between stages:
   in brief it is the top strip of its plan cell, and it grows down into its plan.

   Layout. Two axes: u runs along the journey (rows), v across the lanes. Upright ('v', the default): roles are columns
   and the journey flows down, as the interview draws it in a tall area. Lanes ('h'): roles are rows, the journey runs
   right; chosen only when it fits the area clearly better. Nodes size to the area (178×127 at 1440×900, text ≥ 11px).
   A short section runs in one row (label, drawing, count: a size container query). Below a comfortable node size the
   board is data-density="lite": sections stack as labelled rows and the ones that don't fit wrap out of sight (fewer,
   whole things, never a cut one); data-narrow="1|2" drops avatar dots, then icons, counts and details before any name
   is cut. Only when even that can't fit does the board scale, and below 0.85 it pans instead. Every node keeps ≥ 40px
   of air above it (verbs ride higher to keep it), so the live Cinder can perch on its top edge without covering text.

   A website (layout: 'tree', no lanes): the home page on top, its pages in a row under it (node.depth 0 | 1, node.idx), and
   what it collects (its forms) in the records band; the same nodes, sections, states, look and lighting.

   API
     var map = FlowMap.mount(el, {
       data:    FlowMap.HARBOUR,          // the map (lanes, nodes with their page plans, edges, verbs, notes, records)
       stage:   'plan',                   // 'brief' | 'plan' | 'build'
       state:   'raw' | { id: state },    // initial states; a string sets every node and record
       look:    null,                     // the app's look ({ canvas, surface, ink, muted, accent, on, rule, head, body, serif }),
                                          // worn by the nodes you wear(); FlowMap.HARBOUR.look is Harbour's own
       content: function (node, stage) {}, // optional: the HTML for a node's slot; return null for the page plan (Build:
                                          // return the miniature once the page is written)
       onPick:  function (key, el) {},    // a click on a node, record or note
       onLight: function (key) {},        // what the pointer or focus lights (null when it leaves)
     });
     map.setStage(s)            re-render for a stage (the caller crossfades: map.fade(fn) does a 2px-blur crossfade)
     map.state(id, s)           a node ('today', 'signin') or record ('rec:patients'): raw | firing | planned | built | failed | stopped.
                                firing → anything else cools over dur-cool. Edges derive from their ends (hot while either
                                end is firing, solid once both are planned/built, dashed otherwise); verbs follow their edge.
     map.fill(id, n)            show the first n sections of a node (or rows of a record); n omitted = all. The newest
                                section/row is marked hot until the next lands or the piece cools.
     map.setLook(L)             the default look; map.wear(id, true) dresses a node's page in it, map.wear(id, L) in another
                                look (a new look ripples node by node), map.wear(id, false) back to Kiln's neutrals
     map.redraw()               after the screen changes the data (a section, a row, a column): same states, redrawn
     map.hot(id, i)             mark part i (section, row or column) hot until the piece cools: what a change touched
     map.slot(id)               the node's slot element (its content: sections, or the Build miniature)
     map.node(id) / map.record(id) / map.edge(id)          elements (perches for Cinder: nodes and records carry data-cinder-perch)
     map.light(key)             light like the pointer would: 'node:today' | 'rec:patients' | 'sec:today/n' | 'note:missed' | null
     map.layout()               refit (a ResizeObserver calls it; call after fonts load)
     map.orient()               'v' | 'h'
     map.states()               a copy of every state, for tests
     map.stage() · map.ids() · map.grid · map.root · map.board · map.data     the current stage, every piece id, the last layout's
                                numbers ({ NW, NH, G, CW, z, ... }), and the elements and data, for screens and tests
   Build: a node whose slot holds content() (no .s-fm-sec inside) is still lit by a record its sections use.
   state() and fill() may be called before a piece is rendered (Sign in and the records only render from the plan stage):
   the value is kept and applied when it appears.
   Data: node { id, lane, col, name, icon, route, sub, file, areas (grid-template-areas for its sections), secs: [{ id (an
   area name), kind (nums, list, table, cal, chips, times, search, form, rec; for websites hero, ticker, cards, band, story,
   text, map, shop), label: [simple, technical], n, nums, tip: [simple, technical], uses: [record ids], flag }] },
   record { id, col, name, table, n, unit, tip, rows: [[initials, name, detail, avatar colour, icon]], cols: [[name, type, new]] }.
   Keys light their links: a record lights the screens and sections that show it; a node or a section lights its
   records. The lit things stay, everything else steps back to 40% (the interview's map ↔ brief lighting, made legible
   when one record is shown almost everywhere).
   Simple and Technical: the engine re-renders its words on shell:view (routes, tables and columns in mono, verbs as moves).
   Load after kiln/bundle.js. Classes: s-fm-* (flowmap.css). */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var tech = function () { return document.documentElement.dataset.view === 'technical'; };
  var pick = function (pair) { return Array.isArray(pair) ? pair[tech() ? 1 : 0] : pair; };

  /* ---------------- Harbour Clinics: the map the interview drew, and the plan Studio makes on it ----------------
     sections: { id (a grid area name), kind, label: [simple, technical], n (a count), nums (counts), tip, uses: records }
     kinds: nums (a row of counts), list, table, cal (a week), chips, times, search, form, rec (a record page) */
  var HARBOUR = {
    name: 'Harbour Clinics', cols: 4,
    lanes: [['Patient', 'patient'], ['Front desk', 'frontDesk'], ['Physio', 'physio'], ['Operations manager', 'manager']],
    keeps: ['What it keeps', 'tables'],
    gate: { id: 'signin', from: 1, to: 3 },
    nodes: [
      { id: 'today', lane: 1, col: 1, name: 'Today', icon: 'squares-four', route: '/today', sub: 'checks people in', file: 'modules/01-today.md',
        areas: '"c c" "n w" "n p"', secs: [
          { id: 'c', kind: 'nums', nums: ['14', '3', '2'], tip: ['Booked 14 · Checked in 3 · Waiting 2', 'stats · appointments today'], uses: ['appointments'] },
          { id: 'n', kind: 'list', label: ['Next up', 'next_up'], n: 9, tip: ['Next up: today’s appointments, with Check in', 'list · appointments.today'], uses: ['appointments', 'patients'] },
          { id: 'w', kind: 'list', label: ['Waiting', 'waiting'], n: 2, tip: ['Waiting room: checked in, not yet seen', 'list · status = CHECKED_IN'], uses: ['appointments', 'patients'] },
          { id: 'p', kind: 'list', label: ['To pay', 'to_pay'], n: 3, tip: ['To pay: seen today, invoice open', 'list · invoices.open'], uses: ['invoices', 'patients'] }] },
      { id: 'myday', lane: 2, col: 2, name: 'My day', icon: 'list-numbers', route: '/my-day', sub: 'sees patients', file: 'modules/02-my-day.md',
        areas: '"p" "p" "n"', secs: [
          { id: 'p', kind: 'list', label: ['Your patients', 'patients'], n: 5, tip: ['Today’s patients, in order', 'list · appointments.mine'], uses: ['appointments', 'patients'] },
          { id: 'n', kind: 'list', label: ['Notes to write', 'notes_due'], n: 1, tip: ['Notes still to write', 'list · notes.due'], uses: ['appointments', 'patients'] }] },
      { id: 'appts', lane: 1, col: 0, name: 'Appointments', icon: 'calendar-blank', route: '/appointments', sub: 'moves bookings', file: 'modules/03-appointments.md',
        areas: '"f" "w" "w"', secs: [
          { id: 'f', kind: 'chips', label: ['Clinic', 'clinic'], tip: ['One clinic, or all six', 'filter · clinic_id'], uses: ['clinics'] },
          { id: 'w', kind: 'cal', label: ['This week', 'week'], tip: ['The week, by physio and day', 'calendar · appointments'], uses: ['appointments', 'patients'] }] },
      { id: 'patients', lane: 1, col: 2, name: 'Patients', icon: 'identification-card', route: '/patients', sub: 'keeps records', file: 'modules/04-patients.md',
        areas: '"s" "t" "r"', secs: [
          { id: 's', kind: 'search', label: ['Name or phone', 'search'], tip: ['Search by name or phone', 'search · name, phone'], uses: ['patients'] },
          { id: 't', kind: 'table', label: ['All patients', 'patients'], n: 12, tip: ['Every patient, with their next visit', 'table · patients'], uses: ['patients', 'appointments'] },
          { id: 'r', kind: 'rec', label: ['One patient', '[id]'], tip: ['One patient: visits and invoices', 'record · /patients/[id]'], uses: ['patients', 'appointments', 'invoices'] }] },
      { id: 'clinics', lane: 3, col: 1, name: 'Clinics', icon: 'buildings', route: '/clinics', sub: 'watches all six', file: 'modules/05-clinics.md',
        areas: '"c" "t" "t"', secs: [
          { id: 'c', kind: 'nums', nums: ['412', '86%', '18'], tip: ['This week: 412 visits · 86% booked · 18 missed', 'stats · appointments this week'], uses: ['appointments'] },
          { id: 't', kind: 'table', label: ['Six clinics', 'clinics'], n: 6, tip: ['Each clinic, its hours and physios', 'table · clinics'], uses: ['clinics'] }] },
      { id: 'invoices', lane: 1, col: 3, name: 'Invoices', icon: 'receipt', route: '/invoices', sub: 'takes payment', file: 'modules/06-invoices.md',
        areas: '"c" "t" "t"', secs: [
          { id: 'c', kind: 'nums', nums: ['£15k', '£2.9k', '£580'], tip: ['Paid £14,980 · Due £2,860 · Overdue £580', 'stats · invoices by status'], uses: ['invoices'] },
          { id: 't', kind: 'table', label: ['Open first', 'invoices'], n: 10, tip: ['Every invoice, open ones first', 'table · invoices'], uses: ['invoices', 'patients'] }] },
      { id: 'book', lane: 0, col: 0, name: 'Book online', icon: 'globe', route: '/book', sub: 'picks a time', file: 'modules/07-book-online.md',
        areas: '"k" "t" "f"', secs: [
          { id: 'k', kind: 'chips', label: ['Clinic', 'clinic'], n: 6, tip: ['Pick one of six clinics', 'select · clinics'], uses: ['clinics'] },
          { id: 't', kind: 'times', label: ['A time', 'slot'], tip: ['Pick a free time', 'slots · appointments'], uses: ['appointments'] },
          { id: 'f', kind: 'form', label: ['Your details', 'details'], tip: ['Name, email, phone, and a £20 deposit for assessments', 'form · patients, deposit'], uses: ['patients', 'appointments'] }] },
      { id: 'signin', gate: true, name: 'Sign in', icon: 'lock-simple', route: '/sign-in', sub: 'staff only', file: 'access.md',
        secs: [{ id: 'f', kind: 'form', label: ['Email and password', 'credentials'], tip: ['Staff sign in, then land on their first page', 'form · email, password'], uses: [] }] },
    ],
    /* what it keeps: each in the row of the page named after it; rows are example records (Simple) or columns (Technical) */
    records: [
      { id: 'appointments', col: 0, name: 'Appointments', table: 'appointments', n: 36,
        rows: [['AY', 'Amina Yusuf', 'Tue 10:30', '#c9b8f0'], ['TO', 'Tom Okafor', 'Tue 11:15', '#9fd8c4'], ['LB', 'Lena Brandt', 'Wed 09:00', '#f2c49b'], ['RP', 'Rafael Pires', 'Wed 14:45', '#a9c7f2']],
        cols: [['patient_id', '→ patients'], ['clinic_id', '→ clinics'], ['physio', 'text'], ['starts_at', 'datetime'], ['ends_at', 'datetime'], ['kind', 'enum · 3'], ['status', 'enum · 5'], ['deposit_paid', 'boolean'], ['reminder_sent_at', 'datetime'], ['notes', 'longText']] },
      { id: 'clinics', col: 1, name: 'Clinics', table: 'clinics', n: 6,
        rows: [['HQ', 'Harbour Quay', '08–19', '#d6d4d0'], ['ST', 'Stockbridge', '08–18', '#d6d4d0'], ['PB', 'Portobello', '09–18', '#d6d4d0'], ['MS', 'Morningside', '08–19', '#d6d4d0']],
        cols: [['name', 'text'], ['address', 'longText'], ['phone', 'phone'], ['opens_at', 'time'], ['closes_at', 'time']] },
      { id: 'patients', col: 2, name: 'Patients', table: 'patients', n: 12,
        rows: [['AY', 'Amina Yusuf', 'Since 2023', '#c9b8f0'], ['TO', 'Tom Okafor', 'Since 2025', '#9fd8c4'], ['LB', 'Lena Brandt', 'Since 2024', '#f2c49b'], ['RP', 'Rafael Pires', 'New', '#a9c7f2']],
        cols: [['name', 'text'], ['email', 'email'], ['phone', 'phone'], ['date_of_birth', 'date'], ['gp_consent', 'boolean'], ['notes', 'longText'], ['clinic_id', '→ clinics']] },
      { id: 'invoices', col: 3, name: 'Invoices', table: 'invoices', n: 10,
        rows: [['LB', 'Lena Brandt', '£45.00', '#f2c49b'], ['MK', 'Mei Kobayashi', '£60.00', '#e9b8c9'], ['TO', 'Tom Okafor', '£90.00', '#9fd8c4'], ['JH', 'Jamie Hart', '£45.00', '#b9d39a']],
        cols: [['appointment_id', '→ appointments'], ['amount', 'money'], ['paid_by', 'enum · 3'], ['status', 'enum · 3'], ['issued_on', 'date'], ['paid_on', 'date']] },
    ],
    /* the journey (1.5px, small heads) and the quiet links. path: end-side (leave along the journey, enter the other's side),
       side-start (leave by the side, enter the other's start), u (along a lane), v (across, same row). off: away from the middle */
    edges: [
      { id: 'sa', a: 'appts', b: 'today', path: 'u', kind: 'soft' },
      { id: 'sp', a: 'today', b: 'patients', path: 'u', kind: 'soft' },
      { id: 'clin', a: 'clinics', b: 'today', path: 'v', kind: 'dot', off: -1 },
      { id: 'q3c', a: 'appts', b: 'note:notify', path: 'note', kind: 'soft' },
      { id: 'e1', a: 'book', b: 'today', path: 'end-side' },
      { id: 'e2', a: 'today', b: 'myday', path: 'side-start', off: 1 },
      { id: 'e3', a: 'myday', b: 'invoices', path: 'end-side' },
      { id: 'branch', a: 'today', b: 'note:missed', path: 'note' },
    ],
    verbs: [{ id: 'books', edge: 'e1', seg: 0, t: ['books', 'book'] }, { id: 'arrives', edge: 'e1', seg: 1, t: ['arrives', 'check_in'] },
      { id: 'seen', edge: 'e2', seg: 1, t: ['is seen', 'complete'] }, { id: 'pays', edge: 'e3', seg: 0, t: ['pays', 'pay'] }],
    /* what the interview decided beside the journey: the missed-appointment rule on the check-in line, and who hears about changes */
    notes: [
      { id: 'missed', kind: 'rule', t: ['Missed → text open times', 'mark_missed → sms slots'], tip: 'A missed appointment texts the patient open times that week', uses: ['appointments', 'patients'], on: 'e1', anchor: 'today' },
      { id: 'notify', kind: 'badge', icon: 'chat-circle', t: ['Patient', 'sms patient'], tip: 'The patient hears by text when an appointment changes', uses: ['appointments', 'patients'], lane: 2, anchor: 'appts' },
    ],
    look: { name: 'Clinical but warm', canvas: '#F6F8F7', surface: '#FFFFFF', ink: '#14211F', muted: '#5B6E6A', accent: '#1F7A6D', on: '#FFFFFF', soft: '#E1EFEB', rule: '#DCE5E2', head: 'Fraunces', body: 'Inter', serif: true },
  };

  /* ---------------- geometry (board pixels at scale 1) ---------------- */
  var K = { pad: 12, G: 40, Gmax: 64, inset: 8, GH: 48, GW: 72, NWmin: 104, NWmax: 232, NHmin: 88, NHmax: 168, NWfull: 150, NHfull: 108, BH: 44, L: 104 };
  var R8 = 8;

  function mount(root, o) {
    o = o || {};
    var D = o.data || HARBOUR, M = { stage: o.stage || 'plan', look: o.look || null, st: {}, fill: {}, wear: {}, lit: null, extra: {} };
    var byId = {}; D.nodes.forEach(function (n) { byId[n.id] = n; });
    var recById = {}; (D.records || []).forEach(function (r) { recById[r.id] = r; });
    var noteById = {}; (D.notes || []).forEach(function (n) { noteById[n.id] = n; });
    var ids = D.nodes.map(function (n) { return n.id; }).concat((D.records || []).map(function (r) { return 'rec:' + r.id; }));
    ids.forEach(function (id) { M.st[id] = typeof o.state === 'string' ? o.state : (o.state && o.state[id]) || 'raw'; });
    var api, orient = 'v', R = {}, board, svg, z = 1;

    function showsKeeps() { return M.stage !== 'brief' && !!(D.records && D.records.length); }
    function showsGate(n) { return n.gate ? M.stage !== 'brief' : true; }
    function usesOf(n) { var u = []; (n.secs || []).forEach(function (s) { (s.uses || []).forEach(function (r) { if (u.indexOf(r) < 0) u.push(r); }); }); return u; }

    /* ---------------- markup ---------------- */
    function drawHTML(s) {
      var bars = function (k, ws) { return ws.map(function (w, i) { return '<i class="s-fm-' + k + '"' + (w ? ' style="--w:' + w + '%"' : '') + (i === 0 ? ' data-first' : '') + '></i>'; }).join(''); };
      switch (s.kind) {
        case 'nums': return '<span class="s-fm-nums">' + s.nums.map(function (n) { return '<b class="k-num">' + esc(n) + '</b>'; }).join('') + '</span>';
        case 'list': return '<span class="s-fm-rows">' + [62, 48, 70, 54, 66].map(function (w, i) { return '<i class="s-fm-row"><i class="s-fm-dot"></i><i class="s-fm-bar" style="--w:' + w + '%"></i>' + (i === 0 ? '<i class="s-fm-pill"></i>' : '') + '</i>'; }).join('') + '</span>';
        case 'table': return '<span class="s-fm-table">' + [0, 1, 2, 3, 4].map(function () { return '<i class="s-fm-trow"><i></i><i></i><i></i></i>'; }).join('') + '</span>';
        case 'cal': return '<span class="s-fm-cal">' + [[1, 1, 0], [1, 1, 1], [1, 0, 0], [1, 1, 1], [1, 1, 0]].map(function (d, i) { return '<i class="s-fm-day"' + (i === 1 ? ' data-today' : '') + '>' + d.map(function (b) { return b ? '<i></i>' : ''; }).join('') + '</i>'; }).join('') + '</span>';
        case 'chips': return '<span class="s-fm-chips">' + bars('chip', [0, 0, 0, 0, 0, 0]) + '</span>';
        case 'times': return '<span class="s-fm-times">' + [0, 1, 2, 3, 4, 5, 6, 7].map(function (i) { return '<i class="s-fm-time"' + (i === 3 ? ' data-on' : '') + '></i>'; }).join('') + '</span>';
        case 'search': return '<span class="s-fm-field">' + I('magnifying-glass') + '</span>';
        case 'form': return '<span class="s-fm-form"><i class="s-fm-input"></i><i class="s-fm-input"></i><i class="s-fm-btn"></i></span>';
        case 'rec': return '<span class="s-fm-recpage"><i class="s-fm-dot"></i><i class="s-fm-bar" style="--w:56%"></i><i class="s-fm-bar" style="--w:40%"></i></span>';
        /* a website's sections */
        case 'hero': return '<span class="s-fm-hero"><span><i class="s-fm-h" style="--w:92%"></i><i class="s-fm-h" style="--w:70%"></i><i class="s-fm-bar" style="--w:80%"></i><i class="s-fm-btn"></i></span><i class="s-fm-photo"></i></span>';
        case 'ticker': return '<span class="s-fm-ticker">' + bars('chip', [0, 0, 0, 0, 0, 0, 0, 0]) + '</span>';
        case 'cards': return '<span class="s-fm-cards">' + [0, 1, 2].map(function () { return '<i class="s-fm-card"><i class="s-fm-photo"></i><i class="s-fm-bar" style="--w:76%"></i></i>'; }).join('') + '</span>';
        case 'band': return '<span class="s-fm-band"><i class="s-fm-bar" style="--w:48%"></i><i class="s-fm-btn"></i></span>';
        case 'story': return '<span class="s-fm-story"><i class="s-fm-photo"></i><span><i class="s-fm-h" style="--w:88%"></i><i class="s-fm-bar" style="--w:76%"></i><i class="s-fm-bar" style="--w:60%"></i></span></span>';
        case 'text': return '<span class="s-fm-text"><i class="s-fm-h" style="--w:70%"></i><i class="s-fm-bar" style="--w:86%"></i><i class="s-fm-bar" style="--w:58%"></i></span>';
        case 'map': return '<span class="s-fm-mapdraw"><i></i></span>';
        case 'shop': return '<span class="s-fm-rows">' + [62, 48, 70, 54].map(function (w) { return '<i class="s-fm-row"><i class="s-fm-thumb"></i><i class="s-fm-bar" style="--w:' + w + '%"></i><i class="s-fm-pill"></i></i>'; }).join('') + '</span>';
      }
      return '';
    }
    function secHTML(n, s, i) {
      var on = M.fill[n.id] == null || i < M.fill[n.id], label = s.label ? pick(s.label) : '';
      return '<span class="s-fm-sec" data-sec="' + s.id + '" data-kind="' + s.kind + '" data-key="sec:' + n.id + '/' + s.id + '" data-state="' + (on ? 'in' : 'off') + '"' + (n.areas ? ' style="--a:' + s.id + '"' : '') + ' data-tip="' + esc(pick(s.tip)) + '">' +
        '<span class="s-fm-sec__in">' + (label ? '<span class="s-fm-sec__top"><span class="s-fm-sec__label">' + esc(label) + '</span>' + (s.flag ? '<span class="s-fm-sec__flag" data-tip="' + esc(s.flag) + '">' + I('warning', 'k-i--sm') + '<span class="k-sr">' + esc(s.flag) + '</span></span>' : '') + (s.n != null ? '<span class="s-fm-sec__n k-num">' + s.n + '</span>' : '') + '</span>' : '') +
        '<span class="s-fm-sec__draw" aria-hidden="true">' + drawHTML(s) + '</span></span></span>';
    }
    function planHTML(n) {
      return '<span class="s-fm-plan"' + (n.areas ? ' style="--areas:' + esc(n.areas) + '"' : '') + '>' + n.secs.map(function (s, i) { return secHTML(n, s, i); }).join('') + '</span>' +
        '<span class="s-fm-sketch" aria-hidden="true"><i style="--w:72%"></i><i style="--w:54%"></i><i style="--w:64%"></i></span>';
    }
    function nodeLabel(n) { return n.name + (n.secs ? ': ' + n.secs.map(function (s) { return s.label ? s.label[0] : s.tip[0]; }).join(', ') : ''); }
    function nodeHTML(n) {
      var st = M.st[n.id], t = tech(), brief = M.stage === 'brief';
      var custom = !brief && o.content ? o.content(n, M.stage) : null;
      var slot = brief ? '' : '<span class="s-fm-node__slot">' + (custom != null ? custom : planHTML(n)) + '</span>';
      return '<button type="button" class="s-fm-piece s-fm-node' + (n.gate ? ' s-fm-node--gate' : '') + '" data-node="' + n.id + '" data-key="node:' + n.id + '" data-state="' + st + '"' +
        (M.wear[n.id] ? ' data-look' : '') + ' data-cinder-perch aria-label="' + esc(nodeLabel(n)) + '">' +
        '<span class="s-fm-glow" aria-hidden="true"></span>' +
        '<span class="s-fm-node__head">' + I(n.icon, 'k-i--sm') + '<span class="s-fm-node__name" data-trunc>' + esc(brief ? n.name : t ? n.route : n.name) + '</span>' +
          (brief ? '<span class="s-fm-node__sub">' + esc(t ? n.route : n.sub) + '</span>' : '<span class="s-fm-node__mark" aria-hidden="true">' + I('warning-circle', 'k-i--sm') + '</span>') + '</span>' +
        slot + '</button>';
    }
    function recRowsHTML(r) {
      var lim = M.fill['rec:' + r.id];
      if (tech()) return r.cols.map(function (c, i) { return '<span class="s-fm-col" data-state="' + (lim == null || i < lim ? 'in' : 'off') + '"' + (c[2] ? ' data-new' : '') + '><span class="s-fm-col__n" data-trunc>' + esc(c[0]) + '</span><span class="s-fm-col__t">' + esc(c[1]) + '</span></span>'; }).join('');
      return r.rows.map(function (x, i) { return '<span class="s-fm-row1' + (x[3] ? '' : ' s-fm-row1--plain') + '" data-state="' + (lim == null || i < lim ? 'in' : 'off') + '">' + (x[3] ? '<span class="s-fm-av" style="--k-av:' + x[3] + '">' + esc(x[0]) + '</span>' : '') + '<span class="s-fm-row1__n" data-trunc>' + esc(x[1]) + '</span><span class="s-fm-row1__x">' + (x[4] ? I(x[4]) : '') + esc(x[2]) + '</span></span>'; }).join('');
    }
    function recHTML(r) {
      var t = tech(), n = t ? r.cols.length : r.n;
      return '<button type="button" class="s-fm-piece s-fm-rec" data-rec="' + r.id + '" data-key="rec:' + r.id + '" data-state="' + M.st['rec:' + r.id] + '" data-cinder-perch aria-label="' + esc(r.name + ', ' + r.n + ' ' + (r.unit || 'examples')) + '"' + (r.tip ? ' data-tip="' + esc(r.tip) + '"' : '') + '>' +
        '<span class="s-fm-glow" aria-hidden="true"></span>' +
        '<span class="s-fm-rec__head"><span class="s-fm-rec__name" data-trunc>' + esc(t ? r.table : r.name) + '</span><span class="s-fm-rec__n" data-tip="' + n + (t ? ' columns' : ' examples') + '"><span class="k-num">' + n + '</span></span></span>' +
        '<span class="s-fm-rec__rows">' + recRowsHTML(r) + '</span>' +
        '<span class="s-fm-sketch" aria-hidden="true"><i style="--w:70%"></i><i style="--w:52%"></i><i style="--w:62%"></i></span></button>';
    }
    function noteHTML(x) {
      if (x.kind === 'rule') return '<button type="button" class="s-fm-piece s-fm-rule" data-note="' + x.id + '" data-key="note:' + x.id + '" data-state="solid" aria-label="' + esc(x.t[0]) + '" data-tip="' + esc(x.tip) + '"><span>' + esc(pick(x.t)) + '</span></button>';
      return '<button type="button" class="s-fm-piece s-fm-badge" data-note="' + x.id + '" data-key="note:' + x.id + '" data-state="solid" aria-label="' + esc(x.tip) + '" data-tip="' + esc(x.tip) + '">' + I(x.icon) + '<span>' + esc(pick(x.t)) + '</span></button>';
    }
    function render() {
      var keeps = showsKeeps(), brief = M.stage === 'brief';
      var lanes = (D.lanes || []).map(function (l, i) { return '<div class="s-fm-lane" data-lane="' + i + '"><span class="s-fm-lane__name">' + esc(pick(l)) + '</span></div>'; }).join('') +
        (keeps ? '<div class="s-fm-lane s-fm-lane--keeps" data-lane="keeps"><span class="s-fm-lane__name">' + esc(pick(D.keeps)) + '</span></div>' : '');
      var edges = (D.edges || []).map(function (e) { return '<g class="s-fm-edge' + (e.kind ? ' s-fm-edge--' + e.kind : '') + '" data-edge="' + e.id + '" data-state="solid"><path class="s-fm-line"/><path class="s-fm-head"/></g>'; }).join('');
      board.dataset.stage = M.stage; board.dataset.layout = D.layout || 'lanes';
      board.innerHTML = lanes + '<svg class="s-fm-edges" aria-hidden="true">' + edges + '</svg>' +
        (D.verbs || []).map(function (v) { return '<span class="s-fm-verb" data-verb="' + v.id + '" aria-hidden="true">' + esc(pick(v.t)) + '</span>'; }).join('') +
        D.nodes.filter(showsGate).map(nodeHTML).join('') + (keeps ? D.records.map(recHTML).join('') : '') + (D.notes || []).map(noteHTML).join('');
      setLook(M.look); Object.keys(M.wear).forEach(function (id) { if (M.wear[id]) wear(id, M.wear[id]); });
      derive(); if (M.lit) light(M.lit);
    }
    function hot(id, i) {   // a part changed in words: the section (or row, or column) i is hot until the piece cools
      var e = el(id); if (!e) return;
      var p = $$(id.indexOf('rec:') === 0 ? '.s-fm-row1, .s-fm-col' : '.s-fm-sec', e)[i]; if (p) p.dataset.state = 'hot';
    }

    /* ---------------- states ---------------- */
    function el(id) { return id.indexOf('rec:') === 0 ? $('[data-rec="' + id.slice(4) + '"]', board) : id.indexOf('note:') === 0 ? $('[data-note="' + id.slice(5) + '"]', board) : $('[data-node="' + id + '"]', board); }
    function done(s) { return s === 'planned' || s === 'built'; }
    function stOf(id) { return id.indexOf('note:') === 0 ? 'planned' : M.st[id]; }
    function derive() {   // edges from their ends, verbs from their edge
      (D.edges || []).forEach(function (e) {
        var g = $('[data-edge="' + e.id + '"]', board); if (!g) return;
        var a = stOf(e.a), b = stOf(e.b), s = M.stage === 'brief' ? 'solid' : (a === 'firing' || b === 'firing') ? 'hot' : done(a) && done(b) ? 'solid' : 'raw';
        if (g.dataset.state !== s) { if (g.dataset.state === 'hot') cool(g); g.dataset.state = s; }
      });
      (D.verbs || []).forEach(function (v) { var x = $('[data-verb="' + v.id + '"]', board), g = $('[data-edge="' + v.edge + '"]', board); if (x && g) x.dataset.state = g.dataset.state; });
      (D.notes || []).forEach(function (x) { var n = el('note:' + x.id), a = stOf(x.anchor); if (n) n.dataset.state = M.stage === 'brief' || done(a) || a === 'firing' ? 'solid' : 'raw'; });
    }
    function cool(e) { e.setAttribute('data-cool', ''); clearTimeout(e._cool); e._cool = setTimeout(function () { e.removeAttribute('data-cool'); }, 1700); }
    function state(id, s) {
      if (s == null) return M.st[id];
      var was = M.st[id]; M.st[id] = s;
      var e = el(id); if (!e) return;
      if (was === 'firing' && s !== 'firing') { cool(e); $$('[data-state="hot"]', e).forEach(function (x) { x.dataset.state = 'in'; }); }
      e.dataset.state = s; derive();
    }
    function fill(id, n) {
      M.fill[id] = n;
      var e = el(id); if (!e) return;
      var parts = $$(id.indexOf('rec:') === 0 ? '.s-fm-row1, .s-fm-col' : '.s-fm-sec', e);
      parts.forEach(function (p, i) {
        var want = n == null || i < n ? 'in' : 'off';
        if (want === 'in' && p.dataset.state === 'off') { p.dataset.state = M.st[id] === 'firing' ? 'hot' : 'in'; if (!RM) p.animate({ opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: 200, easing: 'cubic-bezier(.23,1,.32,1)' }); }
        else if (want === 'in' && p.dataset.state === 'hot' && i < (n == null ? parts.length : n) - 1) p.dataset.state = 'in';
        else if (want === 'off') p.dataset.state = 'off';
      });
      if (id.indexOf('rec:') === 0) fitRows();
    }
    var LOOKV = ['canvas', 'surface', 'ink', 'muted', 'accent', 'on', 'soft', 'rule'];
    function lookVars(e, L) {   // the app's look as --a-* on an element (the board for the default, a node for its own)
      LOOKV.forEach(function (k) { if (L && L[k]) e.style.setProperty('--a-' + k, L[k]); else e.style.removeProperty('--a-' + k); });
      if (L) { e.style.setProperty('--a-head', "'" + L.head + "'," + (L.serif ? 'serif' : 'sans-serif')); e.style.setProperty('--a-body', "'" + L.body + "',sans-serif"); }
      else { e.style.removeProperty('--a-head'); e.style.removeProperty('--a-body'); }
    }
    function wear(id, L) {   // true: the default look; a look object: that look; false: Kiln's neutrals
      M.wear[id] = L || null; var e = el(id); if (!e) return;
      e.toggleAttribute('data-look', !!L); lookVars(e, L && L !== true ? L : null);
    }
    function setLook(L) { M.look = L || null; lookVars(board, M.look); }

    /* ---------------- lighting: a record lights where it is shown; a screen or a section lights what it shows ---------------- */
    function light(key) {
      M.lit = key || null; clearTimeout(unlitT);
      $$('.is-lit', board).forEach(function (x) { x.classList.remove('is-lit'); });
      board.toggleAttribute('data-lit', !!key);
      if (!key) { if (o.onLight) o.onLight(null); return; }
      var add = function (x) { if (x) x.classList.add('is-lit'); }, recs = [];
      var kind = key.split(':')[0], id = key.slice(kind.length + 1);
      if (kind === 'rec') {
        recs = [id];
        $$('.s-fm-sec', board).forEach(function (s) { var n = byId[s.closest('[data-node]').dataset.node], d = n.secs.filter(function (x) { return x.id === s.dataset.sec; })[0]; if (d && d.uses.indexOf(id) >= 0 && s.dataset.state !== 'off') { add(s); add(s.closest('.s-fm-node')); } });
        (D.notes || []).forEach(function (x) { if (x.uses.indexOf(id) >= 0) add(el('note:' + x.id)); });
        D.nodes.forEach(function (n) { var e = el(n.id); if (e && !$('.s-fm-sec', e) && usesOf(n).indexOf(id) >= 0) add(e); });   // a node whose slot has other content (Build's miniature): lit by what its sections use
      } else if (kind === 'node') { add(el(id)); $$('.s-fm-sec', el(id)).forEach(add); recs = byId[id] ? usesOf(byId[id]) : []; }
      else if (kind === 'sec') {
        var p = id.split('/'), n = byId[p[0]], d = n && n.secs.filter(function (x) { return x.id === p[1]; })[0];
        add(el(p[0])); add($('[data-sec="' + p[1] + '"]', el(p[0]))); recs = d ? d.uses : [];
      } else if (kind === 'note') { add(el(key)); recs = noteById[id] ? noteById[id].uses : []; }
      recs.forEach(function (r) { add(el('rec:' + r)); });
      if (o.onLight) o.onLight(key);
    }

    /* ---------------- geometry ---------------- */
    function box4(e, x, y, w, h) { e.style.left = Math.round(x) + 'px'; e.style.top = Math.round(y) + 'px'; if (w != null) e.style.width = Math.round(w) + 'px'; if (h != null) e.style.height = Math.round(h) + 'px'; }
    function xy(p) { return orient === 'v' ? [p[1], p[0]] : p; }
    function ab(r) { return orient === 'v' ? { u0: r.y, u1: r.y + r.h, v0: r.x, v1: r.x + r.w, uc: r.y + r.h / 2, vc: r.x + r.w / 2 } : { u0: r.x, u1: r.x + r.w, v0: r.y, v1: r.y + r.h, uc: r.x + r.w / 2, vc: r.y + r.h / 2 }; }
    function size(e) { return orient === 'v' ? { u: e.offsetHeight, v: e.offsetWidth } : { u: e.offsetWidth, v: e.offsetHeight }; }
    function moveTo(e, u, v) { var p = xy([u, v]); box4(e, p[0], p[1]); }
    function pt(p) { return Math.round(p[0] * 2) / 2 + ' ' + Math.round(p[1] * 2) / 2; }
    function route(pts, head) {   // an axis-aligned path with rounded elbows; head: a small arrowhead at the end (interview-v2)
      var c = pts[pts.length - 1], b = pts[pts.length - 2], dx = Math.sign(c[0] - b[0]), dy = Math.sign(c[1] - b[1]), AL = head ? 6 : 0, AW = 3.5;
      var end = [c[0] - dx * AL, c[1] - dy * AL], d = 'M' + pt(pts[0]);
      var dist = function (p, q) { return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); };
      for (var i = 1; i < pts.length - 1; i++) {
        var a = pts[i - 1], m = pts[i], n = i === pts.length - 2 ? end : pts[i + 1], r = Math.min(R8, dist(a, m) / 2, dist(m, n) / 2);
        var to = function (from, toward) { var l = dist(from, toward) || 1; return [from[0] + (toward[0] - from[0]) / l * r, from[1] + (toward[1] - from[1]) / l * r]; };
        d += ' L' + pt(to(m, a)) + ' Q' + pt(m) + ' ' + pt(to(m, n));
      }
      d += ' L' + pt(end);
      return [d, head ? 'M' + pt(c) + ' L' + pt([end[0] - dy * AW, end[1] + dx * AW]) + ' L' + pt([end[0] + dy * AW, end[1] - dx * AW]) + ' Z' : ''];
    }
    function names(maxW) {   // lane names wrap within their lane; the tallest sets the head row
      var h = 0;
      $$('.s-fm-lane__name', board).forEach(function (n) { n.style.maxWidth = Math.round(maxW) + 'px'; h = Math.max(h, n.offsetHeight); });
      return h;
    }
    function fit(aw, ah, nl, nc, gate, vert) {   // the grid for one orientation: { z, lw, lh, NW, NH, G, ... }
      var g = { vert: vert }, P = K.pad;
      if (vert) {
        g.HH = names(Math.max(K.NWmin, (aw - 2 * P) / nl - 2 * K.inset)) + 8;
        g.top = P + g.HH + (gate ? K.GH : 0);
        var wMin = 2 * P + nl * (K.NWmin + 2 * K.inset), hMin = g.top + K.G + nc * K.NHmin + (nc - 1) * K.G + P;
        g.z = Math.min(1, aw / wMin, ah / hMin); if (g.z < 0.85) g.z = 1;
        g.lw = Math.max(aw / g.z, wMin); g.lh = Math.max(ah / g.z, hMin);
        g.CW = (g.lw - 2 * P) / nl; g.NW = Math.min(K.NWmax, g.CW - 2 * K.inset);
        var avail = g.lh - g.top - P - nc * K.G;
        g.NH = Math.min(K.NHmax, avail / nc); g.G = Math.min(K.Gmax, K.G + (avail - nc * g.NH) / nc);
        g.y0 = g.top + g.G + Math.max(0, (g.lh - g.top - P - nc * (g.NH + g.G)) / 2);
      } else {
        g.L = K.L; names(K.L - 16); g.HH = 0;
        var wMin2 = 2 * P + g.L + (gate ? K.GW + K.G : 0) + nc * K.NWmin + (nc - 1) * K.G, hMin2 = 2 * P + nl * (K.G + K.NHmin);
        g.z = Math.min(1, aw / wMin2, ah / hMin2); if (g.z < 0.85) g.z = 1;
        g.lw = Math.max(aw / g.z, wMin2); g.lh = Math.max(ah / g.z, hMin2);
        g.LB = (g.lh - 2 * P) / nl; g.NH = Math.min(K.NHmax, g.LB - K.G - 4); g.G = K.G;
        g.x0 = P + g.L + (gate ? K.GW + K.G : 0);
        var wav = g.lw - g.x0 - P; g.NW = Math.min(K.NWmax, (wav - (nc - 1) * K.G) / nc); g.G2 = Math.min(K.Gmax * 2, (wav - nc * g.NW) / Math.max(1, nc - 1));
      }
      g.score = g.z * Math.min(g.NW / 176, g.NH / 128, 1.2);
      return g;
    }
    function layoutTree(aw, ah) {   // a website: the home page on top, its pages in a row under it, what it collects in a band below (upright only)
      orient = 'v'; board.dataset.orient = 'v';
      var P = K.pad, kids = D.nodes.filter(function (n) { return n.depth === 1; }), nk = kids.length, recs = D.records || [], RH = recs.length ? 112 : 0;
      var NW = Math.max(K.NWmin, Math.min(260, (aw - 2 * P - 16 - (nk - 1) * K.G) / nk));
      var GS = Math.max(16, Math.min(K.G, (aw - 2 * P - 16 - nk * NW) / Math.max(1, nk - 1)));   // siblings close up before the map pans
      var HH = 24, avail = ah - 2 * P - (RH ? HH + RH + K.G : 0) - 2 * K.G;
      var NH = Math.max(K.NHmin, Math.min(232, avail / 2)), G = K.G;
      var lw = Math.max(aw, 2 * P + 16 + nk * NW + (nk - 1) * GS), lh = Math.max(ah, 2 * P + 2 * NH + 2 * G + (RH ? HH + RH + G : 0));
      z = 1; root.toggleAttribute('data-pan', lw > aw + 1 || lh > ah + 1);
      board.style.width = lw + 'px'; board.style.height = lh + 'px'; board.style.transform = 'none';
      board.dataset.density = NW >= K.NWfull && NH >= K.NHfull ? 'full' : 'lite';
      if (NW < 132) board.dataset.narrow = '2'; else if (NW < 160) board.dataset.narrow = '1'; else board.removeAttribute('data-narrow');
      var used = 2 * NH + 2 * G + (RH ? HH + RH + G : 0), y0 = P + G + Math.max(0, (lh - 2 * P - used) / 2), rowW = nk * NW + (nk - 1) * GS, x0 = (lw - rowW) / 2;
      D.nodes.forEach(function (n) {
        var e = el(n.id), c = n.depth === 0 ? { x: (lw - NW) / 2, y: y0, w: NW, h: NH } : { x: x0 + n.idx * (NW + GS), y: y0 + NH + G, w: NW, h: NH };
        if (e) { box4(e, c.x, c.y, c.w, c.h); R[n.id] = ab(c); }
      });
      var ry = y0 + 2 * NH + G + G, rw = Math.min(Math.max(NW, 140), 232), rx = (lw - (recs.length * rw + (recs.length - 1) * GS)) / 2;
      $$('.s-fm-lane--keeps', board).forEach(function (e) { box4(e, P, ry, lw - 2 * P, RH + HH); e.firstChild.style.left = (rx - P) + 'px'; e.firstChild.style.top = '6px'; });
      recs.forEach(function (r, i) { var e = el('rec:' + r.id), c = { x: rx + i * (rw + GS), y: ry + HH, w: rw, h: RH }; if (e) { box4(e, c.x, c.y, c.w, c.h); R['rec:' + r.id] = ab(c); } });
      fitRows();
      (D.edges || []).forEach(function (e) {   // home to each page: down, along a bus, down into its top
        var A = R[e.a], B = R[e.b], gEl = $('[data-edge="' + e.id + '"]', board); if (!A || !B || !gEl) return;
        var mid = (A.u1 + B.u0) / 2, pts = Math.abs(A.vc - B.vc) < 1 ? [[A.u1, A.vc], [B.u0 - 3, B.vc]] : [[A.u1, A.vc], [mid, A.vc], [mid, B.vc], [B.u0 - 3, B.vc]];
        var r = route(pts.map(xy), true); gEl.children[0].setAttribute('d', r[0]); gEl.children[1].setAttribute('d', r[1]);
      });
      svg = $('.s-fm-edges', board); svg.setAttribute('width', lw); svg.setAttribute('height', lh);
    }
    function layout() {
      var aw = root.clientWidth, ah = root.clientHeight;
      if (!aw || !ah || !board.firstChild) return;
      if (D.layout === 'tree') return layoutTree(aw, ah);
      var nl = D.lanes.length + (D.records && D.records.length ? 1 : 0), nc = D.cols, gate = !!D.gate;   // the plan's grid, in every stage
      var gv = fit(aw, ah, nl, nc, gate, true), gh = fit(aw, ah, nl, nc, gate, false);
      var g = gh.score > gv.score * 1.15 ? gh : gv;   // upright unless lanes fit clearly better
      orient = g.vert ? 'v' : 'h'; if (g.vert) names(g.CW - 2 * K.inset); else names(K.L - 16);
      z = g.z; board.dataset.orient = orient;
      board.dataset.density = g.NW >= K.NWfull && g.NH >= K.NHfull ? 'full' : 'lite';
      if (g.NW < 132) board.dataset.narrow = '2'; else if (g.NW < 160) board.dataset.narrow = '1'; else board.removeAttribute('data-narrow');
      root.toggleAttribute('data-pan', g.lw * z > aw + 1 || g.lh * z > ah + 1);
      board.style.width = g.lw + 'px'; board.style.height = g.lh + 'px'; board.style.transform = z === 1 ? 'none' : 'scale(' + z + ')';
      var P = K.pad, brief = M.stage === 'brief', cell = {}, laneBox = [];
      /* lanes and their names (the records lane is kept free in the brief stage, so nothing moves when it arrives) */
      for (var li = 0; li < nl; li++) laneBox[li] = g.vert ? { x: P + li * g.CW, w: g.CW } : { y: P + li * g.LB, h: g.LB };
      $$('.s-fm-lane', board).forEach(function (e, i) {
        var nm = e.firstChild, lb = laneBox[i];
        if (g.vert) { box4(e, lb.x, P, g.CW, g.lh - 2 * P); nm.style.left = ((g.CW - g.NW) / 2) + 'px'; nm.style.top = '0px'; }
        else { box4(e, P, lb.y, g.lw - 2 * P, g.LB); nm.style.left = '0px'; nm.style.top = (K.G + g.NH / 2) + 'px'; }
      });
      /* cells: the plan's rectangle for every node and record; brief nodes are the top strip of theirs */
      var at = function (lane, col) {
        if (g.vert) { var lb = laneBox[lane]; return { x: lb.x + (g.CW - g.NW) / 2, y: g.y0 + col * (g.NH + g.G), w: g.NW, h: g.NH }; }
        var lb2 = laneBox[lane]; return { x: g.x0 + col * (g.NW + g.G2), y: lb2.y + K.G, w: g.NW, h: g.NH };
      };
      D.nodes.forEach(function (n) {
        if (n.gate) {
          var a = laneBox[D.gate.from], b = laneBox[D.gate.to];
          cell[n.id] = g.vert ? { x: a.x + K.inset, y: P + g.HH, w: b.x + g.CW - K.inset - a.x - K.inset, h: K.GH - 8 } : { x: P + g.L, y: a.y + K.G, w: K.GW, h: b.y + K.G + g.NH - a.y - K.G };
        } else cell[n.id] = at(n.lane, n.col);
      });
      (D.records || []).forEach(function (r) { cell['rec:' + r.id] = at(D.lanes.length, r.col); });
      Object.keys(cell).forEach(function (id) {
        var e = el(id), c = cell[id]; if (!e) { R[id] = null; return; }
        if (brief && !/^rec:/.test(id)) c = { x: c.x, y: c.y, w: c.w, h: K.BH };
        box4(e, c.x, c.y, c.w, c.h); R[id] = ab(c);
      });
      fitRows();
      /* the notes the interview decided: the rule on the check-in line, below Today's middle; the badge in the physio lane, level with Appointments */
      var off = function (r) { return Math.min(20, (r.u1 - r.u0) / 2 - 8); };
      (D.notes || []).forEach(function (x) {
        var ne = el('note:' + x.id), an = R[x.anchor]; if (!ne || !an) return;
        if (g.vert) ne.style.maxWidth = Math.round(g.CW - 2 * K.inset) + 'px'; else ne.style.maxWidth = Math.round(g.NW) + 'px';
        var s = size(ne);
        if (x.kind === 'rule') { var src = R[edgeOf(x.on).a], u = an.uc + Math.max(36, (an.u1 - an.uc) * 0.55); moveTo(ne, u, src.vc - s.v / 2); R['note:' + x.id] = { u0: u, u1: u + s.u, v0: src.vc - s.v / 2, v1: src.vc + s.v / 2, uc: u + s.u / 2, vc: src.vc, on: src }; }
        else { var lv = g.vert ? laneBox[x.lane].x + g.CW / 2 : laneBox[x.lane].y + K.G + g.NH / 2, uu = an.u0 + (brief ? 0 : 4); moveTo(ne, uu, lv - s.v / 2); R['note:' + x.id] = { u0: uu, u1: uu + s.u, v0: lv - s.v / 2, v1: lv + s.v / 2, uc: uu + s.u / 2, vc: lv }; }
      });
      /* edges */
      (D.edges || []).forEach(function (e) {
        var A = R[e.a], B = R[e.b], gEl = $('[data-edge="' + e.id + '"]', board); if (!gEl) return;
        if (!A || !B) { gEl.style.display = 'none'; return; } gEl.style.display = '';
        var pts, head = e.kind !== 'soft' && e.kind !== 'dot';
        var near = function (Q, fromV) { return fromV < Q.vc ? Q.v0 - 3 : Q.v1 + 3; };
        if (e.path === 'end-side') pts = [[A.u1 + 3, A.vc], [B.uc, A.vc], [B.uc, near(B, A.vc)]];
        else if (e.path === 'side-start') { var o1 = (e.off || 0) * off(A); pts = [[A.uc + o1, near(A, B.vc)], [A.uc + o1, B.vc], [B.u0 - 3, B.vc]]; }
        else if (e.path === 'u') pts = [[A.u1, A.vc], [B.u0, B.vc]];
        else if (e.path === 'v') { var o2 = (e.off || 0) * off(B), left = B.vc < A.vc; pts = [[B.uc + o2, left ? A.v0 : A.v1], [B.uc + o2, left ? B.v1 : B.v0]]; }
        else if (e.path === 'note') {
          if (B.on) { pts = [[A.uc - R8, B.vc], [B.u0 - 3, B.vc]]; head = true; }   // the rule: on along the line it hangs from
          else { var cu = Math.min(A.u0 + 14, B.uc); pts = [[cu, A.vc < B.vc ? A.v1 : A.v0], [cu, B.vc < A.vc ? B.v1 : B.v0]]; }
        }
        var r = route(pts.map(xy), head); gEl.children[0].setAttribute('d', r[0]); gEl.children[1].setAttribute('d', r[1]);
        gEl._pts = pts;
      });
      /* verbs ride the middle of their segment, cutting the line */
      (D.verbs || []).forEach(function (v) {
        var ve = $('[data-verb="' + v.id + '"]', board), ed = edgeOf(v.edge), pts = $('[data-edge="' + v.edge + '"]', board)._pts; if (!ve || !pts) return;
        var a = pts[v.seg], b = pts[v.seg + 1], s = size(ve), last = v.seg + 1 === pts.length - 1;
        var t0 = v.seg === 0 ? 0 : R8, t1 = last ? 9 : R8, mid;
        if (Math.abs(a[0] - b[0]) > Math.abs(a[1] - b[1])) { var dir = Math.sign(b[0] - a[0]); mid = [(a[0] + dir * t0 + b[0] - dir * t1) / 2, a[1]]; }
        else { var dv = Math.sign(b[1] - a[1]); mid = [a[0], (a[1] + dv * t0 + b[1] - dv * t1) / 2]; }
        if (last && ed.path === 'side-start') {   // entering a node's top: keep 44px of air above it for Cinder, so the verb rides higher when the run is short
          var lo = a[0] + R8 + s.u / 2; mid[0] = Math.max(lo, Math.min(mid[0], b[0] - 44 - s.u / 2));
        }
        moveTo(ve, mid[0] - s.u / 2, mid[1] - s.v / 2);
      });
      svg = $('.s-fm-edges', board); svg.setAttribute('width', g.lw); svg.setAttribute('height', g.lh);
      if (api) api.grid = g;
    }
    function edgeOf(id) { return (D.edges || []).filter(function (e) { return e.id === id; })[0]; }
    function fitRows() {   // a record shows the rows that fit: never a cut row
      $$('.s-fm-rec', board).forEach(function (r) {
        var rows = $('.s-fm-rec__rows', r); if (!rows) return;
        var h = r.clientHeight - rows.offsetTop - 8, each = tech() ? 20 : 24, n = Math.max(0, Math.floor((h + 2) / each));
        $$(':scope > *', rows).forEach(function (x, i) { x.toggleAttribute('data-hide', i >= n); });
      });
    }

    /* ---------------- events ---------------- */
    function keyOf(t) { var k = t && t.closest && t.closest('[data-key]'); return k && board.contains(k) && !k.closest('[data-state="off"]') ? k.dataset.key : null; }
    var unlitT = 0;   // passing over the ground between pieces keeps the lighting a beat, so it never flickers
    root.addEventListener('pointerover', function (e) { var k = keyOf(e.target); clearTimeout(unlitT); if (k && k !== M.lit) light(k); else if (!k && M.lit) unlitT = setTimeout(function () { light(null); }, 140); });
    root.addEventListener('pointerleave', function () { light(null); });
    root.addEventListener('focusin', function (e) { light(keyOf(e.target)); });
    root.addEventListener('focusout', function (e) { if (!root.contains(e.relatedTarget)) light(null); });
    root.addEventListener('click', function (e) { var t = e.target.closest('[data-key]'); if (!t || !board.contains(t) || !o.onPick) return; var k = t.closest('.s-fm-piece'); if (k) o.onPick(k.dataset.key, k); });
    document.addEventListener('shell:view', function () { render(); layout(); });
    if ('ResizeObserver' in window) new ResizeObserver(function () { layout(); }).observe(root);
    if (document.fonts) document.fonts.ready.then(function () { layout(); });

    /* ---------------- mount ---------------- */
    root.classList.add('s-fm');
    root.innerHTML = '<div class="s-fm-board"></div>';
    board = root.firstChild;
    render(); layout();

    api = {
      root: root, board: board, data: D,
      setStage: function (s) { M.stage = s; render(); layout(); },
      stage: function () { return M.stage; },
      state: state, fill: fill, hot: hot, wear: wear, setLook: setLook, light: light, layout: layout,
      redraw: function () { render(); layout(); },   // after a change to the data (a section, a row, a column): the same states, redrawn
      slot: function (id) { var e = el(id); return e && $('.s-fm-node__slot', e); },
      node: function (id) { return el(id); }, record: function (id) { return el('rec:' + id); }, edge: function (id) { return $('[data-edge="' + id + '"]', board); },
      orient: function () { return orient; },
      states: function () { return JSON.parse(JSON.stringify(M.st)); },
      ids: function () { return ids.slice(); },
      fade: function (fn) {   // a state swap in place: a 2px-blur crossfade around fn
        if (RM) { fn(); return Promise.resolve(); }
        return board.animate({ opacity: [1, 0], filter: ['blur(0)', 'blur(2px)'] }, { duration: 140, easing: 'ease', fill: 'forwards' }).finished.then(function () {
          fn(); return board.animate({ opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 220, easing: 'ease', fill: 'forwards' }).finished;
        });
      },
    };
    return api;
  }

  window.FlowMap = { mount: mount, HARBOUR: HARBOUR };
})();
