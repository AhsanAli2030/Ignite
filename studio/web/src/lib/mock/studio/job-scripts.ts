/**
 * Recorded Builder runs, as the event stream a real job emits (studio-shared JobEvent). Each event
 * has an offset in seconds from the job's start; the mock replays them against the wall clock, so
 * a reload picks the stream up where it was. The pacing is a compressed version of a real run.
 */
import { baseTables, buildLead, type Brief, type JobEvent, type LiveJobEvent, type RawWorkflow, type ScreenPage, type Sketch } from 'studio-shared';
import type { Plan } from './spec-model';

/** An event at its offset: a stored one, or a live one (`spec.draft`, `build.draft`, `spec.thinking`: never stored, sent only as it happens). */
export type Scripted = [offset: number, event: JobEvent | LiveJobEvent];
/** The events a job sends only as they happen, as the worker's drafts: a stream opened later never hears them. */
export const LIVE_TYPES = new Set(['spec.draft', 'build.draft', 'spec.thinking']);
export const isLive = (e: Scripted[1]): e is LiveJobEvent => LIVE_TYPES.has(e.type);


/** `real`: the app exists and runs on `webPort` (Tidemark). Otherwise the run is a rehearsal: same
 *  events, but it ends `simulated`, with no ports, because nothing was generated. */
export function passingRun(app: string, docs: string[], webPort: number, brief?: Brief, real = false): Scripted[] {
  // File names, counts and the review note come from the project's own Brief when there is one.
  const flows = brief?.lifecycles.map((l) => l.record) ?? ['visit', 'invoice'];
  const first = brief?.screens.find((s) => s.kind === 'dashboard')?.title ?? 'Today';
  const summary = brief
    ? `All gates green. ${brief.screens.length} screens, ${brief.records.length} records, ${brief.lifecycles.length} lifecycle${brief.lifecycles.length === 1 ? '' : 's'}, 3 scenarios of demo data.`
    : 'All gates green. 11 screens, 6 records, 2 lifecycles, 3 scenarios of demo data.';
  const n = docs.length * 2;
  return [
    [0, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [1, { type: 'note', text: 'Read the approved brief and three golden specs for the house format' }],
    ...docs.map((d, i): Scripted => [3 + i * 2, { type: 'file', path: d, kind: 'doc', bytes: 2400 + ((i * 1733) % 9000) }]),
    [4 + docs.length * 2, { type: 'usage', turns: 9, costUsd: 0.62 }],
    [6 + docs.length * 2, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [8 + docs.length * 2, { type: 'file', path: `${app}.manifest.json`, kind: 'manifest', bytes: 48210 }],
    ...flows.slice(0, 3).map((f, i): Scripted => [11 + n + i * 0.5, { type: 'file', path: `workflows/${f.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.workflow.json`, kind: 'workflow', bytes: 3380 + i * 1370 }]),
    [14 + docs.length * 2, { type: 'file', path: 'seed/scenarios.json', kind: 'seed', bytes: 22840 }],
    [15 + docs.length * 2, { type: 'usage', turns: 21, costUsd: 1.48 }],
    [17 + docs.length * 2, { type: 'phase', phase: 'check', label: 'Checking' }],
    [20 + docs.length * 2, { type: 'gate', gate: 'check', ok: false, errors: 3, warnings: 11, detail: 'aggregate "via" must name the relation back to the parent; enum list in a where filter; registration step uses $row' }],
    [22 + docs.length * 2, { type: 'note', text: 'Fixed 3 check errors: aggregate via, one where per enum value, $principal in registration' }],
    [26 + docs.length * 2, { type: 'gate', gate: 'check', ok: true, errors: 0, warnings: 9 }],
    [27 + docs.length * 2, { type: 'usage', turns: 30, costUsd: 2.11 }],
    [28 + docs.length * 2, { type: 'phase', phase: 'seed', label: 'Generating and seeding' }],
    [34 + docs.length * 2, { type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: '3 scenarios · 286 steps replayed' }],
    [35 + docs.length * 2, { type: 'phase', phase: 'start', label: 'Starting the app' }],
    [39 + docs.length * 2, { type: 'note', text: real ? `Web on :${webPort} · API on :${webPort + 1}` : 'Rehearsal: the Builder isn’t connected yet, so nothing is started' }],
    [51 + docs.length * 2, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 2, detail: '64 page visits' }],
    [70 + docs.length * 2, { type: 'phase', phase: 'review', label: 'Visual review' }],
    [73 + docs.length * 2, { type: 'note', text: `Tightened the ${first} page: the most urgent list first, secondary figures in a side column; larger primary buttons` }],
    [76 + docs.length * 2, { type: 'usage', turns: 41, costUsd: 3.06 }],
    [78 + docs.length * 2, { type: 'phase', phase: 'done', label: 'Done' }],
    [78 + docs.length * 2, real
      ? { type: 'done', ok: true, summary, webPort, apiPort: webPort + 1, gaps: ['C12 periodPicker — the diary uses a typed date range', 'D17 background sweeps — the day-before reminder is a manual action'] }
      : { type: 'done', ok: true, simulated: true, summary: `Simulated build. ${summary.replace('All gates green. ', '')} No app was generated: the Builder isn’t connected yet.`, gaps: [] }],
  ];
}

export function failingRun(app: string): Scripted[] {
  return [
    [0, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [2, { type: 'file', path: 'SPEC.md', kind: 'doc', bytes: 6120 }],
    [3, { type: 'file', path: 'data-model.md', kind: 'doc', bytes: 3900 }],
    [5, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [7, { type: 'file', path: `${app}.manifest.json`, kind: 'manifest', bytes: 30110 }],
    [9, { type: 'phase', phase: 'check', label: 'Checking' }],
    [11, { type: 'gate', gate: 'check', ok: true, errors: 0, warnings: 6 }],
    [12, { type: 'phase', phase: 'seed', label: 'Generating and seeding' }],
    [16, { type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: '2 scenarios · 140 steps replayed' }],
    [22, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 1, detail: '31 page visits' }],
    [29, { type: 'note', text: 'Gate round 3 of 3 used; stopping and recording the remaining issues' }],
    [30, { type: 'usage', turns: 60, costUsd: 4.4 }],
    [30, { type: 'done', ok: false, summary: 'Stopped: the app didn’t start after 3 fix rounds.', gaps: [] }],
  ];
}

export const DOCS = ['README.md', 'SPEC.md', 'modules/01-front-desk.md', 'modules/02-diary.md', 'modules/03-billing.md', 'data-model.md', 'access.md', 'flows.md', 'design.md', 'elements.md'];

export const scriptLength = (s: Scripted[]) => s[s.length - 1][0];
/** When a plan's site map lands (its `spec.screens`), in seconds from its start: what the build of a one run waits for. */
export const screensAt = (s: Scripted[]) => s.find(([, e]) => e.type === 'spec.screens')?.[0] ?? 0;


/** In time order, so a replayed event's number never changes as later ones become due (stable for equal times). */
const byTime = (xs: Scripted[]) => xs.sort((a, b) => a[0] - b[0]);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What the spec editor says of a change (the real editor writes both; the prototype knows the one edit it can make): its name in the version
 * list, and the sentence the app's owner reads when it is in (plan-run.js). Any other edit has neither.
 */
const EDITS: [RegExp, { title: string; say: string }][] = [
  [/emergency contact/i, { title: 'Added an emergency contact', say: 'Patients now keep an emergency contact, and a patient’s page shows it.' }],
  [/\bconfirmation step\b/i, { title: 'Added a confirmation step', say: 'New appointments now wait for the front desk to confirm them, and Check in is only offered once one is confirmed.' }],
];

/** A page as the planner first writes it: what it is and where, before a mapper has mapped its sections. */
const unmapped = (p: ScreenPage): ScreenPage => ({ ...p, map: undefined });
/** A part of a page drawn by the build, as a mapper names the section that holds it. */
const SECTION: Partial<Record<Sketch['k'], [string, string]>> = {
  hero: ['Top of the page', 'Says what the page is for, with its main action'], kpis: ['Counts', 'The few numbers the day turns on'], stats: ['Counts', 'The few numbers the day turns on'],
  list: ['List', 'The records in hand, newest first'], table: ['Table', 'Every record, to sort and filter'], facts: ['Details', 'Everything kept about this record'],
  form: ['Form', 'What a person fills in, checked as they type'], calendar: ['Calendar', 'The week, slot by slot'], board: ['Board', 'Each record in the column of its state'],
};
/** A page's sections as its mapper writes them, from what the build will draw of it. */
const sectionsOf = (p: ScreenPage, sketch: Sketch[]) => sketch.flatMap((x, i) => {
  const w = SECTION[x.k];
  return w ? [{ id: `${p.id}-${i}`, title: x.k === 'hero' ? p.title : w[0], intent: w[1], ...(p.entity && x.k !== 'hero' ? { shows: { entity: p.entity, fields: [] } } : {}) }] : [];
});
/**
 * The site map mapped once its frame has landed (at `frame`), as the worker's mappers do it: a mapper for every two pages, several at once, each page's sections told
 * as it is mapped (`spec.screens` again, with them), and how many are mapped on the screens lane. Returns when the last mapper is done.
 */
function mapping(at: (o: number, e: Scripted[1]) => void, lane: (o: number, l: 'screens', state: 'working' | 'done', text?: string) => void, plan: Plan, frame: number): number {
  const pages = plan.screens.pages, n = pages.length, mappers = Math.min(4, Math.ceil(n / 2));
  const mine = (m: number) => pages.filter((_, i) => i % mappers === m);
  lane(frame + 0.3, 'screens', 'working', `Mapping ${n} pages, several at once`);
  for (let m = 0; m < mappers; m++) at(frame + 0.3, { type: 'build.agent', id: `map-${m + 1}`, label: `Site map ${m + 1}`, model: 'claude-sonnet-5-5', state: 'working', text: `Mapping ${mine(m).map((p) => p.title).join(', ')}` });
  const when = (i: number) => frame + 1 + i * 0.45;
  pages.forEach((_, i) => {
    at(when(i), { type: 'spec.screens', plan: { ...plan.screens, pages: pages.map((p, j) => (j <= i ? { ...p, map: { sections: sectionsOf(p, plan.sketches[p.id] ?? []) } } : unmapped(p))) } });
    lane(when(i), 'screens', 'working', `Mapping pages — ${i + 1} of ${n} mapped`);
  });
  for (let m = 0; m < mappers; m++) {
    const last = Math.max(...mine(m).map((p) => pages.indexOf(p)));
    at(when(last) + 0.1, { type: 'build.agent', id: `map-${m + 1}`, label: `Site map ${m + 1}`, model: 'claude-sonnet-5-5', state: 'done', text: `${mine(m).length} page${mine(m).length === 1 ? '' : 's'} mapped` });
  }
  return when(n - 1) + 0.3;
}

/**
 * The Plan job of an app (a SPEC job): the data model, workflows, screens and look written side by side, the demo
 * data, then the checker. With `prev` it is an edit: it starts from that plan and writes only what differs
 * (`lookOnly`: just a new look). `fail`: the checker keeps finding errors and the job stops. `compiled`: the plan of a
 * Brief whose skeleton compiles (store.ts `fromBrief`): its data model, workflows and look are told within the first
 * second, as spec-run compiles them and takes the Brief's look, and the pages of the site map land as late as ever.
 * The app's database, as spec-run loads it (`loadData`, the Build film of the 2026-11-24 plan-mode design §6.6): the seed
 * lane's words (what older pages read) and each real moment as `spec.db` (creating, pushed once the tables are in, loaded
 * with the demo rows, ready). A compiled plan has its demo rows at once and loads them from 2 s, its tables in a while after
 * (the project's shell, the schema, the push: long enough to watch "Database is being created"), the rows once the demo data's
 * scene has begun (so its "Loading the demo data" plays); any other first plan loads them once its checks pass. `lookAt`: a
 * compiled plan follows the look a LOOK job is still making for its Brief (store.ts `startSpec` lends it the slot, as the
 * worker does): the look is in place at `lookAt` s, and the plan is not done before it; `null`: that job holds, so the plan
 * never is.
 */
export function specRun(plan: Plan, opts: { prev?: Plan; edit?: string; lookOnly?: boolean; fail?: boolean; compiled?: boolean; lookAt?: number | null } = {}): Scripted[] {
  const { prev, lookOnly } = opts;
  const { model } = plan;
  const out: Scripted[] = [];
  let k = 0;
  // `soon(o)`: when it is told, `o` seconds in, or at once (a twentieth of a second after the one before) for a compiled plan
  const soon = (o: number) => (opts.compiled && !prev ? 0.1 + 0.05 * k++ : o);
  const at = (o: number, e: Scripted[1]) => out.push([o, e]);
  const lane = (o: number, l: 'schema' | 'workflows' | 'screens' | 'look' | 'seed' | 'check', state: 'waiting' | 'working' | 'done' | 'failed', text?: string) => at(o, { type: 'lane', lane: l, state, text });
  const wfKey = (w: RawWorkflow) => w.name ?? w.kind;
  const changedEntities = model.entities.filter((e) => !same(e, prev?.model.entities.find((x) => x.model === e.model)));
  const changedFlows = model.workflows.filter((w) => !same(w, prev?.model.workflows.find((x) => wfKey(x) === wfKey(w))));
  const writeData = !lookOnly;

  at(0, { type: 'phase', phase: 'plan', label: 'Reading the brief' });
  if (prev) {
    at(0, { type: 'spec.snapshot', roles: prev.model.roles, entities: prev.model.entities, workflows: prev.model.workflows, look: prev.look, direction: prev.direction.summary, screens: prev.screens });
    at(1, { type: 'note', text: opts.edit ? `Changing the plan: “${opts.edit}”` : 'Designing another look; the data and the pages stay' });
  } else {
    at(0, { type: 'spec.base', erd: baseTables(model.roles.map((r) => r.name)) });
    at(opts.compiled ? 0 : 1, { type: 'note', text: 'Read the approved brief and three golden specs for the house format' });
    at(opts.compiled ? 0 : 1, { type: 'spec.plan', roles: model.roles, entities: model.entities.map((e) => ({ model: e.model, label: e.label, fields: {} })), machines: model.workflows.map((w) => ({ kind: w.kind, name: w.name, subject: w.subject })) });
  }
  at(opts.compiled && !prev ? 0 : 2, { type: 'phase', phase: 'design', label: 'Designing the data and workflows' });
  let t = 3;
  // a compiled plan's lanes say what the worker's say: made from the brief, with no agent (the Build view's agents say "no AI" of them)
  const fromBrief = opts.compiled && !prev;
  // the app's database loaded from `o` s: its tables in `push` s later, the demo rows `rows` s after them
  const tables = model.entities.length;
  const load = (o: number, push: number, rows: number) => {
    lane(o, 'seed', 'working', 'Loading the demo data into the database');
    at(o, { type: 'spec.db', step: 'creating', tables, fresh: true });
    at(o + push, { type: 'spec.db', step: 'pushed', tables });
    at(o + push + rows, { type: 'spec.db', step: 'loaded', tables, rows: plan.seed.rows, people: plan.seed.users });
    lane(o + push + rows, 'seed', 'done', `${plan.seed.rows} rows in the database`);
    at(o + push + rows + 0.05, { type: 'spec.db', step: 'ready' });
    return o + push + rows + 0.05;
  };
  if (fromBrief) {
    // as spec-run's one run: the demo rows made from the Brief at once, then into the app's database
    at(1.2, { type: 'spec.seed', ...plan.seed, skipped: {}, final: true });
    lane(1.25, 'seed', 'done', `${plan.seed.rows} rows · ${plan.seed.users} people · from your brief`);
    load(2, 6, 5);
  }
  if (writeData) {
    lane(soon(2), 'schema', 'working', fromBrief ? 'Preparing your schema from the brief' : 'Writing the tables');
    if (model.workflows.length) lane(soon(2), 'workflows', 'working', fromBrief ? 'Preparing your workflows from the brief' : 'Writing the workflows');
    if (!prev) at(soon(3), { type: 'spec.roles', roles: model.roles });
    for (const e of changedEntities) at(soon((t += 2)), { type: 'spec.entity', op: 'put', model: e.model, entity: e, by: prev ? 'editor' : 'schema' });
    lane(soon(t + 1), 'schema', 'done', `${model.entities.length} tables${fromBrief ? ' · ready from your brief' : ''}`);
    for (const w of changedFlows) at(soon((t += 2)), { type: 'spec.workflow', op: 'put', key: wfKey(w), workflow: w, by: prev ? 'editor' : 'workflows' });
    if (model.workflows.length) lane(soon(t + 1), 'workflows', 'done', `${model.workflows.length} workflow${model.workflows.length === 1 ? '' : 's'}${fromBrief ? ' · ready from your brief' : ''}`);
  }
  // a look still being made for the Brief at Approve (a LOOK job at work): followed, as spec-run follows it (`--prep`), and in place once it is made
  const follows = fromBrief && opts.lookAt !== undefined;
  if (!prev || lookOnly) {
    if (!opts.compiled) lane(2, 'look', 'working', 'Choosing colours and type');   // (the Brief's look is put in place, not chosen)
    if (follows) {
      lane(0.2, 'look', 'working', 'Finishing the look from your brief');
      if (opts.lookAt != null) {
        at(opts.lookAt, { type: 'spec.direction', ...plan.direction });
        at(opts.lookAt, { type: 'spec.look', design: plan.look, direction: plan.direction.summary });
        lane(opts.lookAt, 'look', 'done', 'From your brief');
      }
    } else {
      at(soon(4), { type: 'spec.direction', ...plan.direction });
      at(soon(Math.max(8, t - 2)), { type: 'spec.look', design: plan.look, direction: plan.direction.summary });
      lane(soon(Math.max(8, t - 2) + 1), 'look', 'done', fromBrief ? 'From your brief' : [plan.look.fonts.headingFamily, plan.look.fonts.bodyFamily].filter(Boolean).join(' & '));
    }
  }
  if (!prev) {
    lane(opts.compiled ? 1 : t + 1, 'screens', 'working', 'Planning every page and the way around them');   // a compiled plan's site map is begun at once, and takes as long
    const frame = (t += 3), pages = plan.screens.pages;
    // the planner's draft, live, as it writes (never stored: a page opened later sees the site map when it lands)
    pages.forEach((_, i) => at(Math.max(1.2, frame - 8) + ((Math.min(8, frame - 1.2)) * (i + 1)) / (pages.length + 1), { type: 'spec.draft', kind: 'screens', key: 'screens', value: pages.slice(0, i + 1).map(unmapped) }));
    at(frame, { type: 'spec.screens', plan: { ...plan.screens, pages: pages.map(unmapped) } });
    t = mapping(at, lane, plan, frame);
    lane(t, 'screens', 'done', `${pages.length} pages · ${Object.keys(plan.screens.surfaces).length} areas`);
    // (a compiled plan made its demo rows at the start: its checks come when they always did)
    if (!fromBrief) {
      lane(t + 1, 'seed', 'working', 'Making the demo people');
      at((t += 2), { type: 'spec.seed', ...plan.seed, skipped: {}, final: true });
      lane(t + 1, 'seed', 'done', `${plan.seed.rows} rows · ${plan.seed.users} people`);
    } else t += 2;
  }
  at(t + 1, { type: 'usage', turns: prev ? 6 : 14, costUsd: lookOnly ? 0.31 : prev ? 0.22 : 0.94 });
  at((t += 2), { type: 'phase', phase: 'check', label: 'Checking' });
  lane(t, 'check', 'working', 'Checking');
  if (opts.fail) {
    const first = model.entities[0]?.model ?? 'Record';
    at(t + 2, { type: 'spec.issue', level: 'error', where: '#/backend/entities/0/fields/owner', message: `${first}: the relation "owner" points at a model that doesn't exist` });
    at(t + 2, { type: 'spec.issue', level: 'error', where: `workflows/${model.workflows[0] ? wfKey(model.workflows[0]) : 'flow'}.workflow.json#/transitions/1`, message: 'A move names a state the workflow does not have' });
    at(t + 3, { type: 'spec.check', ok: false, errors: 2, warnings: 0, round: 3 });
    lane(t + 3, 'check', 'failed', '2 problems');
    at(t + 4, { type: 'error', message: 'The checker still finds 2 problems after 3 rounds', phase: 'check' });
    at(t + 4, { type: 'done', ok: false, summary: 'Stopped: the plan still has 2 problems after 3 fix rounds.', gaps: [] });
    return byTime(out);
  }
  at(t + 2, { type: 'spec.issue', level: 'warning', where: '#/backend/entities/0', message: 'No unique key besides the id: duplicates are possible' });
  at(t + 3, { type: 'spec.check', ok: true, errors: 0, warnings: 1, round: 1 });
  lane(t + 3, 'check', 'done', '1 note');
  // any other first plan loads its database once its checks pass, as spec-run does
  let end = !prev && !fromBrief ? load(t + 3.1, 1, 1) + 0.45 : t + 4;
  // a plan following a look still being made ends once it is in place; never while the job making it holds
  if (follows) {
    if (opts.lookAt == null) return byTime(out);
    end = Math.max(end, opts.lookAt + 0.5);
  }
  const said = opts.edit ? EDITS.find(([re]) => re.test(opts.edit!))?.[1] : undefined;
  if (said) { at(end, { type: 'spec.title', title: said.title }); at(end, { type: 'spec.say', text: said.say }); }
  at(end, { type: 'phase', phase: 'done', label: 'Done' });
  at(end, { type: 'done', ok: true, summary: lookOnly ? 'A new look, ready for you to review.' : prev ? said?.say ?? 'The plan is changed and checked.' : `${model.entities.length} tables, ${model.workflows.length} workflow${model.workflows.length === 1 ? '' : 's'}, ${plan.screens.pages.length} pages and a look, ready for you to review.`, gaps: [] });
  return byTime(out);
}

/** What a fixer says about a page it cannot mend (needs-help.html), for the app's owner. */
const WHY: Record<string, string> = { patients: 'appointments don’t keep a room yet' };
/** What the worker says about a build a limit stopped (its `stopReason`: the limits are the settings' defaults). */
const LIMIT = {
  cost: { detail: 'Stopped at the $12 cost limit', reason: 'it reached its $12 limit' },
  time: { detail: 'Stopped at the 45-minute limit', reason: 'it reached its 45-minute limit' },
} as const;

/**
 * The Build job of an app (building.html, needs-help.html): every planned page appears raw, then each in turn is written part
 * by part, checked and (if a fixer is needed) mended before the next one starts, then the gates and the start. The page it
 * begins with is told first (`build.lead`: the plan's, from `buildLead`), unless that page is already made. `ready`: the
 * pages a stopped build had already made (by id), kept as they are. `fail`: the id of a page the fixer cannot mend; the other
 * pages are still written, then the build stops before the checks, resumable. `limit`: the same, but a limit stops the build
 * on that page (nothing failed: it was being written). `after`: the build follows its plan in one run (it starts with it, and
 * hears nothing until the plan's site map has its pages): every event comes that many seconds later. As the worker's: each page
 * has its writer (`w1` …), which sends what it has written live too (`build.draft`), the checker counts the pages ready, the
 * fixer says what it mends, the app's address comes as it starts (`build.app`, with the demo people one can sign in as), and with
 * `shots` (where the prototype draws a page) each page is photographed once it is ready (`build.shot`, as the person who may open it).
 * `app`: where the prototype serves the app while it is built (its mock live app, a path on Studio's own origin, which the events
 * route makes whole): the app then answers as soon as its first page is ready, as the worker's does once a page is real; without
 * one, it answers as the build ends, on `port`.
 */
export function buildRun(plan: Plan, brief: Brief, port: number, opts: { ready?: string[]; fail?: string; fix?: string; limit?: { page: string; kind: 'cost' | 'time' }; after?: number; shots?: string; app?: string } = {}): Scripted[] {
  const pages = plan.screens.pages;
  const kept = new Set(opts.ready ?? []);
  const out: Scripted[] = [];
  const at = (o: number, e: Scripted[1]) => out.push([o + (opts.after ?? 0), e]);
  const sketchOf = (id: string) => plan.sketches[id] ?? [{ k: 'nav' as const }, { k: 'list' as const, n: 4 }];
  const meta = (p: (typeof pages)[number]) => ({ id: p.id, title: p.title, path: p.path, surface: p.surface, roles: p.roles, kind: 'view' as const });
  const fix = opts.fix ?? (pages.some((p) => p.id === 'patients') ? 'patients' : undefined);
  // each page has its writer, as the worker's (`w1` …, named by its page); the checker reads every page as it is written, and says how many are ready
  const writer = (p: (typeof pages)[number]) => `w${pages.indexOf(p) + 1}`;
  const agent = (o: number, id: string, label: string, state: 'waiting' | 'working' | 'done' | 'failed', text: string) => at(o, { type: 'build.agent', id, label, model: id === 'checker' ? 'generator' : 'claude-sonnet-5-5', state, text });
  let ready = 0;
  const checker = (o: number, state: 'working' | 'done' | 'failed' = 'working') => agent(o, 'checker', 'Checker', state, `${ready} of ${pages.length} pages ready`);
  // the demo people, one per role, as the worker's `build.app` lists them (studio/api logins.ts: "Name · Role", the role's own key)
  const roleLabel = (r: string) => plan.model.roles.find((x) => x.name === r)?.label ?? r;
  const logins = plan.seed.demo
    .filter((d, i, all) => d.email && d.password && all.findIndex((x) => x.role === d.role) === i)
    .map((d) => ({ label: `${[d.firstName, d.lastName].filter(Boolean).join(' ') || d.email} · ${roleLabel(d.role)}`, email: d.email, password: d.password, role: d.role }));
  // the mock live app answers once a page is real (the first one ready, or one a stopped build kept)
  let answered = false;
  const live = (o: number) => { if (opts.app && !answered) { answered = true; at(o, { type: 'build.app', webUrl: opts.app, logins }); } };
  // who a page is photographed as: a demo person whose role may open it (its own roles, else its area's), '' signed out (pages-run's rolesFor, simplified)
  const asOf = (p: (typeof pages)[number]) => {
    const access = plan.screens.surfaces[p.surface]?.access ?? 'public';
    const roles = (p.roles || (access === 'public' ? '' : access)).split('|').filter(Boolean);
    return roles.length ? logins.find((l) => roles.includes(l.role))?.email ?? '' : '';
  };

  at(0, { type: 'phase', phase: 'manifest', label: 'Designing the screens' });
  at(0, { type: 'build.plan', tables: plan.model.entities.length, workflows: plan.model.workflows.length, people: plan.seed.users, screens: pages.map((p) => ({ title: p.title, roles: p.roles })) });
  at(0.3, { type: 'build.design', design: plan.look });
  checker(0.4);
  for (const p of pages) at(0.5, { type: 'build.page', op: 'put', ...meta(p), state: 'planned' });
  for (const p of pages) if (!kept.has(p.id)) agent(0.5, writer(p), p.title, 'waiting', '1 page');
  const lead = buildLead(brief, plan.screens);
  if (lead && !kept.has(lead.page)) at(0.55, { type: 'build.lead', page: lead.page, ...(lead.because ? { because: lead.because } : {}) });
  let t = 2;
  for (const p of pages) {
    const sk = sketchOf(p.id), w = writer(p);
    if (kept.has(p.id)) { at(0.6, { type: 'build.page', op: 'put', ...meta(p), sketch: sk, state: 'ready' }); ready++; live(1.6); continue; }
    const len = 3 + 1.5 * sk.length;
    at(t, { type: 'build.page', op: 'put', id: p.id, state: 'writing', by: w });
    agent(t, w, p.title, 'working', `Writing ${p.title}`);
    at(t, { type: 'activity', text: `Writing the ${p.title} page` });
    // what is written so far: stored as the page's sketch, and sent live as its writer's draft
    const part = (k: number, o: number) => {
      at(o, { type: 'build.page', op: 'put', id: p.id, sketch: sk.slice(0, k + 1), state: 'writing', by: w });
      at(o, { type: 'build.draft', page: p.id, title: p.title, writer: w, sketch: sk.slice(0, k + 1) });
    };
    if (p.id === opts.fail || p.id === opts.limit?.page) {   // needs-help.html: its first parts are written, the next one can't be
      const k = Math.max(1, sk.length - 1);
      for (let i = 0; i < k; i++) part(i, t + ((i + 1) / (sk.length + 1)) * len);
      // a page that fails says why when its fixer knew; a limit stops it where it was
      if (p.id === opts.fail) { at(t + len, { type: 'build.page', op: 'put', id: p.id, state: 'failed', errors: 1, ...(WHY[p.id] ? { reason: WHY[p.id] } : {}) }); agent(t + len, w, p.title, 'failed', `Couldn’t finish ${p.title}`); }
      t += len + 0.5;
      continue;
    }
    sk.forEach((_, k) => part(k, t + ((k + 1) / (sk.length + 1)) * len));
    const written = t + len;
    at(written, { type: 'build.page', op: 'put', id: p.id, sketch: sk, state: 'checking' });
    let done = written + 2;
    if (p.id === fix) {
      at(done, { type: 'build.page', op: 'put', id: p.id, state: 'fixing', errors: 2, by: 'fixer' });
      agent(done, 'fixer', 'Fixer', 'working', `Fixing 2 problems on ${p.title}`);
      at(done + 4, { type: 'build.page', op: 'put', id: p.id, state: 'checking' });
      agent(done + 4, 'fixer', 'Fixer', 'done', `Fixed ${p.title}`);
      done += 6;
    }
    at(done, { type: 'build.page', op: 'put', id: p.id, state: 'ready' });
    agent(done, w, p.title, 'done', `Put ${p.title}`);
    ready++;
    checker(done);
    live(done + 1);
    if (opts.shots) at(done + 1.5, { type: 'build.shot', page: p.id, title: p.title, path: p.path, as: asOf(p), url: `${opts.shots}${p.path}` });
    t = done + 0.5;
  }
  if (opts.fail) {
    const p = pages.find((x) => x.id === opts.fail)!;
    at(t, { type: 'error', message: `The ${p.title} page still has 1 type error after 3 fix rounds`, phase: 'check' });
    checker(t, 'failed');
    at(t + 0.5, { type: 'done', ok: false, summary: `Stopped: the ${p.title} page didn’t pass its checks.`, gaps: [], stop: { kind: 'unresolved', resumable: true, ready: pages.length - 1, total: pages.length, detail: `${p.title}: 1 type error`, page: p.id, ...(WHY[p.id] ? { reason: WHY[p.id] } : {}) } });
    return byTime(out);
  }
  if (opts.limit) {
    const p = pages.find((x) => x.id === opts.limit!.page)!, why = LIMIT[opts.limit.kind];
    at(t, { type: 'error', message: why.detail, phase: 'manifest' });
    agent(t, writer(p), p.title, 'failed', `Stopped on ${p.title}`);
    checker(t, 'failed');
    at(t + 0.5, { type: 'done', ok: false, summary: `The build reached its ${opts.limit.kind === 'cost' ? '$12 cost' : '45-minute'} limit — ${pages.length - 1} of ${pages.length} pages are written and kept.`, gaps: [], stop: { kind: opts.limit.kind, resumable: true, ready: pages.length - 1, total: pages.length, detail: why.detail, reason: why.reason } });
    return byTime(out);
  }
  const end = t + 1.5;
  const done = end + 20;
  t = end;
  [0.2, 0.45, 0.7, 1].forEach((f, i) => at(f * end, { type: 'usage', turns: Math.round(9 + 4 * f * pages.length), costUsd: Math.round(1.84 * (i < 3 ? f * 0.6 : 0.62) * 100) / 100 }));
  at(end, { type: 'phase', phase: 'check', label: 'Reviewing every page' });
  at(end, { type: 'activity', text: 'Checking every page against the data' });
  at(end + 4, { type: 'gate', gate: 'check', ok: true, errors: 0, warnings: 3 });
  checker(end + 4, 'done');
  at(end + 5, { type: 'phase', phase: 'seed', label: 'Assembling the app' });
  at(end + 11, { type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: `3 scenarios · ${plan.seed.rows} rows replayed` });
  at(end + 12, { type: 'phase', phase: 'start', label: 'Starting the app' });
  if (!opts.app) at(end + 13, { type: 'build.app', webUrl: `http://localhost:${port}`, logins });
  at(end + 14, { type: 'note', text: `Web on :${port} · API on :${port + 1}` });
  at(done - 2, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 0, detail: `${pages.length * 3} page visits` });
  at(done - 1, { type: 'usage', turns: 12 + 4 * pages.length, costUsd: 1.84 });
  at(done, { type: 'phase', phase: 'done', label: 'Ready' });
  at(done, { type: 'done', ok: true, summary: `All gates green. ${pages.length} pages, ${plan.model.entities.length} tables, ${plan.model.workflows.length} workflow${plan.model.workflows.length === 1 ? '' : 's'}, 3 scenarios of demo data.`, webPort: port, apiPort: port + 1, gaps: [] });
  return byTime(out);
}

/** A page's pictures before and after a change (`shots`: where the prototype draws them, e.g. /api/mock/studio/app-shot/harbour). */
const shotsOf = (shots: string | undefined, pg: { id: string; title: string; path: string }, before: number, after: number): Scripted[] => (shots ? [
  [before, { type: 'change.shot', page: pg.id, title: pg.title, path: pg.path, when: 'before', url: `${shots}${pg.path}?when=before` }],
  [after, { type: 'change.shot', page: pg.id, title: pg.title, path: pg.path, when: 'after', url: `${shots}${pg.path}?when=after` }],
] : []);

/** A change from the App view's chat, step by step. Data the app doesn't keep yet is answered, not changed. */
export function changeRun(prompt: string, page: { id: string; title: string; path: string }, opts: { undo?: boolean; needsData?: string; shots?: string; images?: string[] } = {}): Scripted[] {
  const e = (o: number, ev: JobEvent): Scripted => [o, ev];
  const pg = { id: page.id, title: page.title, path: page.path };
  if (opts.undo) {
    return [
      e(0, { type: 'step', id: 's1', verb: 'update', label: 'Putting the pages back as they were', state: 'run' }),
      e(2, { type: 'step', id: 's1', verb: 'update', label: 'Putting the pages back as they were', state: 'ok' }),
      e(2, { type: 'live', pages: [page.id] }),
      e(3, { type: 'reply', text: `Done: ${page.title} is back as it was before that change.`, title: 'Undo' }),
      e(3, { type: 'done', ok: true, summary: 'Undone.', gaps: [] }),
    ];
  }
  const title = prompt.split(/\s+/).slice(0, 5).join(' ');
  if (opts.needsData) {
    return [
      e(0, { type: 'step', id: 's1', verb: 'read', label: `Read the ${page.title} page`, page: pg, state: 'run' }),
      e(1, { type: 'step', id: 's1', verb: 'read', label: `Read the ${page.title} page`, page: pg, state: 'ok' }),
      e(2, { type: 'reply', text: 'That needs something the app doesn’t keep yet. Change the plan first, then I can show it.', needsSpec: opts.needsData, title }),
      e(2, { type: 'done', ok: true, summary: 'Nothing changed.', gaps: [] }),
    ];
  }
  const step = (o: number, id: string, verb: 'read' | 'edit' | 'check' | 'update', label: string, state: 'run' | 'ok', withPage = true): Scripted =>
    e(o, { type: 'step', id, verb, label, state, ...(withPage ? { page: pg } : {}) });
  // a change with images attached says which one it used: its first sentence, its edit step and its reply
  const named = opts.images?.length ? opts.images.map((l) => `‘${l}’`).join(' and ') : '';
  const edited = named ? `Put ${named} on the ${page.title} page` : `Edited the ${page.title} page`;
  return byTime([
    e(0, { type: 'say', text: named ? `I’ll put ${named} on ${page.title}.` : `I’ll do that on ${page.title}.` }),
    step(1, 's1', 'read', `Read the ${page.title} page`, 'run'), step(2, 's1', 'read', `Read the ${page.title} page`, 'ok'),
    step(3, 's2', 'edit', edited, 'run'), step(6, 's2', 'edit', edited, 'ok'),
    e(6, { type: 'live', pages: [page.id] }),
    step(7, 's3', 'check', `Checked that ${page.title} works`, 'run', false), step(9, 's3', 'check', `Checked that ${page.title} works`, 'ok', false),
    step(9, 's4', 'update', 'Updated your app', 'run', false), step(10, 's4', 'update', 'Updated your app', 'ok', false),
    e(10, { type: 'usage', turns: 5, costUsd: 0.18 }),
    e(10, { type: 'reply', text: named ? `${page.title} now shows ${named}.` : `${page.title} is updated.`, title }),
    e(10, { type: 'done', ok: true, summary: 'Change applied.', gaps: [] }),
    ...shotsOf(opts.shots, pg, 1, 9.5),
  ]);
}

type Pg = { id: string; title: string; path: string };
/**
 * A change made before (studio/design/screens/assets/live-app.js CHANGES): the why, its steps (a step about a page names it),
 * the pages it changed, Studio's sentence and the change's name, done after `took` seconds.
 */
export function madeChange(c: { title: string; sum: string; say: string; steps: [string, 'read' | 'edit' | 'check' | 'update', Pg | null][]; pages: Pg[]; secs: number; took: number; cost: number; turns: number; shots?: string }): Scripted[] {
  const out: Scripted[] = [[0, { type: 'say', text: c.sum }]];
  const gap = (c.took - 1 - c.secs) / c.steps.length;
  c.steps.forEach(([label, verb, page], i) => {
    const t = c.secs + i * gap, at = page ? { page } : {};
    out.push([t, { type: 'step', id: `s${i + 1}`, verb, label, state: 'run', ...at }], [t + gap * 0.9, { type: 'step', id: `s${i + 1}`, verb, label, state: 'ok', ...at }]);
  });
  out.push(
    ...c.pages.map((pg): Scripted => [c.took - 1, { type: 'build.page', op: 'put', id: pg.id, title: pg.title, path: pg.path }]),
    [c.took - 1, { type: 'live', pages: c.pages.length > 1 ? ['*'] : c.pages.map((pg) => pg.id) }],
    [c.took, { type: 'usage', turns: c.turns, costUsd: c.cost }],
    [c.took, { type: 'reply', text: c.say, title: c.title }],
    [c.took, { type: 'done', ok: true, summary: 'Change applied.', gaps: [] }],
    ...(c.pages[0] ? shotsOf(c.shots, c.pages[0], 0, c.took - 1) : []),
  );
  return byTime(out);
}

/**
 * Harbour's changes after its first build, as live.html shows them (live-app.js CHANGES): two yesterday, then a bigger Check in
 * button an hour ago (undone since) and Today first in the front desk's menu nine minutes ago. `ended`: when each landed.
 */
export function harbourChanges(pages: Pg[], shots: string, now = Date.now()) {
  const pg = (id: string) => pages.find((x) => x.id === id)!;
  const today = pg('today'), staff = ['today', 'appointments', 'patients', 'invoices'].map(pg);
  const yesterday = (h: number, m: number) => { const d = new Date(now); d.setDate(d.getDate() - 1); d.setHours(h, m, 0, 0); return d.getTime(); };
  return [
    { prompt: "Show how much we've taken today on the Today page", pagePath: null, ended: yesterday(11, 2), undone: false, script: madeChange({
      title: 'Takings so far on Today', sum: 'Payments are already kept, so this needs no new data.', say: 'The Paid today figure sits beside the visit counts.',
      steps: [['Read the Today page', 'read', today], ['Added Paid today to Today', 'edit', today], ['Checked that Today works', 'check', null], ['Updated your app', 'update', null]],
      pages: [today], secs: 4, took: 44, cost: 0.27, turns: 6, shots }) },
    { prompt: "Show which clinic you're at on every page", pagePath: null, ended: yesterday(17, 30), undone: false, script: madeChange({
      title: 'Clinic name in every page header', sum: 'The header is shared, so one change reaches all four staff pages.', say: 'Every staff page now names its clinic in the title.',
      steps: [['Read the staff pages', 'read', null], ['Added the clinic to the shared header', 'edit', null], ['Checked every staff page works', 'check', null], ['Updated your app', 'update', null]],
      pages: staff, secs: 3, took: 52, cost: 0.42, turns: 7, shots }) },
    { prompt: "Make Check in bigger, it's hard to hit on the touchscreen", pagePath: today.path, ended: now - 65 * 60_000, undone: true, script: madeChange({
      title: 'A bigger Check in button', sum: 'Only waiting patients can be checked in, so only their rows change.', say: 'Waiting patients now have a full-size Check in button.',
      steps: [['Read the Today page', 'read', today], ['Made Check in a full button', 'edit', today], ['Checked that Today works', 'check', null], ['Updated your app', 'update', null]],
      pages: [today], secs: 3, took: 31, cost: 0.18, turns: 4, shots }) },
    { prompt: 'The front desk starts on Today, put it first in their menu', pagePath: null, ended: now - 9 * 60_000, undone: false, script: madeChange({
      title: 'Today leads the front desk menu', sum: "Only the front desk's menu changes. Physios and managers keep theirs.", say: 'The menu now matches where the front desk lands.',
      steps: [['Read the front desk menu', 'read', null], ['Put Today first in the menu', 'edit', null], ['Checked the menus work', 'check', null], ['Updated your app', 'update', null]],
      pages: [today], secs: 2, took: 28, cost: 0.12, turns: 3, shots }) },
  ];
}
