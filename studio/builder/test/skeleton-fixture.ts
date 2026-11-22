/**
 * A realistic Brief written the way the interviewer's prompt now asks (prompt/interviewer.md, "The skeleton" and "Sign-in and accounts"): the mock's
 * Harbour Clinics (studio/web/src/lib/mock/studio/fixtures.ts) with its skeleton. Patients sign up themselves and have a profile, staff are invited by
 * the operations manager, an appointment has a business number, an end worked out from its length, no double-booking of a physio, a booking form that
 * creates one for the caller, moves only the patient on it or the front desk make, a timed "missed" move, and an invoice made when a visit is seen.
 */
import { briefSchema, type Brief } from 'studio-shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';

export function harbourSkeleton(): Brief {
  const b = structuredClone(BRIEFS.harbour);
  return briefSchema.parse({
    ...b,
    skeleton: 1,
    app: { ...b.app, oneLiner: 'Bookings, check-in and billing for six physiotherapy clinics.', publicSite: 'pages' },
    roles: b.roles.map((r) => (r.key === 'patient' ? { ...r, description: 'Signs up in seconds, books and cancels their own appointments' } : r)),
    access: {
      signIn: 'accounts',
      signUp: [{ role: 'patient', how: 'self' }, { role: 'frontDesk', how: 'invite' }, { role: 'physio', how: 'invite' }, { role: 'manager', how: 'created' }],
      inviteBy: ['manager'], manageAccountsBy: ['manager'], verifyEmail: true, twoFactor: 'offered',
    },
    records: [
      {
        key: 'patient', label: 'Patient', description: 'A person who books treatment', profileOf: 'patient',
        fields: [
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'email', label: 'Email', type: 'email', required: true },
          { key: 'phone', label: 'Phone', type: 'phone', required: true },
          { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
          { key: 'gpConsent', label: 'GP consent', type: 'boolean' },
          { key: 'notes', label: 'Notes', type: 'longText', see: ['frontDesk', 'physio', 'manager'] },
        ],
      },
      {
        key: 'clinic', label: 'Clinic', description: 'One of the six sites', ref: 'name', shared: true,
        fields: [
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'address', label: 'Address', type: 'longText', required: true },
          { key: 'phone', label: 'Phone', type: 'phone' },
          { key: 'opensAt', label: 'Opens', type: 'time' },
          { key: 'closesAt', label: 'Closes', type: 'time' },
        ],
      },
      {
        key: 'appointment', label: 'Appointment', description: 'One visit by one patient, at one clinic, at one time', ref: { number: 'APT-' }, ownedBy: 'patient',
        fields: [
          { key: 'patient', label: 'Patient', type: 'relation', required: true, relation: { to: 'patient', inverse: 'appointments' } },
          { key: 'clinic', label: 'Clinic', type: 'relation', required: true, relation: { to: 'clinic', inverse: 'appointments' } },
          { key: 'physio', label: 'Physio', type: 'text' },
          { key: 'startsAt', label: 'Starts', type: 'datetime', required: true },
          { key: 'durationMinutes', label: 'Length', type: 'number', required: true, default: 45 },
          { key: 'endsAt', label: 'Ends', type: 'datetime', compute: 'shift:startsAt+durationMinutes minutes' },
          { key: 'kind', label: 'Kind', type: 'enum', required: true, options: ['Assessment', 'Follow-up', 'Sports massage'], default: 'Assessment' },
          { key: 'depositPaid', label: 'Deposit paid', type: 'boolean' },
          { key: 'notes', label: 'Notes', type: 'longText', see: ['physio', 'manager'] },
        ],
        noOverlap: { by: 'physio', start: 'startsAt', end: 'endsAt', states: ['BOOKED', 'CHECKED_IN'], message: 'That physio is already booked then.' },
      },
      {
        key: 'invoice', label: 'Invoice', description: 'What a visit costs and how it was paid', ref: { number: 'INV-' },
        fields: [
          { key: 'appointment', label: 'Appointment', type: 'relation', required: true, relation: { to: 'appointment', inverse: 'invoices' } },
          { key: 'amount', label: 'Amount', type: 'money', required: true },
          { key: 'paidBy', label: 'Paid by', type: 'enum', options: ['Card', 'Insurer', 'Package'] },
          { key: 'issuedOn', label: 'Issued', type: 'date', required: true, default: 'now' },
        ],
      },
    ],
    lifecycles: [
      {
        record: 'appointment',
        states: [{ key: 'BOOKED', label: 'Booked' }, { key: 'CHECKED_IN', label: 'Checked in' }, { key: 'SEEN', label: 'Seen', final: true }, { key: 'CANCELLED', label: 'Cancelled', final: true }, { key: 'MISSED', label: 'Missed', final: true }],
        moves: [
          { key: 'checkIn', label: 'Check in', from: ['BOOKED'], to: 'CHECKED_IN', roles: ['frontDesk'] },
          { key: 'complete', label: 'Finish', from: ['CHECKED_IN'], to: 'SEEN', roles: ['physio'], creates: { record: 'invoice', data: { appointment: '$row.id', amount: 60 } } },
          { key: 'cancel', label: 'Cancel', from: ['BOOKED'], to: 'CANCELLED', roles: ['frontDesk', 'patient'], onlyBy: 'patient', notify: ['patient'], say: 'Appointment {reference} is cancelled', confirm: 'Cancel this appointment?', danger: true },
          { key: 'markMissed', label: 'Mark missed', from: ['BOOKED'], to: 'MISSED', roles: ['frontDesk'], after: 'PT2H', since: 'startsAt', notify: ['patient'], say: 'We missed you at {reference}' },
        ],
      },
      {
        record: 'invoice',
        states: [{ key: 'OPEN', label: 'Open' }, { key: 'PAID', label: 'Paid', final: true }, { key: 'WRITTEN_OFF', label: 'Written off', final: true }],
        moves: [
          { key: 'pay', label: 'Mark paid', from: ['OPEN'], to: 'PAID', roles: ['frontDesk'], requires: ['paidBy'] },
          { key: 'writeOff', label: 'Write off', from: ['OPEN'], to: 'WRITTEN_OFF', roles: ['manager'], needsNote: true },
        ],
      },
    ],
    actions: [
      {
        key: 'bookAppointment', label: 'Book an appointment', roles: ['patient'],
        input: [{ key: 'clinic', label: 'Clinic', type: 'relation', to: 'clinic', required: true }, { key: 'startsAt', label: 'When', type: 'datetime', required: true }, { key: 'kind', label: 'Kind', type: 'enum', options: ['Assessment', 'Follow-up', 'Sports massage'], required: true }],
        creates: { record: 'appointment', data: { patient: '$me', clinic: '$input.clinic', startsAt: '$input.startsAt', kind: '$input.kind' } },
        notify: ['frontDesk'], say: 'A new booking', done: 'Booked. See you then.',
      },
    ],
    screens: [
      ...b.screens.filter((s) => s.key !== 'signIn'),
      { key: 'clinicList', title: 'Clinics', roles: ['manager'], purpose: 'Opening hours of each clinic', kind: 'list' },
      { key: 'appointmentList', title: 'My appointments', roles: ['patient'], purpose: 'A patient’s own visits', kind: 'list' },
      { key: 'invoiceList', title: 'Invoices', roles: ['frontDesk', 'manager'], purpose: 'Open ones first', kind: 'list' },
      { key: 'patientList', title: 'Patients', roles: ['frontDesk', 'manager'], purpose: 'Find and add patients', kind: 'list' },
    ],
    demo: { ...b.demo, names: { clinic: { name: ['Harbour Quay', 'Leith Walk', 'Morningside', 'Stockbridge', 'Portobello', 'Bruntsfield'] } } },
  });
}
