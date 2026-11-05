/* Studio screens: the interview, v2 (interview-v2.html). A's brief grows on the left of the panel, one sentence per answer;
   the flow map on the right draws how Harbour Clinics will flow: a lane per role, the screens as nodes, the main journey as edges,
   rules as labels on branches. Hovering or focusing an answer previews its effect on the map as a ghost; choosing it fires the
   piece (ember edge, then a slow cool) while the brief gets its sentence. Hovering a node lights its sentence, and the reverse.
   From a ~1280px window the brief and the map sit side by side; below it the panel shows one at a time (Brief · Map). On phones
   the map turns: roles become columns and the journey flows down. One live Cinder hops onto whatever is being written, then waits
   by the next question's piece on the map; it goes home when the person types, or when the brief is ready.
   The brief is written in place (Kiln.write): click into any sentence and type, ↵ for a new one, @ to name a person,
   page or record. Leaving a changed sentence hands it to Studio: it links the words it knows, updates the map, and when the words
   clash with the brief or name something new it leaves a note; "Ask me about it" queues a question in the conversation.
   interview-v2.html#ready replays the last three answers without motion.
   Load after kiln/bundle.js and shell.js. */
(function () {
  'use strict';
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EASE = 'cubic-bezier(.23,1,.32,1)';
  var SPLIT_AT = 820;           // below this panel width (a ~1280px window) the first visit opens with the map folded
  var instant = false;          // true while #ready replays the answers: no waits, no motion, no Cinder trips
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var wait = function (ms) { return instant ? null : sleep(ms); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cap = function (s) { s = s.trim().replace(/[.!]+$/, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  var tech = function () { return document.documentElement.dataset.view === 'technical'; };
  function node(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function shown(el) { return !!el && el.getClientRects().length > 0; }

  /* ---------------- motion ---------------- */
  function fresh(el) { if (instant) return; el.classList.add('is-fresh'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('is-fresh'); }); }); }
  function enter(el) { if (instant) return; el.classList.add('is-entering'); el.addEventListener('animationend', function () { el.classList.remove('is-entering'); }, { once: true }); }
  function rise(el, o) {
    o = o || {}; if (instant) return null;
    var k = RM ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(4px)', 'none'] };
    return el.animate(k, { duration: o.d || 200, delay: o.delay || 0, easing: EASE, fill: 'backwards' }).finished;
  }
  function leave(el) {
    if (instant) return null;
    var k = RM ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ['none', 'translateY(-4px)'] };
    return el.animate(k, { duration: 180, easing: EASE, fill: 'forwards' }).finished;
  }
  function blurIn(el) { if (!instant && el.animate) el.animate(RM ? { opacity: [0, 1] } : { opacity: [0, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' }); }

  /* ---------------- Harbour Clinics: what has been decided so far ---------------- */
  var GROUPS = [['people', 'People and records'], ['how', 'How it works'], ['screens', 'Screens'], ['messages', 'Messages'], ['look', 'Look']];
  var LINES = [   // [id, group, sentence, Technical: [key, detail] pairs]
    ['roles', 'people', 'The [[front desk|role:desk]], [[physios|role:physio]] and the [[operations manager|role:manager]] use it. [[Patients|role:patient]] book online.', [['roles', 'frontDesk · physio · manager · patient (public)']]],
    ['keeps', 'people', 'It keeps [[patients|rec:patient]], [[appointments|rec:appt]], [[clinics|rec:clinic]] and [[invoices|rec:invoice]].', [
      ['patients', 'name, email, phone, date_of_birth, notes, clinic_id → clinics'],
      ['appointments', 'patient_id → patients, clinic_id → clinics, physio, starts_at, status'],
      ['clinics', 'name, address, phone, opens_at, closes_at'],
      ['invoices', 'appointment_id → appointments, amount, paid_by, status']]],
    ['appt', 'how', 'An [[appointment|rec:appt]] is booked, checked in, then seen. It can be cancelled or missed.', [['status', 'BOOKED → CHECKED_IN → SEEN · CANCELLED · MISSED']]],
    ['twice', 'how', 'A [[physio|role:physio]] is never booked twice at once.', [['validation', 'unique (physio, starts_at)']]],
    ['24h', 'how', '[[Patients|role:patient]] can move or cancel up to 24 hours before.', [['permission', 'patient: move, cancel while starts_at − now ≥ 24h']]],
    ['today', 'screens', 'The [[front desk|role:desk]] starts on [[Today|page:today]]: the day’s appointments, by clinic.', [['/today', 'dashboard · frontDesk']]],
    ['look', 'look', 'Clinical but warm: white space, a soft teal accent and large touch targets.', [['colours', '#F6F8F7 · #14211F · #1F7A6D'], ['type', 'Fraunces, Inter']]],
  ];
  var THINGS = [   // what the brief can name with @ (Kiln.write): the people, pages and records planned so far
    { ref: 'role:patient', name: 'Patient', kind: 'person', icon: 'user', tech: 'role · patient', words: ['patient', 'patients'] },
    { ref: 'role:desk', name: 'Front desk', kind: 'person', icon: 'user', tech: 'role · frontDesk', words: ['front desk'] },
    { ref: 'role:physio', name: 'Physio', kind: 'person', icon: 'user', tech: 'role · physio', words: ['physio', 'physios', 'physiotherapist', 'physiotherapists'] },
    { ref: 'role:manager', name: 'Operations manager', kind: 'person', icon: 'user', tech: 'role · manager', words: ['operations manager', 'ops manager'] },
    { ref: 'page:today', name: 'Today', kind: 'page', icon: 'squares-four', tech: '/today' },
    { ref: 'page:myday', name: 'My day', kind: 'page', icon: 'list-numbers', tech: '/my-day' },
    { ref: 'page:appts', name: 'Appointments', kind: 'page', icon: 'calendar-blank', tech: '/appointments' },
    { ref: 'page:patients', name: 'Patients', kind: 'page', icon: 'identification-card', tech: '/patients' },
    { ref: 'page:clinics', name: 'Clinics', kind: 'page', icon: 'buildings', tech: '/clinics' },
    { ref: 'page:invoices', name: 'Invoices', kind: 'page', icon: 'receipt', tech: '/invoices' },
    { ref: 'page:book', name: 'Book online', kind: 'page', icon: 'globe', tech: '/book' },
    { ref: 'page:signin', name: 'Sign in', kind: 'page', icon: 'lock-simple', tech: '/sign-in' },
    { ref: 'rec:patient', name: 'Patient record', kind: 'record', icon: 'table', tech: 'Patient', words: [] },
    { ref: 'rec:appt', name: 'Appointment', kind: 'record', icon: 'table', tech: 'Appointment', words: ['appointment', 'appointments'] },
    { ref: 'rec:clinic', name: 'Clinic', kind: 'record', icon: 'table', tech: 'Clinic', words: ['clinic', 'clinics'] },
    { ref: 'rec:invoice', name: 'Invoice', kind: 'record', icon: 'table', tech: 'Invoice', words: ['invoice', 'invoices'] },
  ];
  var REACH = {   // what each thing lights on the map: a role's lane and its screens, a page's screen, the screens that show a record
    'role:patient': ['lane:0', 'book'], 'role:desk': ['lane:1', 'appts', 'today', 'patients', 'invoices'], 'role:physio': ['lane:2', 'myday'], 'role:manager': ['lane:3', 'clinics'],
    'page:today': ['today'], 'page:myday': ['myday'], 'page:appts': ['appts'], 'page:patients': ['patients'], 'page:clinics': ['clinics'], 'page:invoices': ['invoices'], 'page:book': ['book'],
    'rec:patient': ['patients'], 'rec:appt': ['appts', 'today'], 'rec:clinic': ['clinics'], 'rec:invoice': ['invoices'],
  };
  var FIRST = 'Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.';
  var PAST = [   // the answers so far: [question, answer, the sentence it wrote]
    ['What does it need to keep track of?', 'Patients, appointments, clinics and invoices', 'keeps'],
    ['How does an appointment go from booked to done?', 'Booked, checked in, seen. Or cancelled or missed', 'appt'],
    ['What must never happen?', 'A physio booked twice at once', 'twice'],
    ['Can patients change their own bookings?', 'Up to 24 hours before', '24h'],
    ['What should the front desk see first?', 'Today’s appointments, by clinic', 'today'],
    ['What should Harbour Clinics feel like?', 'Clinical but warm', 'look'],
  ];

  /* ---------------- the questions left: each answer writes one sentence and one piece of the map ---------------- */
  var short = function (v) { v = v.trim().replace(/[.!]+$/, ''); return v.length > 28 ? v.slice(0, 27).trim() + '…' : v; };
  var REBOOK = { s: 'A missed [[appointment|rec:appt]] texts the [[patient|role:patient]] open times that week.', tech: [['automation', 'on mark_missed: sms patient, open slots ≤ 7 days']], rule: ['Missed → text open times', 'mark_missed → sms slots'] };
  var MYDAY = { s: '[[Physios|role:physio]] start on [[My day|page:myday]]: today’s patients, in order.', tech: [['/my-day', 'list · physio']], sub: 'sees patients', icon: 'list-numbers' };
  var TEXT = { s: '[[Patients|role:patient]] get a text when an [[appointment|rec:appt]] is booked, moved or cancelled.', tech: [['automation', 'appointments booked, moved, cancelled → sms patient']], badges: ['text'] };
  var mix = function (a, b) { return Object.assign({}, a, b); };
  var Q = {
    missed: { group: 'how', title: 'When a patient misses an appointment, what should happen?', opts: [
      { t: 'Charge a £20 fee', s: 'A missed [[appointment|rec:appt]] adds £20 to the next [[invoice|rec:invoice]].', tech: [['computation', 'on mark_missed: invoices.amount + 20.00']], say: 'The fee goes on their next invoice.', rule: ['Missed → £20 fee', 'mark_missed → +£20'], fee: true },
      mix(REBOOK, { t: 'Ask them to rebook', say: 'They’ll get open times that week.' }),
      { t: 'Flag them after two', s: 'Two missed [[appointments|rec:appt]] in a row flag the [[patient|role:patient]].', tech: [['validation', 'patients.flagged after 2 misses in a row']], say: 'The front desk will see the flag.', rule: ['Missed twice → flag', '2 × mark_missed → flag'] },
      mix(REBOOK, { t: 'Decide for me', say: 'Most clinics ask them to rebook first.' })],
      own: function (v) { return { t: cap(v), s: 'When a patient misses an appointment: ' + v.trim().replace(/[.!]+$/, '') + '.', tech: [['rule', 'on mark_missed']], say: 'I wrote that in, in your words.', rule: ['Missed → ' + short(v), 'mark_missed → rule'] }; } },
    physio: { group: 'screens', title: 'What should a physio see first each morning?', opts: [
      mix(MYDAY, { t: 'Today’s patients, in order', say: 'With notes from their last visit.' }),
      { t: 'Their week', s: '[[Physios|role:physio]] start on [[My day|page:myday]]: a calendar of their week.', tech: [['/my-day', 'calendar · physio']], say: 'Every appointment, Monday to Saturday.', sub: 'sees the week', icon: 'calendar-blank' },
      { t: 'Notes still to write', s: '[[Physios|role:physio]] start on [[My day|page:myday]]: the notes they still have to write.', tech: [['/my-day', 'list · physio']], say: 'Unwritten notes go to the top.', sub: 'writes notes', icon: 'note-pencil' },
      mix(MYDAY, { t: 'Decide for me', say: 'Most physios start from today’s list.' })],
      own: function (v) { return { t: cap(v), s: 'A physio’s first screen: ' + v.trim().replace(/[.!]+$/, '') + '.', tech: [['/my-day', 'list · physio']], say: 'I wrote that in, in your words.', sub: short(v), icon: 'list-numbers' }; } },
    notify: { group: 'messages', title: 'Who should hear when an appointment changes?', opts: [
      mix(TEXT, { t: 'The patient, by text' }),
      { t: 'The patient, by email', s: '[[Patients|role:patient]] get an email when an [[appointment|rec:appt]] is booked, moved or cancelled.', tech: [['automation', 'appointments booked, moved, cancelled → email patient']], badges: ['email'] },
      { t: 'The patient and the physio', s: '[[Patients|role:patient]] get a text, and [[physios|role:physio]] see it in the app, when an [[appointment|rec:appt]] changes.', tech: [['automation', 'appointments changed → sms patient, notify physio']], badges: ['text', 'app'] },
      mix(TEXT, { t: 'Decide for me' })],
      own: function (v) { return { t: cap(v), s: 'When an appointment changes: ' + v.trim().replace(/[.!]+$/, '') + '.', tech: [['automation', 'on appointments changed']], badges: ['own'] }; } },
  };
  var ORDER = ['missed', 'physio', 'notify'];

  /* ---------------- the flow map: lanes, screens, the journey, and the pieces the questions decide ---------------- */
  var LANES = ['Patient', 'Front desk', 'Physio', 'Operations manager'];
  var NODES = {   // id: [lane, column, name, icon, route, what happens there, the sentences it shows]
    book: [0, 0, 'Book online', 'globe', '/book', 'picks a time', 'roles 24h'],
    appts: [1, 0, 'Appointments', 'calendar-blank', '/appointments', 'moves bookings', 'keeps twice'],
    today: [1, 1, 'Today', 'squares-four', '/today', 'checks people in', 'today'],
    patients: [1, 2, 'Patients', 'identification-card', '/patients', 'keeps records', 'keeps'],
    invoices: [1, 3, 'Invoices', 'receipt', '/invoices', 'takes payment', 'keeps'],
    myday: [2, 2, 'My day', 'list-numbers', '/my-day', 'sees patients', 'physio'],
    clinics: [3, 1, 'Clinics', 'buildings', '/clinics', 'watches all six', 'keeps'],
  };
  var VERBS = { books: ['books', 'book'], arrives: ['arrives', 'check_in'], seen: ['is seen', 'complete'], pays: ['pays', 'pay'] };   // the main journey, in small verbs
  var ASKS = { missed: 'If they miss it?', physio: 'Their first screen?', notify: 'Who hears about changes?' };   // what each pending piece is asking
  var BADGE = { text: ['chat-circle', 'Patient', 'sms patient', 'The patient, by text'], email: ['envelope-simple', 'Patient', 'email patient', 'The patient, by email'],
    app: ['bell-simple', 'Physio', 'notify physio', 'The physio, in the app'], own: ['chat-circle', 'In your words', 'notify', 'In your words'] };
  var KH = { pad: 8, padMax: 24, L: 72, Lmax: 136, W: 130, NH: 44, G: 20, Gmax: 56, LB: 80, LBmax: 88 };   // lanes as rows (wide areas): board pixels; spare width goes to the role column, the margins, then the gaps
  var KVF = { pad: 12, W: 130, NH: 44, CW: 138, HH: 40, G: 36, Gmax: 104 };                                // tall areas: roles as columns, the journey flowing down
  var KC = { pad: 8, W: 96, NH: 32, CW: 102, HH: 56, G: 44, Gmax: 120 };                                   // phones: the same, with the name only
  var R8 = 8;                                                                                            // elbow radius
  var M = { missed: null, physio: null, notify: null };     // what has been chosen
  var heat = {};                                             // the pieces being made right now
  var P = null, pkey = '';                                   // the answer being previewed: { q, o }

  /* ---------------- Kiln markup ---------------- */
  var T = {
    piece: function (id, text, tech, o) {   // a BriefPiece: the sentence itself is where you write (Kiln.write); no editor, no Save
      o = o || {}; var tag = o.single ? 'span' : 'p';
      return '<div class="k-briefpiece' + (o.cls ? ' ' + o.cls : '') + '" data-state="written"' + (id ? ' data-line="' + id + '"' : '') + '>' +
        '<' + tag + ' class="k-briefpiece__text" contenteditable="true" spellcheck="true" role="textbox" aria-label="' + esc(o.label || 'Sentence') + '"' +
        (o.single ? ' data-single' : ' aria-multiline="true" data-placeholder="Write a detail, or @ to mention"') + '>' + Kiln.write.render(text) + '</' + tag + '>' + T.tech(tech) + '</div>';
    },
    tech: function (tech) { return tech ? '<span class="s-iv2-tech" contenteditable="false">' + tech.map(function (t) { return '<span>' + esc(t[0]) + '</span><span data-trunc>' + esc(t[1]) + '</span>'; }).join('') + '</span>' : ''; },
    group: function (key) {
      return '<section class="s-iv2-group" data-group="' + key + '"><h3 class="s-iv2-h"><span>' + title(key) + '</span><span class="k-live" aria-hidden="true"></span></h3>' +
        '<div class="s-iv2-lines" data-brief-lines></div><button type="button" class="k-briefadd">' + I('plus', 'k-i--sm') + '<span>Add a detail</span></button></section>';
    },
    note: function (kind, text, qid, name) {   // a LintNote under a sentence: what Studio noticed, and "Ask me about it"
      return '<div class="k-lintnote k-lintnote--advisory' + (kind === 'new' ? ' k-lintnote--new' : '') + '" role="note" data-kind="' + kind + '" data-q="' + qid + '"' + (name ? ' data-name="' + esc(name) + '"' : '') + ' contenteditable="false">' +
        I(kind === 'new' ? 'plus' : 'warning') + '<div class="k-lintnote__text"><span class="k-sr">Advice: </span>' + text + '</div>' +
        '<button type="button" class="k-iconbtn k-iconbtn--xs k-lintnote__act" aria-label="Ask me about it" data-tip="Ask me about it">' + I('chat-circle') + '</button></div>';
    },
    answered: function (q, a, line) {
      return '<button class="k-answered" data-shows="' + line + '">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + esc(q) + '</span><span class="k-answered__a">' + esc(a) + '</span></span></button>';
    },
    kbd: function (keys, what) { return keys.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join(keys[0] === '1' ? '–' : '') + '<span>' + what + '</span>'; },
    plan: function () { return '<button class="k-btn k-btn--primary" data-plan><span class="k-btn__label">Plan it <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span><span class="k-spinner"></span></button>'; },
    nodeIn: function (icon, name, sub) {
      return '<span class="s-iv2-glow" aria-hidden="true"></span>' + I(icon, 'k-i--sm') + '<span class="s-iv2-node__name">' + esc(name) + '</span><span class="s-iv2-node__sub">' + esc(sub) + '</span>';
    },
    map: function () {
      var edge = function (id, cls, lines) { return '<g class="s-iv2-edge' + (cls ? ' ' + cls : '') + '" data-edge="' + id + '"' + (lines ? ' data-lines="' + lines + '"' : '') + ' data-state="solid"><path class="s-iv2-line"/><path class="s-iv2-head"/></g>'; };
      return LANES.map(function (l, i) { return '<div class="s-iv2-lane" data-lines="roles" data-lane="' + i + '"><span class="s-iv2-lane__name">' + l + '</span></div>'; }).join('') +
        '<svg class="s-iv2-edges" aria-hidden="true">' +
          edge('sa', 's-iv2-edge--soft') + edge('sp', 's-iv2-edge--soft') + edge('clin', 's-iv2-edge--dot') + edge('q3c', 's-iv2-edge--soft', 'notify') +
          edge('e1', '', 'appt') + edge('e2', '', 'appt') + edge('e3', '', 'appt') + edge('branch', '', 'missed') + edge('fee', '', 'missed') + '</svg>' +
        Object.keys(VERBS).map(function (v) { return '<span class="s-iv2-verb" data-verb="' + v + '" data-lines="appt" aria-hidden="true"></span>'; }).join('') +
        Object.keys(NODES).map(function (id) {
          var n = NODES[id];
          return '<button type="button" class="s-iv2-piece s-iv2-node" data-node="' + id + '" data-state="fired" data-lines="' + n[6] + '" data-cinder-perch>' + T.nodeIn(n[3], n[2], n[5]) + '</button>';
        }).join('') +
        '<button type="button" class="s-iv2-piece s-iv2-rule" data-lines="missed" data-cinder-perch><span class="s-iv2-glow" aria-hidden="true"></span><span data-trunc></span></button>' +
        '<span class="s-iv2-piece s-iv2-pending" data-lines="notify" data-cinder-perch>' + esc(ASKS.notify) + '</span>' +
        '<button type="button" class="s-iv2-piece s-iv2-badge is-off" data-badge="b1" data-lines="notify" data-cinder-perch></button>' +
        '<button type="button" class="s-iv2-piece s-iv2-badge is-off" data-badge="b2" data-lines="notify"></button>';
    },
  };

  /* ---------------- mount ---------------- */
  var thread = $('.s-thread'), panel = $('.s-panel'), composer = $('.k-composer'), ta = $('.k-composer__input'), hint = $('.k-composer__hint'), sendBtn = $('.k-send');
  var at = 0, current = null, busy = false, ready = false, planning = false;

  panel.innerHTML = '<div class="k-briefpanel s-iv2-panel" data-layout="tabs" data-tab="map"><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2>' +
    '<div class="k-seg k-seg--sm s-iv2-seg" role="group" aria-label="Show"><button class="k-seg__item" data-iv2-tab="brief">Brief</button><button class="k-seg__item" data-iv2-tab="map" aria-pressed="true">Map</button></div>' +
    '<div class="s-iv2-state" data-state="asking"><span class="k-briefpanel__meta" data-left aria-live="polite"></span>' +
    '<div class="s-iv2-ready">' + I('check', 'k-i--sm') + '<span>Ready to plan</span>' + T.plan() + '</div></div></header>' +
    '<div class="s-iv2-split"><div class="k-briefpanel__body s-iv2-brief"><article class="s-iv2-doc"><div class="k-briefpanel__intro">' +
    '<h1 class="k-briefpanel__name">' + T.piece(null, 'Harbour Clinics', null, { cls: 'k-briefpiece--name', single: true, label: 'Name' }) + '</h1>' +
    '<div class="k-briefpanel__lede">' + T.piece(null, 'Bookings, check-in and billing for six physiotherapy clinics.', null, { cls: 'k-briefpiece--lede', single: true, label: 'One line' }) + '</div></div>' +
    GROUPS.map(function (g) {
      var lines = LINES.filter(function (l) { return l[1] === g[0]; });
      if (!lines.length) return '';
      var sec = node(T.group(g[0]));
      $('.s-iv2-lines', sec).innerHTML = lines.map(function (l) { return T.piece(l[0], l[2], l[3], { label: g[1] }); }).join('');
      return sec.outerHTML;
    }).join('') + '<span class="k-sr" aria-live="polite" data-said></span></article></div>' +
    '<section class="s-iv2-map" aria-label="How the app flows"><div class="s-iv2-board">' + T.map() + '</div></section></div></div>';

  thread.innerHTML = '<div class="k-msg s-iv2-fold">' +
      '<div class="k-msg__think" data-state="done"><span class="k-msg__layer k-msg__layer--done"><button class="k-msg__done" aria-expanded="false" aria-controls="s-iv2-past">' +
      I('caret-right', 'k-i--sm') + '<span><span class="k-num" data-count>' + PAST.length + '</span> answers</span></button></span></div>' +
      '<div class="k-msg__sum" id="s-iv2-past"><div class="k-msg__clip"><div class="s-iv2-past">' +
        '<div class="k-msg k-msg--you"><p class="k-msg__text">' + FIRST + '</p></div>' +
        PAST.map(function (p) { return T.answered(p[0], p[1], p[2]); }).join('') +
      '</div></div></div></div>' +
    '<div class="k-msg" data-say aria-live="polite"><p class="k-msg__text">I set the look to clinical but warm.</p></div>';

  var box = $('.s-iv2-panel'), mapEl = $('.s-iv2-map'), board = $('.s-iv2-board'), briefEl = $('.s-iv2-brief');
  var EL = {
    node: function (id) { return $('[data-node="' + id + '"]', board); },
    edge: function (id) { return $('[data-edge="' + id + '"]', board); },
    verb: function (id) { return $('[data-verb="' + id + '"]', board); },
    rule: $('.s-iv2-rule', board), ask3: $('.s-iv2-pending', board), b1: $('[data-badge="b1"]', board), b2: $('[data-badge="b2"]', board),
  };

  /* ---------------- the brief, written in place (Kiln.write): Studio reads each sentence you leave ---------------- */
  var ownN = 0;
  var bw = Kiln.write($('.s-iv2-doc'), {
    things: THINGS,
    make: function (lines) { var g = lines.closest('[data-group]'); return T.piece('own' + (++ownN), '', null, { label: g ? title(g.dataset.group) : 'Sentence' }); },
    leave: function (piece, was, linked) { read(piece, linked); },
    removed: function (lines) { var g = lines.closest('.s-iv2-group'); if (g && !lines.children.length) g.remove(); briefPerches(); },
    name: function (v) { $$('.k-topbar__name').forEach(function (n) { n.textContent = v || 'Untitled'; }); },
    picked: function (ref) { lightRef(ref); setTimeout(function () { if (!held) lightRef(null); }, 900); },   // what you named, shown on the map for a beat
  });

  /* ---------------- the brief and the map: one split; either can be widened or folded into a rail (Shell.split) ---------------- */
  Shell.split($('.s-iv2-split'), {
    key: 'iv2', a: briefEl, b: mapEl, kind: 'line', def: 'clamp(300px, 36%, 400px)', label: 'Resize the brief and the map',
    min: { a: 280, b: 320 },
    fold: { a: { icon: 'file-text', label: 'Brief' }, b: { icon: 'flow-arrow', label: 'Map' } },
    initial: function () { return panel.clientWidth < SPLIT_AT ? { fold: 'b' } : null; },
  });

  /* ---------------- one view or two ---------------- */
  function onPhone() { return getComputedStyle($('.s-tabs')).display !== 'none'; }
  function setLayout() {   // phones show one at a time (Brief · Map); wider screens always split, and the panes fold instead
    var v = onPhone() ? 'tabs' : 'split';
    if (box.dataset.layout !== v) box.dataset.layout = v;
    briefPerches();
  }
  function briefPerches() {   // Cinder never sits on the brief's sentences. With the map in view it keeps to the map; with only the brief,
    var on = !shown(mapEl);   // it sits at the right end of a heading's line, where headings leave the space free
    $$('.s-iv2-lines', briefEl).forEach(function (el) { if (on) el.setAttribute('data-cinder-perch', 'right'); else el.removeAttribute('data-cinder-perch'); });
  }
  function setTab(t) {
    box.dataset.tab = t; briefPerches();
    var perch = cinder && cinder.state().perch; if (perch && !shown(perch)) { ++cgen; cinderBusy = false; cinder.home(); cinder.mood(current ? 'listening' : 'idle'); }   // its perch went out of view: it goes home
    $$('[data-iv2-tab]').forEach(function (b) { var on = b.dataset.iv2Tab === t; b.setAttribute('aria-pressed', String(on)); if (on) { var d = $('.k-live', b); if (d) d.remove(); } });
  }
  function segLive(which, on) {   // an ember dot on Brief or Map (or its rail, when folded) while Studio writes there out of sight
    Shell.paneLive(which === 'map' ? mapEl : briefEl, on);
    var b = $('[data-iv2-tab="' + which + '"]'); if (!b) return; var d = $('.k-live', b);
    if (on && !d && box.dataset.layout === 'tabs' && box.dataset.tab !== which) b.insertAdjacentHTML('afterbegin', '<span class="k-live" aria-hidden="true"></span>');
    if (!on && d) d.remove();
  }

  /* ---------------- the map: states from what is chosen, asked and previewed ---------------- */
  function stage(q) {   // where a question's piece stands: raw (asked later), ask (asked now), ghost (previewed), firing, fired
    if (M[q]) return heat[q] ? 'firing' : 'fired';
    if (P && P.q === q) return 'ghost';
    return current === q ? 'ask' : 'raw';
  }
  var EDGE = { raw: 'raw', ask: 'ask', ghost: 'ghost', firing: 'hot', fired: 'solid' };
  function put(el, state, on) {
    if (on === false) { el.classList.add('is-off'); return; }
    el.classList.remove('is-off');
    if (state && el.dataset.state !== state) el.dataset.state = state;
  }
  function text(el, v) { if (el.textContent !== v) el.textContent = v; }
  function sync() {
    var t = tech(), s, o;
    // Q1: the rule sits beside the check-in edge; asked, it is the question; chosen, a branch runs to it (and on into Invoices for a fee)
    s = stage('missed'); o = M.missed || (P && P.q === 'missed' ? P.o : null);
    put(EL.rule, s); text(EL.rule.lastChild, o ? o.rule[t ? 1 : 0] : ASKS.missed); EL.rule.classList.toggle('is-asking', !o);
    EL.rule.setAttribute('aria-label', o ? o.rule[0] : ASKS.missed);
    put(EL.edge('branch'), EDGE[s], !!o);
    put(EL.edge('fee'), EDGE[s], !!(o && o.fee));
    EL.node('invoices').dataset.lines = M.missed && M.missed.fee ? 'keeps missed' : 'keeps';
    // Q2: the physio's first screen, and the two edges through it
    s = stage('physio'); var mo = o = M.physio || (P && P.q === 'physio' ? P.o : null);
    var n = EL.node('myday'), q = !o, key = q ? 'q' : o.icon + '|' + o.sub;
    if (n.dataset.key !== key) {
      n.dataset.key = key; n.classList.toggle('s-iv2-node--q', q);
      n.innerHTML = q ? '<span class="s-iv2-glow" aria-hidden="true"></span><span class="s-iv2-node__ask">' + esc(ASKS.physio) + '</span>' : T.nodeIn(o.icon, 'My day', o.sub);
      n.setAttribute('aria-label', q ? ASKS.physio : 'My day');
    }
    put(n, s); put(EL.edge('e2'), EDGE[s]); put(EL.edge('e3'), EDGE[s]);
    // Q3: who hears, as small badges hanging off Appointments, where changes happen
    s = stage('notify'); o = M.notify || (P && P.q === 'notify' ? P.o : null);
    var bs = o ? o.badges : [], first = bs.filter(function (b) { return b !== 'app'; })[0];
    put(EL.ask3, s, !o); badge(EL.b1, first || (bs[0] === 'app' ? 'app' : null), s); badge(EL.b2, first && bs.indexOf('app') >= 0 ? 'app' : null, s);
    put(EL.edge('q3c'), EDGE[s]);
    // words that change with Simple and Technical: the subtitle (or route) under each screen, and the journey's verbs
    Object.keys(NODES).forEach(function (id) { var sub = $('.s-iv2-node__sub', EL.node(id)); if (sub) text(sub, t ? NODES[id][4] : id === 'myday' && mo ? mo.sub : NODES[id][5]); });
    Object.keys(VERBS).forEach(function (v) { text(EL.verb(v), VERBS[v][t ? 1 : 0]); });
    $$('[data-verb="seen"], [data-verb="pays"]', board).forEach(function (el) { el.dataset.state = EL.edge('e2').dataset.state; });
  }
  function badge(el, kind, s) {
    if (!kind) { put(el, null, false); return; }
    var b = BADGE[kind], key = kind + '|' + tech();
    if (el.dataset.key !== key) { el.dataset.key = key; el.innerHTML = '<span class="s-iv2-glow" aria-hidden="true"></span>' + I(b[0]) + '<span>' + (tech() ? b[2] : b[1]) + '</span>'; el.setAttribute('aria-label', b[3]); el.setAttribute('data-tip', b[3]); }
    put(el, s);
  }

  /* ---------------- the map: geometry ----------------
     Everything is laid out on two axes: u runs along the journey (columns), v across the roles (lanes). On a laptop u is x and
     the lanes are rows; on a phone u is y and the roles are columns, the journey flowing down. The board scales to fit its area. */
  var R = {}, vert = false;
  function box4(el, x, y, w, h) { el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; if (w != null) el.style.width = Math.round(w) + 'px'; if (h != null) el.style.height = Math.round(h) + 'px'; }
  function xy(p) { return vert ? [p[1], p[0]] : p; }
  function ab(r) { return vert ? { u0: r.y, u1: r.y + r.h, v0: r.x, v1: r.x + r.w, uc: r.y + r.h / 2, vc: r.x + r.w / 2 } : { u0: r.x, u1: r.x + r.w, v0: r.y, v1: r.y + r.h, uc: r.x + r.w / 2, vc: r.y + r.h / 2 }; }
  function size(el) { return vert ? { u: el.offsetHeight, v: el.offsetWidth } : { u: el.offsetWidth, v: el.offsetHeight }; }
  function moveTo(el, u, v) { var p = xy([u, v]); box4(el, p[0], p[1]); }
  function pt(p) { return Math.round(p[0] * 2) / 2 + ' ' + Math.round(p[1] * 2) / 2; }
  function route(pts, head) {   // an axis-aligned path with rounded elbows; head: a small arrowhead at the end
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
  function draw(id, pts, head) { var g = EL.edge(id), r = route(pts.map(xy), head !== false); g.children[0].setAttribute('d', r[0]); g.children[1].setAttribute('d', r[1]); }
  function layout() {
    var aw = mapEl.clientWidth, ah = mapEl.clientHeight;
    if (!aw || !ah) return;
    var natHW = 2 * KH.pad + KH.L + 4 * KH.W + 3 * KH.G, natHH = 2 * KH.pad + 4 * KH.LB;
    var compact = aw < 480;          // a phone: names only
    vert = compact || aw < ah;       // a tall area (the split column, a phone): roles as columns, the journey flowing down
    board.dataset.orient = vert ? 'v' : 'h'; board.toggleAttribute('data-compact', compact);
    var KV = compact ? KC : KVF;
    var z, lw, lh, laneV, place = {};
    if (!vert) {
      z = Math.min(1, aw / natHW, ah / natHH); lw = aw / z; lh = ah / z;
      var extra = lw - natHW;
      var L = KH.L + Math.min(extra, KH.Lmax - KH.L); extra -= L - KH.L;
      var pad = KH.pad + Math.min(extra / 2, KH.padMax - KH.pad); extra -= 2 * (pad - KH.pad);
      var G = Math.round(KH.G + Math.min(extra / 3, KH.Gmax - KH.G)); extra -= 3 * (G - KH.G);
      var LB = Math.round(Math.min(KH.LBmax, Math.max(KH.LB, (lh - 2 * KH.pad) / 4)));
      var x0 = Math.round(pad + extra / 2), y0 = Math.round((lh - 4 * LB) / 2);
      laneV = function (l) { return y0 + l * LB + LB / 2; };
      $$('.s-iv2-lane', board).forEach(function (el, i) {
        box4(el, pad, y0 + i * LB, lw - 2 * pad, LB);
        var nm = el.firstChild; nm.style.left = (x0 - pad) + 'px'; nm.style.top = '50%'; nm.style.maxWidth = (L - 12) + 'px';
      });
      Object.keys(NODES).forEach(function (id) { var n = NODES[id]; place[id] = { x: x0 + L + n[1] * (KH.W + G), y: laneV(n[0]) - KH.NH / 2, w: KH.W, h: KH.NH }; });
    } else {
      var natVW = 2 * KV.pad + 4 * KV.CW;
      z = Math.min(1, aw / natVW); lw = aw / z;
      var CW = Math.min((lw - 2 * KV.pad) / 4, KV.CW + 40), NW = Math.min(KV.W, CW - 8), vx = (lw - 4 * CW) / 2;
      var Gv = Math.round(Math.min(KV.Gmax, Math.max(KV.G, (ah / z - 2 * KV.pad - KV.HH - 4 * KV.NH) / 3)));
      var tall = KV.HH + 4 * KV.NH + 3 * Gv;
      lh = Math.max(ah / z, tall + 2 * KV.pad);
      var top = Math.round((lh - tall) / 2);
      laneV = function (l) { return vx + l * CW + CW / 2; };
      board.style.setProperty('--s-iv2-wrap', NW + 'px');
      $$('.s-iv2-lane', board).forEach(function (el, i) {
        box4(el, vx + i * CW, top, CW, tall);
        var nm = el.firstChild; nm.style.left = ((CW - NW) / 2) + 'px'; nm.style.top = '0px'; nm.style.maxWidth = NW + 'px';
      });
      Object.keys(NODES).forEach(function (id) { var n = NODES[id]; place[id] = { x: laneV(n[0]) - NW / 2, y: top + KV.HH + n[1] * (KV.NH + Gv), w: NW, h: KV.NH }; });
    }
    mapEl.toggleAttribute('data-pan', lh * z > ah + 1);
    board.style.width = lw + 'px'; board.style.height = lh + 'px'; board.style.transform = z === 1 ? 'none' : 'scale(' + z + ')';
    Object.keys(place).forEach(function (id) { var r = place[id]; box4(EL.node(id), r.x, r.y, r.w, r.h); R[id] = ab(r); });
    var bk = R.book, ap = R.appts, td = R.today, pa = R.patients, inv = R.invoices, md = R.myday, cl = R.clinics;
    var off = Math.min(20, (td.u1 - td.u0) / 2 - 8);   // e2 leaves Today, and Clinics watches it, either side of its middle
    // the main journey: books online, arrives at Today, is seen on My day, pays on Invoices
    draw('e1', [[bk.u1 + 3, bk.vc], [td.uc, bk.vc], [td.uc, td.v0 - 3]]);
    draw('e2', [[td.uc + off, td.v1 + 3], [td.uc + off, md.vc], [md.u0 - 3, md.vc]]);
    draw('e3', [[md.u1 + 3, md.vc], [inv.uc, md.vc], [inv.uc, inv.v1 + 3]]);
    // the quiet ones, so nothing floats: Today with Appointments and Patients; Clinics watching Today
    draw('sa', [[ap.u1, ap.vc], [td.u0, td.vc]], false);
    draw('sp', [[td.u1, td.vc], [pa.u0, pa.vc]], false);
    draw('clin', [[td.uc - off, cl.v0], [td.uc - off, td.v1]], false);
    var verb = function (id, u, v) { var el = EL.verb(id), s = size(el); moveTo(el, u - s.u / 2, v - s.v / 2); };
    verb('books', (bk.u1 + td.uc - R8) / 2, bk.vc);
    var av = (bk.vc + R8 + td.v0 - 9) / 2, as = size(EL.verb('arrives'));
    if (vert) moveTo(EL.verb('arrives'), td.uc - 4 - as.u, Math.min(av - as.v / 2, td.v0 - 6 - as.v)); else verb('arrives', td.uc, av);   // on a short run, it rides above the line, clear of Today
    verb('seen', (td.uc + off + R8 + md.u0 - 9) / 2, md.vc);
    verb('pays', (md.u1 + inv.uc - R8) / 2, md.vc);
    // Q1 sits beside the check-in edge, just past its elbow; a fee runs on into Invoices
    var rs = size(EL.rule), ru = td.uc + (compact ? 52 : vert ? 44 : 16);   // standing: room above it for Cinder, clear of "arrives"
    moveTo(EL.rule, ru, bk.vc - rs.v / 2);
    draw('branch', [[td.uc - R8, bk.vc], [ru - 3, bk.vc]]);
    draw('fee', [[ru + rs.u + 3, bk.vc], [inv.uc, bk.vc], [inv.uc, inv.v0 - 3]]);
    // Q3 hangs off Appointments, where changes happen, in the empty cell beside it
    var first = !EL.ask3.classList.contains('is-off') ? EL.ask3 : EL.b1, fs = size(first), fv = laneV(2) - fs.v / 2, fu = ap.u0;
    [EL.ask3, EL.b1].forEach(function (el) { var s = size(el); moveTo(el, fu, laneV(2) - s.v / 2); });
    var p1 = xy([fu, laneV(2) - size(EL.b1).v / 2]); box4(EL.b2, p1[0], p1[1] + EL.b1.offsetHeight + 4);
    var cu = Math.min(ap.u0 + 14, fu + fs.u / 2);
    draw('q3c', [[cu, ap.v1], [cu, fv]], false);
    var svg = $('.s-iv2-edges', board); svg.setAttribute('width', lw); svg.setAttribute('height', lh);
  }
  function refresh() { sync(); layout(); }

  /* ---------------- previews: the answer under the pointer, then the focused one, then typed words ---------------- */
  function wanted(over) {
    var q = Q[current], b = over || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.s-iv2-ask .k-option'));
    if (b) return { q: current, o: q.opts[+b.dataset.i], key: 'o' + b.dataset.i };
    var v = ta.value.trim(); if (v) return { q: current, o: q.own(v), key: 't' + v };
    return null;
  }
  function syncPreview(over) {
    if (busy || !current || $('.s-iv2-ask .k-options[data-locked]')) return;
    var w = wanted(over), key = w ? w.key : '';
    if (key === pkey) return;
    pkey = key; P = w; refresh(); ghostLine();
  }
  function ghostLine() {   // when only the brief is on screen, the preview is the sentence, dashed, where it would land
    var g = $('.s-iv2-ghost'); if (g) g.remove();
    if (!P || shown(mapEl) || !shown(briefEl)) return;
    var grp = $('[data-group="' + Q[P.q].group + '"] .s-iv2-lines');
    var el = node('<div class="k-briefpiece s-iv2-ghost" data-state="raw" data-ask="now" aria-hidden="true"><div class="k-briefpiece__raw"><span class="k-briefpiece__what">' + esc(Kiln.write.plain(P.o.s)) + '</span></div></div>');
    if (grp) grp.appendChild(el);
    else $('.s-iv2-doc').insertBefore(node('<section class="s-iv2-group s-iv2-ghost" aria-hidden="true"><h3 class="s-iv2-h"><span>' + title(Q[P.q].group) + '</span></h3><div class="s-iv2-lines"></div></section>'), nextGroup(Q[P.q].group)).lastChild.appendChild(el);
  }
  function nextGroup(key) {
    var keys = GROUPS.map(function (x) { return x[0]; }), next = null;
    for (var j = keys.indexOf(key) + 1; j < keys.length && !next; j++) next = $('[data-group="' + keys[j] + '"]');
    return next;
  }

  /* ---------------- linked both ways: a screen lights its sentence, a sentence lights its screens ---------------- */
  var held = null;
  function light(lines) {
    var ids = lines ? lines.split(' ') : [];
    $$('.is-lit').forEach(function (el) { el.classList.remove('is-lit'); });
    if (!ids.length) return;
    $$('[data-lines]', board).forEach(function (el) { if (el.dataset.lines.split(' ').some(function (i) { return ids.indexOf(i) >= 0; }) && !el.classList.contains('is-off')) el.classList.add('is-lit'); });
    ids.forEach(function (i) { var p = $('.s-iv2-doc [data-line="' + i + '"] .k-briefpiece__text'); if (p) p.classList.add('is-lit'); });
  }
  function lightRef(ref) {   // a mention: every place the brief names it, and what it is on the map
    $$('.is-lit').forEach(function (el) { el.classList.remove('is-lit'); });
    if (!ref) return;
    (REACH[ref] || []).forEach(function (k) { var el = k.indexOf('lane:') === 0 ? $('.s-iv2-lane[data-lane="' + k.slice(5) + '"]', board) : EL.node(k); if (el && !el.classList.contains('is-off')) el.classList.add('is-lit'); });
    $$('.s-iv2-doc .k-mention[data-ref="' + ref + '"]').forEach(function (m) { m.classList.add('is-lit'); });
  }
  function hover(lines) { if (!held) light(lines); }
  function hold(el) {   // a click on the map: open the sentence it came from, and keep both lit
    var lines = el.dataset.lines, p = $('.s-iv2-doc [data-line="' + lines.split(' ')[0] + '"]');
    if (!p) return;   // nothing written for it yet
    if (box.dataset.layout === 'tabs') setTab('brief'); else Shell.unfold(briefEl);
    held = lines; light(held);
    requestAnimationFrame(function () { briefEl.scrollBy({ top: p.getBoundingClientRect().top - briefEl.getBoundingClientRect().top - 96, behavior: RM ? 'auto' : 'smooth' }); });
  }
  function release() { if (!held) return; held = null; light(null); }

  /* ---------------- the live Cinder: it works on what is being written, then waits by what is asked next ---------------- */
  var cinder = Kiln.cinder.live({ home: '.k-composer, .s-body > .k-rail .k-rail__foot' }), cgen = 0, cinderBusy = false;   // the conversation folded: it waits at the foot of its rail
  function atHome() { var p = cinder.state().perch; return !!p && shown(p) && (p === composer || p.classList.contains('k-rail__foot')); }
  function targetOf(id) { return Q[id] && Q[id].dyn ? Q[id].target() : id === 'missed' ? EL.rule : id === 'physio' ? EL.node('myday') : EL.b1; }
  function pendingOf(id) { return Q[id] && Q[id].dyn ? null : id === 'missed' ? EL.rule : id === 'physio' ? EL.node('myday') : EL.ask3; }
  function heated(id) { return Q[id] && Q[id].dyn ? [] : id === 'missed' ? [EL.rule, EL.edge('branch'), EL.edge('fee')] : id === 'physio' ? [EL.node('myday'), EL.edge('e2'), EL.edge('e3')] : [EL.b1, EL.b2, EL.edge('q3c')]; }
  function cool(id) {
    if (!heat[id]) return;
    var els = heated(id); els.forEach(function (el) { el.setAttribute('data-cool', ''); });
    heat[id] = false; refresh(); segLive('map', false);
    setTimeout(function () { els.forEach(function (el) { el.removeAttribute('data-cool'); }); }, 1700);
  }
  function waitBy() {   // a question is open: Cinder waits beside the piece it asks about, listening. Typing keeps it home
    if (!current || ready || instant || ta.value.trim()) return;
    var el = pendingOf(current);
    cinder.mood('listening');
    ++cgen; cinderBusy = false;
    if (!el || !shown(el)) { if (!atHome()) cinder.home(); return; }   // the map is out of sight, or the question is about the brief: it waits at home
    cinder.work(el, { mood: 'listening' });
  }
  function homeToType() { if (!atHome()) { ++cgen; cinderBusy = false; cinder.home(); } }
  async function work(id, piece) {   // Cinder hops onto what is being written and works there; then it nods and waits by the next question
    var g = ++cgen; cinderBusy = true;
    var el = shown(mapEl) ? targetOf(id) : shown(briefEl) ? piece.parentNode : targetOf(id);   // on the brief: its heading's line, never the sentence
    cinder.mood('working');
    var landed = await cinder.work(el);
    await sleep(landed ? 700 : 1100);
    cool(id);
    if (g !== cgen) return;
    if (ready) {   // the map is complete: delight, then home
      cinder.mood('idle'); await cinder.react('delight');
      if (g !== cgen) return;
      await cinder.home(); if (g === cgen) { cinderBusy = false; cinder.mood('idle'); }
      return;
    }
    cinder.mood('listening'); await cinder.react('nod');
    if (g !== cgen) return;
    cinderBusy = false;
    if (ta.value.trim()) { cinder.home(); return; }
    waitBy();
  }

  /* ---------------- small helpers ---------------- */
  function scrollThread() { thread.scrollTo({ top: thread.scrollHeight, behavior: instant || RM ? 'instant' : 'smooth' }); }
  function tabLive(on) {   // phones: an ember dot on the Brief tab while Studio writes there
    var b = $('[data-tab-btn="panel"]'); if (!b) return; var d = $('.k-live', b);
    if (on && !d) b.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
  }
  function setHint() {
    if (current) { hint.innerHTML = T.kbd(['1', String(Q[current].opts.length)], 'to answer'); ta.placeholder = 'Or answer in your own words'; }
    else if (ready) { hint.innerHTML = planning ? '' : T.kbd(['⌘', '↵'], 'to plan'); ta.placeholder = 'Tell me what to change'; }
    else hint.innerHTML = '';
  }
  function setLeft() {   // the only progress: a quiet count of the questions left
    var n = ORDER.length - at, el = $('[data-left]'), t = n > 1 ? 'About ' + n + ' more questions' : 'One more question';
    if (el.textContent === t) return;
    var had = !!el.textContent; el.textContent = t; if (had) blurIn(el);
  }
  function reveal(el) {   // keep what is being written in view, moving as little as possible
    if (instant) return;
    var b = briefEl.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (!b.height || (r.top >= b.top + 16 && r.bottom <= b.bottom - 16)) return;
    briefEl.scrollBy({ top: r.top < b.top ? r.top - b.top - 32 : r.bottom - b.bottom + 32, behavior: RM ? 'auto' : 'smooth' });
  }

  /* ---------------- the brief: one sentence lands ---------------- */
  var lastLine = null;   // phones: the newest sentence, shown when the Brief tab opens
  async function write(id, key, text, tech) {
    var gh = $$('.s-iv2-ghost'); gh.forEach(function (x) { x.remove(); });
    var g = $('[data-group="' + key + '"]'), p = node(T.piece(id, text, tech, { label: title(key) })), body = $('.k-briefpiece__text', p);
    if (g) { g.setAttribute('data-live', ''); reveal(g); await wait(240); g.removeAttribute('data-live'); }
    else {   // a heading appears only with something under it
      g = node(T.group(key));
      $('.s-iv2-doc').insertBefore(g, nextGroup(key));
      rise($('.s-iv2-h', g));
    }
    $('.s-iv2-lines', g).appendChild(p); enter(body); fresh(body); briefPerches(); $('[data-said]').textContent = Kiln.write.plain(text);
    reveal(p); lastLine = onPhone() ? p : null;
    return p;
  }

  /* ---------------- Studio reads a sentence you changed: it links the words it knows, updates the map, and says what it can't settle ---------------- */
  var dynN = 0;
  function title(key) { return GROUPS.filter(function (x) { return x[0] === key; })[0][1]; }
  function refsIn(el) { var out = []; $$('.k-mention', el).forEach(function (m) { if (out.indexOf(m.dataset.ref) < 0) out.push(m.dataset.ref); }); return out; }
  function techOf(ref) { var t = THINGS.filter(function (x) { return x.ref === ref; })[0]; return t ? t.tech : 'new · ' + ref.slice(4); }
  function setTech(piece, tech) { var old = $('.s-iv2-tech', piece); if (old) old.remove(); var n = T.tech(tech); if (n) $('.k-briefpiece__text', piece).insertAdjacentHTML('afterend', n); }
  function flash(els) {   // decided map pieces your words touched: the ember edge for a beat, then the slow cool (pieces still asked stay as they are)
    els = els.filter(function (el) { return el && el.dataset.state === 'fired' && !el.classList.contains('is-off'); }); if (instant || !els.length) return;
    els.forEach(function (el) { el.classList.add('is-flash'); });
    setTimeout(function () { els.forEach(function (el) { el.setAttribute('data-cool', ''); el.classList.remove('is-flash'); }); setTimeout(function () { els.forEach(function (el) { el.removeAttribute('data-cool'); }); }, 1700); }, 1100);
  }
  function read(piece, linked) {   // no tint for your own words: what Studio did is the feedback (mentions cooling, the map, a note)
    var p = $('.k-briefpiece__text', piece), id = piece.dataset.line || '', words = p.textContent.replace(/\s+/g, ' ').trim(), refs = refsIn(p), did = !!(linked && linked.length);
    if (id === 'missed' && M.missed && M.missed.fee) {   // the fee, in the person's own figure: the rule on the map follows
      var fee = words.match(/£\s?(\d+(?:\.\d{1,2})?)/);
      if (fee && M.missed.rule[0] !== 'Missed → £' + fee[1] + ' fee') {
        M.missed = mix(M.missed, { rule: ['Missed → £' + fee[1] + ' fee', 'mark_missed → +£' + fee[1]] });
        setTech(piece, [['computation', 'on mark_missed: invoices.amount + ' + (+fee[1]).toFixed(2)]]);
        heat.missed = !instant; refresh(); segLive('map', true); setTimeout(function () { cool('missed'); }, 1100); did = true;
      }
    }
    if (id === '24h') { var h = words.match(/(\d+)\s*(hours?|hrs?|h)\b/i), d = words.match(/(\d+)\s*days?\b/i); if (h || d) { setTech(piece, [['permission', 'patient: move, cancel while starts_at − now ≥ ' + (h ? h[1] + 'h' : d[1] + 'd')]]); flash([EL.node('book')]); did = true; } }
    if (/^own/.test(id)) setTech(piece, refs.length ? [['links', refs.map(techOf).join(' · ')]] : [['rule', 'from your words']]);
    if (/^own/.test(id)) flash(refs.map(function (r) { return (REACH[r] || []).filter(function (k) { return k.indexOf('lane:') !== 0; }).map(EL.node); }).reduce(function (a, b) { return a.concat(b); }, []).filter(function (el, i, a) { return a.indexOf(el) === i; }));
    if (noteFor(piece, refs, words)) did = true;
    if (did && !cinderBusy) cinder.react('nod');   // Cinder answers only when something happened
  }
  function noteFor(piece, refs, words) {   // one note at most: a clash with the brief first, then something the app doesn't have
    var id = piece.dataset.line, twice = $('[data-line="twice"]'), have = $(':scope > .k-lintnote', piece);
    var clash = id !== 'twice' && twice && (refs.indexOf('role:physio') >= 0 || /physio/i.test(words)) && /\b(two|2|both|double|twice|same time|at once|group)\b/i.test(words);
    var novel = refs.filter(function (r) { return r.indexOf('new:') === 0; })[0];
    var kind = clash ? 'clash' : novel ? 'new' : null;
    if (have && (have.dataset.kind !== kind || (kind === 'new' && have.dataset.name !== novel.slice(4)))) { if (Q[have.dataset.q] && ORDER.indexOf(have.dataset.q) >= at) return; leaveNote(have); have = null; }
    if (!kind || have) return false;
    var qid = kind + (++dynN), n = novel ? novel.slice(4) : '';
    var text = clash ? 'Clashes with “' + esc($('.k-briefpiece__text', twice).textContent.trim().replace(/\.$/, '')) + '”' : '“' + esc(n) + '” isn’t in the app yet';
    var el = node(T.note(kind, text, qid, n)); piece.appendChild(el); enter(el); briefPerches();
    return true;
  }
  function leaveNote(el) { if (!el) return; if (instant || RM) { el.remove(); return; } el.setAttribute('data-leaving', ''); setTimeout(function () { el.remove(); }, 200); }
  function askAbout(note) {   // "Ask me about it": the question joins the conversation, after the one open now
    var qid = note.dataset.q, piece = note.closest('.k-briefpiece'); if (Q[qid]) return;
    if (note.dataset.kind === 'clash') clashQ(qid, piece, note); else newQ(qid, piece, note, note.dataset.name);
    var b = $('.k-lintnote__act', note), later = !!current;
    b.setAttribute('aria-disabled', 'true'); b.setAttribute('aria-label', 'Asked'); b.innerHTML = I('check');
    b.setAttribute('data-tip', later ? 'I’ll ask after this one' : 'Asked in the conversation');
    ORDER.splice(current ? at + 1 : at, 0, qid);
    if (!current && !busy) { if (ready) unready(); say('About what you wrote:'); ask(qid); }
    setLeft();
  }
  function unready() { ready = false; $('.s-iv2-state').dataset.state = 'asking'; var pp = $('.s-iv2-phoneplan'); if (pp) pp.remove(); setHint(); }
  function rewrite(piece, text, tech) { var p = $('.k-briefpiece__text', piece); p.innerHTML = Kiln.write.render(text); if (tech) setTech(piece, tech); fresh(p); reveal(piece); return piece; }
  function clashQ(qid, mine, note) {   // the person's words clash with a rule: which one stands
    var twice = function () { return $('[data-line="twice"]'); };
    var both = function (t, say) { return { t: t, s: 'A [[physio|role:physio]] is never booked twice at once, except for group sessions.', say: say, line: 'twice',
      apply: async function () { leaveNote(note); return rewrite(twice(), this.s, [['validation', 'unique (physio, starts_at) unless group_session']]); } }; };
    var q = Q[qid] = { dyn: true, group: 'how', title: 'Can a physio see two patients at once?', target: function () { return EL.node('appts'); },
      opts: [both('Only in group sessions', 'Group sessions can share a physio.'),
        { t: 'No, never', s: 'A [[physio|role:physio]] is never booked twice at once.', say: 'I took out the new line.', line: 'twice',
          apply: async function () { leaveNote(note); mine.remove(); var t = twice(); fresh($('.k-briefpiece__text', t)); return t; } },
        both('Decide for me', 'Most clinics allow it for group sessions.')],
      own: function (v) { return { t: cap(v), s: 'A [[physio|role:physio]] and two patients at once: ' + v.trim().replace(/[.!]+$/, '') + '.', say: 'I wrote that in, in your words.', line: 'twice',
        apply: async function () { leaveNote(note); return rewrite(twice(), this.s, [['validation', 'from your words']]); } }; } };
    q.opts.forEach(function (o) { var a = o.apply; o.apply = async function () { flash([EL.node('appts')]); return a.call(o); }; });
  }
  function newQ(qid, mine, note, n) {   // something named that the app doesn't have: Studio asks what it is, then it joins the people
    var l = n.charAt(0).toLowerCase() + n.slice(1), ref = 'new:' + n;
    var as = function (t, s, say) { return { t: t, s: s, say: say, line: qid,
      apply: async function () {
        leaveNote(note);
        $$('.s-iv2-doc .k-mention[data-ref="' + ref.replace(/"/g, '\\"') + '"]').forEach(function (m) { m.dataset.ref = 'role:desk'; m.classList.remove('k-mention--new'); });
        flash(['appts', 'today'].map(EL.node));
        return write(qid, 'people', s, [['roles', 'frontDesk ← ' + l]]);
      } }; };
    Q[qid] = { dyn: true, group: 'people', title: 'What does the ' + l + ' do?', target: function () { return EL.node('today'); },
      opts: [as('The same as the front desk', 'The [[' + l + '|role:desk]] uses it like the [[front desk|role:desk]].', 'They’ll sign in as front desk.'),
        as('Answers the phone and books', 'The [[' + l + '|role:desk]] answers the phone and books [[appointments|rec:appt]].', 'They’ll work from Appointments.'),
        as('Only checks people in', 'The [[' + l + '|role:desk]] only checks people in, on [[Today|page:today]].', 'They’ll start on Today.'),
        as('Decide for me', 'The [[' + l + '|role:desk]] uses it like the [[front desk|role:desk]].', 'Most clinics give them the front desk’s view.')],
      own: function (v) { return as(cap(v), 'The [[' + l + '|role:desk]]: ' + v.trim().replace(/[.!]+$/, '') + '.', 'I wrote that in, in your words.'); } };
  }

  /* ---------------- the conversation ---------------- */
  var sayGen = 0;
  function say(text) {   // Studio's one line: words stream in behind an ember caret; a newer line takes over
    var m = $('[data-say]'), p = $('.k-msg__text', m), g = ++sayGen;
    thread.insertBefore(m, $('.s-iv2-ask'));
    if (instant) { p.textContent = text; return null; }
    p.textContent = ''; m.classList.add('k-msg--streaming'); m.setAttribute('aria-busy', 'true');
    var caret = node('<span class="k-msg__caret" aria-hidden="true"></span>'); p.appendChild(caret);
    var words = text.split(' '), i = 0;
    return new Promise(function (res) {
      (function next() {
        if (g !== sayGen) return res();
        if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = words[i] + (i < words.length - 1 ? ' ' : ''); p.insertBefore(w, caret); i++; setTimeout(next, 40); }
        else { m.classList.remove('k-msg--streaming'); caret.remove(); m.removeAttribute('aria-busy'); res(); }
      })();
    });
  }
  function ask(id) {
    var q = Q[id]; current = id;
    var el = node('<div class="k-question s-iv2-ask" data-q="' + id + '"><h2 class="k-question__title">' + q.title + '</h2><div class="k-options">' + q.opts.map(function (o, i) {
      return '<button class="k-option" aria-pressed="false" data-i="' + i + '"><span class="k-kbd k-kbd--hint">' + (i + 1) + '</span><span><span class="k-option__title">' + o.t + '</span></span>' + I('check', 'k-option__tick') + '</button>';
    }).join('') + '</div></div>');
    thread.appendChild(el);
    if (!instant) { rise($('.k-question__title', el), { d: 220 }); $$('.k-option', el).forEach(function (o, i) { rise(o, { d: 220, delay: 40 + i * 35 }); }); }
    if (!cinderBusy) cinder.mood('listening');
    setHint(); scrollThread(); refresh();
  }
  function fold(q, a, line) {   // the answer joins the folded ones; the count goes up by one
    $('.s-iv2-past').appendChild(node(T.answered(q, a, line)));
    var c = $('[data-count]'); c.textContent = +c.textContent + 1;
  }
  async function answer(i, own) {   // i: the option, or -1 with the person's own words
    if (busy || !current) return;
    var id = current, q = Q[id], el = $('.s-iv2-ask'), o = i >= 0 ? q.opts[i] : q.own(own);
    busy = true;
    var opts = $('.k-options', el);
    if (i >= 0) opts.children[i].setAttribute('aria-pressed', 'true');
    opts.setAttribute('data-locked', '');
    P = { q: id, o: o }; pkey = 'chosen'; refresh();       // the choice, as a ghost, if the pointer wasn't already on it
    Object.keys(heat).forEach(cool);                         // anything still hot from the last answer cools now
    await wait(160);
    await leave(el); el.remove(); current = null; at++; setHint();
    fold(q.title, o.t, o.line || id);
    // the piece fires on the map, and its sentence lands in the brief, at the same moment
    P = null; pkey = ''; M[id] = o; heat[id] = !instant && !q.dyn; refresh();
    if (!instant) { if (!q.dyn) segLive('map', true); segLive('brief', true); tabLive(true); cinderBusy = true; cinder.mood('working'); }
    var piece = q.dyn ? await o.apply() : await write(id, q.group, o.s, o.tech);
    tabLive(false); setTimeout(function () { segLive('brief', false); }, 1200);
    if (!instant) work(id, piece);
    if (at < ORDER.length) { setLeft(); say(o.say); await wait(320); ask(ORDER[at]); }
    else setReady();
    busy = false;
  }
  function setReady() {   // the last needed answer: the panel's top offers the plan; the map is complete
    ready = true;
    $('.s-iv2-state').dataset.state = 'ready';
    say('That’s enough to plan.');
    thread.appendChild(node('<div class="s-iv2-phoneplan">' + T.plan() + '</div>'));
    setHint(); scrollThread(); refresh();
    if (!instant && document.activeElement !== ta && !onPhone()) $('.s-iv2-ready [data-plan]').focus({ preventScroll: true });
  }
  async function change(text) {   // words typed with no question open: a new sentence, in their words
    if (busy) return; busy = true;
    var m = node('<div class="k-msg k-msg--you"><p class="k-msg__text">' + esc(text) + '</p></div>');
    thread.insertBefore(m, $('[data-say]')); rise(m); cinder.mood('working');
    tabLive(true); segLive('brief', true);
    var p = await write('own' + Date.now(), 'how', cap(text) + '.', [['rule', 'from your words']]); bw.link($('.k-briefpiece__text', p));
    tabLive(false); segLive('brief', false);
    if (shown(p) && !shown(mapEl)) { await cinder.work(p.parentNode); await sleep(500); cinder.mood('idle'); await cinder.react('nod'); cinder.home(); }
    await say('I added that.');
    var pp = $('.s-iv2-phoneplan'); if (pp) thread.appendChild(pp);
    cinder.mood(ready ? 'idle' : 'listening'); scrollThread(); busy = false;
  }
  function send() {
    var v = ta.value.trim(); if (!v || busy || planning) return;
    ta.value = ''; sendBtn.disabled = true;
    if (current) answer(-1, v); else change(v);
  }
  async function plan() {
    if (!ready || planning) return; planning = true;
    ++cgen; cinder.mood('working'); setHint();
    $$('[data-plan]').forEach(function (b) { b.setAttribute('aria-busy', 'true'); });
    await wait(800);
    Shell.go('planning.html');
  }

  function showLine(id) {   // an earlier answer opens on the sentence it wrote
    var p = $('[data-line="' + id + '"]'); if (!p) return;
    if (onPhone()) $('[data-tab-btn="panel"]').click();
    if (box.dataset.layout === 'tabs') setTab('brief'); else Shell.unfold(briefEl);
    requestAnimationFrame(function () {
      briefEl.scrollBy({ top: p.getBoundingClientRect().top - briefEl.getBoundingClientRect().top - 96, behavior: RM ? 'auto' : 'smooth' });
      fresh($('.k-briefpiece__text', p));
    });
  }

  /* ---------------- events ---------------- */
  document.addEventListener('pointerover', function (e) {
    var t = e.target;
    if (current) { var b = t.closest('.s-iv2-ask .k-option'); if (b || !t.closest('.s-iv2-ask .k-options')) syncPreview(b); }   // the gaps between answers keep the last preview
    var mn = t.closest('.s-iv2-doc .k-mention'), m = t.closest('.s-iv2-board [data-lines]:not(.s-iv2-lane)'), s = t.closest('.s-iv2-doc .k-briefpiece[data-line]');
    if (mn) { if (!held) lightRef(mn.dataset.ref); return; }
    hover(m ? m.dataset.lines : s ? s.dataset.line : null);
    if (m && m.dataset.node && !held) $$('.s-iv2-doc .k-mention[data-ref="page:' + m.dataset.node + '"]').forEach(function (x) { x.classList.add('is-lit'); });   // a screen lights where the brief names it
  });
  document.addEventListener('focusin', function (e) {
    if (current) syncPreview();
    var t = e.target, m = t.closest && t.closest('.s-iv2-board [data-lines]'), s = t.closest && t.closest('.s-iv2-doc .k-briefpiece[data-line]');
    if (m || s) hover(m ? m.dataset.lines : s.dataset.line);
  });
  document.addEventListener('focusout', function () { if (current) setTimeout(function () { syncPreview(); }, 0); });
  document.addEventListener('click', function (e) {
    var t = e.target, c;
    if ((c = t.closest('[data-iv2-tab]'))) { setTab(c.dataset.iv2Tab); requestAnimationFrame(function () { layout(); ghostLine(); if (!cinderBusy && atHome()) waitBy(); }); return; }
    if ((c = t.closest('.s-iv2-board [data-lines]:not(.s-iv2-lane)'))) { hold(c); return; }
    if (!t.closest('.s-iv2-doc .k-briefpiece')) release();
    if ((c = t.closest('.s-iv2-ask .k-option'))) { answer(+c.dataset.i); return; }
    if (t.closest('[data-plan]')) { plan(); return; }
    if ((c = t.closest('.s-iv2-fold .k-msg__done'))) {
      var open = c.getAttribute('aria-expanded') !== 'true';
      c.setAttribute('aria-expanded', String(open)); $('#s-iv2-past').toggleAttribute('data-open', open); return;
    }
    if ((c = t.closest('.k-answered[data-shows]'))) { showLine(c.dataset.shows); return; }
    if (t.closest('[data-tab-btn="panel"]')) {
      requestAnimationFrame(function () { setLayout(); layout(); briefPerches(); });
      if (lastLine) { var l = lastLine; lastLine = null; requestAnimationFrame(function () { reveal(l); fresh($('.k-briefpiece__text', l)); }); }
      return;
    }
    if (t.closest('.k-send')) { send(); return; }
    if (t.closest('.k-composer__mic')) { mic(); return; }
    if ((c = t.closest('.k-lintnote__act'))) { if (c.getAttribute('aria-disabled') !== 'true') askAbout(c.closest('.k-lintnote')); return; }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && held) { release(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { if (ready) { e.preventDefault(); plan(); } return; }
    if (e.target === ta) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } return; }
    var typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !current || !/^[1-9]$/.test(e.key)) return;
    if (+e.key <= Q[current].opts.length) { e.preventDefault(); answer(+e.key - 1); }
  });
  ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); if (ta.value.trim() && !cinderBusy) homeToType(); if (current) syncPreview(); });
  var recTimer = 0;
  function mic() {   // Speak: the composer listens, with a timer in place of the hint
    var out = $('.k-composer__rec span'), m = $('.k-composer__mic');
    if (composer.hasAttribute('data-recording')) { composer.removeAttribute('data-recording'); clearInterval(recTimer); m.setAttribute('aria-label', 'Speak'); m.setAttribute('data-tip', 'Speak'); return; }
    var s = 0; composer.setAttribute('data-recording', ''); out.textContent = '0:00'; m.setAttribute('aria-label', 'Stop listening'); m.setAttribute('data-tip', 'Stop listening');
    recTimer = setInterval(function () { s++; out.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  }
  var booted = false;
  document.addEventListener('shell:view', function () {   // Simple and Technical: the same brief and map, a crossfade with a 2px blur
    refresh();
    if (booted && !RM) [$('.s-iv2-doc'), board].forEach(function (el) { el.animate({ opacity: [0.2, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' }); });
  });
  document.addEventListener('shell:panes', function () {   // a pane folded or opened: Cinder leaves what went out of sight, the map redraws
    briefPerches();
    var perch = cinder.state().perch;
    if (perch && !shown(perch)) { ++cgen; cinderBusy = false; cinder.home(); cinder.mood(current && !ready ? 'listening' : 'idle'); }
    requestAnimationFrame(function () { layout(); ghostLine(); if (!cinderBusy && atHome()) waitBy(); });
  });
  if ('ResizeObserver' in window) {
    new ResizeObserver(function () { setLayout(); }).observe(panel);
    new ResizeObserver(function () { layout(); }).observe(mapEl);
  }

  /* ---------------- first paint: nothing moves ---------------- */
  setLayout(); setTab(onPhone() ? 'brief' : 'map');
  instant = true;
  setLeft(); ask(ORDER[0]);
  cinder.mood('listening');
  if (location.hash === '#ready') (async function () { await answer(1); await answer(0); await answer(0); instant = false; cinder.mood('idle'); })();
  else instant = false;
  document.addEventListener('DOMContentLoaded', function () {
    setLayout(); refresh();
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'instant' });
    requestAnimationFrame(function () { booted = true; });
    if (location.hash !== '#ready') setTimeout(function () { if (!cinderBusy && atHome()) waitBy(); }, 900);   // a beat after the page settles, Cinder goes to sit by the question
  });
  if (document.fonts) document.fonts.ready.then(layout);
  window.__iv2 = { M: M, R: R, cinder: cinder, layout: layout, state: function () { return { at: at, current: current, ready: ready, layout: box.dataset.layout, tab: box.dataset.tab }; } };
})();
