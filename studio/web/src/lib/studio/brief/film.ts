/**
 * The interview's film of an app (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5, contract C7): what the Brief view's canvas
 * plays while Studio writes the Brief, in words anyone reads. Three scenes: the app (`intro`: its name, the person's own words for it, its one line as Studio understood them, who it is for, how it is done today
 * and what it changes), the people who use it (`roles`: on the team or from outside, how they get in, where they start, what they do), then the modules
 * for the app (`modules`, drawn in the `workflows` region): each a card that opens to show the workflows inside it (`flows`: each state machine with one
 * plain line and its way through) and its one-step actions (`actions`). The data model, the look, the demo rows and the site map are made in the
 * background meanwhile and never drawn here.
 *
 * The parts are the Brief's own `modules` (the interviewer names 2 to 6), else worked out from its records for a Brief written before there were modules:
 * one part per record with a lifecycle (with the records that are parts of it), the rest together as one ("Dogs, services and opening hours"), at most
 * six. A workflow belongs to the part that keeps its record. Nothing here is written back to the Brief.
 *
 * Pure, no React, no DOM. `filmOf` is kept per Brief, per set of workflows and per name, so a canvas that asks for it on every render pays once.
 */
import { happyPath, human } from '@/components/studio/spec/workflow-model';
import { accessSchema, contextSchema, kebab, machineOf, manifestRole, modelName, plural, workflowKey, type Brief, type BriefRecord } from 'studio-shared';
import type { SpecState } from '../spec-state';
import { briefThings, lc, linker, refsOf } from './sentences';

/**
 * The app: its name, the person's own words for it (`idea`: what they typed to start the project, given by the Brief view, never the Brief's), its one line
 * (Studio's: the person's words until Studio has read them, `understood`), who it is for, its trade and size, how the work is done today and what success
 * looks like.
 */
export type FilmIntro = { name: string; idea: string; line: string; audience: string; industry: string; scale: string; today: string; goals: string };
/**
 * A part of the app: `records` what it keeps (Brief record keys), `things` the same in words ("Appointments"), `roles` the people who work in it (Brief role
 * keys, as written: a role the Brief does not name yet is drawn grey), `derived` worked out from the records (the Brief has no `modules`).
 */
export type FilmModule = { key: string; label: string; summary: string; records: string[]; things: string[]; roles: string[]; derived: boolean };
/** How a person gets in: signs up, is invited, has an account made for them, or the app opens with no sign-in at all. */
export type FilmGets = 'self' | 'invite' | 'created' | 'none';
/**
 * A kind of person: `staff` on the team (else a customer), how they get in (`gets`, and in words `getsWords`: "Signs up on their own", "Invited by the
 * manager", "Account made for them", "No sign-in needed", or '' when the Brief does not say), the page they start on (`landsOn`, its title
 * `landsOnTitle`), up to four things they do (`does`), the parts they work in (`modules`). `persona` is the demo person the Brief has for them: kept for
 * the Build's film, never drawn during the interview (the demo data is made in the background).
 */
export type FilmRole = {
  key: string; label: string; description: string; staff: boolean;
  gets: FilmGets | null; getsWords: string;
  landsOn: string | null; landsOnTitle: string | null;
  does: string[]; persona: { name: string; story: string } | null; modules: string[];
};
/**
 * A state machine as the film tells it: its part, and its way through in one line (`caption`: "A booking goes: Booked → In progress → Completed"; `say`:
 * "Booked → Completed"); the same in parts (`goes`: "A booking goes", `path`: its states along the way through, as the workflow's card draws them as chips).
 */
export type FilmFlow = { module: string; caption: string; say: string; goes: string; path: string[] };
/** A one-step action (a button or a form of its own, not a move between states): who does it, the record it is on or makes, and its part. */
export type FilmAction = { key: string; label: string; roles: string[]; module: string; record: string | null };
/** The film: `flows` by workflow key (the spec's state machines), `recordModule` each record's part (the first that lists it). */
export type Film = { intro: FilmIntro; modules: FilmModule[]; roles: FilmRole[]; flows: Record<string, FilmFlow>; actions: FilmAction[]; recordModule: Record<string, string> };

/**
 * The film's scenes, in the order they play (and the regions of the canvas they are drawn in): the app, the people, then the modules (`workflows`: each part
 * of the app a card with its workflows and its one-step actions inside, the region keeping the key the Build view and the director know it by).
 */
export const FILM_SCENES = ['intro', 'roles', 'workflows'] as const;
export type FilmScene = (typeof FILM_SCENES)[number];

const NO_INTRO: FilmIntro = { name: '', idea: '', line: '', audience: '', industry: '', scale: '', today: '', goals: '' };
/** Nothing of the film (a project with no Brief yet). */
export const EMPTY_FILM: Film = { intro: NO_INTRO, modules: [], roles: [], flows: {}, actions: [], recordModule: {} };

/** The most parts an app is told in (the Brief's `MODULES.max`). */
const MAX_MODULES = 6;
/** The key of the part that holds the records no other part does (never a record's key: those have no `_`). */
export const REST = '_rest';
/** What the character says, at most this long (else a count). */
const SAY_MAX = 40;
/** The longest a name the interviewer wrote is drawn (a part's, a person's; the app's a little longer): past it, it is cut at a word, never mid-word. */
const TITLE_MAX = 60, NAME_MAX = 80;

/* ---------- words ---------- */

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const aOrAn = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;
/** A camelCase key in words ("openingHour" → "Opening hour", "myBookingList" → "My booking list"); workflow-model's `human` is for SCREAMING state keys only. */
export const keyWords = (k: string) => cap(kebab(k).replace(/-/g, ' '));
/** A list in words: "A", "A and B", "A, B and C". */
export const listOf = (xs: string[], and = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);
/** Labels as one part's name, at most 40 characters: "Patients, clinics and invoices", else "Patients, clinics and 3 more". */
function namesOf(labels: string[]): string {
  const words = labels.map((l, i) => (i ? lc(l) : l));
  const whole = listOf(words);
  if (whole.length <= 40 || words.length < 3) return whole;
  for (let k = words.length - 1; k >= 1; k--) {
    const s = `${words.slice(0, k).join(', ')} and ${words.length - k} more`;
    if (s.length <= 40 || k === 1) return s;
  }
  return whole;
}
/**
 * A name as the film draws it: whole, but where the interviewer wrote one far too long (a sentence for a name), cut at the last word that fits in `max`
 * (and of the small words and marks it would end on), never mid-word and never with "…". A single word longer than `max` is kept whole.
 */
export function titleOf(s: string, max = TITLE_MAX): string {
  const t = s.trim().replace(/\s+/g, ' ');
  if (t.length <= max || !/\s/.test(t.slice(0, max + 1))) return t;
  const cut = t.slice(0, max + 1).replace(/\s+\S*$/, '');
  const neat = cut.replace(/(?:[\s,;:–—&/-]+|\s+(?:and|or|of|for|the|a|an|to|in|on|with|by|at))+$/i, '').trim();
  return neat || cut || t;
}

/** A record key for a Spec model name ("Appointment" → "appointment"): the Brief's record that compiles to it, else the name with its first letter small. */
export const recordKeyOf = (b: Pick<Brief, 'records'>, model: string) => b.records.find((r) => modelName(r.key) === model)?.key ?? model.charAt(0).toLowerCase() + model.slice(1);
/** A role named anywhere (a Brief key, a Spec name, `@owner`) as one name. */
const roleId = (r: string) => manifestRole(r.replace(/^@/, ''));
/** A state key compared across the Brief and its compiled workflow ("CHECKED_IN", "checkedIn" and "Checked in" are one). */
const stateId = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase().replace(/[^A-Z0-9]/g, '');

/* ---------- the parts ---------- */

/** The parts worked out from the records (a Brief with no `modules`): one per record with a lifecycle, with its parts; the rest as one. */
function derivedModules(b: Brief): FilmModule[] {
  const live = new Set(b.lifecycles.filter((l) => l.states.length >= 2).map((l) => l.record));
  const people = (r: BriefRecord) => !!r.profileOf && !live.has(r.key);
  let anchors = b.records.filter((r) => live.has(r.key));
  if (!anchors.length) anchors = b.records.filter((r) => !people(r)).slice(0, 5);
  // a record that is a part of an anchor (its parent relation points at it, or at a record that is a part of it, however deep and in whatever order the
  // Brief lists them) goes with that anchor
  const anchorOf = new Map(anchors.map((r) => [r.key, r.key]));
  for (let more = true; more;) {
    more = false;
    for (const r of b.records) {
      if (anchorOf.has(r.key) || people(r)) continue;
      const parent = r.fields.find((f) => f.relation?.parent && anchorOf.has(f.relation.to))?.relation?.to;
      if (parent) { anchorOf.set(r.key, anchorOf.get(parent)!); more = true; }
    }
  }
  const taken = new Set(anchorOf.keys());
  const children = new Map<string, string[]>();
  for (const r of b.records) { const a = anchorOf.get(r.key); if (a && a !== r.key) children.set(a, [...(children.get(a) ?? []), r.key]); }
  const out: FilmModule[] = anchors.map((r) => ({ key: r.key, label: plural(r.label), summary: r.description, records: [r.key, ...(children.get(r.key) ?? [])], things: [], roles: [], derived: true }));
  const rest = b.records.filter((r) => !taken.has(r.key) && !people(r));
  if (rest.length) out.push({ key: REST, label: '', summary: '', records: rest.map((r) => r.key), things: [], roles: [], derived: true });
  // at most six: what is past the fifth is told as one part
  if (out.length > MAX_MODULES) {
    const tail = out.splice(MAX_MODULES - 1);
    out.push({ key: REST, label: '', summary: '', records: tail.flatMap((m) => m.records), things: [], roles: [], derived: true });
  }
  const labelOf = (k: string) => b.records.find((r) => r.key === k)?.label ?? keyWords(k);
  for (const m of out) if (m.key === REST) m.label = namesOf(m.records.map((k) => plural(labelOf(k))));
  // who works in each: the people of its records' moves and actions, of the screens about them, and the records' owners (in the Brief's order of roles)
  const link = linker(briefThings(b));
  const named = new Map(b.screens.map((s) => [s.key, new Set(refsOf(link(s.purpose)))]));
  for (const m of out) {
    const recs = new Set(m.records), who = new Set<string>();
    for (const l of b.lifecycles) if (recs.has(l.record)) for (const mv of l.moves) mv.roles.forEach((r) => who.add(r));
    for (const a of b.actions) if ((a.record && recs.has(a.record)) || (a.creates && recs.has(a.creates.record))) a.roles.forEach((r) => who.add(r));
    for (const s of b.screens) if ([...recs].some((k) => s.key.toLowerCase().startsWith(k.toLowerCase()) || named.get(s.key)?.has(`rec:${k}`))) s.roles.forEach((r) => who.add(r));
    for (const r of b.records) if (recs.has(r.key) && r.ownedBy) who.add(r.ownedBy);
    m.roles = b.roles.map((r) => r.key).filter((k) => who.has(k));
  }
  return out;
}

/** The parts the Brief names (the first six, as written: the interviewer writes them before the roles and records they name). */
const writtenModules = (b: Brief): FilmModule[] =>
  b.modules.slice(0, MAX_MODULES).map((m) => ({ key: m.key, label: titleOf(m.label), summary: m.summary ?? '', records: [...m.records], things: [], roles: [...m.roles], derived: false }));

/* ---------- the film ---------- */

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
/**
 * A Brief as the film reads it: one stored before some of its parts existed (no `modules`, `actions`, `access` or demo people: a project interviewed
 * earlier, a run kept as it was) reads as having none of them.
 */
function readable(b: Brief): Brief {
  if (b.modules && b.actions && b.access && b.demo?.personas && b.context) return b;
  return {
    ...b, modules: b.modules ?? [], actions: b.actions ?? [], access: { ...accessSchema.parse({}), ...b.access }, context: { ...contextSchema.parse({}), ...b.context },
    demo: { ...b.demo, personas: b.demo?.personas ?? [] },
  };
}

function make(stored: Brief, spec: FilmSpec | null, name: string): Film {
  const b = readable(stored), ctx = b.context;
  const intro: FilmIntro = { name: titleOf(text(b.app.name) || name, NAME_MAX), idea: '', line: text(b.app.oneLiner), audience: text(b.app.audience), industry: text(ctx.industry), scale: text(ctx.scale), today: text(ctx.today), goals: text(ctx.goals) };
  const record = (k: string) => b.records.find((r) => r.key === k);
  const labelOf = (k: string) => record(k)?.label ?? keyWords(k);
  const modules = b.modules.length ? writtenModules(b) : derivedModules(b);

  // each record's part: the first that lists it; a record with a lifecycle that none lists goes with a record it is linked to, else to the first part
  const recordModule: Record<string, string> = {};
  for (const m of modules) for (const r of m.records) recordModule[r] ??= m.key;
  if (modules.length) {
    for (const l of b.lifecycles) {
      if (recordModule[l.record]) continue;
      const own = record(l.record)?.fields.flatMap((f) => (f.relation ? [f.relation.to] : [])) ?? [];
      const theirs = b.records.filter((r) => r.fields.some((f) => f.relation?.to === l.record)).map((r) => r.key);
      recordModule[l.record] = [...own, ...theirs].map((k) => recordModule[k]).find(Boolean) ?? modules[0].key;
    }
  }
  /** The part whose people do most of what `roles` names (compared as one name: `FRONT_DESK` is `frontDesk`); null when none shares any. */
  const byRoles = (roles: string[]) => {
    const want = new Set(roles.map(roleId));
    let best: string | null = null, most = 0;
    for (const m of modules) {
      const n = m.roles.filter((r) => want.has(roleId(r))).length;
      if (n > most) { best = m.key; most = n; }
    }
    return best;
  };

  // the workflows: each state machine in the part that keeps its record, told by its way through
  const flows: Record<string, FilmFlow> = {};
  for (const k of spec?.wfOrder ?? []) {
    const w = spec?.workflows[k], m = w ? machineOf(w) : null;
    if (!w || !m) continue;
    const rec = recordKeyOf(b, m.subject);
    let mod = recordModule[rec] ?? byRoles(m.transitions.flatMap((t) => t.roles)) ?? modules[0]?.key;
    if (!mod) {
      // a Brief that names no part at all (no records yet, a spec of its own): the workflow's record is one
      if (modules.length < MAX_MODULES) modules.push({ key: rec, label: plural(labelOf(rec)), summary: record(rec)?.description ?? '', records: [rec], things: [], roles: [], derived: true });
      mod = modules.find((x) => x.key === rec)?.key ?? modules[modules.length - 1].key;
      recordModule[rec] ??= mod;
    }
    const states = b.lifecycles.find((l) => l.record === rec)?.states ?? [];
    const said = (s: string) => states.find((x) => stateId(x.key) === stateId(s))?.label ?? human(s);
    const path = [m.initial, ...happyPath(m).map((t) => t.to)].map(said);
    const goes = `${cap(aOrAn(lc(labelOf(rec))))} goes`;
    flows[workflowKey(w)] = { module: mod, caption: `${goes}: ${path.join(' → ')}`, say: path.length > 1 ? `${path[0]} → ${path[path.length - 1]}` : path[0], goes, path };
  }

  const actions: FilmAction[] = b.actions.map((a) => {
    const rec = a.record ?? a.creates?.record ?? null;
    return { key: a.key, label: a.label, roles: [...a.roles], record: rec, module: (rec && recordModule[rec]) || byRoles(a.roles) || modules[modules.length - 1]?.key || '' };
  });

  for (const m of modules) m.things = m.records.map((k) => plural(labelOf(k)));

  // the people
  const access = b.access;
  const roleLabel = (k: string) => b.roles.find((r) => r.key === k)?.label ?? keyWords(k);
  const roles: FilmRole[] = b.roles.map((r) => {
    const gets: FilmGets | null = access.signIn === 'none' ? 'none' : access.signUp.find((s) => s.role === r.key)?.how ?? null;
    // (a role that invites its own kind: "Invited by another physio")
    const inviters = access.inviteBy.map((k) => (k === r.key ? `another ${lc(r.label)}` : `the ${lc(roleLabel(k))}`));
    const getsWords = gets === 'self' ? 'Signs up on their own'
      : gets === 'invite' ? (inviters.length ? `Invited by ${listOf(inviters, 'or')}` : 'Invited by an admin')
      : gets === 'created' ? 'Account made for them' : gets === 'none' ? 'No sign-in needed' : '';
    const screen = r.landsOn ? b.screens.find((s) => s.key === r.landsOn) : undefined;
    const does = [...new Set([
      ...b.lifecycles.flatMap((l) => l.moves.filter((mv) => mv.roles.includes(r.key)).map((mv) => mv.label)),
      ...b.actions.filter((a) => a.roles.includes(r.key)).map((a) => a.label),
    ])].slice(0, 4);
    const persona = b.demo.personas.find((p) => p.role === r.key);
    return {
      key: r.key, label: titleOf(r.label), description: r.description, staff: r.staff, gets, getsWords,
      landsOn: r.landsOn ?? null, landsOnTitle: r.landsOn ? screen?.title ?? keyWords(r.landsOn) : null,
      does, persona: persona ? { name: persona.name, story: persona.story } : null,
      modules: modules.filter((m) => m.roles.includes(r.key)).map((m) => m.key),
    };
  });

  return { intro, modules, roles, flows, actions, recordModule };
}

/** Kept per Brief, per set of the spec's workflows, per order of them and name: a canvas laid out again (or asked for its shape on every render) pays once. */
const kept = new WeakMap<Brief, WeakMap<object, Map<string, Film>>>();
const NO_FLOWS = {};

/** What the film reads of a spec: its workflows and their order (a caller that keeps the film once can key it on these alone). */
export type FilmSpec = Pick<SpecState, 'workflows' | 'wfOrder'>;

/**
 * The film of `b` (the spec its skeleton compiles to, or the plan's: its state machines; `name` the project's when the Brief has none yet). Every flow's
 * `module` is the key of one of `modules`. A missing Brief is the empty film with the project's name.
 */
export function filmOf(b: Brief | null | undefined, spec: FilmSpec | null | undefined, name = ''): Film {
  if (!b) return name ? { ...EMPTY_FILM, intro: { ...NO_INTRO, name } } : EMPTY_FILM;
  const flows = spec?.workflows ?? NO_FLOWS, key = `${name}\u0001${spec?.wfOrder.join(',') ?? ''}`;
  let byFlows = kept.get(b);
  if (!byFlows) kept.set(b, (byFlows = new WeakMap()));
  let byKey = byFlows.get(flows);
  if (!byKey) byFlows.set(flows, (byKey = new Map()));
  let film = byKey.get(key);
  if (!film) {
    if (byKey.size > 16) byKey.clear();
    film = make(b, spec ?? null, name);
    byKey.set(key, film);
  }
  return film;
}

/** The longest the person's idea is quoted on the app's card: a longer one is cut at a word, with an ellipsis (a quotation's own mark for words left out). */
const IDEA_MAX = 320;
/** The person's words as the app's card quotes them: on one line, at most `IDEA_MAX` long. */
export function ideaOf(s: string): string {
  const t = s.trim().replace(/\s+/g, ' ');
  if (t.length <= IDEA_MAX) return t;
  return `${t.slice(0, IDEA_MAX + 1).replace(/\s+\S*$/, '').replace(/[\s,;:.–—-]+$/, '')} …`;
}
const ideas = new WeakMap<Film, Map<string, Film>>();
/** The film with the person's own words for the app (`idea`, '' for none): kept per film and per idea, so a stage made again from the same pays once. */
export function withIdea(f: Film, idea: string | null | undefined): Film {
  const w = ideaOf(idea ?? '');
  if (f.intro.idea === w) return f;
  let byIdea = ideas.get(f);
  if (!byIdea) ideas.set(f, (byIdea = new Map()));
  let out = byIdea.get(w);
  if (!out) {
    if (byIdea.size > 8) byIdea.clear();
    byIdea.set(w, (out = { ...f, intro: { ...f.intro, idea: w } }));
  }
  return out;
}

/* ---------- what plays ---------- */

/** A line as it is told: trimmed, with no full stop (or other closing mark) at its end, so a line that only gained one does not play again. */
const told = (s: string) => s.trim().replace(/[\s.!?…,;:]+$/u, '');
/**
 * What makes the app's scene play again: any of its words, as told; not the person's idea (it is theirs, given beside the Brief: a page that reads it a moment
 * later draws it without playing).
 */
export const introSig = (i: FilmIntro) => JSON.stringify([i.name, i.line, i.audience, i.industry, i.scale, i.today, i.goals].map(told));
/**
 * What makes a part's card play again (what it keeps in words, `things`, follows its records silently; so do the people of a part worked out from the
 * records, who are found in what is written after them, its moves, its actions and its screens: a Brief's last screens never play its parts again).
 */
export const moduleSig = (m: FilmModule) => JSON.stringify([m.label, m.summary, m.records, m.derived ? [] : m.roles]);
/** What makes a person's card play again (what they do, the title of the page they start on and their demo person follow silently). */
export const roleSig = (r: FilmRole) => JSON.stringify([r.label, r.description, r.staff, r.gets, r.landsOn]);

/** The app's chips by their place (audience 0, industry 1, scale 2: `intro:chip:<i>` keeps its number when another arrives), the ones it has. */
export function introChips(i: FilmIntro): { i: number; field: 'audience' | 'industry' | 'scale'; text: string }[] {
  return (['audience', 'industry', 'scale'] as const).flatMap((field, n) => (i[field] ? [{ i: n, field, text: i[field] }] : []));
}
/* ---------- the cards' words (theater/film-nodes.tsx draws them, theater/film-world.ts sizes the cards for them) ---------- */

/** The app's story's two titles: how the work is done today, and with the app. */
export const STORY = { today: 'Today', goals: (name: string) => `With ${name || 'the app'}` };
/** A person's kind in a word: on the team, or a customer. */
export const roleKind = (r: Pick<FilmRole, 'staff'>) => (r.staff ? 'Staff' : 'Customer');
/** The rows of a person's card, in the order it shows them, each a small label over its words: how they get in, the page they open on, what they can do (chips). */
export type RoleFact = { kind: 'gets' | 'opens' | 'can'; label: string; text: string; items: string[] };
export const ROLE_FACTS = { gets: 'Gets in', opens: 'Opens on', can: 'Can' } as const;
/** A person's facts, in the order their card shows them: how they get in, the page they open on, what they can do (up to four). */
export function roleFacts(r: FilmRole): RoleFact[] {
  return [
    ...(r.gets && r.getsWords ? [{ kind: 'gets' as const, label: ROLE_FACTS.gets, text: r.getsWords, items: [] }] : []),
    ...(r.landsOnTitle ? [{ kind: 'opens' as const, label: ROLE_FACTS.opens, text: r.landsOnTitle, items: [] }] : []),
    ...(r.does.length ? [{ kind: 'can' as const, label: ROLE_FACTS.can, text: r.does.join(', '), items: r.does.slice(0, 4) }] : []),
  ];
}

/**
 * The app's scene tells no story (2026-11-25, Ahsan: no "Today → With <name>" cards): the Brief keeps `today` and `goals`, the card shows what Studio
 * understood and its facts instead. Kept as a function so the layout, the reveal and the hold all agree in one place.
 */
export const hasStory = (_i: FilmIntro) => false;
/**
 * Studio has written a line of its own for the app: one that is not the person's idea again (as told, whatever its case). Until then the card quotes the
 * idea alone; then the idea is a small quote over what Studio understood. With no idea, any line is Studio's.
 */
export const understood = (i: Pick<FilmIntro, 'idea' | 'line'>) => !!i.line && (!i.idea || told(i.line).toLowerCase() !== told(i.idea).toLowerCase());
/**
 * The parts of the app's scene it has, by the keys they are revealed by (in the order they come in): its name, the person's idea, Studio's line (once it is
 * its own), each chip, its story.
 */
export const introParts = (i: FilmIntro): string[] => [
  ...(i.name ? ['intro:name'] : []), ...(i.idea ? ['intro:idea'] : []), ...(understood(i) ? ['intro:line'] : []), ...introChips(i).map((c) => `intro:chip:${c.i}`), ...(hasStory(i) ? ['intro:story'] : []),
];

/** Words at most `SAY_MAX` long, else the short ones. */
const fit = (s: string, short: string) => (s.length <= SAY_MAX ? s : short);
/** What the film counts, one and more: a module, a kind of person, a one-step action. */
const KINDS = { module: ['module', 'modules'], role: ['kind of person', 'kinds of people'], action: ['action', 'actions'] } as const;
/** What the character says as a scene plays (at most 40 characters, else a count; nothing for a scene with nothing in it). */
export const says = {
  intro: (f: Film) => fit(`Meet ${f.intro.name || 'your app'}`, 'Meet your app'),
  modules: (ms: FilmModule[]) => (!ms.length ? '' : ms.length === 1 ? fit(`One module: ${ms[0].label}`, 'One module') : fit(`${ms.length} modules: ${ms.map((m) => m.label).join(', ')}`, `${ms.length} modules`)),
  roles: (rs: FilmRole[]) => (!rs.length ? '' : fit(rs.map((r) => r.label).join(', '), rs.length === 1 ? 'One kind of person' : `${rs.length} kinds of people`)),
  changed: 'Changed here',
  /** What came into a scene drawn before: its names ("New: Reception"), else how many of what ("A new part", "2 new kinds of people"). */
  added: (labels: string[], kind: keyof typeof KINDS) => fit(`New: ${labels.join(', ')}`, labels.length === 1 ? `A new ${KINDS[kind][0]}` : `${labels.length} new ${KINDS[kind][1]}`),
};
