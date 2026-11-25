/**
 * The DRAFTING Harbour Clinics interview as the v3 prototype scripts it (docs/superpowers/specs/2026-11-20-interview-v3-design.md): six questions, one of each kind of control, with
 * the words of the mockup's TURNS (studio/design/screens/assets/interview-v3-screen.js). A question's answer makes two or three pieces (valid patches for the Brief, so the brief and the
 * map really change); Studio's thoughts and its note are the mockup's. After the last one the interview ends as the mock's always has, with the line that opens the brief.
 *
 * The first piece of an answer that picks a suggestion is that suggestion's stored effect (what `preview_answers` gives): a pick applies it at once, the rest is written while Studio
 * reads. Typed words (or a number the control did not make) write every piece while it reads. A question is found again from the words of the message that asked it.
 * Harbour's Brief carries its skeleton, and two answers write skeleton pieces (each visit's length, the invoices' business number): the data model the map draws gains them.
 * Three answers change the appointment's workflow as a real interview does (the Brief view's canvas plays each change): asking a patient who missed to rebook adds a
 * state (Rescheduled, and the move that reaches it); a first visit's length takes out the front desk's "Mark missed" (a no-show is marked by itself 15 minutes in);
 * physios starting on My day check their own patients in (the move's roles change).
 *
 * In plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2) Harbour is asked three of them at once, as its first round (`harbourRound`:
 * a choice, a number and a pick-several, each with Studio's pick chosen). Studio asks before it plans: while the round waits the brief holds only what Studio
 * understood of the description (the app, its parts, its people), and the answers are read the same way the turns were (`withAnswers`) as the whole plan is
 * written; `withPicks` is the plan with every pick kept (a read that asks nothing, an older interview wrapped up). The one-question-a-turn script stays for the Brief view's tests of a later turn (`harbourMid`, `scriptTurn`).
 */
import { applyPatch, answerText, batchQuestionSchema, isDecide, type AnswerEffects, type AnswerPick, type AskControl, type BatchAnswer, type BatchQuestion, type Brief, type BriefPatch, type DimensionKey } from 'studio-shared';
import { closingTurn, patchesFor } from './interviewer';
import { PAWTRIM_RUN } from './pawtrim-run';
import type { Line } from './previews';
import type { Turn } from './turns';

/** What an answer was: a suggestion, several, a number, or the person's own words. */
type Answer = { option: number } | { options: number[] } | { value: number } | { own: string };
/** A piece Studio writes: its patch, and the name its `interview.writing` says it by ('' for none). */
type Piece = { patch: BriefPatch; name: string };
/** What an answer makes: its pieces, how many of the first are the stored effect of the suggestion(s) picked, what Studio notes of it and its two thoughts. */
type Read = { pieces: Piece[]; first: number; note: string; think: [string, string] };
type Step = {
  id: string; dimension: DimensionKey; q: string; lead?: string[]; focus: string; label: string; about: string; control: AskControl;
  ask: { t: string; d?: string }[];
  /** What "Decide for me" (or Studio's own pick on a control that has no such answer) is. */
  decide: Answer;
  read: (b: Brief, a: Answer) => Read;
};

const OWN = 'Written in, in your words';
const cap = (s: string) => s.trim().replace(/^./, (c) => c.toUpperCase());
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const piece = (path: string, value: unknown, name: string): Piece => ({ patch: { path, value }, name });
const rule = (text: string, kind: 'validation' | 'permission' | 'computation' | 'automation', name: string) => piece('rules.-', { text, kind }, name);
/** What a screen the brief has says it is for, said anew; no piece when the brief has no such screen. */
const purpose = (b: Brief, key: string, text: string, name: string): Piece[] => {
  const i = b.screens.findIndex((s) => s.key === key);
  return i < 0 ? [] : [piece(`screens.${i}.purpose`, text, name)];
};
const describe = (b: Brief, record: string, text: string, name: string): Piece[] => {
  const i = b.records.findIndex((r) => r.key === record);
  return i < 0 ? [] : [piece(`records.${i}.description`, text, name)];
};
const field = (b: Brief, record: string, f: { key: string; label: string; type: string }, name: string): Piece[] => {
  const i = b.records.findIndex((r) => r.key === record);
  return i < 0 ? [] : [piece(`records.${i}.fields.-`, { ...f, required: false }, name)];
};
/** A skeleton piece: invoices are named aloud by a business number ("INV-1042"), which the data model keeps as each one's reference. None when it has one already. */
const numbered = (b: Brief): Piece[] => {
  const i = b.records.findIndex((r) => r.key === 'invoice');
  return i < 0 || b.records[i].ref ? [] : [piece(`records.${i}.ref`, { number: 'INV-' }, 'Invoice · numbered')];
};
/** The appointment's workflow: where it is in the brief, and where one of its moves is. */
const flow = (b: Brief) => b.lifecycles.findIndex((l) => l.record === 'appointment');
const moveAt = (b: Brief, key: string) => { const i = flow(b); return i < 0 ? -1 : b.lifecycles[i].moves.findIndex((m) => m.key === key); };
/** A patient who missed is asked to rebook: the appointment can be moved to another day (a state, the move that reaches it), and checked in from there. None when it can already. */
const rescheduled = (b: Brief): Piece[] => {
  const i = flow(b), check = moveAt(b, 'checkIn');
  if (i < 0 || check < 0 || b.lifecycles[i].states.some((x) => x.key === 'RESCHEDULED')) return [];
  return [
    piece(`lifecycles.${i}.states.-`, { key: 'RESCHEDULED', label: 'Rescheduled' }, 'Appointment · rescheduled'),
    piece(`lifecycles.${i}.moves.-`, { key: 'reschedule', label: 'Move to another day', from: ['BOOKED'], to: 'RESCHEDULED', roles: ['frontDesk', 'patient'] }, 'Move to another day'),
    piece(`lifecycles.${i}.moves.${check}.from`, ['BOOKED', 'RESCHEDULED'], 'Check in · rescheduled too'),
  ];
};
/** A no-show is marked by itself, 15 minutes after the start: the front desk's own "Mark missed" goes. None once it has. */
const noShow = (b: Brief): Piece[] => {
  const i = flow(b), mark = moveAt(b, 'markMissed');
  if (i < 0 || mark < 0) return [];
  return [
    { patch: { op: 'remove', path: `lifecycles.${i}.moves.${mark}` }, name: 'Mark missed · taken out' },
    piece(`lifecycles.${i}.moves.-`, { key: 'noShow', label: 'No-show', from: ['BOOKED'], to: 'MISSED', after: 'PT15M', since: 'startsAt' }, 'No-show after 15 minutes'),
  ];
};
/** Physios check their own patients in (from My day), the front desk still can: the move's roles, the physio's first (the move takes the physio's colour). None when they can. */
const physioChecksIn = (b: Brief): Piece[] => {
  const i = flow(b), check = moveAt(b, 'checkIn');
  if (i < 0 || check < 0 || b.lifecycles[i].moves[check].roles.includes('physio')) return [];
  return [piece(`lifecycles.${i}.moves.${check}.roles`, ['physio', 'frontDesk'], 'Check in · physios first')];
};

/** The open question the brief holds about `about`, taken out: what an answer to it settles. */
const settle = (b: Brief, about: string): Piece[] => {
  const q = b.openQuestions.find((x) => x.about === about);
  return q ? [{ patch: { op: 'remove', path: 'openQuestions', match: q.text }, name: '' }] : [];
};
/** The one patch the generic interviewer makes of words about `dim`, as a piece named for the words. */
const typed = (b: Brief, dim: DimensionKey, own: string, name: string): Piece[] => patchesFor(b, dim, own).slice(0, 1).map((p) => piece(p.path, p.value, name));

/* ---------------------------------------------------------------- the six questions */

const RULES: [text: string, kind: 'validation' | 'computation' | 'automation', name: string, note: string][] = [
  ['A missed appointment texts the patient open times that week', 'automation', 'Missed → rebook text', 'They get open times that week'],
  ['A missed appointment adds £20 to the patient’s next invoice', 'computation', 'Missed → £20 fee', '£20 goes on their next invoice'],
  ['Two missed appointments in a row flag the patient', 'validation', 'Missed twice → flag', 'The front desk sees the flag'],
];
const MISSED_THINK: [string, string][] = [
  ['A missed slot can go to someone else that week', 'A text is less work for the front desk than a call'],
  ['The fee needs somewhere to land: the next invoice', 'The front desk should be able to waive it'],
  ['One miss is forgiven, two is a pattern', 'The flag belongs where bookings are made'],
];
const TODAY = 'The day’s appointments, by clinic, and who missed one: who is next, who is waiting, who is still to pay';

const WHO = [
  { t: 'The patient', d: 'By text', to: 'The patient, by text' },
  { t: 'Front desk', to: 'The front desk' },
  { t: 'The physio', d: 'In the app', to: 'The physio, in the app' },
  { t: 'Operations manager', to: 'The operations manager' },
];
const CHANGES = 'An appointment is booked, moved or cancelled';

const STOPS = [
  { t: 'Nothing', d: 'Only the manager changes an invoice', rule: 'Only the operations manager changes an invoice', seen: 'only the manager edits', extra: null },
  { t: 'Notes', d: 'They add a note, never the amount', rule: 'The front desk can add a note to an invoice, never change the amount', seen: 'the desk adds notes', extra: null },
  { t: 'Discounts', d: 'Up to 10% off, with a reason', rule: 'The front desk can give up to 10% off an invoice, with a reason', seen: 'the desk can discount', extra: 'A discount over 10% needs the operations manager' },
  { t: 'Anything', d: 'Every change is kept in a log', rule: 'The front desk can change any invoice, and every change is kept in a log', seen: 'the desk edits, logged', extra: 'Every change to an invoice records who made it and when' },
] as const;

const STEPS: Step[] = [
  {
    id: 'missed', dimension: 'rules', q: 'When a patient misses an appointment, what should happen?', focus: 'misses an appointment', label: 'If they miss it?', about: 'page:today',
    control: { kind: 'choice' }, ask: [{ t: 'Ask them to rebook', d: 'They get open times that week' }, { t: 'Charge a £20 fee', d: 'Added to their next invoice' }, { t: 'Flag them after two' }], decide: { option: 0 },
    read: (b, a) => {
      if ('own' in a) return { pieces: [...typed(b, 'rules', a.own, `Missed → ${short(a.own, 16)}`), ...purpose(b, 'today', TODAY, 'Today · who missed')], first: 0, note: OWN, think: MISSED_THINK[0] };
      const i = 'option' in a ? a.option : 0, [text, kind, name, note] = RULES[i];
      const more = [
        [...rescheduled(b), piece('notifications.-', { when: 'An appointment is missed', to: 'The patient, by text, with open times that week' }, 'Text to the patient'), ...purpose(b, 'today', TODAY, 'Today · who missed')],
        [...field(b, 'invoice', { key: 'missedFee', label: 'Missed-visit fee', type: 'money' }, 'Invoice · missed fee'), ...purpose(b, 'invoices', 'What each visit cost, any missed-visit fee and how it was paid, open ones first', 'Invoices · fee shown')],
        [...field(b, 'patient', { key: 'flagged', label: 'Flagged', type: 'boolean' }, 'Patient · flag'), ...purpose(b, 'patients', 'Find and add patients, flagged after two misses; one patient’s visits and invoices', 'Patients · flag')],
      ][i];
      return { pieces: [rule(text, kind, name), ...more], first: 1, note, think: MISSED_THINK[i] };
    },
  },
  {
    id: 'length', dimension: 'records', q: 'How long is a first appointment?', focus: 'first appointment', label: 'Appointment length?', about: 'rec:appointment',
    control: { kind: 'number', min: 15, max: 90, step: 5, value: 45, unit: 'minutes', marks: [{ at: 15, label: '15' }, { at: 30, label: 'Short' }, { at: 45, label: 'Usual' }, { at: 60, label: 'Long' }, { at: 90, label: '90' }] },
    ask: [], decide: { value: 45 },
    read: (b, a) => {
      const n = 'value' in a ? a.value : null, own = 'own' in a ? a.own.trim().replace(/[.!]+$/, '') : '';
      return {
        pieces: [
          rule(n !== null ? `A first appointment takes ${n} minutes` : `A first appointment: ${own}`, 'validation', `First visit · ${n !== null ? `${n} min` : short(own, 14)}`),
          ...purpose(b, 'book', n !== null ? `Pick a clinic, a free ${n}-minute time and leave your details` : 'Pick a clinic, a free time that fits a first visit and leave your details', 'Book online · slots'),
          ...describe(b, 'appointment', `One visit by one patient, at one clinic, at one time; ${n !== null ? `a first visit takes ${n} minutes` : `a first visit: ${own}`}`, 'Appointment · first visit'),
          // a skeleton piece: how long each visit is, a duration the data model keeps (the map's Appointments gains the detail)
          ...field(b, 'appointment', { key: 'length', label: 'Length', type: 'duration' }, 'Appointment · length'),
          // the workflow: a no-show is marked by itself once the visit is 15 minutes in, so the front desk's own move goes
          ...noShow(b),
        ],
        first: 0, note: n !== null ? `${n}-minute first visits` : OWN, think: ['Slot length decides how many fit in a day', 'Follow-ups are usually shorter than a first visit'],
      };
    },
  },
  {
    id: 'notify', dimension: 'notifications', q: 'Who should hear when an appointment changes?', focus: 'changes', label: 'Who hears about changes?', about: 'page:appointments',
    control: { kind: 'multi', on: [0, 2] }, ask: WHO.map(({ t, d }) => ({ t, ...(d ? { d } : {}) })), decide: { options: [0, 2] },
    read: (b, a) => {
      const think: [string, string] = ['Whoever is waiting for the patient has to know first', 'A text for people outside, the app for staff'], settled = settle(b, 'page:appointments');
      if ('own' in a) return { pieces: [...typed(b, 'notifications', a.own, short(cap(a.own), 24)), rule('Whoever is named is told straight away when an appointment changes', 'automation', 'On booked, moved, cancelled'), ...settled], first: 0, note: OWN, think };
      const who = 'options' in a ? a.options : [];
      if (!who.length) return { pieces: [rule('Nobody is told when an appointment changes', 'automation', 'Nobody is told'), ...settled], first: 0, note: 'Nobody is told about changes', think };
      return {
        pieces: [...who.map((i) => piece('notifications.-', { when: CHANGES, to: WHO[i].to }, WHO[i].t)), rule(`Everyone listed is told straight away when an appointment is booked, moved or cancelled`, 'automation', 'On booked, moved, cancelled'), ...settled],
        first: who.length, note: `${who.length} ${who.length === 1 ? 'person hears' : 'people hear'} about changes`, think,
      };
    },
  },
  {
    id: 'myday', dimension: 'screens', q: 'Is that the right first screen?', lead: ['I’d start physios on My day: today’s patients, in order.'], focus: 'right first screen', label: 'Their first screen?', about: 'page:patients',
    control: { kind: 'confirm' }, ask: [{ t: 'Yes', d: 'Today’s patients, in order' }, { t: 'No', d: 'Ask me what instead' }], decide: { option: 0 },
    read: (b, a) => {
      const think: [string, string] = ['A physio’s morning is the list of who is coming', 'Notes from the last visit belong beside each name'];
      const day = (purposeText: string) => piece('screens.-', { key: 'myDay', title: 'My day', roles: ['physio'], purpose: purposeText, kind: 'list' }, 'My day');
      if ('own' in a) return { pieces: [day(cap(a.own.replace(/[.!]+$/, ''))), ...settle(b, 'page:patients')], first: 0, note: OWN, think };
      if ('option' in a && a.option === 1) return { pieces: [], first: 0, note: 'I’ll ask what they start on', think };
      return {
        pieces: [day('Today’s patients, in order, and the notes still to write'), rule('A physio’s My day lists today’s patients in order, each with the notes from their last visit', 'computation', 'My day · order'), ...physioChecksIn(b), ...settle(b, 'page:patients')],
        first: 1, note: 'Physios start on My day', think,
      };
    },
  },
  {
    id: 'invoice', dimension: 'rules', q: 'How much can the front desk change on an invoice?', focus: 'change on an invoice', label: 'Desk and invoices?', about: 'rec:invoice',
    control: { kind: 'scale', at: 1 }, ask: STOPS.map(({ t, d }) => ({ t, d })), decide: { option: 1 },
    read: (b, a) => {
      const think: [string, string] = ['Money changes need a name beside them', 'The manager signs off anything the desk cannot'];
      const base = 'What each visit cost, any missed-visit fee and how it was paid, open ones first';
      if ('own' in a) return { pieces: [...typed(b, 'rules', a.own, `Invoices · ${short(a.own, 16)}`), ...purpose(b, 'invoices', `${base}; ${a.own.trim().replace(/[.!]+$/, '')}`, 'Invoices · who edits'), ...numbered(b)], first: 0, note: OWN, think };
      const s = STOPS['option' in a ? a.option : 1];
      return {
        pieces: [rule(s.rule, 'permission', `Invoices · ${s.t.toLowerCase()}`), ...purpose(b, 'invoices', `${base}; ${s.seen}`, 'Invoices · who edits'), ...(s.extra ? [rule(s.extra, 'validation', 'Invoices · checked')] : []), ...numbered(b)],
        first: 1, note: `Front desk: ${s.t.toLowerCase()} on invoices`, think,
      };
    },
  },
  {
    id: 'hello', dimension: 'screens', q: 'What should the booking page say first?', focus: 'say first', label: 'Booking headline?', about: 'page:book',
    control: { kind: 'words' }, ask: [{ t: 'Book a physio in two minutes' }, { t: 'Find a time near you' }], decide: { own: 'Book a physio in two minutes' },
    read: (b, a) => {
      const t = cap('own' in a ? a.own.replace(/[.!]+$/, '') : 'Book a physio in two minutes');
      return {
        pieces: [
          ...purpose(b, 'book', `Opens with “${t}”. Pick a clinic, a free time and leave your details`, 'Book online · headline'),
          piece('screens.-', { key: 'booked', title: 'Booking confirmed', roles: ['patient'], purpose: 'Says the time, the clinic and how to move it', kind: 'public' }, 'Booking confirmed'),
        ],
        first: 0, note: 'The booking page opens with it', think: ['The first line tells a patient they are in the right place', 'It should fit on a phone without wrapping twice'],
      };
    },
  },
];

/* ---------------------------------------------------------------- reading an answer, making the turn */

type Asked = { id: string; text: string; suggestions: string[] };

/** What the words of an answer were: what the pick says when it is one the control made, else what the words say, else the person's own. */
function answerOf(s: Step, asked: Asked, text: string, pick: AnswerPick | null): Answer {
  const { control } = s, sugg = asked.suggestions, t = text.trim();
  if (isDecide(t)) return s.decide;
  if (pick && pick.message === asked.id && answerText(control, sugg, pick) === text) {
    if ('option' in pick) return control.kind === 'words' ? { own: t } : { option: pick.option };
    return 'options' in pick ? { options: [...pick.options].sort((a, b) => a - b) } : { value: pick.value };
  }
  if (control.kind === 'number') {   // a number typed in the control's own range and steps is a number; anything else is words
    const n = /^(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)?\.?$/i.exec(t)?.[1], at = n === undefined ? NaN : (Number(n) - control.min) / control.step;
    return n !== undefined && Number(n) >= control.min && Number(n) <= control.max && Math.abs(at - Math.round(at)) < 1e-9 ? { value: Number(n) } : { own: t };
  }
  if (control.kind === 'multi') {
    if (/^none of these$/i.test(t)) return { options: [] };
    const at = t.split(/\s*,\s*/).map((x) => sugg.findIndex((y) => y.toLowerCase() === x.toLowerCase()));
    return at.every((i) => i >= 0) ? { options: [...new Set(at)].sort((a, b) => a - b) } : { own: t };
  }
  const i = control.kind === 'words' ? -1 : sugg.findIndex((x) => x.toLowerCase() === t.toLowerCase());
  return i >= 0 ? { option: i } : { own: t };
}

/** The question `step` as the turn that asks it carries it. */
const asking = (s: Step) => ({ step: s.id, dimension: s.dimension, question: s.q, lead: s.lead ?? [], focus: s.focus, label: s.label, about: s.about, control: s.control, suggestions: s.ask.map((x) => x.t), details: s.ask.map((x) => x.d ?? null) });

/**
 * The turn that reads `text`, the answer to `asked`, when `asked` is one of the scripted questions (else null: the generic interviewer takes it). `forced`: the answer's
 * stored effects were applied already (`picked`), so the turn writes the rest of its pieces; else it writes them all. `b`: the brief with whatever was applied.
 */
export function scriptTurn(b: Brief, asked: Asked | undefined, text: string, pick: AnswerPick | null, forced: boolean): Turn | null {
  const i = asked ? STEPS.findIndex((s) => s.q === asked.text) : -1;
  if (!asked || i < 0) return null;
  // a words question's starter that was picked has its preview applied already: the first piece of the answer it is
  const r = STEPS[i].read(b, answerOf(STEPS[i], asked, text, pick)), starter = STEPS[i].control.kind === 'words' && !!pick && 'option' in pick, pieces = forced ? r.pieces.slice(starter ? 1 : r.first) : r.pieces;
  const turn = { patches: pieces.map((p) => p.patch), names: new Map(pieces.map((p) => [p.patch, p.name])), think: r.think, note: r.note };
  const next = STEPS[i + 1];
  return next ? { ...turn, ...asking(next) } : { ...closingTurn(b, turn.patches), ...turn };
}

/** What each suggestion of the scripted question `id` would do to `b` (`preview_answers`): the first piece of its answer (a words question's starters too: the starter as written is the answer). A number has none. */
export function scriptEffects(b: Brief, id: string): AnswerEffects {
  const s = STEPS.find((x) => x.id === id)!, k = s.control.kind;
  return s.ask.map((a, i) => {
    if (k === 'number') return null;
    const r = s.read(b, k === 'multi' ? { options: [i] } : k === 'words' ? { own: a.t } : { option: i }), set = r.pieces.slice(0, k === 'words' ? 1 : r.first).map((p) => p.patch);
    try { set.reduce(applyPatch, b); return set.length ? set : null; } catch { return null; }
  });
}

/** The first question as a fixture line, asked of `b` (the brief as the seed leaves it): the seventh of interview-v2, "When a patient misses an appointment". */
export function firstQuestion(b: Brief): Line {
  const s = STEPS[0], a = asking(s);
  return ['STUDIO', s.q, s.dimension, a.suggestions, { label: s.label, about: s.about, effects: scriptEffects(b, s.id), control: s.control, focus: s.focus, lead: a.lead, details: a.details }];
}

/* ---------------------------------------------------------------- an idea read whole */

/** The idea of the real run of 2026-11-23 ("A booking app for a small dog grooming salon: …"). */
export const KNOWN_IDEA = /dog grooming salon/i;

/** Pawtrim's parts, as the plan-mode interviewer names them: the bookings (the booking's workflow lives there), the dogs and their owners, and the salon itself. */
const PAWTRIM_MODULES = [
  { key: 'bookings', label: 'Bookings', summary: 'Owners book a slot for their dog, and groomers work through the day', roles: ['owner', 'groomer', 'manager'], records: ['booking'] },
  { key: 'dogs', label: 'Dogs and owners', summary: 'Each owner and their dogs, with what the groomer needs to know', roles: ['owner', 'groomer'], records: ['ownerProfile', 'dog'] },
  { key: 'salon', label: 'The salon', summary: 'Services, prices and opening hours, kept by the manager', roles: ['manager'], records: ['service', 'openingHour'] },
];
/** One demo person for each of Pawtrim's roles (the real run had none: its later turns were to ask). */
const PAWTRIM_PEOPLE = [
  { name: 'Lena Ibrahim', role: 'owner', story: 'Books a wash and trim for her spaniel on a Saturday' },
  { name: 'Sam Ortiz', role: 'groomer', story: 'Works through a full day of dogs' },
  { name: 'Ruth Hale', role: 'manager', story: 'Sets the prices and the opening hours' },
];

/**
 * What the interviewer writes on that idea in its one read, in the film's order (the order a plan-mode read writes it: the app, its parts, its people and how they get in;
 * then what each part keeps, its workflows and its actions; then the screens and the rest, with Studio's defaults), with `skeleton: 1` from the first, so the Brief view's
 * canvas plays it as one whole write: the app, its parts, its people, then the workflows. From the real run's Brief (pawtrim-run.json), less what the look job makes (the
 * look, the demo rows), with its parts and a demo person for each role. The description is complete, so nothing is asked. None for any other idea.
 */
export function readWhole(idea: string): BriefPatch[] {
  if (!KNOWN_IDEA.test(idea)) return [];
  const b = PAWTRIM_RUN.brief.data;
  return [
    { path: 'skeleton', value: 1 },
    { path: 'app.name', value: b.app.name }, { path: 'app.oneLiner', value: b.app.oneLiner }, { path: 'app.audience', value: b.app.audience }, { path: 'app.publicSite', value: b.app.publicSite ?? 'none' },
    { path: 'context', value: b.context }, { path: 'modules', value: PAWTRIM_MODULES }, { path: 'roles', value: b.roles }, { path: 'access', value: b.access },
    { path: 'records', value: b.records }, { path: 'lifecycles', value: b.lifecycles }, { path: 'actions', value: b.actions },
    { path: 'screens', value: b.screens }, { path: 'components', value: b.components }, { path: 'rules', value: b.rules }, { path: 'notifications', value: b.notifications },
    { path: 'reports', value: b.reports }, { path: 'design.direction', value: b.design.direction || 'Studio designs an original look' }, { path: 'demo.personas', value: PAWTRIM_PEOPLE },
  ];
}

/* ---------------------------------------------------------------- Harbour's round, in plan mode */

/** The questions of Harbour's round, by their step: what a patient who misses gets (a choice), a first visit's length (a number), who hears of a change (several). */
const ROUND: { id: string; header: string }[] = [{ id: 'missed', header: 'Missed visits' }, { id: 'length', header: 'First visit' }, { id: 'notify', header: 'Who hears' }];
const stepOf = (id: string) => STEPS.find((s) => s.id === id)!;

/** A scripted step as a question of the round (studio-shared `BatchQuestion`), Studio's pick chosen from its `decide`: a choice's `pick`, the ones a multi has on, a number's value. */
function asked(s: Step, header: string): BatchQuestion {
  const c = s.control, d = s.decide;
  const control = c.kind === 'multi' && 'options' in d ? { ...c, on: d.options } : c.kind === 'scale' && 'option' in d ? { ...c, at: d.option } : c;
  const pick = (c.kind === 'choice' || c.kind === 'confirm') && 'option' in d ? d.option : null;
  return batchQuestionSchema.parse({ id: s.id, header, question: s.q, lead: s.lead?.join(' ') ?? '', dimension: s.dimension, about: s.about, control, suggestions: s.ask.map((a) => ({ label: a.t, detail: a.d ?? '' })), pick });
}

/** Harbour's round: three questions, each with Studio's pick chosen. */
export const harbourRound = (): BatchQuestion[] => ROUND.map((r) => asked(stepOf(r.id), r.header));

/**
 * What Studio reads back before its round (and keeps as the round's recap): what it understood, and that three things change what it builds. It asks before
 * it plans: only the understanding is written when it asks (the app, its parts, its people), and the plan after the answers.
 */
export const HARBOUR_RECAP = 'Six physiotherapy clinics: patients book online, the front desk checks them in and takes payment, physios work from their day’s list, and an operations manager watches all six. Before I write the plan, three things change what I build. Each has my pick ready.';
/** What Studio says the brief is, once the interview is done, and what it decided that the person may want to check. */
export const HARBOUR_SUMMARY = 'Harbour Clinics runs bookings, check-in and billing for six physiotherapy clinics. Patients book online, the front desk works from Today, physios from My day, and the operations manager watches all six.';
export const HARBOUR_DECIDED = [
  'Sign-in: staff are invited by the operations manager; patients book without an account',
  'Patients can move or cancel up to 24 hours before',
  'A physio is never booked twice at once',
  'Each clinic keeps its own opening hours',
];

/** Harbour's brief before its round's questions were settled: the whole brief less what the three answers write (the rebook rule, the texts and every notice). */
export function beforeRound(full: Brief): Brief {
  const b = structuredClone(full);
  b.rules = b.rules.filter((r) => !/missed appointment|get a text/.test(r.text));
  b.notifications = [];
  return b;
}

/** `b` with each step's pieces for its answer written in, the round's order; a piece that does not apply is left out (the brief changed under it). */
function writeIn(b: Brief, answer: (s: Step) => Answer): Brief {
  for (const r of ROUND) {
    const s = stepOf(r.id);
    for (const p of s.read(b, answer(s)).pieces) { try { b = applyPatch(b, p.patch); } catch { /* left out */ } }
  }
  return b;
}

/** The brief with Studio's pick for every question of the round written in, as the interviewer writes its defaults before it asks (a blank answer keeps them). */
export const withPicks = (b: Brief): Brief => writeIn(b, (s) => s.decide);

/**
 * The brief with the round's answers written in: each question's answer read the way its turn read it (`read`), and Studio's pick for one left blank. The person's own words
 * (the Other box) are the answer when they gave some; a pick-several is what it ticked (nothing ticked is their own "None").
 */
export function withAnswers(b: Brief, questions: BatchQuestion[], answers: BatchAnswer[]): Brief {
  return writeIn(b, (s) => {
    const q = questions.find((x) => x.id === s.id), a = answers.find((x) => x.id === s.id);
    if (!q || !a) return s.decide;
    const labels = q.suggestions.map((x) => x.label), other = a.other.trim();
    if (q.control.kind === 'multi') return a.selected.length || !other ? { options: a.selected.map((l) => labels.indexOf(l)).filter((i) => i >= 0).sort((x, y) => x - y) } : { own: other };
    if (other) return { own: other };
    if (q.control.kind === 'number') return typeof a.value === 'number' ? { value: a.value } : s.decide;
    const i = labels.indexOf(a.selected[0] ?? '');
    return i >= 0 ? { option: i } : s.decide;
  });
}

/* ---------------------------------------------------------------- the coverage of a scripted question (the one-question-a-turn script) */

/**
 * The seed's brief was as complete as the six answers left it (82% before the first, 85 or more after one), so the coverage a scripted turn says is held under the approval
 * line: by the scripted question it asks, the most it shows. ponytail: a pacing rule for the prototype, not a coverage the brief has.
 */
const HELD = [74, 77, 79, 81, 83, 84];

export const stepIndex = (id: string | undefined) => { const i = STEPS.findIndex((s) => s.id === id); return i < 0 ? null : i; };
/** The coverage to show: the brief's own, or while a scripted question is open (`at`) no more than that question's. */
export const held = (at: number | null, real: number) => (at === null ? real : Math.min(real, HELD[at]));
