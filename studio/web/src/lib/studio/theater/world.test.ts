import { beforeAll, describe, expect, test } from 'bun:test';
import { foldBuild } from '@/components/studio/build/build-state';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
import { filmOf, withIdea } from '@/lib/studio/brief/film';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { NARROW_W, ROLES_W, SCENE_W } from './film-world';
import type { RegionKey } from './types';
import { layoutWorld, type Rect, type World, type WorldInput } from './world';

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const box = (n: World['nodes'][number]): Rect => ({ x: n.position.x, y: n.position.y, width: n.width, height: n.height });
const inside = (a: Rect, b: Rect) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
/** What the Brief view draws of an app: the interview's film (the app, its people, its modules' cards in the workflows' region). */
const FILM: RegionKey[] = ['intro', 'roles', 'workflows'];
/** What the Build view draws (views/build-canvas.tsx `BUILD_REGIONS`): what Approve makes, none of the film. */
const BUILD: RegionKey[] = ['data', 'demo', 'look', 'pages'];

/** Boxes that sit side by side and must never cover each other: the regions, and the pieces of one kind within one. */
function overlaps(w: World): string[] {
  const out: string[] = [];
  const regions = Object.entries(w.regions);
  for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) if (overlap(regions[i][1]!, regions[j][1]!)) out.push(`${regions[i][0]} × ${regions[j][0]}`);
  // pieces that are not backdrops (a region, a workflow's card, an area, a part's lane hold the others)
  const pieces = w.nodes.filter((n) => n.type !== 'region' && n.type !== 'machine' && n.type !== 'area' && n.type !== 'lane');
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) if (overlap(box(pieces[i]), box(pieces[j]))) out.push(`${pieces[i].id} × ${pieces[j].id}`);
  // each piece sits inside its region
  for (const n of w.nodes) {
    if (n.type === 'region') continue;
    if (!Object.values(w.regions).some((r) => r && n.position.x >= r.x && n.position.y >= r.y && n.position.x + n.width <= r.x + r.width + 0.5 && n.position.y + n.height <= r.y + r.height + 0.5)) out.push(`${n.id} outside its region`);
  }
  return out;
}

const harbour = (): WorldInput => {
  const c = compileSkeleton(BRIEFS.harbour);
  if (!c?.ok) throw new Error('Harbour does not compile');
  return { spec: c.state, brief: BRIEFS.harbour, drafted: null, built: [], name: 'Harbour Clinics' };
};
const pawtrim = (): WorldInput => ({
  spec: foldSpec(PAWTRIM_RUN.spec.events), brief: PAWTRIM_RUN.brief.data, drafted: null, built: foldBuild(PAWTRIM_RUN.build.events).pages, name: PAWTRIM_RUN.project.name,
});

// ELK's bundled build takes a process with `self` and no `document` for a web worker, as bun is: hidden while ELK loads
// its layout code (once, on the first layout), ELK runs it in the page's own thread, as it does in a test of the browser
beforeAll(async () => {
  const self = Object.getOwnPropertyDescriptor(globalThis, 'self');
  delete (globalThis as { self?: unknown }).self;
  try { await layoutWorld(harbour()); } finally { if (self) Object.defineProperty(globalThis, 'self', self); }
});

describe('the world is laid out without a box over another', () => {
  for (const [name, input] of [['Harbour, its Brief compiled', harbour], ['Pawtrim, a real run folded', pawtrim]] as const) {
    for (const detail of ['simple', 'technical'] as const) {
      test(`${name}, ${detail}`, async () => {
        const w = await layoutWorld({ ...input(), detail });
        expect(Object.keys(w.regions).sort()).toEqual(['data', 'demo', 'intro', 'look', 'pages', 'roles', 'workflows']);
        expect(overlaps(w)).toEqual([]);
      });
      test(`${name}, ${detail}, the interview's film on a phone`, async () => {
        const w = await layoutWorld({ ...input(), detail, regions: FILM, narrow: true });
        expect(Object.keys(w.regions).sort()).toEqual(['intro', 'roles', 'workflows']);
        expect(overlaps(w)).toEqual([]);
      });
    }
  }

  for (const [name, input] of [['Harbour', harbour], ['Pawtrim', pawtrim]] as const) {
    test(`${name}: one wide world (no pane but a phone's lays it out another way), in the order the app is told and made: the app, its people, its modules, the database, the demo data and the look in a row; the site map under them`, async () => {
      const w = await layoutWorld(input());
      const r = w.regions;
      const row: RegionKey[] = ['intro', 'roles', 'workflows', 'data', 'demo', 'look'];
      expect(r.intro!.x).toBe(0);
      expect(row.map((k) => r[k]!.y)).toEqual(row.map(() => 0));
      for (let i = 1; i < row.length; i++) expect(r[row[i]]!.x).toBeGreaterThan(r[row[i - 1]]!.x + r[row[i - 1]]!.width);
      expect(r.pages!.x).toBe(0);
      expect(r.pages!.y).toBeGreaterThan(Math.max(...row.map((k) => r[k]!.height)));
      // the film's scenes in fixed places, whatever they hold, so nothing moves as they are written (a scene and the gap after it: world.ts `GAP_X`)
      expect([r.intro!.x, r.roles!.x, r.workflows!.x]).toEqual([0, SCENE_W + 260, SCENE_W + 260 + ROLES_W + 260]);
    });

    test(`${name}: the modules are a card each, in the film's order of parts, each state machine inside its own part's card, under its head`, async () => {
      const i = input();
      const w = await layoutWorld(i);
      const film = filmOf(i.brief, i.spec, i.name);
      const lanes = w.nodes.filter((n) => n.type === 'lane');
      // every part has its card, one under another, in the order of the film's parts, its head on its top
      expect(lanes.map((n) => n.data.key)).toEqual(film.modules.map((m) => `lane:${m.key}`));
      for (const l of lanes) {
        const head = w.nodes.find((n) => n.type === 'module' && n.data.key === `module:${l.data.key.slice(5)}`);
        expect(head && { ...head.position, width: head.width }).toEqual({ ...l.position, width: l.width });
        if (l.type === 'lane') expect(head?.height).toBe(l.data.head);
      }
      for (let n = 1; n < lanes.length; n++) expect(lanes[n].position.y).toBeGreaterThan(lanes[n - 1].position.y + lanes[n - 1].height);
      const machines = w.nodes.filter((n) => n.type === 'machine');
      expect(machines.length).toBe(Object.keys(film.flows).length);
      for (const m of machines) {
        const lane = lanes.find((n) => n.data.key === `lane:${film.flows[m.data.key.slice(5)].module}`);
        expect(lane && inside(box(m), box(lane))).toBe(true);
        expect(lane?.type === 'lane' && m.position.y >= lane.position.y + lane.data.head).toBe(true);
      }
      // the other kinds of workflow are in the lanes' lists: none beside the lanes
      expect(w.nodes.some((n) => n.data.key === 'flows:other')).toBe(false);
    });

    test(`${name}: the Brief view's film draws the film alone (no data model, no site map), each workflow saying its way through in Simple`, async () => {
      const i = input();
      const w = await layoutWorld({ ...i, regions: FILM });
      expect(Object.keys(w.regions).sort()).toEqual(['intro', 'roles', 'workflows']);
      expect(w.nodes.filter((n) => n.type === 'table' || n.type === 'page' || n.type === 'area' || n.type === 'look')).toEqual([]);
      const film = filmOf(i.brief, i.spec, i.name);
      for (const m of w.nodes) if (m.type === 'machine') expect([m.data.caption, m.data.path]).toEqual([film.flows[m.data.key.slice(5)].caption, film.flows[m.data.key.slice(5)].path]);
      // the people's cards of a row read across: each as tall as the others, its parts at the row's heights
      const roles = w.nodes.filter((n) => n.type === 'role');
      for (const r of roles) {
        const row = roles.filter((x) => x.position.y === r.position.y);
        expect(new Set(row.map((x) => x.height)).size).toBe(1);
        expect(new Set(row.map((x) => (x.type === 'role' ? JSON.stringify(x.data.slots) : ''))).size).toBe(1);
      }
      // and only there: the Build view's world keeps each workflow's count of states and moves
      const all = await layoutWorld(i);
      expect(all.nodes.filter((n) => n.type === 'machine' && n.data.caption)).toEqual([]);
    });

    test(`${name}: the people as profiles, three a row about 350 wide, their scene in the film's grammar: its step, how many kinds of people, who it is for`, async () => {
      const i = input();
      const three = { ...i, brief: { ...i.brief!, roles: i.brief!.roles.slice(0, 3) } };
      const w = await layoutWorld({ ...three, regions: FILM });
      expect(w.nodes.filter((n) => n.type === 'role').map((n) => n.width)).toEqual([352, 352, 352]);
      const region = w.nodes.find((n) => n.type === 'region' && n.data.region === 'roles');
      // (the band says the step and the scene, the title how many, its line who the app is for in the Brief's words: 2026-11-27 motion contract §3.4)
      expect(region?.type === 'region' && region.data.eyebrow).toBe('Step 2 of 3 · Who uses it');
      expect(region?.type === 'region' && region.data.title).toBe('Three kinds of people');
      const audience = filmOf(three.brief, three.spec, three.name).intro.audience;
      expect(region?.type === 'region' && region.data.line).toBe(audience || 'How each gets in, where they start and what they can do');
    });

    test(`${name}: on a phone the film's scenes are one under another, 600 wide, and a phone keeps nothing of a wide layout`, async () => {
      const wide = await layoutWorld({ ...input(), regions: FILM });
      const w = await layoutWorld({ ...input(), regions: FILM, narrow: true }, wide.reserve);
      const scenes = (['intro', 'roles'] as const).map((k) => w.regions[k]!);
      for (const r of scenes) { expect(r.x).toBe(0); expect(r.width).toBeLessThanOrEqual(NARROW_W); }
      expect(scenes[0].y < scenes[1].y && scenes[1].y < w.regions.workflows!.y).toBe(true);
      expect(w.regions.workflows!.x).toBe(0);
      // and back: a wide layout after a phone's is the wide one again
      const again = await layoutWorld({ ...input(), regions: FILM }, w.reserve);
      expect(again.regions).toEqual(wide.regions);
    });
  }

  for (const [name, input] of [['Harbour', harbour], ['Pawtrim', pawtrim]] as const) {
    test(`${name}: the Build's own canvas draws the database, the demo data and the look in a row, the site map under them, and none of the film`, async () => {
      for (const detail of ['simple', 'technical'] as const) {
        const w = await layoutWorld({ ...input(), detail, regions: BUILD });
        expect(Object.keys(w.regions).sort()).toEqual(['data', 'demo', 'look', 'pages']);
        expect(overlaps(w)).toEqual([]);
        expect(w.nodes.filter((n) => ['intro', 'role', 'module', 'lane', 'machine', 'state', 'flowsList'].includes(n.type))).toEqual([]);
        expect(w.edges.filter((e) => e.type === 'move')).toEqual([]);
        const r = w.regions;
        expect([r.data!.x, r.data!.y]).toEqual([0, 0]);
        expect(r.demo!.x).toBeGreaterThan(r.data!.x + r.data!.width);
        expect(r.look!.x).toBeGreaterThan(r.demo!.x + r.demo!.width);
        expect(r.pages!.y).toBeGreaterThan(Math.max(r.data!.height, r.demo!.height, r.look!.height));
        // the database's card first, every table to its right
        const card = w.nodes.find((n) => n.type === 'db')!;
        expect(card.data).toMatchObject({ key: 'db' });
        for (const t of w.nodes.filter((n) => n.type === 'table')) expect(t.position.x).toBeGreaterThan(card.position.x + card.width);
        // the demo rows are on the schema: a table with demo rows is laid out with its panel's room under its fields (its box is both, so the overlap check
        // above holds it apart from the rest), at least 400 wide, no more than three rows, never an id, a file or another row's reference in them, its
        // columns sharing the grid; no grid of its own anywhere else
        expect(w.nodes.filter((n) => n.type === 'seedTable')).toEqual([]);
        const seeded = w.nodes.flatMap((n) => (n.type === 'table' && n.data.seed ? [{ n, p: n.data.seed }] : []));
        // (Harbour's Brief compiled alone has no demo rows: its demo data's room is kept for them)
        if (name === 'Pawtrim') { expect(w.nodes.some((n) => n.type === 'counts')).toBe(true); expect(seeded.map((x) => x.n.id).sort()).toEqual(['t:Booking', 't:Dog', 't:OpeningHour', 't:OwnerProfile', 't:Service']); }
        for (const { n, p } of seeded) {
          expect(p.top + p.h).toBe(n.height);
          expect(n.width).toBeGreaterThanOrEqual(400);
          expect(p.rows.length).toBeGreaterThan(0);
          expect(p.rows.length).toBeLessThanOrEqual(3);
          expect(p.rowH).toHaveLength(p.rows.length);
          expect(p.columns.length).toBeGreaterThan(0);
          expect(p.columns.length).toBeLessThanOrEqual(3);
          expect(p.columns.some((c) => c === 'id' || /Id$/.test(c))).toBe(false);
          for (const r of p.rows) for (const c of p.columns) expect(String(r[c] ?? '')).not.toMatch(/^(\/|https?:|seed-)/);
          expect(p.widths.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 5);
          expect(p.total).toBeGreaterThanOrEqual(p.rows.length);
        }
        // the demo data's own region: its summary across the top, the people under it, no wider than the summary
        const people = w.nodes.find((n) => n.type === 'people'), counts = w.nodes.find((n) => n.type === 'counts');
        if (people && counts) { expect(people.position.y).toBeGreaterThanOrEqual(counts.position.y + counts.height); expect(people.width).toBeLessThanOrEqual(counts.width); }
      }
    });
  }

  test('Pawtrim: a table’s demo rows read as a person reads the record (its name, its words, its money, its state before its links), each row as tall as its words wrapped', async () => {
    const i = pawtrim(), w = await layoutWorld({ ...i, regions: BUILD });
    const seed = (m: string) => { const n = w.nodes.find((x) => x.id === `t:${m}`); return n?.type === 'table' ? n.data.seed! : null; };
    const owner = seed('OwnerProfile')!;
    // the owner by name first (the record's own label), then how to reach them; a dog by its name and its short words, its long notes left out
    expect(owner.columns[0]).toBe(i.spec.entities.OwnerProfile.label![0]);
    expect(owner.columns).toEqual(['displayName', 'email', 'phone']);
    expect(seed('Dog')!.columns).not.toContain('notes');
    // a booking: its money and its state before its moments, never its links to other rows (references) or its own reference
    expect(seed('Booking')!.columns.slice(0, 2)).toEqual(['price', 'state']);
    // each row at least a line tall; a row whose words wrap is as tall as its lines
    for (const m of ['OwnerProfile', 'Service', 'OpeningHour', 'Dog', 'Booking']) for (const h of seed(m)!.rowH) expect((h - 17) % 20).toBe(0);
    // the Brief's demo rows, in the order they are
    expect(owner.rows).toEqual((PAWTRIM_RUN.brief.data.demo.seed!.catalog.OwnerProfile as Record<string, unknown>[]).slice(0, 3));
    // without the demo data's region the tables are their own size
    const bare = await layoutWorld({ ...pawtrim(), regions: ['data', 'look', 'pages'] });
    expect(bare.nodes.some((n) => n.type === 'table' && n.data.seed)).toBe(false);
  });

  test('the app’s card quotes the person’s idea: alone (its line not Studio’s own yet), then small over what Studio understood; every word in its box, on a phone too', async () => {
    const i = harbour(), film = filmOf(i.brief, i.spec, i.name), idea = 'A booking app for the physio clinics we run along the coast, with patients, appointments and invoices';
    const cardOf = (w: World) => w.nodes.find((n) => n.type === 'intro')!;
    for (const narrow of [false, true]) {
      const none = cardOf(await layoutWorld({ ...i, regions: FILM, narrow, film }));
      const alone = cardOf(await layoutWorld({ ...i, regions: FILM, narrow, film: withIdea({ ...film, intro: { ...film.intro, line: idea } }, idea) }));
      const said = await layoutWorld({ ...i, regions: FILM, narrow, film: withIdea(film, idea) });
      expect(alone.type === 'intro' && alone.data.intro.idea).toBe(idea);
      // the idea quoted, and room for the line that says Studio is reading it: taller than the card with Studio's line alone
      expect(alone.height).toBeGreaterThan(none.height);
      // the small quote over Studio's line: taller still than the line alone, and inside its scene with nothing over it
      expect(cardOf(said).height).toBeGreaterThan(none.height);
      expect(overlaps(said)).toEqual([]);
    }
  });

  test('a world with no film (no Brief, or none of its scenes drawn) keeps its workflows in a row, the other kinds as a list beside them', async () => {
    for (const input of [{ ...pawtrim(), brief: null }, { ...pawtrim(), regions: ['workflows', 'data', 'pages'] as RegionKey[] }]) {
      const w = await layoutWorld(input);
      expect(Object.keys(w.regions)).not.toContain('intro');
      expect(w.regions.workflows!.x).toBe(0);
      expect(w.nodes.some((n) => n.type === 'lane')).toBe(false);
      expect(w.nodes.find((n) => n.id === 'wf:other')?.data).toMatchObject({ key: 'flows:other' });
    }
  });

  test('the film’s parts: the Brief’s own when it names them, else one per record with a lifecycle and the rest together', () => {
    const run = PAWTRIM_RUN.brief.data;
    const derived = filmOf(run, foldSpec(PAWTRIM_RUN.spec.events), 'Pawtrim');
    expect(derived.modules.map((m) => [m.label, m.records])).toEqual([['Bookings', ['booking']], ['Dogs, services and opening hours', ['dog', 'service', 'openingHour']]]);
    expect(derived.flows.bookingFlow.module).toBe('booking');
    expect(derived.flows.bookingFlow.caption).toMatch(/^A booking goes: Booked → /);
    const named = filmOf({ ...run, modules: [{ key: 'salon', label: 'The salon', summary: 'Grooming days', roles: ['groomer'], records: ['booking', 'dog'] }, { key: 'prices', label: 'Prices', summary: '', roles: ['manager'], records: ['service'] }] }, foldSpec(PAWTRIM_RUN.spec.events), 'Pawtrim');
    expect(named.modules.map((m) => [m.key, m.derived])).toEqual([['salon', false], ['prices', false]]);
    expect(named.flows.bookingFlow.module).toBe('salon');
    expect(named.roles.find((r) => r.key === 'owner')).toMatchObject({ gets: 'self', getsWords: 'Signs up on their own' });
    expect(named.roles.find((r) => r.key === 'groomer')).toMatchObject({ gets: 'invite', getsWords: 'Invited by the manager', landsOnTitle: 'My day' });
  });

  test('Harbour’s site map is its Brief’s screens, an area per role', async () => {
    const w = await layoutWorld(harbour());
    const areas = w.nodes.filter((n) => n.type === 'area').map((n) => (n.type === 'area' ? [n.data.title, n.data.role] : []));
    expect(areas).toEqual([['Public site', null], ['Front desk area', 'FRONT_DESK'], ['Physio area', 'PHYSIO'], ['Operations manager area', 'MANAGER']]);
    expect(w.nodes.filter((n) => n.type === 'page')).toHaveLength(BRIEFS.harbour.screens.length);
  });

  test('a workflow that grows keeps its place, and a region never shrinks', async () => {
    const first = await layoutWorld(harbour());
    const c = compileSkeleton({ ...BRIEFS.harbour, lifecycles: [{ ...BRIEFS.harbour.lifecycles[0], moves: BRIEFS.harbour.lifecycles[0].moves.slice(0, 2) }] });
    if (!c?.ok) throw new Error('the smaller Harbour does not compile');
    const smaller: SpecState = c.state;
    const second = await layoutWorld({ ...harbour(), spec: smaller }, first.reserve);
    expect(second.regions.workflows!.width).toBe(first.regions.workflows!.width);
    expect(second.regions.data!.x).toBe(first.regions.data!.x);
  });
});
