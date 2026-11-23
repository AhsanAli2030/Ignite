import { beforeAll, describe, expect, test } from 'bun:test';
import { foldBuild } from '@/components/studio/build/build-state';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { PAWTRIM_RUN } from '@/lib/mock/studio/pawtrim-run';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { foldSpec, type SpecState } from '@/lib/studio/spec-state';
import { layoutWorld, type Rect, type World, type WorldInput } from './world';

const overlap = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const box = (n: World['nodes'][number]): Rect => ({ x: n.position.x, y: n.position.y, width: n.width, height: n.height });

/** Boxes that sit side by side and must never cover each other: the regions, and the pieces of one kind within one. */
function overlaps(w: World): string[] {
  const out: string[] = [];
  const regions = Object.entries(w.regions);
  for (let i = 0; i < regions.length; i++) for (let j = i + 1; j < regions.length; j++) if (overlap(regions[i][1]!, regions[j][1]!)) out.push(`${regions[i][0]} × ${regions[j][0]}`);
  // pieces that are not backdrops (a region, a workflow's card, an area hold the others)
  const pieces = w.nodes.filter((n) => n.type !== 'region' && n.type !== 'machine' && n.type !== 'area');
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
        expect(Object.keys(w.regions).sort()).toEqual(['data', 'demo', 'look', 'pages', 'workflows']);
        expect(overlaps(w)).toEqual([]);
      });
    }
  }

  for (const [name, input] of [['Harbour', harbour], ['Pawtrim', pawtrim]] as const) {
    for (const stack of [400, 700, 1100]) {
      test(`${name} stacked for a pane ${stack} px wide at the floor: one region under the other, nothing over anything`, async () => {
        const w = await layoutWorld({ ...input(), detail: 'simple', stack });
        expect(overlaps(w)).toEqual([]);
        const r = Object.values(w.regions).sort((a, b) => a!.y - b!.y);
        for (let i = 1; i < r.length; i++) expect(r[i]!.y).toBeGreaterThanOrEqual(r[i - 1]!.y + r[i - 1]!.height);
      });
    }
  }

  test('the workflows come first, then the data model, the look and the demo data; the site map under them', async () => {
    const w = await layoutWorld(pawtrim());
    const r = w.regions;
    expect(r.workflows!.x).toBe(0);
    expect(r.workflows!.x < r.data!.x && r.data!.x < r.look!.x && r.look!.x < r.demo!.x).toBe(true);
    expect(r.pages!.y).toBeGreaterThan(Math.max(r.workflows!.height, r.data!.height));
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
