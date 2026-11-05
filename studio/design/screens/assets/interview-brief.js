/* Studio screens: the interview (interview.html) and the brief ready to plan (brief-ready.html).
   One script for both: brief-ready is the interview after its last two answers, replayed without motion,
   so the two screens can never drift apart. Mounts on .s-app[data-iv="interview|ready"]; #blocking shows
   the variant where a blocking lint switches Approve off. Load after kiln/bundle.js and shell.js. */
(function () {
  'use strict';
  var app = document.querySelector('[data-iv]');
  if (!app) return;
  var RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var EASE = 'cubic-bezier(.23,1,.32,1)';
  var instant = false;          // true while brief-ready replays the interview: no waits, no motion
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var I = function (n, c) { return Kiln.icon(n, c); };
  var wait = function (ms) { return instant ? null : new Promise(function (r) { setTimeout(r, ms); }); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var cap = function (s) { s = s.trim().replace(/[.!]+$/, ''); return s.charAt(0).toUpperCase() + s.slice(1); };
  function untip(el) {   // close a tooltip whose trigger is about to go (Kiln hides it on pointerout)
    [el].concat($$('[data-tip], [data-trunc]', el)).forEach(function (t) { t.dispatchEvent(new PointerEvent('pointerout', { bubbles: true })); });
  }
  function node(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  /* ---------------- motion ---------------- */
  function fresh(el) { if (instant) return; el.classList.add('is-fresh'); requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.remove('is-fresh'); }); }); }
  function enter(el, i) {
    if (instant) return;
    if (i != null) el.style.setProperty('--k-i', i);
    el.classList.add('is-entering');
    el.addEventListener('animationend', function () { el.classList.remove('is-entering'); }, { once: true });
  }
  function rise(el, o) {
    o = o || {}; if (instant) return null;
    var k = RM ? { opacity: [0, 1] } : { opacity: [0, 1], transform: ['translateY(' + (o.y || 4) + 'px)', 'none'] };
    return el.animate(k, { duration: o.d || 200, delay: o.delay || 0, easing: EASE, fill: 'backwards' }).finished;
  }
  function leave(el) {
    if (instant) return null;
    var k = RM ? { opacity: [1, 0] } : { opacity: [1, 0], transform: ['none', 'translateY(-4px)'] };
    return el.animate(k, { duration: 180, easing: EASE, fill: 'forwards' }).finished;
  }

  /* ---------------- coverage: the ten parts and their weights (studio-shared) ---------------- */
  var DIMS = [['purpose', 'What it’s for', 8], ['roles', 'Who uses it', 12], ['records', 'What it keeps', 16], ['lifecycles', 'How things move', 12],
    ['rules', 'Rules', 10], ['screens', 'Screens', 12], ['notifications', 'Notifications', 6], ['reports', 'Reports', 6], ['design', 'Look', 10], ['demo', 'Example data', 8]];
  var cov = { purpose: 100, roles: 100, records: 100, lifecycles: 61, rules: 67, screens: 0, notifications: 0, reports: 33, design: 100, demo: 0 };
  function total() { return Math.round(DIMS.reduce(function (s, d) { return s + cov[d[0]] / 100 * d[2]; }, 0)); }
  function gap(dim) { var d = DIMS.filter(function (x) { return x[0] === dim; })[0]; return (100 - cov[dim]) / 100 * d[2]; }
  function done() { return DIMS.filter(function (d) { return cov[d[0]] >= 100; }).length; }
  function level(v) { return v >= 100 ? 'full' : v > 0 ? 'part' : 'none'; }
  function tickTo(el, to) {
    var from = parseInt(el.textContent, 10) || 0, t0 = performance.now();
    if (instant || RM || from === to) { el.textContent = to + '%'; return; }
    (function step(t) { var p = Math.min(1, (t - t0) / 280), k = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(from + (to - from) * k) + '%'; if (p < 1) requestAnimationFrame(step); })(t0);
  }
  function setCov(ch) {
    Object.keys(ch).forEach(function (k) { cov[k] = ch[k]; });
    var c = $('.k-coverage'), t = total();
    tickTo($('.k-coverage__num', c), t);
    $('.k-coverage__meter', c).style.setProperty('--k-v', t / 100);
    DIMS.forEach(function (d) { var row = $('.k-coverage__row[data-dim="' + d[0] + '"]', c); row.dataset.level = level(cov[d[0]]); $('.k-coverage__pct', row).textContent = cov[d[0]] + '%'; });
    $('[data-done]', c).textContent = done();
  }

  /* ---------------- Kiln markup ---------------- */
  var T = {
    piece: function (label, text, o) {
      o = o || {};
      return '<div class="k-briefpiece' + (o.cls ? ' ' + o.cls : '') + '" data-state="written" data-edit="' + (o.edit || 'textarea') + '" data-label="' + label + '">' +
        '<button type="button" class="k-briefpiece__body"><span class="k-sr">Edit ' + label.toLowerCase() + ': </span><span class="k-briefpiece__text">' + esc(text) + '</span>' +
        (o.kind ? '<span class="k-briefsection__kind">' + o.kind + '</span>' : '') + I('pencil-simple', 'k-i--sm k-briefpiece__hint') + '</button></div>';
    },
    item: function (label, text, kind) { return '<li class="k-briefsection__item">' + T.piece(label, text, { kind: kind }) + '</li>'; },
    raw: function (dim, what, label) {
      return '<div class="k-briefpiece" data-state="raw" data-ask="next" data-edit="textarea" data-label="' + label + '" data-raw="' + dim + '"><div class="k-briefpiece__raw">' +
        '<span class="k-briefpiece__what">' + what + '</span><button type="button" class="k-iconbtn k-iconbtn--xs k-briefpiece__ask" aria-label="Ask me about it" data-tip="Ask me about it">' + I('chat-circle') + '</button>' +
        '<span class="k-briefpiece__writing k-sr">Writing</span></div></div>';
    },
    sec: function (key, icon, label, body) {
      return '<section class="k-briefsection" data-sec="' + key + '"><div class="k-briefsection__row"><h3 class="k-briefsection__label">' + I(icon) + '<span>' + label + '</span>' +
        '<span class="k-live k-briefsection__live" aria-hidden="true"></span></h3><div class="k-briefsection__content" aria-live="polite">' + body + '</div></div></section>';
    },
    role: function (key, name, does) {
      return '<li><button type="button" class="k-rolechip" data-role="' + key + '"><span class="k-rolechip__name">' + name + '</span><span class="k-rolechip__does" data-trunc>' + does + '</span>' +
        '<span class="k-rolechip__meta" data-trunc>' + key + '</span></button></li>';
    },
    field: function (f) {   // [key, type, required, enum count, slot]
      var rel = f[1].charAt(0) === '→';
      return '<li class="k-recordcard__field"><span class="k-recordcard__fkey" data-trunc>' + f[0] + '</span><span class="k-recordcard__ftype' + (rel ? ' k-recordcard__ftype--rel' : '') + '">' + f[1] +
        (f[3] ? ' <span class="k-recordcard__fnote"' + (f[4] ? ' data-slot="' + f[4] + '"' : '') + '>· ' + f[3] + '</span>' : '') + '</span>' +
        (f[2] ? '<span class="k-recordcard__req">' + I('check', 'k-i--sm') + '<span class="k-sr">Required</span></span>' : '<span></span>') + '</li>';
    },
    record: function (r) {
      return '<li><article class="k-recordcard"><button type="button" class="k-recordcard__head"><span class="k-recordcard__name">' + r.name + '</span><span class="k-recordcard__key">' + r.key + '</span></button>' +
        '<p class="k-recordcard__sub"><span><span class="k-num">' + r.fields.length + '</span> details</span>' +
        (r.own ? '<span class="k-recordcard__own" data-tip="' + r.own + '">' + I('lock-simple', 'k-i--sm') + '<span class="k-sr">' + r.own + '</span></span>' : '') + '</p>' +
        '<ul class="k-recordcard__fields" aria-label="Details">' + r.fields.map(T.field).join('') + '</ul></article></li>';
    },
    state: function (label, key, final) {
      return '<span class="k-lifecycle__state' + (final ? ' k-lifecycle__state--final' : '') + '"><span class="k-lifecycle__label" data-trunc>' + label + '</span><span class="k-lifecycle__key">' + key + '</span>' +
        (final ? '<span class="k-sr">(final)</span>' : '') + '</span>';
    },
    move: function (m) {
      return '<li class="k-lifecycle__move"><span class="k-lifecycle__mkey">' + m[0] + '</span><span class="k-lifecycle__mpath">' + m[1] + '</span><span class="k-lifecycle__who">' + m[2] +
        (m[3] ? '<span class="k-lifecycle__guard">' + m[3] + '</span>' : '') + '</span></li>';
    },
    lifecycle: function (l) {
      return '<div class="k-lifecycle"><h4 class="k-lifecycle__title">' + l.title + '</h4><ol class="k-lifecycle__flow" aria-label="States">' +
        l.flow.map(function (s, i) { return '<li class="k-lifecycle__step">' + T.state(s[0], s[1], i === l.flow.length - 1) + (i < l.flow.length - 1 ? I('arrow-right', 'k-i--sm k-lifecycle__arrow') : '') + '</li>'; }).join('') +
        '</ol><div class="k-lifecycle__branch" data-slot="' + l.slot + '-branch">' + I('arrow-bend-down-right', 'k-i--sm') + '<span>' + l.from + '</span>' + l.branch.map(function (s) { return T.state(s[0], s[1], true); }).join('') + '</div>' +
        '<ul class="k-lifecycle__moves" aria-label="Moves" data-slot="' + l.slot + '-moves"><li class="k-lifecycle__move k-lifecycle__move--head"><span>Move</span><span>From → to</span><span>Who</span></li>' + l.moves.map(T.move).join('') + '</ul></div>';
    },
    tile: function (t) {
      return '<li><button type="button" class="k-briefsection__tile"><span class="k-briefsection__tile-title">' + esc(t[0]) + '</span><span class="k-briefsection__tile-sub" data-trunc>' + esc(t[1]) + '</span>' +
        '<span class="k-briefsection__tile-tech" data-trunc>' + t[2] + '</span></button></li>';
    },
    flag: function (lvl) {
      return '<svg class="k-i k-i--sm k-briefsection__flag k-briefsection__flag--' + lvl + '" aria-hidden="true"><use href="#ph-' + (lvl === 'blocking' ? 'warning-octagon' : 'warning') + '"/></svg>' +
        '<span class="k-sr" data-flag-sr>' + (lvl === 'blocking' ? 'Blocks planning' : 'Has advice') + '</span>';
    },
    lint: function (id, lvl, text) {
      return lvl === 'blocking'
        ? '<div class="k-lintnote k-lintnote--blocking" role="note" data-lint="' + id + '">' + I('warning-octagon') + '<div class="k-lintnote__text"><span class="k-sr">Blocks planning: </span>' + text + '</div>' +
          '<button type="button" class="k-btn k-btn--secondary k-btn--sm k-lintnote__act" data-lint-ask="' + id + '"><span class="k-btn__label">Ask me about it</span></button></div>'
        : '<div class="k-lintnote k-lintnote--advisory" role="note" data-lint="' + id + '">' + I('warning') + '<div class="k-lintnote__text"><span class="k-sr">Advice: </span>' + text + '</div>' +
          '<button type="button" class="k-iconbtn k-iconbtn--xs k-lintnote__act" aria-label="Ask me about it" data-tip="Ask me about it" data-lint-ask="' + id + '">' + I('chat-circle') + '</button></div>';
    },
    answered: function (q, a, sec) {
      return '<button class="k-answered" data-shows="' + sec + '">' + I('check', 'k-i--sm') + '<span><span class="k-answered__q" data-trunc>' + q + '</span><span class="k-answered__a">' + esc(a) + '</span></span></button>';
    },
    kbd: function (keys, what) { return keys.map(function (k) { return '<span class="k-kbd">' + k + '</span>'; }).join(keys.length === 2 && keys[0] === '1' ? '–' : '') + '<span>' + what + '</span>'; },
  };

  /* ---------------- Harbour Clinics, the brief at about 62% ---------------- */
  var RECORDS = {
    patients: { name: 'Patients', key: 'patients', own: 'Each patient sees their own', fields: [['name', 'text', 1], ['email', 'email', 1], ['phone', 'phone', 1], ['date_of_birth', 'date'], ['gp_consent', 'boolean'], ['notes', 'longText'], ['clinic_id', '→ clinics', 1]] },
    appointments: { name: 'Appointments', key: 'appointments', fields: [['patient_id', '→ patients', 1], ['clinic_id', '→ clinics', 1], ['physio', 'text', 1], ['starts_at', 'datetime', 1], ['ends_at', 'datetime', 1],
      ['kind', 'enum', 1, 3], ['status', 'enum', 1, 4, 'appt-status'], ['deposit_paid', 'boolean'], ['appointment_reminder_sent_at', 'datetime'], ['notes', 'longText']] },
    clinics: { name: 'Clinics', key: 'clinics', fields: [['name', 'text', 1], ['address', 'longText', 1], ['phone', 'phone'], ['opens_at', 'text'], ['closes_at', 'text']] },
    invoices: { name: 'Invoices', key: 'invoices', fields: [['appointment_id', '→ appointments', 1], ['amount', 'money', 1], ['paid_by', 'enum', 1, 3], ['status', 'enum', 1, 3], ['issued_on', 'date'], ['paid_on', 'date']] },
  };
  function brief() {
    return '<div class="k-briefpanel"><header class="k-briefpanel__head"><h2 class="k-sr">Brief</h2><span class="k-briefpanel__meta">Version 1</span>' +
      '<div class="k-coverage"><button type="button" class="k-coverage__trigger" aria-expanded="false" aria-haspopup="true" data-tip="Ready to plan at 85%"><b class="k-coverage__num k-num">' + total() + '%</b><span class="k-sr"> covered</span>' +
      '<span class="k-coverage__meter" aria-hidden="true" style="--k-v:' + total() / 100 + '"><span class="k-coverage__track"><i class="k-coverage__fill"></i></span><i class="k-coverage__mark"></i></span></button>' +
      '<div class="k-coverage__pop" role="group" aria-label="Coverage"><div class="k-coverage__pophead"><h4 class="k-coverage__poptitle">Covered</h4><span class="k-coverage__popnote"><span class="k-num" data-done>' + done() + '</span> of 10</span></div><ul class="k-coverage__rows">' +
      DIMS.map(function (d) {
        return '<li class="k-coverage__row" data-dim="' + d[0] + '" data-level="' + level(cov[d[0]]) + '"><span class="k-coverage__glyph">' + I('check', 'k-i--sm k-coverage__g-full') + I('circle-half', 'k-i--sm k-coverage__g-part') + I('circle-dashed', 'k-i--sm k-coverage__g-none') +
          '</span><span class="k-coverage__dim">' + d[1] + '<span class="k-coverage__dkey">' + d[0] + '</span></span><span class="k-coverage__pct k-num">' + cov[d[0]] + '%</span></li>';
      }).join('') + '</ul></div></div></header>' +
      '<div class="k-briefpanel__body"><div class="k-briefpanel__intro"><h1 class="k-briefpanel__name">' + T.piece('Name', 'Harbour Clinics', { cls: 'k-briefpiece--name', edit: 'input' }) + '</h1>' +
      '<div class="k-briefpanel__lede">' + T.piece('One line', 'Bookings, check-in and billing for a group of six physiotherapy clinics.', { cls: 'k-briefpiece--lede' }) + '</div></div>' +
      T.sec('roles', 'users', 'Who uses it', '<ul class="k-briefsection__chips">' + T.role('frontDesk', 'Front desk', 'Books and checks in') + T.role('physio', 'Physio', 'Treats patients') +
        T.role('manager', 'Operations manager', 'Watches all clinics') + T.role('patient', 'Patient', 'Books online') + '</ul>') +
      T.sec('records', 'archive', 'What it keeps', '<ul class="k-recordcards" data-slot>' + ['patients', 'appointments', 'clinics', 'invoices'].map(function (k) { return T.record(RECORDS[k]); }).join('') + '</ul>') +
      T.sec('lifecycles', 'flow-arrow', 'How things move',
        T.lifecycle({ title: 'Appointments', slot: 'appt', flow: [['Booked', 'BOOKED'], ['Checked in', 'CHECKED_IN'], ['Seen', 'SEEN']], from: 'From Booked', branch: [['Cancelled', 'CANCELLED']],
          moves: [['check_in', 'Booked → Checked in', 'Front desk'], ['complete', 'Checked in → Seen', 'Physio', 'Needs a treatment note'], ['cancel', 'Booked → Cancelled', 'Front desk, Patient', 'Patients: 24 hours ahead']] }) +
        T.lifecycle({ title: 'Invoices', slot: 'inv', flow: [['Open', 'OPEN'], ['Paid', 'PAID']], from: 'From Open', branch: [['Written off', 'WRITTEN_OFF']],
          moves: [['record_payment', 'Open → Paid', 'Front desk'], ['write_off', 'Open → Written off', 'Operations manager', 'Needs a note']] })) +
      T.sec('rules', 'scales', 'Rules', '<ul class="k-briefsection__list" data-slot>' + T.item('Rule', 'A physio can’t be booked twice at the same time', 'validation') +
        T.item('Rule', 'Appointments can be moved or cancelled up to 24 hours before', 'permission') + '</ul>' + T.raw('rules', 'What happens after a missed appointment', 'Rule')) +
      T.sec('screens', 'app-window', 'Screens', T.raw('screens', 'Not discussed yet', 'Screen')) +
      T.sec('notifications', 'bell-simple', 'Notifications', T.raw('notifications', 'Not discussed yet', 'Notification')) +
      T.sec('reports', 'chart-bar', 'Reports', '<ul class="k-briefsection__tiles k-briefsection__tiles--wide" data-slot>' + T.tile(['Clinic use', 'Booked time against rota time', 'roles: manager']) + '</ul>' +
        T.raw('reports', 'What the operations manager checks each month', 'Report')) +
      T.sec('design', 'palette', 'Look', T.piece('Look', 'Clinical but warm: white space, a soft teal accent and large touch targets') + '<div class="k-briefsection__swatches">' +
        [['Canvas', '#F6F8F7'], ['Ink', '#14211F'], ['Accent', '#1F7A6D']].map(function (s) { return '<span class="k-briefsection__swatch" style="--k-swatch:' + s[1] + '"><span class="k-briefsection__chip"></span>' + s[0] + '<span class="k-briefsection__hex">' + s[1] + '</span></span>'; }).join('') +
        '</div><p class="k-briefsection__facts">Fraunces and Inter · Comfortable spacing · Rounded corners</p>') +
      T.sec('demo', 'table', 'Example data', T.raw('demo', 'Not discussed yet', 'Example data')) +
      T.sec('open', 'question', 'Open questions', '<ul class="k-briefsection__list">' + T.item('Question', 'Does each clinic set its own opening hours?') + T.item('Question', 'Can a physio work at more than one clinic?') + '</ul>') +
      '</div></div>';
  }
  // where a landing goes when the section has no list yet
  var SLOT = { screens: '<ul class="k-briefsection__tiles" data-slot></ul>', notifications: '<ul class="k-briefsection__list" data-slot></ul>', demo: '<ul class="k-briefsection__tiles" data-slot></ul>' };

  /* ---------------- the questions Studio can ask, and where each answer lands ---------------- */
  var kindOf = function (s) { return /only see|can.t|cannot/i.test(s) ? 'permission' : /fee|charge|£|total|refund/i.test(s) ? 'computation' : /send|text|email|remind|message/i.test(s) ? 'automation' : 'validation'; };
  var PHYSIOS = function (full) { return { name: 'Physios', key: 'physios', fields: full ? [['name', 'text', 1], ['clinic_id', '→ clinics', 1], ['specialty', 'enum', 0, 4], ['email', 'email', 1]] : [['name', 'text', 1], ['clinic_id', '→ clinics', 1]] }; };
  var PERSONAS = [['Priya Shah', 'Front desk', 'role: frontDesk'], ['Tom Reilly', 'Physio', 'role: physio'], ['Ana Costa', 'Operations manager', 'role: manager'], ['Jamie Hart', 'Patient', 'role: patient']];
  var Q = {
    missed: { dim: 'rules', sec: 'rules', meta: 'Rules', numbered: true, title: 'When a patient misses an appointment, what should happen?',
      opts: [
        { t: 'Charge a no-show fee', d: 'I’ll add £20 to their next invoice.', rule: ['A missed appointment adds a £20 fee to the next invoice', 'computation'], note: 'The patient hears when a fee is added to their invoice', say: 'Missed appointments now add a £20 fee to the next invoice.' },
        { t: 'Ask them to rebook', d: 'I’ll send them open times that week.', rule: ['A missed appointment sends the patient open times that week', 'automation'], note: 'The patient hears when an appointment is marked missed', say: 'Missed appointments now send the patient open times that week.' },
        { t: 'Flag them after two in a row', d: 'The front desk sees it when they next book.', rule: ['Two missed appointments in a row flag the patient', 'validation'], note: 'The front desk hears when a flagged patient books', say: 'Two misses in a row now flag the patient for the front desk.' },
        { t: 'Decide for me', d: 'I’ll pick what most clinics do.', rule: ['A missed appointment sends the patient open times that week', 'automation'], note: 'The patient hears when an appointment is marked missed', say: 'Most clinics ask people to rebook before they charge, so I went with that.' }],
      own: function (s) { return { rule: [cap(s), kindOf(s)], note: 'The patient hears when an appointment is marked missed', say: 'I wrote that into the rules.' }; },
      land: async function (o) {
        await addMissed();
        await Promise.all([fill('rules', T.item('Rule', o.rule[0], o.rule[1]), { rules: 100 }),
          Promise.resolve(wait(160)).then(function () { return fill('notifications', T.item('Notification', o.note), { notifications: 100 }); })]);
      } },
    screens: { dim: 'screens', sec: 'screens', meta: 'Screens', numbered: true, title: 'What should a physio see first each morning?',
      opts: [
        { t: 'Today’s patients, in order', d: 'I’ll list them with notes from their last visit.', screen: ['Today’s patients', 'list', 'todaysPatients'], say: 'Physios will start on today’s patients, with notes from their last visit.' },
        { t: 'Their week', d: 'I’ll show a calendar of every appointment.', screen: ['My week', 'calendar', 'myWeek'], say: 'Physios will start on a calendar of their week.' },
        { t: 'Notes still to write', d: 'I’ll put unwritten notes at the top.', screen: ['Notes to write', 'list', 'notesToWrite'], say: 'Physios will start on the notes they still have to write.' },
        { t: 'Decide for me', d: 'I’ll pick what most physios use.', screen: ['Today’s patients', 'list', 'todaysPatients'], say: 'Most physios start from today’s list, so I put that first.' }],
      own: function (s) { return { screen: [cap(s), 'list', 'myDay'], say: 'I made that the physio’s first screen.' }; },
      land: async function (o) {
        await fill('screens', [['Today, by clinic', 'Front desk', 'dashboard'], [o.screen[0], 'Physio', o.screen[1]], ['Patients and appointments', 'Front desk', 'list'],
          ['All six clinics this week', 'Operations manager', 'dashboard'], ['Clinics and opening hours', 'Operations manager', 'list'], ['Book online', 'Patient', 'public']].map(T.tile).join(''), { screens: 100 });
        var lands = { frontDesk: 'today', physio: o.screen[2], manager: 'overview', patient: 'bookOnline' };
        $$('.k-rolechip').forEach(function (c) { $('.k-rolechip__meta', c).textContent = c.dataset.role + ' · ' + lands[c.dataset.role]; });
        await addLint('screens', 'invoices', 'advisory', 'Invoices have no screen yet');
      } },
    notifications: { dim: 'notifications', sec: 'notifications', meta: 'Notifications', numbered: true, title: 'Who should hear when an appointment changes?',
      opts: [
        { t: 'The patient, by text', d: 'I’ll text them when it’s booked, moved or cancelled.', note: 'The patient gets a text when an appointment is booked, moved or cancelled', say: 'Patients will get a text when anything changes.' },
        { t: 'The physio', d: 'I’ll tell them when their day changes.', note: 'The physio hears when their day changes', say: 'Physios will hear when their day changes.' },
        { t: 'Both', d: 'I’ll tell the patient and the physio.', note: 'The patient and the physio hear when an appointment changes', say: 'Patients and physios will both hear about changes.' },
        { t: 'Decide for me', d: 'I’ll pick what most clinics do.', note: 'The patient gets a text when an appointment is booked, moved or cancelled', say: 'Most clinics text the patient, so I went with that.' }],
      own: function (s) { return { note: cap(s), say: 'I added that to notifications.' }; },
      land: function (o) { return fill('notifications', T.item('Notification', o.note), { notifications: 100 }); } },
    demo: { dim: 'demo', sec: 'demo', meta: 'Example data', numbered: true, skip: true, title: 'Shall I make up some people and a month of appointments to try it with?',
      opts: [
        { t: 'Yes, make them up', d: 'I’ll make one person for each role.', say: 'I made up four people, one for each role.' },
        { t: 'Use our clinic names', d: 'I’ll use Harbour Quay, Westgate and Mill Road.', say: 'I’ll use your clinic names, and I made up four people.' },
        { t: 'Decide for me', d: 'I’ll make up a busy month across all six clinics.', say: 'I made up four people and a busy month to try it with.' }],
      own: function () { return { say: 'I’ll use that for the example data.' }; },
      land: function () { return fill('demo', PERSONAS.map(T.tile).join(''), { demo: 100 }); } },
    reports: { dim: 'reports', sec: 'reports', meta: 'Reports', numbered: true, title: 'What should the operations manager check each month?',
      opts: [
        { t: 'Money owed by clinic', d: 'I’ll total unpaid invoices for each clinic.', report: ['Money owed', 'Unpaid invoices by clinic'], say: 'I added a report of money owed by clinic.' },
        { t: 'The no-show rate', d: 'I’ll compare missed appointments with booked ones.', report: ['No-show rate', 'Missed over booked appointments'], say: 'I added the no-show rate to reports.' },
        { t: 'Each physio’s caseload', d: 'I’ll count patients per physio each month.', report: ['Caseload', 'Patients per physio each month'], say: 'I added each physio’s caseload to reports.' },
        { t: 'Decide for me', d: 'I’ll pick what most clinic groups watch.', report: ['No-show rate', 'Missed over booked appointments'], say: 'Most clinic groups watch no-shows first, so I added that.' }],
      own: function (s) { return { report: [cap(s), 'For the operations manager'], say: 'I added that to reports.' }; },
      land: function (o) { return fill('reports', T.tile([o.report[0], o.report[1], 'roles: manager']), { reports: 100 }); } },
    physios: { sec: 'records', meta: 'What it keeps', title: 'Should the app keep a list of physios?',
      opts: [
        { t: 'Yes, with clinic and specialty', d: 'I’ll add their home clinic and specialty.', full: true, say: 'I added physios to what it keeps.' },
        { t: 'Yes, with their home clinic', d: 'I’ll add physios and the clinic they work at.', full: false, say: 'I added physios and their home clinic.' },
        { t: 'Decide for me', d: 'I’ll keep what most clinics keep.', full: true, say: 'Most clinics keep a physio’s clinic and specialty, so I added both.' }],
      own: function () { return { full: false, say: 'I added physios to what it keeps.' }; },
      land: async function (o) { await fill('records', T.record(PHYSIOS(o.full))); await resolveLint('physios'); } },
    invoices: { sec: 'screens', meta: 'Screens', title: 'Should invoices get a screen of their own?',
      opts: [
        { t: 'Yes, for the front desk', d: 'I’ll add a list for taking payment.', tile: ['Invoices', 'Front desk', 'list'], say: 'I added an invoices screen for the front desk.' },
        { t: 'Yes, for the operations manager', d: 'I’ll show invoices from all six clinics.', tile: ['Invoices', 'Operations manager', 'list'], say: 'I added an invoices screen for the operations manager.' },
        { t: 'No, keep them on each appointment', d: 'I’ll show the invoice inside the appointment.', say: 'Invoices will stay inside each appointment.' },
        { t: 'Decide for me', d: 'I’ll pick what most clinics use.', tile: ['Invoices', 'Front desk', 'list'], say: 'Most front desks take payment from a list, so I added one.' }],
      own: function (s) { return { tile: ['Invoices', cap(s), 'list'], say: 'I added an invoices screen.' }; },
      land: async function (o) { if (o.tile) await fill('screens', T.tile(o.tile)); await resolveLint('invoices'); } },
  };
  var ORDER = ['missed', 'screens', 'demo', 'reports', 'notifications'];   // the interview's order; Keep refining picks the first one left
  var RAW_Q = { rules: 'missed', screens: 'screens', notifications: 'notifications', reports: 'reports', demo: 'demo' };

  /* ---------------- state ---------------- */
  var thread = $('.s-thread'), panel = $('.s-panel'), composer = $('.k-composer'), ta = $('.k-composer__input'), hint = $('.k-composer__hint');
  var sendBtn = $('.k-send'), mood = $('.s-composer .k-cinder');
  var current = null, busy = false, numbered = 4, asked = {}, card = null;
  var live = app.appendChild(node('<div class="k-sr" aria-live="polite"></div>'));   // announces the approval once
  function cinder(m) { if (mood) mood.setAttribute('data-mood', m); }
  function blocked() { return $$('.k-lintnote--blocking').length; }
  function scrollThread() { thread.scrollTo({ top: thread.scrollHeight, behavior: instant || RM ? 'instant' : 'smooth' }); }
  function tabLive(on) {   // phones: an ember dot on the Brief tab while Studio writes there
    var b = $('[data-tab-btn="panel"]'); if (!b) return; var d = $('.k-live', b);
    if (on && !d) b.insertAdjacentHTML('afterbegin', '<span class="k-live"></span>'); if (!on && d) d.remove();
  }
  function setHint() {
    var q = current && Q[current];
    if (q) { hint.innerHTML = T.kbd(['1', String(q.opts.length)], 'to answer'); ta.placeholder = 'Or answer in your own words'; }
    else if (card) { hint.innerHTML = blocked() ? '' : T.kbd(['⌘', '↵'], 'to approve'); ta.placeholder = 'Tell me what to change'; }
    else hint.innerHTML = '';
  }

  /* ---------------- the brief: landings ---------------- */
  function reveal(sec) {   // keep the section being written in view, moving as little as possible
    if (instant) return;
    var body = $('.k-briefpanel__body'), b = body.getBoundingClientRect(), r = sec.getBoundingClientRect();
    if (!b.height || (r.top >= b.top && r.bottom <= b.bottom)) return;
    var dy = r.top < b.top || r.height > b.height - 48 ? r.top - b.top - 24 : r.bottom - b.bottom + 24;
    body.scrollBy({ top: dy, behavior: RM ? 'auto' : 'smooth' });
  }
  async function fill(dim, html, covChange) {
    var sec = $('section[data-sec="' + dim + '"]'), content = $('.k-briefsection__content', sec), raw = $('[data-raw]', sec);
    reveal(sec); sec.setAttribute('data-live', '');
    if (raw) {
      raw.dataset.ask = 'now'; raw.dataset.state = 'firing';
      await wait(560);
      if (!instant && !RM) await raw.animate({ opacity: [1, 0] }, { duration: 180, easing: 'ease', fill: 'forwards' }).finished;
      untip(raw); raw.remove();
    } else await wait(320);
    var slot = $('[data-slot]', content);
    if (!slot) { slot = node(SLOT[dim]); content.insertBefore(slot, content.firstChild); }
    var t = document.createElement('template'); t.innerHTML = html;
    Array.prototype.slice.call(t.content.children).forEach(function (n, i) {
      slot.appendChild(n);
      var target = $('.k-briefpiece__body, .k-briefsection__tile, .k-recordcard', n) || n;
      enter(target, i); fresh(target);
    });
    sec.removeAttribute('data-live');
    if (covChange) setCov(covChange);
    reveal(sec);
  }
  async function addMissed() {
    var sec = $('section[data-sec="lifecycles"]');
    reveal(sec); sec.setAttribute('data-live', ''); await wait(240);
    var st = node(T.state('Missed', 'MISSED', true)); $('[data-slot="appt-branch"]').appendChild(st); enter(st); fresh(st);
    var mv = node(T.move(['mark_missed', 'Booked → Missed', 'Front desk'])); $('[data-slot="appt-moves"]').appendChild(mv); rise(mv);
    $('[data-slot="appt-status"]').textContent = '· 5';
    sec.removeAttribute('data-live'); setCov({ lifecycles: 100 });
  }
  async function addLint(dim, id, lvl, text) {
    var sec = $('section[data-sec="' + dim + '"]'), n = node(T.lint(id, lvl, text));
    $('.k-briefsection__content', sec).appendChild(n); enter(n); reveal(sec);
    if (!$('.k-briefsection__flag--' + lvl, sec)) $('.k-briefsection__live', sec).insertAdjacentHTML('beforebegin', T.flag(lvl));
    await wait(200);
  }
  async function resolveLint(id) {
    var n = $('[data-lint="' + id + '"]'); if (!n) return;
    var sec = n.closest('.k-briefsection'), lvl = n.classList.contains('k-lintnote--blocking') ? 'blocking' : 'advisory';
    n.setAttribute('data-leaving', ''); await wait(RM ? 0 : 180); untip(n); n.remove();
    if (!$('.k-lintnote--' + lvl, sec)) { var f = $('.k-briefsection__flag--' + lvl, sec); if (f) { f.nextElementSibling.remove(); f.remove(); } }
  }

  /* ---------------- the conversation ---------------- */
  var sayGen = 0, lastSay = 'I set the look to clinical but warm. Two more questions, then I can plan.';
  function unclaim() {   // the person chose another question: drop the count, it no longer holds
    var m = $('[data-say]'); sayGen++; m.classList.remove('k-msg--streaming'); m.removeAttribute('aria-busy');
    $('.k-msg__text', m).textContent = lastSay = lastSay.replace(/ (One|Two) more questions?, then I can plan\./, '');
  }
  function say(text) {   // Studio's line: words stream in behind an ember caret; a newer line takes over
    var m = $('[data-say]'), p = $('.k-msg__text', m), g = ++sayGen;
    lastSay = text;
    thread.appendChild(m);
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
    var q = Q[id], prev = $('.s-interview-ask'); if (prev) prev.remove();
    current = id;
    $$('[data-raw]').forEach(function (r) { r.dataset.ask = r.dataset.raw === q.dim ? 'now' : 'next'; });
    var n = q.numbered ? numbered + 1 : 0;
    var el = node('<div class="k-question s-interview-ask" data-q="' + id + '"><div class="k-question__meta"><span>' + q.meta + '</span>' + (n ? '<span>·</span><span class="k-num">' + n + ' of about ' + Math.max(8, n) + '</span>' : '') + '</div>' +
      '<h2 class="k-question__title">' + q.title + '</h2><div class="k-options">' + q.opts.map(function (o, i) {
        return '<button class="k-option" aria-pressed="false" data-i="' + i + '"><span class="k-kbd k-kbd--hint">' + (i + 1) + '</span><span><span class="k-option__title">' + o.t + '</span><span class="k-option__desc">' + o.d + '</span></span>' + I('check', 'k-option__tick') + '</button>';
      }).join('') + '</div>' + (q.skip ? '<div class="k-question__foot"><button class="k-btn k-btn--ghost k-btn--sm" data-skip><span class="k-btn__label">Skip for now</span></button></div>' : '') + '</div>');
    thread.appendChild(el);
    if (!instant) { rise($('.k-question__meta', el), { d: 200 }); rise($('.k-question__title', el), { d: 220, delay: 30 }); $$('.k-option, .k-question__foot', el).forEach(function (o, i) { rise(o, { d: 220, delay: 60 + i * 35 }); }); }
    cinder('listening'); setHint(); scrollThread();
  }
  async function answer(i, own) {   // i: the option, or -1 with the person's own words
    if (busy || !current) return;
    var id = current, q = Q[id], el = $('.s-interview-ask'), skip = i === 'skip';
    var o = skip ? null : i >= 0 ? q.opts[i] : q.own(own);
    busy = true;
    var opts = $('.k-options', el);
    if (i >= 0) opts.children[i].setAttribute('aria-pressed', 'true');
    opts.setAttribute('data-locked', '');
    await wait(220);
    if (!skip) cinder('working');
    await leave(el); el.remove(); current = null; setHint();
    var row = node(T.answered(q.title, skip ? 'Skipped' : i >= 0 ? o.t : cap(own), q.sec));
    $('.s-interview-answered').appendChild(row); rise(row, { d: 220 });
    if (q.numbered) numbered++;
    asked[id] = true;
    $$('[data-raw]').forEach(function (r) { r.dataset.ask = 'next'; });
    if (!skip) { tabLive(true); await q.land(o); tabLive(false); }
    await next(skip ? 'I left it for now.' : o.say);
    busy = false;
  }
  async function next(text) {   // after an answer: the next question, or the approval card
    var t = total();
    if (card || t >= 85) {
      if (!card) text += ' That’s enough to plan.';
      await say(text); showCard();
      return;
    }
    var id = ORDER.filter(function (k) { return !asked[k] && cov[Q[k].dim] < 100; })[0];
    if (id && t + gap(Q[id].dim) >= 85) text += ' One more question, then I can plan.';
    var s = say(text); await wait(380);
    if (id) ask(id); else await s;   // the next question can be answered while the line finishes
  }
  async function refine() {   // Keep refining: Studio asks what is weakest next
    if (busy || current) return;
    var id = ORDER.filter(function (k) { return !asked[k] && cov[Q[k].dim] < 100; })[0];
    if (id) ask(id); else await say('That’s everything I’d ask. Change anything in the brief, or approve it.');
  }
  async function own(text) {   // words typed with no question open: a change to the brief, written as a rule
    if (busy) return; busy = true;
    var m = node('<div class="k-msg k-msg--you"><p class="k-msg__text">' + esc(text) + '</p></div>');
    thread.appendChild(m); rise(m); scrollThread(); cinder('working'); tabLive(true);
    await fill('rules', T.item('Rule', cap(text), kindOf(text)));
    tabLive(false); await next('I added that to the rules.'); busy = false;
  }
  function send() {
    var v = ta.value.trim(); if (!v || busy) return;
    ta.value = ''; sendBtn.disabled = true;
    if (current) answer(-1, v); else own(v);
  }

  /* ---------------- the approval ---------------- */
  function cardMeta() {
    var b = blocked(), adv = $$('.k-lintnote--advisory').length;
    return { meta: '<span class="k-num">' + total() + '%</span> covered · ' + (b ? '<span class="k-num">' + b + '</span> thing blocking' : 'nothing blocking') + ' · version <span class="k-num">1</span>',
      detail: 'brief v1 · ' + total() + ' ≥ 85 · ' + b + ' blocking · ' + adv + ' advisory' };
  }
  function showCard() {
    var m = cardMeta(), isNew = !card;
    if (isNew) {
      card = node('<div class="k-approval" data-state="waiting" data-kind="brief" role="group" aria-labelledby="s-iv-approval"><div class="k-approval__full"><div class="k-approval__in">' +
        '<div class="k-approval__head"><h3 class="k-approval__title" id="s-iv-approval">The brief is ready to plan</h3><p class="k-approval__meta"></p><p class="k-approval__detail"></p></div>' +
        '<div class="k-approval__acts"><button class="k-btn k-btn--primary" data-approve data-go="planning.html"><span class="k-btn__label">Approve the brief <span class="k-kbds k-kbds--hint"><span class="k-kbd">⌘</span><span class="k-kbd">↵</span></span></span></button>' +
        '<button class="k-btn k-btn--secondary" data-refine><span class="k-btn__label">Keep refining</span></button></div></div></div>' +
        '<div class="k-approval__done"><button class="k-answered k-approval__line" data-tip="Open it">' + I('check', 'k-i--sm') + '<span><span class="k-answered__a">Brief approved<span class="k-approval__rest"> · version <span class="k-num">1</span></span></span></span></button></div></div>');
    }
    $('.k-approval__meta', card).innerHTML = m.meta; $('.k-approval__detail', card).textContent = m.detail;
    var a = $('[data-approve]', card);
    if (blocked()) { a.setAttribute('aria-disabled', 'true'); a.setAttribute('data-tip', 'Fix what blocks planning first'); }
    else { untip(a); a.removeAttribute('aria-disabled'); a.removeAttribute('data-tip'); }
    thread.appendChild(card);
    if (!instant) { card.classList.remove('k-approval--in'); void card.offsetWidth; card.classList.add('k-approval--in'); }
    cinder(blocked() ? 'help' : 'idle'); setHint(); scrollThread();
    if (isNew && !instant && document.activeElement !== ta && !blocked()) a.focus({ preventScroll: true });
  }
  async function approve() {
    if (!card || card.dataset.state !== 'waiting') return;
    var a = $('[data-approve]', card); if (a.getAttribute('aria-disabled')) return;
    card.dataset.state = 'approving'; cinder('working'); hint.innerHTML = '';
    Kiln.swap(a, I('check') + 'Brief approved');
    await wait(1000);
    card.dataset.state = 'done'; live.textContent = 'Brief approved';
    $('.k-briefpanel__meta').textContent = 'Version 1 · approved';
    await wait(700);
    Shell.go(a.getAttribute('data-go'));
  }

  /* ---------------- lint: Ask me about it ---------------- */
  function lintAsk(btn) {
    if (busy || btn.getAttribute('aria-disabled')) return;
    btn.setAttribute('aria-disabled', 'true'); btn.setAttribute('data-tip', 'Asked in the conversation');
    if (btn.classList.contains('k-btn')) Kiln.swap(btn, I('check', 'k-i--sm') + 'Asked');
    else { btn.innerHTML = I('check'); btn.setAttribute('aria-label', 'Asked'); }
    if (current) unclaim();
    ask(btn.getAttribute('data-lint-ask'));
  }

  /* ---------------- editing a piece in place (BriefPiece) ---------------- */
  var KB = function (k) { return '<span class="k-kbds k-kbds--hint"><span class="k-kbd">' + k + '</span></span>'; };
  function openEditor(p) {
    var textEl = $('.k-briefpiece__text', p); if (!textEl) return;
    var ed = $('.k-briefpiece__editor', p);
    if (!ed) { ed = document.createElement('div'); ed.className = 'k-briefpiece__editor'; p.appendChild(ed); }
    ed.removeAttribute('aria-busy');
    ed.innerHTML = (p.dataset.edit === 'input' ? '<input class="k-input" type="text">' : '<textarea class="k-input" rows="2"></textarea>') +
      '<div class="k-briefpiece__actions"><button type="button" class="k-btn k-btn--primary k-btn--sm" data-act="save"><span class="k-btn__label">Save' + KB('↵') + '</span><span class="k-spinner"></span></button>' +
      '<button type="button" class="k-btn k-btn--ghost k-btn--sm" data-act="cancel"><span class="k-btn__label">Cancel' + KB('Esc') + '</span></button></div>';
    var f = $('.k-input', ed); f.value = textEl.textContent.trim(); f.setAttribute('aria-label', p.dataset.label || 'Text');
    p.dataset.state = 'editing'; enter(ed); f.focus(); f.setSelectionRange(f.value.length, f.value.length);
  }
  function cancelEdit(p) { p.dataset.state = 'written'; var b = $('.k-briefpiece__body', p); if (b) b.focus(); }
  async function saveEdit(p) {
    var ed = $('.k-briefpiece__editor', p), f = $('.k-input', ed), textEl = $('.k-briefpiece__text', p), body = $('.k-briefpiece__body', p), v = f.value.trim();
    if (ed.getAttribute('aria-busy')) return;
    if (!v) {
      f.setAttribute('aria-invalid', 'true');
      if (!$('.k-field__error', ed)) f.insertAdjacentHTML('afterend', '<span class="k-field__error">' + I('warning-circle', 'k-i--sm') + 'Write something, or press Esc to undo</span>');
      f.focus(); return;
    }
    if (v === textEl.textContent.trim()) return cancelEdit(p);
    ed.setAttribute('aria-busy', 'true'); $('[data-act="save"]', ed).setAttribute('aria-busy', 'true'); f.readOnly = true;
    await wait(320);
    textEl.textContent = v; ed.removeAttribute('aria-busy'); p.dataset.state = 'written'; fresh(body); body.focus();
    if (p.classList.contains('k-briefpiece--name')) $$('.k-topbar__name').forEach(function (n) { n.textContent = v; });
  }

  /* ---------------- coverage popover ---------------- */
  function toggleCov(open) {
    var c = $('.k-coverage'), t = $('.k-coverage__trigger', c); open = open === undefined ? !c.classList.contains('is-open') : open;
    c.classList.toggle('is-open', open); t.setAttribute('aria-expanded', String(open));
  }

  /* ---------------- events ---------------- */
  document.addEventListener('click', function (e) {   // capture: Approve plays its swap and fold before the shell's data-go navigates
    var a = e.target.closest('[data-approve]'); if (!a) return;
    e.preventDefault(); e.stopPropagation(); approve();
  }, true);
  document.addEventListener('click', function (e) {
    var t = e.target, c;
    if ((c = t.closest('.k-coverage__trigger'))) { toggleCov(); return; }
    if (!t.closest('.k-coverage__pop')) toggleCov(false);
    if ((c = t.closest('.s-interview-ask .k-option'))) { answer(+c.dataset.i); return; }
    if (t.closest('[data-skip]')) { answer('skip'); return; }
    if ((c = t.closest('.k-briefpiece__ask'))) { var r = c.closest('[data-raw]'); if (!busy && RAW_Q[r.dataset.raw] && current !== RAW_Q[r.dataset.raw]) { unclaim(); ask(RAW_Q[r.dataset.raw]); } return; }
    if ((c = t.closest('[data-lint-ask]'))) { lintAsk(c); return; }
    if (t.closest('[data-refine]')) { refine(); return; }
    if (t.closest('.k-send')) { send(); return; }
    if ((c = t.closest('.k-answered[data-shows]'))) { showSection(c.dataset.shows); return; }
    if ((c = t.closest('.k-composer__mic'))) { mic(); return; }
    if ((c = t.closest('.k-briefpiece__body'))) { var p = c.closest('.k-briefpiece'); if (p.dataset.state === 'written') openEditor(p); return; }
    if ((c = t.closest('.k-briefpiece__editor [data-act]'))) { var q = c.closest('.k-briefpiece'); if (c.dataset.act === 'save') saveEdit(q); else cancelEdit(q); }
  });
  document.addEventListener('keydown', function (e) {
    var f = e.target.closest && e.target.closest('.k-briefpiece__editor .k-input');
    if (f) {
      var p = f.closest('.k-briefpiece');
      if (e.key === 'Escape') { e.preventDefault(); cancelEdit(p); }
      else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); saveEdit(p); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { if (card && card.dataset.state === 'waiting') { e.preventDefault(); approve(); } return; }
    if (e.target === ta) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
      return;
    }
    if (e.key === 'Escape' && $('.k-coverage.is-open')) { toggleCov(false); $('.k-coverage__trigger').focus(); return; }
    var typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !current || !/^[1-9]$/.test(e.key)) return;
    if (+e.key <= Q[current].opts.length) { e.preventDefault(); answer(+e.key - 1); }
  });
  ta.addEventListener('input', function () { sendBtn.disabled = !ta.value.trim(); });
  document.addEventListener('input', function (e) {
    var f = e.target; if (!f.matches || !f.matches('.k-briefpiece__editor .k-input[aria-invalid]')) return;
    f.removeAttribute('aria-invalid'); var er = $('.k-field__error', f.closest('.k-briefpiece__editor')); if (er) er.remove();
  });
  function showSection(key) {   // an answered line opens where its answer went in the brief
    var sec = $('section[data-sec="' + key + '"]'); if (!sec) return;
    var tab = $('[data-tab-btn="panel"]'); if (tab && getComputedStyle($('.s-tabs')).display !== 'none') tab.click();
    var body = $('.k-briefpanel__body');
    body.scrollBy({ top: sec.getBoundingClientRect().top - body.getBoundingClientRect().top - 24, behavior: RM ? 'auto' : 'smooth' });
    $$('.k-briefpiece__body, .k-rolechip, .k-recordcard, .k-lifecycle__state, .k-briefsection__tile', sec).forEach(fresh);
  }
  var recTimer = 0;
  function mic() {   // Speak: the composer listens, with a timer in place of the hint
    var out = $('.k-composer__rec span'), m = $('.k-composer__mic');
    if (composer.hasAttribute('data-recording')) { composer.removeAttribute('data-recording'); clearInterval(recTimer); m.setAttribute('aria-label', 'Speak'); m.setAttribute('data-tip', 'Speak'); return; }
    var s = 0; composer.setAttribute('data-recording', ''); out.textContent = '0:00'; m.setAttribute('aria-label', 'Stop listening'); m.setAttribute('data-tip', 'Stop listening');
    recTimer = setInterval(function () { s++; out.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
  }
  var booted = false;
  document.addEventListener('shell:view', function () {   // Simple and Technical: the same brief in other words, a crossfade with a 2px blur
    if (!booted || RM) return;
    $('.k-briefpanel__body').animate({ opacity: [0.2, 1], filter: ['blur(2px)', 'blur(0)'] }, { duration: 200, easing: 'ease' });
  });

  /* ---------------- mount ---------------- */
  panel.innerHTML = brief();
  thread.innerHTML = '<div class="k-msg k-msg--you"><p class="k-msg__text">Bookings for our six physio clinics. Front desk, physios, an ops manager, and patients booking online.</p></div>' +
    '<div class="s-interview-answered">' +
      T.answered('What does it need to keep track of?', 'Patients, appointments, clinics and invoices', 'records') +
      T.answered('How does an appointment go from booked to done?', 'Booked, checked in, seen. Or cancelled', 'lifecycles') +
      T.answered('What must never happen?', 'A physio booked twice at once, or changes in the last 24 hours', 'rules') +
      T.answered('What should Harbour Clinics feel like?', 'Clinical but warm', 'design') +
    '</div><div class="k-msg" data-say aria-live="polite"><p class="k-msg__text">' + lastSay + '</p></div>';
  instant = true;   // nothing moves on first paint
  ask('missed');
  var ready = app.dataset.iv === 'ready', blocking = ready && location.hash === '#blocking';
  if (!ready) instant = false;
  else {   // brief-ready: the interview's last two answers, replayed without motion
    (async function () {
      await answer(1); await answer(0);
      if (blocking) {
        $$('.k-recordcard__fkey').filter(function (k) { return k.textContent === 'physio'; }).forEach(function (k) { k.textContent = 'physio_id'; var ty = k.nextElementSibling; ty.textContent = '→ physios'; ty.classList.add('k-recordcard__ftype--rel'); });
        await addLint('records', 'physios', 'blocking', 'The app doesn’t keep physios');
        showCard();
      }
      instant = false;
    })();
  }
  document.addEventListener('DOMContentLoaded', function () {
    thread.scrollTo({ top: thread.scrollHeight, behavior: 'instant' });
    if (ready) {   // the brief stays where Studio last wrote: the new rule, the screens and the advice
      var body = $('.k-briefpanel__body'), at = $('section[data-sec="' + (blocking ? 'records' : 'rules') + '"]');
      body.scrollTop = at.getBoundingClientRect().top - body.getBoundingClientRect().top;
    }
    requestAnimationFrame(function () { booted = true; });
    var bar = $('.s-review .grow');   // review only: flip brief-ready between nothing blocking and a blocking lint
    if (ready && bar) {
      var b = node('<button class="s-interview-variant" aria-pressed="' + blocking + '">Blocking lint</button>');
      b.addEventListener('click', function () { location.hash = blocking ? '' : 'blocking'; location.reload(); });
      bar.parentNode.insertBefore(b, bar);
    }
  });
})();
