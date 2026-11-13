/**
 * Mock only: Harbour Clinics' pages, looked at more closely (lib/studio/closer.ts), for the zoomed page's diagram. What a
 * generation pass over one page of the plan would write once that page is opened. Written by hand here, from the plan in
 * harbour.ts (its pages, records, the appointment flow), so every line is something that plan says or plainly does not say.
 */
import type { PageCloser } from '@/lib/studio/closer';

export const HARBOUR_CLOSER: Record<string, PageCloser> = {
  today: {
    parts: { list: { steps: ['checkIn', 'markMissed', 'cancel'] } },
    asks: [
      { on: 'list', q: 'The manager can open Today too, but it is one clinic’s day. Which clinic does a manager see?', fixes: [{ label: 'Let them pick a clinic', say: 'On Today, let the operations manager pick which clinic’s day to see.' }, { label: 'Front desk only', say: 'Make Today a front desk page only. The operations manager uses Clinics instead.' }] },
      { on: 'list', q: 'A missed appointment cannot be booked again from here.', fixes: [{ label: 'Add “Book again”', say: 'On Today, add a “Book again” button on a missed appointment that books the patient a new time.' }] },
      { on: 'table', q: 'Nothing says how an invoice gets paid.', fixes: [{ label: 'Add a “Take payment” step', say: 'Add a “Take payment” step for the front desk on Today: it marks the invoice Paid and keeps how it was paid.' }] },
    ],
  },
  'my-day': {
    parts: { table: { steps: ['complete'], acts: [{ label: 'Write notes', to: 'Notes kept' }] } },
    asks: [
      { on: 'table', q: 'Finish only works once the front desk has checked the patient in.', fixes: [{ label: 'Let a physio check in too', say: 'Let a physio check a patient in from My day, so they can finish a visit the front desk missed.' }] },
      { on: 'table', q: 'There is no history of notes across a patient’s visits.', fixes: [{ label: 'Show past notes', say: 'On My day, show a patient’s notes from their earlier visits beside today’s.' }] },
    ],
  },
  appointments: {
    parts: { table: { steps: ['checkIn', 'cancel'] } },
    asks: [
      { on: 'table', q: 'It is “the week by physio and day”, but it is planned as a table, not a calendar.', fixes: [{ label: 'Make it a calendar', say: 'Make Appointments a week calendar by physio and day instead of a table.' }] },
      { on: 'table', q: 'Inside 24 hours a cancellation is refused, and staff have no way round it.', fixes: [{ label: 'Let staff cancel any time', say: 'Let the front desk cancel an appointment at any time. Keep the 24-hour rule for patients.' }] },
      { q: 'Staff cannot book from here: only patients book, online.', fixes: [{ label: 'Let the front desk book', say: 'Let the front desk book an appointment for a patient from Appointments.' }] },
    ],
  },
  patients: {
    parts: { table: { acts: [{ label: 'Add a patient', to: 'New patient' }, { label: 'Open a patient', to: 'One patient' }] } },
    asks: [
      { on: 'table', q: 'An email can be used once, so two people in a family who share one cannot both be added.', fixes: [{ label: 'Allow shared emails', say: 'Let two patients share the same email address.' }] },
      { on: 'table', q: 'One patient’s own page is named but not planned.', fixes: [{ label: 'Plan the patient page', say: 'Plan a page for one patient: their details, visits and invoices.' }] },
      { q: 'The emergency contact is kept, but nothing shows it.', fixes: [{ label: 'Show it in the table', say: 'Show each patient’s emergency contact in the Patients table.' }] },
    ],
  },
  clinics: {
    parts: { list: { acts: [{ label: 'Change opening hours', to: 'New hours' }] } },
    asks: [{ on: 'list', q: 'Nothing says what happens to appointments already booked outside the new hours.', fixes: [{ label: 'Warn before saving', say: 'When opening hours change on Clinics, warn about appointments already booked outside them before saving.' }] }],
  },
  invoices: {
    parts: {},
    asks: [
      { on: 'table', q: 'An invoice is Open, Paid or Written off, but nothing changes it: it stays Open.', fixes: [{ label: 'Add “Mark paid”', say: 'On Invoices, let the front desk mark an invoice Paid and say how it was paid.' }, { label: 'Add “Write off”', say: 'On Invoices, let the operations manager write an invoice off.' }] },
      { q: 'A package paid for once has nowhere to go: an invoice belongs to one appointment.', fixes: [{ label: 'Plan packages', say: 'Plan packages: a patient pays once for several visits, and each visit uses one up.' }] },
    ],
  },
  book: {
    parts: { form: { acts: [{ label: 'Book online', to: 'BOOKED' }] } },
    asks: [
      { on: 'form', q: 'Free times are not kept anywhere: they have to be worked out.', fixes: [{ label: 'Work them out', say: 'On Book online, offer only times inside the clinic’s opening hours when the physio is free.' }] },
      { on: 'form', q: 'With no account, how does a patient find their booking to cancel it?', fixes: [{ label: 'Email them a link', say: 'After booking, email the patient a link to see or cancel their appointment.' }] },
      { on: 'form', q: 'An assessment takes a £20 deposit, but no payment step is planned.', fixes: [{ label: 'Add card payment', say: 'On Book online, take the £20 deposit by card before an assessment is booked.' }] },
    ],
  },
  'sign-in': {
    parts: { form: { acts: [{ label: 'Sign in', to: 'Their first page' }] } },
    asks: [{ q: 'Nothing is planned for a forgotten password.', fixes: [{ label: 'Add “Forgot password”', say: 'Add a “Forgot password” link on Sign in that emails a reset link.' }] }],
  },
};
