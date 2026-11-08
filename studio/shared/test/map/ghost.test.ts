import { describe, expect, test } from 'bun:test';
import { harbourMid } from '../../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../../web/src/lib/mock/studio/site/fixtures';
import { applyPatch, applySitePatch, holdPlaces, mapFromBrief, mapFromSite, questionNotes, type AskedQuestion, type Brief, type BriefPatch, type MapData, type OpenQuestion, type SiteBrief } from '../../src';

/**
 * A map drawn for a preview keeps what is real where it is (`holdPlaces`): the screens the answer adds take free cells, what it takes out stays, and the
 * notes keep theirs. Harbour partway has its lanes Patient (Book online), Front desk (Today, Appointments, Patients, Invoices, …), Physio (nothing yet) and
 * Operations manager (Clinics); a website's tree has Home above its row of pages.
 */
const base = (d: MapData): MapData => ({ ...d, records: [], cols: Math.max(1, ...d.nodes.map((n) => (n.col ?? 0) + 1)) });
const open: AskedQuestion = { text: 'When a patient misses an appointment, what should happen?', label: 'If they miss it?', about: 'page:today' };
const withNotes = (d: MapData, b: { openQuestions: OpenQuestion[] }, asking: AskedQuestion | null, keep?: Map<string, { lane?: number; col?: number }>): MapData => {
  const q = questionNotes(b, d, asking, undefined, keep);
  return { ...d, notes: q.notes, edges: [...d.edges, ...q.edges], cols: q.cols };
};
const at = (d: MapData, id: string) => d.nodes.find((n) => n.id === id)!;
const place = (n: { lane?: number; col?: number; depth?: number; idx?: number }) => [n.lane, n.col, n.depth, n.idx];
const MY_DAY: Brief['screens'][number] = { key: 'myDay', title: 'My day', roles: ['physio'], purpose: 'Today’s patients, in order', kind: 'list' };

const mid = harbourMid().brief;
const real = withNotes(base(mapFromBrief(mid)), mid, open);
const preview = (patches: BriefPatch[]) => { const b = patches.reduce(applyPatch, mid); return { b, ...holdPlaces(real, base(mapFromBrief(b))) }; };

describe('holdPlaces: an app', () => {
  test('every screen the real map has keeps its lane and row, and the answer’s new screen takes a free cell in its own lane', () => {
    const { map, removed } = preview([{ path: 'screens.-', value: MY_DAY }]);
    expect(removed).toEqual([]);
    for (const n of real.nodes) expect(place(at(map, n.id))).toEqual(place(n));
    const mine = at(map, 'my-day'), cells = real.nodes.filter((n) => !n.gate).map((n) => `${n.lane}:${n.col}`);
    expect(mine.lane).toBe(map.lanes.findIndex(([, k]) => k === 'physio'));
    expect(cells).not.toContain(`${mine.lane}:${mine.col}`);
  });

  test('a new screen avoids the cells of the real notes, of the lines that cross the lanes, and of its neighbours', () => {
    const noteCells = real.notes!.map((n) => `${n.lane}:${n.col}`);
    const { map } = preview([{ path: 'screens.-', value: MY_DAY }, { path: 'screens.-', value: { ...MY_DAY, key: 'myWeek', title: 'My week' } }]);
    const a = at(map, 'my-day'), b = at(map, 'my-week');
    expect(`${a.lane}:${a.col}`).not.toBe(`${b.lane}:${b.col}`);
    for (const n of [a, b]) expect(noteCells).not.toContain(`${n.lane}:${n.col}`);
  });

  test('a screen the answer re-words keeps its place and takes the new words', () => {
    const i = mid.screens.findIndex((s) => s.key === 'today');
    const { map } = preview([{ path: `screens.${i}.purpose`, value: 'Who missed, and who is next' }]);
    expect(place(at(map, 'today'))).toEqual(place(at(real, 'today')));
    expect(at(map, 'today').sub).toBe('Who missed, and who is next');
  });

  test('a screen the answer takes out stays where it is, and is named', () => {
    const i = mid.screens.findIndex((s) => s.key === 'patients');
    const { map, removed } = preview([{ op: 'remove', path: `screens.${i}` }]);
    expect(removed).toEqual(['patients']);
    expect(place(at(map, 'patients'))).toEqual(place(at(real, 'patients')));
  });

  test('the grid it is laid on is the real map’s, the rows grow only for what falls outside it, and lanes the answer adds follow the real ones', () => {
    const { map } = preview([{ path: 'screens.-', value: MY_DAY }]);
    expect(map.held).toEqual({ lanes: real.lanes.length, cols: real.cols, kids: 0 });
    expect(map.cols).toBeGreaterThanOrEqual(real.cols);
    const added = mid.roles.concat([{ key: 'auditor', label: 'Auditor', description: 'Reads', staff: true }]);
    const b = applyPatch({ ...mid, roles: added } as Brief, { path: 'screens.-', value: { key: 'audit', title: 'Audit', roles: ['auditor'], purpose: 'Reads the log', kind: 'list' } });
    const out = holdPlaces(real, base(mapFromBrief(b))).map;
    expect(out.lanes.slice(0, real.lanes.length)).toEqual(real.lanes);
    expect(out.lanes.at(-1)).toEqual(['Auditor', 'auditor']);
    expect(at(out, 'audit').lane).toBe(real.lanes.length);
  });

  test('with no free cell near, the new screen takes one further along and the board grows by a row', () => {
    const crowded: MapData = { ...real, nodes: [...real.nodes, ...[0, 1, 2, 3, 4, 5].map((c) => ({ ...at(real, 'today'), id: `x${c}`, lane: 2, col: c }))], cols: Math.max(real.cols, 6) };
    const { map } = holdPlaces(crowded, base(mapFromBrief(applyPatch(mid, { path: 'screens.-', value: MY_DAY }))));
    expect(at(map, 'my-day').col).toBeGreaterThanOrEqual(6);
    expect(map.cols).toBeGreaterThan(6);
  });
});

describe('holdPlaces: a website', () => {
  const marrow = SITES.find((s) => s.slug === 'marrowgrain')!;
  const mm = marrow.mid!().brief as SiteBrief;
  const tree = (b: SiteBrief): MapData => ({ ...mapFromSite(b), records: [] });
  const r = tree(mm);
  const wholesale = marrow.brief.pages[2], visit = marrow.brief.pages[3];

  test('the pages the real map has keep their slot in the row, and the pages the answer adds follow them', () => {
    const b = [{ path: 'pages.-', value: wholesale }, { path: 'pages.-', value: visit }].reduce<SiteBrief>((x, p) => applySitePatch(x, p), mm);
    const { map } = holdPlaces(r, tree(b));
    for (const n of r.nodes) expect(place(at(map, n.id))).toEqual(place(n));
    expect(at(map, 'wholesale').idx).toBe(1);
    expect(at(map, 'visit').idx).toBe(2);
    expect(map.held).toEqual({ lanes: 0, cols: r.cols, kids: 1 });
  });

  test('a page the answer takes out stays', () => {
    const b = applySitePatch(mm, { op: 'remove', path: 'pages.1' });
    const { map, removed } = holdPlaces(r, tree(b));
    expect(removed).toEqual(['coffees']);
    expect(place(at(map, 'coffees'))).toEqual(place(at(r, 'coffees')));
  });
});

describe('questionNotes: notes that have a cell keep it', () => {
  const b = harbourMid().brief;
  const d = base(mapFromBrief(b));

  test('a note is put where it was when that is still a place, and the others are placed around it', () => {
    const free = questionNotes(b, d, open);
    const keep = new Map(free.notes.map((n) => [n.id, { lane: n.lane, col: n.col }]));
    const crowded: MapData = { ...d, nodes: d.nodes.map((n) => (n.id === 'invoices' ? { ...n, col: (n.col ?? 0) + 1 } : n)) };   // a screen has moved
    const kept = questionNotes(b, crowded, open, undefined, keep);
    for (const n of kept.notes) if (n.id === 'q-open') expect([n.lane, n.col]).toEqual([keep.get('q-open')!.lane, keep.get('q-open')!.col]);
  });

  test('a pinned cell that a screen now holds is not used: the note searches as it always did', () => {
    const free = questionNotes(b, d, open), n0 = free.notes[0];
    const onIt: MapData = { ...d, nodes: [...d.nodes, { ...at(d, 'today'), id: 'blocker', lane: n0.lane, col: n0.col }] };
    const out = questionNotes(b, onIt, open, undefined, new Map([[n0.id, { lane: n0.lane, col: n0.col }]]));
    const same = out.notes.find((n) => n.id === n0.id)!;
    expect([same.lane, same.col]).not.toEqual([n0.lane, n0.col]);
  });
});

