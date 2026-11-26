/**
 * The interview's film of an app (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5, contract C7): what the Brief view's canvas
 * plays while Studio writes the Brief, in words anyone reads. Three scenes: the app (`intro`: its name, the person's own words for it, its one line as Studio understood them, who it is for, how it is done today
 * and what it changes), the people who use it (`roles`: on the team or from outside, how they get in, where they start, what they do), then the modules
 * for the app (`modules`, drawn in the `workflows` region): each a card that opens to show the workflows inside it (`flows`: each state machine with one
 * plain line and its way through) and its one-step actions (`actions`). The data model, the look, the demo rows and the site map are made in the
 * background meanwhile and never drawn here, but for the look's brand: once the look is made, the app's scene wears it (`brand`: its mark, its tagline, its
 * design idea; its colours and faces from the canvas), so every app's film looks like the app (2026-11-26, Ahsan, overturning "the film stays in Studio's
 * colours").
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

/** A shape of the app's signature mark, as its look draws it (tools/modctl/src/app/views/widgets.ts `drawing`): plain SVG shapes in the app's colours by name. */
export type MarkShape = { kind: (typeof MARK_KINDS)[number] } & Record<string, unknown>;
/** The shapes a mark is drawn with (`drawing`'s kinds). */
export const MARK_KINDS = ['rect', 'circle', 'ellipse', 'line', 'path', 'polyline', 'polygon', 'text'] as const;
/** A signature mark: its coordinates and its shapes, back to front. */
export type FilmMark = { viewBox: string; shapes: MarkShape[] };
/**
 * The app's brand, from its look (made by the LOOK job, usually a minute or so after the plan is written: none before it, none while another look is made,
 * none for a look made for an earlier version of the Brief): its tagline, its icon (a lucide name, PascalCase as the look writes it), its signature mark (the
 * look's first drawing that is about square: the one a page head carries), another square drawing for the design idea's line when it has one (`second`),
 * and its design idea (`idea`, and its head `concept`: what the card says, "A walk is one continuous lead"). The look's colours and faces are the canvas's
 * (theater/canvas.tsx `--app-*`).
 */
export type FilmBrand = { tagline: string; icon: string; mark: FilmMark | null; second: FilmMark | null; idea: string; concept: string };
/** How big the app is so far, as its Brief says: its modules, its kinds of people, its workflows, its pages. */
export type FilmStats = { modules: number; roles: number; workflows: number; pages: number };
/**
 * The app: its name, the person's own words for it (`idea`: what they typed to start the project, given by the Brief view, never the Brief's), its one line
 * (Studio's: the person's words until Studio has read them, `understood`), who it is for, its trade and size, how the work is done today and what success
 * looks like; its brand once its look is made (`brand`), whether Studio is making its look now (`designing`: a LOOK job runs, given by the Brief view, never
 * the Brief's), and how big it is so far (`stats`).
 */
export type FilmIntro = {
  name: string; idea: string; line: string; audience: string; industry: string; scale: string; today: string; goals: string;
  brand: FilmBrand | null; designing: boolean; stats: FilmStats;
};
/**
 * A part of the app: `records` what it keeps (Brief record keys), `things` the same in words ("Appointments"), `roles` the people who work in it (Brief role
 * keys, as written: a role the Brief does not name yet is drawn grey), `derived` worked out from the records (the Brief has no `modules`).
 */
export type FilmModule = { key: string; label: string; summary: string; records: string[]; things: string[]; roles: string[]; derived: boolean };
/** How a person gets in: signs up, is invited, has an account made for them, or the app opens with no sign-in at all. */
export type FilmGets = 'self' | 'invite' | 'created' | 'none';
/** What a person's sign-in asks of them besides their password: a code from an authenticator app (`twoStep`), their email confirmed first (`email`). */
export type FilmBadge = 'twoStep' | 'email';
/** A kind of page, as the Brief writes its screens. */
export type FilmPageKind = Brief['screens'][number]['kind'];
/**
 * A kind of person: `staff` on the team (else a customer), how they get in (`gets`, and in words `getsWords`: "Signs up on their own", "Invited by the
 * manager", "Account made for them", "No sign-in needed", or '' when the Brief does not say) and what their sign-in asks besides (`badges`), the page they
 * start on (`landsOn`, its title `landsOnTitle`, its kind `landsOnKind`) and how many pages they use (`pages`), everything they do (`does`: the moves they
 * make and their one-step actions, each once), the parts they work in (`modules`, and `works`: each with its number in the film's order, as Step 3 numbers
 * its cards), the reports they read (`reports`), and the demo person the Brief has for them (`persona`: the card says "e.g. Maya Thompson").
 */
export type FilmRole = {
  key: string; label: string; description: string; staff: boolean;
  gets: FilmGets | null; getsWords: string; badges: FilmBadge[];
  landsOn: string | null; landsOnTitle: string | null; landsOnKind: FilmPageKind | null; pages: number;
  does: string[]; persona: { name: string; story: string } | null; modules: string[];
  works: { key: string; n: number; label: string }[]; reports: number;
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

const NO_STATS: FilmStats = { modules: 0, roles: 0, workflows: 0, pages: 0 };
const NO_INTRO: FilmIntro = { name: '', idea: '', line: '', audience: '', industry: '', scale: '', today: '', goals: '', brand: null, designing: false, stats: NO_STATS };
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
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/**
 * A drawing of the look as a mark (null for one that is not one): its viewBox and its shapes, the kinds a drawing has, about as tall as it is wide (a stamp, a
 * tag, a seal: not a rule or a route line drawn long), which reads as the app's mark on a tile.
 */
function markOf(sig: unknown): FilmMark | null {
  const d = isObj(sig) && isObj(sig.drawing) ? sig.drawing : null;
  if (!d || typeof d.viewBox !== 'string' || !Array.isArray(d.shapes)) return null;
  const [, , w, h] = d.viewBox.trim().split(/[\s,]+/).map(Number);
  if (!(w > 0 && h > 0) || w / h > 1.5 || h / w > 1.5) return null;
  const shapes = d.shapes.filter((x): x is MarkShape => isObj(x) && (MARK_KINDS as readonly unknown[]).includes(x.kind));
  return shapes.length ? { viewBox: d.viewBox.trim(), shapes } : null;
}
/**
 * A design idea's head: what it is before it says how ("A walk is one continuous lead: a looping leash line from…" → "A walk is one continuous lead"), else
 * its first sentence; at most 90 characters, cut at a word.
 */
export function conceptOf(idea: string): string {
  const t = idea.trim().replace(/\s+/g, ' ');
  const head = t.split(/:\s/)[0] ?? t, first = (head.length < t.length ? head : t.split(/(?<=[.!?])\s/)[0] ?? t).replace(/[\s.;,–—-]+$/u, '');
  return titleOf(first.length >= 8 ? first : t, 90);
}
/** The app's brand from its look (none without one): its tagline, its icon, its mark (the first square drawing), another for its idea's line, its design idea. */
function brandOf(b: Brief): FilmBrand | null {
  const look = b.look;
  if (!look) return null;
  const brand = isObj(look.brand) ? look.brand : {}, art = isObj(look.art) ? look.art : {};
  const sig = Array.isArray(art.signature) ? art.signature : [];
  const marks = sig.map(markOf), at = marks.findIndex(Boolean);
  // (the idea's line: another square drawing of the look, else the mark again: a long rule drawn on a small tile is a speck)
  const second = marks.find((m, i) => m && i !== at) ?? null;
  const idea = text(art.idea);
  return { tagline: text(brand.tagline), icon: text(brand.logoIcon), mark: at >= 0 ? marks[at] : null, second, idea, concept: idea ? conceptOf(idea) : '' };
}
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
    // (what their sign-in asks besides: a code where the Brief requires one for them, their email confirmed where they sign up on their own)
    const badges: FilmBadge[] = gets === 'none' || !gets ? [] : [
      ...(access.twoFactor !== 'off' && access.requireFor.includes(r.key) ? ['twoStep' as const] : []),
      ...(access.verifyEmail && gets === 'self' ? ['email' as const] : []),
    ];
    const screen = r.landsOn ? b.screens.find((s) => s.key === r.landsOn) : undefined;
    const does = [...new Set([
      ...b.lifecycles.flatMap((l) => l.moves.filter((mv) => mv.roles.includes(r.key)).map((mv) => mv.label)),
      ...b.actions.filter((a) => a.roles.includes(r.key)).map((a) => a.label),
    ])];
    const persona = b.demo.personas.find((p) => p.role === r.key);
    const works = modules.flatMap((m, i) => (m.roles.includes(r.key) ? [{ key: m.key, n: i + 1, label: m.label }] : []));
    return {
      key: r.key, label: titleOf(r.label), description: r.description, staff: r.staff, gets, getsWords, badges,
      landsOn: r.landsOn ?? null, landsOnTitle: r.landsOn ? screen?.title ?? keyWords(r.landsOn) : null, landsOnKind: screen?.kind ?? null,
      // (the pages they use: the screens that are theirs, and the one they start on)
      pages: new Set([...b.screens.filter((s) => s.roles.includes(r.key)).map((s) => s.key), ...(screen ? [screen.key] : [])]).size,
      does, persona: persona ? { name: persona.name, story: persona.story } : null,
      modules: works.map((m) => m.key), works, reports: (b.reports ?? []).filter((x) => x.roles.includes(r.key)).length,
    };
  });

  // the app, with its brand once its look is made, and how big it is so far
  const intro: FilmIntro = {
    name: titleOf(text(b.app.name) || name, NAME_MAX), idea: '', line: text(b.app.oneLiner), audience: text(b.app.audience), industry: text(ctx.industry), scale: text(ctx.scale), today: text(ctx.today), goals: text(ctx.goals),
    brand: brandOf(b), designing: false, stats: { modules: modules.length, roles: roles.length, workflows: Object.keys(flows).length, pages: b.screens.length },
  };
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

const designs = new WeakMap<Film, Film>();
/** The film with Studio making its look now (`on`: its band says so until the look lands, theater/film-nodes.tsx), kept per film. */
export function withDesigning(f: Film, on: boolean): Film {
  if (f.intro.designing === on) return f;
  let out = designs.get(f);
  if (!out) designs.set(f, (out = { ...f, intro: { ...f.intro, designing: on } }));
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
/** What makes a person's card play again (what they do, the page they start on's title, their pages, their badges, the parts they work in and their demo person follow silently). */
export const roleSig = (r: FilmRole) => JSON.stringify([r.label, r.description, r.staff, r.gets, r.landsOn]);

/** The app's chips by their place (audience 0, industry 1, scale 2: `intro:chip:<i>` keeps its number when another arrives), the ones it has. */
export function introChips(i: FilmIntro): { i: number; field: 'audience' | 'industry' | 'scale'; text: string }[] {
  return (['audience', 'industry', 'scale'] as const).flatMap((field, n) => (i[field] ? [{ i: n, field, text: i[field] }] : []));
}
/** What the app's "At a glance" counts, in its order: its modules, its kinds of people, its workflows, its pages (each with its word for one and for more). */
const GLANCE = [['modules', 'module', 'modules'], ['roles', 'kind of person', 'kinds of people'], ['workflows', 'workflow', 'workflows'], ['pages', 'page', 'pages']] as const;
/** The app at a glance, as far as its Brief says: each count it has (none at nought: the strip grows as the Brief does), with its words. */
export function glanceOf(i: FilmIntro): { key: keyof FilmStats; n: number; label: string }[] {
  return GLANCE.flatMap(([key, one, many]) => (i.stats[key] > 0 ? [{ key, n: i.stats[key], label: i.stats[key] === 1 ? one : many }] : []));
}
/* ---------- the cards' words (theater/film-nodes.tsx draws them, theater/film-world.ts sizes the cards for them) ---------- */

/** The app's story's two titles: how the work is done today, and with the app. */
export const STORY = { today: 'Today', goals: (name: string) => `With ${name || 'the app'}` };
/** A person's kind in a word: on the team, or a customer. */
export const roleKind = (r: Pick<FilmRole, 'staff'>) => (r.staff ? 'Team' : 'Customer');
/**
 * The rows of a person's card, in the order it shows them, each a small label over its words: how they get in (and what their sign-in asks besides, `items`),
 * the page they start on (and how many more pages they use, `more`), the modules they work in (chips numbered as Step 3 numbers the modules' cards), what they
 * can do (chips: up to `CAN_MAX`, the rest counted in `more`, never dropped unsaid).
 */
export type RoleFact = { kind: 'gets' | 'starts' | 'works' | 'can'; label: string; text: string; items: string[]; more: number };
export const ROLE_FACTS = { gets: 'Gets in', starts: 'Starts on', works: 'Works in', can: 'Can' } as const;
/** The most of what a person can do their card shows as chips: the rest is one chip that counts them ("+3 more"; five are shown as five). */
export const CAN_MAX = 4;
/** What a person's sign-in asks of them besides their password, in words. */
export const BADGE_WORDS: Record<FilmBadge, string> = { twoStep: 'Two-step sign-in', email: 'Confirms their email' };
/** The rest of a row of chips counted, and the pages a person uses besides the one they start on. */
export const moreOf = (n: number) => `+${n} more`;
export const morePages = (n: number) => `${moreOf(n)} ${n === 1 ? 'page' : 'pages'}`;
/** A module a person works in, as its chip says it: its number as Step 3 numbers it, and its name. */
export const workNumber = (n: number) => String(n).padStart(2, '0');
/** A person's facts, in the order their card shows them. */
export function roleFacts(r: FilmRole): RoleFact[] {
  const can = r.does.length > CAN_MAX + 1 ? r.does.slice(0, CAN_MAX) : r.does;
  return [
    ...(r.gets && r.getsWords ? [{ kind: 'gets' as const, label: ROLE_FACTS.gets, text: r.getsWords, items: r.badges.map((x) => BADGE_WORDS[x]), more: 0 }] : []),
    ...(r.landsOnTitle ? [{ kind: 'starts' as const, label: ROLE_FACTS.starts, text: r.landsOnTitle, items: [], more: Math.max(0, r.pages - 1) }] : []),
    ...(r.works.length ? [{ kind: 'works' as const, label: ROLE_FACTS.works, text: r.works.map((w) => w.label).join(', '), items: r.works.map((w) => `${workNumber(w.n)} ${w.label}`), more: 0 }] : []),
    ...(r.does.length ? [{ kind: 'can' as const, label: ROLE_FACTS.can, text: r.does.join(', '), items: can, more: r.does.length - can.length }] : []),
  ];
}
/** A person's card's foot: how many pages they use, things they can do and reports they read, each with its word for one and for more. */
export const ROLE_STATS = [['pages', 'page', 'pages'], ['does', 'action', 'actions'], ['reports', 'report', 'reports']] as const;
export type RoleStat = (typeof ROLE_STATS)[number][0];
export const roleStat = (r: FilmRole, k: RoleStat) => (k === 'pages' ? r.pages : k === 'does' ? r.does.length : r.reports);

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
 * The parts of the app's scene it has, by the keys they are revealed by (in the order they come in): its name (on its brand band, in the app's own colours
 * once its look is made), its brand (the mark, the tagline and the swatches, once the look is made), the person's idea, Studio's line (once it is its own),
 * each chip, the app at a glance (once it counts anything), its design idea (with its look), its story. The brand, the glance and the design idea are not
 * in `introSig`: a look that lands, or a count that grows, is drawn in place (the band washes into the app's colours there, theater/film-nodes.tsx).
 */
export const introParts = (i: FilmIntro): string[] => [
  ...(i.name ? ['intro:name'] : []), ...(i.name && i.brand ? ['intro:brand'] : []), ...(i.idea ? ['intro:idea'] : []), ...(understood(i) ? ['intro:line'] : []),
  ...introChips(i).map((c) => `intro:chip:${c.i}`), ...(glanceOf(i).length ? ['intro:stats'] : []), ...(i.brand?.concept ? ['intro:design'] : []), ...(hasStory(i) ? ['intro:story'] : []),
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
