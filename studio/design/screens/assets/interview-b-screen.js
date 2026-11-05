/* Studio screens: the interview, direction B "Focus on what's being decided" (interview-b.html).
   The panel shows only the part of the brief the current question decides, drawn large. Hovering or focusing an answer
   (or typing one) previews its effect there as a ghost; choosing it makes it solid with the heat tint, then the panel
   crossfades to the next part. Dots along the bottom stand for the brief's ten parts; a done dot revisits its part.
   "Read the whole brief" opens it in a side sheet. Once the brief is ready the panel sums the app up, with "Plan it".
   Harbour Clinics' data is copied from interview-brief.js. Load after kiln/bundle.js and shell.js. */
(function () {
  'use strict';
  var app = document.querySelector('.s-ivb');
  if (!app) return;
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EASE = 'cubic-bezier(.23,1,.32,1)';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cap = function (s) { s = s.trim().replace(/[.!]+$/, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  function node(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function untip(el) { [el].concat($$('[data-tip], [data-trunc]', el)).forEach(function (t) { t.dispatchEvent(new PointerEvent('pointerout', { bubbles: true })); }); }

  /* ---------------- motion ---------------- */
  function fresh(el) { el.classList.add('is-fresh'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('is-fresh'); }); }); }
  function done(a) { return a.finished.catch(function () {}); }
  function rise(el, o) {
    o = o || {};
    return done(el.animate(RM ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(4px)', 'none'] }, { duration: o.d || 200, delay: o.delay || 0, easing: EASE, fill: 'backwards' }));
  }
  function leave(el) { return done(el.animate(RM ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ['none', 'translateY(-4px)'] }, { duration: 180, easing: EASE, fill: 'forwards' })); }
  function fade(el, from) { el.animate({ opacity: [from || 0, 1] }, { duration: 120, easing: 'ease' }); }   // a preview appearing: hover speed
  var BLUR_IN = RM ? {} : { filter: ['blur(2px)', 'blur(0)'] }, BLUR_OUT = RM ? {} : { filter: ['blur(0)', 'blur(2px)'] };

  /* ---------------- the brief's ten parts. The weights are the real rule (ready to plan at 85); the number is never shown ---------------- */
  var PARTS = [['purpose', 'What it’s for', 'info', 8], ['roles', 'Who uses it', 'users', 12], ['records', 'What it keeps', 'archive', 16],
    ['lifecycles', 'How things move', 'flow-arrow', 12], ['rules', 'Rules', 'scales', 10], ['screens', 'Screens', 'app-window', 12],
    ['notifications', 'Notifications', 'bell-simple', 6], ['reports', 'Reports', 'chart-bar', 6], ['design', 'Look', 'palette', 10], ['demo', 'Example data', 'table', 8]];
  var PART = {}; PARTS.forEach(function (p) { PART[p[0]] = p; });
  var cov = { purpose: 100, roles: 100, records: 100, lifecycles: 61, rules: 100, screens: 0, notifications: 0, reports: 0, design: 100, demo: 0 };
  function total() { return Math.round(PARTS.reduce(function (s, p) { return s + cov[p[0]] / 100 * p[3]; }, 0)); }

  /* ---------------- Harbour Clinics ---------------- */
  var S = { missed: null, myDay: null, hears: null, demo: null, report: null, own: [], edits: {} };   // what this interview has decided
  var txt = function (id, d) { return S.edits[id] != null ? S.edits[id] : d; };
  var ROLES = [['frontDesk', 'Front desk', 'Books and checks in', 'today'], ['physio', 'Physio', 'Treats patients', 'myDay'],
    ['manager', 'Operations manager', 'Watches all clinics', 'overview'], ['patient', 'Patient', 'Books online', 'bookOnline']];
  var RECORDS = [
    { name: 'Patients', key: 'patients', own: 'Each patient sees their own', fields: [['name', 'text', 1], ['email', 'email', 1], ['phone', 'phone', 1], ['date_of_birth', 'date'], ['gp_consent', 'boolean'], ['notes', 'longText'], ['clinic_id', '→ clinics', 1]] },
    { name: 'Appointments', key: 'appointments', fields: [['patient_id', '→ patients', 1], ['clinic_id', '→ clinics', 1], ['physio', 'text', 1], ['starts_at', 'datetime', 1], ['ends_at', 'datetime', 1],
      ['kind', 'enum', 1, 3], ['status', 'enum', 1, 4, 'appt-status'], ['deposit_paid', 'boolean'], ['appointment_reminder_sent_at', 'datetime'], ['notes', 'longText']] },
    { name: 'Clinics', key: 'clinics', fields: [['name', 'text', 1], ['address', 'longText', 1], ['phone', 'phone'], ['opens_at', 'text'], ['closes_at', 'text']] },
    { name: 'Invoices', key: 'invoices', fields: [['appointment_id', '→ appointments', 1], ['amount', 'money', 1], ['paid_by', 'enum', 1, 3], ['status', 'enum', 1, 3], ['issued_on', 'date'], ['paid_on', 'date']] }];
  var APPT = [['Booked', 'BOOKED'], ['Checked in', 'CHECKED_IN'], ['Seen', 'SEEN']];
  var APPT_MOVES = [['check_in', 'Booked → Checked in', 'Front desk'], ['complete', 'Checked in → Seen', 'Physio', 'Needs a treatment note'], ['cancel', 'Booked → Cancelled', 'Front desk, Patient', 'Patients: 24 hours ahead']];
  var RULES = [['A physio can’t be booked twice at the same time', 'validation'], ['Appointments can be moved or cancelled up to 24 hours before', 'permission']];
  var ANSWERED = [
    ['What should it do?', 'Bookings, check-in and billing for six physio clinics', 'purpose'],
    ['Who will use it?', 'Front desk, physios, an ops manager and patients', 'roles'],
    ['What does it need to keep track of?', 'Patients, appointments, clinics and invoices', 'records'],
    ['How does an appointment go from booked to done?', 'Booked, checked in, seen. Or cancelled', 'lifecycles'],
    ['What must never happen?', 'A physio booked twice at once, or changes in the last 24 hours', 'rules'],
    ['What should Harbour Clinics feel like?', 'Clinical but warm', 'design']];
  var WHO = { frontDesk: 'the front desk', physio: 'physios', manager: 'the operations manager', patient: 'patients' };
  var TEXT = { patient: ['chat-circle', 'By text'], app: ['bell-simple', 'In the app'] };
  var EX = { patients: 'Amina Yusuf, Tom Okafor, Lena Brandt', appointments: 'Tue 10:30, Wed 9:00, Thu 14:15', clinics: 'Northside, Riverside, Old Town', invoices: '£45 paid, £60 open' };
  var EX_OURS = Object.assign({}, EX, { clinics: 'Harbour Quay, Westgate, Mill Road' });
  var EX_BUSY = Object.assign({}, EX_OURS, { appointments: '312 in November' });

  /* ---------------- the questions; each answer says what it changes in the panel ---------------- */
  function heard(s) {   // who a typed answer names
    var h = {}; if (/desk|reception/i.test(s)) h.frontDesk = TEXT.app; if (/physio/i.test(s)) h.physio = TEXT.app; if (/manager|ops/i.test(s)) h.manager = TEXT.app; if (/patient/i.test(s)) h.patient = TEXT.patient;
    return h;
  }
  var Q = {
    missed: { part: 'lifecycles', title: 'When a patient misses an appointment, what should happen?', opts: [
      { t: 'Charge a £20 fee', d: 'I’ll add it to their next invoice.', fx: ['receipt', '£20 fee on the next invoice'], rule: 'A missed appointment adds a £20 fee to the next invoice', say: 'Missed appointments now add a £20 fee.' },
      { t: 'Ask them to rebook', d: 'I’ll text them open times that week.', fx: ['chat-circle', 'We text open times'], rule: 'A missed appointment texts the patient open times that week', say: 'Missed appointments now text open times.' },
      { t: 'Flag after two misses', d: 'The front desk sees it when they next book.', fx: ['push-pin', 'Flagged after two in a row'], rule: 'Two missed appointments in a row flag the patient', say: 'Two misses in a row now flag the patient.' },
      { t: 'Decide for me', d: 'I’ll pick what most clinics do.', fx: ['chat-circle', 'We text open times'], rule: 'A missed appointment texts the patient open times that week', say: 'Most clinics ask people to rebook, so I did.' }],
      own: function (s) { return { fx: ['note-pencil', cap(s)], rule: cap(s), say: 'I wrote that into the rules.' }; } },
    screens: { part: 'screens', title: 'What should a physio see first each morning?', opts: [
      { t: 'Today’s patients, in order', d: 'I’ll list them with notes from their last visit.', page: 'list', line: 'Physios start the day on today’s patients, in order', say: 'Physios start on today’s patients.' },
      { t: 'Their week', d: 'I’ll show a calendar of every appointment.', page: 'week', line: 'Physios start the day on a calendar of their week', say: 'Physios start on their week.' },
      { t: 'Notes still to write', d: 'I’ll put unwritten notes at the top.', page: 'notes', line: 'Physios start the day on the notes still to write', say: 'Physios start on notes still to write.' },
      { t: 'Decide for me', d: 'I’ll pick what most physios use.', page: 'list', line: 'Physios start the day on today’s patients, in order', say: 'Most physios start from today’s list.' }],
      own: function (s) { return { page: 'list', line: 'Physios start the day on ' + s.trim().replace(/[.!]+$/, ''), say: 'I made that the physio’s first screen.' }; } },
    notifications: { part: 'notifications', title: 'Who should hear when an appointment changes?', opts: [
      { t: 'The patient, by text', d: 'I’ll text them when it’s booked, moved or cancelled.', hears: { patient: TEXT.patient }, line: 'Patients get a text when an appointment changes', say: 'Patients get a text when anything changes.' },
      { t: 'The physio', d: 'I’ll tell them when their day changes.', hears: { physio: TEXT.app }, line: 'Physios hear when their day changes', say: 'Physios hear when their day changes.' },
      { t: 'Both', d: 'I’ll tell the patient and the physio.', hears: { patient: TEXT.patient, physio: TEXT.app }, line: 'Patients and physios hear when an appointment changes', say: 'Patients and physios both hear.' },
      { t: 'Decide for me', d: 'I’ll pick what most clinics do.', hears: { patient: TEXT.patient }, line: 'Patients get a text when an appointment changes', say: 'Most clinics text the patient, so I did.' }],
      own: function (s) { var h = heard(s); if (!Object.keys(h).length) h.patient = TEXT.patient; return { hears: h, line: cap(Object.keys(h).map(function (k) { return WHO[k]; }).join(' and ')) + ' hear when an appointment changes', say: 'I added that to notifications.' }; } },
    demo: { part: 'demo', skip: true, title: 'Shall I make up people and a month of appointments to try it with?', opts: [
      { t: 'Yes, make them up', d: 'I’ll make one person for each role.', ex: EX, line: 'Example data: made-up people and a month of appointments', say: 'I made up people and a month to try.' },
      { t: 'Use our clinic names', d: 'I’ll use Harbour Quay, Westgate and Mill Road.', ex: EX_OURS, line: 'Example data: your clinic names and made-up people', say: 'I used your clinic names.' },
      { t: 'Decide for me', d: 'I’ll make up a busy month across all six clinics.', ex: EX_BUSY, line: 'Example data: a busy month across all six clinics', say: 'I made up a busy month to try it with.' }],
      own: function (s) { return { ex: EX, line: 'Example data: ' + s.trim().replace(/[.!]+$/, ''), say: 'I’ll use that for the example data.' }; } },
    reports: { part: 'reports', title: 'What should the operations manager check each month?', opts: [
      { t: 'Money owed by clinic', d: 'I’ll total unpaid invoices for each clinic.', tile: ['Money owed', 'Unpaid invoices by clinic'], line: 'The operations manager checks money owed by clinic', say: 'I added money owed by clinic.' },
      { t: 'The no-show rate', d: 'I’ll compare missed appointments with booked ones.', tile: ['No-show rate', 'Missed over booked appointments'], line: 'The operations manager checks the no-show rate', say: 'I added the no-show rate.' },
      { t: 'Each physio’s caseload', d: 'I’ll count patients per physio each month.', tile: ['Caseload', 'Patients per physio each month'], line: 'The operations manager checks each physio’s caseload', say: 'I added each physio’s caseload.' },
      { t: 'Decide for me', d: 'I’ll pick what most clinic groups watch.', tile: ['No-show rate', 'Missed over booked appointments'], line: 'The operations manager checks the no-show rate', say: 'Most clinic groups watch no-shows first.' }],
      own: function (s) { return { tile: [cap(s), 'For the operations manager'], line: 'The operations manager checks ' + s.trim().replace(/[.!]+$/, ''), say: 'I added that to reports.' }; } },
  };
  var ORDER = ['missed', 'screens', 'notifications', 'demo', 'reports'];   // asked in this order; past 85 the rest wait for Keep refining
  function land(id, o) {   // what an answer decides
    if (id === 'missed') { S.missed = o; cov.lifecycles = 100; }
    if (id === 'screens') { S.myDay = o; cov.screens = 100; }
    if (id === 'notifications') { S.hears = o; cov.notifications = 100; }
    if (id === 'demo') { S.demo = o; cov.demo = 100; }
    if (id === 'reports') { S.report = o; cov.reports = 100; }
  }

  /* ---------------- Kiln markup ---------------- */
  var ARROW = I('arrow-right', 'k-i--sm k-lifecycle__arrow'), BEND = I('arrow-bend-down-right', 'k-i--sm');
  var T = {
    state: function (label, key, o) {
      o = o || {};
      return '<span class="k-lifecycle__state' + (o.final ? ' k-lifecycle__state--final' : '') + (o.ghost ? ' s-ivb-ghost' : '') + (o.cls ? ' ' + o.cls : '') + '">' + (o.icon ? I(o.icon, 'k-i--sm') : '') +
        '<span class="k-lifecycle__label" data-trunc>' + esc(label) + '</span>' + (key ? '<span class="k-lifecycle__key">' + key + '</span>' : '') + (o.final ? '<span class="k-sr">(final)</span>' : '') + '</span>';
    },
    flow: function (steps, big) {
      return '<ol class="k-lifecycle__flow' + big + '" aria-label="States">' + steps.map(function (s, i) {
        var last = i === steps.length - 1; return '<li class="k-lifecycle__step">' + T.state(s[0], s[1], { final: last }) + (last ? '' : ARROW) + '</li>';
      }).join('') + '</ol>';
    },
    move: function (m, cls) {
      return '<li class="k-lifecycle__move' + (cls ? ' ' + cls : '') + '"><span class="k-lifecycle__mkey">' + m[0] + '</span><span class="k-lifecycle__mpath">' + m[1] + '</span><span class="k-lifecycle__who">' + m[2] +
        (m[3] != null ? '<span class="k-lifecycle__guard">' + esc(m[3]) + '</span>' : '') + '</span></li>';
    },
    moves: function (rows) { return '<ul class="k-lifecycle__moves" aria-label="Moves"><li class="k-lifecycle__move k-lifecycle__move--head"><span>Move</span><span>From → to</span><span>Who</span></li>' + rows + '</ul>'; },
    chip: function (r) {
      return '<button type="button" class="k-rolechip" data-sheet="roles"><span class="k-rolechip__name">' + r[1] + '</span><span class="k-rolechip__does" data-trunc>' + r[2] + '</span><span class="k-rolechip__meta" data-trunc>' + r[0] + ' · ' + r[3] + '</span></button>';
    },
    field: function (f) {   // [key, type, required, enum count]
      var rel = f[1].charAt(0) === '→';
      return '<li class="k-recordcard__field"><span class="k-recordcard__fkey" data-trunc>' + f[0] + '</span><span class="k-recordcard__ftype' + (rel ? ' k-recordcard__ftype--rel' : '') + '">' + f[1] +
        (f[3] ? ' <span class="k-recordcard__fnote">· ' + (f[4] === 'appt-status' && S.missed ? 5 : f[3]) + '</span>' : '') + '</span>' +
        (f[2] ? '<span class="k-recordcard__req">' + I('check', 'k-i--sm') + '<span class="k-sr">Required</span></span>' : '<span></span>') + '</li>';
    },
    record: function (r, ex) {   // ex: undefined (no line), '' (a line waiting for a preview) or the example records
      return '<li><article class="k-recordcard" data-rec="' + r.key + '"><button type="button" class="k-recordcard__head" data-sheet="records"><span class="k-recordcard__name">' + r.name + '</span><span class="k-recordcard__key">' + r.key + '</span></button>' +
        '<p class="k-recordcard__sub"><span><span class="k-num">' + r.fields.length + '</span> details</span>' +
        (r.own ? '<span class="k-recordcard__own" data-tip="' + r.own + '">' + I('lock-simple', 'k-i--sm') + '<span class="k-sr">' + r.own + '</span></span>' : '') + '</p>' +
        (ex != null ? '<p class="k-recordcard__sub' + (ex ? '' : ' s-ivb-hide') + '"><span class="s-ivb-ex" data-trunc>' + esc(ex) + '</span></p>' : '') +
        '<ul class="k-recordcard__fields" aria-label="Details">' + r.fields.map(T.field).join('') + '</ul></article></li>';
    },
    tile: function (t, o) {   // [title, sub, tech]
      o = o || {};
      var tag = o.ghost ? 'div' : 'button';
      return '<li><' + tag + (o.ghost ? '' : ' type="button" data-sheet="' + (o.sheet || 'reports') + '"') + ' class="k-briefsection__tile' + (o.ghost ? ' s-ivb-ghost' : '') + '">' +
        '<span class="k-briefsection__tile-title">' + esc(t[0]) + '</span><span class="k-briefsection__tile-sub" data-trunc>' + esc(t[1]) + '</span>' +
        (t[2] ? '<span class="k-briefsection__tile-tech" data-trunc>' + t[2] + '</span>' : '') + '</' + tag + '></li>';
    },
    answered: function (a) {
      return '<button class="k-answered" data-shows="' + a[2] + '">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + esc(a[0]) + '</span><span class="k-answered__a">' + esc(a[1]) + '</span></span></button>';
    },
    kbd: function (keys, what) { return keys.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join(keys[0] === '1' ? '–' : '') + '<span>' + what + '</span>'; },
  };

  /* ---------------- the panel's topics: one part of the brief, large ---------------- */
  function fxInner(o) { return o ? I(o.fx[0], 'k-i--sm') + '<span class="k-lifecycle__label" data-trunc>' + esc(o.fx[1]) + '</span>' : I('question', 'k-i--sm') + '<span class="k-sr">Not decided yet</span>'; }
  function appointments(ask) {
    var m = S.missed, big = ' s-ivb-big', row = '';
    if (ask) row = '<div class="k-lifecycle__branch s-ivb-missed' + big + '">' + BEND + T.state('Missed', 'MISSED', { ghost: 1, cls: 's-ivb-mst' }) + ARROW + '<span class="k-lifecycle__state s-ivb-ghost s-ivb-fx">' + fxInner(null) + '</span></div>';
    else if (m) row = '<div class="k-lifecycle__branch' + big + '">' + BEND + T.state('Missed', 'MISSED', { final: 1 }) + ARROW + T.state(m.fx[1], '', { icon: m.fx[0] }) + '</div>';
    var moves = APPT_MOVES.map(function (x) { return T.move(x); }).join('') +
      (ask ? T.move(['mark_missed', 'Booked → Missed', 'Front desk', ''], 's-ivb-mmove s-ivb-ghostrow s-ivb-hide') : m ? T.move(['mark_missed', 'Booked → Missed', 'Front desk', m.fx[1]]) : '');
    return '<div class="k-lifecycle"><h4 class="k-lifecycle__title' + big + '">Appointments</h4>' + T.flow(APPT, big) +
      '<div class="k-lifecycle__branch' + big + '">' + BEND + '<span>From Booked</span>' + T.state('Cancelled', 'CANCELLED', { final: 1 }) + '</div>' + row + T.moves(moves) + '</div>';
  }
  function invoices() {
    return '<div class="k-lifecycle"><h4 class="k-lifecycle__title s-ivb-big">Invoices</h4>' + T.flow([['Open', 'OPEN'], ['Paid', 'PAID']], ' s-ivb-big') +
      '<div class="k-lifecycle__branch s-ivb-big">' + BEND + '<span>From Open</span>' + T.state('Written off', 'WRITTEN_OFF', { final: 1 }) + '</div>' +
      T.moves(T.move(['record_payment', 'Open → Paid', 'Front desk']) + T.move(['write_off', 'Open → Written off', 'Operations manager', 'Needs a note'])) + '</div>';
  }
  var SKETCH = {   // My day, drawn small in Harbour Clinics' colours: [kind, height, rows or heading]
    none: [['list', 100, 0]], list: [['list', 100, 5]], week: [['table', 100]], notes: [['kpis', 32], ['list', 64, 3]] };
  var HERO = { none: 'My day', list: 'Today, 8 patients', week: 'This week', notes: '3 notes to write' };
  function real(s) {
    var x = '', W = [[46, 14], [38, 18], [52, 12], [34, 16], [44, 14]];
    if (s[0] === 'nav') return '<div class="k-pagesketch__real k-pagesketch__real--nav"><i class="k-pagesketch__d-pr" style="width:28px;height:6px"></i><i style="width:16px"></i><i style="width:16px"></i><i style="width:16px"></i><span class="k-pagesketch__d-av"></span></div>';
    if (s[0] === 'hero') return '<div class="k-pagesketch__real k-pagesketch__real--hero"><b>' + s[2] + '</b><i style="width:36%"></i></div>';
    if (s[0] === 'kpis') return '<div class="k-pagesketch__real k-pagesketch__real--kpis">' + [0, 1, 2].map(function () { return '<span><i style="width:50%"></i><i class="k-pagesketch__d-pr" style="width:30%"></i></span>'; }).join('') + '</div>';
    if (s[0] === 'list') { for (var i = 0; i < s[2]; i++) x += '<div class="k-pagesketch__row"><span class="k-pagesketch__d-av"></span><i style="width:' + W[i][0] + '%"></i><i style="width:' + W[i][1] + '%"></i></div>'; return '<div class="k-pagesketch__real k-pagesketch__real--list">' + x + '</div>'; }
    for (var j = 0; j < 6; j++) x += '<div class="k-pagesketch__row"><i></i><i></i><i></i><i></i><i></i></div>';   // the week: five days
    return '<div class="k-pagesketch__real k-pagesketch__real--table">' + x + '</div>';
  }
  function canvas(kind) {
    kind = kind || 'none';
    var secs = [['nav', 16], ['hero', 28, HERO[kind]]].concat(SKETCH[kind]);
    return secs.map(function (s) { return '<div class="k-pagesketch__sec" data-state="drawn" style="--k-h:' + s[1] + 'px"><div class="k-pagesketch__sk"><i style="width:40%"></i></div>' + real(s) + '</div>'; }).join('') +
      '<div class="k-pagesketch__shot">' + secs.map(function (s) { return '<div style="--k-h:' + s[1] + 'px">' + real(s) + '</div>'; }).join('') + '</div>';
  }
  function sketch(kind) {
    return '<article class="k-pagesketch s-ivb-sketch" data-state="ready" aria-label="My day page">' +
      '<span class="k-pagesketch__glow" aria-hidden="true"></span>' +
      '<header class="k-pagesketch__head"><h4 class="k-pagesketch__name"><span class="k-pagesketch__s">My day</span><span class="k-pagesketch__t">/my-day</span></h4></header>' +
      '<div class="k-pagesketch__canvas" aria-hidden="true">' + canvas(kind) + '</div>' +
      '<div class="k-pagesketch__foot"><span class="k-pagesketch__f k-pagesketch__f--writing"><span class="k-mono">physio → /my-day</span></span><span class="k-pagesketch__f k-pagesketch__f--ready"><span class="k-mono">physio → /my-day</span></span></div></article>';
  }
  function hearsInner(h) { return h ? I(h[0], 'k-i--sm') + '<span>' + h[1] + '</span>' : ''; }
  function people(hears, label) {
    return '<ul class="s-ivb-people" aria-label="' + label + '">' + ROLES.map(function (r) {
      var h = hears && hears[r[0]];
      return '<li data-role="' + r[0] + '"' + (h ? ' data-hears' : '') + '>' + T.chip(r) + (hears ? '<span class="s-ivb-hears">' + hearsInner(h) + '</span>' : '') + '</li>';
    }).join('') + '</ul>';
  }
  function rulesList() {
    var r = RULES.map(function (x, i) { return [txt('rule' + i, x[0]), x[1]]; });
    if (S.missed) r.push([txt('rule-missed', S.missed.rule), 'automation']);
    S.own.forEach(function (x, i) { r.push([txt('own' + i, x), 'validation']); });
    return r;
  }
  var TOPIC = {
    purpose: { cls: 'narrow', html: function () { return '<div><p class="s-ivb-name">' + esc(txt('name', 'Harbour Clinics')) + '</p><p class="s-ivb-lede">' + esc(txt('lede', 'Bookings, check-in and billing for a group of six physiotherapy clinics.')) + '</p></div>'; } },
    roles: { html: function () { return people(null, 'Who uses it'); } },
    records: { html: function () { return '<ul class="k-recordcards">' + RECORDS.map(function (r) { return T.record(r); }).join('') + '</ul>'; } },
    lifecycles: { cls: 'narrow',
      html: function (ask) { return appointments(ask) + (ask ? '' : invoices()); },
      preview: function (el, o) {
        var fx = $('.s-ivb-fx', el), mv = $('.s-ivb-mmove', el);
        untip(fx); fx.innerHTML = fxInner(o); if (o) fade(fx);
        mv.classList.toggle('s-ivb-hide', !o); $('.k-lifecycle__guard', mv).textContent = o ? o.fx[1] : '';
      },
      commit: function (el) {
        var row = $('.s-ivb-missed', el), st = $('.s-ivb-mst', row);
        st.classList.add('k-lifecycle__state--final'); st.insertAdjacentHTML('beforeend', '<span class="k-sr">(final)</span>');
        $$('.s-ivb-ghost', row).forEach(function (s) { s.classList.remove('s-ivb-ghost'); fresh(s); });
        $('.s-ivb-mmove', el).classList.remove('s-ivb-ghostrow');
      } },
    rules: { cls: 'narrow', html: function () {
      return '<ul class="k-briefsection__list">' + rulesList().map(function (r) { return '<li class="k-briefsection__item"><span>' + esc(r[0]) + '<span class="k-briefsection__kind">' + r[1] + '</span></span></li>'; }).join('') + '</ul>';
    } },
    screens: { cls: 'fit',
      html: function (ask) { return sketch(ask ? null : S.myDay.page); },
      preview: function (el, o) { var c = $('.k-pagesketch__canvas', el); c.innerHTML = canvas(o && o.page); if (o) fade(c, .4); },
      commit: function (el) { var t = $('.k-pagesketch', el); t.dataset.state = 'writing'; setTimeout(function () { t.dataset.state = 'ready'; }, 520); } },
    notifications: {
      html: function (ask) { return people(ask ? {} : S.hears.hears, 'Who hears when an appointment changes'); },
      preview: function (el, o) {
        var ul = $('.s-ivb-people', el); ul.toggleAttribute('data-preview', !!o);
        $$('li', ul).forEach(function (li) {
          var h = o && o.hears[li.dataset.role], line = $('.s-ivb-hears', li);
          li.toggleAttribute('data-hears', !!h); line.innerHTML = hearsInner(h); if (h) fade(line);
        });
      },
      commit: function (el) { var ul = $('.s-ivb-people', el); ul.removeAttribute('data-preview'); $$('li[data-hears] .k-rolechip', ul).forEach(fresh); } },
    reports: { cls: 'small',
      html: function (ask) { return '<ul class="k-briefsection__tiles s-ivb-tiles">' + (ask ? '<li><div class="k-briefsection__tile s-ivb-ghost s-ivb-rt"></div></li>' : T.tile(S.report.tile.concat(['roles: manager']))) + '</ul>'; },
      preview: function (el, o) {
        var t = $('.s-ivb-rt', el); untip(t);
        t.innerHTML = o ? '<span class="k-briefsection__tile-title">' + esc(o.tile[0]) + '</span><span class="k-briefsection__tile-sub" data-trunc>' + esc(o.tile[1]) + '</span><span class="k-briefsection__tile-tech">roles: manager</span>'
          : '<span class="k-briefsection__tile-title">' + I('question', 'k-i--sm') + '<span class="k-sr">Not decided yet</span></span><span class="k-briefsection__tile-sub">&nbsp;</span>';
        if (o) fade(t);
      },
      commit: function (el) { var t = $('.s-ivb-rt', el); t.classList.remove('s-ivb-ghost'); fresh(t); } },
    design: { cls: 'narrow', html: function () {
      return '<div class="s-ivb-design"><p class="s-ivb-lede">' + esc(txt('look', 'Clinical but warm: white space, a soft teal accent and large touch targets')) + '</p>' + swatches() + '</div>';
    } },
    demo: {
      html: function (ask) { return '<ul class="k-recordcards s-ivb-cards">' + RECORDS.map(function (r) { return T.record(r, ask ? '' : S.demo.ex[r.key]); }).join('') + '</ul>'; },
      preview: function (el, o) {
        var ul = $('.s-ivb-cards', el); ul.toggleAttribute('data-preview', !!o);
        $$('.k-recordcard', ul).forEach(function (c) { var ex = $('.s-ivb-ex', c); untip(ex); ex.textContent = o ? o.ex[c.dataset.rec] : ''; ex.parentNode.classList.toggle('s-ivb-hide', !o); if (o) fade(ex); });
      },
      commit: function (el) { $('.s-ivb-cards', el).removeAttribute('data-preview'); $$('.k-recordcard', el).forEach(fresh); } },
  };
  function swatches() {
    return '<div class="k-briefsection__swatches">' + [['Canvas', '#F6F8F7'], ['Ink', '#14211F'], ['Accent', '#1F7A6D']].map(function (s) {
      return '<span class="k-briefsection__swatch" style="--k-swatch:' + s[1] + '"><span class="k-briefsection__chip"></span>' + s[0] + '<span class="k-briefsection__hex">' + s[1] + '</span></span>';
    }).join('') + '</div><p class="k-briefsection__facts">Fraunces and Inter · Comfortable spacing · Rounded corners</p>';
  }
  function summaryLines() {
    var l = ['The front desk books, checks in and takes payment'];
    l.push(S.myDay ? S.myDay.line : 'Physios start the day on today’s patients, in order');
    l.push('Patients book online');
    if (S.hears) l.push(S.hears.line);
    if (S.missed) l.push(txt('rule-missed', S.missed.rule));
    S.own.forEach(function (x, i) { l.push(txt('own' + i, x)); });
    if (S.demo) l.push(S.demo.line);
    if (S.report) l.push(S.report.line);
    return l;
  }
  function summary() {
    var more = ORDER.some(function (k) { return !asked[k]; });
    return '<section class="s-ivb-topic s-ivb-topic--narrow s-ivb-summary" data-part="summary" aria-label="Ready to plan">' +
      '<div><h2 class="s-ivb-name">' + esc(txt('name', 'Harbour Clinics')) + '</h2><p class="s-ivb-lede">' + esc(txt('lede', 'Bookings, check-in and billing for a group of six physiotherapy clinics.')) + '</p></div>' +
      '<ul class="k-briefsection__list">' + summaryLines().map(function (x) { return '<li class="k-briefsection__item"' + (x === S.own[S.own.length - 1] ? ' data-new' : '') + '><span>' + esc(x) + '</span></li>'; }).join('') + '</ul>' +
      '<div class="s-ivb-acts"><button type="button" class="k-btn k-btn--primary" data-plan><span class="k-btn__label">Plan it<span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span></button>' +
      (more ? '<button type="button" class="k-btn k-btn--ghost" data-refine><span class="k-btn__label">Keep refining</span></button>' : '') + '</div></section>';
  }
  function topicHtml(part, ask) {
    if (part === 'summary') return summary();
    var p = PART[part], t = TOPIC[part];
    return '<section class="s-ivb-topic' + (t.cls ? ' s-ivb-topic--' + t.cls : '') + '" data-part="' + part + '" aria-label="' + p[1] + '">' +
      '<h3 class="k-briefsection__label">' + I(p[2]) + '<span>' + p[1] + '</span></h3>' + t.html(ask) + '</section>';
  }

  /* ---------------- state ---------------- */
  var thread = $('.s-thread'), panel = $('.s-panel'), composer = $('.k-composer'), ta = $('.k-composer__input'), hint = $('.k-composer__hint'), sendBtn = $('.k-send');
  var mood = $('.s-composer .k-cinder');
  var cur = null, busy = false, isReady = false, asked = { missed: false }, shown = null, pkey = null, count = ANSWERED.length;
  var stage, dots, sheet = null, scrim = null, opener = null;
  function cinder(m) { if (mood) mood.setAttribute('data-mood', m); }
  function home() { return cur ? Q[cur].part : isReady ? 'summary' : null; }
  function topicEl() { return stage.lastElementChild; }
  function scrollThread() { thread.scrollTo({ top: thread.scrollHeight, behavior: RM ? 'instant' : 'smooth' }); }
  function onPhone() { var t = $('.s-tabs'); return t && getComputedStyle(t).display !== 'none'; }
  function tabLive(on) {   // phones: an ember dot on the Brief tab while Studio writes there
    var b = $('[data-tab-btn="panel"]'); if (!b) return; var d = $('.k-live', b);
    if (on && !d) b.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
  }
  function setHint() {
    if (cur) { hint.innerHTML = T.kbd(['1', String(Q[cur].opts.length)], 'to answer'); ta.placeholder = 'Or answer in your own words'; }
    else if (isReady) { hint.innerHTML = T.kbd(['⌘', '↵'], 'to plan'); ta.placeholder = 'Tell me what to change'; }
    else hint.innerHTML = '';
  }

  /* ---------------- the panel: show one part, crossfading with a 2px blur ---------------- */
  function show(part, instant) {
    var ask = !!cur && Q[cur].part === part, old = $$('.s-ivb-topic:not([data-leaving])', stage), el = node(topicHtml(part, ask));
    stage.appendChild(el); shown = part; pkey = null;
    syncHead(); syncDots();
    if (ask) syncPreview();
    old.forEach(function (o) {
      untip(o); o.setAttribute('data-leaving', ''); o.setAttribute('aria-hidden', 'true'); o.style.pointerEvents = 'none';
      if (instant) { o.remove(); return; }
      done(o.animate(Object.assign({ opacity: [1, 0] }, BLUR_OUT), { duration: 180, easing: 'ease', fill: 'forwards' })).then(function () { o.remove(); });
    });
    if (!instant) el.animate(Object.assign({ opacity: [0, 1] }, BLUR_IN), { duration: 280, delay: old.length ? 120 : 0, easing: EASE, fill: 'backwards' });
    stage.scrollTop = 0;
    return el;
  }
  function syncHead() {
    var away = shown !== home();
    $('.s-ivb-panel .k-briefpanel__meta').classList.toggle('s-ivb-hide', away);
    $('.s-ivb-back').classList.toggle('s-ivb-hide', !away);
  }
  var WORD = { done: 'done', now: 'being asked', open: 'still open' };
  function syncDots() {
    $$('.s-ivb-dot', dots).forEach(function (d) {
      var k = d.dataset.part, s = cur && Q[cur].part === k ? 'now' : cov[k] >= 100 ? 'done' : 'open';
      d.dataset.state = s;
      d.setAttribute('aria-label', PART[k][1] + ', ' + WORD[s]);
      d.setAttribute('data-tip', PART[k][1] + (s === 'open' ? ' · still open' : ''));
      if (s === 'open') d.setAttribute('aria-disabled', 'true'); else d.removeAttribute('aria-disabled');
      if (k === shown) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current');
    });
  }
  function liveDot(k, on) { var d = $('.s-ivb-dot[data-part="' + k + '"]', dots); if (d) d.toggleAttribute('data-live', on); }
  function revisit(k) {
    if (!k || k === shown || busy) return;
    if (k !== home() && !(cov[k] >= 100)) return;
    if (onPhone()) { var tab = $('[data-tab-btn="panel"]'); if (tab) tab.click(); }
    show(k);
  }

  /* ---------------- previews: the answer under the pointer, then the focused one, then typed words ---------------- */
  function wanted(over) {
    var q = Q[cur], b = over || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.s-ivb-ask .k-option'));
    if (b) return { key: 'o' + b.dataset.i, o: q.opts[+b.dataset.i] };
    var v = ta.value.trim(); if (v) return { key: 't' + v, o: q.own(v) };
    return { key: '', o: null };
  }
  function syncPreview(over) {
    if (busy || !cur || $('.s-ivb-ask .k-options[data-locked]')) return;
    var w = wanted(over), part = Q[cur].part;
    if (w.key === pkey && shown === part) return;
    if (shown !== part) { if (!w.o) return; show(part); }   // a preview brings the question's part back from a revisit
    pkey = w.key;
    TOPIC[part].preview(topicEl(), w.o);
  }

  /* ---------------- the conversation ---------------- */
  var sayGen = 0;
  function say(text) {   // Studio's one line: words stream in behind an ember caret; a newer line takes over
    var m = $('[data-say]'), p = $('.k-msg__text', m), g = ++sayGen, pp = $('.s-ivb-phoneplan');
    thread.appendChild(m); if (pp) thread.appendChild(pp);
    p.textContent = ''; m.classList.add('k-msg--streaming'); m.setAttribute('aria-busy', 'true');
    var caret = node('<span class="k-msg__caret" aria-hidden="true"></span>'); p.appendChild(caret);
    var words = text.split(' '), i = 0;
    (function next() {
      if (g !== sayGen) return;
      if (i < words.length) { var w = document.createElement('span'); w.className = 'k-msg__w'; w.textContent = words[i] + (i < words.length - 1 ? ' ' : ''); p.insertBefore(w, caret); i++; setTimeout(next, 40); }
      else { m.classList.remove('k-msg--streaming'); caret.remove(); m.removeAttribute('aria-busy'); }
    })();
  }
  function fold(a) {   // an answer joins the folded line
    $('[data-count]').textContent = ++count;
    var row = node(T.answered(a)); $('.s-ivb-list').appendChild(row);
  }
  function ask(id, instant) {
    var q = Q[id]; cur = id;
    var pp = $('.s-ivb-phoneplan'); if (pp) pp.remove();
    var el = node('<div class="k-question s-ivb-ask" data-q="' + id + '"><h2 class="k-question__title">' + q.title + '</h2><div class="k-options">' + q.opts.map(function (o, i) {
        return '<button class="k-option" aria-pressed="false" data-i="' + i + '"><span class="k-kbd k-kbd--hint">' + (i + 1) + '</span><span><span class="k-option__title">' + o.t + '</span><span class="k-option__desc">' + o.d + '</span></span>' + I('check', 'k-option__tick') + '</button>';
      }).join('') + '</div>' + (q.skip ? '<div class="k-question__foot"><button class="k-btn k-btn--ghost k-btn--sm" data-skip><span class="k-btn__label">Skip for now</span></button></div>' : '') + '</div>');
    thread.appendChild(el);
    if (!instant) { rise($('.k-question__title', el), { d: 220 }); $$('.k-option, .k-question__foot', el).forEach(function (o, i) { rise(o, { d: 220, delay: 60 + i * 35 }); }); }
    show(q.part, instant); cinder('listening'); setHint(); scrollThread();
  }
  async function answer(i, text) {   // i: the option, -1 with the person's own words, or 'skip'
    if (busy || !cur) return;
    var id = cur, q = Q[id], el = $('.s-ivb-ask'), skip = i === 'skip', o = skip ? null : i >= 0 ? q.opts[i] : q.own(text);
    busy = true; asked[id] = true;
    var opts = $('.k-options', el);
    if (i >= 0) opts.children[i].setAttribute('aria-pressed', 'true');
    opts.setAttribute('data-locked', '');
    if (!skip) {   // the preview turns solid, with the heat tint, then settles
      cinder('working'); tabLive(true);
      if (shown !== q.part) show(q.part, true);
      var t = topicEl(); TOPIC[q.part].preview(t, o); TOPIC[q.part].commit(t, o);
      land(id, o); liveDot(q.part, true);
    }
    var nextId = ORDER.filter(function (k) { return !asked[k]; })[0], enough = total() >= 85 || !nextId;
    if (!RM) await wait(140);
    await leave(el); untip(el); el.remove(); cur = null; setHint();
    fold([q.title, skip ? 'Skipped' : i >= 0 ? o.t : cap(text), q.part]);
    say(skip ? 'I left it for now.' : enough ? 'That’s enough to plan.' : o.say);
    await wait(skip ? 240 : 640);
    tabLive(false); liveDot(q.part, false);
    busy = false;
    if (enough) ready(); else ask(nextId);
  }
  function ready(instant) {
    isReady = true; cur = null; show('summary', instant); cinder('idle'); setHint();
    if (!$('.s-ivb-phoneplan')) thread.appendChild(node('<div class="s-ivb-phoneplan"><button type="button" class="k-btn k-btn--primary" data-plan><span class="k-btn__label">Plan it</span></button></div>'));
    else thread.appendChild($('.s-ivb-phoneplan'));
  }
  function refine() {
    if (busy || cur) return;
    var id = ORDER.filter(function (k) { return !asked[k]; })[0]; if (!id) return;
    say('Here’s what I’d ask next.'); ask(id);
  }
  async function own(text) {   // words with no question open: a change, written as a rule
    if (busy) return; busy = true; cinder('working');
    S.own.push(cap(text)); fold(['Change', cap(text), 'rules']);
    say('I added that to the rules.');
    await wait(320);
    busy = false;
    var li = $('[data-new]', show('summary'));
    if (li) rise(li, { delay: 200 });
    cinder('idle');
  }
  function send() {
    var v = ta.value.trim(); if (!v || busy) return;
    ta.value = ''; sendBtn.disabled = true;
    if (cur) answer(-1, v); else if (isReady) own(v);
  }
  var planning = false;
  async function plan(b) {
    b = b || $('.s-ivb-summary [data-plan]'); if (!b || planning || busy) return;
    planning = true; cinder('working'); hint.innerHTML = '';
    Kiln.swap(b, I('check') + 'Planning');
    await wait(900);
    Shell.go('planning.html');
  }

  /* ---------------- the whole brief, in a side sheet (BriefPanel markup; pieces edit in place) ---------------- */
  var B = {
    piece: function (id, label, text, o) {
      o = o || {};
      return '<div class="k-briefpiece' + (o.cls ? ' ' + o.cls : '') + '" data-state="written" data-id="' + id + '" data-edit="' + (o.edit || 'textarea') + '" data-label="' + label + '">' +
        '<button type="button" class="k-briefpiece__body"><span class="k-sr">Edit ' + label.toLowerCase() + ': </span><span class="k-briefpiece__text">' + esc(text) + '</span>' +
        (o.kind ? '<span class="k-briefsection__kind">' + o.kind + '</span>' : '') + I('pencil-simple', 'k-i--sm k-briefpiece__hint') + '</button></div>';
    },
    item: function (id, label, text, kind) { return '<li class="k-briefsection__item">' + B.piece(id, label, text, { kind: kind }) + '</li>'; },
    sec: function (key, body) {
      var p = PART[key] || [key, 'Open questions', 'question'];
      return '<section class="k-briefsection" data-sec="' + key + '"><div class="k-briefsection__row"><h3 class="k-briefsection__label">' + I(p[2]) + '<span>' + p[1] + '</span></h3><div class="k-briefsection__content">' + body + '</div></div></section>';
    },
  };
  function briefHtml() {
    var tiles = function (list, sheetKey) { return '<ul class="k-briefsection__tiles">' + list.map(function (t) { return T.tile(t, { sheet: sheetKey }); }).join('') + '</ul>'; };
    var rules = rulesList(), ids = ['rule0', 'rule1'].concat(S.missed ? ['rule-missed'] : [], S.own.map(function (x, i) { return 'own' + i; }));
    var secs = [
      B.sec('roles', '<ul class="k-briefsection__chips">' + ROLES.map(function (r) { return '<li>' + T.chip(r) + '</li>'; }).join('') + '</ul>'),
      B.sec('records', '<ul class="k-recordcards">' + RECORDS.map(function (r) { return T.record(r, S.demo ? S.demo.ex[r.key] : undefined); }).join('') + '</ul>'),
      B.sec('lifecycles', appointments(false).replace(/ s-ivb-big/g, '') + invoices().replace(/ s-ivb-big/g, '')),
      B.sec('rules', '<ul class="k-briefsection__list">' + rules.map(function (r, i) { return B.item(ids[i], 'Rule', r[0], r[1]); }).join('') + '</ul>'),
      S.myDay ? B.sec('screens', tiles([['Today, by clinic', 'Front desk', 'dashboard'], [S.myDay.line.replace('Physios start the day on ', '').replace(/^./, function (c) { return c.toUpperCase(); }), 'Physio', S.myDay.page],
        ['Patients and appointments', 'Front desk', 'list'], ['All six clinics this week', 'Operations manager', 'dashboard'], ['Clinics and opening hours', 'Operations manager', 'list'], ['Book online', 'Patient', 'public']], 'screens')) : '',
      S.hears ? B.sec('notifications', '<ul class="k-briefsection__list">' + B.item('note', 'Notification', txt('note', S.hears.line)) + '</ul>') : '',
      S.report ? B.sec('reports', tiles([S.report.tile.concat(['roles: manager'])], 'reports')) : '',
      B.sec('design', B.piece('look', 'Look', txt('look', 'Clinical but warm: white space, a soft teal accent and large touch targets')) + swatches()),
      S.demo ? B.sec('demo', tiles([['Priya Shah', 'Front desk', 'role: frontDesk'], ['Tom Reilly', 'Physio', 'role: physio'], ['Ana Costa', 'Operations manager', 'role: manager'], ['Jamie Hart', 'Patient', 'role: patient']], 'demo')) : '',
      B.sec('open', '<ul class="k-briefsection__list">' + B.item('open0', 'Question', txt('open0', 'Does each clinic set its own opening hours?')) + B.item('open1', 'Question', txt('open1', 'Can a physio work at more than one clinic?')) + '</ul>'),
    ];
    return '<div class="k-briefpanel"><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 1</span>' +
      '<button type="button" class="k-iconbtn" data-close aria-label="Close" data-tip="Close" data-tip-kbd="Esc">' + I('x') + '</button></header>' +
      '<div class="k-briefpanel__body"><div class="k-briefpanel__intro"><h1 class="k-briefpanel__name">' + B.piece('name', 'Name', txt('name', 'Harbour Clinics'), { cls: 'k-briefpiece--name', edit: 'input' }) + '</h1>' +
      '<div class="k-briefpanel__lede">' + B.piece('lede', 'One line', txt('lede', 'Bookings, check-in and billing for a group of six physiotherapy clinics.'), { cls: 'k-briefpiece--lede' }) + '</div></div>' +
      secs.join('') + '</div></div>';
  }
  function openSheet(sec) {
    if (sheet) return;
    opener = document.activeElement;
    var left = $('.s-body').classList.contains('is-swapped') && !onPhone();
    scrim = node('<div class="s-ivb-scrim" data-close></div>');
    sheet = node('<div class="s-ivb-sheet" role="dialog" aria-modal="true" aria-label="The whole brief"' + (left ? ' data-side="left"' : '') + '>' + briefHtml() + '</div>');
    document.body.appendChild(scrim); document.body.appendChild(sheet); app.inert = true;
    requestAnimationFrame(function () { scrim.setAttribute('data-open', ''); sheet.setAttribute('data-open', ''); });
    var at = sec && $('[data-sec="' + sec + '"]', sheet), body = $('.k-briefpanel__body', sheet);
    if (at) body.scrollTop = at.offsetTop - 16;
    $('.k-briefpanel__head [data-close]', sheet).focus();
  }
  function closeSheet() {
    if (!sheet) return;
    var s = sheet, c = scrim; sheet = scrim = null;
    untip(s); s.removeAttribute('data-open'); c.removeAttribute('data-open'); app.inert = false;
    setTimeout(function () { s.remove(); c.remove(); }, RM ? 0 : 200);
    if (shown) show(shown, true);   // edits made in the sheet show in the panel
    (opener && opener.isConnected ? opener : $('[data-read]')).focus();
  }
  /* BriefPiece editing, as in the brief: Save and Cancel, ↵ and Esc */
  var KB = function (k) { return '<span class="k-kbds k-kbds--hint"><span class="k-kbd">' + k + '</span></span>'; };
  function openEditor(p) {
    var textEl = $('.k-briefpiece__text', p), ed = $('.k-briefpiece__editor', p);
    if (!ed) { ed = document.createElement('div'); ed.className = 'k-briefpiece__editor'; p.appendChild(ed); }
    ed.innerHTML = (p.dataset.edit === 'input' ? '<input class="k-input" type="text">' : '<textarea class="k-input" rows="2"></textarea>') +
      '<div class="k-briefpiece__actions"><button type="button" class="k-btn k-btn--primary k-btn--sm" data-act="save"><span class="k-btn__label">Save' + KB('↵') + '</span></button>' +
      '<button type="button" class="k-btn k-btn--ghost k-btn--sm" data-act="cancel"><span class="k-btn__label">Cancel' + KB('Esc') + '</span></button></div>';
    var f = $('.k-input', ed); f.value = textEl.textContent.trim(); f.setAttribute('aria-label', p.dataset.label || 'Text');
    p.dataset.state = 'editing'; f.focus(); f.setSelectionRange(f.value.length, f.value.length);
  }
  function cancelEdit(p) { p.dataset.state = 'written'; $('.k-briefpiece__body', p).focus(); }
  function saveEdit(p) {
    var f = $('.k-briefpiece__editor .k-input', p), textEl = $('.k-briefpiece__text', p), v = f.value.trim();
    if (!v) {
      f.setAttribute('aria-invalid', 'true');
      if (!$('.k-field__error', p)) f.insertAdjacentHTML('afterend', '<span class="k-field__error">' + I('warning-circle', 'k-i--sm') + 'Write something, or press Esc to undo</span>');
      f.focus(); return;
    }
    textEl.textContent = v; S.edits[p.dataset.id] = v; p.dataset.state = 'written';
    var body = $('.k-briefpiece__body', p); fresh(body); body.focus();
    if (p.dataset.id === 'name') $$('.k-topbar__name').forEach(function (n) { n.textContent = v; });
  }

  /* ---------------- events ---------------- */
  document.addEventListener('pointerover', function (e) {
    if (!cur) return;
    var b = e.target.closest('.s-ivb-ask .k-option');
    if (b || !e.target.closest('.s-ivb-ask .k-options')) syncPreview(b);   // the gaps between answers keep the last preview
  });
  document.addEventListener('focusin', function (e) { if (cur && e.target.closest && !e.target.closest('.s-ivb-sheet')) syncPreview(); });
  document.addEventListener('focusout', function () { if (cur) setTimeout(function () { syncPreview(); }, 0); });
  document.addEventListener('click', function (e) {
    var t = e.target, c;
    if (sheet) {
      if (t.closest('[data-close]')) { closeSheet(); return; }
      if ((c = t.closest('.k-briefpiece__editor [data-act]'))) { var q = c.closest('.k-briefpiece'); if (c.dataset.act === 'save') saveEdit(q); else cancelEdit(q); return; }
      if ((c = t.closest('.k-briefpiece__body'))) { var p = c.closest('.k-briefpiece'); if (p.dataset.state === 'written') openEditor(p); }
      return;
    }
    if ((c = t.closest('.s-ivb-ask .k-option'))) { answer(+c.dataset.i); return; }
    if (t.closest('[data-skip]')) { answer('skip'); return; }
    if ((c = t.closest('[data-plan]'))) { plan(c); return; }
    if (t.closest('[data-refine]')) { refine(); return; }
    if (t.closest('[data-read]')) { openSheet(); return; }
    if ((c = t.closest('[data-sheet]'))) { openSheet(c.dataset.sheet); return; }
    if (t.closest('.s-ivb-back')) { if (home()) show(home()); return; }
    if ((c = t.closest('.s-ivb-dot'))) { if (!c.getAttribute('aria-disabled')) revisit(c.dataset.part === shown ? null : c.dataset.part); return; }
    if ((c = t.closest('.s-ivb-fold'))) {
      var open = c.getAttribute('aria-expanded') !== 'true', list = $('.s-ivb-list');
      c.setAttribute('aria-expanded', String(open)); list.classList.toggle('s-ivb-hide', !open);
      if (open) $$('.k-answered', list).forEach(function (r, i) { rise(r, { delay: i * 35 }); });
      return;
    }
    if ((c = t.closest('.k-answered[data-shows]'))) { revisit(c.dataset.shows); return; }
    if (t.closest('.k-send')) { send(); return; }
    if ((c = t.closest('.k-composer__mic'))) mic();
  });
  document.addEventListener('keydown', function (e) {
    if (sheet) {
      var f = e.target.closest && e.target.closest('.k-briefpiece__editor .k-input');
      if (f) {
        var p = f.closest('.k-briefpiece');
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(p); }
        else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(p); }
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); closeSheet(); return; }
      if (e.key === 'Tab') {   // focus stays in the sheet
        var all = $$('button:not([disabled]), input, textarea', sheet).filter(function (x) { return x.offsetParent; }), first = all[0], last = all[all.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { if (isReady && !cur) { e.preventDefault(); plan(); } return; }
    if (e.target === ta) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } return; }
    if (e.key === 'Escape' && shown !== home() && home()) { show(home()); return; }
    var typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !cur || busy || !/^[1-9]$/.test(e.key)) return;
    if (+e.key <= Q[cur].opts.length) { e.preventDefault(); answer(+e.key - 1); }
  });
  ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); syncPreview(); });
  document.addEventListener('input', function (e) {
    var f = e.target; if (!f.matches || !f.matches('.k-briefpiece__editor .k-input[aria-invalid]')) return;
    f.removeAttribute('aria-invalid'); var er = $('.k-field__error', f.closest('.k-briefpiece__editor')); if (er) er.remove();
  });
  var recTimer = 0;
  function mic() {   // Speak: the composer listens, with a timer in place of the hint
    var out = $('.k-composer__rec span'), m = $('.k-composer__mic');
    if (composer.hasAttribute('data-recording')) { composer.removeAttribute('data-recording'); clearInterval(recTimer); m.setAttribute('aria-label', 'Speak'); m.setAttribute('data-tip', 'Speak'); return; }
    var s = 0; composer.setAttribute('data-recording', ''); out.textContent = '0:00'; m.setAttribute('aria-label', 'Stop listening'); m.setAttribute('data-tip', 'Stop listening');
    recTimer = setInterval(function () { s++; out.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  }
  var booted = false;
  document.addEventListener('shell:view', function () {   // Simple and Technical: the same part in other words, a crossfade with a 2px blur
    if (!booted || RM) return;
    [topicEl(), sheet && $('.k-briefpanel__body', sheet)].forEach(function (el) { if (el) el.animate(Object.assign({ opacity: [0.2, 1] }, BLUR_IN), { duration: 200, easing: 'ease' }); });
  });

  /* ---------------- mount: nothing moves on first paint ---------------- */
  panel.innerHTML = '<div class="k-briefpanel s-ivb-panel"><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 1</span>' +
    '<button type="button" class="k-btn k-btn--ghost k-btn--sm s-ivb-back s-ivb-hide"><span class="k-btn__label">' + I('caret-left', 'k-i--sm') + 'Back</span></button>' +
    '<button type="button" class="k-btn k-btn--ghost k-btn--sm s-ivb-read" data-read><span class="k-btn__label">' + I('file-text', 'k-i--sm') + 'Read the whole brief</span></button></header>' +
    '<div class="s-ivb-stage"></div><nav class="s-ivb-dots" aria-label="The brief’s parts">' +
    PARTS.map(function (p) { return '<button type="button" class="s-ivb-dot" data-part="' + p[0] + '"></button>'; }).join('') + '</nav></div>';
  stage = $('.s-ivb-stage'); dots = $('.s-ivb-dots');
  thread.innerHTML = '<button type="button" class="k-answered s-ivb-fold" aria-expanded="false" aria-controls="s-ivb-list">' + I('check', 'k-i--sm') +
      '<span><span class="k-answered__q"><span><span class="k-num" data-count>' + count + '</span> answers</span>' + I('caret-down', 'k-i--sm') + '</span></span></button>' +
    '<div class="s-ivb-list s-ivb-hide" id="s-ivb-list">' + ANSWERED.map(T.answered).join('') + '</div>' +
    '<div class="k-msg" data-say aria-live="polite"><p class="k-msg__text">I set the look to clinical but warm.</p></div>';
  ask('missed', true);
  document.addEventListener('DOMContentLoaded', function () {
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'instant' });
    requestAnimationFrame(function () { booted = true; });
  });
})();
