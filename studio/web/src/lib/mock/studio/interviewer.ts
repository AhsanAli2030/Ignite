/**
 * A scripted stand-in for the Interviewer (the real one reads the description with Claude and writes the whole
 * brief, then shows one form or finishes). openingTurn fills the brief from the description with defaults and, for a
 * short one, asks a small form; answersTurn records the answers and finishes. The old one-at-a-time interviewTurn
 * stays for older mock transcripts.
 */
import { coverage, type AnswersBody, type Brief, type BriefPatch, type DimensionKey, type InterviewQuestion } from 'studio-shared';

const camel = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+(.)/g, (_, c: string) => c.toUpperCase()).replace(/[^a-zA-Z0-9]/g, '').replace(/^[^a-z]+/, '') || 'item';
const title = (s: string) => s.trim().replace(/^./, (c) => c.toUpperCase());
const list = (s: string) =>
  s.split(/,|\band\b|\+|;|\n/i).map((x) => x.replace(/\(.*?\)/g, '').trim()).filter((x) => x.length > 1 && x.length < 40);
const article = (w: string) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
const decideForMe = (a: string) => /decide for me|propose|you choose|skip/i.test(a);

type Turn = { patches: BriefPatch[]; question: string; dimension: DimensionKey; suggestions: string[] };

const DESIGN_DIRECTIONS: Record<string, { direction: string; canvas: string; ink: string; accent: string; heading: string; body: string }> = {
  calm: { direction: 'Calm and focused: light canvas, one confident accent, dense tables', canvas: '#FAFAF9', ink: '#18181B', accent: '#3F51B5', heading: 'Geist', body: 'Inter' },
  rugged: { direction: 'Rugged and legible outdoors: high contrast, big touch targets, works in sunlight', canvas: '#FFFFFF', ink: '#111111', accent: '#B4532A', heading: 'Archivo', body: 'Inter' },
  premium: { direction: 'Premium and quiet: warm neutrals, serif headings, generous space', canvas: '#F8F5EF', ink: '#1C1A17', accent: '#2E5E4E', heading: 'Fraunces', body: 'Inter' },
};

/** Patches for an answer to a question about `dim`. */
function patchesFor(b: Brief, dim: DimensionKey, answer: string): BriefPatch[] {
  const auto = decideForMe(answer);
  const staff = b.roles.filter((r) => r.staff).map((r) => r.key);
  const everyone = b.roles.map((r) => r.key);
  switch (dim) {
    case 'purpose':
      return b.app.audience ? [{ path: 'app.oneLiner', value: answer }] : [{ path: 'app.audience', value: auto ? 'The team that runs the work day to day' : answer }];
    case 'roles': {
      // roles come from the person's words; deciding for them gives the one team that does the work, never an admin
      const names = auto ? ['Team'] : list(answer);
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
      const out: BriefPatch[] = [];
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

const QUESTIONS: Record<DimensionKey, (b: Brief) => { q: string; s: string[] }> = {
  purpose: (b) => ({ q: `In one sentence, who is ${b.app.name || 'this'} for and what does it save them?`, s: [] }),
  roles: () => ({ q: 'Who will use it? Name each kind of person — staff and anyone outside the team.', s: ['Staff and customers', 'Just my team', 'Decide for me'] }),
  records: () => ({ q: 'What are the main things it keeps track of? Name three or four.', s: ['Requests, tasks and comments', 'Customers, orders and invoices', 'Decide for me'] }),
  lifecycles: (b) => {
    const r = b.records.find((x) => !b.lifecycles.some((l) => l.record === x.key));
    return { q: `Walk me through a ${r?.label.toLowerCase() ?? 'record'} from start to finish. What states does it pass through, and who moves it along?`, s: ['Draft → In review → Approved → Done', 'Open → Done', 'Let Studio propose one'] };
  },
  rules: () => ({ q: 'What must never happen? A rule, a limit, or who can’t see what.', s: ['Only managers approve', 'People only see their own records', 'Decide for me'] }),
  screens: (b) => ({ q: `When ${b.roles[0] ? article(b.roles[0].label.toLowerCase()) : 'someone'} opens the app in the morning, what should they see first?`, s: ['What needs my attention today', 'A list of everything open', 'Decide for me'] }),
  components: () => ({ q: 'Anything on screen that has to work a particular way — a calendar you drag, a signature, a map, a player?', s: ['A calendar I can drag bookings on', 'Clients sign on a tablet', 'Decide for me'] }),
  notifications: () => ({ q: 'Who needs to hear about what, without having to look?', s: ['Assignees when something is assigned', 'Managers when something is late', 'Decide for me'] }),
  reports: () => ({ q: 'What would a manager want to measure at the end of the month?', s: ['Throughput and lateness', 'Revenue and utilisation', 'Decide for me'] }),
  design: (b) => ({ q: `What should ${b.app.name || 'it'} feel like? A few words on the mood is enough; I’ll propose the rest.`, s: ['Calm and focused', 'Rugged — used outdoors on a phone', 'Premium and quiet'] }),
  demo: () => ({ q: 'Last one: shall I invent a few believable people and a month of data for the demo?', s: ['Yes, invent them', 'Use my team’s first names'] }),
};

/** One interview turn: apply the answer, then ask about the new weakest dimension. */
export function interviewTurn(brief: Brief, askedAbout: DimensionKey | null, answer: string, apply: (b: Brief, p: BriefPatch) => Brief): Turn & { brief: Brief } {
  const dim = askedAbout ?? coverage(brief).weakest ?? 'purpose';
  const patches = patchesFor(brief, dim, answer);
  let next = brief;
  for (const p of patches) next = apply(next, p);
  const cov = coverage(next);
  if (!cov.weakest || cov.total >= 96) {
    return { brief: next, patches, dimension: 'purpose', suggestions: ['Review the brief'], question: 'That covers everything I need. Review the brief — edit anything that’s not quite right — and approve it when you’re ready to build.' };
  }
  const { q, s } = QUESTIONS[cov.weakest](next);
  return { brief: next, patches, dimension: cov.weakest, suggestions: s, question: q };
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
