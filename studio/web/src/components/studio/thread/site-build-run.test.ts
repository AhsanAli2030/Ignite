import { expect, test } from 'bun:test';
import { type JobEvent, mapFromSite, type MapNode, type StoredJobEvent } from 'studio-shared';
import { SITES } from '@/lib/mock/studio/site/fixtures';
import { buildRun } from '@/lib/mock/studio/site/scripts';
import { foldSiteBuild } from '../build/site-build-state';
import { errorSentence, partsOf } from './build-run';
import { SiteBuildRun } from './site-build-run';

const lumen = SITES.find((s) => s.slug === 'lumenweddings')!;
const plan = lumen.plan!;
const nodes = mapFromSite(lumen.brief, plan).nodes;
const stored = (script: [number, JobEvent][]): StoredJobEvent[] => script.map(([o, e], i) => ({ ...e, seq: i + 1, at: new Date(Date.UTC(2026, 10, 6, 10, 0, 0, o * 1000)).toISOString() }) as StoredJobEvent);
const run = () => new SiteBuildRun('b1', 'Lumen Weddings', null, undefined, () => nodes);
/** The scripted build up to `at` seconds. */
const upTo = (events: StoredJobEvent[], at: number) => events.filter((e) => Date.parse(e.at) - Date.UTC(2026, 10, 6, 10, 0, 0) <= at * 1000);
const shows = (r: SiteBuildRun) => Object.fromEntries(r.pages.map((p) => [p.id, p.show]));

const all = stored(buildRun('lumenweddings', plan, 5202));
const ids = plan.pages.map((p) => p.key);

test('a page is told by its path and named by its key on the map', () => {
  const r = run();
  upTo(all, 0.2).forEach((e) => r.push(e, true));
  expect(r.pages.map((p) => [p.id, p.path, p.show])).toEqual(plan.pages.map((p) => [p.key, p.path, 'raw']));
  // (the checks are steps only once a build begins them: a build with none never lists them)
  expect(r.steps.map((s) => s.words[0])).toEqual(['Make the header and footer', ...plan.pages.map((p) => `Make the ${p.title} page`), 'Start Lumen Weddings']);
  expect(r.steps.every((s) => s.state === 'todo')).toBe(true);
});

test('writers at work: only the page begun last fires, and its sections are filled as far as they are reached', () => {
  const r = run();
  upTo(all, 10.2).forEach((e) => r.push(e, true));
  expect(r.steps[0].state).toBe('done');   // the header and footer
  const mid = shows(r);
  expect(Object.values(mid).filter((s) => s === 'firing')).toHaveLength(1);
  expect(r.current).toBe(Object.entries(mid).find(([, s]) => s === 'firing')![0]);
  const firing = r.pages.find((p) => p.show === 'firing')!;
  expect(firing.k).toBeGreaterThan(0);                                  // some of its sections are written
  expect(firing.k).toBeLessThan(plan.pages.find((p) => p.key === firing.id)!.sections.length + 1);
  expect(r.steps.find((s) => s.page === firing.id)).toMatchObject({ state: 'doing', sub: { kind: 'part' } });
});

test('the build that passes: every page is built, the steps are done, the start is last', () => {
  const r = run();
  all.forEach((e) => r.push(e, true));
  expect(shows(r)).toEqual(Object.fromEntries(ids.map((id) => [id, 'built'])));
  expect(r.outcome).toMatchObject({ ok: true });
  expect(r.steps.every((s) => s.state === 'done')).toBe(true);
  expect(r.current).toBeNull();
  expect(r.live).toBe(false);
});

test('the final checks go in order: the code, then every page and form, then the start', () => {
  const r = run();
  const states = (at: number) => { upTo(all, at).filter((e) => !r.events.some((x) => x.seq === e.seq)).forEach((e) => r.push(e, true)); return r.steps.slice(-3).map((s) => s.state); };
  const check = all.find((e) => e.type === 'phase' && e.phase === 'check')!;
  const t = (Date.parse(check.at) - Date.UTC(2026, 10, 6, 10, 0, 0)) / 1000;
  expect(states(t + 1.5)).toEqual(['doing', 'todo', 'todo']);          // the types gate has not reported
  expect(states(t + 9.5)).toEqual(['doing', 'todo', 'todo']);          // it failed once, a fixer passed it; the bundle is next
  expect(states(t + 16.5)).toEqual(['done', 'doing', 'todo']);          // the code is checked: every page is visited now
  const done = all.find((e) => e.type === 'done')!;
  expect(states((Date.parse(done.at) - Date.UTC(2026, 10, 6, 10, 0, 0)) / 1000)).toEqual(['done', 'done', 'done']);
});

test('a build that fails on a page: it keeps the danger edge, with what was made before it', () => {
  const failing = stored(buildRun('lumenweddings', plan, 5202, { fail: 1 }));
  const r = run();
  failing.forEach((e) => r.push(e, true));
  expect(shows(r)).toMatchObject({ [ids[0]]: 'built', [ids[1]]: 'failed', [ids[2]]: 'raw' });
  expect(r.outcome).toMatchObject({ ok: false });
  expect(r.live).toBe(false);
  expect(r.steps.find((s) => s.page === ids[1])).toMatchObject({ state: 'failed', errors: 1 });
  expect(r.cancelled).toBe(false);
  expect(r.error).toMatch(/imports a component that doesn’t exist/);
});

test('a stop keeps what is written; the page being written goes back to the plan', () => {
  const r = run();
  upTo(all, 12.2).forEach((e) => r.push(e, true));
  r.halt();
  expect(Object.values(shows(r))).not.toContain('firing');
  expect(r.pages.find((p) => p.show === 'stopped')).toBeTruthy();
  expect(r.cancelled).toBe(true);
  expect(r.steps.some((s) => s.state === 'stopped')).toBe(true);
});

test('a seq seen before is dropped: a replay changes nothing', () => {
  const r = run();
  upTo(all, 12.2).forEach((e) => r.push(e, true));
  const n = r.events.length, before = JSON.stringify(r.steps);
  upTo(all, 12.2).forEach((e) => r.push(e, true));
  expect(r.events).toHaveLength(n);
  expect(JSON.stringify(r.steps)).toBe(before);
});

test('foldSiteBuild: sections by page, the header and footer apart, the latest gate wins', () => {
  const f = foldSiteBuild(all);
  expect(f.chrome.map((s) => [s.id, s.state])).toEqual([['header', 'ready'], ['footer', 'ready']]);
  expect(f.pages.map((p) => p.state)).toEqual(ids.map(() => 'visited'));
  expect(f.pages[0].sections.map((s) => s.state)).toEqual(plan.pages[0].sections.map(() => 'ready'));
  expect(f.gates.get('types')).toMatchObject({ ok: true });   // it failed first
  expect(f.done).toMatchObject({ ok: true });
});

/** The plan chooses a page's key, and may change it: the run is told pages by path, and asks the map for the key. */
const rekeyed = { ...plan, pages: plan.pages.map((p, i) => (i === 1 ? { ...p, key: 'pressRoom', title: 'Press room', path: '/press-kit' } : p)) };

test('a page the plan keyed differently from its address: named by its address until the map knows it, then by its key', () => {
  let known: MapNode[] = [];
  const r = new SiteBuildRun('b7', 'Lumen Weddings', null, undefined, () => known);
  stored(buildRun('lumenweddings', rekeyed, 5202)).forEach((e) => r.push(e, true));   // the build was replayed before the plan was
  expect(r.pages.map((p) => [p.id, p.show])).toEqual([[plan.pages[0].key, 'built'], ['pressKit', 'built'], [plan.pages[2].key, 'built'], [plan.pages[3].key, 'built']]);   // pressKit: its address, in camelCase
  known = mapFromSite(lumen.brief, rekeyed).nodes;   // the plan arrives
  r.reread();
  expect(r.pages.map((p) => p.id)).toEqual([plan.pages[0].key, 'pressRoom', plan.pages[2].key, plan.pages[3].key]);
  expect(r.pages.every((p) => p.show === 'built')).toBe(true);
  expect(r.steps.find((s) => s.words[0] === 'Make the Press room page')!.page).toBe('pressRoom');   // the thread's link goes to its node
});

test('a page that failed keeps its danger edge under the key the plan gave it', () => {
  let known: MapNode[] = [];
  const r = new SiteBuildRun('b8', 'Lumen Weddings', null, undefined, () => known);
  stored(buildRun('lumenweddings', rekeyed, 5202, { fail: 1 })).forEach((e) => r.push(e, true));
  known = mapFromSite(lumen.brief, rekeyed).nodes;
  r.reread();
  expect(shows(r)).toMatchObject({ pressRoom: 'failed', [plan.pages[0].key]: 'built' });
  expect(r.steps.find((s) => s.page === 'pressRoom')).toMatchObject({ state: 'failed' });
});

test('the pages the map has when the run is made are used at once', () => {
  const r = new SiteBuildRun('b9', 'Lumen Weddings', null, undefined, () => mapFromSite(lumen.brief, rekeyed).nodes);
  stored(buildRun('lumenweddings', rekeyed, 5202)).forEach((e) => r.push(e, true));
  expect(r.pages.map((p) => p.id)).toContain('pressRoom');
});

const page = (at: number, path: string, state: string): [number, JobEvent] => [at, { type: 'site.page', path, title: 'Home', state, by: 'Writer 1' } as JobEvent];
const step = (r: SiteBuildRun, path: string) => r.steps.find((s) => s.page === r.pages.find((p) => p.path === path)!.id)!;

test('a page’s seconds count to its check: the visit that comes long after does not move them', () => {
  const r = run();
  stored([page(0, '/', 'writing'), page(6, '/', 'checked'), page(40, '/', 'visited')]).forEach((e) => r.push(e, true));
  const home = r.pages.find((p) => p.path === '/')!;
  expect(home.t1! - home.t0!).toBe(6000);
  expect(step(r, '/').secs).toBe(6);
});

test('the scripted build: every page’s seconds are writing to checked, and shorter than writing to the visit', () => {
  const r = run();
  all.forEach((e) => r.push(e, true));
  const at = (path: string, state: string) => Date.parse(all.find((e) => e.type === 'site.page' && e.path === path && e.state === state)!.at);
  for (const p of plan.pages) {
    const first = Date.parse(all.find((e) => e.type === 'site.page' && e.path === p.path && e.state === 'writing')!.at);
    expect(step(r, p.path).secs).toBe((at(p.path, 'checked') - first) / 1000);
    expect(step(r, p.path).secs!).toBeLessThan((at(p.path, 'visited') - first) / 1000);
  }
});

test('a page that failed after it was checked keeps its last part as the failed one; before, the part it was at', () => {
  const r = run();
  stored([page(0, '/', 'writing'), page(5, '/', 'checked'), page(9, '/', 'failed'), page(10, '/work', 'writing'), page(12, '/work', 'failed')]).forEach((e) => r.push(e, true));
  const [home, work] = [r.pages.find((p) => p.path === '/')!, r.pages.find((p) => p.path === '/work')!];
  expect([home.checked, work.checked]).toEqual([true, false]);
  expect(partsOf(home, 3)).toEqual(['in', 'in', 'failed']);   // written whole, checked, then failed: the last part
  expect(partsOf(work, 3)).toEqual(['failed', 'raw', 'raw']);  // failed where it was writing
});

test('a build says where it begins: the first page with something to write, found by its path', () => {
  const r = run();
  all.forEach((e) => r.push(e, true));
  expect(r.lead).toEqual({ page: plan.pages[0].path });
  expect(r.opening).toEqual({ title: plan.pages[0].title });   // no reason: the plan is not the screens agent's
  // a rebuild that keeps the first page: the one it begins with is the first it writes, not the first of the plan
  const kept = stored(buildRun('lumenweddings', plan, 5202, { kept: [plan.pages[0].key] }));
  const again = run();
  kept.forEach((e) => again.push(e, true));
  expect(again.lead).toEqual({ page: plan.pages[1].path });
  expect(again.opening).toEqual({ title: plan.pages[1].title });
});

test('a build from before the event names its first page once it is under way', () => {
  const r = run();
  upTo(all, 12.2).filter((e) => e.type !== 'build.lead').forEach((e) => r.push(e, true));
  expect(r.lead).toBeNull();
  expect(r.opening).toEqual({ title: plan.pages[0].title });
});

test('a page the fixer could not finish carries its reason and the stop carries where it was stuck', () => {
  const failing = stored(buildRun('lumenweddings', plan, 5202, { fail: 1 }));
  const r = run();
  failing.forEach((e) => r.push(e, true));
  const stuck = r.pages.find((p) => p.show === 'failed')!;
  expect(stuck.reason).toBe('it needs pictures that aren’t in your uploads yet');
  expect(r.outcome?.stop).toMatchObject({ kind: 'unresolved', page: stuck.path, reason: 'it needs pictures that aren’t in your uploads yet' });
  expect(errorSentence(r, stuck)).toBe(`I couldn’t finish the ${stuck.title} page: it needs pictures that aren’t in your uploads yet.`);
  expect(r.cancelled).toBe(false);
  // the fixer said nothing: the page alone
  const quiet = run();
  failing.map((e) => (e.type === 'site.page' && e.reason ? { ...e, reason: undefined } : e)).forEach((e) => quiet.push(e, true));
  expect(errorSentence(quiet, quiet.pages.find((p) => p.show === 'failed'))).toBe(`I couldn’t finish the ${stuck.title} page.`);
});
