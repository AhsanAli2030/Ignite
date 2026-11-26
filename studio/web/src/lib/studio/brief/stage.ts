/**
 * The Brief view's canvas: what it draws of a Brief, and how each change to it is played. For an app it plays the interview's film
 * (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5, overturning one-canvas design §3.7, §3.10 and §3.11).
 *
 * - `stageOf`: what the canvas draws of a Brief as it is: the film (`FILM`, ./film.ts): the app, its people, then the modules for the app (a card each, its
 *   workflows and its one-step actions inside), each workflow drawn from what the skeleton compiles to (the Brief's own records and lifecycles while it
 *   has no skeleton, or one that does not compile). The data model, the look, the demo rows and the site map are still compiled and made in the
 *   background (the skeleton, the LOOK job), never drawn here: Approve performs them (the Build view). Only the look's brand is worn, by the app's scene,
 *   once it is made (its band washing into the app's colours in place: the look is not in `introSig`, so its landing plays nothing).
 * - `actsOf`: a change from what was played to what is now, as a performance in the film's order. The first write (nothing of the modules, the people, the
 *   workflows or the tables drawn before, or the app's scene gaining words) is one act: the app (its name, then the person's idea, then Studio's line streaming in under it, its chips, its
 *   story), the people's cards one after another, then module by module its card coming in folded (its head), held a moment, then opening, its workflows
 *   drawn inside it state by state and a token walking each, then its one-step actions, the camera on each in turn; what the character goes to and says
 *   as each plays are its cues (`Cue`). A later change plays a scene at a time, in the film's order: the app, the people, the modules (only those that
 *   changed), each workflow, each card's one-step actions; the tables, the site map and the look only where a stage draws them (the Build view's changes to
 *   the plan). What only says a piece again in other words (a page's title, a record's label, a move's line, a workflow's own name) is drawn without
 *   playing: what plays is film.ts's signatures, and a workflow's states and moves (`playOf`).
 * - `filmless` and `ideaOnly`: the film with nothing of it drawn, and a stage that is only its idea (a new project's name and line: its app plays at once).
 * - The maps between the brief's mentions and the canvas's pieces (`piecesOfRef`, `toldBy`), and the open questions' notes (`notesOf`), on the film's cards.
 * Pure: no React, no DOM.
 */
import { askLabel, deriveContract, kebab, machineOf, manifestRole, modelName, workflowKey, type AskedQuestion, type Brief, type RawWorkflow } from 'studio-shared';
import type { CameraAim } from '@/components/studio/theater/canvas';
import { briefPages } from '@/components/studio/theater/pages';
import { erdDoc } from '@/components/studio/spec/erd-model';
import { happyPath, machineMoves } from '@/components/studio/spec/workflow-model';
import type { Job } from '@/lib/mock/studio/schemas';
import { emptySpec, type SpecState } from '../spec-state';
import { DESIGN_SAID, SCENES, laneItems } from '../theater/film-world';
import { lookStateOf } from '../brief-prep';
import { briefShown, briefSpec } from '../theater/from-brief';
import type { SiteScene } from '../theater/site-film-world';
import type { RegionKey } from '../theater/types';
import { moveKey, worldShape, type WorldInput } from '../theater/world';
import { EMPTY_FILM, FILM_SCENES, STORY, filmOf, glanceOf, introChips, introParts, introSig, moduleSig, morePages, recordKeyOf, roleFacts, roleKind, roleSig, says, withDesigning, withIdea, type Film, type FilmIntro, type FilmModule, type FilmRole, type FilmScene } from './film';
import { briefThings, linker, refsOf } from './sentences';

/** What the canvas is given (its input, less the detail). */
export type Stage = Omit<WorldInput, 'detail'>;

/* ---------- what the canvas draws of a Brief ---------- */

/** The Brief's own records and lifecycles as a data model and workflows (`deriveContract`): what is drawn while it has no skeleton that compiles. */
function ownSpec(b: Brief): SpecState {
  const c = deriveContract(b);
  const s = emptySpec();
  s.roles = c.roles;
  for (const e of c.entities) { s.entities[e.model] = e; s.order.push(e.model); }
  for (const w of c.machines) {
    const rec = b.records.find((r) => modelName(r.key) === w.subject);
    const k = workflowKey(w);
    s.workflows[k] = { ...w, label: `${rec?.label ?? w.subject} lifecycle` };
    s.wfOrder.push(k);
  }
  s.live = false;
  return s;
}

/** What the canvas draws of an app's Brief: the interview's film, its two scenes (the app, its people) and its modules (a card each, its workflows inside). */
export const FILM: RegionKey[] = [...FILM_SCENES];

/**
 * What the canvas draws of `b` (`jobs`: the project's): the film, before Approve and after it. Its workflows are the world the Build view starts from at Approve
 * (lib/studio/theater/from-brief.ts, so both views lay out the same world), the Brief's own records and lifecycles without a skeleton that compiles. Nothing
 * wears a look, or shows demo rows, made for another version of the Brief (`briefShown`); the film shows no demo rows, and the look only as the app's brand
 * on its first scene (its band in the app's colours and faces, theater/film-nodes.tsx: 2026-11-26, each app's film looks like the app).
 * `idea`: the person's own words for the app (the conversation's first), quoted on the app's card until Studio's line is its own, then small over it.
 */
export function stageOf(b: Brief, jobs: Job[] | undefined, idea?: string | null): Stage {
  const spec = briefSpec(b, jobs) ?? ownSpec(b), brief = briefShown(b, jobs), name = b.app.name || 'Your app';
  // (Studio making the look now: the app's band says so until it lands)
  const designing = !brief.look && lookStateOf(b, jobs).kind === 'preparing';
  return { spec, brief, drafted: null, built: [], name, sample: null, regions: FILM, film: withDesigning(withIdea(filmOf(brief, spec, name), idea), designing) };
}

/* ---------- the film's pace ---------- */

/**
 * How fast the film plays, in one place (ms), brisk: a scene is read as it plays and the next follows (the pace it had before it was slowed down, kept): a line streaming in a word after another
 * (`word`), the app's chips popping in one after another (`chip`), a person's facts rising in turn (`fact`), the people's cards (`role`) and the modules'
 * (`card`, in a later change) one after another, a workflow's states drawn one by one (`state`), a module's card held folded before it opens (`folded`,
 * then `open`), the camera's flights (`fly`: the least and the most, longer for farther), and a scene held once its last piece is in, to be read: about
 * `perWord` a word it shows, never less than `holdMin` nor more than `holdMax`. The canvas's CSS staggers read the same numbers
 * (`paceVars`, set on the canvas: `--pace-word`, `--pace-chip`, `--pace-fact`).
 */
export const PACE = {
  word: 35, chip: 110, fact: 110, role: 600, card: 550, state: 260, folded: 1200, open: 500,
  fly: [700, 1800] as const,
  perWord: 60, holdMin: 1200, holdMax: 6000,
} as const;
/** The film's staggers as CSS variables (theater/film-nodes.tsx reads them in its delays). */
export const paceVars = { '--pace-word': `${PACE.word}ms`, '--pace-chip': `${PACE.chip}ms`, '--pace-fact': `${PACE.fact}ms` } as Record<string, string>;

/* ---------- the pieces of a stage, by section ---------- */

const json = (x: unknown) => JSON.stringify(x) ?? '';
/** Whether a stage draws a region (every one, when it does not say: the Build view's world). */
const draws = (s: Stage, k: RegionKey) => !s.regions || s.regions.includes(k);
/** The film a stage draws: its own (a change staged a scene at a time, the Build view's computed once), else its Brief's; none without a Brief. */
export const filmIn = (s: Stage): Film | null => (s.brief ? s.film ?? filmOf(s.brief, s.spec, s.name) : null);
/** Whether the stage's workflows are drawn in the parts' lanes (world.ts, theater/film-world.ts `laneBox`): it draws a scene of the film, which has a part to put them in. */
const laned = (s: Stage, f: Film | null): f is Film => !!f && !!s.brief && SCENES.some((k) => draws(s, k)) && f.modules.length > 0;
/** The workflows that are not state machines (sign-ups, procedures): the lanes' one-step actions, or the list beside the workflows. */
const othersOf = (s: Stage) => s.spec.wfOrder.map((k) => s.spec.workflows[k]).filter((w): w is RawWorkflow => !!w && w.kind !== 'stateMachine');

/**
 * Each piece a stage draws, by section, with what it shows (a change to that is a change to play), only for the regions it draws: the app (`intro`: what plays
 * of it, '' when not drawn), the parts and the people (film.ts's signatures, by key), every workflow (`flows`: as the spec has it, so the Build view, which plays
 * a change to the plan's workflows, sees any), each lane's one-step actions (`lists`, by their key: `flows:<part>`, or `flows:other` beside the workflows of a
 * world with no film), the tables and the site map's pages.
 */
export function sectionsOf(s: Stage) {
  const f = filmIn(s);
  const intro = f && draws(s, 'intro') && f.intro.name ? introSig(f.intro) : '';
  // (the modules are drawn as cards in the workflows' region, the film's third scene)
  const modules = new Map(f && draws(s, 'workflows') && laned(s, f) ? f.modules.map((m) => [m.key, moduleSig(m)] as const) : []);
  const roles = new Map(f && draws(s, 'roles') ? f.roles.map((r) => [r.key, roleSig(r)] as const) : []);
  const wf = draws(s, 'workflows');
  const flows = new Map(wf ? s.spec.wfOrder.filter((k) => s.spec.workflows[k]).map((k) => [k, json(s.spec.workflows[k])] as const) : []);
  const lists = new Map<string, string>();
  if (wf) {
    const others = othersOf(s);
    if (laned(s, f)) for (const [m, items] of laneItems(f, s.brief!, others)) lists.set(`flows:${m}`, json(items));
    else if (others.length) lists.set('flows:other', json(others));
  }
  const tables = new Map(draws(s, 'data') ? s.spec.order.filter((m) => s.spec.entities[m]).map((m) => [m, json(s.spec.entities[m].fields)] as const) : []);
  const pages = new Map(draws(s, 'pages') && s.brief?.screens.length ? briefPages(s.brief).pages.map((p) => [p.id, json([p.title, p.surface, p.roles])] as const) : []);
  return { intro, modules, roles, flows, lists, tables, pages };
}
type Sections = ReturnType<typeof sectionsOf>;
/** None of the app's parts, people, workflows (or one-step actions) or tables drawn: what a first write starts from. */
const nothing = (x: Sections) => !x.modules.size && !x.roles.size && !x.flows.size && !x.lists.size && !x.tables.size;
/** Nothing drawn but, at most, the app: no part, no person, no workflow, no one-step action, no table, no page. */
const bare = (x: Sections) => nothing(x) && !x.pages.size;
/** The stage draws nothing yet: not even the app. */
export const blank = (s: Stage) => { const x = sectionsOf(s); return !x.intro && bare(x); };
/** The stage is only its idea: the app (a new project's name and line), nothing else yet. Its scene plays at once, from `filmless`. */
export const ideaOnly = (s: Stage) => { const x = sectionsOf(s); return !!x.intro && bare(x); };
const sameMap = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
/**
 * From `prev` to `next` only the app's scene changed (its line, a chip, its story: a patch of the first read): it plays as soon as it lands, never waiting for
 * the rest of the Brief to be written (what comes after it, the people and the modules, still waits its turn behind it).
 */
export function introOnly(prev: Stage, next: Stage): boolean {
  const a = sectionsOf(prev), b = sectionsOf(next);
  return a.intro !== b.intro && !!b.intro && sameMap(a.modules, b.modules) && sameMap(a.roles, b.roles) && sameMap(a.flows, b.flows) && sameMap(a.lists, b.lists)
    && sameMap(a.tables, b.tables) && sameMap(a.pages, b.pages);
}
/** The same stage with nothing of the film drawn (no app, no part, no person, no workflow): what a film played from the start starts from. */
export const filmless = (s: Stage): Stage => ({ ...s, film: EMPTY_FILM, spec: { ...s.spec, workflows: {}, wfOrder: [] } });

/** A state machine's pieces in the order they are drawn: its card, its states along the way through then the rest, its moves, and its way through (for the token). */
export function machinePieces(w: RawWorkflow) {
  const m = machineOf(w);
  if (!m) return null;
  const k = workflowKey(w);
  const along = [m.initial, ...happyPath(m).map((t) => t.to)];
  const states = [...new Set([...along, ...m.states])].filter((x) => m.states.includes(x));
  const moves = machineMoves(m).map((mv) => ({ key: moveKey(k, mv.from, mv.t.to, mv.t.action), from: mv.from, to: mv.t.to, sig: json([mv.t.label, mv.t.roles]) }));
  return { key: k, states, moves, path: along, size: m.states.length + moves.length };
}
/** A stage's state machines, the biggest first (as the world lays them out side by side, and the director plays them). */
const machinesOf = (s: Stage) => s.spec.wfOrder.map((k) => s.spec.workflows[k]).filter((w): w is RawWorkflow => !!w && !!machinePieces(w)).sort((a, b) => machinePieces(b)!.size - machinePieces(a)!.size);

/**
 * What makes a workflow play again: a state machine's states, its ends, its moves (from where to where, what they are called, who makes them: one name for
 * a role however it is written) and its part; another kind, all of it. A workflow written again with only its own words changed (its name, its line: the
 * Brief's records compiled with its skeleton) is drawn as it is, without playing.
 */
function playOf(s: Stage, f: Film | null, k: string): string {
  const w = s.spec.workflows[k], m = w ? machineOf(w) : null;
  if (!m) return json(w ?? null);
  const role = (r: string) => manifestRole(r.replace(/^@/, ''));
  return json([m.states, m.final, m.transitions.map((t) => [t.from, t.to, t.action, t.label, t.roles.map(role)]), f?.flows[k]?.module ?? '']);
}

type Lane = { key: string; label: string; machines: RawWorkflow[]; list: boolean };
/**
 * The modules' cards a stage draws, in the film's order of parts, as world.ts lays them out (theater/film-world.ts `laneBox`): each part's state machines
 * (the biggest first: a workflow the film does not know yet goes to its record's part, else the first) and whether it has one-step actions. Every part has
 * its card.
 */
function lanesOf(s: Stage, f: Film, lists: Map<string, string>): Lane[] {
  const known = new Set(f.modules.map((m) => m.key)), first = f.modules[0].key;
  const partOf = (w: RawWorkflow) => {
    const told = f.flows[workflowKey(w)]?.module, own = f.recordModule[recordKeyOf(s.brief!, machineOf(w)!.subject)];
    return told && known.has(told) ? told : own && known.has(own) ? own : first;
  };
  const machines = machinesOf(s);
  return f.modules.map((m) => ({ key: m.key, label: m.label, machines: machines.filter((w) => partOf(w) === m.key), list: lists.has(`flows:${m.key}`) }));
}

/** The data model's pieces: its own tables (as the canvas keys them), whether the sign-in tables are drawn, and the links between them. */
function dataPieces(spec: SpecState) {
  const doc = erdDoc({ ...spec, live: false }, { showBase: true });
  return {
    tables: doc.tables.filter((t) => t.table.layer !== 'base').map((t) => t.table.id),
    base: doc.tables.some((t) => t.table.layer === 'base'),
    relations: doc.relations.map((r) => ({ key: `rel:${r.id}`, from: r.from, to: r.to })),
  };
}

/** The look's pieces, as the canvas keys them (nodes.tsx `LOOK`). */
const SWATCHES = ['background', 'card', 'foreground', 'primary', 'accent', 'border'];
/** The demo data's pieces: the rows of the biggest tables with rows (three at most, four rows each) and the people to sign in as (six at most). */
function demoPieces(s: Stage) {
  const seed = s.brief?.demo.seed;
  if (!seed) return null;
  const rows = Object.entries(seed.counts).filter(([m]) => Array.isArray(seed.catalog?.[m]) && (seed.catalog[m] as unknown[]).length).sort((a, b) => b[1] - a[1]).slice(0, 3)
    .flatMap(([m]) => Array.from({ length: Math.min(4, (seed.catalog[m] as unknown[]).length) }, (_, i) => `demo:${m}:${i}`));
  return { rows, people: seed.logins.slice(0, 6).map((u) => `person:${u.email}`) };
}

/* ---------- the performance ---------- */

/**
 * What the character does as an act plays: at `at` (ms after the act's world is on the canvas) it goes to the piece `key`, throws its spark at it and stands
 * there, says `say` (at most 40 characters), and the scene playing is `scene`. `aim`: the camera's aim it goes with (0 the act's own, i + 1 its `aims[i]`),
 * so under reduced motion each cue is cut to with its aim (`still`).
 */
export type Cue = { at: number; key: string; say?: string; scene?: FilmScene | SiteScene; aim?: number };

/**
 * One act of a performance. The canvas is given `stage` and the camera `aim` at once: the canvas lays the new world out when its
 * flight has landed, and plays what arrived, changed or left as it does. `reveal` times pieces of it (ms after its world is on the
 * canvas: what is not in it draws in as it lands), `aims` move the camera on (ms after the same), and the act lasts `ms` from then.
 * `cues`: what the character goes to and says (none: the piece that changed in the act's own section, as it lands).
 */
export type Act = { stage: Stage; aim: CameraAim; reveal: Record<string, number>; aims: [number, CameraAim][]; ms: number; cues?: Cue[] };

/** The token takes this long a state (nodes.tsx `TOKEN_STEP`), and the canvas starts it this long after a workflow changed (canvas.tsx). */
const STEP = 450, TOKEN_AFTER = 900, ENTER = 1400;
const walk = (n: number) => (n + 3) * STEP;
/**
 * The film's times (ms, from `PACE`): the camera's flight to a scene before its pieces come in (`FLY`: its shortest); a module's card after the last
 * (`CARD`, in a later change), a person's (`ROLE`): each card's own words come in over a second or two after it (theater/film-nodes.tsx), so the next card
 * starts while the last is still filling. A module's card is held folded (`FOLDED`: its head alone, its words coming in), then opens (`OPEN`) before its
 * first workflow draws.
 */
const FLY = PACE.fly[0], CARD = PACE.card, ROLE = PACE.role, FOLDED = PACE.folded, OPEN = PACE.open;
const wordsIn = (xs: string[]) => xs.reduce((n, x) => n + x.split(/\s+/).filter(Boolean).length, 0);
/** How long a scene that shows `texts` is held once its last piece is in, to be read (`PACE`: 60 ms a word, 1.2 to 6 seconds). */
export const holdFor = (texts: string[]) => Math.min(PACE.holdMax, Math.max(PACE.holdMin, wordsIn(texts) * PACE.perWord));
/** The words each scene shows: the app's (of the parts it gained), a part's card, a person's. */
const introWords = (i: FilmIntro, parts: string[]) => parts.flatMap((k) =>
  k === 'intro:name' ? [i.name] : k === 'intro:brand' ? [i.brand?.tagline ?? ''] : k === 'intro:idea' ? [i.idea] : k === 'intro:line' ? [i.line]
  : k === 'intro:stats' ? glanceOf(i).map((g) => `${g.n} ${g.label}`) : k === 'intro:design' ? [DESIGN_SAID, i.brand?.concept ?? '']
  : k === 'intro:story' ? [STORY.today, i.today, STORY.goals(i.name), i.goals]
  : k.startsWith('intro:chip:') ? introChips(i).filter((c) => `intro:chip:${c.i}` === k).map((c) => c.text) : []);
const moduleWords = (m: FilmModule) => [m.label, m.summary, ...m.roles];
/** A person's card's words: its name, its kind, its demo person, its line, and each fact (what their sign-in asks besides, how many more pages they use). */
const roleWords = (r: FilmRole) => [r.label, roleKind(r), r.persona?.name ?? '', r.description, ...roleFacts(r).flatMap((f) => [f.label, f.text, ...(f.kind === 'gets' ? f.items : f.more ? [morePages(f.more)] : [])])];
/** What the character says, when it is short enough to be said beside it (40 characters). */
const said = (s: string | undefined) => (s && s.length <= 40 ? s : undefined);
/** Each cue says only what it has to say. */
const cue = (at: number, key: string, scene: FilmScene, aim: number, words?: string): Cue => ({ at, key, ...(said(words) ? { say: said(words) } : {}), scene, aim });

/** A workflow drawn from nothing, from `at`: its card, its states one by one along its way through, its moves, then a token walks it. Returns when it is drawn. */
function drawMachine(w: RawWorkflow, at: number, r: Record<string, number>): number {
  const p = machinePieces(w)!;
  r[`flow:${p.key}`] = at;
  p.states.forEach((s, i) => { r[`state:${p.key}:${s}`] = at + 250 + i * PACE.state; });
  const statesAt = (s: string) => r[`state:${p.key}:${s}`] ?? at;
  // a move draws once both its ends are there
  p.moves.forEach((mv, i) => { r[mv.key] = Math.max(statesAt(mv.from), statesAt(mv.to)) + 220 + (i % 3) * 60; });
  const drawn = Math.max(at + 250, ...Object.entries(r).filter(([k]) => k.startsWith(`move:${p.key}:`) || k.startsWith(`state:${p.key}:`)).map(([, t]) => t)) + 300;
  r[`token:${p.key}`] = drawn;
  return drawn;
}

/**
 * How long each part of the app's scene takes to come in (theater/film-nodes.tsx `IntroNode` plays them so): its name types in; its brand (the mark pops on
 * its tile, the tagline rises, the swatches wipe in one after another); the person's idea, its label then its words streaming (`PACE.word` a word, from
 * 300 ms); Studio's line, the idea shrinking to a small quote over it, its label, then its words (from 800 ms); a chip pops; the app at a glance (its counts
 * pop in `PACE.chip` apart and count up); its design idea rises; the story rises, today then with the app.
 */
const introTakes = (i: FilmIntro, k: string) =>
  k === 'intro:name' ? 900 : k === 'intro:brand' ? 900 : k === 'intro:idea' ? 300 + wordsIn([i.idea]) * PACE.word : k === 'intro:line' ? 800 + wordsIn([i.line]) * PACE.word
  : k === 'intro:stats' ? 900 + Math.max(0, glanceOf(i).length - 1) * PACE.chip : k === 'intro:design' ? 700 : k === 'intro:story' ? 1200 : 450;
/**
 * Before the next part comes: a moment to read the idea and the line (half their reading time, 0.6 to 2.5 s), the next chip `PACE.chip` after the last, the
 * brand straight after the name has typed in.
 */
const introGap = (i: FilmIntro, k: string, next: string | undefined) =>
  k === 'intro:idea' || k === 'intro:line' ? Math.min(2500, Math.max(600, (wordsIn([k === 'intro:idea' ? i.idea : i.line]) * PACE.perWord) / 2))
  : k.startsWith('intro:chip:') && next?.startsWith('intro:chip:') ? PACE.chip - introTakes(i, k) : k === 'intro:name' ? 300 : k === 'intro:brand' ? 400 : 700;
/**
 * The app's scene from `s`: its box and the app itself when they are new (`whole`), then the parts given one after another, each once the last is in and
 * read (`introTakes`, `introGap`): its name, the person's idea, Studio's line, its chips, its story. Parts added to an app already drawn come in from `s` on,
 * in the same order and rhythm. Returns when the last of them is in, and how long the scene is held then to be read (`holdFor` its words, less the moments
 * its idea and its line were given to be read already, never less than `PACE.holdMin`).
 */
function introBeat(i: FilmIntro, parts: string[], whole: boolean, s: number, r: Record<string, number>): { end: number; hold: number } {
  if (whole) { r['region:intro'] = s; r.intro = s; }
  let t = s + 150, end = s, read = 0;
  parts.forEach((k, n) => {
    r[k] = t;
    end = t + introTakes(i, k);
    const gap = introGap(i, k, parts[n + 1]);
    if (n < parts.length - 1 && (k === 'intro:idea' || k === 'intro:line')) read += gap;
    t = end + gap;
  });
  return { end, hold: Math.max(PACE.holdMin, holdFor(introWords(i, parts)) - read) };
}

/**
 * The parts of the app's scene drawn in place once the app is drawn: what grows with the Brief (the app at a glance) or comes with its look (its brand, its
 * design idea). Gained alone, they play nothing (the camera stays where the film is: the people come first once the app is drawn, a look that lands washes
 * the band in place, theater/film-nodes.tsx); gained with words the app's scene plays anyway (its line, a chip: a new project's first write), they come in
 * with them in their order, as they do when the scene is played whole (a replay).
 */
const IN_PLACE = new Set(['intro:brand', 'intro:stats', 'intro:design']);
/** The parts the app's scene of `B` has that `A`'s did not (all of them where `A` drew no app); none when all it gained is drawn in place (`IN_PLACE`). */
const gainedParts = (A: Film | null, a: Sections, B: Film) => {
  const had = a.intro && A ? new Set(introParts(A.intro)) : null;
  const fresh = introParts(B.intro).filter((k) => !had?.has(k));
  return { parts: !had || fresh.some((k) => !IN_PLACE.has(k)) ? fresh : [], whole: !had };
};

/**
 * The first write, as one act in the film's order: the app's scene (what it gained), the parts' cards one after another, the people's, then each part's lane:
 * its head, its workflows each drawn state by state with a token walking it, its one-step actions; then the tables and the site map, where the stage draws
 * them. The camera is on each scene in turn (the first is the act's aim, each later scene and each workflow after the first an aim of its own), its pieces
 * coming in once the camera is there; a scene is held a moment once its last piece is in. Each scene's cue says what it is.
 */
function firstWrite(prev: Stage, next: Stage): Act {
  const a = sectionsOf(prev), b = sectionsOf(next), A = filmIn(prev), B = filmIn(next);
  const r: Record<string, number> = {}, aims: [number, CameraAim][] = [], cues: Cue[] = [];
  let own: CameraAim | null = null;
  /** The camera to `to` at `t` (the first is the act's own: at its start). Its index, for the cues that go with it. */
  const aimAt = (t: number, to: CameraAim) => { if (!own) { own = to; return 0; } aims.push([t, to]); return aims.length; };
  // where a scene's pieces start: the act's own scene at once where the camera is there as the world lands (a canvas that had nothing cuts to it; a scene
  // drawn before is flown to first: the new world is laid out once the flight is over), any other once the camera has flown to it
  const empty = blank(prev);
  const startOf = (t: number, n: number, there: boolean) => (n === 0 && (there || empty) ? 300 : t + FLY);
  let at = 0;   // when the camera goes to the next scene

  // the app: what it gained (all of it the first time; nothing said of words it only gained)
  if (B && b.intro) {
    const { parts, whole } = gainedParts(A, a, B);
    if (parts.length) {
      const n = aimAt(at, { region: 'intro' }), s = startOf(at, n, !!a.intro);
      const { end, hold } = introBeat(B.intro, parts, whole, s, r);
      cues.push(cue(s + 250, 'intro', 'intro', n, whole ? says.intro(B) : undefined));
      at = end + hold;
    }
  }
  // its people: a card after another
  if (B && b.roles.size) {
    const fresh = B.roles.filter((x) => b.roles.has(x.key) && !a.roles.has(x.key));
    if (fresh.length) {
      const n = aimAt(at, { region: 'roles' }), s = startOf(at, n, a.roles.size > 0);
      if (!a.roles.size) r['region:roles'] = s;
      fresh.forEach((x, i) => { r[`role:${x.key}`] = s + 300 + ROLE * i; });
      cues.push(cue(s + 450, `role:${fresh[0].key}`, 'roles', n, says.roles(B.roles)));
      at = s + 300 + ROLE * (fresh.length - 1) + holdFor(fresh.flatMap(roleWords));   // (the last card's words in, then read)
    }
  }

  // the modules: a card each, in the film's order, the camera on it. A new card comes in folded (its head: its number, its name, its line, its people),
  // is held so a moment, then opens; its workflows draw inside it state by state, a token walking each, the camera on each as it draws; then its one-step
  // actions rise
  let region = !a.flows.size && !a.lists.size && !a.modules.size;   // (the modules' region comes with the first of them)
  if (laned(next, B)) {
    for (const lane of lanesOf(next, B, b.lists)) {
      const fresh = b.modules.has(lane.key) && !a.modules.has(lane.key);
      const ms = lane.machines.filter((w) => !a.flows.has(workflowKey(w))), listKey = `flows:${lane.key}`;
      const list = lane.list && a.lists.get(listKey) !== b.lists.get(listKey);
      if (!fresh && !ms.length && !list) continue;
      const n = aimAt(at, { key: `lane:${lane.key}` }), s = startOf(at, n, false);
      if (region) { r['region:workflows'] = s - 200; region = false; }
      let t = s + 300;
      if (fresh) {
        r[`module:${lane.key}`] = s;
        r[`lane:${lane.key}`] = s + FOLDED;
        cues.push(cue(s + 150, `module:${lane.key}`, 'workflows', n, lane.label));
        t = s + FOLDED + OPEN;
      }
      let end = t;
      ms.forEach((w) => {
        const k = workflowKey(w), m = aimAt(t - 300, { key: `flow:${k}` });
        end = drawMachine(w, t, r);
        cues.push(cue(t + 150, `flow:${k}`, 'workflows', m, B.flows[k]?.say));
        t = end + 200;
      });
      if (list) r[listKey] = ms.length ? end + 300 : t;
      // the last token has walked half its way before the camera moves on (a card with nothing inside: once its words are read)
      const last = ms.at(-1), mod = B.modules.find((m) => m.key === lane.key);
      const read = s + holdFor(mod ? moduleWords(mod) : []);
      at = Math.max(read, last ? t + Math.min(1600, walk(machinePieces(last)!.path.length) / 2) : list ? r[listKey] + PACE.holdMin : read);
    }
  } else if (b.flows.size) {
    // a world with no film: the workflows side by side, each drawn after the last, its token walking while the next draws; the other kinds as one list beside them
    const ms = machinesOf(next).filter((w) => !a.flows.has(workflowKey(w))), other = b.lists.has('flows:other') && a.lists.get('flows:other') !== b.lists.get('flows:other');
    if (ms.length || other) {
      const n = aimAt(at, ms.length ? { key: `flow:${workflowKey(ms[0])}` } : { region: 'workflows' });
      let t = n ? at + FLY : 200;
      if (region) r['region:workflows'] = t - 200;
      ms.forEach((w, i) => { if (i) aimAt(t - 300, { key: `flow:${workflowKey(w)}` }); t = drawMachine(w, t, r) + 200; });
      if (other) { if (ms.length) aimAt(t - 300, { region: 'workflows' }); r['flows:other'] = t + 500; t += 1200; }
      const last = ms.at(-1);
      at = last ? t + Math.min(1600, walk(machinePieces(last)!.path.length) / 2) : t;
    }
  }

  // the data model and the site map, where the stage draws them (the Build view's world): each region with the camera on it
  const data = b.tables.size ? dataPieces(next.spec) : null;
  if (data?.tables.length) {
    const n = aimAt(at, { region: 'data' }), from = n ? at + FLY : 200;
    r['region:data'] = from - 200;
    data.tables.forEach((t, i) => { r[`table:${t}`] = from + i * 300; });
    if (data.base) r.base = from + data.tables.length * 300;
    const tableAt = (t: string) => r[`table:${t}`] ?? r.base ?? from;
    for (const rel of data.relations) r[rel.key] = Math.max(tableAt(rel.from), tableAt(rel.to)) + 350;
    at = Math.max(from, ...Object.values(r)) + 700;
  }
  const pages = next.brief && b.pages.size ? briefPages(next.brief).pages.filter((p) => !a.pages.has(p.id)) : [];
  if (pages.length) {
    const n = aimAt(at, { region: 'pages' }), from = n ? at + FLY : 200;
    if (!a.pages.size) r['region:pages'] = from - 200;
    const areas = new Set(briefPages(prev.brief ?? { roles: [], screens: [] }).pages.map((p) => p.surface));
    const areaAt = new Map<string, number>();
    pages.forEach((p, i) => {
      if (!areaAt.has(p.surface)) { areaAt.set(p.surface, from + i * 130 + areaAt.size * 200); if (!areas.has(p.surface)) r[`area:${p.surface}`] = areaAt.get(p.surface)!; }
      r[`page:${p.id}`] = areaAt.get(p.surface)! + 200 + i * 130;
    });
    at = Math.max(...Object.values(r)) + ENTER;
  }
  return { stage: next, aim: own ?? 'fit', reveal: r, aims, ms: Math.max(at, Math.max(0, ...Object.values(r)) + ENTER) + 400, cues };
}

/** The look (and the demo rows) made for the Brief: the camera on the look, its swatches drop in, the type, the sample page washed in its colours; then the rows type in and the people appear. */
function lookAct(next: Stage, rows: boolean): Act {
  const r: Record<string, number> = { 'look:direction': 200, 'look:type': 1900, 'look:name': 2400, 'look:wash': 2800 };
  SWATCHES.forEach((s, i) => { r[`look:swatch:${s}`] = 500 + i * 200; });
  const aims: [number, CameraAim][] = [];
  let end = 2800 + 1300;
  const demo = rows ? demoPieces(next) : null;
  if (demo) {
    aims.push([end, { region: 'demo' }]);
    r.counts = end + 900;
    demo.rows.forEach((k, i) => { r[k] = end + 1300 + i * 200; });
    demo.people.forEach((k, i) => { r[k] = end + 1300 + demo.rows.length * 200 + 200 + i * 350; });
    end = Math.max(...Object.values(r)) + 900;
  }
  return { stage: next, aim: { region: 'look' }, reveal: r, aims, ms: end + 400 };
}

/** How long an act that brings pieces in lasts: until its last piece is in, and never less than a change takes to play. */
const lasts = (r: Record<string, number>) => Math.max(ENTER + 400, Math.max(0, ...Object.values(r)) + ENTER + 400);

/**
 * A later change, a scene at a time in the film's order, each with the camera on it: the app (its new words; a new name says so; parts it gained come in), the
 * parts (a new card comes in and is named, else what changed is shown), the people (the same), each workflow (a new one draws state by state in its lane, its
 * lane first when that is new too; one that changed plays its change and its token walks the new way through), each lane's one-step actions; then the tables
 * and the site map, where the stage draws them. The stage each act is given (`cur`) is what was played with that scene changed: its film is staged with it,
 * so a scene not played yet is drawn as it was.
 */
function changes(prev: Stage, next: Stage, a: Sections, b: Sections, acts: Act[]): void {
  const A = filmIn(prev), B = filmIn(next);
  // (the people's names and colours are the Brief's own: at once)
  let cur: Stage = { ...prev, brief: prev.brief && next.brief ? { ...prev.brief, roles: next.brief.roles } : prev.brief, ...(A ? { film: A } : {}) };
  /** The staged film with `x` from the next. */
  const stage = (x: Partial<Film>) => { cur = { ...cur, film: { ...(cur.film ?? A ?? EMPTY_FILM), ...x } }; };

  // the app's scene
  if (A && B && b.intro && a.intro !== b.intro) {
    const { parts, whole } = gainedParts(A, a, B);
    stage({ intro: B.intro });
    cur = { ...cur, name: next.name };
    const r: Record<string, number> = {}, s = a.intro ? 300 : FLY;
    const { end, hold } = introBeat(B.intro, parts, whole, s, r);
    const renamed = !!A.intro.name && A.intro.name !== B.intro.name;
    const at = parts.length ? Math.min(...parts.map((k) => r[k])) + 100 : 300;
    // held to be read: what it gained, else its line (written again: it streams in again)
    const ms = Math.max(lasts(r), parts.length ? end + hold : s + introTakes(B.intro, 'intro:line') + holdFor([B.intro.line]));
    acts.push({ stage: cur, aim: { region: 'intro' }, reveal: r, aims: [], ms, cues: [cue(at, 'intro', 'intro', 0, renamed ? said(`Now called ${B.intro.name}`) ?? 'A new name' : parts.length ? undefined : says.changed)] });
  }

  // the people: one act, on their scene. A scene that comes whole (the interviewer writes the people in a call of its own) says what it is, as the first
  // write does (the people's names, else how many); one drawn before names what came in
  if (A && B) {
    const had = a.roles, has = b.roles;
    const changed = [...B.roles.filter((x) => has.has(x.key) && had.get(x.key) !== has.get(x.key)).map((x) => x.key), ...[...had.keys()].filter((k) => !has.has(k))];
    if (changed.length) {
      stage({ roles: B.roles });
      const fresh = B.roles.filter((x) => has.has(x.key) && !had.has(x.key));
      const r: Record<string, number> = {}, s = had.size ? 300 : FLY;
      if (!had.size) r['region:roles'] = s;
      fresh.forEach((x, i) => { r[`role:${x.key}`] = s + 300 + ROLE * i; });
      // the character goes to the first that came in (and names what came), else to the first that changed
      const on = fresh[0] ?? B.roles.find((x) => changed.includes(x.key)) ?? B.roles.find((x) => has.has(x.key));
      const words = !had.size ? says.roles(B.roles) : fresh.length ? says.added(fresh.map((x) => x.label), 'role') : says.changed;
      // held to be read: the cards that came in, else those that changed
      const read = (fresh.length ? s + 300 + ROLE * (fresh.length - 1) : s) + holdFor((fresh.length ? fresh : B.roles.filter((x) => changed.includes(x.key))).flatMap(roleWords));
      acts.push({ stage: cur, aim: { region: 'roles' }, reveal: r, aims: [], ms: Math.max(lasts(r), read), cues: on ? [cue(fresh.length ? s + 450 : 300, `role:${on.key}`, 'roles', 0, words)] : [] });
    }
  }

  // the modules' cards drawn (each part has one) and whether their region is
  const lanes = new Set(laned(prev, A) ? lanesOf(prev, A, a.lists).map((l) => l.key) : []);
  let drawn = a.modules.size > 0 || a.flows.size > 0 || a.lists.size > 0;
  // the modules: one act on the cards that changed, the camera on the first of them (the lanes take the parts' names, and each workflow its part). A new
  // card comes in folded, then opens; one that changed plays its change. The modules coming whole say what they are, as the first write does
  if (A && B) {
    const had = a.modules, has = b.modules;
    const changed = [...B.modules.filter((m) => has.has(m.key) && had.get(m.key) !== has.get(m.key)).map((m) => m.key), ...[...had.keys()].filter((k) => !has.has(k))];
    if (changed.length) {
      stage({ modules: B.modules, recordModule: B.recordModule, flows: B.flows });
      const fresh = B.modules.filter((m) => has.has(m.key) && !had.has(m.key));
      const r: Record<string, number> = {}, s = drawn ? 300 : FLY;
      if (!drawn) r['region:workflows'] = s - 200;
      fresh.forEach((m, i) => { r[`module:${m.key}`] = s + 300 + CARD * i; r[`lane:${m.key}`] = s + 300 + CARD * i + FOLDED; lanes.add(m.key); });
      drawn = true;
      const on = fresh[0] ?? B.modules.find((m) => changed.includes(m.key)) ?? B.modules.find((m) => has.has(m.key));
      const words = !had.size ? says.modules(B.modules) : fresh.length ? says.added(fresh.map((m) => m.label), 'module') : says.changed;
      const read = (fresh.length ? s + 300 + CARD * (fresh.length - 1) : s) + holdFor((fresh.length ? fresh : B.modules.filter((m) => changed.includes(m.key))).flatMap(moduleWords));
      acts.push({ stage: cur, aim: on ? { key: `lane:${on.key}` } : { region: 'workflows' }, reveal: r, aims: [], ms: Math.max(lasts(r), read), cues: on ? [cue(fresh.length ? s + 450 : 300, `module:${on.key}`, 'workflows', 0, words)] : [] });
    }
  }

  // the workflows: each state machine that changed, in the film's order (its lane's, the biggest first in it); then those that left
  const workflows = { ...prev.spec.workflows };
  const order = () => [...next.spec.wfOrder, ...prev.spec.wfOrder.filter((k) => !next.spec.workflows[k])].filter((k) => workflows[k]);
  const machine = (k: string) => (next.spec.workflows[k] ?? prev.spec.workflows[k])?.kind === 'stateMachine';
  const film = laned(next, B) ? lanesOf(next, B, b.lists).flatMap((l) => l.machines.map(workflowKey)) : machinesOf(next).map(workflowKey);
  const rank = (k: string) => { const i = film.indexOf(k); return i < 0 ? film.length : i; };
  const flowKeys = [...new Set([...b.flows.keys(), ...a.flows.keys()])].filter((k) => machine(k) && playOf(prev, A, k) !== playOf(next, B, k)).sort((x, y) => rank(x) - rank(y));
  for (const k of flowKeys) {
    const w = next.spec.workflows[k];
    if (w) workflows[k] = w; else delete workflows[k];
    // its line, and its part: the part comes with it where the stage played so far has not got it (one written in the same breath)
    const part = B?.flows[k]?.module;
    if (B && cur.film) {
      const flows = { ...cur.film.flows };
      if (B.flows[k]) flows[k] = B.flows[k]; else delete flows[k];
      const has = new Set(cur.film.modules.map((m) => m.key));
      stage({ flows, ...(part && !has.has(part) ? { modules: B.modules.filter((m) => m.key === part || has.has(m.key)), recordModule: { ...B.recordModule, ...cur.film.recordModule } } : {}) });
    }
    cur = { ...cur, spec: { ...cur.spec, roles: next.spec.roles, workflows: { ...workflows }, wfOrder: order() } };
    const p = w ? machinePieces(w) : null;
    const r: Record<string, number> = {}, cues: Cue[] = [];
    let ms = ENTER;
    if (p && !a.flows.has(k)) {
      // new: it is not where the camera is (it is flown to once the world is laid out); its lane comes first when that is new too, its head named
      let t = FLY;
      if (!drawn) r['region:workflows'] = t - 200;
      const lane = part && laned(cur, cur.film ?? null) ? part : null;
      if (lane && !lanes.has(lane)) {
        r[`lane:${lane}`] = t;
        cues.push(cue(t + 150, `lane:${lane}`, 'workflows', 0, B?.modules.find((m) => m.key === lane)?.label));
        lanes.add(lane);
        t += 500;
      }
      const done = drawMachine(w!, t, r);
      cues.push(cue(t + 150, `flow:${k}`, 'workflows', 0, B?.flows[k]?.say));
      ms = done + walk(p.path.length);
    } else if (p) {
      // changed: the canvas plays what arrived, changed or left as it lands, the character shows it, and the token walks the new way through
      cues.push(cue(0, `flow:${k}`, 'workflows', 0, says.changed));
      ms = TOKEN_AFTER + walk(p.path.length);
    }
    drawn = true;
    acts.push({ stage: cur, aim: { key: `flow:${k}` }, reveal: r, aims: [], ms, ...(cues.length ? { cues } : {}) });
  }

  // each lane's one-step actions that changed (the other kinds of workflow and the Brief's actions with them), in the order of the parts
  const listKeys = [...new Set([...b.lists.keys(), ...a.lists.keys()])].filter((k) => a.lists.get(k) !== b.lists.get(k));
  if (listKeys.length) {
    for (const k of [...new Set([...b.flows.keys(), ...a.flows.keys()])].filter((x) => !machine(x) && a.flows.get(x) !== b.flows.get(x))) {
      if (next.spec.workflows[k]) workflows[k] = next.spec.workflows[k]; else delete workflows[k];
    }
    cur = { ...cur, spec: { ...cur.spec, roles: next.spec.roles, workflows: { ...workflows }, wfOrder: order() }, brief: cur.brief && next.brief ? { ...cur.brief, actions: next.brief.actions } : cur.brief };
    if (B && cur.film) stage({ actions: B.actions });
    const parts = B?.modules.map((m) => `flows:${m.key}`) ?? [];
    const at = (k: string) => { const i = parts.indexOf(k); return i < 0 ? parts.length : i; };
    const labels = (j: string | undefined) => { try { return j ? (JSON.parse(j) as { label?: string }[]).map((x) => x.label ?? '') : []; } catch { return []; } };
    for (const key of listKeys.sort((x, y) => at(x) - at(y))) {
      const m = key.slice('flows:'.length), other = key === 'flows:other';
      const there = other ? drawn : lanes.has(m);
      const r: Record<string, number> = {}, s = there ? 300 : FLY;
      if (!drawn) { r['region:workflows'] = s - 200; drawn = true; }
      if (!other && !lanes.has(m) && b.lists.has(key)) { r[`lane:${m}`] = s; lanes.add(m); }
      if (b.lists.has(key) && !a.lists.has(key)) r[key] = r[`lane:${m}`] !== undefined ? s + 500 : s;
      const was = new Set(labels(a.lists.get(key))), fresh = other ? [] : labels(b.lists.get(key)).filter((x) => x && !was.has(x));
      const cues = b.lists.has(key) ? [cue((r[key] ?? 0) + 150, key, 'workflows', 0, fresh.length ? says.added(fresh, 'action') : says.changed)] : [];
      acts.push({ stage: cur, aim: other ? { region: 'workflows' } : { key: `lane:${m}` }, reveal: r, aims: [], ms: lasts(r), cues });
    }
  }

  // the tables and the site map, where the stage draws them
  const tables = [...new Set([...b.tables.keys(), ...a.tables.keys()])].filter((m) => a.tables.get(m) !== b.tables.get(m));
  if (tables.length) {
    cur = { ...cur, spec: { ...next.spec, workflows: cur.spec.workflows, wfOrder: cur.spec.wfOrder } };
    const one = tables.length === 1 && a.tables.has(tables[0]) && b.tables.has(tables[0]);
    acts.push({ stage: cur, aim: one ? { region: 'data', focus: tables[0] } : { region: 'data' }, reveal: {}, aims: [], ms: ENTER + 400 });
  }
  const pages = [...new Set([...b.pages.keys(), ...a.pages.keys()])].filter((id) => a.pages.get(id) !== b.pages.get(id));
  if (pages.length && next.brief) {
    cur = { ...cur, brief: cur.brief ? { ...cur.brief, screens: next.brief.screens } : next.brief };
    const one = pages.length === 1 && a.pages.has(pages[0]) && b.pages.has(pages[0]);
    acts.push({ stage: cur, aim: one ? { key: `page:${pages[0]}` } : { region: 'pages' }, reveal: {}, aims: [], ms: ENTER + 400 });
  }
}

/**
 * The change from `prev` (what the canvas played last) to `next`, as acts in the film's order; none when there is nothing to play. `look`: the look last
 * played and the one `next` wears, as their tokens (a look that is the one worn already does not play again; only where the stage draws the look).
 */
export function actsOf(prev: Stage, next: Stage, look: { was: string | null; now: string | null }): Act[] {
  const a = sectionsOf(prev), b = sectionsOf(next), B = filmIn(next);
  const acts: Act[] = [];
  // the first write: nothing of the app's parts, people, workflows or tables drawn before, and some now (or the app's scene gaining words)
  const gained = !!B && !!b.intro && gainedParts(filmIn(prev), a, B).parts.length > 0;
  if (nothing(a) && (!nothing(b) || gained)) acts.push(firstWrite(prev, next));
  else changes(prev, next, a, b, acts);
  // the look made for this Brief (one it wore already does not play again), with the demo rows when they came with it
  if (draws(next, 'look') && look.now && look.now !== look.was) acts.push(lookAct(next, !prev.brief?.demo.seed && !!next.brief?.demo.seed));
  // what is left (words drawn without playing, the name, the demo rows on their own) lands with the last act
  if (acts.length) acts[acts.length - 1] = { ...acts[acts.length - 1], stage: next };
  return acts;
}

const aimSig = (a: CameraAim) => JSON.stringify(a);
/** Where an act leaves the camera: its last aim. */
const lastAim = (x: Act) => x.aims.at(-1)?.[1] ?? x.aim;
/** An act that plays the app's scene alone (a later change to it: the first write's camera goes on to the other scenes in its own aims). */
const introAct = (x: Act) => x.aim !== 'fit' && 'region' in x.aim && x.aim.region === 'intro' && !x.aims.length;
/** Two acts one after the other on the same piece as one: the second's times after the first's, its stage (it has the first's too), the camera staying. */
function joined(a: Act, b: Act): Act {
  const later = (t: number) => a.ms + t, n = a.aims.length;
  return {
    stage: b.stage, aim: a.aim, ms: a.ms + b.ms,
    reveal: { ...a.reveal, ...Object.fromEntries(Object.entries(b.reveal).map(([k, t]) => [k, later(t)])) },
    aims: [...a.aims, ...b.aims.map(([t, x]) => [later(t), x] as [number, CameraAim])],
    ...(a.cues || b.cues ? { cues: [...(a.cues ?? []), ...(b.cues ?? []).map((c) => ({ ...c, at: later(c.at), aim: c.aim ? c.aim + n : n }))] } : {}),
  };
}

/**
 * The camera kept calm (the director's, theater/brief-canvas.tsx `useDirector`): it goes only where the change being played is. A change to the app's scene
 * once the camera has moved on from it (`away`: the film went on to the people or the modules) is drawn in place, the camera not sent back: with the acts
 * after it its pieces come in where they are (their times go to the next act, whose world has them); alone, while Studio is still writing (`working`: more is
 * coming, the camera stays where the work is), it is no act at all (the canvas draws it as it lands). Alone with Studio done it plays, the camera going back to
 * it: it is the only thing changing. Then acts one after the other on the same piece are one: the camera does not leave a piece to come back to it.
 */
export function calm(acts: Act[], { away, working }: { away: boolean; working: boolean }): Act[] {
  let out = acts;
  const i = out.findIndex(introAct);
  // once the film has moved on from Step 1, a change to it is always drawn in place: the camera never goes back to it on its own (2026-11-25, Ahsan: the
  // camera stays where the agent is working and goes nowhere else); `working` is kept for the callers but no longer decides this
  void working;
  if (i >= 0 && away) {
    const intro = out[i], rest = out.filter((_, j) => j !== i);
    if (rest.length) {
      const n = Math.min(i, rest.length - 1), next = rest[n];
      rest[n] = { ...next, reveal: { ...Object.fromEntries(Object.entries(intro.reveal).filter(([k]) => !(k in next.reveal))), ...next.reveal } };
    }
    out = rest;
  }
  return out.reduce<Act[]>((xs, x) => {
    const last = xs.at(-1);
    if (last && aimSig(lastAim(last)) === aimSig(x.aim)) xs[xs.length - 1] = joined(last, x); else xs.push(x);
    return xs;
  }, []);
}

/** Whether the canvas lays a stage out again when it is given after `prev` (its world's shape changed). */
export const reshapes = (prev: Stage, next: Stage, detail: WorldInput['detail']) => worldShape({ ...prev, detail }) !== worldShape({ ...next, detail });

/** The same acts with no motion: every piece at once, the camera cutting to each act's place and on (reduced motion), each cue with the aim it goes with. */
export const still = (acts: Act[]): Act[] => acts.map((x) => ({
  ...x, reveal: {}, aims: x.aims.map(([, aim], i) => [(i + 1) * 900, aim] as [number, CameraAim]), ms: (x.aims.length + 1) * 900,
  ...(x.cues ? { cues: x.cues.map((c) => ({ ...c, at: (c.aim ?? 0) * 900 })) } : {}),
}));

/* ---------- an answer's preview ---------- */

export type Mark = 'ghost' | 'gone';

/** Each piece of a stage that a preview can mark, by its key, with what it shows (only what it draws). */
function piecesOfStage(s: Stage): Map<string, string> {
  const out = new Map<string, string>();
  const x = sectionsOf(s);
  if (x.intro) out.set('intro', x.intro);
  for (const [k, v] of x.modules) out.set(`module:${k}`, v);
  for (const [k, v] of x.roles) out.set(`role:${k}`, v);
  if (draws(s, 'workflows')) {
    for (const k of s.spec.wfOrder) {
      const w = s.spec.workflows[k], p = w ? machinePieces(w) : null;
      if (!p) continue;
      for (const st of p.states) out.set(`state:${k}:${st}`, '');
      for (const mv of p.moves) out.set(mv.key, mv.sig);
    }
  }
  for (const [m, v] of x.tables) out.set(`table:${m}`, v);
  if (x.pages.size && s.brief) {
    const { pages } = briefPages(s.brief);
    for (const p of pages) { out.set(`page:${p.id}`, json([p.title, p.roles])); out.set(`area:${p.surface}`, ''); }
  }
  return out;
}

/** Two lists as one: `a`'s, then what only `b` has (by `id`). */
const union = <T>(a: T[], b: T[], id: (x: T) => string) => { const seen = new Set(a.map(id)); return [...a, ...b.filter((x) => !seen.has(id(x)))]; };
/** What is real, in its own order and as the preview has it, then what only the preview has: what is real keeps its place. */
const realFirst = <T>(real: T[], ghost: T[], id: (x: T) => string) => union(real.map((x) => ghost.find((g) => id(g) === id(x)) ?? x), ghost, id);

/**
 * An answer's preview (`ghost`, the Brief with the answer applied, drawn as `stageOf` draws it) over what is real: one stage with
 * both, what the answer adds or changes marked `ghost` and what it takes out marked `gone` (it stays drawn where it is). Null when
 * the answer changes nothing the canvas draws.
 */
export function previewOf(real: Stage, ghost: Stage): { stage: Stage; marks: Record<string, Mark> } | null {
  const workflows = { ...ghost.spec.workflows };
  for (const [k, w] of Object.entries(real.spec.workflows)) {
    const g = workflows[k];
    if (!g) { workflows[k] = w; continue; }
    if (g.kind !== 'stateMachine' || w.kind !== 'stateMachine') continue;
    const move = (t: NonNullable<RawWorkflow['transitions']>[number]) => `${[t.from].flat().join(',')}>${t.to}:${t.action}`;
    workflows[k] = { ...g, states: union(g.states ?? [], w.states ?? [], String), final: union(g.final ?? [], w.final ?? [], String), transitions: union(g.transitions ?? [], w.transitions ?? [], move) };
  }
  const entities = { ...real.spec.entities };
  for (const [m, e] of Object.entries(ghost.spec.entities)) entities[m] = { ...e, fields: { ...real.spec.entities[m]?.fields, ...e.fields } };
  const spec: SpecState = {
    ...ghost.spec, workflows, entities,
    wfOrder: union(ghost.spec.wfOrder, real.spec.wfOrder, String), order: union(ghost.spec.order, real.spec.order, String),
  };
  const brief = ghost.brief && real.brief ? { ...ghost.brief, screens: union(ghost.brief.screens, real.brief.screens, (s) => s.key) } : ghost.brief;
  // the site map keeps what is real where it is: the real pages first, in their own order (as the preview words them), then the preview's own, so a page
  // the answer adds goes after its area's, and an area it adds after the real ones (the world lays out a plan's pages in the order given)
  const none = { pages: [], surfaces: {} };
  const rp = real.brief?.screens.length ? briefPages(real.brief) : none, gp = ghost.brief?.screens.length ? briefPages(ghost.brief) : none;
  if (rp.pages.length || gp.pages.length) {
    const landing = Object.fromEntries((ghost.brief ?? real.brief)?.roles.flatMap((r) => (r.landsOn ? [[r.key, kebab(r.landsOn)]] : [])) ?? []);
    const pages = union(rp.pages.map((p) => gp.pages.find((x) => x.id === p.id) ?? p), gp.pages, (p) => p.id);
    spec.screens = { pages, surfaces: { ...rp.surfaces, ...gp.surfaces }, navbar: {}, menus: {}, auth: { signInPage: '', landing } };
  }
  // the film the same way: the real parts and people where they are (as the preview has them), then the preview's own; what the preview takes out stays
  const R = filmIn(real), G = filmIn(ghost);
  const film: Film | undefined = R && G ? {
    ...G, modules: realFirst(R.modules, G.modules, (m) => m.key), roles: realFirst(R.roles, G.roles, (x) => x.key), actions: realFirst(R.actions, G.actions, (x) => x.key),
    flows: { ...R.flows, ...G.flows }, recordModule: { ...R.recordModule, ...G.recordModule },
  } : G ?? R ?? undefined;
  const stage: Stage = { ...real, spec, brief, ...(film ? { film } : {}) };
  const was = piecesOfStage(real), will = piecesOfStage(ghost), marks: Record<string, Mark> = {};
  for (const [k] of piecesOfStage(stage)) {
    if (!will.has(k)) marks[k] = 'gone';
    else if (was.get(k) !== will.get(k)) marks[k] = 'ghost';
  }
  return Object.keys(marks).length ? { stage, marks } : null;
}

/* ---------- the brief's mentions and the canvas's pieces ---------- */

const flowOf = (b: Brief, record: string) => (b.lifecycles.some((l) => l.record === record && l.states.length >= 2) ? `${record}Flow` : null);
/** Each Brief's linker (what a screen's purpose names), kept with it: the pointer asks on every mention it passes over. */
const linkers = new WeakMap<Brief, (text: string) => string>();
const linkOf = (b: Brief) => { let l = linkers.get(b); if (!l) linkers.set(b, (l = linker(briefThings(b)))); return l; };

/**
 * The canvas pieces a mention names, the film's first (the first of them drawn is where a spark lands): a record its workflow, its part's card and its table;
 * a person their card, their area and every screen they use; a page itself, the cards of the people who start on it and of the parts whose records its
 * purpose names; a part its card and its lane. The film draws no table, area or page: those are the Build view's.
 */
export function piecesOfRef(b: Brief, ref: string): string[] {
  const at = ref.indexOf(':'), kind = ref.slice(0, at), id = ref.slice(at + 1);
  if (kind === 'module') return [`module:${id}`, `lane:${id}`];
  // (the parts and the people are the Brief's: no spec needed)
  const film = filmOf(b, null);
  if (kind === 'page') {
    const s = b.screens.find((x) => kebab(x.key) === id || x.key === id);
    if (!s) return [];
    const named = new Set(refsOf(linkOf(b)(s.purpose)).filter((r) => r.startsWith('rec:')).map((r) => r.slice(4)));
    return [`page:${kebab(s.key)}`, ...b.roles.filter((r) => r.landsOn === s.key).map((r) => `role:${r.key}`), ...film.modules.filter((m) => m.records.some((r) => named.has(r))).map((m) => `module:${m.key}`)];
  }
  if (kind === 'rec') {
    const f = flowOf(b, id), m = film.recordModule[id];
    return [...(f ? [`flow:${f}`] : []), ...(m ? [`module:${m}`] : []), `table:${modelName(id)}`];
  }
  if (kind === 'role') return [`role:${id}`, `area:${id}`, ...b.screens.filter((s) => s.roles.includes(id)).map((s) => `page:${kebab(s.key)}`)];
  return [];
}

/** What in the brief tells a canvas piece: the sentences that are its own (`lines`, their `data-line`), and the mentions that name it (`refs`). */
export function toldBy(b: Brief, key: string): { lines: string[]; refs: string[] } {
  const at = key.indexOf(':'), kind = at < 0 ? key : key.slice(0, at), id = at < 0 ? '' : key.slice(at + 1);
  // the app: its one line; a person: their own sentence and every one that names them; a part, its lane and its one-step actions: what names its records
  if (kind === 'intro') return { lines: ['oneLiner'], refs: [] };
  if (kind === 'role') return { lines: [`role-${id}`], refs: [`role:${id}`] };
  if (kind === 'module' || kind === 'lane' || kind === 'flows') {
    const m = filmOf(b, null).modules.find((x) => x.key === id);
    return { lines: [], refs: (m?.records ?? []).map((r) => `rec:${r}`) };
  }
  if (kind === 'page') return { lines: [`screen-${kebab(id)}`], refs: [`page:${kebab(id)}`] };
  if (kind === 'table') { const r = b.records.find((x) => modelName(x.key) === id); return { lines: [], refs: r ? [`rec:${r.key}`] : [] }; }
  if (kind === 'area') return { lines: [], refs: [`role:${id}`] };
  if (kind === 'flow' || kind === 'state' || kind === 'move' || kind === 'token') {
    const record = id.split(':')[0].replace(/Flow$/, '');
    return { lines: [`flow-${record}`], refs: [] };
  }
  return { lines: [], refs: [] };
}

/* ---------- the open questions' notes ---------- */

export type Note = { id: string; key: string; label: string; text: string; asking: boolean };

/** What a note says: its question's label, else its first words (`askLabel`). */
const labelOf = (q: { label?: string | null; text: string }) => q.label?.trim() || askLabel(q.text);

/** The piece a question is about, of those the canvas draws (`has`): where its interviewer said (`about`), else the first thing its words name; null for none. */
export function pieceAbout(b: Brief, about: string | null | undefined, text: string, has: (key: string) => boolean): string | null {
  // a question about a person is about them (their card) or their own area: not a screen they share with others
  const of = (ref: string) => piecesOfRef(b, ref).filter((k) => !ref.startsWith('role:') || k.startsWith('role:') || k.startsWith('area:')).find(has);
  const named = about ? of(about) : undefined;
  if (named) return named;
  for (const ref of refsOf(linkOf(b)(text))) { const k = of(ref); if (k) return k; }
  return null;
}

/**
 * A note for each question the brief holds open (`q-<i>`), and for the one being asked (`q-open`), on the piece it is about: where
 * its interviewer said (`about`), else the first thing its words name that the canvas draws (`has`). A question about nothing drawn
 * has no note: it stays a sentence and a line in the thread.
 */
export function notesOf(b: Brief, open: AskedQuestion | null, has: (key: string) => boolean): Note[] {
  const pieceOf = (about: string | null | undefined, text: string) => pieceAbout(b, about, text, has);
  // the question being asked first (`q-open`), then each the brief holds open but that one (as the flow map's `questionNotes`)
  const sources = [
    ...(open ? [{ id: 'q-open', q: open, asking: true }] : []),
    ...b.openQuestions.flatMap((q, i) => (q.text.trim() === open?.text.trim() ? [] : [{ id: `q-${i}`, q, asking: false }])),
  ];
  return sources.flatMap(({ id, q, asking }) => {
    const key = q.text.trim() ? pieceOf(q.about, q.text) : null;
    return key ? [{ id, key, label: labelOf(q), text: q.text.trim(), asking }] : [];
  });
}
