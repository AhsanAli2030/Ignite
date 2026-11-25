/**
 * A scripted stand-in for the Interviewer (the real one is studio/builder/src/interviewer.ts, Claude with its tools). Two ways of asking:
 * - one question a turn (a website's interview, and the Brief view's tests of an app's later turn): it turns an answer into Brief patches for the dimension that
 *   was asked, then asks about the new weakest dimension (`interviewTurn`, `patchesFor`), so the prototype behaves like the real loop;
 * - an app's plan mode, at the end (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2): it asks first, then plans, as Claude Code does.
 *   One read of the description writes only what Studio understood (the app, its parts, its people: `understandingOf`) and asks its first round, or, when the
 *   description settles everything, writes the whole brief and ends (`planOpening`). The read of the first round's answers writes the whole plan, then ends, or
 *   asks a short follow-up round (`_scenario { followUp }`); the read of the follow-up's answers always ends it (`planAnswers`). What a read writes is grouped as
 *   the real one writes it, a call to `update_brief` per part of the film (`filmChunks`). batch-runs.ts plays them.
 * Words written into the brief, and a change asked for once the interview is done, are read as an edit (`editPatches`), with Studio's reply (`replyOf`).
 * Harbour's round and the real run's idea come from interview-script.ts, which uses this file's patches in turn (each only inside functions).
 */
import {
  MODULES, OPTIONAL_PARTS, answerWords, applyPatch, askLabel, batchQuestionSchema, coverage, describePatch, itemText, plural,
  type AnswerEffects, type AskControl, type BatchAnswer, type BatchQuestion, type Brief, type BriefModule, type BriefPatch, type DimensionKey, type SetPatch,
} from 'studio-shared';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { BRIEFS } from './fixtures';
import { HARBOUR_DECIDED, HARBOUR_RECAP, HARBOUR_SUMMARY, KNOWN_IDEA, beforeRound, harbourRound, readWhole, withAnswers, withPicks } from './interview-script';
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


/* ---------------------------------------------------------------- plan mode: ask first, then plan (two rounds at most), then the end */

/** The people a description names, or the one team that does the work. */
function rolesIn(line: string): string[] {
  const found = ['Staff', 'Customer', 'Client', 'Patient', 'Member', 'Manager', 'Driver', 'Teacher', 'Student', 'Tenant']
    .filter((r) => new RegExp(`\\b${r}s?\\b`, 'i').test(line));
  return found.length ? found : ['Team'];
}

/** Words as a sentence of the brief: trimmed, with one full stop. */
const sentence = (words: string) => `${words.trim().replace(/[.!?]+$/, '')}.`;
const joined = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** How each kind of person gets in, as Studio decides it when the description does not say: the first on the team has an account from the start and invites the rest of the team; people from outside sign up themselves. */
function accessFor(b: Brief): Brief['access'] {
  const staff = b.roles.filter((r) => r.staff).map((r) => r.key), lead = staff[0];
  const signUp = b.roles.map((r) => ({ role: r.key, how: (r.key === lead ? 'created' : r.staff ? 'invite' : 'self') as 'created' | 'invite' | 'self' }));
  return { ...b.access, signIn: 'accounts', signUp, inviteBy: lead ? [lead] : [], manageAccountsBy: lead ? [lead] : [], verifyEmail: signUp.some((s) => s.how === 'self') };
}

/** The parts of an app written without any (the plan-mode interviewer names 2 to 6): one for each thing with a workflow, the rest together as one, the people in each. */
function modulesOf(b: Brief): BriefModule[] {
  const roles = b.roles.map((r) => r.key);
  const moving = b.records.filter((r) => b.lifecycles.some((l) => l.record === r.key)).slice(0, MODULES.max - 1);
  const rest = b.records.filter((r) => !moving.includes(r));
  return [
    ...moving.map((r) => ({ key: r.key, label: plural(r.label).slice(0, 40), summary: r.description || `Each ${r.label.toLowerCase()}, from start to finish`, roles, records: [r.key] })),
    ...(rest.length ? [{ key: 'everything', label: joined(rest.map((r, i) => (i ? plural(r.label).toLowerCase() : plural(r.label)))).slice(0, 40), summary: 'What the rest of the work keeps', roles, records: rest.map((r) => r.key) }] : []),
  ];
}

/**
 * A brief written whole from a description, as the plan-mode interviewer writes it with its defaults: what it already says is kept (an older interview's, what a read
 * that stopped had written), and what is missing is written in. Its people from the description's words (the one team when it names none), what it keeps and its
 * workflow, a rule, a screen for each person and each thing, an original look, no alerts and no reports, a demo person for each role, its parts, and how each person
 * gets in (Studio's call: `accessFor`). Its skeleton when it compiles.
 */
export function fillIn(brief: Brief, line: string): Brief {
  let b = brief;
  const add = (ps: BriefPatch[]) => { for (const p of ps) { try { b = applyPatch(b, p); } catch { /* left out: it does not fit what is there */ } } };
  const words = line.trim();
  if (!b.app.oneLiner || b.app.oneLiner === words) add([{ path: 'app.oneLiner', value: sentence(words) }]);
  if (!b.app.audience) add([{ path: 'app.audience', value: 'The people who run the work day to day' }]);
  if (!b.app.publicSite) add([{ path: 'app.publicSite', value: 'none' }]);
  if (!b.roles.length) add(patchesFor(b, 'roles', rolesIn(words).join(', ')));
  if (!b.access.signUp.length) add([{ path: 'access', value: accessFor(b) }]);
  if (!b.records.length) add(patchesFor(b, 'records', 'Decide for me'));
  if (!b.lifecycles.length) add(patchesFor(b, 'lifecycles', 'Decide for me'));
  if (!b.rules.length) add(patchesFor(b, 'rules', 'Decide for me'));
  add(patchesFor(b, 'screens', ''));
  if (!b.design.direction) add([{ path: 'design.direction', value: 'Studio designs an original look' }]);
  const none = OPTIONAL_PARTS.filter((k) => !b[k].length && !b.notNeeded.includes(k));
  if (none.length) add([{ path: 'notNeeded', value: [...b.notNeeded, ...none] }]);
  if (!b.demo.personas.length) add(patchesFor(b, 'demo', ''));
  if (!b.modules.length) add([{ path: 'modules', value: modulesOf(b) }]);
  if (b.skeleton !== 1 && compileSkeleton({ ...b, skeleton: 1 })?.ok) add([{ path: 'skeleton', value: 1 }]);
  return b;
}

/**
 * The first round a short description gets (`planOpening`): what changes the build and the description leaves open, each with Studio's pick chosen. Studio asks
 * before it plans, so these may be about how the work moves (a sign-off) and who hears of what (reminders); sign-in and the look are asked when the answers open
 * them (`FOLLOW_UP`). Never the demo data: Studio makes it.
 */
const GENERIC_ROUND: BatchQuestion[] = [
  { id: 'signOff', header: 'Sign-off', question: 'Does someone approve work before it counts as done?', dimension: 'lifecycles', control: { kind: 'choice' }, pick: 0,
    suggestions: [{ label: 'No sign-off', detail: 'Whoever does the work marks it done' }, { label: 'A lead approves', detail: 'A lead checks it, then it is done' }] },
  { id: 'reminders', header: 'Reminders', question: 'What should it remind people about?', dimension: 'notifications', control: { kind: 'multi', on: [] }, pick: null,
    suggestions: [{ label: 'Work due soon', detail: 'The day before it is due' }, { label: 'Late work', detail: 'The morning after it was due' }, { label: 'New work for them', detail: 'As soon as it is theirs' }] },
].map((q) => batchQuestionSchema.parse(q));
/** What each reminder ticked is told on. */
const REMIND: Record<string, string> = { 'Work due soon': 'Work is due tomorrow', 'Late work': 'Work is past its due date', 'New work for them': 'Work is given to someone' };

/**
 * The follow-up round (`_scenario { followUp: true }`: the first round's answers opened something new): two short questions on new topics, how the people from
 * outside get in and how the app should feel, each with Studio's pick chosen. The sign-in question is about the first person from outside the team, where there
 * is one (`about`, so its answer flies to their card).
 */
function followUpOf(b: Brief): BatchQuestion[] {
  const outside = b.roles.find((r) => !r.staff);
  return [
    { id: 'signIn', header: 'Sign-in', question: `How do ${outside ? plural(outside.label).toLowerCase() : 'people from outside'} get in?`, lead: 'Your answers mean people outside the team use it too.',
      dimension: 'roles', about: outside ? `role:${outside.key}` : '', control: { kind: 'choice' }, pick: 0,
      suggestions: [{ label: 'They sign up themselves', detail: 'An account with their email, made in a minute' }, { label: 'The team invites them', detail: 'No one gets in without an invite' }, { label: 'No account needed', detail: 'They use it straight away, from a link' }] },
    { id: 'look', header: 'The look', question: 'How should it feel to use?', dimension: 'design', control: { kind: 'choice' }, pick: 0,
      suggestions: [{ label: 'Calm and clear', detail: 'Quiet colours and plenty of air' }, { label: 'Warm and friendly', detail: 'Soft colours and rounder corners' }, { label: 'Bold and modern', detail: 'One strong colour and sharp type' }] },
  ].map((q) => batchQuestionSchema.parse(q));
}
/** What Studio says before its follow-up round (and keeps as its recap). */
const FOLLOW_UP_RECAP = 'I’ve written the plan with your answers. They opened two more things that change what I build, so before I finish: each has my pick ready.';

/** What a read came for: its round of questions (with Studio's read-back before it), or the end (what Studio will build, in two sentences, and what it decided that the person may want to check). */
export type Ended = { kind: 'questions'; recap: string; questions: BatchQuestion[] } | { kind: 'done'; summary: string; decided: string[] };
/** A read of the scripted interviewer: what it thinks first, its read-back (`say`), the brief it writes (`target`) and how it ends. */
export type PlanRead = { thoughts: string[]; say: string; target: Brief; end: Ended };

/** What Studio decided for a brief it wrote with its defaults: how each kind of person gets in, and its look. */
function decidedOf(b: Brief): string[] {
  const label = (k: string) => b.roles.find((r) => r.key === k)?.label ?? k;
  const how = (h: string) => b.access.signUp.filter((s) => s.how === h).map((s) => label(s.role));
  const lines = [
    ...(how('created').length ? [`Sign-in: ${joined(how('created'))} ${how('created').length === 1 ? 'has' : 'have'} an account from the start`] : []),
    ...(how('invite').length ? [`${joined(how('invite'))} ${how('invite').length === 1 ? 'is' : 'are'} invited${b.access.inviteBy[0] ? ` by ${label(b.access.inviteBy[0]).toLowerCase()}` : ''}`] : []),
    ...(how('self').length ? [`${joined(how('self'))} sign${how('self').length === 1 ? 's' : ''} up themselves`] : []),
  ];
  return [...(lines.length ? [lines.join('; ')] : []), 'The look: an original design, made for this app'];
}

/**
 * What a first read writes before it asks: what Studio understood of the description, from the whole brief it would write (`full`), onto the brief as it is
 * (`onto`): the app's name, its one line and who it is for, its industry and how the work is done today, and the parts and the people the description makes
 * clear. How people get in, what it keeps, its workflows, the screens and the look wait for the answers: they are the plan.
 */
export function understandingOf(full: Brief, onto: Brief): Brief {
  const app = { ...onto.app, name: full.app.name || onto.app.name, oneLiner: full.app.oneLiner || onto.app.oneLiner, audience: full.app.audience || onto.app.audience };
  return { ...onto, app, context: full.context, modules: full.modules.length ? full.modules : onto.modules, roles: full.roles.length ? full.roles : onto.roles };
}

/** Harbour's whole plan, with the first round's answers (none: Studio's picks) on its brief before the round. */
const harbourPlan = (questions?: BatchQuestion[], answers?: BatchAnswer[]) => (questions && answers ? withAnswers(beforeRound(BRIEFS.harbour), questions, answers) : withPicks(beforeRound(BRIEFS.harbour)));
/** A brief written whole from a description, its parts too (`fillIn` names them only once its records are written). */
const wholeOf = (brief: Brief, description: string) => fillIn(brief, description);

/**
 * The plan-mode interviewer's read of a description (`description`, with what the person added while it was stalled), in the scripted mock: it reads, says what it
 * understood, and asks before it plans. Harbour writes its understanding (the app, its parts, its people) and asks its round (interview-script.ts); the real run's
 * idea (`KNOWN_IDEA`) is complete, so the whole brief is written and nothing is asked; any other short idea writes its understanding and asks a round of two, a
 * long one is written whole with the defaults (`fillIn`) and ends. An interview that asked before, or an older one (one question a turn) being wrapped up, asks
 * nothing more: it is written whole and ends.
 */
export function planOpening(o: { slug: string; brief: Brief; description: string; asked: boolean; legacy: boolean }): PlanRead {
  const thoughts = ['Reading what you want to build', 'Working out its parts and who uses it'];
  const ask = !o.asked && !o.legacy;
  if (o.slug === 'harbour') {
    const full = additive(o.brief, harbourPlan());
    if (!ask) return { thoughts, say: HARBOUR_RECAP, target: full, end: { kind: 'done', summary: HARBOUR_SUMMARY, decided: HARBOUR_DECIDED } };
    return { thoughts, say: HARBOUR_RECAP, target: understandingOf(full, o.brief), end: { kind: 'questions', recap: HARBOUR_RECAP, questions: harbourRound() } };
  }
  const known = KNOWN_IDEA.test(o.description);
  const full = known ? readWhole(o.description).reduce((b, p) => { try { return applyPatch(b, p); } catch { return b; } }, o.brief) : wholeOf(o.brief, o.description);
  const round = !known && ask && o.description.trim().length < 200;
  const said = known
    ? 'A booking app for a dog grooming salon: owners book a slot for their dog, groomers see their day, and the manager sets prices and opening hours. That says everything I need, so I’ve written the whole plan.'
    : round
      ? `${sentence(o.description.split('\n')[0] ?? o.description)} Before I write the plan, two things change what I build. Each has my pick ready.`
      : `${sentence(o.description.split('\n')[0] ?? o.description)} That says enough to build it, so I’ve written the plan with the defaults most teams use.`;
  if (round) return { thoughts, say: said, target: understandingOf(full, o.brief), end: { kind: 'questions', recap: said, questions: GENERIC_ROUND } };
  return { thoughts, say: said, target: full, end: { kind: 'done', summary: `${sentence(full.app.oneLiner || o.description)} Studio wrote the rest with the defaults most teams use: ask for a change to anything.`, decided: decidedOf(full) } };
}

/** `target` written onto `brief` without taking anything out of it: what `brief` already says that `target` does not is kept (a read never removes). */
function additive(brief: Brief, target: Brief): Brief {
  return filmChunks(brief, target, brief, { keep: true }).flat().reduce((b, p) => { try { return applyPatch(b, p); } catch { return b; } }, brief);
}
const applied = (b: Brief, ps: BriefPatch[]) => ps.reduce((x, p) => { try { return applyPatch(x, p); } catch { return x; } }, b);

/**
 * The plan-mode interviewer's read of a round's answers (`batch`: which round). The first round's: the whole plan written in the film's order (`filmChunks` from
 * the brief as it is, Studio's understanding and what the person changed meanwhile, to the plan with the answers in), then the end, or, with `followUp`, a short
 * follow-up round. Harbour's answers are read as its turns read them (`withAnswers`); another round's write a rule or a notice for each question answered (a blank
 * one keeps Studio's pick, which the plan has). The follow-up's answers (`batch` 2) write what they settle (how people from outside get in, the look) and always
 * end it. The person's own words that answer no question (the note, and words beside a pick-several's ticks) are read as an edit is (`editPatches`).
 */
export function planAnswers(o: { slug: string; brief: Brief; description: string; batch: number; followUp: boolean; questions: BatchQuestion[]; answers: BatchAnswer[]; note: string }): { thoughts: string[]; say: string; chunks: BriefPatch[][]; end: Ended } {
  const mine = o.questions.filter((q) => { const a = o.answers.find((x) => x.id === q.id); return !!a && !answerWords(q, a).studio; });
  const harbour = o.slug === 'harbour' && o.questions.every((q) => harbourRound().some((h) => h.id === q.id));
  let chunks: BriefPatch[][];
  if (o.batch >= 2) {
    // the follow-up: what each answer settles, on the plan as it is
    const one: BriefPatch[] = [];
    let b = o.brief;
    const add = (ps: BriefPatch[]) => { for (const p of ps) { try { b = applyPatch(b, p); one.push(p); } catch { /* left out */ } } };
    for (const q of o.questions) {
      const a = o.answers.find((x) => x.id === q.id), w = answerWords(q, a);
      const pick = q.suggestions.find((s) => s.label === w.words);
      if (q.id === 'look') add([{ path: 'design.direction', value: pick ? `${pick.label}: ${pick.detail.toLowerCase()}` : w.words }]);
      else if (!w.studio) add([{ path: 'rules.-', value: { text: `${q.header}: ${w.words}`, kind: 'permission' } }]);
    }
    chunks = one.length ? [one] : [];
  } else if (harbour) {
    const plan = harbourPlan(o.questions, o.answers);
    chunks = filmChunks(o.brief, plan, o.brief, { keep: true });
  } else {
    let b = wholeOf(o.brief, o.description);
    const add = (ps: BriefPatch[]) => { for (const p of ps) { try { b = applyPatch(b, p); } catch { /* left out */ } } };
    for (const q of mine) {
      const a = o.answers.find((x) => x.id === q.id)!, other = a.other.trim();
      if (q.id === 'signOff' && a.selected[0] === 'A lead approves') add([{ path: 'rules.-', value: { text: 'A lead approves work before it counts as done', kind: 'permission' } }]);
      else if (q.id === 'reminders' && a.selected.length) {
        add(a.selected.map((l) => ({ path: 'notifications.-', value: { when: REMIND[l] ?? l, to: 'Whoever the work is for' } })));
        if (b.notNeeded.includes('notifications')) add([{ path: 'notNeeded', value: b.notNeeded.filter((x) => x !== 'notifications') }]);
      } else if (other || !GENERIC_ROUND.some((g) => g.id === q.id)) add([{ path: 'rules.-', value: { text: `${q.header}: ${other || answerWords(q, a).words}`, kind: 'validation' } }]);
    }
    chunks = filmChunks(o.brief, b, o.brief, { keep: true });
  }
  // words that answer no one question: the note, and the person's own words beside a pick-several's ticks
  const loose = [o.note.trim(), ...o.questions.filter((q) => q.control.kind === 'multi').map((q) => { const a = o.answers.find((x) => x.id === q.id); return a?.selected.length ? a.other.trim() : ''; })].filter(Boolean);
  if (loose.length) {
    const more = loose.flatMap((t) => editPatches(applied(o.brief, chunks.flat()), t));
    if (more.length) chunks = [...chunks, more];
  }
  const kept = mine.length < o.questions.length ? ', and kept my picks for the rest' : '';
  const say = o.batch >= 2
    ? mine.length ? `Thanks. I’ve written in what you chose for ${joined(mine.map((q) => q.header.toLowerCase()))}${kept}, and finished the plan.` : 'You left those to me, so the plan keeps my picks. It’s finished.'
    : mine.length ? `Thanks. I’m writing the plan with what you chose for ${joined(mine.map((q) => q.header.toLowerCase()))}${kept}.` : 'You left every answer to me, so I’m writing the plan with my picks.';
  const done = applied(o.brief, chunks.flat());
  if (o.batch < 2 && o.followUp) return { thoughts: ['Reading your answers'], say, chunks, end: { kind: 'questions', recap: FOLLOW_UP_RECAP, questions: followUpOf(done) } };
  const end: Ended = o.slug === 'harbour'
    ? { kind: 'done', summary: HARBOUR_SUMMARY, decided: HARBOUR_DECIDED }
    : { kind: 'done', summary: `${sentence(done.app.oneLiner || done.app.name)} Studio wrote the rest with the defaults most teams use: ask for a change to anything.`, decided: decidedOf(done) };
  return { thoughts: ['Reading your answers'], say, chunks, end };
}

/** What Studio says once it has made a change the person asked for (the API's reply): "Done." and what changed, in at most three plain lines, or that nothing needed to. */
export function replyOf(patches: BriefPatch[]): string {
  const lines = [...new Set(patches.map((p) => ('value' in p ? describePatch(p.path, p.value) : null)).filter((l): l is string => !!l))].slice(0, 3);
  return lines.length ? ['Done.', ...lines].join('\n') : patches.length ? 'Done: the brief is updated.' : 'Nothing in the brief needed to change for that.';
}

/* ---------------------------------------------------------------- what a read writes, in the film's order */

/** How a list's items are told apart: by key, by what they say, or (a notice) by when and to whom. */
const ITEM: Record<string, (x: unknown) => string> = {
  modules: (x) => (x as { key: string }).key, roles: (x) => (x as { key: string }).key, records: (x) => (x as { key: string }).key,
  lifecycles: (x) => (x as { record: string }).record, actions: (x) => (x as { key: string }).key, screens: (x) => (x as { key: string }).key,
  components: (x) => (x as { id: string }).id, rules: (x) => (x as { text: string }).text, reports: (x) => (x as { title: string }).title,
  notifications: (x) => `${(x as { when: string }).when}\u0000${(x as { to: string }).to}`, openQuestions: (x) => itemText(x),
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const blank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);

/**
 * The patches that make `current` say what `now` says where `was` (what it said before) and `now` differ, grouped the way the plan-mode interviewer writes them, one
 * `update_brief` each, in the film's order: the app, its parts, its people and how they get in; then each part's records, workflows and actions (a part at a time, so
 * its lane fills in as it is written); then the screens and the rest. A list is changed item by item (an item `now` adds is appended, one it changes is set where
 * `current` has it, one it drops is taken out), so what the person changed in `current` meanwhile is kept; an object field by field. `keep`: nothing is taken out
 * and nothing said is blanked (a read writes what is missing and never removes). A patch that does not apply to what `current` has become is left out.
 */
export function filmChunks(was: Brief, now: Brief, current: Brief, o: { keep?: boolean } = {}): BriefPatch[][] {
  let run = current;
  const at = (path: string) => (run as unknown as Record<string, unknown>)[path];
  const push = (out: BriefPatch[], p: BriefPatch) => { try { run = applyPatch(run, p); out.push(p); } catch { /* left out */ } };
  const whole = (out: BriefPatch[], path: string, from: unknown, to: unknown, cur: unknown) => {
    if (same(from, to) || same(cur, to) || (o.keep && blank(to) && !blank(cur))) return;
    push(out, { path, value: to });
  };
  const fields = (out: BriefPatch[], path: string, keys: string[]) => {
    const from = (was as unknown as Record<string, Record<string, unknown>>)[path], to = (now as unknown as Record<string, Record<string, unknown>>)[path];
    for (const k of keys) whole(out, `${path}.${k}`, from?.[k], to?.[k], (at(path) as Record<string, unknown> | undefined)?.[k]);
  };
  const list = (out: BriefPatch[], path: string, only?: (x: unknown) => boolean) => {
    const id = ITEM[path], from = ((was as unknown as Record<string, unknown[]>)[path] ?? []).filter((x) => !only || only(x)), to = ((now as unknown as Record<string, unknown[]>)[path] ?? []).filter((x) => !only || only(x));
    const cur = () => (at(path) as unknown[] | undefined) ?? [];
    for (const x of to) {
      const before = from.find((y) => id(y) === id(x));
      if (before !== undefined && same(before, x)) continue;
      const i = cur().findIndex((y) => id(y) === id(x));
      if (i < 0) push(out, { path: `${path}.-`, value: x });
      else if (!same(cur()[i], x)) push(out, { path: `${path}.${i}`, value: x });
    }
    if (o.keep) return;
    for (const x of from) {
      if (to.some((y) => id(y) === id(x))) continue;
      const i = cur().findIndex((y) => id(y) === id(x));
      if (i >= 0) push(out, { op: 'remove', path: `${path}.${i}` });
    }
  };

  // the app, its parts, its people and how they get in (the skeleton first: the workflows are drawn from it as they come)
  const head: BriefPatch[] = [];
  whole(head, 'skeleton', was.skeleton, now.skeleton, run.skeleton);
  fields(head, 'app', ['name', 'oneLiner', 'audience', 'publicSite', 'locale', 'currency', 'timezone']);
  whole(head, 'context', was.context, now.context, run.context);
  whole(head, 'modules', was.modules, now.modules, run.modules);
  list(head, 'roles');
  whole(head, 'access', was.access, now.access, run.access);
  // each part's records, workflows and actions; then what no part holds
  const parts = (now.modules.length ? now.modules : run.modules).map((m) => new Set(m.records));
  const held = (k: string | undefined) => !!k && parts.some((p) => p.has(k));
  const groups = [...parts.map((p) => (k: string | undefined) => !!k && p.has(k)), (k: string | undefined) => !held(k)].map((has) => {
    const out: BriefPatch[] = [];
    list(out, 'records', (x) => has((x as { key: string }).key));
    list(out, 'lifecycles', (x) => has((x as { record: string }).record));
    list(out, 'actions', (x) => has((x as { record?: string }).record));
    return out;
  });
  // the screens and the rest: what each person sees, the rules, who hears of what, the reports, the look's direction, the demo people, what is left open
  const tail: BriefPatch[] = [];
  for (const path of ['screens', 'components', 'rules', 'notifications', 'reports']) list(tail, path);
  whole(tail, 'notNeeded', was.notNeeded, now.notNeeded, run.notNeeded);
  whole(tail, 'chat', was.chat, now.chat, run.chat);
  fields(tail, 'design', ['direction', 'palette', 'typeface', 'density', 'corners', 'darkMode', 'fromPerson', 'avoid']);
  fields(tail, 'demo', ['personas', 'volume', 'names']);
  list(tail, 'openQuestions');
  return [head, ...groups, tail].filter((c) => c.length);
}
