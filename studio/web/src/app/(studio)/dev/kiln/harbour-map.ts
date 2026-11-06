import type { MapData } from '@/components/studio/map/types';

/**
 * Mock only: Harbour Clinics as the flow map draws it, a typed copy of `FlowMap.HARBOUR` in
 * studio/design/screens/assets/flowmap.js (the map the interview drew, and the plan Studio makes on it). The gallery's
 * `?map=harbour` mounts it; e2e/tests/flowmap.spec.ts checks it still equals the artifact's.
 */
export const HARBOUR: MapData = {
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
