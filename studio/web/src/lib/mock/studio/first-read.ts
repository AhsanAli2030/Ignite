/**
 * The first read for the prototype (spec 2026-11-17-studio-home-alive-design.md §2): a stand-in for the small model the real route asks. It reads
 * any English sentence for the pages, people and records it names, with the span of the words each came from, and says nothing about a sentence
 * it understands nothing of (a first read that is made up is worse than none). Its answers come at a set pace and outcome, so every state of the
 * piece can be reached and felt: a test or the demo page sets it (`_firstread`), the way `_scenario` sets a project's status.
 */
import { FIRST_READ, firstReadSchema, type FirstRead, type FirstReadKind, type PageShape } from 'studio-shared';

/** How the route answers: with a key (fast), on the subscription (the default: the owner's server has no key yet), or one of the ways it can go wrong. */
export type FirstReadPace = 'key' | 'subscription' | 'fail' | 'refuse' | 'malformed' | 'hang';
export const FIRST_READ_PACES: FirstReadPace[] = ['key', 'subscription', 'fail', 'refuse', 'malformed', 'hang'];
/** How long each takes to answer, in ms (`hang` never does: the page gives up at `FIRST_READ.waitMs`). */
export const FIRST_READ_MS: Record<FirstReadPace, number> = { key: 1000, subscription: 3500, fail: 1200, refuse: 250, malformed: 1200, hang: 0 };

const g = globalThis as unknown as { __studioFirstRead?: FirstReadPace };
export const firstReadPace = (): FirstReadPace => g.__studioFirstRead ?? 'subscription';
export const setFirstReadPace = (p: FirstReadPace) => { g.__studioFirstRead = p; };
/** What the route tells the page to wait after the last key: a key answers fast, so it waits less. */
export const pauseOf = (p: FirstReadPace) => (p === 'key' ? FIRST_READ.pauseMs.key : FIRST_READ.pauseMs.subscription);

/* ---------------- stored reads (the starter ideas): spans found in the text, so a wrong phrase fails at once, not as a mark on the wrong word ---------------- */
type Spec = { kind: FirstReadKind; pages: [name: string, shape: PageShape, phrase: string][]; people: [name: string, phrase: string][]; records: [name: string, phrase: string][] };
const where = (text: string, phrase: string): [number, number] => {
  const at = text.indexOf(phrase);
  if (at < 0) throw new Error(`"${phrase}" is not in "${text}"`);
  return [at, at + phrase.length];
};
/** A read of `text` from the words each part came from. */
export const readIn = (text: string, s: Spec): FirstRead => ({
  kind: s.kind,
  pages: s.pages.map(([name, shape, phrase]) => ({ name, shape, span: where(text, phrase) })),
  people: s.people.map(([name, phrase]) => ({ name, span: where(text, phrase) })),
  records: s.records.map(([name, phrase]) => ({ name, span: where(text, phrase) })),
});

/* ---------------- the reader ---------------- */
type Hit = { name: string; span: [number, number] };
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SYN: Record<string, string> = { physiotherapist: 'physio', therapist: 'therapist', administrator: 'admin', organiser: 'organizer', neighbour: 'neighbor', waitress: 'waiter', pupil: 'student' };
const singular = (w: string) => (/(ss|us|is)$/.test(w) || w === 'staff' ? w : /ies$/.test(w) && w.length > 4 ? `${w.slice(0, -3)}y` : /(ch|sh|x|z)es$/.test(w) ? w.slice(0, -2) : /s$/.test(w) ? w.slice(0, -1) : w);
const plural = (w: string) => (/y$/.test(w) && !/[aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/.test(w) ? w : `${w}s`);
const clean = (s: string) => title(s.replace(/[-\s]+/g, ' ').trim());
const NOUN = '[a-z][a-z-]*';

const PEOPLE_WORD = 'manager|supervisor|director|coordinator|assistant|officer|administrator|admin|owner|inspector|engineer|technician|driver|courier|chef|cook|baker|barista|waiter|waitress|cashier|nurse|doctor|physio|physiotherapist|therapist|dentist|vet|teacher|tutor|instructor|coach|trainer|student|pupil|parent|guardian|patient|client|customer|guest|visitor|member|subscriber|buyer|seller|vendor|supplier|landlord|tenant|agent|broker|recruiter|candidate|applicant|employee|staff|worker|volunteer|donor|user|receptionist|accountant|auditor|reviewer|editor|author|designer|developer|photographer|artist|player|organizer|organiser|attendee|speaker|resident|cleaner|carer|pharmacist|surveyor|contractor|electrician|plumber|mechanic';
const PEOPLE_MOD = 'operations|ops|site|clinic|store|branch|team|project|account|sales|office|area|property|kitchen|shop|head|senior|junior|lead|duty|floor|shift|front|regional|general|support';
const PEOPLE = new RegExp(`\\b(?:front desk|(?:(?:${PEOPLE_MOD})\\s+)?(?:${PEOPLE_WORD})s?)\\b`, 'gi');
/** A kind of person named by what they do ("freelancers", "cyclists"): only after "for" or "by", so a word like "order" is not one. */
const PEOPLE_BY_ENDING = /\b(?:for|by)\s+(?:(?:the|our|my|all|each|every|small|local|busy)\s+)*([a-z]{4,}(?:ers|ists|ians|ors))\b/gi;
const NOT_PEOPLE = /^(?:orders|tracker|trackers|planners|calendars|dashboards|reminders|notifications|folders|numbers|chapters|headers|footers|filters|sliders|providers|layers|offers|bookers)$/i;

const RECORD_WORD = 'booking|appointment|invoice|order|product|photo|image|defect|issue|ticket|task|project|job|message|lead|deal|payment|expense|receipt|quote|estimate|shift|timesheet|class|lesson|course|recipe|ingredient|event|listing|property|tenancy|lease|vehicle|delivery|shipment|parcel|inspection|checklist|claim|clinic|room|table|reservation|enquiry|inquiry|request|campaign|donation|pledge|workout|meal|habit|goal|budget|transaction|subscription|prescription|visit|session|exam|grade|assignment|comment|article|video|podcast|song|playlist|pet|animal|horse|dog|garden|plant|asset|equipment|stock|batch|route|trip|journey|flight|hotel';
const RECORDS = new RegExp(`\\b(?:${RECORD_WORD})(?:s|es)?\\b`, 'gi');
/** What a person who "tracks", "keeps" or "manages" something keeps: the list that follows (patients, appointments and invoices). Human nouns count here. */
const KEEPS = new RegExp(`\\b(?:track|tracks|tracking|keep track of|keeps track of|keep|keeps|manage|manages|managing|record|records|store|stores|log|logs|list|lists|organi[sz]e|organi[sz]es)\\s+(?:(?:of|their|all|the|our|my|your|his|her)\\s+)*((?:${NOUN}(?:,\\s*|\\s+and\\s+|\\s*&\\s*))*${NOUN})`, 'gi');
const NOT_RECORDS = new Set(['it', 'them', 'things', 'thing', 'stuff', 'everything', 'what', 'who', 'how', 'when', 'where', 'which', 'that', 'this', 'all', 'time', 'day', 'days', 'week', 'weeks', 'work', 'up', 'out', 'down', 'to', 'a', 'an', 'is', 'are', 'be', 'and', 'or', 'but', 'with', 'for', 'from', 'by', 'on', 'in', 'of', 'at', 'as', 'so', 'if', 'then', 'also', 'see', 'seen', 'sees', 'see', 'view', 'book', 'books', 'create', 'send', 'sign', 'approve', 'check', 'add', 'edit']);

/** [pattern, name, shape]: a page a sentence names or implies. The first of its words found is where the mark goes. */
const PAGE_RULES: [RegExp, string | ((m: RegExpMatchArray) => string) | null, PageShape][] = [
  [/\b(?:calendar|diary|agenda)\b/i, null, 'calendar'],
  [/\b(?:schedules?|timetables?|rota|roster)\b/i, null, 'calendar'],
  [/\b(?:appointments?)\b/i, 'Appointments', 'calendar'],
  [/\b(?:(?:their|his|her|my|own)\s+day|today)\b/i, 'My day', 'calendar'],
  [/\bbook(?:s|ing|ings)?\b(?=\s+(?:online|a |an |appointments?|tables?|rooms?|slots?|classes|lessons|visits?))/i, 'New booking', 'form'],
  [/\bbookings?\b/i, 'Bookings', 'calendar'],
  [/\b(?:dashboard|overview)\b/i, null, 'dashboard'],
  [/\b(?:reports?|analytics|stats|statistics|insights|metrics|kpis?|charts?)\b/i, 'Reports', 'dashboard'],
  [/\b(?:every|all|each)\s+(?:clinics?|branch(?:es)?|stores?|sites?|shops?|locations?|offices?|teams?)\b/i, (m) => `All ${plural(singular(m[0].toLowerCase().split(/\s+/).pop()!))}`, 'dashboard'],
  [/\b(?:sign[- ]?in|log[- ]?in)\b/i, 'Sign in', 'form'],
  [/\b(?:sign[- ]?up|register|registration)\b/i, 'Sign up', 'form'],
  [/\b(?:invoices?|billing)\b/i, 'Invoices', 'list'],
  [/\b(?:payments?|checkout|pay online)\b/i, 'Payments', 'form'],
  [/\b(?:menu|menus)\b/i, 'Menu', 'list'],
  [/\b(?:opening hours|opening times|hours)\b/i, 'Opening hours', 'page'],
  [/\b(?:contact|find us|directions|address|location)\b/i, 'Find us', 'detail'],
  [/\babout(?: us)?\b/i, 'About', 'page'],
  [/\b(?:gallery|photos|portfolio|photography)\b/i, 'Gallery', 'page'],
  [/\b(?:blog|news|articles)\b/i, 'News', 'list'],
  [/\b(?:pricing|prices|packages)\b/i, 'Pricing', 'page'],
  [/\b(?:faq|help centre|help center|support)\b/i, 'Help', 'page'],
  [/\b(?:testimonials|reviews)\b/i, 'Reviews', 'list'],
  [/\bevents?\b/i, 'Events', 'calendar'],
  [/\b(?:shop|store|catalogue|catalog|products)\b/i, 'Shop', 'list'],
  [/\b(?:orders?(?: for collection| online)?|ordering)\b/i, 'Orders', 'list'],
  [/\binspections?\b/i, 'Inspections', 'list'],
  [/\b(?:defects?|issues|bugs|tickets)\b/i, null, 'board'],
  [/\b(?:tasks|to-?dos?|kanban|board|pipeline|sprints?)\b/i, null, 'board'],
  [/\b(?:sign-?off|approv(?:e|es|als?))\b/i, 'Sign-off', 'form'],
  [/\b(?:messages|chat|inbox)\b/i, 'Messages', 'list'],
  [/\b(?:profile|settings|preferences)\b/i, 'Settings', 'form'],
  [/\b(?:timesheets?|time tracking|hours worked)\b/i, 'Timesheet', 'form'],
  [/\b(?:stock|inventory)\b/i, 'Stock', 'list'],
  [/\b(?:search|directory)\b/i, 'Search', 'list'],
  [/\b(?:map)\b/i, 'Map', 'detail'],
];

const KIND_SITE = /\b(?:web ?sites?|landing pages?|portfolio|blog|brochure|web ?pages?|homepage|online presence)\b/i;
const KIND_APP = /\b(?:app|tool|system|platform|tracker|planner|software|dashboard|portal|crm|manager)\b/i;

const hit = (name: string, m: RegExpMatchArray, offset = 0): Hit => ({ name, span: [m.index! + offset, m.index! + offset + m[0].length] });

/** The first read of `line` (its first `maxChars` characters). `want` is the kind the person chose, used when the words say neither. */
export function readLine(raw: string, want?: FirstReadKind): FirstRead {
  const line = raw.slice(0, FIRST_READ.maxChars);
  const people: Hit[] = [], records: Hit[] = [], pages: (Hit & { shape: PageShape })[] = [];
  const taken: [number, number][] = [];
  const free = (s: [number, number]) => !taken.some(([a, b]) => s[0] < b && a < s[1]);
  const take = (s: [number, number]) => { taken.push(s); };
  const add = <T extends Hit>(list: T[], h: T, max: number) => {
    if (list.length >= max || list.some((x) => x.name.toLowerCase() === h.name.toLowerCase()) || !free(h.span)) return;
    list.push(h); take(h.span);
  };

  // kinds of people: by what they are called (and a modifier, when there is one: "operations manager")
  for (const m of line.matchAll(PEOPLE)) {
    const words = m[0].toLowerCase().split(/\s+/);
    const last = words.pop()!;
    const noun = SYN[singular(last)] ?? singular(last);
    add(people, hit(clean([...words, noun].join(' ')), m), FIRST_READ.held.people);
  }
  for (const m of line.matchAll(PEOPLE_BY_ENDING)) {
    if (NOT_PEOPLE.test(m[1])) continue;
    const at = m.index! + m[0].length - m[1].length;
    add(people, { name: clean(singular(m[1].toLowerCase())), span: [at, at + m[1].length] }, FIRST_READ.held.people);
  }
  // what it keeps: the list after "keeps", "tracks", "manages" (human nouns count here), then the nouns of things on their own
  const keeps: string[] = [];
  for (const m of line.matchAll(KEEPS)) {
    const list = m[1], base = m.index! + m[0].length - list.length;
    for (const w of list.matchAll(new RegExp(NOUN, 'gi'))) {
      const word = w[0].toLowerCase();
      if (word === 'and' || NOT_RECORDS.has(word) || word.length < 3) continue;
      const span: [number, number] = [base + w.index!, base + w.index! + w[0].length];
      // a word already read as a kind of person gives its place back: they were named as a person first
      const as = people.findIndex((p) => p.span[0] === span[0]);
      if (as >= 0) { taken.splice(taken.findIndex(([a]) => a === span[0]), 1); people.splice(as, 1); }
      add(records, { name: clean(singular(word)), span }, FIRST_READ.held.records);
      keeps.push(singular(word));
    }
  }
  for (const m of line.matchAll(RECORDS)) add(records, hit(clean(singular(m[0].toLowerCase())), m), FIRST_READ.held.records);

  // pages: the ones the words name, then a list for each thing it keeps
  const shapes = (line.match(/\b(?:schedules?|timetables?|calendar|rota|diary|agenda)\b/i) ? 'calendar' : 'list') as PageShape;
  for (const [re, fixed, shape] of PAGE_RULES) {
    const m = line.match(re);
    if (!m || m.index === undefined) continue;
    const word = m[0].toLowerCase();
    const name = typeof fixed === 'function' ? fixed(m) : fixed ?? (/defect|issue|bug|ticket/.test(word) ? title(plural(singular(word))) : /\b(?:tasks|to-?dos?|kanban|board|pipeline|sprints?)\b/.test(word) ? (/board|kanban/.test(word) ? 'Board' : 'Tasks') : clean(singular(word)));
    const span: [number, number] = [m.index, m.index + m[0].length];
    if (pages.some((p) => p.name === name) || pages.length >= FIRST_READ.held.pages) continue;
    pages.push({ name, shape: name === 'Bookings' ? shapes : shape, span });
  }
  for (const k of keeps) {
    const name = title(plural(k)), rec = records.find((r) => r.name.toLowerCase() === k);
    if (rec && !pages.some((p) => p.name === name) && pages.length < FIRST_READ.held.pages) pages.push({ name, shape: 'list', span: rec.span });
  }

  const kind: FirstReadKind = KIND_SITE.test(line) && !/\bapp\b/i.test(line) ? 'SITE' : KIND_APP.test(line) ? 'APP' : (want ?? 'APP');
  if (kind === 'SITE' && !pages.length) { const w = line.match(KIND_SITE); if (w?.index !== undefined) pages.push({ name: 'Home', shape: 'page', span: [w.index, w.index + w[0].length] }); }
  const byStart = (a: { span: [number, number] }, b: { span: [number, number] }) => a.span[0] - b.span[0];
  return {
    kind,
    pages: pages.sort(byStart).map(({ name, shape, span }) => ({ name, shape, span })),
    people: people.sort(byStart).map(({ name, span }) => ({ name, span })),
    records: records.sort(byStart).map(({ name, span }) => ({ name, span })),
  };
}

/** Throws unless `r` is a read the page accepts, and each of its spans is the words it names (the mock's own guard). */
export function checked(r: FirstRead, line: string) {
  const ok = firstReadSchema.parse(r);
  for (const { span } of [...ok.pages, ...ok.people, ...ok.records]) if (span[1] > line.length) throw new Error('a span is past the end of the line');
  return ok;
}
