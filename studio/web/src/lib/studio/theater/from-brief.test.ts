import { describe, expect, test } from 'bun:test';
import type { Brief } from 'studio-shared';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
import { emptySpec, foldSpec } from '@/lib/studio/spec-state';
import { direct, sizesOf } from './director';
import { briefShown, briefSpec, newOnly, overBrief } from './from-brief';
import { milestonesOf } from './milestones';
import { schedule } from './schedule';
import { NO_DRAFTS, type RunEvents } from './types';

const H = BRIEFS.harbour as Brief;

describe('the Build view starts from the Brief’s world', () => {
  test('the Brief’s world is its skeleton compiled; a look or rows made for another Brief are not drawn as its own', () => {
    const w = briefSpec(H)!;
    expect(w.order.length).toBeGreaterThan(2);
    expect(w.wfOrder.length).toBeGreaterThan(0);
    const stale = { ...H, look: H.look && { ...H.look, key: 'another brief' } } as Brief;
    expect(briefShown(stale).look).toBeUndefined();
    expect(briefSpec(stale)!.look).toBeNull();
    expect(briefSpec({ ...H, skeleton: 0 } as Brief)).toBeNull();
  });

  test('the plan’s picture is drawn over it part by part: never a moment with no tables or no workflows', () => {
    const w = briefSpec(H)!;
    const none = overBrief(emptySpec(), w);
    expect(none.order).toEqual(w.order);
    expect(none.wfOrder).toEqual(w.wfOrder);
    const plan = emptySpec();
    plan.lanes.schema = { state: 'done' };
    plan.order = ['Other'];
    const told = overBrief(plan, w);
    expect(told.order).toEqual(['Other']);   // the plan's tables once it has told them
    expect(told.wfOrder).toEqual(w.wfOrder);   // its workflows not yet: the Brief's stay
  });

  test('a change to the plan starts from the plan as it was: its workflow is drawn as the change writes it, never the Brief’s again', () => {
    const w = briefSpec(H)!;
    const flow = { kind: 'stateMachine', name: 'visitFlow', subject: 'Appointment', initial: 'A', states: ['A', 'B'], final: ['B'], transitions: [{ action: 'go', from: 'A', to: 'B' }] } as const;
    const at = '2026-11-24T05:49:11.000Z';
    const plan = foldSpec([
      { type: 'spec.snapshot', roles: [], entities: [], workflows: [flow], seq: 1, at },
      { type: 'lane', lane: 'workflows', state: 'working', seq: 2, at },
    ] as Parameters<typeof foldSpec>[0]);
    expect(overBrief(plan, w).wfOrder).toEqual(['visitFlow']);   // its lane still working: the plan's all the same
  });

  test('only what the plan brings is revealed: its pages and areas that are not the Brief’s screens', () => {
    const r = newOnly({ 'table:Patient': 5, 'page:today': 10, 'page:reports': 12, 'area:frontDesk': 9, 'area:staff': 9, 'region:pages': 0 }, H);
    expect(r).toEqual({ 'page:reports': 12, 'area:staff': 9 });
  });
});

describe('the director plays the workflows before the data model (one-canvas design §3.10)', () => {
  const run = PAWTRIM_RUN;
  const ev: RunEvents = {
    t0: Date.parse(run.spec.job.approvedAt ?? run.spec.job.createdAt),
    spec: { job: run.spec.job, events: run.spec.events, ended: true }, builds: [{ job: run.build.job, events: run.build.events, ended: true }],
    look: null, drafts: NO_DRAFTS, skew: 0,
  };
  const spec = foldSpec(run.spec.events), m = milestonesOf(ev);
  const sc = schedule(sizesOf(spec, run.brief.data, null), m, { skipAt: null, reduced: false });

  test('the workflows’ beat comes before the data model’s, and the stage opens on the workflows', () => {
    const at = (k: string) => sc.beats.find((b) => b.scene === k && b.mode === 'performed')!.start;
    expect(at('workflows')).toBeLessThan(at('data'));
    const f = direct({ t: 500, spec, build: null, drafts: NO_DRAFTS, m, name: 'Pawtrim', end: { kind: 'running', at: null } }, sc);
    expect(f.camera.region).toBe('workflows');
    expect(f.rail.map((r) => r.label)).toEqual(['Workflows', 'Data model', 'Look', 'Demo data', 'Site map', 'Pages', 'Launch']);
  });

  test('from the Brief nothing is performed: the stage goes straight to the site map', () => {
    const made = schedule(sizesOf(spec, run.brief.data, null), { ...m, plan: 0, schemaDone: 0, workflowsDone: 0, look: 0, seedMade: 0 }, { skipAt: 0, reduced: false });
    expect(made.performedEnd).toBe(0);
    expect(made.skipped).toBe(true);
    const f = direct({ t: 3000, spec, build: null, drafts: NO_DRAFTS, m: { ...m, frame: null }, name: 'Pawtrim', end: { kind: 'running', at: null } }, made);
    expect(f.scene).toBe('sitemap');
  });
});
