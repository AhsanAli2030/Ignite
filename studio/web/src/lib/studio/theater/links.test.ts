import { beforeAll, expect, test } from 'bun:test';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { compileSkeleton } from '@/lib/studio/skeleton';
import { factsOf, linksOf, roleIndex } from './links';
import { roleBook } from './roles';
import { layoutWorld, type World, type WorldInput } from './world';

const harbour = (): WorldInput => {
  const c = compileSkeleton(BRIEFS.harbour);
  if (!c?.ok) throw new Error('Harbour does not compile');
  return { spec: c.state, brief: BRIEFS.harbour, drafted: null, built: [], name: 'Harbour Clinics' };
};
let w: World;
// (ELK in the test's own thread, as world.test.ts runs it)
beforeAll(async () => {
  const self = Object.getOwnPropertyDescriptor(globalThis, 'self');
  delete (globalThis as { self?: unknown }).self;
  try { w = await layoutWorld(harbour()); } finally { if (self) Object.defineProperty(globalThis, 'self', self); }
});

test('a piece lights what it is joined to: a state its moves, a move its states, a table its links and its workflow, a page its area', () => {
  const spec = harbour().spec;
  const move = w.edges.find((e) => e.type === 'move')!;
  const from = w.nodes.find((n) => n.id === move.source)!, to = w.nodes.find((n) => n.id === move.target)!;
  expect(linksOf(w, spec, move.data.key).sort()).toEqual([`state:${from.id.slice(2)}`, `state:${to.id.slice(2)}`].sort());
  expect(linksOf(w, spec, `state:${from.id.slice(2)}`)).toContain(move.data.key);
  const table = linksOf(w, spec, 'table:Appointment');
  expect(table.some((k) => k.startsWith('rel:'))).toBe(true);
  expect(table.some((k) => k.startsWith('flow:'))).toBe(true);
  const page = w.nodes.find((n) => n.type === 'page')!;
  expect(linksOf(w, spec, page.type === 'page' ? page.data.key : '')).toContain(`area:${page.type === 'page' ? page.data.page.surface : ''}`);
});

test('a move’s facts say who makes it and where it goes; a role’s moves are known on its workflow', () => {
  const spec = harbour().spec, book = roleBook(BRIEFS.harbour, spec.roles);
  const move = w.edges.find((e) => e.type === 'move' && e.data.t.roles.length)!;
  const f = factsOf(w, spec, book, move.data.key)!;
  expect(f.kind).toBe('Move');
  expect(f.facts.find((x) => x.label === 'Who makes it')!.items.map((i) => i.role)).toEqual(move.data.t.roles);
  expect(f.facts.find((x) => x.label === 'Where it goes')!.items).toHaveLength(2);
  const { moves, states } = roleIndex(w);
  const role = move.data.t.roles[0];
  expect(moves[move.data.machine].filter((m) => m.roles.includes(role)).map((m) => m.key)).toContain(move.data.key);
  expect(states[`state:${move.source.slice(2)}`]).toContain(role);
});
