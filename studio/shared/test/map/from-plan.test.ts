import { describe, expect, test } from 'bun:test';
import type { MapData, ScreensPlan } from '../../src';
import { BRIEFS } from '../../../web/src/lib/mock/studio/fixtures';
import { HARBOUR_LOOK, HARBOUR_SCREENS, HARBOUR_SEED, harbourModel } from '../../../web/src/lib/mock/studio/harbour';
import { planOf } from '../../../web/src/lib/mock/studio/spec-model';
import { HARBOUR } from '../../../web/src/app/(studio)/dev/kiln/harbour-map';
import { mapFromBrief, lookFromTokens } from '../../src/map/from-brief';
import { mapFromPlan } from '../../src/map/from-plan';
import { problems } from '../../src/map/check';

const harbour = BRIEFS.harbour;
const lane = (m: MapData, i: number) => m.nodes.filter((n) => n.lane === i).sort((a, b) => a.col! - b.col!).map((n) => n.id);
const verbOf = (m: MapData, a: string, b: string) => { const e = m.edges.find((x) => x.a === a && x.b === b); return m.verbs.find((v) => v.edge === e?.id)?.t; };

describe('mapFromPlan: Harbour Clinics', () => {
  const m = mapFromPlan(harbour, HARBOUR_SCREENS, harbourModel(1), { seed: HARBOUR_SEED, look: HARBOUR_LOOK });

  test('a node per planned page, by the page’s id; Sign in is the gate', () => {
    expect(m.nodes.map((n) => n.id).sort()).toEqual(['appointments', 'book', 'clinics', 'invoices', 'my-day', 'patients', 'sign-in', 'today']);
    expect(m.gate).toEqual({ id: 'sign-in', from: 1, to: 3 });
    expect(m.nodes.find((n) => n.id === 'sign-in')).toMatchObject({ gate: true, route: '/sign-in' });
    expect(m.nodes.find((n) => n.id === 'today')).toMatchObject({ route: '/today', name: 'Today', icon: 'squares-four' });
  });

  test('lanes and landing pages come from the plan’s roles and auth.landing', () => {
    expect(m.lanes.map((l) => l[1])).toEqual(['patient', 'frontDesk', 'physio', 'manager']);
    expect([lane(m, 0), lane(m, 1), lane(m, 2), lane(m, 3)]).toEqual([['book'], ['appointments', 'today', 'patients', 'invoices'], ['my-day'], ['clinics']]);
  });

  test('the journey is the Brief’s, on the plan’s pages', () => {
    expect(verbOf(m, 'book', 'today')).toEqual(['books', 'book']);
    expect(verbOf(m, 'today', 'my-day')).toEqual(['Finish', 'complete']);
  });

  test('records lie in the rows of the pages named after them, and light the pages that show them', () => {
    expect(m.records.map((r) => [r.id, r.col])).toEqual([['patient', 2], ['appointment', 0], ['clinic', 1], ['invoice', 3]]);
    const mine = m.nodes.find((n) => n.id === 'my-day')!;
    expect(mine.secs.flatMap((s) => s.uses)).toContain('appointment');
    expect(m.nodes.find((n) => n.id === 'clinics')!.secs[0].uses).toContain('clinic');
  });

  test('example rows and counts come from the seed; money is written in the Brief’s currency', () => {
    const p = m.records.find((r) => r.id === 'patient')!;
    expect(p.n).toBe(12);
    expect(p.rows[0]).toEqual(['AY', 'Amina Yusuf', '07700 900318', '#c9b8f0']);
    expect(p.rows).toHaveLength(4);
    expect(m.records.find((r) => r.id === 'invoice')!.rows[0].slice(1, 3)).toEqual(['12 Mar', '£45.00']);   // the label the model names (when it was issued), then what it cost
    expect(m.records.find((r) => r.id === 'appointment')!.n).toBe(36);
  });

  test('a card shows only what the model has: a sample’s key the model lacks is not drawn, and the mock’s sample has none', () => {
    const extra = { ...HARBOUR_SEED, sample: { ...HARBOUR_SEED.sample, Patient: [{ name: 'Amina Yusuf', since: 'Since 2023', phone: '07700 900318' }], Invoice: [{ patient: 'Lena Brandt', amount: 4500, status: 'PAID', issuedOn: '12 Mar' }] } };
    const x = mapFromPlan(harbour, HARBOUR_SCREENS, harbourModel(1), { seed: extra });
    expect(x.records.find((r) => r.id === 'patient')!.rows[0].slice(1, 3)).toEqual(['Amina Yusuf', '07700 900318']);
    expect(x.records.find((r) => r.id === 'invoice')!.rows[0].slice(1, 3)).toEqual(['12 Mar', '£45.00']);
    for (const e of harbourModel(1).entities) {
      const keys = new Set(Object.keys(e.fields));
      for (const row of HARBOUR_SEED.sample[e.model] ?? []) expect(Object.keys(row).filter((k) => !keys.has(k)), `${e.model}: keys the mock has and the model does not`).toEqual([]);
    }
  });

  test('without a seed there are no example rows', () => {
    const none = mapFromPlan(harbour, HARBOUR_SCREENS, harbourModel(1));
    expect(none.records.every((r) => r.rows.length === 0 && r.n === 0)).toBe(true);
  });

  test('a column the plan adds shows in Technical (version 2 keeps an emergency contact)', () => {
    const cols = (v: 1 | 2) => mapFromPlan(harbour, HARBOUR_SCREENS, harbourModel(v)).records.find((r) => r.id === 'patient')!.cols;
    expect(cols(1).some((c) => c[0] === 'emergency_contact')).toBe(false);
    expect(cols(2).at(-1)).toEqual(['emergency_contact', 'text']);
  });

  test('the plan’s look is the map’s look, equal to the hand-drawn one’s colours and fonts', () => {
    const hand = { ...HARBOUR.look!, name: undefined };
    expect(m.look).toEqual(hand);
    expect(m.look).toEqual(lookFromTokens(HARBOUR_LOOK)!);
  });

  test('without a plan look the Brief’s design is worn', () => {
    expect(mapFromPlan(harbour, HARBOUR_SCREENS, harbourModel(1)).look).toMatchObject({ canvas: '#F6F8F7', accent: '#1F7A6D', head: 'Fraunces' });
  });

  test('is a map the engine can lay out, and agrees with the Brief’s map', () => {
    expect(problems(m)).toEqual([]);
    const fromBrief = mapFromBrief(harbour);
    expect(m.nodes.length).toBe(fromBrief.nodes.length);
    expect(m.records.map((r) => [r.id, r.col])).toEqual(fromBrief.records.map((r) => [r.id, r.col]));
  });
});

describe('the Brief’s map and the plan’s are the same map (§11: the same places)', () => {
  const places = (m: MapData) => m.nodes.map((n) => [n.id, n.lane, n.col, n.icon, n.gate]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));

  test('for every fixture, each node keeps its id, lane, column and icon from the Brief to the plan, and the gate is the same', () => {
    for (const [slug, b] of Object.entries(BRIEFS)) {
      const p = planOf(slug, b), brief = mapFromBrief(b), plan = mapFromPlan(b, p.screens, p.model, { seed: p.seed, look: p.look });
      expect([slug, places(plan)]).toEqual([slug, places(brief)]);
      expect([slug, plan.gate]).toEqual([slug, brief.gate]);
      expect([slug, plan.cols, plan.lanes]).toEqual([slug, brief.cols, brief.lanes]);
      expect([slug, plan.records.map((r) => [r.id, r.col])]).toEqual([slug, brief.records.map((r) => [r.id, r.col])]);
      expect([slug, plan.edges.map((e) => [e.id, e.a, e.b, e.path, e.kind])]).toEqual([slug, brief.edges.map((e) => [e.id, e.a, e.b, e.path, e.kind])]);
    }
  });

  test('the plan keeps the Brief screen’s icon (the plan’s page kinds have no board, calendar or public); a page only the plan has uses its own kind', () => {
    const plan: ScreensPlan = { ...HARBOUR_SCREENS, pages: [...HARBOUR_SCREENS.pages, { id: 'help', surface: 'site', path: '/help', title: 'Help', kind: 'inbox', about: '' }] };
    const m = mapFromPlan(harbour, plan, {});
    const icon = (id: string) => m.nodes.find((n) => n.id === id)!.icon;
    expect([icon('appointments'), icon('book'), icon('help')]).toEqual(['calendar-blank', 'globe', 'envelope-simple']);
    expect(HARBOUR_SCREENS.pages.find((p) => p.id === 'appointments')!.kind).toBe('list');
  });
});

describe('mapFromPlan: a page is for the people its area names (a real plan sets `roles` only on a page that narrows its area)', () => {
  const copper = BRIEFS['copperleaf-lettings'];
  const page = (id: string, surface: string, kind: ScreensPlan['pages'][number]['kind'], roles?: string) => ({ id, surface, path: `/${id}`, title: id, kind, about: '', ...(roles ? { roles } : {}) });
  // the shape of a built plan: a public entry area, an area per role, the pages without roles of their own but one
  const plan: ScreensPlan = {
    pages: [page('sign-in', 'entry', 'auth'), page('my-tenancy', 'tenant', 'dashboard'), page('report', 'tenant', 'form'), page('my-homes', 'owners', 'dashboard'), page('statement', 'owners', 'record'),
      page('portfolio', 'team', 'dashboard'), page('properties', 'team', 'list'), page('approvals', 'owners', 'list', 'MANAGER')],
    surfaces: {
      entry: { layout: 'storefront', access: 'public', basePath: '/', home: 'sign-in' },
      tenant: { layout: 'account', access: 'TENANT', basePath: '/my', home: 'my-tenancy', menu: 'tenant' },
      owners: { layout: 'account', access: 'LANDLORD', basePath: '/owner', home: 'my-homes', menu: 'owners' },
      team: { layout: 'console', access: 'MANAGER', basePath: '/team', home: 'portfolio', menu: 'team' },
    },
    navbar: {}, menus: {}, auth: { signInPage: 'sign-in', landing: { TENANT: 'my-tenancy', LANDLORD: 'my-homes', MANAGER: 'portfolio' } },
  };
  const m = mapFromPlan(copper, plan, {});
  const laneOf = (id: string) => m.lanes[m.nodes.find((n) => n.id === id)!.lane!][1];

  test('each page is in the lane of its area’s role; a page that sets its own roles is in theirs', () => {
    expect(m.lanes.map((l) => l[1])).toEqual(['landlord', 'tenant', 'manager']);
    expect(['my-tenancy', 'report', 'my-homes', 'statement', 'portfolio', 'properties', 'approvals'].map(laneOf)).toEqual(['tenant', 'tenant', 'landlord', 'landlord', 'manager', 'manager', 'manager']);
    expect(lane(m, 1)).toEqual(['my-tenancy', 'report']);
  });

  test('a page in the public area has no role, so it is in the first lane, and Sign in is the gate', () => {
    expect(m.gate).toBeDefined();
    expect(m.nodes.find((n) => n.id === 'sign-in')).toMatchObject({ gate: true });
    expect(problems(m)).toEqual([]);
  });
});

describe('mapFromPlan: edges of the data', () => {
  test('a plan with no records has no records lane and no error', () => {
    const m = mapFromPlan({ ...harbour, records: [] }, HARBOUR_SCREENS, { entities: [] });
    expect(m.records).toEqual([]);
    expect(m.nodes).toHaveLength(8);
    expect(problems(m)).toEqual([]);
  });

  test('a page with no or unknown roles goes to lane 0; roles written as the plan writes them are found', () => {
    const plan: ScreensPlan = { ...HARBOUR_SCREENS, pages: [...HARBOUR_SCREENS.pages, { id: 'faq', surface: 'site', path: '/faq', title: 'FAQ', kind: 'content', about: '' }, { id: 'ghost', surface: 'x', path: '/ghost', title: 'Ghost', roles: 'GHOST|@FRONT', kind: 'content', about: '' }] };
    const m = mapFromPlan(harbour, plan, {});
    expect(m.nodes.filter((n) => n.id === 'faq' || n.id === 'ghost').map((n) => n.lane)).toEqual([0, 0]);
    expect(m.nodes.find((n) => n.id === 'faq')!.secs.map((s) => s.kind)).toEqual(['hero', 'text']);
  });

  test('a plan with no pages is an empty map with its lanes', () => {
    const m = mapFromPlan(harbour, { ...HARBOUR_SCREENS, pages: [] }, {});
    expect(m.nodes.map((n) => n.id)).toEqual(['sign-in']);   // the gate stands in for the sign-in the plan has not planned yet
    expect(m.edges).toEqual([]);
    expect(m.lanes).toHaveLength(4);
  });

  test('a page open to @STAFF is in the first staff role’s lane; a group the plan does not carry names no lane', () => {
    const page = (id: string, roles: string) => ({ id, surface: 'staff', path: `/${id}`, title: id, roles, kind: 'list' as const, about: '' });
    const plan: ScreensPlan = { ...HARBOUR_SCREENS, pages: [...HARBOUR_SCREENS.pages, page('team', '@STAFF'), page('both', '@STAFF|PATIENT'), page('ops', '@OPS'), page('late', 'PATIENT|@STAFF')] };
    const m = mapFromPlan(harbour, plan, {});
    const laneOf = (id: string) => m.nodes.find((n) => n.id === id)!.lane;
    expect([laneOf('team'), laneOf('both'), laneOf('ops'), laneOf('late')]).toEqual([1, 1, 0, 0]);
    expect(problems(m)).toEqual([]);
  });

  test('every fixture project’s plan makes a map the engine can lay out', () => {
    for (const [slug, b] of Object.entries(BRIEFS)) {
      const p = planOf(slug, b);
      expect(problems(mapFromPlan(b, p.screens, p.model, { seed: p.seed, look: p.look }))).toEqual([]);
    }
  });
});
