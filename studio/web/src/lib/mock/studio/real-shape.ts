/**
 * The interview as the real interviewer writes and paces it, for the prototype of the turn (spec 2026-11-12-interview-turn-design): a question in its
 * pieces (lead lines, one question sentence, answers with a second line), what Studio thinks on the way, and a wait of real length. Off unless a test
 * or the demo asks for it (`_scenario` with `pace`), so every other mock run keeps its short script.
 */
import type { AskControl, DimensionKey, SiteDimensionKey } from 'studio-shared';

export type Pace = 'real' | 'slow';
const g = globalThis as unknown as { __studioPace?: Record<string, Pace> };
export const paceOf = (slug: string): Pace | undefined => g.__studioPace?.[slug];
export const setPace = (slug: string, pace: Pace | undefined) => {
  const all = (g.__studioPace ??= {});
  if (pace) all[slug] = pace; else delete all[slug];
};

/** `control` and `focus`: how the question is answered, and the words of it that it is about (studio-shared `AskControl`). */
export type Shaped = { think: string[]; lead: string[]; q: string; s: { t: string; d?: string }[]; label: string; control: AskControl; focus: string };

/** Harbour Clinics' questions as the real interviewer shapes them: one case, one question, answers of a few words with what each means. */
const REAL: Partial<Record<DimensionKey, Shaped>> = {
  roles: {
    think: ['Six clinics means front desks and physios', 'Patients may want to book for themselves'],
    lead: [],
    q: 'Who will use it?',
    s: [{ t: 'Front desk, physios and patients', d: 'Patients book online; staff sign in' }, { t: 'Staff only', d: 'Patients phone the clinic' }],
    label: 'Who will use it?',
    control: { kind: 'choice' },
    focus: 'use it',
  },
  records: {
    think: ['A clinic runs on its diary', 'Bookings and money are the two things it cannot lose'],
    lead: [],
    q: 'What are the main things it keeps track of?',
    s: [{ t: 'Patients, appointments and invoices' }, { t: 'Customers, orders and invoices' }],
    label: 'What does it keep?',
    control: { kind: 'choice' },
    focus: 'keeps track of',
  },
  lifecycles: {
    think: ['An appointment has a clear start: it is booked', 'The open part is what counts as done'],
    lead: ['An appointment starts when it is booked.'],
    q: 'What does it pass through before it is done?',
    s: [{ t: 'Booked → Checked in → Seen', d: 'Or cancelled or missed along the way' }, { t: 'Open → Done', d: 'Nothing in between' }],
    label: 'Start to finish?',
    control: { kind: 'choice' },
    focus: 'before it is done',
  },
  rules: {
    think: ['Physios work across clinics, so a clash is the likely failure', 'A missed appointment is a slot the clinic still pays for'],
    lead: ['A patient books 9:00 on Friday and does not come.'],
    q: 'What should happen to a missed appointment?',
    s: [{ t: 'Charge a £20 fee', d: 'It goes on their next invoice' }, { t: 'Ask them to rebook', d: 'No fee; the front desk gets a reminder to call' }, { t: 'Flag them after two', d: 'The front desk sees the flag when they book again' }],
    label: 'Missed appointments?',
    control: { kind: 'choice' },
    focus: 'missed appointment',
  },
  screens: {
    think: ['The front desk starts before the first patient', 'By then most of the day is already decided'],
    lead: ['The front desk opens the app at 7:45, before the first patient.'],
    q: 'What should they see first?',
    s: [{ t: 'Today’s appointments', d: 'For their clinic, in time order' }, { t: 'Who needs a call', d: 'Unconfirmed bookings and missed patients' }, { t: 'The week ahead', d: 'Every physio, every room' }],
    label: 'Their first screen?',
    control: { kind: 'choice' },
    focus: 'see first',
  },
  notifications: {
    think: ['The front desk works from Today, so they see most changes', 'A physio in a treatment room is not looking at a screen'],
    lead: ['A patient cancels at 8:40 for a 9:00 slot.'],
    q: 'Who needs to hear about it straight away?',
    s: [{ t: 'The physio', d: 'A message on their phone' }, { t: 'The front desk', d: 'So they can offer the slot to someone waiting' }, { t: 'Both' }],
    label: 'Who hears about changes?',
    control: { kind: 'choice' },
    focus: 'straight away',
  },
  reports: {
    think: ['Six clinics, one ops manager', 'They compare clinics with each other, not single days'],
    lead: ['The ops manager looks across all six clinics at the end of the month.'],
    q: 'What should that view measure?',
    s: [{ t: 'Missed appointments by clinic', d: 'With the fees charged' }, { t: 'How full each physio was', d: 'Booked hours against open hours' }, { t: 'Money in by clinic', d: 'Paid and unpaid invoices' }],
    label: 'What to measure?',
    control: { kind: 'multi', on: [0, 1] },
    focus: 'measure',
  },
  design: {
    think: ['Patients see one page, on a phone', 'Staff look at everything else all day'],
    lead: ['Patients see the booking page. Staff see the rest all day.'],
    q: 'What should Harbour Clinics feel like?',
    s: [{ t: 'Calm and focused', d: 'Light, one accent colour, dense tables for staff' }, { t: 'Rugged, for a busy desk', d: 'High contrast and big targets' }, { t: 'Premium and quiet', d: 'Warm paper tones and serif headings' }],
    label: 'What should it feel like?',
    control: { kind: 'choice' },
    focus: 'feel like',
  },
  demo: {
    think: ['A demo needs one person for each role', 'And enough bookings to fill a week'],
    lead: ['I would add four people: one at the front desk, two physios and an ops manager.', 'And a month of bookings across two clinics.'],
    q: 'Shall I invent them for the demo?',
    s: [{ t: 'Yes, invent them' }, { t: 'Use my team’s first names', d: 'I will ask for them next' }],
    label: 'Invent demo people?',
    control: { kind: 'confirm' },
    focus: 'invent them',
  },
};

/**
 * A website's questions the same way, for the four its scripted interviewer asks first (`site/interviewer.ts`): the rest keep the script's own, which is still a long
 * sentence, so the page's fallback for a question that runs long is what shows.
 */
const SITE: Partial<Record<SiteDimensionKey, Shaped>> = {
  purpose: {
    think: ['A visitor decides in seconds whether to stay', 'One clear next step is better than a menu of them'],
    lead: [],
    q: 'What should a visitor do before they leave?',
    s: [{ t: 'Get in touch', d: 'A short form sends you the enquiry' }, { t: 'Book a visit', d: 'They pick a time that suits them' }, { t: 'Buy something' }],
    label: 'The one thing to do?',
    control: { kind: 'choice' },
    focus: 'before they leave',
  },
  audience: {
    think: ['People arrive from a search or a recommendation', 'What they hope to find first decides the top of the page'],
    lead: ['Someone searches for you on their phone at lunch.'],
    q: 'What are they hoping to find in the first ten seconds?',
    s: [{ t: 'Where you are and when you open' }, { t: 'What you do and what it costs' }, { t: 'Photos of the work', d: 'Before any words' }],
    label: 'What do they look for?',
    control: { kind: 'words' },
    focus: 'first ten seconds',
  },
  pages: {
    think: ['A small site needs few pages', 'Each one should answer a question a visitor has'],
    lead: ['The home page is there already.'],
    q: 'Which other pages do people need?',
    s: [{ t: 'About', d: 'Who you are' }, { t: 'Services', d: 'What you do' }, { t: 'Work', d: 'Show it, then a way to ask' }, { t: 'Contact', d: 'How to reach you' }],
    label: 'Which other pages?',
    control: { kind: 'multi', on: [0, 1, 3] },
    focus: 'other pages',
  },
  voice: {
    think: ['The words are most of the site', 'A tone is easier to pick than to describe'],
    lead: [],
    q: 'How should the site sound when it talks to people?',
    s: [{ t: 'Warm and plain', d: 'Like a good neighbour' }, { t: 'Formal and precise', d: 'Like a letter from a firm' }, { t: 'Playful' }],
    label: 'How should it sound?',
    control: { kind: 'choice' },
    focus: 'sound',
  },
};

/** What the interviewer says it wrote down for an answer about `dim`, as it would write it live: a few words, Cinder's to say. */
const NOTES: Partial<Record<DimensionKey, string>> = {
  roles: 'Added to who uses it',
  records: 'Added to what it keeps',
  lifecycles: 'Mapped from start to finish',
  rules: 'Noted as a rule',
  screens: 'Set as their first screen',
  notifications: 'They will get a message',
  reports: 'Added to the monthly view',
  design: 'Look set',
  demo: 'Demo people added',
};
export const noteFor = (dim: string | null | undefined): string | undefined => (dim ? NOTES[dim as DimensionKey] : undefined);

/** The question about `dim` of an app (or of a website) in its real shape, when the prototype has one written. */
export const shaped = (dim: string, site = false): Shaped | undefined => (site ? SITE[dim as SiteDimensionKey] : REAL[dim as DimensionKey]);
/** What Studio thinks when the script has nothing written for the turn. */
export const READING = ['Reading it against what the brief already says', 'Looking for what is still missing'];
