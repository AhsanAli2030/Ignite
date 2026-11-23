import { describe, expect, test } from 'bun:test';
import { briefSchema, emptyBrief, type Brief, type MapData } from '../../src';
import { BRIEFS } from '../../../web/src/lib/mock/studio/fixtures';
import { HARBOUR } from '../../../web/src/app/(studio)/dev/kiln/harbour-map';
import { areasOf, mapFromBrief, plural, tablePlural } from '../../src/map/from-brief';
import { problems } from '../../src/map/check';

const harbour = BRIEFS.harbour;
const lane = (m: MapData, i: number) => m.nodes.filter((n) => n.lane === i).sort((a, b) => a.col! - b.col!).map((n) => n.id);
const verbOf = (m: MapData, a: string, b: string) => { const e = m.edges.find((x) => x.a === a && x.b === b); return m.verbs.find((v) => v.edge === e?.id)?.t; };
const withBrief = (over: Partial<Brief>) => briefSchema.parse({ ...harbour, ...over });

describe('mapFromBrief: Harbour Clinics', () => {
  const m = mapFromBrief(harbour);

  test('lanes are the roles, non-staff first, then the brief order', () => {
    expect(m.lanes.map((l) => l[1])).toEqual(['patient', 'frontDesk', 'physio', 'manager']);
    expect(m.lanes[1]).toEqual(['Front desk', 'frontDesk']);
    expect(m.keeps).toEqual(['What it keeps', 'tables']);
  });

  test('the map reads top-down: a landing page the journey reaches sits a row below where it comes from; a lane fills its free rows from the top', () => {
    const row = (id: string) => m.nodes.find((n) => n.id === id)!.col;
    expect([row('book'), row('today'), row('my-day')]).toEqual([0, 1, 2]);   // flowmap.js HARBOUR: Book online, Today, My day
    expect(lane(m, 1)).toEqual(['appointments', 'today', 'patients', 'invoices']);
    expect(lane(m, 0)).toEqual(['book']);
    expect(lane(m, 2)).toEqual(['my-day']);
    expect(lane(m, 3)).toEqual(['clinics']);
    expect(m.cols).toBe(4);
    for (const e of m.edges.filter((x) => !x.kind)) expect(row(e.b)).toBeGreaterThan(row(e.a));
  });

  test('Sign in is the gate across the staff lanes, not in a lane', () => {
    expect(m.gate).toEqual({ id: 'sign-in', from: 1, to: 3 });
    const g = m.nodes.find((n) => n.id === 'sign-in')!;
    expect(g).toMatchObject({ gate: true, icon: 'lock-simple', route: '/sign-in', name: 'Sign in' });
    expect(g.lane).toBeUndefined();
  });

  test('the journey: book → today “books”, today → myDay “Finish”; no loop back', () => {
    expect(verbOf(m, 'book', 'today')).toEqual(['books', 'book']);
    expect(verbOf(m, 'today', 'my-day')).toEqual(['Finish', 'complete']);
    // down from Book online (nothing under it), out of Today's side (Patients is under it); each verb on the long run down
    expect(m.edges.filter((e) => !e.kind).map((e) => [e.a, e.b, e.path])).toEqual([['book', 'today', 'end-side'], ['today', 'my-day', 'side-start']]);
    expect(m.verbs.map((v) => [v.t[0], v.seg])).toEqual([['books', 0], ['Finish', 1]]);
    expect(m.edges.some((e) => e.a === 'my-day' && e.b === 'today')).toBe(false);
  });

  test('soft edges link consecutive nodes in a lane', () => {
    const soft = m.edges.filter((e) => e.kind === 'soft').map((e) => [e.a, e.b]);
    expect(soft).toEqual([['appointments', 'today'], ['today', 'patients'], ['patients', 'invoices']]);
    expect(m.edges.find((e) => e.kind === 'soft')!.path).toBe('u');
  });

  test('icons follow the screen kind', () => {
    const icon = (id: string) => m.nodes.find((n) => n.id === id)!.icon;
    expect([icon('today'), icon('my-day'), icon('appointments'), icon('book')]).toEqual(['squares-four', 'list-bullets', 'calendar-blank', 'globe']);
  });

  test('nodes carry their route, the first clause of the purpose and sections drawn from the page kind', () => {
    const t = m.nodes.find((n) => n.id === 'today')!;
    expect(t).toMatchObject({ route: '/today', sub: 'The day’s appointments, by clinic' });
    expect(t.secs.map((s) => s.kind)).toEqual(['nums', 'list', 'table']);
    expect(t.secs.flatMap((s) => s.uses)).toEqual([]);   // “Today” is named after no record
    expect(m.nodes.find((n) => n.id === 'patients')!.secs[1]).toMatchObject({ kind: 'table', label: ['Patients', 'patients'], uses: ['patient', 'clinic'] });
    expect(m.nodes.find((n) => n.id === 'my-day')!.route).toBe('/my-day');
    expect(m.nodes.find((n) => n.id === 'appointments')!.secs.map((s) => s.kind)).toEqual(['chips', 'cal']);
  });

  test('records: one per Brief record, each in the row of the page named after it; columns from the fields', () => {
    expect(m.records.map((r) => [r.id, r.col])).toEqual([['patient', 2], ['appointment', 0], ['clinic', 1], ['invoice', 3]]);   // as flowmap.js HARBOUR's
    const a = m.records.find((r) => r.id === 'appointment')!;
    expect(a).toMatchObject({ name: 'Appointments', table: 'appointments', rows: [], n: 0 });
    expect(a.cols).toContainEqual(['patient_id', '→ patients']);
    expect(a.cols).toContainEqual(['kind', 'enum · 3']);
    expect(a.cols).toContainEqual(['deposit_paid', 'boolean']);
    expect(a.cols).toContainEqual(['starts_at', 'datetime']);
  });

  test('the look comes from the Brief’s design', () => {
    expect(m.look).toMatchObject({ canvas: '#F6F8F7', ink: '#14211F', accent: '#1F7A6D', head: 'Fraunces', body: 'Inter', serif: true, name: 'Clinical but warm' });
    for (const k of ['surface', 'muted', 'on', 'soft', 'rule'] as const) expect(m.look![k]).toMatch(/^#[0-9A-F]{6}$/);
  });

  test('agrees with the hand-drawn map on names, lanes, gate and records', () => {
    expect(m.lanes).toEqual(HARBOUR.lanes);
    expect(m.gate).toMatchObject({ from: HARBOUR.gate!.from, to: HARBOUR.gate!.to });
    expect(m.records.map((r) => r.table).sort()).toEqual(HARBOUR.records.map((r) => r.table).sort());
    for (const [id, hand] of [['today', 'today'], ['appointments', 'appts'], ['patients', 'patients'], ['clinics', 'clinics'], ['invoices', 'invoices'], ['book', 'book']]) {
      const [d, h] = [m.nodes.find((n) => n.id === id)!, HARBOUR.nodes.find((n) => n.id === hand)!];
      expect([d.name, d.route, d.lane]).toEqual([h.name, h.route, h.lane]);
    }
    expect(m.nodes.find((n) => n.id === 'my-day')).toMatchObject({ name: 'My day', route: '/my-day', lane: 2 });
  });

  test('is a map the engine can lay out', () => expect(problems(m)).toEqual([]));
});

describe('mapFromBrief: edges of the data', () => {
  test('an empty brief is an empty map: no nodes, no edges, no throw', () => {
    const m = mapFromBrief(emptyBrief());
    expect(m).toMatchObject({ nodes: [], edges: [], verbs: [], records: [], lanes: [], cols: 1 });
    expect(m.gate).toBeUndefined();
    expect(m.look).toBeUndefined();
  });

  test('a role with no screens keeps its lane', () => {
    const m = mapFromBrief(withBrief({ roles: [...harbour.roles, { key: 'volunteer', label: 'Volunteer', description: '', staff: false }] }));
    expect(m.lanes.map((l) => l[1])).toEqual(['patient', 'volunteer', 'frontDesk', 'physio', 'manager']);
    expect(lane(m, 1)).toEqual([]);
    expect(lane(m, 2)).toContain('today');
    expect(m.gate).toMatchObject({ from: 2, to: 4 });
    expect(problems(m)).toEqual([]);
  });

  test('a screen whose roles are all unknown goes to lane 0', () => {
    const m = mapFromBrief(withBrief({ screens: [...harbour.screens, { key: 'about', title: 'About', roles: ['ghost'], purpose: '', kind: 'public' }] }));
    expect(m.nodes.find((n) => n.id === 'about')!.lane).toBe(0);
    expect(lane(m, 0)).toEqual(['book', 'about']);
    expect(problems(m)).toEqual([]);
  });

  test('a screen with no roles at all goes to lane 0', () => {
    const m = mapFromBrief(withBrief({ screens: [{ key: 'faq', title: 'FAQ', roles: [], purpose: '', kind: 'public' }] }));
    expect(lane(m, 0)).toEqual(['faq']);
  });

  test('screens with no roles in the brief get one lane for everyone', () => {
    const m = mapFromBrief(briefSchema.parse({ app: {}, design: {}, demo: {}, screens: [{ key: 'home', title: 'Home', kind: 'public' }] }));
    expect(m.lanes).toEqual([['Everyone', 'everyone']]);
    expect(lane(m, 0)).toEqual(['home']);
    expect(problems(m)).toEqual([]);
  });

  test('staff but no Sign in screen: the gate is made, so the plan will not move things', () => {
    const m = mapFromBrief(BRIEFS.tidemark);
    expect(m.lanes.map((l) => l[1])).toEqual(['admin', 'employee']);
    expect(m.gate).toEqual({ id: 'sign-in', from: 0, to: 1 });
    expect(m.nodes.find((n) => n.id === 'work-item-board')).toMatchObject({ icon: 'kanban' });
    expect(m.records.find((r) => r.id === 'workItem')!.col).toBe(m.nodes.find((n) => n.id === 'work-item-board')!.col);
    expect(problems(m)).toEqual([]);
  });

  test('no staff, no gate: a Sign in screen is just a screen', () => {
    const m = mapFromBrief(withBrief({ roles: [{ key: 'guest', label: 'Guest', description: '', staff: false }], screens: [{ key: 'signIn', title: 'Sign in', roles: ['guest'], purpose: '', kind: 'form' }] }));
    expect(m.gate).toBeUndefined();
    expect(m.nodes.map((n) => [n.id, n.gate])).toEqual([['sign-in', undefined]]);
  });

  test('the journey follows the first lifecycle’s role changes (Northwind Kitchen)', () => {
    const m = mapFromBrief(BRIEFS['northwind-kitchen']);
    const label = (key: string) => BRIEFS['northwind-kitchen'].lifecycles[0].moves.find((x) => x.key === key)!.label;
    expect(verbOf(m, 'order-form', 'prep')).toEqual([label('prep'), 'prep']);
    expect(verbOf(m, 'prep', 'route')).toEqual([label('dispatch'), 'dispatch']);
    expect(m.edges.filter((e) => !e.kind)).toHaveLength(2);
    expect(problems(m)).toEqual([]);
  });

  test('the first non-staff role in the moves starts the journey, without a verb unless the page says one (Copperleaf)', () => {
    const m = mapFromBrief(BRIEFS['copperleaf-lettings']);
    expect(m.lanes.map((l) => l[1])).toEqual(['landlord', 'tenant', 'manager']);
    expect(m.edges.filter((e) => !e.kind).map((e) => [e.a, e.b])).toEqual([['my-tenancy', 'portfolio']]);   // the landlord is in no move of the tenancy
    expect(m.verbs).toEqual([]);
    expect(problems(m)).toEqual([]);
  });

  test('no entry verb when the first state is not the entry page’s verb', () => {
    const b = withBrief({ lifecycles: [{ ...harbour.lifecycles[0], states: [{ key: 'NEW', label: 'New' }, ...harbour.lifecycles[0].states.slice(1)] }] });
    const m = mapFromBrief(b);
    expect(m.edges.some((e) => e.a === 'book' && e.b === 'today')).toBe(true);
    expect(verbOf(m, 'book', 'today')).toBeUndefined();
  });

  test('a role whose landing screen is in another lane joins the journey at its own lane’s first node, not the other lane’s', () => {
    const b = withBrief({ roles: harbour.roles.map((r) => (r.key === 'physio' ? { ...r, landsOn: 'appointments' } : r)) });
    const m = mapFromBrief(b);
    expect(lane(m, 2)).toEqual(['my-day']);
    expect(m.edges.filter((e) => !e.kind).map((e) => [e.a, e.b])).toEqual([['book', 'today'], ['today', 'my-day']]);
    expect(m.edges.filter((e) => e.b === 'appointments' || e.a === 'appointments').map((e) => e.kind)).toEqual(['soft']);   // only the quiet link down its lane
    expect(problems(m)).toEqual([]);
  });

  test('every fixture brief makes a map the engine can lay out', () => {
    for (const b of Object.values(BRIEFS)) expect(problems(mapFromBrief(b))).toEqual([]);
  });

  test('palette without all three colours: no look; bad hex is ignored', () => {
    expect(mapFromBrief(withBrief({ design: { ...harbour.design, palette: { canvas: '', ink: '#000', accent: '#f00' } } })).look).toBeUndefined();
    expect(mapFromBrief(withBrief({ design: { ...harbour.design, palette: { canvas: 'cream', ink: '#000', accent: '#f00' } } })).look).toBeUndefined();
    const L = mapFromBrief(withBrief({ design: { ...harbour.design, palette: { canvas: '#111', ink: '#EEE', accent: '#FA0' }, typeface: { heading: '', body: '' } } })).look!;
    expect([L.head, L.body, L.serif, L.on]).toEqual(['Inter', 'Inter', false, '#111']);
  });
});

describe('mapFromBrief: records that point at themselves', () => {
  test('a work item\'s parent is a work item: a page about work items counts it once, beside the people it is assigned to', () => {
    const tidemark = BRIEFS.tidemark;
    expect(tidemark.records.find((r) => r.key === 'workItem')!.fields.some((f) => f.relation?.to === 'workItem')).toBe(true);
    const m = mapFromBrief({ ...tidemark, screens: tidemark.screens.map((s) => (s.key === 'workItemList' ? { ...s, kind: 'dashboard' as const } : s)) });
    const nums = m.nodes.find((n) => n.id === 'work-item-list')!.secs.find((x) => x.kind === 'nums')!;
    expect(nums.uses).toEqual(['workItem', 'employee']);
    for (const sec of m.nodes.flatMap((n) => n.secs)) expect(new Set(sec.uses).size).toBe(sec.uses.length);
  });
});

describe('areasOf', () => {
  test('one section per row, a map two rows tall, a form beside the band before it', () => {
    expect(areasOf([])).toBeUndefined();
    expect(areasOf([{ id: 'a', kind: 'list' }, { id: 'b', kind: 'map' }])).toBe('"a" "b" "b"');
    expect(areasOf([{ id: 'h', kind: 'hero' }, { id: 'b', kind: 'band' }, { id: 'n', kind: 'form' }])).toBe('"h h" "b n"');
  });
});

describe('mapFromBrief with what is made from the Brief before a plan', () => {
  test('a record lists the details of the data model its skeleton compiles to, and the demo rows made for it', () => {
    const m = mapFromBrief(harbour, { model: { entities: [{ model: 'Invoice', label: ['amount'], fields: { reference: 'string!unique' } }] }, seed: { counts: { Clinic: 6 }, sample: { Clinic: [{ name: 'Harbour Quay', phone: '0131 555 0100' }] } } });
    expect(m.records.find((r) => r.id === 'invoice')!.cols.map((c) => c[0])).toContain('reference');
    const clinic = m.records.find((r) => r.id === 'clinic')!;
    expect(clinic.n).toBe(6);
    expect(clinic.rows.map((r) => r[1])).toEqual(['Harbour Quay']);
    expect(mapFromBrief(harbour).records.find((r) => r.id === 'invoice')!.cols.map((c) => c[0])).not.toContain('reference');
  });
});

describe('a label\'s plural, as a person reads it', () => {
  test('leaves a label that already reads as one, and keeps the generator\'s rule for a table', () => {
    expect(['Dog', 'Booking', 'Opening hours', 'Notes', 'Class', 'Status', 'Category'].map(plural)).toEqual(['Dogs', 'Bookings', 'Opening hours', 'Notes', 'Classes', 'Statuses', 'Categories']);
    expect(tablePlural('opening_hours')).toBe('opening_hourses');   // the table's real name: the app generator pluralises every key the same way
  });
});
