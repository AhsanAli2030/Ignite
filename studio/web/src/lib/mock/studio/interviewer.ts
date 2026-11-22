/**
 * A scripted stand-in for the Interviewer (the real one is the Claude Messages API with the
 * update_brief and ask tools). It turns an answer into Brief patches for the dimension that was
 * asked, then asks about the new weakest dimension, so the prototype behaves like the real loop.
 * (`openingTurn` and `answersTurn`, at the end, are the app-generator's form interview: its mock routes use them; the thread here does not.)
 */
import { applyPatch, askLabel, coverage, itemText, type AnswerEffects, type AnswersBody, type AskControl, type Brief, type BriefPatch, type DimensionKey, type InterviewQuestion, type SetPatch } from 'studio-shared';
import { REVIEW, effectsOf } from './previews';

export { REVIEW };
import { briefThings, linker, refsOf } from '@/lib/studio/brief/sentences';

const camel = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '').replace(/^[^a-z]+/, '') || 'item';
const title = (s: string) => s.trim().replace(/^./, (c) => c.toUpperCase());
const list = (s: string) =>
  s.split(/,|\band\b|\+|;|\n/i).map((x) => x.replace(/\(.*?\)/g, '').trim()).filter((x) => x.length > 1 && x.length < 40);
const article = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const decideForMe = (a: string) => /decide for me|propose|you choose|skip/i.test(a);

/** `label` and `about`: what the map says of the question and what it is about (a mention ref), as the interviewer's `ask` tool gives them; `control` and `focus`: how it is answered and the words of it that it is about. */
type Turn = { patches: BriefPatch[]; question: string; dimension: DimensionKey; suggestions: string[]; label: string; about: string; control?: AskControl; focus?: string };

const DESIGN_DIRECTIONS: Record<string, { direction: string; canvas: string; ink: string; accent: string; heading: string; body: string }> = {
  calm: { direction: 'Calm and focused: light canvas, one confident accent, dense tables', canvas: '#FAFAF9', ink: '#18181B', accent: '#3F51B5', heading: 'Geist', body: 'Inter' },
  rugged: { direction: 'Rugged and legible outdoors: high contrast, big touch targets, works in sunlight', canvas: '#FFFFFF', ink: '#111111', accent: '#B4532A', heading: 'Archivo', body: 'Inter' },
  premium: { direction: 'Premium and quiet: warm neutrals, serif headings, generous space', canvas: '#F8F5EF', ink: '#1C1A17', accent: '#2E5E4E', heading: 'Fraunces', body: 'Inter' },
};

/** Patches for an answer to a question about `dim`. */
export function patchesFor(b: Brief, dim: DimensionKey, answer: string): SetPatch[] {
  const auto = decideForMe(answer);
  const staff = b.roles.filter((r) => r.staff).map((r) => r.key);
  const everyone = b.roles.map((r) => r.key);
  switch (dim) {
    case 'purpose':
      return b.app.audience ? [{ path: 'app.oneLiner', value: answer }] : [{ path: 'app.audience', value: auto ? 'The team that runs the work day to day' : answer }];
    case 'roles': {
      const names = auto ? ['Admin', 'Member'] : list(answer);
      return names.filter((n) => !b.roles.some((r) => r.key === camel(n))).map((n, i) => ({
        path: 'roles.-', value: { key: camel(n.replace(/s$/, '')), label: title(n.replace(/s$/, '')), description: `${title(n)} — from the interview`, staff: i === 0 || !/client|customer|patient|tenant|family/i.test(n) },
      }));
    }
    case 'records': {
      const names = auto ? ['Request', 'Task', 'Comment'] : list(answer);
      return names.filter((n) => !b.records.some((r) => r.key === camel(n))).slice(0, 4).map((n) => ({
        path: 'records.-', value: { key: camel(n.replace(/s$/, '')), label: title(n.replace(/s$/, '')), description: '', fields: [
          { key: 'name', label: 'Name', type: 'text', required: true },
          { key: 'notes', label: 'Notes', type: 'longText', required: false },
          { key: 'createdOn', label: 'Created', type: 'date', required: true },
        ] },
      }));
    }
    case 'lifecycles': {
      const target = b.records.find((r) => !b.lifecycles.some((l) => l.record === r.key) && r.fields.some((f) => f.key === 'status' || f.type === 'enum')) ?? b.records.find((r) => !b.lifecycles.some((l) => l.record === r.key));
      if (!target) return [];
      const named = auto || /propose/i.test(answer) ? ['Draft', 'In progress', 'Done'] : answer.split(/→|->|>|,/).map((s) => s.trim()).filter(Boolean);
      const states = named.map((s, i) => ({ key: s.toUpperCase().replace(/[^A-Z0-9]+/g, '_'), label: title(s), final: i === named.length - 1 }));
      const moves = states.slice(1).map((s, i) => ({ key: camel(`to ${s.label}`), label: s.label, from: [states[i].key], to: s.key, roles: everyone }));
      return [{ path: 'lifecycles.-', value: { record: target.key, states, moves } }];
    }
    case 'rules':
      return [{ path: 'rules.-', value: { text: auto ? 'People only see records for the sites they are assigned to' : title(answer), kind: /only see|can't|cannot|only.*can/i.test(answer) ? 'permission' : /total|sum|calculat/i.test(answer) ? 'computation' : /notif|alert|remind|email/i.test(answer) ? 'automation' : 'validation' } }];
    case 'screens': {
      const out: SetPatch[] = [];
      for (const r of b.roles) if (!b.screens.some((s) => s.roles.includes(r.key))) out.push({ path: 'screens.-', value: { key: camel(`${r.label} home`), title: `${r.label} home`, roles: [r.key], purpose: `What ${r.label.toLowerCase()}s need first`, kind: 'dashboard' } });
      for (const r of b.records) if (!b.screens.some((s) => s.key.toLowerCase().includes(r.key.toLowerCase()))) out.push({ path: 'screens.-', value: { key: `${r.key}List`, title: `${r.label}s`, roles: staff.length ? staff : everyone, purpose: `Find and work ${r.label.toLowerCase()}s`, kind: 'list' } });
      return out;
    }
    case 'notifications':
      return [{ path: 'notifications.-', value: { when: auto ? 'Something is assigned to someone' : title(answer), to: auto ? 'The assignee' : 'The people involved' } }];
    case 'reports':
      return [{ path: 'reports.-', value: { title: auto ? 'Throughput' : title(answer), measures: auto ? 'Items closed per week' : '', roles: staff.slice(0, 1) } }];
    case 'design': {
      const d = /rugged|outdoor|sun|site|kitchen/i.test(answer) ? DESIGN_DIRECTIONS.rugged : /premium|quiet|upmarket|serif/i.test(answer) ? DESIGN_DIRECTIONS.premium : DESIGN_DIRECTIONS.calm;
      return [{ path: 'design.direction', value: auto ? d.direction : `${title(answer)}. ${d.direction}` }, { path: 'design.palette', value: { canvas: d.canvas, ink: d.ink, accent: d.accent } }, { path: 'design.typeface', value: { heading: d.heading, body: d.body } }];
    }
    case 'components':
      return auto ? [] : [{ path: 'components.-', value: { id: 'other', ask: answer, roles: [] } }];
    case 'demo': {
      const names = ['Sam Okoro', 'Lena Fischer', 'Ravi Menon', 'Grace Kim'];
      return b.roles.slice(0, 4).map((r, i) => ({ path: 'demo.personas.-', value: { name: names[i], role: r.key, story: `A ${r.label.toLowerCase()} on a busy Monday` } }));
    }
  }
}

/** What each suggestion of the question about `dim` would do to `b` (the interviewer's `preview_answers`). */
export const effectsFor = (b: Brief, dim: DimensionKey, suggestions: string[]): AnswerEffects => effectsOf(b, suggestions, (s) => patchesFor(b, dim, s), applyPatch);

/** The removal of the list item (of the brief, or one object down: a website's `motion.ideas`) whose words are `words`; null when nothing says them. */
export function removalOf(b: object, words: string): BriefPatch | null {
  const at = (path: string, list: unknown): BriefPatch | null => {
    const i = Array.isArray(list) ? list.findIndex((x) => itemText(x) === words) : -1;
    return i < 0 ? null : { op: 'remove', path: `${path}.${i}`, match: words };
  };
  for (const [key, value] of Object.entries(b)) {
    const found = at(key, value) ?? (value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).map(([k, v]) => at(`${key}.${k}`, v)).find(Boolean) ?? null : null);
    if (found) return found;
  }
  return null;
}

/** Words that end in a question mark ask something: they decide nothing, so an edit records them as an open question instead of guessing. */
export const asksQuestion = (words: string) => /\?\s*$/.test(words);

/** The first thing a text names, as a mention ref (`page:today`, `role:physio`, `rec:invoice`) by the document's own linker; '' when it names none. */
export const firstRef = (link: (text: string) => string, text: string) => refsOf(link(text))[0] ?? '';

/** The patch an edit that asks a question makes: the words as an open question, labelled as the map would, about what they name. */
export const openQuestionPatch = (link: (text: string) => string, words: string): SetPatch => ({ path: 'openQuestions.-', value: { text: words, label: askLabel(words), about: firstRef(link, words) } });

/** "Take out: X" as the person's edit: the words after the colon. */
export const takeOut = (text: string) => /^take out:\s*([\s\S]+)$/i.exec(text.trim())?.[1]?.trim() ?? null;

/**
 * What the scripted interviewer makes of words the person wrote into the brief (an edit, not an answer): "Take out: X" removes the
 * list item that says X (nothing, when none does); words that end in "?" are an open question (it decides nothing); any other words
 * are a rule.
 */
export function editPatches(b: Brief, text: string): BriefPatch[] {
  const gone = takeOut(text);
  if (gone !== null) return [removalOf(b, gone)].filter((p) => p !== null);
  const words = text.trim();
  return asksQuestion(words) ? [openQuestionPatch(linker(briefThings(b)), words)] : patchesFor(b, 'rules', words);
}

const ref = (kind: 'rec' | 'role', key?: string) => (key ? `${kind}:${key}` : '');
const QUESTIONS: Record<DimensionKey, (b: Brief) => { q: string; s: string[]; label: string; about: string; control: AskControl; focus: string }> = {
  purpose: (b) => ({ q: `In one sentence, who is ${b.app.name || 'this'} for and what does it save them?`, s: [], label: 'Who is it for?', about: '', control: { kind: 'words' }, focus: 'save them' }),
  roles: () => ({ q: 'Who will use it? Name each kind of person — staff and anyone outside the team.', s: ['Admins and members', 'Staff and customers', 'Decide for me'], label: 'Who will use it?', about: '', control: { kind: 'choice' }, focus: 'each kind of person' }),
  records: () => ({ q: 'What are the main things it keeps track of? Name three or four.', s: ['Requests, tasks and comments', 'Customers, orders and invoices', 'Decide for me'], label: 'What does it keep?', about: '', control: { kind: 'choice' }, focus: 'main things' }),
  lifecycles: (b) => {
    const r = b.records.find((x) => !b.lifecycles.some((l) => l.record === x.key));
    return { q: `Walk me through a ${r?.label.toLowerCase() ?? 'record'} from start to finish. What states does it pass through, and who moves it along?`, s: ['Draft → In review → Approved → Done', 'Open → Done', 'Let Studio propose one'], label: 'Start to finish?', about: ref('rec', r?.key), control: { kind: 'choice' }, focus: 'start to finish' };
  },
  rules: () => ({ q: 'What must never happen? A rule, a limit, or who can’t see what.', s: ['Only managers approve', 'People only see their own records', 'Decide for me'], label: 'What must never happen?', about: '', control: { kind: 'choice' }, focus: 'never happen' }),
  screens: (b) => ({ q: `When ${b.roles[0] ? article(b.roles[0].label.toLowerCase()) : 'someone'} opens the app in the morning, what should they see first?`, s: ['What needs my attention today', 'A list of everything open', 'Decide for me'], label: 'Their first screen?', about: ref('role', b.roles.find((r) => r.staff)?.key), control: { kind: 'choice' }, focus: 'see first' }),
  components: () => ({ q: 'Anything on screen that has to work a particular way — a calendar you drag, a signature, a map, a player?', s: ['A calendar I can drag bookings on', 'Clients sign on a tablet', 'Decide for me'], label: 'Anything special on screen?', about: '', control: { kind: 'choice' }, focus: 'work a particular way' }),
  notifications: (b) => ({ q: 'Who needs to hear about what, without having to look?', s: ['Assignees when something is assigned', 'Managers when something is late', 'Decide for me'], label: 'Who hears about changes?', about: ref('rec', b.records[0]?.key), control: { kind: 'choice' }, focus: 'hear about what' }),
  reports: () => ({ q: 'What would a manager want to measure at the end of the month?', s: ['Throughput and lateness', 'Revenue and utilisation', 'Decide for me'], label: 'What to measure?', about: '', control: { kind: 'choice' }, focus: 'measure' }),
  design: (b) => ({ q: `What should ${b.app.name || 'it'} feel like? A few words on the mood is enough; I’ll propose the rest.`, s: ['Calm and focused', 'Rugged — used outdoors on a phone', 'Premium and quiet'], label: 'What should it feel like?', about: '', control: { kind: 'choice' }, focus: 'feel like' }),
  demo: () => ({ q: 'Last one: shall I invent a few believable people and a month of data for the demo?', s: ['Yes, invent them', 'Use my team’s first names'], label: 'Invent demo people?', about: '', control: { kind: 'confirm' }, focus: 'believable people' }),
};

/** The line that closes the interview: the brief is ready, and the page opens it. `brief`: as the last answer left it. */
export const closingTurn = (brief: Brief, patches: BriefPatch[]): Turn & { brief: Brief } =>
  ({ brief, patches, dimension: 'purpose', suggestions: [REVIEW], label: '', about: '', question: 'That covers everything I need. Review the brief — edit anything that’s not quite right — and approve it when you’re ready to build.' });

/**
 * One interview turn: apply the answer, then ask about the new weakest dimension. `closing`: the line answered is the closing one,
 * which asks nothing (it only offers "Review the brief"), so the words are a change to the brief, read as an edit is. `forced`: the patches
 * are these and not what the words make (a picked suggestion's effects are already in `brief`, so `[]`: nothing more is implied).
 */
export function interviewTurn(brief: Brief, askedAbout: DimensionKey | null, answer: string, apply: (b: Brief, p: BriefPatch) => Brief, closing = false, forced?: BriefPatch[]): Turn & { brief: Brief } {
  const patches = forced ?? (closing ? editPatches(brief, answer) : patchesFor(brief, askedAbout ?? coverage(brief).weakest ?? 'purpose', answer));
  let next = brief;
  for (const p of patches) next = apply(next, p);
  const cov = coverage(next);
  if (!cov.weakest || cov.total >= 96) return closingTurn(next, patches);
  const { q, s, label, about, control, focus } = QUESTIONS[cov.weakest](next);
  return { brief: next, patches, dimension: cov.weakest, suggestions: s, question: q, label, about, control, focus };
}

/** The people a description names, or the one team that does the work. */
function rolesIn(line: string): string[] {
  const found = ['Staff', 'Customer', 'Client', 'Patient', 'Member', 'Manager', 'Driver', 'Teacher', 'Student', 'Tenant']
    .filter((r) => new RegExp(`\\b${r}s?\\b`, 'i').test(line));
  return found.length ? found : ['Team'];
}

const apply = (b: Brief, patches: BriefPatch[], fn: (b: Brief, p: BriefPatch) => Brief) => patches.reduce(fn, b);

/**
 * Reads a description: the brief filled with defaults (roles only from its words), and a short form when the
 * description is short. A long one goes straight to a finished brief.
 */
export function openingTurn(brief: Brief, line: string, fn: (b: Brief, p: BriefPatch) => Brief) {
  let b = brief;
  const patches: BriefPatch[] = [];
  const add = (ps: BriefPatch[]) => { patches.push(...ps); b = apply(b, ps, fn); };
  add([{ path: 'app.audience', value: 'The people who run the work day to day' }, { path: 'app.publicSite', value: 'none' }]);
  add(patchesFor(b, 'roles', rolesIn(line).join(', ')));
  add(patchesFor(b, 'records', 'Decide for me'));
  add(patchesFor(b, 'lifecycles', 'Decide for me'));
  add(patchesFor(b, 'rules', 'Decide for me'));
  add(patchesFor(b, 'screens', ''));
  add([{ path: 'design.direction', value: 'Studio designs an original look' }, { path: 'notNeeded', value: ['notifications', 'reports'] }]);
  add(patchesFor(b, 'demo', ''));
  const questions: InterviewQuestion[] = line.trim().length > 200 ? [] : [
    { id: 'signOff', header: 'Sign-off', question: 'Does someone have to approve work before it counts as done?', dimension: 'lifecycles', multiSelect: false, recommended: 'No sign-off',
      options: [{ label: 'No sign-off', description: 'Whoever does the work marks it done.' }, { label: 'A lead approves', description: 'A lead reviews and approves before it is done.' }] },
    { id: 'outsiders', header: 'Outsiders', question: 'Should anyone outside the team see anything before signing in?', dimension: 'purpose', multiSelect: false, recommended: 'Nobody',
      options: [{ label: 'Nobody', description: 'The app opens on its sign-in page.' }, { label: 'A public page', description: 'A page people can use without an account, such as a request form.' }] },
  ];
  return { brief: b, patches, questions };
}

/** Records the answers to a form, then the interview is done. */
export function answersTurn(brief: Brief, questions: InterviewQuestion[], body: AnswersBody, fn: (b: Brief, p: BriefPatch) => Brief) {
  const patches: BriefPatch[] = [];
  for (const q of questions) {
    const a = body.answers.find((x) => x.id === q.id);
    const said = [...(a?.selected ?? []), ...(a?.other ? [a.other] : [])].join('; ');
    if (said) patches.push({ path: 'rules.-', value: { text: `${q.header}: ${said}`, kind: 'validation' } });
  }
  if (body.note.trim()) patches.push({ path: 'openQuestions.-', value: body.note.trim() });
  return { brief: apply(brief, patches, fn), patches };
}
