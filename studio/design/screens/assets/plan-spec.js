/* Studio screens: Harbour Clinics' spec, beside the map (technical-plan.html). Kiln's SpecDoc, SchemaTable and CodeBlock,
   ported from the earlier technical-plan reader. The map is the navigator: a page opens its module, a record opens its table
   in the data model, Sign in opens access, a rule opens the master spec; every file is one click away in the file list.
   Version 2 is the plan after one change (an emergency contact for each patient); Compare shows what it changed.
   PlanSpec.mount(el) · PlanSpec.open(path, table) · PlanSpec.pick(key) (a map key → its file). Load after kiln/bundle.js. */
(function () {
'use strict';
var I = function (n, c) { return Kiln.icon(n, c); };
var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
var ROOT = 'specs/harbour-clinics/';
var VERSIONS = [[2, 'Today 10:42', 'Added an emergency contact'], [1, 'Today 10:31', 'First plan']];
var S = { sel: 'modules/01-today.md', ver: 2, cmp: false };
var DIAGRAM = '<figure class="k-specdoc__fig"><div class="k-specdoc__figbar">' + I('graph', 'k-i--sm') + '<b>Appointment states</b><button class="k-iconbtn k-iconbtn--xs" aria-label="Show the source" data-tip="Show the source" data-src aria-pressed="false">' + I('code') + '</button></div>' +
  '<div class="k-specdoc__canvas" tabindex="0" role="region" aria-label="Appointment states"><svg class="k-specdoc__diagram" viewBox="0 0 560 152" role="img" aria-label="Appointment states. A booked appointment is checked in, then seen. A booked appointment can also be cancelled, or missed.">' +
  '<circle class="k-specdoc__start" cx="20" cy="46" r="5"/><path class="k-specdoc__edge" d="M25 46 H44"/><path class="k-specdoc__edge" d="M38 41.5 L44 46 L38 50.5"/>' +
  '<rect class="k-specdoc__node" x="44" y="30" width="92" height="32" rx="8"/><text class="k-specdoc__nl" x="90" y="46.5">Booked</text><rect class="k-specdoc__node" x="224" y="30" width="92" height="32" rx="8"/><text class="k-specdoc__nl" x="270" y="46.5">Checked in</text><rect class="k-specdoc__node" x="404" y="30" width="92" height="32" rx="8"/><text class="k-specdoc__nl" x="450" y="46.5">Seen</text>' +
  '<path class="k-specdoc__edge" d="M136 46 H224"/><path class="k-specdoc__edge" d="M218 41.5 L224 46 L218 50.5"/><text class="k-specdoc__el" x="180" y="37" text-anchor="middle">check in</text>' +
  '<path class="k-specdoc__edge" d="M316 46 H404"/><path class="k-specdoc__edge" d="M398 41.5 L404 46 L398 50.5"/><text class="k-specdoc__el" x="360" y="37" text-anchor="middle">finish</text>' +
  '<path class="k-specdoc__edge" d="M496 46 H529"/><path class="k-specdoc__edge" d="M523 41.5 L529 46 L523 50.5"/><circle class="k-specdoc__end" cx="536" cy="46" r="7"/><circle class="k-specdoc__end-dot" cx="536" cy="46" r="3.5"/>' +
  '<rect class="k-specdoc__node" x="44" y="104" width="72" height="32" rx="8"/><text class="k-specdoc__nl" x="80" y="120.5">Cancelled</text><rect class="k-specdoc__node" x="224" y="104" width="72" height="32" rx="8"/><text class="k-specdoc__nl" x="260" y="120.5">Missed</text>' +
  '<path class="k-specdoc__edge" d="M80 62 V104"/><path class="k-specdoc__edge" d="M75.5 98 L80 104 L84.5 98"/><text class="k-specdoc__el" x="72" y="87" text-anchor="end">cancel</text>' +
  '<path class="k-specdoc__edge" d="M128 62 V112 Q128 120 136 120 H224"/><path class="k-specdoc__edge" d="M218 115.5 L224 120 L218 124.5"/><text class="k-specdoc__el" x="176" y="112" text-anchor="middle">no show</text></svg></div>' +
  '<div class="k-specdoc__src"><div class="k-code k-code--bare"><div class="k-code__scroll" tabindex="0" role="region" aria-label="Diagram source"><pre class="k-code__pre"><code class="k-code__code">' +
  ['<span class="k-code__kw">stateDiagram-v2</span>', '  <span class="k-code__pun">[*]</span> <span class="k-code__pun">--&gt;</span> Booked', '  Booked <span class="k-code__pun">--&gt;</span> CheckedIn<span class="k-code__pun">:</span> <span class="k-code__str">check in</span>', '  CheckedIn <span class="k-code__pun">--&gt;</span> Seen<span class="k-code__pun">:</span> <span class="k-code__str">finish</span>', '  Booked <span class="k-code__pun">--&gt;</span> Cancelled<span class="k-code__pun">:</span> <span class="k-code__str">cancel</span>', '  Booked <span class="k-code__pun">--&gt;</span> Missed<span class="k-code__pun">:</span> <span class="k-code__str">no show</span>', '  Seen <span class="k-code__pun">--&gt;</span> <span class="k-code__pun">[*]</span>']
    .map(function (l, i) { return '<span class="k-code__line"><span class="k-code__ln" data-n="' + (i + 1) + '"></span><span class="k-code__txt">' + l + '</span></span>'; }).join('') + '</code></pre></div></div></div></figure>';

var MD = {
  'README.md': [['h1', 'Harbour Clinics'], ['lead', 'Bookings, check-in and billing for six physiotherapy clinics.'],
    ['p', 'Written by Studio from the brief. The compiler builds the app from the manifest and the workflows in this folder.'],
    ['table', ['File', 'What it holds'], [['`SPEC.md`', 'Roles, the appointment lifecycle and the rules'], ['`modules/`', 'One file per page: its sections, fields and actions'], ['`data-model.md`', 'Every table and column'], ['`access.md`', 'Who can open each page'], ['`flows.md`', 'Journeys from start to finish'], ['`design.md`', 'The look'], ['`screens.json`', 'Every page, its path and who lands there']]],
    ['h2', 'Running it'], ['p', '`bun run app:create harbour-clinics` generates the app, creates `harbour_clinics_db` and seeds it.'], ['p', '`bun --cwd gen-projects/harbour-clinics dev` starts it on `:4120`.']],
  'SPEC.md': [['h1', 'Master spec'], ['lead', 'Four roles, one lifecycle and the rules the app keeps.'],
    ['h2', 'Roles'], ['table', ['Role', 'Who', 'Lands on'], [['Front desk', 'Books, checks in and takes payment at one clinic', '`/today`'], ['Physio', 'Sees their patients and writes notes', '`/my-day`'], ['Operations manager', 'Watches all six clinics', '`/clinics`'], ['Patient', 'Books online', '`/book`']]],
    ['h2', 'Appointment lifecycle'], ['fig'],
    ['table', ['Move', 'From → to', 'Who', 'Then'], [['`check_in`', 'Booked → Checked in', 'Front desk', ''], ['`complete`', 'Checked in → Seen', 'Physio', ''], ['`cancel`', 'Booked → Cancelled', 'Front desk, patient', 'Patients: 24 hours ahead'], ['`mark_missed`', 'Booked → Missed', 'Front desk', 'Texts the patient open times that week']]],
    ['h2', 'Rules'], ['ul', ['A physio is never booked twice at once', 'Patients can move or cancel up to 24 hours before', 'A missed appointment texts the patient open times that week', 'Patients get a text when an appointment is booked, moved or cancelled']]],
  'modules/01-today.md': [['h1', 'Today'], ['lead', 'The front desk’s day at one clinic: who is next, who is waiting, who is still to pay.'],
    ['h2', 'Sections'], ['table', ['Section', 'Shows', 'From'], [['Counts', 'Booked, checked in, waiting', '`appointments`'], ['Next up', 'Today’s appointments, with Check in', '`appointments`, `patients`'], ['Waiting room', 'Checked in, not yet seen', '`appointments`'], ['To pay', 'Seen today, invoice open', '`invoices`']]],
    ['h2', 'Where it shows up'], ['p', '`/today` is where the front desk lands after `/sign-in`. Their menu holds Today, Appointments, Patients and Invoices.']],
  'modules/02-my-day.md': [['h1', 'My day'], ['lead', 'A physio’s patients today, in order, and the notes still to write.'],
    ['ul', ['Each patient with their time and kind of visit', 'Notes still to write come first']],
    ['h2', 'Where it shows up'], ['p', '`/my-day` is where physios land.']],
  'modules/03-appointments.md': [['h1', 'Appointments'], ['lead', 'One visit by one patient, at one clinic, at one time.'],
    ['h2', 'States'], ['p', 'An appointment changes state only through the moves below.'], ['fig'],
    ['h2', 'Fields'], ['table', ['Field', 'Type', 'Holds'], [['`starts_at`', '`timestamptz`', 'When the visit begins'], ['`patient_id`', '`uuid → patients.id`', 'Who is coming'], ['`clinic_id`', '`uuid → clinics.id`', 'Where the visit happens'], ['`status`', '`enum`', 'Booked, checked in, seen, cancelled or missed']]],
    ['h2', 'Where it shows up'], ['p', '`/appointments` is a week by physio and day, at one clinic or all six.']],
  'modules/04-patients.md': [['h1', 'Patients'], ['lead', 'Find and add patients; one patient’s visits and invoices.'],
    ['table', ['Column', 'Shows'], [['Name', 'Full name'], ['Phone', 'For texts'], ['Next visit', 'Day, time and physio'], ['Clinic', 'Their usual clinic']]],
    ['h2', 'One patient'], ['ul', ['Their visits, past and booked', 'Their invoices', '{+Their emergency contact, with a phone number+}']],
    ['h2', 'Where it shows up'], ['p', '`/patients` lists them; `/patients/[id]` is one patient.']],
  'modules/05-clinics.md': [['h1', 'Clinics'], ['lead', 'All six clinics this week, and their opening hours.'],
    ['table', ['Clinic', 'Opens', 'Closes'], [['Harbour Quay', '08:00', '19:00'], ['Stockbridge', '08:00', '18:00'], ['Portobello', '09:00', '18:00'], ['Morningside', '08:00', '19:00'], ['Bruntsfield', '09:00', '17:30'], ['Musselburgh', '09:00', '17:00']]],
    ['h2', 'Where it shows up'], ['p', '`/clinics` is where the operations manager lands.']],
  'modules/06-invoices.md': [['h1', 'Invoices'], ['lead', 'What a visit costs and how it was paid.'],
    ['h2', 'States'], ['p', 'Open, then paid. The operations manager can write one off with a note.'],
    ['h2', 'Fields'], ['table', ['Field', 'Type', 'Holds'], [['`amount`', '`numeric(10,2)`', 'The visit’s price'], ['`paid_by`', '`enum`', 'Card, insurer or package'], ['`status`', '`enum`', 'Open, paid or written off']]],
    ['h2', 'Where it shows up'], ['p', '`/invoices` lists open invoices first.']],
  'modules/07-book-online.md': [['h1', 'Book online'], ['lead', 'Patients pick a clinic, a time and leave their details.'],
    ['ol', ['Pick one of six clinics', 'Pick a free time', 'Name, email and phone; assessments take a £20 deposit']],
    ['h2', 'Where it shows up'], ['p', '`/book` is public.']],
  'modules/08-sign-in.md': [['h1', 'Sign in'], ['lead', 'Staff sign in with their email and password, then land on their first page.'],
    ['table', ['Role', 'Lands on'], [['Front desk', '`/today`'], ['Physio', '`/my-day`'], ['Operations manager', '`/clinics`']]],
    ['p', '`/book` stays outside it: patients book without an account.']],
  'access.md': [['h1', 'Access'], ['lead', 'Who can open each page.'],
    ['table', ['Page', 'Front desk', 'Physio', 'Manager', 'Patient'], [['`/today`', '✓', '—', '✓', '—'], ['`/my-day`', '—', '✓', '—', '—'], ['`/appointments`', '✓', 'Own', '✓', '—'], ['`/patients`', '✓', '—', '✓', '—'], ['`/patients/[id]`', '✓', 'Own', '✓', '—'], ['`/clinics`', '—', '—', '✓', '—'], ['`/invoices`', '✓', '—', '✓', '—'], ['`/book`', '—', '—', '—', '✓'], ['`/sign-in`', '✓', '✓', '✓', '—']]]],
  'flows.md': [['h1', 'Flows'], ['h2', 'A first assessment'],
    ['ol', ['Amina Yusuf books an assessment at Harbour Quay on `/book` and pays the £20 deposit', 'She gets a text that it is booked', 'The front desk checks Amina in on `/today`', 'Dr Hale sees Amina on `/my-day`', 'The front desk takes payment on `/invoices`']],
    ['h2', 'A missed follow-up'], ['ol', ['Amina doesn’t arrive for her follow-up', 'The front desk marks it missed', 'Amina gets a text with open times that week']]],
  'design.md': [['h1', 'Design'], ['lead', 'Clinical but warm: white space, a soft teal accent and large touch targets for the front desk.'],
    ['table', ['Token', 'Value'], [['Canvas', '`#F6F8F7`'], ['Ink', '`#14211F`'], ['Accent', '`#1F7A6D`'], ['Headings', 'Fraunces'], ['Body', 'Inter'], ['Density', 'Comfortable'], ['Corners', 'Rounded']]]],
};

/* columns: [name, type, default, relation, 'opt', 'new' (added in version 2)]. The generator adds id, created_at and updated_at itself. */
var TABLES = [
  { name: 'patients', cols: [['name', 'text'], ['email', 'text'], ['phone', 'text'], ['date_of_birth', 'date', '', '', 'opt'], ['gp_consent', 'boolean', 'false'], ['notes', 'text', '', '', 'opt'], ['clinic_id', 'uuid', '', 'clinics.id'], ['emergency_contact', 'text', '', '', 'opt', 'new']],
    idx: [['patients_email_key', 'email'], ['patients_clinic_id_idx', 'clinic_id']] },
  { name: 'clinics', cols: [['name', 'text'], ['address', 'text'], ['phone', 'text', '', '', 'opt'], ['opens_at', 'time', "'08:00'"], ['closes_at', 'time', "'18:00'"]],
    idx: [['clinics_name_key', 'name']] },
  { name: 'appointments', cols: [['patient_id', 'uuid', '', 'patients.id'], ['clinic_id', 'uuid', '', 'clinics.id'], ['physio', 'text'], ['starts_at', 'timestamptz'], ['ends_at', 'timestamptz'], ['kind', 'enum', "'follow_up'"], ['status', 'enum', "'booked'"], ['deposit_paid', 'boolean', 'false'], ['reminder_sent_at', 'timestamptz', '', '', 'opt'], ['notes', 'text', '', '', 'opt']],
    idx: [['appointments_clinic_id_starts_at_idx', 'clinic_id, starts_at'], ['appointments_physio_starts_at_key', 'physio, starts_at']] },
  { name: 'invoices', cols: [['appointment_id', 'uuid', '', 'appointments.id'], ['amount', 'numeric(10,2)'], ['paid_by', 'enum', '', '', 'opt'], ['status', 'enum', "'open'"], ['issued_on', 'date'], ['paid_on', 'date', '', '', 'opt']],
    idx: [['invoices_appointment_id_key', 'appointment_id']] }
];

var WF = '../../../tools/modctl/schema/app/workflow.v2.schema.json';
var appt = { $schema: WF, kind: 'stateMachine', name: 'appointmentFlow', label: 'Appointment', subject: 'Appointment', initial: 'BOOKED',
  states: ['BOOKED', 'CHECKED_IN', 'SEEN', 'CANCELLED', 'MISSED'], final: ['SEEN', 'CANCELLED', 'MISSED'],
  transitions: [
    { action: 'checkIn', label: 'Check in', from: 'BOOKED', to: 'CHECKED_IN', roles: '@FRONT', effects: [{ set: { arrivedAt: '$now' } }] },
    { action: 'complete', label: 'Finish', from: 'CHECKED_IN', to: 'SEEN', roles: 'PHYSIO' },
    { action: 'cancel', label: 'Cancel', from: 'BOOKED', to: 'CANCELLED', roles: '@FRONT|PATIENT', pre: { where: [{ test: { '$row.startsAt': { gte: '$now+24h' } }, message: 'Cancel at least 24 hours before' }] } },
    { action: 'markMissed', label: 'Mark missed', from: 'BOOKED', to: 'MISSED', roles: '@FRONT', effects: [{ notify: { to: '$row.patient', via: 'sms', template: 'openSlotsThisWeek' } }] }
  ] };
var man1 = { $schema: '../../tools/modctl/schema/app/manifest.v2.schema.json', version: 2,
  app: { name: 'harbour-clinics', title: 'Harbour Clinics', description: 'Bookings, check-in and billing for six physiotherapy clinics.', currency: 'GBP', locale: 'en-GB', timezone: 'Europe/London', dev: { webPort: 4120, apiPort: 4121 } },
  backend: { roles: [{ name: 'FRONT_DESK', label: 'Front desk', staff: true }, { name: 'PHYSIO', label: 'Physio', staff: true }, { name: 'MANAGER', label: 'Operations manager', staff: true }, { name: 'PATIENT', label: 'Patient', staff: false }],
    groups: { FRONT: 'ADMIN|MANAGER|FRONT_DESK', STAFF: 'ADMIN|MANAGER|FRONT_DESK|PHYSIO' },
    entities: [
      { model: 'Patient', label: ['name'], fields: { name: 'string', email: 'email', phone: 'phone', dateOfBirth: 'date?', gpConsent: 'boolean=false', notes: 'text?', clinic: { relation: 'Clinic' } } },
      { model: 'Appointment', label: ['startsAt'], fields: { patient: { relation: 'Patient' }, clinic: { relation: 'Clinic' }, physio: 'string', startsAt: 'datetime', endsAt: 'datetime', kind: 'enum:ASSESSMENT|FOLLOW_UP|SPORTS_MASSAGE=FOLLOW_UP', depositPaid: 'boolean=false', reminderSentAt: 'datetime?', notes: 'text?' } }
    ] },
  frontend: { brand: { name: 'Harbour Clinics' }, design: { colors: { background: '#F6F8F7', foreground: '#14211F', primary: '#1F7A6D' }, typography: { heading: 'fraunces', body: 'inter' } } } };
var man2 = JSON.parse(JSON.stringify(man1)); man2.backend.entities[0].fields.emergencyContact = 'text?';
var SCREENS1 = { screens: [
  { key: 'today', title: 'Today', path: '/today', roles: ['FRONT_DESK', 'MANAGER'], kind: 'dashboard', landing: ['FRONT_DESK'] },
  { key: 'myDay', title: 'My day', path: '/my-day', roles: ['PHYSIO'], kind: 'list', landing: ['PHYSIO'] },
  { key: 'appointments', title: 'Appointments', path: '/appointments', roles: ['FRONT_DESK', 'PHYSIO', 'MANAGER'], kind: 'calendar' },
  { key: 'patients', title: 'Patients', path: '/patients', roles: ['FRONT_DESK', 'MANAGER'], kind: 'list', record: '/patients/[id]', recordShows: ['visits', 'invoices'] },
  { key: 'clinics', title: 'Clinics', path: '/clinics', roles: ['MANAGER'], kind: 'dashboard', landing: ['MANAGER'] },
  { key: 'invoices', title: 'Invoices', path: '/invoices', roles: ['FRONT_DESK', 'MANAGER'], kind: 'list' },
  { key: 'book', title: 'Book online', path: '/book', roles: ['PATIENT'], kind: 'public' },
  { key: 'signIn', title: 'Sign in', path: '/sign-in', roles: ['STAFF'], kind: 'form' }
], menu: { FRONT_DESK: ['today', 'appointments', 'patients', 'invoices'] } };
var SCREENS2 = JSON.parse(JSON.stringify(SCREENS1)); SCREENS2.screens[3].recordShows.push('emergencyContact');
var JSONS = { 'screens.json': [SCREENS1, SCREENS2], 'workflows/appointment.workflow.json': [appt, appt], 'harbour-clinics.manifest.json': [man1, man2] };
var ORDER = ['README.md', 'SPEC.md', 'modules/01-today.md', 'modules/02-my-day.md', 'modules/03-appointments.md', 'modules/04-patients.md', 'modules/05-clinics.md', 'modules/06-invoices.md', 'modules/07-book-online.md', 'modules/08-sign-in.md',
  'data-model.md', 'access.md', 'flows.md', 'design.md', 'workflows/appointment.workflow.json', 'harbour-clinics.manifest.json', 'screens.json'];
var HOLDS = { 'README.md': 'The folder', 'SPEC.md': 'Roles, lifecycle, rules', 'data-model.md': 'Every table', 'access.md': 'Who opens what', 'flows.md': 'Journeys', 'design.md': 'The look', 'screens.json': 'Pages and paths', 'harbour-clinics.manifest.json': 'The manifest', 'workflows/appointment.workflow.json': 'The lifecycle' };
/* the map's keys → their file */
var FOR = { 'node:today': 'modules/01-today.md', 'node:myday': 'modules/02-my-day.md', 'node:appts': 'modules/03-appointments.md', 'node:patients': 'modules/04-patients.md', 'node:clinics': 'modules/05-clinics.md',
  'node:invoices': 'modules/06-invoices.md', 'node:book': 'modules/07-book-online.md', 'node:signin': 'modules/08-sign-in.md', 'note:missed': 'SPEC.md', 'note:notify': 'SPEC.md' };

function mdCounts(blocks) {
  var s = JSON.stringify(blocks), p = (s.match(/\{\+/g) || []).length + (s.match(/"\+`/g) || []).length, m = (s.match(/\{-/g) || []).length;
  return [p, m];
}
function lines(o) { return JSON.stringify(o, null, 2).split('\n'); }
function diff(a, b) {                                       // LCS on lines; fine for files of a few hundred lines
  var n = a.length, m = b.length, t = [], i, j;
  for (i = 0; i <= n; i++) { t.push(new Int16Array(m + 1)); }
  for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) t[i][j] = a[i] === b[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  var out = []; i = 0; j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) { out.push(['ctx', a[i], i + 1, j + 1]); i++; j++; }
    else if (i < n && (j >= m || t[i + 1][j] >= t[i][j + 1])) { out.push(['rm', a[i], i + 1, '']); i++; }
    else { out.push(['add', b[j], '', j + 1]); j++; }
  }
  return out;
}
function counts(path) {
  if (MD[path]) return mdCounts(MD[path]);
  if (path === 'data-model.md') { var c = 0; TABLES.forEach(function (t) { t.cols.forEach(function (x) { if (x[5]) c++; }); }); return [c, 0]; }
  if (JSONS[path]) { var d = diff(lines(JSONS[path][0]), lines(JSONS[path][1])), p = 0, m = 0; d.forEach(function (x) { if (x[0] === 'add') p++; if (x[0] === 'rm') m++; }); return [p, m]; }
  return [0, 0];
}
var changed = function (path) { var c = counts(path); return c[0] + c[1] > 0; };
function inline(s, v1) {
  s = esc(s);
  s = v1 ? s.replace(/\{\+[\s\S]*?\+\}/g, '').replace(/\{-([\s\S]*?)-\}/g, '$1')
    : s.replace(/\{\+([\s\S]*?)\+\}/g, '<ins class="k-specdoc__add"><span class="k-sr">Added: </span>$1</ins>').replace(/\{-([\s\S]*?)-\}/g, '<del class="k-specdoc__rm"><span class="k-sr">Removed: </span>$1</del>');
  return s.replace(/`([^`]+)`/g, '<code class="k-specdoc__c">$1</code>');
}
function blocksHtml(blocks, v1) {
  return blocks.map(function (b) {
    var k = b[0];
    if (k === 'h1') return '<h1 class="k-specdoc__h1">' + inline(b[1], v1) + '</h1>';
    if (k === 'lead') return '<p class="k-specdoc__p k-specdoc__lead">' + inline(b[1], v1) + '</p>';
    if (k === 'h2' || k === 'h3') return '<' + k + ' class="k-specdoc__' + k + '">' + inline(b[1], v1) + '</' + k + '>';
    if (k === 'p') return '<p class="k-specdoc__p">' + inline(b[1], v1) + '</p>';
    if (k === 'fig') return DIAGRAM;
    if (k === 'ul' || k === 'ol') return '<' + k + ' class="k-specdoc__list">' + b[1].map(function (x) { var h = inline(x, v1); return h ? '<li>' + h + '</li>' : ''; }).join('') + '</' + k + '>';
    if (k === 'table') return '<div class="k-specdoc__tablewrap" tabindex="0" role="region" aria-label="' + esc(b[1][0]) + '"><table class="k-specdoc__table"><thead><tr>' + b[1].map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      b[2].map(function (r) { var add = r[0].charAt(0) === '+'; if (add && v1) return ''; return '<tr' + (add ? ' class="k-specdoc__add-row"' : '') + '>' + r.map(function (c, i) { return '<td>' + (add && i === r.length - 1 ? '<span class="k-sr">Added: </span>' : '') + inline(i === 0 && add ? c.slice(1) : c, v1) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    return '';
  }).join('');
}
function pathHtml(path, cls) {
  var full = ROOT + path, cut = full.lastIndexOf('/') + 1;
  return '<span class="k-' + cls + '__path" data-full="' + full + '"><span class="k-' + cls + '__dir" data-clip>' + full.slice(0, cut) + '&lrm;</span><span class="k-' + cls + '__file" data-clip>' + full.slice(cut) + '</span></span>';
}
function pickHtml() {
  return '<div class="k-specdoc__pick"><button class="k-btn k-btn--secondary k-btn--sm" aria-haspopup="listbox" aria-expanded="false" data-pick><span class="k-btn__label"><span>Version ' + S.ver + '</span>' + I('caret-up-down', 'k-i--sm') + '</span></button>' +
    '<div class="k-specdoc__menu" role="listbox" aria-label="Versions">' + VERSIONS.map(function (v) {
      return '<button class="k-specdoc__opt" role="option" aria-selected="' + (v[0] === S.ver) + '" data-v="' + v[0] + '">' + I('check', 'k-i--sm') + '<span class="k-specdoc__opt-t">Version ' + v[0] + '</span><span class="k-specdoc__opt-w">' + v[1] + '</span><span class="k-specdoc__opt-d">' + v[2] + '</span></button>';
    }).join('') + '</div></div>' +
    (S.ver === 1 ? '<button class="k-iconbtn k-specdoc__compare" aria-label="Compare with version 1" data-tip="Nothing earlier to compare with" aria-pressed="false" aria-disabled="true">'
      : '<button class="k-iconbtn k-specdoc__compare" aria-label="Compare with version 1" data-tip="Compare with version 1" aria-pressed="' + S.cmp + '">') + I('git-diff') + '</button>';
}
function noteHtml(c) {
  return '<div class="k-specdoc__note" role="status">' + I('git-diff', 'k-i--sm') + (c[0] + c[1] ? '<span class="k-specdoc__plus k-num">+' + c[0] + '</span><span class="k-specdoc__minus k-num">−' + c[1] + '</span><span>since version 1</span>' : '<span>No changes since version 1</span>') + '</div>';
}
function schemaHtml(t, v1) {
  var cols = t.cols.filter(function (c) { return !(v1 && c[5]); });
  return '<section class="k-schema" aria-label="' + t.name + ' table" id="t-' + t.name + '"><header class="k-schema__head">' + I('table') + '<h3 class="k-schema__name">' + t.name + '</h3><span class="k-schema__meta" aria-live="polite"><span class="k-num">' + cols.length + '</span> columns</span>' +
    '<button class="k-iconbtn k-schema__copy" aria-label="Copy for a developer" data-tip="Copy for a developer" data-copy="' + t.name + '">' + I('copy') + '</button></header>' +
    '<div class="k-schema__scroll"><table class="k-schema__table"><colgroup><col><col style="width:128px"><col style="width:96px"><col style="width:136px"></colgroup><thead><tr><th scope="col">Column</th><th scope="col">Type</th><th scope="col">Default</th><th scope="col">Relation</th></tr></thead><tbody>' +
    cols.map(function (c) {
      var name = c[5] ? '<ins class="k-specdoc__add"><span class="k-sr">Added: </span>' + c[0] + '</ins>' : c[0];
      return '<tr class="k-schema__row"><td class="k-schema__c-name" data-full="' + c[0] + '">' + name + (c[4] === 'pk' ? '<span class="k-schema__pk" data-tip="Primary key">' + I('key', 'k-i--sm') + '<span class="k-sr">primary key</span></span>' : '') + '</td>' +
        '<td data-full="' + c[1] + '">' + c[1] + (c[4] === 'opt' ? '<span class="k-schema__opt" data-tip="Optional">?<span class="k-sr"> optional</span></span>' : '') + '</td><td' + (c[2] ? ' data-full="' + esc(c[2]) + '"' : '') + '>' + esc(c[2] || '') + '</td>' +
        '<td>' + (c[3] ? '<button class="k-schema__ref" data-tip="Open ' + c[3].split('.')[0] + '" data-ref="' + c[3].split('.')[0] + '">→ ' + c[3] + '</button>' : '') + '</td></tr>';
    }).join('') + '</tbody><tbody><tr class="k-schema__sub"><th scope="colgroup" colspan="4">Indexes</th></tr>' +
    t.idx.map(function (x) { return '<tr class="k-schema__row"><td class="k-schema__c-name" colspan="2" data-full="' + x[0] + '">' + x[0] + '</td><td colspan="2" data-full="' + x[1] + '">' + x[1] + '</td></tr>'; }).join('') + '</tbody></table></div></section>';
}
function jsonLine(l) {
  return esc(l).replace(/(&quot;|")((?:[^"\\]|\\.)*?)"(\s*:)?|(-?\b\d+(?:\.\d+)?\b)|\b(true|false|null)\b|([{}\[\],:])/g, function (m, q, str, colon, num, kw, pun) {
    if (str !== undefined) return colon ? '<span class="k-code__key">"' + str + '"</span><span class="k-code__pun">:</span>' : '<span class="k-code__' + (str.charAt(0) === '$' ? 'hot' : 'str') + '">"' + str + '"</span>';
    if (num) return '<span class="k-code__num">' + num + '</span>';
    if (kw) return '<span class="k-code__kw">' + kw + '</span>';
    return '<span class="k-code__pun">' + pun + '</span>';
  });
}
function codeHtml(path) {
  var pair = JSONS[path], name = path.split('/').pop(), isDiff = S.cmp && S.ver === 2, body, stat = '';
  if (isDiff) {
    var d = diff(lines(pair[0]), lines(pair[1])), c = counts(path), near = d.map(function () { return false; });
    d.forEach(function (x, i) { if (x[0] !== 'ctx') for (var k = Math.max(0, i - 3); k <= Math.min(d.length - 1, i + 3); k++) near[k] = true; });
    if (!c[0] && !c[1]) near = near.map(function () { return true; });
    body = d.map(function (x, i) {                            // hunks: three lines of context around each change
      if (!near[i]) { if (i && !near[i - 1]) return ''; var n = 0; while (i + n < d.length && !near[i + n]) n++; return '<span class="k-code__line k-code__line--ctx"><span class="k-code__ln" data-n=""></span><span class="k-code__ln" data-n=""></span><span class="k-code__sign" data-s=""></span><span class="k-code__txt">⋯ ' + n + ' lines</span></span>'; }
      var s = x[0] === 'add' ? '+' : x[0] === 'rm' ? '−' : '';
      return '<span class="k-code__line k-code__line--' + x[0] + '"><span class="k-code__ln" data-n="' + x[2] + '"></span><span class="k-code__ln" data-n="' + x[3] + '"></span><span class="k-code__sign" data-s="' + s + '"></span><span class="k-code__txt">' + (s ? '<span class="k-sr">' + (s === '+' ? 'added: ' : 'removed: ') + '</span>' : '') + jsonLine(x[1]) + '</span></span>';
    }).join('');
    stat = '<span class="k-code__stat k-num" data-tip="' + c[0] + ' added · ' + c[1] + ' removed"><span class="k-code__plus">+' + c[0] + '</span><span class="k-code__minus">−' + c[1] + '</span></span>';
  } else {
    body = lines(pair[S.ver - 1]).map(function (l, i) { return '<span class="k-code__line"><span class="k-code__ln" data-n="' + (i + 1) + '"></span><span class="k-code__txt">' + jsonLine(l) + '</span></span>'; }).join('');
  }
  return '<figure class="k-code' + (isDiff ? ' k-code--diff' : '') + '" data-doc><div class="k-code__head">' + I(isDiff ? 'git-diff' : 'brackets-curly') + pathHtml(path, 'code') + stat + pickHtml() +
    '<button class="k-iconbtn k-code__copy" aria-label="Copy" data-tip="Copy" data-copy>' + I('copy') + '</button></div>' +
    '<div class="k-code__scroll" tabindex="0" role="region" aria-label="' + name + '"><pre class="k-code__pre"><code class="k-code__code">' + body + '</code></pre></div></figure>';
}
function kCopy(btn, text) {
  if (btn.getAttribute('aria-disabled') || btn.dataset.busy) return; btn.dataset.busy = 1;
  try { navigator.clipboard && navigator.clipboard.writeText(text).catch(function () {}); } catch (_) {}
  var tip = btn.getAttribute('data-tip'); Kiln.swap(btn, I('check')); btn.setAttribute('data-tip', 'Copied');
  setTimeout(function () { Kiln.swap(btn, I('copy')); btn.setAttribute('data-tip', tip); delete btn.dataset.busy; }, 1600);
}
function prisma(t) {
  var T = { uuid: 'String @db.Uuid', text: 'String', boolean: 'Boolean', date: 'DateTime @db.Date', timestamptz: 'DateTime', time: 'String', enum: 'String', 'numeric(10,2)': 'Decimal @db.Decimal(10, 2)' };
  return 'model ' + t.name + ' {\n' + t.cols.map(function (c) { return '  ' + c[0] + ' ' + T[c[1]].replace(/^(\w+)/, '$1' + (c[4] === 'opt' ? '?' : '')) + (c[4] === 'pk' ? ' @id @default(uuid())' : c[2] ? ' @default(' + c[2].replace(/'/g, '"') + ')' : ''); }).join('\n') + '\n}';
}

/* ---------- the files: every file one click away (SpecDoc's own list, for files instead of versions) ---------- */
function filesHtml() {
  return '<div class="k-specdoc__pick s-plan-files"><button class="k-iconbtn" aria-haspopup="listbox" aria-expanded="false" data-pick-files aria-label="All files" data-tip="All files">' + I('files') + '</button>' +
    '<div class="k-specdoc__menu" role="listbox" aria-label="Files">' + ORDER.map(function (p) {
      var name = p.split('/').pop(), holds = HOLDS[p] || (MD[p] ? MD[p][0][1] : '');
      return '<button class="k-specdoc__opt" role="option" aria-selected="' + (p === S.sel) + '" data-file="' + p + '">' + I('check', 'k-i--sm') + '<span class="k-specdoc__opt-t" data-trunc>' + esc(name) + '</span><span class="k-specdoc__opt-w">' + esc(holds) + '</span></button>';
    }).join('') + '</div></div>';
}

/* ---------- the reader ---------- */
var reader = null;
function renderReader(keepScroll, anchor) {
  var path = S.sel, v1 = S.ver === 1, old = reader.querySelector('.k-specdoc__body, .k-code__scroll'), top = keepScroll && old ? old.scrollTop : 0, html;
  if (JSONS[path]) html = codeHtml(path);
  else {
    var body = path === 'data-model.md'
      ? '<h1 class="k-specdoc__h1">Data model</h1><p class="k-specdoc__p k-specdoc__lead">4 tables · ' + (v1 ? 28 : 29) + ' columns</p><div class="s-plan-tables">' + TABLES.map(function (t) { return schemaHtml(t, v1); }).join('') + '</div>'
      : blocksHtml(MD[path], v1);
    html = '<div class="k-specdoc" data-doc' + (S.cmp && !v1 ? ' data-compare' : '') + '><header class="k-specdoc__head">' + I('file-text') + pathHtml(path, 'specdoc') + filesHtml() + pickHtml() + '</header>' + noteHtml(counts(path)) +
      '<div class="k-specdoc__body"><article class="k-specdoc__doc">' + body + '</article></div></div>';
  }
  reader.innerHTML = html;
  if (JSONS[path]) { var pk = reader.querySelector('.k-code__head .k-specdoc__pick'); if (pk) pk.insertAdjacentHTML('beforebegin', filesHtml()); }
  var nb = reader.querySelector('.k-specdoc__body, .k-code__scroll'); if (nb) nb.scrollTop = top;
  if (anchor) { var t = reader.querySelector('#t-' + anchor); if (t && nb) nb.scrollTop = t.offsetTop - nb.offsetTop - 16; }
  fit();
}
/* text cut by an ellipsis carries its full text as a tooltip */
function fit() {
  if (!reader) return;
  reader.querySelectorAll('[data-full]').forEach(function (el) {
    var p = el.querySelectorAll('[data-clip]'), over = false;
    [].forEach.call(p.length ? p : [el], function (c) { if (c.scrollWidth > c.clientWidth + 1) over = true; });
    if (over) el.setAttribute('data-tip', el.getAttribute('data-full')); else el.removeAttribute('data-tip');
  });
}
function menus(except) { reader.querySelectorAll('.k-specdoc__menu[data-open]').forEach(function (m) { if (m !== except) { m.removeAttribute('data-open'); var b = m.previousElementSibling; if (b) b.setAttribute('aria-expanded', 'false'); } }); }
function toggle(btn) {
  var m = btn.nextElementSibling, open = !m.hasAttribute('data-open'); menus(m);
  m.toggleAttribute('data-open', open); btn.setAttribute('aria-expanded', String(open));
  if (open) (m.querySelector('[aria-selected="true"]') || m.firstElementChild).focus();
}
function open(path, anchor) {
  if (!reader || !path) return;
  if (path !== S.sel || anchor) { S.sel = path; renderReader(false, anchor); }
}
function mount(el) {
  reader = el;
  reader.addEventListener('click', function (e) {
    var t;
    if (!e.target.closest('.k-specdoc__pick')) menus();
    if ((t = e.target.closest('[data-pick], [data-pick-files]'))) { toggle(t); return; }
    if ((t = e.target.closest('[data-file]'))) { menus(); open(t.dataset.file); var f = reader.querySelector('[data-pick-files]'); if (f) f.focus(); return; }
    if ((t = e.target.closest('.k-specdoc__opt[data-v]'))) { var v = +t.dataset.v; menus(); if (v !== S.ver) { S.ver = v; if (v === 1) S.cmp = false; renderReader(true); reader.querySelector('[data-pick]').focus(); } return; }
    if ((t = e.target.closest('.k-specdoc__compare'))) {
      if (t.getAttribute('aria-disabled')) return;
      S.cmp = !S.cmp;
      if (JSONS[S.sel]) { renderReader(); reader.querySelector('.k-specdoc__compare').focus(); }
      else { t.setAttribute('aria-pressed', String(S.cmp)); reader.querySelector('[data-doc]').toggleAttribute('data-compare', S.cmp); }
      return;
    }
    if ((t = e.target.closest('[data-src]'))) { var fig = t.closest('.k-specdoc__fig'), on = !fig.hasAttribute('data-source'); fig.toggleAttribute('data-source', on); t.setAttribute('aria-pressed', String(on)); return; }
    if ((t = e.target.closest('[data-ref]'))) { var target = reader.querySelector('#t-' + t.dataset.ref); if (target) target.scrollIntoView({ block: 'start' }); return; }
    if ((t = e.target.closest('[data-copy]'))) {
      if (t.dataset.copy) kCopy(t, prisma(TABLES.filter(function (x) { return x.name === t.dataset.copy; })[0]));
      else kCopy(t, [].map.call(reader.querySelectorAll('.k-code__line'), function (l) { var s = l.querySelector('[data-s]'); return (s && s.dataset.s ? s.dataset.s + ' ' : '') + l.querySelector('.k-code__txt').textContent.replace(/^(added|removed): /, ''); }).join('\n'));
    }
  });
  reader.addEventListener('keydown', function (e) {
    var m = reader.querySelector('.k-specdoc__menu[data-open]'); if (!m) return;
    if (e.key === 'Escape') { e.stopPropagation(); menus(); m.previousElementSibling.focus(); return; }
    var all = [].slice.call(m.querySelectorAll('.k-specdoc__opt')), i = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); all[Math.min(i + 1, all.length - 1)].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); all[Math.max(i - 1, 0)].focus(); }
  });
  document.addEventListener('click', function (e) { if (!reader.contains(e.target)) menus(); });
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(reader);
  if (document.fonts) document.fonts.ready.then(fit);
  renderReader();
}
window.PlanSpec = { mount: mount, open: open,
  pick: function (key) { if (/^rec:/.test(key)) open('data-model.md', key.slice(4)); else open(FOR[key]); return !!(FOR[key] || /^rec:/.test(key)); } };
})();
