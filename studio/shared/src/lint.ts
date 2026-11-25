/**
 * Lint: contradictions in a Brief. Blocking items stop Approve; advisory items are shown beside them.
 */
import { MODULES, type Brief } from './brief';
import { COMPONENTS, type ComponentSpec } from './components';
import { checkSkeleton } from './skeleton/check';

export type LintItem = { level: 'blocking' | 'advisory'; section: string; message: string };

/**
 * What is wrong with the parts the app is told in (the Brief's `modules`, the film's second scene), in sentences for the
 * person and for the interviewer: a count outside 2 to 6, a key used twice, a role or a record that isn't in the Brief, and a
 * record with a lifecycle that sits in no part or in more than one (its workflow is drawn in one part's lane). Nothing while the
 * Brief names no parts: an older Brief has none, and the film works them out from its records. `lint` gives each as advice,
 * never as a block, so no Brief is kept from Approve by them; the interviewer's own finish asks for them.
 * The interviewer writes the parts before the people and the records they name (the film's order), so a part's roles are
 * checked only once the Brief has roles, and its records once it has records: until then each would be a line of advice,
 * sent back to the model with every update, about something it is about to write.
 */
export function moduleProblems(b: Brief): string[] {
  const modules = b.modules ?? [];
  if (!modules.length) return [];
  const out: string[] = [];
  const n = modules.length;
  if (n < MODULES.min || n > MODULES.max) out.push(`Split the app into ${MODULES.min} to ${MODULES.max} areas: it has ${n}`);
  const seen = new Set<string>();
  for (const m of modules) {
    if (seen.has(m.key)) out.push(`"${m.key}" is used twice`);
    seen.add(m.key);
  }
  const roles = new Set(b.roles.map((r) => r.key));
  const records = new Set(b.records.map((r) => r.key));
  for (const m of modules) {
    for (const r of m.roles) if (roles.size && !roles.has(r)) out.push(`${m.label} names an unknown role "${r}"`);
    for (const r of m.records) if (records.size && !records.has(r)) out.push(`${m.label} keeps an unknown record "${r}"`);
  }
  for (const k of new Set(b.lifecycles.map((l) => l.record))) {
    const label = b.records.find((r) => r.key === k)?.label ?? k;
    const holders = modules.filter((m) => m.records.includes(k));
    if (!holders.length) out.push(`${label} isn't in any area of the app`);
    else if (holders.length > 1) out.push(`${label} is in ${holders.length} areas (${holders.map((m) => m.label).join(', ')}): its workflow belongs to one`);
  }
  return out;
}

export function lint(b: Brief): LintItem[] {
  const out: LintItem[] = [];
  const block = (section: string, message: string) => out.push({ level: 'blocking', section, message });
  const advise = (section: string, message: string) => out.push({ level: 'advisory', section, message });

  const roles = new Set(b.roles.map((r) => r.key));
  const records = new Set(b.records.map((r) => r.key));

  const dupes = (section: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) block(section, `"${k}" is used twice`);
      seen.add(k);
    }
  };
  dupes('Roles', b.roles.map((r) => r.key));
  dupes('Records', b.records.map((r) => r.key));
  dupes('Screens', b.screens.map((s) => s.key));

  for (const r of b.records) {
    for (const f of r.fields) {
      if (f.type === 'relation' && (!f.relation || !records.has(f.relation.to))) {
        block('Records', `${r.label} → ${f.label} links to a record that doesn't exist`);
      }
      if (f.type === 'enum' && !(f.options && f.options.length)) advise('Records', `${r.label} → ${f.label} has no options yet`);
    }
    if (r.ownedBy && !roles.has(r.ownedBy)) block('Records', `${r.label} is owned by an unknown role "${r.ownedBy}"`);
  }

  for (const l of b.lifecycles) {
    const label = b.records.find((r) => r.key === l.record)?.label ?? l.record;
    if (!records.has(l.record)) block('Lifecycles', `The lifecycle "${l.record}" has no record`);
    const states = new Set(l.states.map((s) => s.key));
    for (const m of l.moves) {
      for (const s of [...m.from, m.to]) if (!states.has(s)) block('Lifecycles', `${label}: "${m.label}" uses an unknown state "${s}"`);
      for (const r of m.roles) if (!roles.has(r)) block('Lifecycles', `${label}: "${m.label}" names an unknown role "${r}"`);
    }
    if (l.states.length && !l.states.some((s) => s.final)) advise('Lifecycles', `${label} has no final state`);
  }

  for (const s of b.screens) for (const r of s.roles) if (!roles.has(r)) block('Screens', `"${s.title}" names an unknown role "${r}"`);
  for (const r of b.roles) if (!b.screens.some((s) => s.roles.includes(r.key))) advise('Screens', `${r.label} has no screen yet`);
  for (const r of b.records) {
    if (!b.screens.some((s) => s.key.toLowerCase().includes(r.key.toLowerCase()))) advise('Screens', `${r.label} has no list or record screen`);
  }
  for (const p of b.demo.personas) if (!roles.has(p.role)) block('Demo data', `${p.name} has an unknown role "${p.role}"`);

  // components: where each lives, and the field kind it works on (a signature pad on a text field is a text box)
  const BRIEF_KIND: Record<string, string> = { signature: 'signature', richtext: 'richText', video: 'video', audio: 'audio', pdf: 'pdf', color: 'color', 'string[]': 'tags', source: 'code', area: 'area', form: 'form', recurrence: 'recurrence', image: 'image', file: 'file' };
  for (const c of b.components) {
    const spec = (COMPONENTS as Record<string, ComponentSpec>)[c.id];
    if (c.id !== 'other' && !spec) block('Components', `"${c.id}" is not a component Studio knows (use "other" and describe it)`);
    if (c.screen && !b.screens.some((s) => s.key === c.screen)) block('Components', `"${c.ask}" is on an unknown screen "${c.screen}"`);
    if (!c.screen) advise('Components', `Say which screen "${c.ask}" lives on`);
    const rec = c.record ? b.records.find((r) => r.key === c.record) : undefined;
    if (c.record && !rec) block('Components', `"${c.ask}" works on an unknown record "${c.record}"`);
    const fld = rec && c.field ? rec.fields.find((f) => f.key === c.field) : undefined;
    if (rec && c.field && !fld) block('Components', `"${c.ask}" works on ${rec.label} → "${c.field}", which isn't a field of it`);
    const want = spec?.kind ? BRIEF_KIND[spec.kind] : undefined;
    if (fld && want && fld.type !== want) advise('Components', `${rec!.label} → ${fld.label} is ${fld.type}; "${c.ask}" needs it to be ${want}`);
  }

  // sign-in and accounts: once decided for anyone, decided for everyone, with known roles
  const access = b.access;
  if (access?.signIn === 'none') {
    if (b.roles.length !== 1) block('Sign-in', 'Without sign-in only one person can use the app: give it one role, or let people sign in');
    if (access.signUp.some((s) => s.how !== 'created')) block('Sign-in', 'Without sign-in nobody signs up or is invited: the one person has their account from the start');
  }
  if (access?.signUp?.length) {
    const label = (k: string) => b.roles.find((r) => r.key === k)?.label ?? k;
    for (const s of access.signUp) if (!roles.has(s.role)) block('Sign-in', `"${s.role}" gets in, but isn't one of the roles`);
    for (const r of b.roles) if (!access.signUp.some((s) => s.role === r.key)) block('Sign-in', `Say how ${r.label} gets an account`);
    for (const k of [...access.inviteBy, ...access.manageAccountsBy, ...access.requireFor]) if (!roles.has(k)) block('Sign-in', `"${k}" isn't one of the roles`);
    if (b.roles.length && !access.signUp.some((s) => s.how !== 'invite')) block('Sign-in', 'Everyone is invited, so nobody is there at the start to invite them: make the person who invites the others have an account from the start');
    const invited = access.signUp.filter((s) => s.how === 'invite');
    if (invited.length && !access.inviteBy.length) block('Sign-in', `${invited.map((s) => label(s.role)).join(', ')} ${invited.length === 1 ? 'is' : 'are'} invited, but nobody may invite`);
    for (const s of invited) {
      if (!b.roles.find((r) => r.key === s.role)?.staff) advise('Sign-in', `${label(s.role)} doesn't work there but is invited: people outside the team usually sign up themselves (with an approval step when the business wants a say)`);
    }
    for (const s of access.signUp.filter((x) => x.how === 'self')) {
      if (b.roles.find((r) => r.key === s.role)?.staff) advise('Sign-in', `${label(s.role)} works there but signs up themselves: staff are usually invited`);
    }
    if (access.twoFactor === 'required' && !access.requireFor.length) advise('Sign-in', 'Two-step sign-in is required, but for nobody: name the roles');
  }

  // the parts the app is told in (the film's modules): advice only, so an older Brief and the Approve gate are untouched
  for (const m of moduleProblems(b)) advise('Modules', m);

  // the skeleton the data model and workflows are compiled from: anything its generators can't take blocks Approve
  if (b.skeleton === 1 && !out.some((i) => i.level === 'blocking')) {
    for (const i of checkSkeleton(b)) block('Data model', `${i.where}: ${i.message}`);
  }

  return out;
}

export const isBlocked = (items: LintItem[]) => items.some((i) => i.level === 'blocking');
