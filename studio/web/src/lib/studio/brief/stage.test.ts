import { beforeAll, describe, expect, test } from 'bun:test';
import { applyPatch, lookKey, type Brief } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';
import { HARBOUR_LOOK } from '@/lib/mock/studio/harbour';
import { BRIEFS, harbourMid } from '@/lib/mock/studio/fixtures';
import { readWhole, scriptTurn } from '@/lib/mock/studio/interview-script';
import { compileSkeleton } from '../skeleton';
import { layoutWorld, type World } from '../theater/world';
import { ROLES_W } from '../theater/film-world';
import { CAN_MAX, glanceOf, roleFacts, says, understood } from './film';
import { FILM, PACE, actsOf, calm, filmless, holdFor, ideaOnly, introOnly, notesOf, piecesOfRef, previewOf, reshapes, sectionsOf, stageOf, still, toldBy, type Stage } from './stage';

/** The Brief view's canvas: what it draws of a Brief (the interview's film), and how a change is played (stage.ts). */

// ELK's bundled build takes a process with `self` and no `document` for a web worker, as bun is (world.test.ts). The film lays no data model out: the whole
// world is (the Build view's), so a stage drawn whole warms it
beforeAll(async () => {
  const self = Object.getOwnPropertyDescriptor(globalThis, 'self');
  delete (globalThis as { self?: unknown }).self;
  try { await layoutWorld({ ...stageOf(BRIEFS.harbour, undefined), regions: undefined }); } finally { if (self) Object.defineProperty(globalThis, 'self', self); }
});

const keyOf = (n: World['nodes'][number]) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);
/** Every key the canvas's pieces read their time by: a node's (a region's, a card's, a table's, the sign-in tables' `base`), a line's. */
const keysOf = (w: World) => new Set([...w.nodes.map(keyOf), ...w.edges.map((e) => e.data.key)]);
/** A Brief with nothing of an app in it yet but its idea (its name, its line, who it is for): what a new project has before Studio reads it. */
const idea = (): Brief => ({ ...BRIEFS.harbour, modules: [], roles: [], records: [], lifecycles: [], screens: [], actions: [], openQuestions: [], skeleton: 0 } as Brief);
/** Harbour's parts, as the interviewer names them (the fixture's may change: the film's tests say their own). */
const PARTS: Brief['modules'] = [
  { key: 'bookings', label: 'Bookings', summary: 'Patients book online and the front desk checks them in', roles: ['patient', 'frontDesk', 'physio'], records: ['appointment', 'patient'] },
  { key: 'clinics', label: 'Clinics', summary: 'The six clinics and their opening hours', roles: ['manager'], records: ['clinic'] },
  { key: 'billing', label: 'Billing', summary: 'What each visit costs and how it was paid', roles: ['frontDesk', 'manager'], records: ['invoice'] },
];
const parted = (b: Brief): Brief => ({ ...b, modules: PARTS.map((m) => ({ ...m, roles: [...m.roles], records: [...m.records] })) });
/** Harbour mid-interview after the scripted answers (interview-script.ts), each by its words. */
function answered(...steps: [question: string, answer: string, suggestions: string[]][]): Brief {
  let b = harbourMid().brief;
  for (const [q, a, s] of steps) b = scriptTurn(b, { id: 'q', text: q, suggestions: s }, a, null, false)!.patches.reduce(applyPatch, b);
  return b;
}
const MISSED: [string, string, string[]] = ['When a patient misses an appointment, what should happen?', 'Ask them to rebook', ['Ask them to rebook', 'Charge a £20 fee', 'Flag them after two']];
const LENGTH: [string, string, string[]] = ['How long is a first appointment?', '45', []];
const FIRST: [string, string, string[]] = ['Is that the right first screen?', 'Yes', ['Yes', 'No']];
const flowOf = (s: Stage) => s.spec.workflows.appointmentFlow;
const NO_LOOK = { was: null, now: null };
/** The times of the reveal's keys that `re` matches. */
const timesOf = (reveal: Record<string, number>, re: RegExp) => Object.entries(reveal).filter(([k]) => re.test(k)).map(([, t]) => t);

describe('what the canvas draws of a Brief', () => {
  test('the film: the app, its people and its modules (its workflows inside them); the data model, the look and the demo data are made, never drawn', () => {
    const s = stageOf(BRIEFS.harbour, undefined);
    expect(s.regions).toEqual(['intro', 'roles', 'workflows']);
    expect(s.spec.wfOrder).toContain('appointmentFlow');
    expect(s.spec.order).toEqual(['Patient', 'Appointment', 'Clinic', 'Invoice']);   // compiled all the same
    const x = sectionsOf(s);
    expect(x.intro).not.toBe('');
    expect(x.modules.size).toBeGreaterThan(0);
    expect([...x.roles.keys()]).toEqual(BRIEFS.harbour.roles.map((r) => r.key));
    expect(x.tables.size + x.pages.size).toBe(0);
    const look = { key: 'not-this-brief', theme: {}, design: {}, tokens: { colors: {} }, direction: { seed: {}, seedIds: {}, summary: '', fromPerson: false, facets: [] } } as unknown as Brief['look'];
    const stale = stageOf({ ...BRIEFS.harbour, look }, undefined);
    expect(stale.regions).toEqual(FILM);   // a look made or being made is not drawn during the interview
    expect(stale.brief?.look).toBeUndefined();   // made for another version of the Brief: not worn
  });

  test('a new project’s Brief is its idea: its app alone, which plays at once from nothing', () => {
    expect(ideaOnly(stageOf(idea(), undefined))).toBe(true);
    expect(ideaOnly(stageOf(BRIEFS.harbour, undefined))).toBe(false);
    const none = sectionsOf(filmless(stageOf(BRIEFS.harbour, undefined)));
    expect(none.intro).toBe('');
    expect(none.modules.size + none.roles.size + none.flows.size + none.lists.size).toBe(0);
  });

  test('without a skeleton the Brief’s own records and lifecycles are drawn', () => {
    const s = stageOf({ ...BRIEFS.harbour, skeleton: 0 } as Brief, undefined);
    expect(s.spec.order).toEqual(['Patient', 'Appointment', 'Clinic', 'Invoice']);
    expect(Object.keys(s.spec.entities.Appointment.fields)).not.toContain('checkedInAt');   // the compiled workflow's stamps are not the Brief's own
    expect(machineStates(s)).toEqual(['BOOKED', 'CHECKED_IN', 'SEEN', 'CANCELLED', 'MISSED']);
  });
});
const machineStates = (s: Stage) => flowOf(s)?.states;

describe('the first whole write', () => {
  test('is one act in the film’s order: the people’s cards, then each module’s card (folded, then open) with its workflows drawn inside it state by state, the camera and a cue on each; every piece is timed', async () => {
    const prev = stageOf(idea(), undefined), next = stageOf(parted(BRIEFS.harbour), undefined);
    const acts = actsOf(prev, next, NO_LOOK);
    expect(acts).toHaveLength(1);
    const [act] = acts;
    expect(act.aim).toEqual({ region: 'roles' });   // the app was drawn already (the idea): its people first
    // then each module's card, the camera on the workflow in Bookings as it draws, and on the cards with nothing inside yet
    expect(act.aims.map(([, a]) => a)).toEqual([{ key: 'lane:bookings' }, { key: 'flow:appointmentFlow' }, { key: 'lane:clinics' }, { key: 'lane:billing' }]);
    // the character goes with each scene: what it says is short, and each cue names the camera's aim it goes with
    expect([...new Set(act.cues!.map((c) => c.scene))]).toEqual(['roles', 'workflows']);
    expect(act.cues!.map((c) => [c.key, c.aim])).toEqual([['role:patient', 0], ['module:bookings', 1], ['flow:appointmentFlow', 2], ['module:clinics', 3], ['module:billing', 4]]);
    expect(act.cues![0].say).toBe('4 kinds of people');
    expect(act.cues![1].say).toBe('Bookings');
    expect(act.cues![2].say).toBe('Booked → Seen');
    for (const c of act.cues!) expect((c.say ?? '').length).toBeLessThanOrEqual(40);
    // nothing shows before its time: every piece of the world is in the reveal, but the app (drawn before)
    const world = await layoutWorld({ ...next, detail: 'simple' });
    expect([...keysOf(world)].filter((k) => !(k in act.reveal)).sort()).toEqual(['intro', 'region:intro']);
    const at = (re: RegExp) => timesOf(act.reveal, re);
    expect(Math.max(...at(/^role:/))).toBeLessThan(Math.min(...at(/^(module|lane|flow|state|move):/)));
    // a module's card comes in folded (its head), is held so a moment, then opens (its body) before its first workflow draws inside it
    expect(act.reveal['lane:bookings'] - act.reveal['module:bookings']).toBeGreaterThanOrEqual(1000);
    expect(act.reveal['lane:bookings']).toBeLessThan(act.reveal['flow:appointmentFlow']);
    // one module after another, in the film's order
    expect(act.reveal['token:appointmentFlow']).toBeLessThan(act.reveal['module:clinics']);
    expect(act.reveal['module:clinics']).toBeLessThan(act.reveal['module:billing']);
    // each scene's pieces come once the camera is there, and the next scene's camera once its last piece is in
    expect(act.aims[0][0]).toBeGreaterThan(Math.max(...at(/^role:/)));
    expect(Math.min(...at(/^module:/))).toBeGreaterThan(act.aims[0][0]);
    // a workflow draws its states along its way through, one by one, then its moves once both ends are there; then a token walks it
    const s = (k: string) => act.reveal[`state:appointmentFlow:${k}`];
    expect(s('BOOKED') < s('CHECKED_IN') && s('CHECKED_IN') < s('SEEN')).toBe(true);
    expect(act.reveal['move:appointmentFlow:BOOKED>CHECKED_IN:checkIn']).toBeGreaterThan(s('CHECKED_IN'));
    expect(act.reveal['token:appointmentFlow']).toBeGreaterThan(Math.max(...at(/^move:appointmentFlow:/)));
    expect(act.ms).toBeGreaterThan(Math.max(...Object.values(act.reveal)));
  });

  test('from nothing (a new project’s idea, Play the film again) the app comes first: its name, its line, its chips, its story', () => {
    const next = stageOf(parted(BRIEFS.harbour), undefined);
    const [act] = actsOf(filmless(next), next, NO_LOOK);
    expect(act.aim).toEqual({ region: 'intro' });
    expect(act.aims.map(([, a]) => a).slice(0, 2)).toEqual([{ region: 'roles' }, { key: 'lane:bookings' }]);
    expect(act.cues![0]).toEqual({ at: act.reveal['intro:name'] + 100, key: 'intro', say: `Meet ${BRIEFS.harbour.app.name}`, scene: 'intro', aim: 0 });
    expect(act.reveal['region:intro']).toBe(act.reveal.intro);
    expect(act.reveal['intro:name']).toBeLessThan(act.reveal['intro:line']);
    expect(Math.max(...timesOf(act.reveal, /^intro/))).toBeLessThan(Math.min(...timesOf(act.reveal, /^(role|module):/)));
    // the app's scene is held to be read before the people's comes: at least `PACE.holdMin` after its last part
    expect(act.aims[0][0] - Math.max(...timesOf(act.reveal, /^intro/))).toBeGreaterThanOrEqual(PACE.holdMin);
    // the people's cards one after another, `PACE.role` apart; a workflow's states `PACE.state` apart; a module's card held folded `PACE.folded`
    const roles = BRIEFS.harbour.roles.map((r) => act.reveal[`role:${r.key}`]);
    expect(roles.slice(1).map((t, i) => t - roles[i])).toEqual(roles.slice(1).map(() => PACE.role));
    expect(act.reveal['state:appointmentFlow:CHECKED_IN'] - act.reveal['state:appointmentFlow:BOOKED']).toBe(PACE.state);
    expect(act.reveal['lane:bookings'] - act.reveal['module:bookings']).toBe(PACE.folded);
    // the idea alone: the app, and nothing else to play
    const only = stageOf(idea(), undefined), [app] = actsOf(filmless(only), only, NO_LOOK);
    expect(app.aim).toEqual({ region: 'intro' });
    expect(app.aims).toEqual([]);
    expect(Object.keys(app.reveal).every((k) => k === 'region:intro' || k.startsWith('intro'))).toBe(true);
  });

  test('a new project plays as it is made: its name, then the person’s idea; Studio’s own line comes as soon as it lands and the idea shrinks over it, then the chips', () => {
    const words = 'yoga booking app for a small studio with classes and memberships';
    const raw = { ...idea(), app: { ...idea().app, oneLiner: words, audience: '' }, context: { ...idea().context, industry: '', scale: '', today: '', goals: '' } } as Brief;
    // the project as it is made: its name, and its line the person's words again
    const made = stageOf(raw, undefined, words);
    expect(ideaOnly(made)).toBe(true);
    expect(understood(made.film!.intro)).toBe(false);
    const [first] = actsOf(filmless(made), made, NO_LOOK);
    expect(Object.keys(first.reveal).filter((k) => k.startsWith('intro:'))).toEqual(['intro:name', 'intro:idea']);
    expect(first.reveal['intro:name']).toBeLessThan(first.reveal['intro:idea']);
    // the idea held to be read (`PACE.holdMin` at the least) once its words have streamed in
    expect(first.ms - first.reveal['intro:idea']).toBeGreaterThanOrEqual(words.split(' ').length * PACE.word + PACE.holdMin);
    // Studio's line lands: a change to the app alone (played at once, BriefCanvas), its line coming in as what Studio understood
    const read = stageOf({ ...raw, app: { ...raw.app, oneLiner: 'Members book yoga classes and manage their memberships online' } } as Brief, undefined, words);
    expect(introOnly(made, read)).toBe(true);
    const [line] = actsOf(made, read, NO_LOOK);
    expect(line.aim).toEqual({ region: 'intro' });
    expect(Object.keys(line.reveal)).toEqual(['intro:line']);
    expect(line.ms).toBeGreaterThanOrEqual(PACE.holdMin);
    // then each field as it is written: its chip, alone; chips that come together `PACE.chip` apart
    const chips = stageOf({ ...read.brief!, app: { ...read.brief!.app, audience: 'Members and teachers' }, context: { ...read.brief!.context, industry: 'Fitness', scale: 'One studio' } } as Brief, undefined, words);
    expect(introOnly(read, chips)).toBe(true);
    const [pop] = actsOf(read, chips, NO_LOOK);
    expect(Object.keys(pop.reveal)).toEqual(['intro:chip:0', 'intro:chip:1', 'intro:chip:2']);
    expect(pop.reveal['intro:chip:1'] - pop.reveal['intro:chip:0']).toBe(PACE.chip);
    // the people written after it are not a change to the app alone: they wait their turn
    expect(introOnly(chips, stageOf({ ...chips.brief!, roles: BRIEFS.harbour.roles } as Brief, undefined, words))).toBe(false);
    // the idea is the person's: read a moment later, it is drawn without playing
    expect(actsOf(stageOf(BRIEFS.harbour, undefined), stageOf(BRIEFS.harbour, undefined, 'An app for our clinics'), NO_LOOK)).toEqual([]);
    // a replay plays it all in that order: the name, the idea, Studio's line, the chips
    const [whole] = actsOf(filmless(chips), chips, NO_LOOK);
    const order = ['intro:name', 'intro:idea', 'intro:line', 'intro:chip:0', 'intro:chip:1', 'intro:chip:2'].map((k) => whole.reveal[k]);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
  });

  test('a scene is held long enough to be read, at the film’s own pace: 60 ms a word, 1.2 to 6 seconds', () => {
    expect(PACE).toMatchObject({ word: 32, chip: 70, fact: 90, card: 70, role: 70, state: 260, folded: 1200, open: 500, fly: [700, 1800], perWord: 60, holdMin: 1200, holdMax: 6000 });
    expect(holdFor(['Bookings'])).toBe(PACE.holdMin);
    expect(holdFor([Array.from({ length: 40 }, () => 'word').join(' ')])).toBe(40 * PACE.perWord);
    expect(holdFor([Array.from({ length: 200 }, () => 'word').join(' ')])).toBe(PACE.holdMax);
  });

  test('the camera stays calm: a change to the app once the film has moved on is drawn in place, never flown back to between the modules; acts on one piece are one', () => {
    const b = parted(BRIEFS.harbour), prev = stageOf(b, undefined);
    const next = stageOf({ ...b, app: { ...b.app, oneLiner: `${b.app.oneLiner} and their invoices` }, modules: b.modules.map((m) => (m.key === 'clinics' ? { ...m, label: 'Sites' } : m)) } as Brief, undefined);
    const acts = actsOf(prev, next, NO_LOOK);
    expect(acts.map((a) => a.aim)).toEqual([{ region: 'intro' }, { key: 'lane:clinics' }]);
    // the camera still on the app (nothing played after it yet): it plays there, then goes on
    expect(calm(acts, { away: false, working: true }).map((a) => a.aim)).toEqual([{ region: 'intro' }, { key: 'lane:clinics' }]);
    // moved on to the modules: the app is drawn in place with them, the camera only where the modules changed
    const calmed = calm(acts, { away: true, working: true });
    expect(calmed.map((a) => a.aim)).toEqual([{ key: 'lane:clinics' }]);
    expect(calmed[0].stage).toBe(acts[1].stage);
    // the app alone once the film has moved on: no act, working or not (drawn as it lands; the camera never goes back to Step 1 on its own)
    const line = stageOf({ ...b, app: { ...b.app, oneLiner: `${b.app.oneLiner} and their invoices` } } as Brief, undefined), alone = actsOf(prev, line, NO_LOOK);
    expect(alone.map((a) => a.aim)).toEqual([{ region: 'intro' }]);
    expect(calm(alone, { away: true, working: true })).toEqual([]);
    expect(calm(alone, { away: true, working: false })).toEqual([]);
    // still on Step 1 (the film has not moved on): the app's change plays there
    expect(calm(alone, { away: false, working: true })).toEqual(alone);
    // two acts on the same piece are one: the second's times after the first's, its stage
    const [x] = acts.slice(1), two = calm([x, { ...x, reveal: { 'module:clinics': 300 }, cues: [] }], { away: true, working: true });
    expect(two).toHaveLength(1);
    expect(two[0].ms).toBe(2 * x.ms);
    expect(two[0].reveal['module:clinics']).toBe(x.ms + 300);
  });

  test('the real run’s first turn (the mock reads its idea whole) is a first write too: its parts worked out from its records', () => {
    const b = readWhole('A booking app for a small dog grooming salon: owners book a slot').reduce(applyPatch, idea());
    const acts = actsOf(stageOf(idea(), undefined), stageOf(b, undefined), NO_LOOK);
    expect(acts).toHaveLength(1);
    expect(acts[0].reveal['flow:bookingFlow']).toBeDefined();
    expect(Object.keys(acts[0].reveal).some((k) => k.startsWith('lane:'))).toBe(true);
    expect(Object.keys(acts[0].reveal).some((k) => k.startsWith('module:'))).toBe(true);
    expect(readWhole('Bookings for dog groomers')).toEqual([]);   // any other idea is read a dimension at a time
  });
});

describe('a later turn plays its change', () => {
  test('the scripted answers change the workflow as a real interview does: a state added, a move taken out, a move’s roles changed; the Brief still compiles', () => {
    const one = answered(MISSED), two = answered(MISSED, LENGTH), three = answered(MISSED, LENGTH, FIRST);
    for (const b of [one, two, three]) expect(compileSkeleton(b)?.ok).toBe(true);
    expect(machineStates(stageOf(one, undefined))).toContain('RESCHEDULED');
    expect(flowOf(stageOf(two, undefined)).transitions?.map((t) => t.action)).not.toContain('markMissed');
    expect(flowOf(stageOf(three, undefined)).transitions?.find((t) => t.action === 'checkIn')?.roles).toBe('PHYSIO|FRONT_DESK');
  });

  test('the camera flies to the workflow the answer changed; the canvas plays the change, the character shows it, and the token walks the new way through; no table is played', () => {
    const prev = stageOf(harbourMid().brief, undefined), next = stageOf(answered(MISSED), undefined);
    const acts = actsOf(prev, next, NO_LOOK);
    expect(acts.map((a) => a.aim)).toEqual([{ key: 'flow:appointmentFlow' }]);
    expect(acts[0].cues).toEqual([{ at: 0, key: 'flow:appointmentFlow', say: 'Changed here', scene: 'workflows', aim: 0 }]);
    expect(acts.at(-1)!.stage).toBe(next);
    expect(acts[0].ms).toBeGreaterThan(900 + 4 * 450);   // the token's walk
  });

  test('a screen added is the Build’s, not the film’s; nothing changed is nothing to play', () => {
    const prev = stageOf(harbourMid().brief, undefined), next = stageOf(answered(MISSED, LENGTH, ['Who should hear when an appointment changes?', 'The patient', ['The patient', 'Front desk', 'The physio', 'Operations manager']], FIRST), undefined);
    const acts = actsOf(prev, next, NO_LOOK);
    expect(acts.map((a) => a.aim)).toEqual([{ key: 'flow:appointmentFlow' }]);   // the workflow the answers changed; My day (a new screen) plays nothing
    expect(actsOf(next, next, NO_LOOK)).toEqual([]);
  });

  test('a later change plays a scene at a time in the film’s order: a person added comes in and is named, then a module renamed is shown where it changed', () => {
    const b = parted(BRIEFS.harbour);
    const renamed = { ...b, modules: b.modules.map((m, i) => (i ? m : { ...m, label: 'Appointments' })) };
    const reception = { ...renamed, roles: [...b.roles, { key: 'reception', label: 'Reception', description: 'Answers the phone and books for callers', staff: true }] } as Brief;
    const next = stageOf(reception, undefined);
    const acts = actsOf(stageOf(b, undefined), next, NO_LOOK);
    expect(acts.map((a) => a.aim)).toEqual([{ region: 'roles' }, { key: 'lane:bookings' }]);
    expect(acts[0].reveal['role:reception']).toBeGreaterThan(0);
    expect(acts[0].cues![0]).toMatchObject({ key: 'role:reception', say: 'New: Reception', scene: 'roles' });
    expect(acts[1].cues).toEqual([{ at: 300, key: 'module:bookings', say: 'Changed here', scene: 'workflows', aim: 0 }]);
    expect(Object.keys(acts[1].reveal)).toEqual([]);   // (a card that changed plays its own change)
    // the people's act gives the canvas the new person and not yet the new name: each scene changes in its own act
    expect(acts[0].stage.film?.roles.map((r) => r.key)).toContain('reception');
    expect(acts[0].stage.film?.modules[0].label).toBe('Bookings');
    expect(acts.at(-1)!.stage).toBe(next);   // the last lands the Brief as it is
  });

  test('a module new to a later change comes in folded and opens, alone: the others are not played again', () => {
    const b = parted(BRIEFS.harbour);
    const more = { ...b, modules: [...b.modules, { key: 'reports', label: 'Reports', summary: 'How the week went', roles: ['manager'], records: [] }] } as Brief;
    const [act, ...rest] = actsOf(stageOf(b, undefined), stageOf(more, undefined), NO_LOOK);
    expect(rest).toEqual([]);
    expect(act.aim).toEqual({ key: 'lane:reports' });
    expect(Object.keys(act.reveal).sort()).toEqual(['lane:reports', 'module:reports']);
    expect(act.reveal['lane:reports']).toBeGreaterThan(act.reveal['module:reports']);
    expect(act.cues![0]).toMatchObject({ key: 'module:reports', say: 'New: Reports', scene: 'workflows' });
  });

  test('a scene that comes whole in a later change says what it is, as the first write does: the people written in a call after the parts; names too long to say are counted', () => {
    const b = parted(BRIEFS.harbour), parts = { ...b, roles: [], records: [], lifecycles: [], actions: [], screens: [], skeleton: 0 } as Brief;
    const [act, ...rest] = actsOf(stageOf(parts, undefined), stageOf({ ...parts, roles: b.roles }, undefined), NO_LOOK);
    expect(rest).toEqual([]);
    expect(act.aim).toEqual({ region: 'roles' });
    expect(act.cues).toEqual([{ at: act.reveal['role:patient'] + 150, key: 'role:patient', say: '4 kinds of people', scene: 'roles', aim: 0 }]);
    expect(says.added(['Reception'], 'role')).toBe('New: Reception');
    expect(says.added(['Evening cleaning contractor', 'Weekend reception cover'], 'role')).toBe('2 new kinds of people');
    expect(says.added(['Send every patient a reminder the day before'], 'action')).toBe('A new action');
  });

  test('a workflow new to a later change draws inside its module’s card (drawn already), the stage given its line and its part; then a card’s new one-step action', () => {
    const none = { ...parted(BRIEFS.harbour), lifecycles: [], skeleton: 0 } as Brief;
    const flows = { ...parted(BRIEFS.harbour), skeleton: 0 } as Brief;
    const action = { ...flows, actions: [{ key: 'sendReminder', label: 'Send a reminder', record: 'appointment', roles: ['frontDesk'] }] } as Brief;
    const acts = actsOf(stageOf(none, undefined), stageOf(action, undefined), NO_LOOK);
    expect(acts.map((a) => a.aim)).toEqual([{ key: 'flow:appointmentFlow' }, { key: 'lane:bookings' }]);
    const [draw, list] = acts;
    // (the modules' cards were drawn before the workflow: it draws inside its card)
    expect(Object.keys(draw.reveal).filter((k) => /^(region|lane|module):/.test(k))).toEqual([]);
    expect(draw.reveal['flow:appointmentFlow']).toBeGreaterThan(0);
    expect(draw.cues!.map((c) => [c.key, c.say])).toEqual([['flow:appointmentFlow', 'Booked → Seen']]);
    expect(draw.stage.film?.flows.appointmentFlow?.module).toBe('bookings');
    expect(draw.stage.film?.actions).toEqual([]);   // (the action comes in its own act)
    // (the lane is drawn by then: the camera flies to it first, and the list comes in as the world lands)
    expect(list.reveal).toEqual({ 'flows:bookings': 300 });
    expect(list.cues).toEqual([{ at: 450, key: 'flows:bookings', say: 'New: Send a reminder', scene: 'workflows', aim: 0 }]);
  });

  test('the app’s scene: a line that only gained a full stop plays nothing; a new name says so; words it gained come in', () => {
    const b = parted(BRIEFS.harbour), s = stageOf(b, undefined);
    const stop = { ...b, app: { ...b.app, oneLiner: `${b.app.oneLiner.replace(/[.\s]+$/, '')}.` } };
    const bare = { ...b, app: { ...b.app, oneLiner: b.app.oneLiner.replace(/[.\s]+$/, '') } };
    expect(actsOf(stageOf(bare, undefined), stageOf(stop, undefined), NO_LOOK)).toEqual([]);
    const [named] = actsOf(s, stageOf({ ...b, app: { ...b.app, name: 'Harbour' } }, undefined), NO_LOOK);
    expect(named.aim).toEqual({ region: 'intro' });
    expect(named.cues![0].say).toBe('Now called Harbour');
    const quiet = { ...b, app: { ...b.app, audience: '' } };
    const [chip] = actsOf(stageOf(quiet, undefined), s, NO_LOOK);
    expect(Object.keys(chip.reveal)).toEqual(['intro:chip:0']);   // only what it gained comes in
  });

  test('the film shows no look: a look made for the Brief plays its own act only where the look is drawn (the Build view’s world), and one worn already does not play again', () => {
    const s = stageOf(BRIEFS.harbour, undefined);
    expect(actsOf(s, s, { was: null, now: '{"colors":{}}' })).toEqual([]);
    const all: Stage = { ...s, regions: undefined };
    const [act] = actsOf(all, all, { was: null, now: '{"colors":{}}' });
    expect(act.aim).toEqual({ region: 'look' });
    expect(act.reveal['look:swatch:background']).toBeLessThan(act.reveal['look:wash']);
    expect(actsOf(all, all, { was: '{"colors":{}}', now: '{"colors":{}}' })).toEqual([]);
  });

  test('reduced motion: the same acts as end states, the camera cutting, each cue with its cut', () => {
    const [act] = still(actsOf(stageOf(idea(), undefined), stageOf(parted(BRIEFS.harbour), undefined), NO_LOOK));
    expect(act.reveal).toEqual({});
    expect(act.aims.map(([t]) => t)).toEqual([900, 1800, 2700, 3600]);
    expect(act.cues!.map((c) => c.at)).toEqual([0, 900, 1800, 2700, 3600]);
    expect(act.ms).toBe(4500);
  });
});

describe('an answer’s preview', () => {
  test('what it adds or changes is a ghost, what it takes out stays drawn and is marked gone; an answer that changes nothing drawn is no preview', () => {
    const real = stageOf(harbourMid().brief, undefined);
    const p = previewOf(real, stageOf(answered(MISSED, LENGTH), undefined))!;
    expect(p.marks['state:appointmentFlow:RESCHEDULED']).toBe('ghost');
    expect(p.marks['move:appointmentFlow:BOOKED>MISSED:markMissed']).toBe('gone');
    expect(p.marks['move:appointmentFlow:BOOKED>MISSED:noShow']).toBe('ghost');
    expect(p.marks['table:Appointment']).toBeUndefined();   // the film draws no table
    expect(p.marks['state:appointmentFlow:BOOKED']).toBeUndefined();
    expect(flowOf(p.stage).transitions?.map((t) => t.action)).toContain('markMissed');   // drawn where it is
    const rule = applyPatch(harbourMid().brief, { path: 'rules.-', value: { text: 'Invoices are numbered', kind: 'validation' } });
    expect(previewOf(real, stageOf(rule, undefined))).toBeNull();
  });
});

describe('the brief and the canvas name the same things', () => {
  test('a mention lands on its pieces (the film’s first), and a piece on what tells it', () => {
    const b = parted(BRIEFS.harbour);
    expect(piecesOfRef(b, 'page:my-day')).toEqual(['page:my-day', 'role:physio']);   // the people who start there
    expect(piecesOfRef(b, 'rec:appointment')).toEqual(['flow:appointmentFlow', 'module:bookings', 'table:Appointment']);
    expect(piecesOfRef(b, 'rec:clinic')).toEqual(['module:clinics', 'table:Clinic']);
    expect(piecesOfRef(b, 'role:physio')).toEqual(['role:physio', 'area:physio', 'page:my-day', 'page:appointments', 'page:sign-in']);
    expect(piecesOfRef(b, 'module:billing')).toEqual(['module:billing', 'lane:billing']);
    expect(toldBy(b, 'intro')).toEqual({ lines: ['oneLiner'], refs: [] });
    expect(toldBy(b, 'role:frontDesk')).toEqual({ lines: ['role-frontDesk'], refs: ['role:frontDesk'] });
    expect(toldBy(b, 'module:bookings')).toEqual({ lines: [], refs: ['rec:appointment', 'rec:patient'] });
    expect(toldBy(b, 'flows:bookings')).toEqual(toldBy(b, 'lane:bookings'));   // a lane's one-step actions are told with its part
    expect(toldBy(b, 'page:my-day')).toEqual({ lines: ['screen-my-day'], refs: ['page:my-day'] });
    expect(toldBy(b, 'table:Clinic')).toEqual({ lines: [], refs: ['rec:clinic'] });
    expect(toldBy(b, 'move:appointmentFlow:BOOKED>CHECKED_IN:checkIn')).toEqual({ lines: ['flow-appointment'], refs: [] });
    expect(toldBy(b, 'area:frontDesk')).toEqual({ lines: [], refs: ['role:frontDesk'] });
  });

  test('a note for the question being asked and for each the brief holds open, on the film’s card it is about, the asked one first; a question about a person on their card; none for what is not drawn', () => {
    const b = parted(harbourMid().brief), drawn = new Set(['intro', 'module:bookings', 'module:clinics', 'module:billing', 'role:patient', 'role:frontDesk', 'role:physio', 'role:manager', 'flow:appointmentFlow']);
    const has = (k: string) => drawn.has(k);
    const notes = notesOf(b, { text: 'When a patient misses an appointment, what should happen?', label: 'If they miss it?', about: 'page:today' }, has);
    expect(notes.map((n) => [n.id, n.key, n.label, n.asking])).toEqual([
      ['q-open', 'role:frontDesk', 'If they miss it?', true],   // Today is where the front desk starts
      ['q-0', 'module:clinics', 'Who hears about changes?', false],
      ['q-1', 'module:billing', 'Their first screen?', false],
    ]);
    expect(notesOf(b, { text: 'What should a physio see first?', about: 'role:physio' }, has)[0]).toMatchObject({ id: 'q-open', key: 'role:physio' });
    expect(notesOf(b, { text: 'Anything else?', about: 'page:nowhere' }, has).map((n) => n.id)).toEqual(['q-0', 'q-1']);
  });
});

describe('a preview keeps what is real where it is', () => {
  test('a person the answer adds comes in among the people: every other piece of the film keeps its box', async () => {
    const real = stageOf(parted(harbourMid().brief), undefined);
    const ghost = stageOf(applyPatch(parted(harbourMid().brief), { path: 'roles.-', value: { key: 'reception', label: 'Reception', description: 'Answers the phone', staff: true } }), undefined);
    const p = previewOf(real, ghost)!;
    expect(p.marks['role:reception']).toBe('ghost');
    const a = await layoutWorld({ ...real, detail: 'simple' }), b = await layoutWorld({ ...p.stage, detail: 'simple' }, a.reserve);
    const at = (w: World) => new Map(w.nodes.filter((n) => n.type !== 'region' && n.type !== 'role').map((n) => [keyOf(n), `${Math.round(n.position.x)},${Math.round(n.position.y)}`]));
    const before = at(a), after = at(b);
    expect([...before].filter(([k, xy]) => after.get(k) !== xy).map(([k]) => k)).toEqual([]);
  });
});

describe('the Brief’s world is laid out wide, whatever the pane', () => {
  test('row one the film’s scenes in their places, then the workflows; nothing over anything; no data model, site map or look', async () => {
    const look = { key: 'k', theme: {}, design: {}, tokens: { colors: {} }, direction: { seed: {}, seedIds: {}, summary: '', fromPerson: false, facets: [] } } as unknown as Brief['look'];
    const w = await layoutWorld({ ...stageOf(parted({ ...BRIEFS.harbour, look }), undefined), detail: 'simple' });
    const r = w.regions;
    expect(Object.keys(r).sort()).toEqual(['intro', 'roles', 'workflows']);
    const row = [r.intro!, r.roles!, r.workflows!];
    expect(row.map((x) => x.y)).toEqual([0, 0, 0]);
    expect(r.intro!.x).toBe(0);
    for (let i = 1; i < row.length; i++) expect(row[i - 1].x + row[i - 1].width).toBeLessThan(row[i].x);
    // the scenes' places are fixed (a scene written later never moves the next): the modules start where the people's scene ends, whoever is in it
    expect(r.workflows!.x - r.roles!.x).toBe(ROLES_W + 260);
    // every module has its card: its head (`module:<key>`) on its body's top
    for (const m of PARTS) {
      const head = w.nodes.find((n) => n.data.key === `module:${m.key}`), body = w.nodes.find((n) => n.data.key === `lane:${m.key}`);
      expect(head && body && head.position).toEqual(body?.position);
    }
    expect(w.nodes.some((n) => n.type === 'table' || n.type === 'page' || n.type === 'look')).toBe(false);
  });
});

describe('each app looks like itself: its brand on its poster, its people as profiles', () => {
  /** A look made for `b`, as the LOOK job writes it: its brand, its art (a long rule first, then a square mark) and its tokens. */
  const lookFor = (b: Brief) => ({
    key: lookKey(b), theme: {}, design: {}, tokens: HARBOUR_LOOK,
    brand: { name: b.app.name, tagline: 'Physio, booked and billed', logoIcon: 'Stethoscope' },
    art: {
      idea: 'A clinic day is one long appointment strip: each visit a slot that fills as the day goes.',
      signature: [
        { name: 'strip', drawing: { el: 'drawing', viewBox: '0 0 120 24', shapes: [{ kind: 'line', x1: 0, y1: 12, x2: 120, y2: 12, stroke: 'border' }] } },
        { name: 'slot', drawing: { el: 'drawing', viewBox: '0 0 96 96', shapes: [{ kind: 'rect', x: 8, y: 8, width: 80, height: 80, rx: 12, fill: 'card', stroke: 'primary' }, { kind: 'blink' }] } },
      ],
    },
    direction: { seed: {}, seedIds: {}, summary: '', fromPerson: false, facets: [], source: { kind: 'new', text: '' } },
  }) as unknown as Brief['look'];

  test('the look lands in place: the poster wears it and nothing plays again; a replay brings the brand in after the name, the facts and the story after Studio’s line', () => {
    const b = parted(BRIEFS.harbour), was = stageOf(b, undefined), now = stageOf({ ...b, look: lookFor(b) }, undefined);
    expect(was.film!.intro.brand).toBeNull();
    const brand = now.film!.intro.brand!;
    expect(brand.tagline).toBe('Physio, booked and billed');
    // its mark: the first drawing about as tall as it is wide (a long rule is no mark), its shapes the kinds a drawing has
    expect(brand.mark).toEqual({ viewBox: '0 0 96 96', shapes: [{ kind: 'rect', x: 8, y: 8, width: 80, height: 80, rx: 12, fill: 'card', stroke: 'primary' }] });
    expect(brand.concept).toBe('A clinic day is one long appointment strip');
    // the look is not what the app's scene plays: the band washes in place, the world laid out again for its tagline
    expect(actsOf(was, now, NO_LOOK)).toEqual([]);
    expect(reshapes(was, now, 'simple')).toBe(true);
    // a look made for another version of the Brief is not worn
    expect(stageOf({ ...b, look: { ...lookFor(b)!, key: 'another' } }, undefined).film!.intro.brand).toBeNull();
    const [act] = actsOf(filmless(now), now, NO_LOOK);
    const order = ['intro:name', 'intro:brand', 'intro:line', 'intro:chip:0', 'intro:chip:2', 'intro:story'].map((k) => act.reveal[k]);
    expect(order.every((t) => Number.isFinite(t))).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    // (the poster is every project's: no counts, no design idea on it, 2026-11-27 motion contract §3.4)
    expect(act.reveal['intro:stats']).toBeUndefined();
    expect(act.reveal['intro:design']).toBeUndefined();
  });

  test('the poster closes on the app’s story, after its facts: the people still come after it, and what the Brief counts grows nothing on it', () => {
    const b = parted(BRIEFS.harbour);
    expect(glanceOf(stageOf(b, undefined).film!.intro).map((g) => `${g.n} ${g.label}`)).toEqual(['3 modules', '4 kinds of people', '1 workflow', '8 pages']);
    expect(glanceOf(stageOf(idea(), undefined).film!.intro)).toEqual([]);
    // the people written after a poster drawn whole: the camera goes to them (nothing of the poster plays again for what the Brief counts)
    const [first] = actsOf(stageOf(idea(), undefined), stageOf(b, undefined), NO_LOOK);
    expect(first.aim).toEqual({ region: 'roles' });
    expect(Object.keys(first.reveal).some((k) => k.startsWith('intro'))).toBe(false);
    // the first write of a new project, which plays the poster anyway (Studio's line, its facts): its story comes in with them, after the facts
    const bare = { ...idea(), app: { ...idea().app, audience: '' }, context: { ...idea().context, industry: '', scale: '', today: '', goals: '' } } as Brief;
    const [whole] = actsOf(stageOf(bare, undefined, 'clinic bookings'), stageOf(b, undefined, 'clinic bookings'), NO_LOOK);
    expect(whole.aim).toEqual({ region: 'intro' });
    expect(whole.reveal['intro:story']).toBeGreaterThan(Math.max(...[0, 1, 2].map((i) => whole.reveal[`intro:chip:${i}`])));
    expect(whole.reveal['role:patient']).toBeGreaterThan(whole.reveal['intro:story']);
  });

  test('while Studio makes the look, the poster says so (not once it has landed)', () => {
    const b = parted(BRIEFS.harbour), job = { id: 'j', kind: 'LOOK', status: 'RUNNING', prompt: null } as unknown as Job;
    expect(stageOf(b, [job]).film!.intro.designing).toBe(true);
    expect(stageOf(b, undefined).film!.intro.designing).toBe(false);
    expect(stageOf({ ...b, look: lookFor(b) }, [job]).film!.intro.designing).toBe(false);
  });

  test('a person is a profile: their demo person, what their sign-in asks, where they start and how many more pages, the modules numbered as Step 3, and all they can do counted', () => {
    const base = parted(BRIEFS.harbour);
    const b = {
      ...base,
      access: { ...base.access, signUp: [{ role: 'patient', how: 'self' }, { role: 'frontDesk', how: 'invite' }], inviteBy: ['manager'], verifyEmail: true, twoFactor: 'offered', requireFor: ['frontDesk'] },
      actions: ['Send a reminder', 'Print the day', 'Take a payment', 'Refund'].map((label, i) => ({ key: `a${i}`, label, roles: ['frontDesk'] })),
    } as Brief;
    const film = stageOf(b, undefined).film!, desk = film.roles.find((r) => r.key === 'frontDesk')!, patient = film.roles.find((r) => r.key === 'patient')!;
    expect(desk.persona?.name).toBe('Priya Shah');
    expect(desk.works.map((w) => `${w.n} ${w.label}`)).toEqual(['1 Bookings', '3 Billing']);
    const facts = new Map(roleFacts(desk).map((f) => [f.kind, f]));
    // (no two-factor badge: generated apps have none, whatever an older brief asks)
    expect(facts.get('gets')).toMatchObject({ text: 'Invited by the operations manager' });
    expect(facts.get('gets')?.items ?? []).not.toContain('Two-step sign-in');
    expect(facts.get('works')?.items).toEqual(['01 Bookings', '03 Billing']);
    // all they do: the first `CAN_MAX` as chips, the rest counted (none dropped unsaid)
    const can = facts.get('can')!;
    expect(desk.does).toHaveLength(7);
    expect([can.items.length, can.more]).toEqual([CAN_MAX, 7 - CAN_MAX]);
    // (no email to confirm: a person who signs up is in at once, whatever an older brief asks)
    expect(roleFacts(patient).find((f) => f.kind === 'gets')).toMatchObject({ text: 'Signs up on their own', items: [] });
    // where they start, and how many more pages they use
    const start = facts.get('starts');
    if (desk.landsOn) expect(start).toMatchObject({ text: desk.landsOnTitle, more: desk.pages - 1 });
  });
});
