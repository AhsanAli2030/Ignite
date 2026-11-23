import { beforeAll, describe, expect, test } from 'bun:test';
import { applyPatch, type Brief } from 'studio-shared';
import { BRIEFS, harbourMid } from '@/lib/mock/studio/fixtures';
import { readWhole, scriptTurn } from '@/lib/mock/studio/interview-script';
import { compileSkeleton } from '../skeleton';
import { layoutWorld, type World } from '../theater/world';
import { actsOf, notesOf, piecesOfRef, previewOf, sectionsOf, stageOf, still, toldBy, type Stage } from './stage';

/** The Brief view's canvas: what it draws of a Brief, and how a change is played (stage.ts). */

// ELK's bundled build takes a process with `self` and no `document` for a web worker, as bun is (world.test.ts)
beforeAll(async () => {
  const self = Object.getOwnPropertyDescriptor(globalThis, 'self');
  delete (globalThis as { self?: unknown }).self;
  try { await layoutWorld(stageOf(BRIEFS.harbour, undefined)); } finally { if (self) Object.defineProperty(globalThis, 'self', self); }
});

const keyOf = (n: World['nodes'][number]) => ('key' in n.data ? n.data.key : n.type === 'region' ? `region:${n.data.region}` : n.id);
/** Every key the canvas's pieces read their time by: a node's (a region's, a table's, the sign-in tables' `base`), a line's. */
const keysOf = (w: World) => new Set([...w.nodes.map(keyOf), ...w.edges.map((e) => e.data.key)]);
/** A Brief with nothing of an app in it yet: what a new project has before Studio reads its idea. */
const idea = (): Brief => ({ ...BRIEFS.harbour, roles: [], records: [], lifecycles: [], screens: [], actions: [], openQuestions: [], skeleton: 0 } as Brief);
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

describe('what the canvas draws of a Brief', () => {
  test('the skeleton compiled; the look and the demo data only once a look is made or being made, and worn only when it is this Brief’s', () => {
    const s = stageOf(BRIEFS.harbour, undefined);
    expect(s.spec.wfOrder).toContain('appointmentFlow');
    expect(s.spec.order).toEqual(['Patient', 'Appointment', 'Clinic', 'Invoice']);
    expect(s.regions).toEqual(['workflows', 'data', 'pages']);
    const look = { key: 'not-this-brief', theme: {}, design: {}, tokens: { colors: {} }, direction: { seed: {}, seedIds: {}, summary: '', fromPerson: false, facets: [] } } as unknown as Brief['look'];
    const stale = stageOf({ ...BRIEFS.harbour, look }, undefined);
    expect(stale.regions).toEqual(['workflows', 'data', 'pages', 'look']);
    expect(stale.brief?.look).toBeUndefined();   // made for another version of the Brief: not worn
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
  test('is played workflows, then tables, then the site map: every piece the canvas draws is timed, in that order, with the camera on each region', async () => {
    const prev = stageOf(idea(), undefined), next = stageOf(BRIEFS.harbour, undefined);
    const acts = actsOf(prev, next, { was: null, now: null });
    expect(acts).toHaveLength(1);
    const [act] = acts;
    expect(act.aim).toEqual({ key: 'flow:appointmentFlow' });   // close on the workflow as it draws
    expect(act.aims.map(([, a]) => a)).toEqual([{ region: 'data' }, { region: 'pages' }]);   // then the data model, then the site map
    // nothing shows before its time: every piece of the world is in the reveal (the look and the demo data are not drawn yet)
    const world = await layoutWorld({ ...next, detail: 'simple' });
    expect([...keysOf(world)].filter((k) => !(k in act.reveal))).toEqual([]);
    const at = (re: RegExp) => Object.entries(act.reveal).filter(([k]) => re.test(k)).map(([, t]) => t);
    expect(Math.max(...at(/^(state|move|flow):/))).toBeLessThan(Math.min(...at(/^table:/)));
    expect(Math.max(...at(/^(table:|rel:|base$)/))).toBeLessThan(Math.min(...at(/^(page|area):/)));
    // a workflow draws its states along its way through, one by one, then its moves once both ends are there; then a token walks it
    const s = (k: string) => act.reveal[`state:appointmentFlow:${k}`];
    expect(s('BOOKED') < s('CHECKED_IN') && s('CHECKED_IN') < s('SEEN')).toBe(true);
    expect(act.reveal['move:appointmentFlow:BOOKED>CHECKED_IN:checkIn']).toBeGreaterThan(s('CHECKED_IN'));
    expect(act.reveal['token:appointmentFlow']).toBeGreaterThan(Math.max(...at(/^move:appointmentFlow:/)));
    expect(act.ms).toBeGreaterThan(Math.max(...Object.values(act.reveal)));
  });

  test('the real run’s first turn (the mock reads its idea whole) is a first write too', () => {
    const b = readWhole('A booking app for a small dog grooming salon: owners book a slot').reduce(applyPatch, idea());
    const acts = actsOf(stageOf(idea(), undefined), stageOf(b, undefined), { was: null, now: null });
    expect(acts).toHaveLength(1);
    expect(acts[0].reveal['flow:bookingFlow']).toBeDefined();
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

  test('the camera flies to the workflow the answer changed; the canvas plays the change and the token walks the new way through; then the tables, then the pages', () => {
    const prev = stageOf(harbourMid().brief, undefined), next = stageOf(answered(MISSED), undefined);
    const acts = actsOf(prev, next, { was: null, now: null });
    expect(acts.map((a) => a.aim)).toEqual([{ key: 'flow:appointmentFlow' }, { region: 'data', focus: 'Appointment' }]);   // its new state stamps the appointment
    // the first act changes the workflow only; the last lands everything
    expect(sectionsOf(acts[0].stage).flows.get('appointmentFlow')).toBe(sectionsOf(next).flows.get('appointmentFlow'));
    expect(sectionsOf(acts[0].stage).tables.get('Appointment')).toBe(sectionsOf(prev).tables.get('Appointment'));
    expect(acts.at(-1)!.stage).toBe(next);
    expect(acts[0].ms).toBeGreaterThan(900 + 4 * 450);   // the token's walk
  });

  test('a page added is flown to its area; nothing changed is nothing to play', () => {
    const prev = stageOf(harbourMid().brief, undefined), next = stageOf(answered(MISSED, LENGTH, ['Who should hear when an appointment changes?', 'The patient', ['The patient', 'Front desk', 'The physio', 'Operations manager']], FIRST), undefined);
    const acts = actsOf(prev, next, { was: null, now: null });
    expect(acts.at(-1)!.aim).toEqual({ region: 'pages' });   // My day: a new area for physios
    expect(actsOf(next, next, { was: null, now: null })).toEqual([]);
  });

  test('a look made for the Brief plays its own act (the swatches, the type, the wash; the rows, the people), and a look worn already does not play again', () => {
    const s = stageOf(BRIEFS.harbour, undefined);
    const [act] = actsOf(s, s, { was: null, now: '{"colors":{}}' });
    expect(act.aim).toEqual({ region: 'look' });
    expect(act.reveal['look:swatch:background']).toBeLessThan(act.reveal['look:wash']);
    expect(actsOf(s, s, { was: '{"colors":{}}', now: '{"colors":{}}' })).toEqual([]);
  });

  test('reduced motion: the same acts as end states, the camera cutting', () => {
    const acts = still(actsOf(stageOf(idea(), undefined), stageOf(BRIEFS.harbour, undefined), { was: null, now: null }));
    expect(acts[0].reveal).toEqual({});
    expect(acts[0].aims.map(([t]) => t)).toEqual([900, 1800]);
  });
});

describe('an answer’s preview', () => {
  test('what it adds or changes is a ghost, what it takes out stays drawn and is marked gone; an answer that changes nothing drawn is no preview', () => {
    const real = stageOf(harbourMid().brief, undefined);
    const p = previewOf(real, stageOf(answered(MISSED, LENGTH), undefined))!;
    expect(p.marks['state:appointmentFlow:RESCHEDULED']).toBe('ghost');
    expect(p.marks['move:appointmentFlow:BOOKED>MISSED:markMissed']).toBe('gone');
    expect(p.marks['move:appointmentFlow:BOOKED>MISSED:noShow']).toBe('ghost');
    expect(p.marks['table:Appointment']).toBe('ghost');
    expect(p.marks['state:appointmentFlow:BOOKED']).toBeUndefined();
    expect(flowOf(p.stage).transitions?.map((t) => t.action)).toContain('markMissed');   // drawn where it is
    const rule = applyPatch(harbourMid().brief, { path: 'rules.-', value: { text: 'Invoices are numbered', kind: 'validation' } });
    expect(previewOf(real, stageOf(rule, undefined))).toBeNull();
  });
});

describe('the brief and the canvas name the same things', () => {
  test('a mention lands on its pieces, and a piece on what tells it', () => {
    const b = BRIEFS.harbour;
    expect(piecesOfRef(b, 'page:my-day')).toEqual(['page:my-day']);
    expect(piecesOfRef(b, 'rec:appointment')).toEqual(['table:Appointment', 'flow:appointmentFlow']);
    expect(piecesOfRef(b, 'role:physio')).toEqual(['area:physio', 'page:my-day', 'page:appointments', 'page:sign-in']);
    expect(toldBy(b, 'page:my-day')).toEqual({ lines: ['screen-my-day'], refs: ['page:my-day'] });
    expect(toldBy(b, 'table:Clinic')).toEqual({ lines: [], refs: ['rec:clinic'] });
    expect(toldBy(b, 'move:appointmentFlow:BOOKED>CHECKED_IN:checkIn')).toEqual({ lines: ['flow-appointment'], refs: [] });
    expect(toldBy(b, 'area:frontDesk')).toEqual({ lines: [], refs: ['role:frontDesk'] });
  });

  test('a note for the question being asked and for each the brief holds open, on the piece it is about, the asked one first; none for what is not drawn', () => {
    const b = harbourMid().brief, drawn = new Set(['page:today', 'page:appointments', 'page:patients', 'table:Appointment']);
    const notes = notesOf(b, { text: 'When a patient misses an appointment, what should happen?', label: 'If they miss it?', about: 'page:today' }, (k) => drawn.has(k));
    expect(notes.map((n) => [n.id, n.key, n.label, n.asking])).toEqual([
      ['q-open', 'page:today', 'If they miss it?', true],
      ['q-0', 'page:appointments', 'Who hears about changes?', false],
      ['q-1', 'page:patients', 'Their first screen?', false],
    ]);
    expect(notesOf(b, { text: 'Anything else?', about: 'page:nowhere' }, (k) => drawn.has(k)).map((n) => n.id)).toEqual(['q-0', 'q-1']);
  });
});

describe('a preview keeps what is real where it is', () => {
  test('a screen the answer adds in an area of its own goes after the real areas: every real piece keeps its box', async () => {
    const real = stageOf(harbourMid().brief, undefined);
    const ghost = stageOf(applyPatch(harbourMid().brief, { path: 'screens.-', value: { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order', kind: 'list' } }), undefined);
    const p = previewOf(real, ghost)!;
    expect(p.marks['page:my-day']).toBe('ghost');
    const a = await layoutWorld({ ...real, detail: 'simple' }), b = await layoutWorld({ ...p.stage, detail: 'simple' }, a.reserve);
    const at = (w: World) => new Map(w.nodes.filter((n) => n.type !== 'region').map((n) => [keyOf(n), `${Math.round(n.position.x)},${Math.round(n.position.y)}`]));
    const before = at(a), after = at(b);
    expect([...before].filter(([k, xy]) => after.get(k) !== xy).map(([k]) => k)).toEqual([]);
  });
});

describe('a tall pane stacks the regions', () => {
  test('one under the other (the workflows, the data model, the site map, the look, the demo data), each laid out to about the pane\'s width at the zoom floor; nothing over anything', async () => {
    const look = { key: 'k', theme: {}, design: {}, tokens: { colors: {} }, direction: { seed: {}, seedIds: {}, summary: '', fromPerson: false, facets: [] } } as unknown as Brief['look'];
    const s = { ...stageOf({ ...BRIEFS.harbour, look }, undefined), detail: 'simple' as const };
    // the Brief's pane at 1440 (about 636 px wide, 570 inside its margins) at the floor: 700 world px
    const stacked = await layoutWorld({ ...s, stack: 700 });
    const r = stacked.regions;
    const order = (['workflows', 'data', 'pages', 'look'] as const).map((k) => r[k]!);
    for (const [a, b] of order.slice(1).map((b, i) => [order[i], b])) expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    expect(order.every((x) => x.x === 0)).toBe(true);
    // the site map's cards and the look fill the pane's width, not a corner of it
    for (const k of ['pages', 'look'] as const) { expect(r[k]!.width).toBeGreaterThanOrEqual(700); expect(r[k]!.width).toBeLessThanOrEqual(800); }
    const look1 = stacked.nodes.find((n) => n.type === 'look')!;
    expect(look1.type === 'look' && look1.data.narrow).toBe(true);
    const boxes = Object.values(r);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i]!, boxes[j]!];
      expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false);
    }
    // each workflow's card under the last, as wide as the others
    const cards = stacked.nodes.filter((n) => n.type === 'machine');
    expect(new Set(cards.map((n) => n.width)).size).toBe(1);
  });
});
