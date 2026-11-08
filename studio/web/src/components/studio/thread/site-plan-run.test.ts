import { expect, test } from 'bun:test';
import { type JobEvent, mapFromSite, type SitePlan, type StoredJobEvent } from 'studio-shared';
import { LOOK_REQUEST } from 'studio-shared';
import { SITES } from '@/lib/mock/studio/site/fixtures';
import { planRun } from '@/lib/mock/studio/site/scripts';
import { SitePlanRun } from './site-plan-run';

const marrow = SITES.find((s) => s.slug === 'marrowgrain')!;
const plan = marrow.plan!, look = marrow.look!;
const stored = (script: [number, JobEvent][]): StoredJobEvent[] => script.map(([o, e], i) => ({ ...e, seq: i + 1, at: new Date(Date.UTC(2026, 10, 6, 10, 0, 0, o * 1000)).toISOString() }) as StoredJobEvent);
const board = () => ({ data: () => mapFromSite(marrow.brief, plan), recOf: () => null });
const make = (prompt?: string) => new SitePlanRun('p1', prompt, board());
/** What has been pushed has been told: the run takes its events one at a time, a microtask each. */
const replay = async (r: SitePlanRun, es: StoredJobEvent[]) => { es.forEach((e) => r.push(e, true)); await new Promise((done) => setTimeout(done, 0)); };
const states = (r: SitePlanRun) => r.steps.map((s) => s.state);
const words = (r: SitePlanRun) => r.steps.map((s) => s.words[2]);

test('a first run, replayed: four steps, every page and form made, the look worn', async () => {
  const r = make();
  await replay(r, stored(planRun(plan, look)));
  expect(r.kind).toBe('first');
  expect(words(r)).toEqual(['Wrote every page and its words', 'Chose a look', 'Laid out each page', 'Checked the plan']);
  expect(states(r)).toEqual(['done', 'done', 'done', 'done']);
  expect(r.steps[2].tool).toBe('compose ×4');
  expect(r.outcome).toMatchObject({ ok: true });
  for (const id of ['home', 'coffees', 'wholesale', 'visit', 'rec:wholesale', 'rec:newsletter']) expect(r.pieces[id]).toBe('planned');
  expect(Object.keys(r.worn).sort()).toEqual(['coffees', 'home', 'visit', 'wholesale']);
  expect(r.hasPages).toBe(true);
  expect(r.checkFailed).toBe(false);
});

test('the steps tick in the order the thread lists them, whatever order the agents report in', async () => {
  const r = make();
  const es = stored(planRun(plan, look));
  const seen: string[][] = [];
  for (const e of es) { await replay(r, [e]); seen.push(states(r)); }
  // never a later step under way or done while an earlier one has not begun
  for (const s of seen) {
    let late = false;
    for (const st of s) { if (late && st !== 'todo') throw new Error(`out of order: ${s.join(',')}`); if (st === 'todo') late = true; }
  }
  expect(seen.some((s) => s[0] === 'doing')).toBe(true);
});

test('a replay changes nothing: a seq seen before is dropped', async () => {
  const r = make();
  const es = stored(planRun(plan, look));
  await replay(r, es);
  await replay(r, es);
  expect(r.events).toHaveLength(es.length);
  expect(states(r)).toEqual(['done', 'done', 'done', 'done']);
});

test('a plan that fails its checks: the step that failed says so, the verdict is kept', async () => {
  const r = make();
  await replay(r, stored(planRun(plan, look, { fail: true })));
  expect(r.outcome).toMatchObject({ ok: false });
  expect(r.checkFailed).toBe(true);
  expect(r.steps[3].state).toBe('failed');
  expect(r.error).toMatch(/2 problems/);
  expect(r.live).toBe(false);
});

test('a change in words starts from the plan as it was: one step says what changed, and only that page is touched', async () => {
  const next: SitePlan = structuredClone(plan);
  next.pages.find((p) => p.key === 'wholesale')!.sections[0].heading = 'Training and a phone that rings';
  const r = make('On Wholesale → why: Training and a phone that rings');
  await replay(r, stored(planRun(next, look, { edit: 'On Wholesale → why: Training and a phone that rings', before: { plan, look } })));
  expect(r.kind).toBe('edit');
  expect(r.steps.map((s) => s.words[2])).toEqual(['Rewrote Wholesale: why', 'Checked the plan']);
  expect(r.steps[0].tool).toBe('edit_section wholesale.why');
  expect(states(r)).toEqual(['done', 'done']);
  expect(Object.keys(r.pieces).sort()).toEqual(['coffees', 'home', 'rec:newsletter', 'rec:wholesale', 'visit', 'wholesale']);
  expect(Object.values(r.pieces).every((s) => s === 'planned')).toBe(true);   // made, from the start: nothing went back to raw
});

test('another look: two steps, the pages wear the new look', async () => {
  const r = make(LOOK_REQUEST);
  const other = { ...look, character: 'dark roast, after hours', palette: { ...look.palette, light: { ...look.palette.light, accent: '#E08A3C' } } };
  await replay(r, stored(planRun(plan, other, { lookOnly: true, before: { plan, look } })));
  expect(r.kind).toBe('look');
  expect(words(r)).toEqual(['Chose another look', 'Checked the plan']);
  expect(states(r)).toEqual(['done', 'done']);
  expect(Object.values(r.worn).every((l) => l.accent === '#E08A3C')).toBe(true);
  expect(Object.keys(r.worn).sort()).toEqual(['coffees', 'home', 'visit', 'wholesale']);
});

test('a stop keeps what is made', async () => {
  const r = make();
  const es = stored(planRun(plan, look));
  await replay(r, es.slice(0, 8));
  r.halt();
  expect(r.halted).toBe(true);
  expect(r.live).toBe(false);
  expect(r.steps.some((s) => s.state === 'stopped')).toBe(true);
  expect(Object.values(r.pieces)).not.toContain('firing');
});

test('what the plan says of its own choices: a first plan has it, a change or another look has none', async () => {
  const r = make();
  expect(r.say).toBeNull();   // until it is said
  await replay(r, stored(planRun(plan, look, { say: marrow.say })));
  expect(r.say).toBe('Wholesale gets its own page, with a form that goes to the trade inbox. I wrote its three reasons myself, so swap in your own before the site goes public.');
  const plain = make();
  await replay(plain, stored(planRun(plan, look)));
  expect(plain.say).toBeNull();   // nothing was said: nothing is drawn, and no line is made up
  const edit = make('Change the wholesale page');
  await replay(edit, stored(planRun(plan, look, { edit: 'Change the wholesale page', before: { plan, look }, say: marrow.say })));
  expect(edit.say).toBeNull();    // a change has its own line in the thread
});

test('a line that says nothing, or is not words, draws nothing; a long one is cut', async () => {
  const blank = make();
  await replay(blank, [{ type: 'plan.say', text: '   ', seq: 1, at: new Date().toISOString() } as StoredJobEvent]);
  expect(blank.say).toBeNull();
  const long = make();
  await replay(long, [{ type: 'plan.say', text: 'Wholesale gets its own page. '.repeat(30), seq: 1, at: new Date().toISOString() } as StoredJobEvent]);
  expect(long.say!.length).toBeLessThanOrEqual(280);
  expect(long.say!.endsWith('…')).toBe(true);
});
