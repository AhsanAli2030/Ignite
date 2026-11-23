/**
 * Harbour Clinics beyond its Brief: what the Plan stage writes (data model, workflow, screens, look, demo data)
 * and what the Build draws, as the approved screens show it (studio/design/screens: plan-spec.js,
 * technical-plan.html, building-pages.js, live-app.js). Version 2 of the plan adds a patient's emergency contact.
 */
import type { DesignTokens, RawEntity, RawWorkflow, ScreensPlan, Sketch, SpecModel } from 'studio-shared';

const rel = (relation: string, extra: { unique?: boolean } = {}) => ({ relation, onDelete: 'Restrict', ...extra });

const appointmentFlow: RawWorkflow = {
  kind: 'stateMachine', name: 'appointmentFlow', label: 'Appointment', subject: 'Appointment', initial: 'BOOKED',
  states: ['BOOKED', 'CHECKED_IN', 'SEEN', 'CANCELLED', 'MISSED'], final: ['SEEN', 'CANCELLED', 'MISSED'],
  transitions: [
    { action: 'checkIn', label: 'Check in', from: 'BOOKED', to: 'CHECKED_IN', roles: '@FRONT', effects: [{ set: { arrivedAt: '$now' } }] },
    { action: 'complete', label: 'Finish', from: 'CHECKED_IN', to: 'SEEN', roles: 'PHYSIO' },
    { action: 'cancel', label: 'Cancel', from: 'BOOKED', to: 'CANCELLED', roles: '@FRONT|PATIENT', pre: { where: [{ test: { '$row.startsAt': { gte: '$now+24h' } }, message: 'Cancel at least 24 hours before' }] } },
    { action: 'markMissed', label: 'Mark missed', from: 'BOOKED', to: 'MISSED', roles: '@FRONT', effects: [{ notify: { to: ['$row.patient.user', { roles: ['PHYSIO'] }], title: 'An open slot this week' } }] },   // who it tells, as a real workflow writes it: a person of the record, and a role
  ],
};

const patient = (v: 1 | 2): RawEntity => ({
  model: 'Patient', label: ['name'],
  fields: { name: 'string', email: 'string!unique', phone: 'string', dateOfBirth: 'date?', gpConsent: 'boolean=false', notes: 'text?', clinic: rel('Clinic'), ...(v === 2 ? { emergencyContact: 'string?' } : {}) },
});

/** The plan's data model: `version` 2 keeps each patient's emergency contact (the one change the screens make). */
export const harbourModel = (version: 1 | 2 = 1): SpecModel => ({
  roles: [
    { name: 'FRONT_DESK', label: 'Front desk', staff: true, description: 'Books, checks in and takes payment at one clinic' },
    { name: 'PHYSIO', label: 'Physio', staff: true, description: 'Sees their patients today and writes notes' },
    { name: 'MANAGER', label: 'Operations manager', staff: true, description: 'Watches all six clinics' },
    { name: 'PATIENT', label: 'Patient', staff: false, description: 'Books online, without an account' },
  ],
  entities: [
    patient(version),
    { model: 'Clinic', label: ['name'], fields: { name: 'string!unique', address: 'text', phone: 'string?', opensAt: 'string=08:00', closesAt: 'string=18:00' } },
    {
      model: 'Appointment', label: ['startsAt'], unique: [['physio', 'startsAt']],
      fields: { patient: rel('Patient'), clinic: rel('Clinic'), physio: 'string', startsAt: 'datetime', endsAt: 'datetime', kind: { values: ['ASSESSMENT', 'FOLLOW_UP', 'SPORTS_MASSAGE'], default: 'FOLLOW_UP' }, depositPaid: 'boolean=false', reminderSentAt: 'datetime?', notes: 'text?' },
    },
    {
      model: 'Invoice', label: ['issuedOn'],
      fields: { appointment: rel('Appointment', { unique: true }), amount: 'money', paidBy: { values: ['CARD', 'INSURER', 'PACKAGE'], optional: true }, status: { values: ['OPEN', 'PAID', 'WRITTEN_OFF'], default: 'OPEN' }, issuedOn: 'date', paidOn: 'date?' },
    },
  ],
  workflows: [appointmentFlow],
});

/** The eight pages of studio/design/screens/SCREENS.md, in its order, and who lands where. */
export const HARBOUR_SCREENS: ScreensPlan = {
  pages: [
    { id: 'today', surface: 'staff', path: '/today', title: 'Today', roles: 'FRONT_DESK|MANAGER', kind: 'dashboard', entity: 'Appointment', about: 'The front desk’s day at one clinic: booked, checked in and waiting counts, who is next, the waiting room and what is still to pay' },
    { id: 'my-day', surface: 'staff', path: '/my-day', title: 'My day', roles: 'PHYSIO', kind: 'list', entity: 'Appointment', about: 'A physio’s patients today, in order, and the notes still to write' },
    { id: 'appointments', surface: 'staff', path: '/appointments', title: 'Appointments', roles: 'FRONT_DESK|PHYSIO|MANAGER', kind: 'list', entity: 'Appointment', about: 'The week by physio and day, at one clinic or all six' },
    { id: 'patients', surface: 'staff', path: '/patients', title: 'Patients', roles: 'FRONT_DESK|MANAGER', kind: 'list', entity: 'Patient', about: 'Find and add patients; /patients/[id] is one patient with their visits and invoices' },
    { id: 'clinics', surface: 'staff', path: '/clinics', title: 'Clinics', roles: 'MANAGER', kind: 'dashboard', entity: 'Clinic', about: 'All six clinics this week, and their opening hours' },
    { id: 'invoices', surface: 'staff', path: '/invoices', title: 'Invoices', roles: 'FRONT_DESK|MANAGER', kind: 'list', entity: 'Invoice', about: 'What each visit cost and how it was paid, open invoices first' },
    { id: 'book', surface: 'site', path: '/book', title: 'Book online', roles: 'PATIENT', kind: 'form', entity: 'Appointment', about: 'Patients pick a clinic and a free time, then leave their details; assessments take a £20 deposit' },
    { id: 'sign-in', surface: 'site', path: '/sign-in', title: 'Sign in', kind: 'auth', about: 'Staff sign in with their email and password, then land on their first page' },
  ],
  surfaces: {
    site: { layout: 'storefront', access: 'public', basePath: '/', home: 'book' },
    staff: { layout: 'console', access: 'FRONT_DESK|PHYSIO|MANAGER', basePath: '/', home: 'today' },
  },
  navbar: {
    links: [{ label: 'Book online', page: 'book' }],
    account: {
      signedOut: [{ label: 'Sign in', page: 'sign-in' }],
      byRole: {
        FRONT_DESK: [{ label: 'Today', page: 'today' }, { label: 'Appointments', page: 'appointments' }, { label: 'Patients', page: 'patients' }, { label: 'Invoices', page: 'invoices' }],
        PHYSIO: [{ label: 'My day', page: 'my-day' }, { label: 'Appointments', page: 'appointments' }, { label: 'Patients', page: 'patients' }],
        MANAGER: [{ label: 'Clinics', page: 'clinics' }, { label: 'Appointments', page: 'appointments' }, { label: 'Invoices', page: 'invoices' }],
      },
    },
  },
  menus: {},
  auth: { signInPage: 'sign-in', landing: { FRONT_DESK: 'today', PHYSIO: 'my-day', MANAGER: 'clinics' } },
  // what the build starts with, and why, in the screens agent's words (building.html)
  lead: { page: 'today', because: 'because the front desk opens it all day' },
};

/** Clinical but warm (flowmap.js HARBOUR.look, live-app.css): the app's own palette, not Kiln's. */
export const HARBOUR_LOOK: DesignTokens = {
  colors: { background: '#F6F8F7', foreground: '#14211F', primary: '#1F7A6D', 'primary-foreground': '#FFFFFF', card: '#FFFFFF', muted: '#E1EFEB', 'muted-foreground': '#5B6E6A', border: '#DCE5E2' },
  fonts: { heading: 'fraunces', body: 'inter', headingFamily: 'Fraunces', bodyFamily: 'Inter' },
  corners: 'rounded', density: 'comfortable',
};

export const HARBOUR_DIRECTION = {
  summary: 'Clinical but warm: white space, a soft teal accent and large touch targets for the front desk',
  fromPerson: true,
  facets: [
    { key: 'mood', text: 'Clinical but warm' },
    { key: 'colour', text: 'A soft teal on a near-white canvas' },
    { key: 'type', text: 'Fraunces headings, Inter body' },
    { key: 'touch', text: 'Large touch targets: the front desk uses a touchscreen' },
  ],
};

/** Demo data: the people live-app.js shows, and the counts flowmap.js records carry. */
export const HARBOUR_SEED = {
  counts: { Clinic: 6, Patient: 12, Appointment: 36, Invoice: 10 },
  rows: 64,
  users: 4,
  demo: [
    { email: 'priya.shah@harbourclinics.co.uk', password: 'harbour123', role: 'FRONT_DESK', firstName: 'Priya', lastName: 'Shah' },
    { email: 'emma.hale@harbourclinics.co.uk', password: 'harbour123', role: 'PHYSIO', firstName: 'Emma', lastName: 'Hale' },
    { email: 'ana.costa@harbourclinics.co.uk', password: 'harbour123', role: 'MANAGER', firstName: 'Ana', lastName: 'Costa' },
    { email: 'amina.yusuf@example.com', password: 'harbour123', role: 'PATIENT', firstName: 'Amina', lastName: 'Yusuf' },
  ],
  sample: {
    Patient: [{ name: 'Amina Yusuf', phone: '07700 900318' }, { name: 'Tom Okafor', phone: '07700 900527' }, { name: 'Lena Brandt', phone: '07700 900142' }, { name: 'Rafael Pires', phone: '07700 900611' }],
    Clinic: [{ name: 'Harbour Quay', opensAt: '08:00', closesAt: '19:00' }, { name: 'Stockbridge', opensAt: '08:00', closesAt: '18:00' }, { name: 'Portobello', opensAt: '09:00', closesAt: '18:00' }, { name: 'Morningside', opensAt: '08:00', closesAt: '19:00' }],
    Appointment: [{ physio: 'Dr Hale', startsAt: 'Tue 10:30' }, { physio: 'Dr Osei', startsAt: 'Tue 11:15' }, { physio: 'Dr Hale', startsAt: 'Wed 09:00' }, { physio: 'Dr Kaur', startsAt: 'Wed 14:45' }],
    Invoice: [{ issuedOn: '12 Mar', amount: 4500, status: 'PAID' }, { issuedOn: '14 Mar', amount: 6000, status: 'OPEN' }, { issuedOn: '15 Mar', amount: 9000, status: 'OPEN' }, { issuedOn: '19 Mar', amount: 4500, status: 'OPEN' }],
  } as Record<string, Record<string, unknown>[]>,
};

/** building-pages.js: each page's sections, top to bottom (the stage fills them in this order). */
export const HARBOUR_SKETCH: Record<string, Sketch[]> = {
  today: [{ k: 'nav' }, { k: 'hero', t: 'Today at Harbour Quay' }, { k: 'kpis', n: 4 }, { k: 'list', n: 7 }],
  'my-day': [{ k: 'nav' }, { k: 'hero', t: 'My day' }, { k: 'list', n: 5 }],
  appointments: [{ k: 'nav' }, { k: 'hero', t: 'This week' }, { k: 'table', n: 5 }],
  patients: [{ k: 'nav' }, { k: 'hero', t: 'Patients' }, { k: 'table', n: 4 }],
  clinics: [{ k: 'nav' }, { k: 'hero', t: 'Six clinics' }, { k: 'list', n: 6 }],
  invoices: [{ k: 'nav' }, { k: 'kpis', n: 3 }, { k: 'table', n: 4 }],
  book: [{ k: 'hero', t: 'Book a physio appointment' }, { k: 'form', n: 4 }],
  'sign-in': [{ k: 'auth', t: 'Harbour Clinics' }],
};
