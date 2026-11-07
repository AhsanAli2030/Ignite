import { describe, expect, test } from 'bun:test';
import { landing, mapFromBrief, mapFromPlan, miniWho, tileNeed, tilePicture, type MapData, type TileInput, type TileModel, type TilePicture } from '../../src';
import { BRIEFS } from '../../../web/src/lib/mock/studio/fixtures';
import { planOf } from '../../../web/src/lib/mock/studio/spec-model';
import { SITES } from '../../../web/src/lib/mock/studio/site/fixtures';

const harbour = BRIEFS.harbour, plan = planOf('harbour', harbour);
const model: TileModel = { ...plan.model, screens: plan.screens, look: plan.look, seed: plan.seed };
const app: TileInput = { kind: 'APP', brief: harbour, model };
const fullMap = mapFromPlan(harbour, plan.screens, model, { seed: { counts: plan.seed.counts, sample: plan.seed.sample }, look: plan.look });
const page = (p: TilePicture) => { if (p.kind !== 'page') throw new Error(`a sketch: ${p.pages.join(', ')}`); return p; };
const secs = (m: MapData) => m.nodes.map((n) => [n.id, n.secs.length]);

describe('tilePicture, an app', () => {
  test('Harbour\'s picture is under 4 KB of JSON', () => {
    expect(JSON.stringify(tilePicture(app, 'page')).length).toBeLessThanOrEqual(4096);
  });

  test('it opens on the page the first role that signs in lands on, not the lane\'s top page', () => {
    const p = page(tilePicture(app, 'page'));
    const home = fullMap.nodes.find((n) => n.id === p.node)!;
    expect(home.id).toBe('today');
    expect(plan.screens.auth.landing.FRONT_DESK).toBe('today');
    expect(home.lane).toBe(fullMap.gate!.from);
    expect(landing(fullMap)!.id).toBe('appointments');   // the lane's page on the top row is another
    expect(home.col).toBeGreaterThan(landing(fullMap)!.col!);
    // the lane's own pages are in the menu, by name and place; no other lane's, no gate
    const lane = fullMap.nodes.filter((n) => !n.gate && n.lane === home.lane).map((n) => n.id).sort();
    expect(p.map.nodes.map((n) => n.id).sort()).toEqual(lane);
    for (const n of p.map.nodes) {
      const was = fullMap.nodes.find((x) => x.id === n.id)!;
      expect([n.name, n.lane, n.col]).toEqual([was.name, was.lane, was.col]);
      expect(n.secs.length > 0).toBe(n.id === home.id);
    }
    expect(p.map.gate).toEqual(fullMap.gate);
    expect(p.map.lanes).toEqual(fullMap.lanes);
    expect(p.map.look).toEqual(fullMap.look);
  });

  test('the records its sections use are kept whole, and only those', () => {
    const p = page(tilePicture(app, 'page'));
    const home = fullMap.nodes.find((n) => n.id === p.node)!;
    const uses = [...new Set(home.secs.flatMap((s) => s.uses))].sort();
    expect(uses.length).toBeGreaterThan(0);
    expect(p.map.records.map((r) => r.id).sort()).toEqual(uses);
    expect(fullMap.records.length).toBeGreaterThan(uses.length);
    for (const r of p.map.records) {
      const was = fullMap.records.find((x) => x.id === r.id)!;
      expect({ ...r, tip: undefined }).toEqual({ ...was, tip: undefined });
    }
  });

  test('no edges, verbs or notes: the page needs none', () => {
    const p = page(tilePicture(app, 'page'));
    expect([p.map.edges, p.map.verbs, p.map.notes]).toEqual([[], [], undefined]);
  });

  test('who is signed in per lane, and the gate\'s email, come with it', () => {
    const p = page(tilePicture(app, 'page'));
    expect(p).toMatchObject(miniWho(fullMap, plan.seed.demo));
    expect(p.email).toBe(plan.seed.demo.find((d) => d.role === 'FRONT_DESK')!.email);
    expect(Object.keys(p.me)).toHaveLength(fullMap.lanes.length);
  });

  test('full keeps every page whole, the gate too, for the lead to draw the one being written', () => {
    const p = page(tilePicture(app, 'full'));
    expect(secs(p.map)).toEqual(secs(fullMap));
    expect(p.map.records.map((r) => r.id).sort()).toEqual([...new Set(fullMap.nodes.flatMap((n) => n.secs.flatMap((s) => s.uses)))].sort());
    expect(p.node).toBe('today');
    expect([p.map.edges, p.map.verbs]).toEqual([[], []]);
  });

  test('a drafting project is the sketch: up to five screen names, none of the gate', () => {
    const named = mapFromBrief(harbour).nodes.filter((n) => !n.gate).map((n) => n.name);
    expect(named.length).toBeGreaterThan(5);
    expect(tilePicture({ kind: 'APP', brief: harbour }, 'sketch')).toEqual({ kind: 'sketch', pages: named.slice(0, 5) });
    expect(named).not.toContain('Sign in');
    // a plan is on disk but the status says "draw the sketch" (a brief edited after approval, an archived project)
    expect(tilePicture(app, 'sketch')).toEqual({ kind: 'sketch', pages: named.slice(0, 5) });
  });

  test('a plan not written yet draws the page the brief gives, as the tile always did', () => {
    const fromBrief = mapFromBrief(harbour);
    const p = page(tilePicture({ kind: 'APP', brief: harbour }, 'full'));
    expect(p.node).toBe('today');   // the Brief's landsOn: no plan to say otherwise
    expect(secs(p.map)).toEqual(secs(fromBrief));
    expect(page(tilePicture({ kind: 'APP', brief: harbour, model: { ...model, screens: null } }, 'page')).node).toBe('today');
  });

  test('a role that lands nowhere in particular opens on its lane\'s top page', () => {
    const roles = harbour.roles.map(({ landsOn: _, ...r }) => r as typeof harbour.roles[number]);
    const screens = { ...plan.screens, auth: { ...plan.screens.auth, landing: {} } };
    expect(page(tilePicture({ kind: 'APP', brief: { ...harbour, roles }, model: { ...model, screens } }, 'page')).node).toBe('appointments');
  });

  test('a brief with no screens has no page to open on: the sketch', () => {
    const none = { ...harbour, screens: [], roles: [] };
    expect(tilePicture({ kind: 'APP', brief: none }, 'page')).toEqual({ kind: 'sketch', pages: [] });
  });
});

describe('tilePicture, a website', () => {
  const tejo = SITES.find((s) => s.slug === 'ateliertejo')!;
  const site: TileInput = { kind: 'SITE', brief: tejo.brief, site: { plan: tejo.plan, look: tejo.look } };

  test('it opens on the home page, with every other page in the menu by name', () => {
    const p = page(tilePicture(site, 'page'));
    expect(p.map.layout).toBe('tree');
    expect(p.node).toBe(tejo.plan!.pages.find((x) => x.path === '/')!.key);
    expect(p.map.nodes).toHaveLength(tejo.plan!.pages.length);
    expect(p.map.nodes.filter((n) => n.secs.length).map((n) => n.id)).toEqual([p.node]);
    expect(p.map.look?.head).toBeTruthy();
    expect(p).toMatchObject({ me: {}, email: '' });
    expect(JSON.stringify(p).length).toBeLessThanOrEqual(4096);
  });

  test('the forms its sections use are kept', () => {
    const p = page(tilePicture(site, 'page'));
    const used = new Set(p.map.nodes.flatMap((n) => n.secs.flatMap((s) => s.uses)));
    expect(p.map.records.map((r) => r.id).sort()).toEqual([...used].sort());
  });

  test('the header the plan has (its links and its call to action) comes with it', () => {
    expect(page(tilePicture(site, 'page')).map.nav).toEqual({ links: tejo.plan!.nav.links.map((l) => l.label), cta: tejo.plan!.nav.cta!.label });
  });

  test('full keeps every page whole', () => {
    const p = page(tilePicture(site, 'full'));
    expect(p.map.nodes.every((n) => n.secs.length > 0)).toBe(true);
  });

  test('a site with no plan yet is a drawing of its pages by name, and a drafting one is the sketch', () => {
    const none: TileInput = { kind: 'SITE', brief: tejo.brief, site: { plan: null, look: null } };
    const p = page(tilePicture(none, 'page'));
    expect(p.map.nodes.map((n) => n.name)).toEqual(tejo.brief.pages.map((x) => x.title));
    expect(p.map.nodes.every((n) => n.secs.length === 0)).toBe(true);
    expect(tilePicture(site, 'sketch')).toEqual({ kind: 'sketch', pages: tejo.brief.pages.map((x) => x.title).slice(0, 5) });
  });
});

describe('tileNeed', () => {
  test('a tile draws its page once there is a plan to draw it from or an app that was made', () => {
    const need = (s: string, built = false) => tileNeed(s, built);
    expect(['DRAFTING', 'READY', 'ARCHIVED'].map((s) => need(s, true))).toEqual(['sketch', 'sketch', 'sketch']);
    expect(['SPEC_READY', 'LIVE', 'STOPPED'].map((s) => need(s))).toEqual(['page', 'page', 'page']);
    expect(['SPECCING', 'BUILDING'].map((s) => need(s))).toEqual(['full', 'full']);
    expect([need('FAILED'), need('FAILED', true), need('SPEC_FAILED'), need('SPEC_FAILED', true)]).toEqual(['sketch', 'page', 'sketch', 'page']);
  });
});
