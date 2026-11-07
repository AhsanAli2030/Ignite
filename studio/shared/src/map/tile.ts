/**
 * What a project's tile on Home draws, derived where the project lives (the API, and the mock that stands in for it) so Home
 * needs one request, not one per tile: the sketch of what the interview settled, or the page the project opens on with just
 * the map pieces that page needs. The web draws a `page` with PageMini; the pieces are the ones it reads (page-sketch.tsx).
 */
import type { Brief } from '../brief';
import type { DesignTokens } from '../events';
import type { ScreensPlan } from '../screens';
import type { SiteBrief } from '../site/brief';
import type { SiteLook } from '../site/look';
import type { SitePlan } from '../site/plan';
import type { SpecModel } from '../spec-graph';
import { roleName } from '../contract';
import { kebab, mapFromBrief } from './from-brief';
import { mapFromPlan } from './from-plan';
import { lookFromSite, mapFromSite } from './from-site';
import type { MapData, MapNode, MapRecord } from './types';

export type TilePicture =
  /** The dashed sketch: up to five screen names. */
  | { kind: 'sketch'; pages: string[] }
  /** The page `node` of the trimmed `map`, with who is signed in per lane and the gate's email. */
  | { kind: 'page'; map: MapData; node: string; me: Record<number, string>; email: string };

/** What a tile draws: nothing of the plan (the sketch), the page it opens on, or every page (a lead being built or planned draws the one being written). */
export type TileNeed = 'sketch' | 'page' | 'full';

/** A project's tile draws its page once there is something to draw: a plan being written or waiting, an app that was made. The rest is the sketch. */
export function tileNeed(status: string, built: boolean): TileNeed {
  switch (status) {
    case 'SPECCING': case 'BUILDING': return 'full';
    case 'SPEC_READY': case 'LIVE': case 'STOPPED': return 'page';
    case 'SPEC_FAILED': case 'FAILED': return built ? 'page' : 'sketch';
    default: return 'sketch';   // DRAFTING, READY, ARCHIVED
  }
}

/** The people the seed signs in, per role. */
export type DemoPerson = { email: string; role: string; firstName: string; lastName: string };

/** What an app's plan on disk gives its picture: the model, the plan's pages, its look and the seed's counts, rows and people. */
export type TileModel = Partial<SpecModel> & {
  screens?: ScreensPlan | null;
  look?: DesignTokens | null;
  seed: { counts: Record<string, number>; sample: Record<string, Record<string, unknown>[]>; demo: DemoPerson[] };
};
/** A website's plan and look on disk (null before the Plan stage). */
export type TileSite = { plan: SitePlan | null; look: SiteLook | null };

/** What a picture is drawn from; `model` and `site` are what is on disk (none before the Plan stage). */
export type TileInput =
  | { kind: 'APP'; brief: Brief; model?: TileModel | null }
  | { kind: 'SITE'; brief: SiteBrief; site?: TileSite | null };

/**
 * The page a project opens on: a site's home page; an app's page for the first role that signs in, the one that role lands on
 * (`lands`, a page id), else the first page of that role's lane, else the first page.
 */
export function landing(d: MapData, lands?: string): MapNode | undefined {
  if (d.layout === 'tree') return d.nodes.find((n) => n.depth === 0);
  const pages = d.nodes.filter((n) => !n.gate), lane = d.gate?.from ?? 0;
  return pages.find((n) => n.lane === lane && n.id === lands) ?? pages.filter((n) => n.lane === lane).sort((a, b) => (a.col ?? 0) - (b.col ?? 0))[0] ?? pages[0];
}

/** The page the first signing-in role lands on: the plan's choice for the role, else the Brief's (`landsOn`), as a page id. */
export function landsOn(map: MapData, b: Brief, plan?: ScreensPlan | null): string | undefined {
  const key = map.lanes[map.gate?.from ?? 0]?.[1];
  const page = (key && plan?.auth.landing[roleName(key)]) || b.roles.find((r) => r.key === key)?.landsOn;
  return page ? kebab(page) : undefined;
}

/** Who is signed in on each lane's pages (the seed's demo person for the role, else the role's initials) and the gate's email. */
export function miniWho(data: MapData, demo: DemoPerson[] | undefined): { me: Record<number, string>; email: string } {
  const me: Record<number, string> = {};
  data.lanes.forEach(([label, key], i) => {
    const d = demo?.find((x) => x.role === roleName(key));
    me[i] = d ? `${d.firstName[0] ?? ''}${d.lastName[0] ?? ''}`.toUpperCase() : label.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  });
  const staff = data.gate ? data.lanes.slice(data.gate.from, data.gate.to + 1).map(([, k]) => roleName(k)) : [];
  return { me, email: demo?.find((x) => staff.includes(x.role))?.email ?? demo?.[0]?.email ?? '' };
}

/** A node in the menu of the page beside it: where it is, and its name. */
const stub = (n: MapNode): MapNode => ({ id: n.id, lane: n.lane, col: n.col, depth: n.depth, idx: n.idx, name: n.name, icon: n.icon, route: n.route, secs: [] });

/** The map as a tile needs it: the look and lanes, the landing page whole, its neighbours in the menu by name; every page whole for `full`. */
function trimmed(d: MapData, home: MapNode, full: boolean): MapData {
  const nodes = full ? d.nodes : d.nodes.map((n) => (n === home ? n : !n.gate && n.lane === home.lane ? stub(n) : null)).filter((n): n is MapNode => !!n);
  const used = new Set(nodes.flatMap((n) => n.secs.flatMap((s) => s.uses)));
  const records = d.records.filter((r) => used.has(r.id)).map((r): MapRecord => ({ ...r, tip: undefined }));
  return { name: d.name, cols: d.cols, lanes: d.lanes, keeps: d.keeps, ...(d.gate ? { gate: d.gate } : {}), nodes, records, edges: [], verbs: [], ...(d.look ? { look: d.look } : {}), ...(d.layout ? { layout: d.layout } : {}), ...(d.nav ? { nav: d.nav } : {}) };
}

export function tilePicture(input: TileInput, need: TileNeed): TilePicture {
  let map: MapData | undefined;
  if (need !== 'sketch') {
    if (input.kind === 'SITE') {
      const s = input.site;
      map = mapFromSite(input.brief, s?.plan ?? null, s?.look ? lookFromSite(s.look) : undefined);
    } else {
      const m = input.model;
      map = m?.screens ? mapFromPlan(input.brief, m.screens, m, { seed: { counts: m.seed.counts, sample: m.seed.sample }, look: m.look ?? undefined }) : mapFromBrief(input.brief);
    }
  }
  const home = map && landing(map, input.kind === 'APP' ? landsOn(map, input.brief, input.model?.screens) : undefined);
  if (!map || !home) {
    const names = (input.kind === 'SITE' ? mapFromSite(input.brief) : mapFromBrief(input.brief)).nodes.filter((n) => !n.gate).map((n) => n.name);
    return { kind: 'sketch', pages: names.slice(0, 5) };
  }
  const t = trimmed(map, home, need === 'full');
  return { kind: 'page', map: t, node: home.id, ...miniWho(t, input.kind === 'APP' ? input.model?.seed.demo : undefined) };
}
