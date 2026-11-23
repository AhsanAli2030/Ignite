import { expect, test } from 'bun:test';
import { type Brief, type JobEvent, lookFromTokens, type MapData, type PieceState, type RawEntity, screenOf, kebab, type StoredJobEvent } from 'studio-shared';
import { HARBOUR_LOOK, HARBOUR_SCREENS } from '@/lib/mock/studio/harbour';
import { db, latestBrief, startSpec } from '@/lib/mock/studio/store';
import { briefMap, madeOf } from '@/lib/studio/brief/canvas';
import { settledOf } from '@/lib/studio/brief/settled';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import { PlanRun, type Start } from './plan-run';

/**
 * An app's first plan on the Brief's canvas (brief-to-build §3.3): what the brief made is on the map already, and the plan's run changes only what changes.
 * The plan is the mock's one run from Harbour's Brief, whose skeleton compiles (store.ts `startSpec`): its tables are the ones the canvas holds.
 */
const brief = latestBrief('harbour')!.data as Brief;
const made = madeOf(brief), canvas = briefMap(brief, false, null, made), settled = settledOf(brief, canvas);
const LOOK = lookFromTokens(HARBOUR_LOOK)!;
const startOf = (x: Partial<Start> = {}): Start => ({
  pieces: Object.fromEntries([...canvas.nodes.map((n) => n.id), ...canvas.records.map((r) => `rec:${r.id}`)].map((id): [string, PieceState] => [id, settled.has(id) ? 'planned' : 'raw'])),
  look: LOOK, entities: made.model?.entities ?? [], preparing: false, ...x,
});
const stored = (script: [number, JobEvent][]): StoredJobEvent[] => script.map(([o, e], i) => ({ ...e, seq: i + 1, at: new Date(Date.UTC(2026, 10, 23, 10, 0, 0, o * 1000)).toISOString() }) as StoredJobEvent);
/** The script of the plan Approve starts for Harbour's Brief. */
const script = () => { const j = startSpec('harbour'); return stored(db().jobs.find((x) => x.id === j.id)!.script); };
const recOf = (m: string) => brief.records.find((r) => r.label.replace(/\s/g, '') === m || r.key === m.charAt(0).toLowerCase() + m.slice(1))?.key ?? null;
/** A run on a map that remembers every state each piece was put in, in order. */
function runOn(start: Start | null, data: () => MapData = () => canvas) {
  const seen: Record<string, PieceState[]> = {};
  const map = { ids: () => Object.keys(seen), state: (id: string, s?: PieceState) => { if (s) (seen[id] ??= []).push(s); }, fill: () => {}, wear: () => {}, dress: (f: () => void) => f(), snap: (f: () => void) => f(), node: () => null, record: () => null } as unknown as FlowMapEngine;
  const r = new PlanRun('p1', null, { data, recOf, canvas: () => start, was: (p) => { const s = screenOf(brief, p); return s ? kebab(s.key) : null; } });
  r.attach(map, null);
  for (const k of Object.keys(seen)) seen[k] = [];
  return { r, seen };
}
const states = (r: PlanRun) => r.steps.map((s) => `${s.key} ${s.state}`);
const settle = () => new Promise((done) => setTimeout(done, 0));

test('the canvas is where a first plan starts: what the app keeps and the look are done, listed first; the pieces are as the Brief view drew them', () => {
  const { r } = runOn(startOf());
  expect(r.canvas).toBe(true);
  expect(r.kept).toBe(true);
  expect(states(r)).toEqual(['keeps done', 'look done', 'pages todo', 'check todo']);
  expect(r.pieces['rec:appointment']).toBe('planned');
  expect(r.pieces.today).toBe('planned');
  expect(r.worn.today).toBe(LOOK);
  expect(r.worn['rec:appointment']).toBeUndefined();   // a record wears no look
});

test('a look still being made for the brief is the step it waits for; a Brief without a skeleton sets up what it keeps', () => {
  expect(states(runOn(startOf({ look: null, preparing: true })).r)).toEqual(['keeps done', 'look doing', 'pages todo', 'check todo']);
  const { r } = runOn(startOf({ entities: [], look: null }));
  expect(r.kept).toBe(false);
  expect(states(r)).toEqual(['keeps todo', 'look todo', 'pages todo', 'check todo']);
});

test('a plan with no canvas (a website’s) is as it was', () => {
  const { r } = runOn(null);
  expect(r.canvas).toBe(false);
  expect(states(r)).toEqual(['keeps todo', 'pages todo', 'look todo', 'check todo']);
});

test('the plan tells the tables the canvas holds and the look it wears: nothing fires, nothing goes raw; the site map lands with no page drawn again', async () => {
  const es = script();
  const at = es.findIndex((e) => e.type === 'spec.screens');
  const { r, seen } = runOn(startOf());
  for (const e of es.slice(0, at)) r.push(e, false);
  await settle();
  for (const [id, ss] of Object.entries(seen)) expect([id, ss]).toEqual([id, []]);
  expect(states(r)).toEqual(['keeps done', 'look done', 'pages doing', 'check todo']);
  // the site map: every page of Harbour's plan was one of its Brief's screens, so none is made again
  r.push(es[at], false);
  await settle();
  for (const id of HARBOUR_SCREENS.pages.map((p) => p.id)) { expect(r.pieces[id]).toBe('planned'); expect(seen[id] ?? []).toEqual([]); }
  expect(r.steps.find((s) => s.key === 'pages')!.state).toBe('done');
});

test('a table that differs from the one on the canvas fires and settles; the same one again does not', async () => {
  const { r, seen } = runOn(startOf());
  const was = made.model!.entities!.find((e) => e.model === 'Clinic')!;
  const changed: RawEntity = { ...was, fields: { ...was.fields, parking: 'string?' } };
  r.push({ type: 'spec.entity', op: 'put', model: 'Clinic', entity: { ...was }, by: 'schema', seq: 1, at: new Date().toISOString() } as StoredJobEvent, false);
  await settle();
  expect(seen['rec:clinic'] ?? []).toEqual([]);
  r.push({ type: 'spec.entity', op: 'put', model: 'Clinic', entity: changed, by: 'merge', seq: 2, at: new Date().toISOString() } as StoredJobEvent, false);
  await new Promise((done) => setTimeout(done, 1500));
  expect(seen['rec:clinic']).toEqual(['firing', 'planned']);
});

test('a look that is not the one worn ripples across the planned pages at once, before the site map', async () => {
  const { r, seen } = runOn(startOf({ look: null }));
  r.push({ type: 'spec.look', design: HARBOUR_LOOK, direction: 'Clinical but warm', seq: 1, at: new Date().toISOString() } as StoredJobEvent, false);
  await new Promise((done) => setTimeout(done, 2500));
  expect(seen.today).toEqual(['firing', 'planned']);
  expect(r.worn.today).toMatchObject({ accent: LOOK.accent });
  expect(states(r)).toEqual(['keeps done', 'look done', 'pages todo', 'check todo']);
});

test('a page the plan names afresh takes the state and the look of the Brief screen it was made for: it is never drawn raw, and does not fire', async () => {
  const renamed = { ...HARBOUR_SCREENS, pages: HARBOUR_SCREENS.pages.map((p) => (p.id === 'today' ? { ...p, id: 'front-desk-today' } : p)) };
  const { r, seen } = runOn(startOf());
  r.push({ type: 'spec.screens', plan: renamed, seq: 1, at: new Date().toISOString() } as StoredJobEvent, false);
  expect(r.pieces['front-desk-today']).toBe('planned');   // at once, before the map is drawn with it
  expect(r.worn['front-desk-today']).toBe(LOOK);
  await settle();
  expect(seen['front-desk-today']).toEqual(['planned']);
});
