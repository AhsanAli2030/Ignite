import { expect, test } from 'bun:test';
import type { Machine, MachineTransition } from 'studio-shared';
import { MAX_W, NODE_H, boxWidth, happyPath, layoutMachine, nodeWidth, type Rect } from './workflow-model';

const move = (from: string, to: string, roles = ['STAFF'], label = `${from} to ${to}`): MachineTransition => ({ action: `${from}_${to}`.toLowerCase(), label, from: [from], to, roles, system: false, guarded: false, effects: [], input: [] });
const appointment: Machine = {
  name: 'appointmentFlow', label: 'Appointment', subject: 'Appointment', initial: 'BOOKED', states: ['BOOKED', 'CHECKED_IN', 'SEEN', 'CANCELLED', 'MISSED'], final: ['SEEN', 'CANCELLED', 'MISSED'],
  transitions: [move('BOOKED', 'CHECKED_IN'), move('CHECKED_IN', 'SEEN'), move('BOOKED', 'CANCELLED'), move('BOOKED', 'MISSED'), move('SEEN', 'BOOKED')],
};
type Lay = Awaited<ReturnType<typeof layoutMachine>>;
/** Each state's box as drawn: as wide as the workflow's widest, around the middle of its node. */
const boxes = (m: Machine, lay: Lay): (Rect & { s: string })[] => m.states.map((s) => {
  const p = lay.positions[s], w = boxWidth(m);
  return { s, x: p.x + nodeWidth(s) / 2 - w / 2, y: p.y, w, h: NODE_H };
});
const meet = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const apart = (r: Rect[]) => r.every((a, i) => r.every((c, j) => j <= i || !meet(a, c)));
/** A point on a box's edge (within half a px): not inside it, not off it. */
const onEdge = (p: { x: number; y: number }, b: Rect) => {
  const inX = p.x >= b.x - 0.5 && p.x <= b.x + b.w + 0.5, inY = p.y >= b.y - 0.5 && p.y <= b.y + b.h + 0.5;
  return inX && inY && (Math.abs(p.x - b.x) < 0.5 || Math.abs(p.x - b.x - b.w) < 0.5 || Math.abs(p.y - b.y) < 0.5 || Math.abs(p.y - b.y - b.h) < 0.5);
};
/** Every move leaves the edge of its box and arrives on the edge of the other; no name covers a box or another name; all of it inside the drawing. */
function wellDrawn(m: Machine, lay: Lay) {
  const b = boxes(m, lay), of = (s: string) => b.find((x) => x.s === s)!;
  const moves = m.transitions.flatMap((t) => t.from.filter((f) => f !== t.to).map((f) => ({ f, to: t.to })));
  const routes = moves.map((_, i) => lay.routes[`e${i}`]);
  const labels = routes.flatMap((r) => (r.label ? [r.label] : []));
  return {
    boxesApart: apart(b),
    leaves: moves.every((mv, i) => onEdge(routes[i].points[0], of(mv.f))),
    arrives: moves.every((mv, i) => onEdge(routes[i].tip, of(mv.to))),
    namesClearOfBoxes: labels.every((l) => b.every((x) => !meet(l, x))),
    namesApart: apart(labels),
    inside: [...b, ...labels].every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= lay.width && r.y + r.h <= lay.height),
  };
}
const WELL = { boxesApart: true, leaves: true, arrives: true, namesClearOfBoxes: true, namesApart: true, inside: true };

test('the happy path is one straight row of equal boxes, left to right; the ways out hang under it; every move runs from edge to edge, its name clear of the boxes', async () => {
  const lay = await layoutMachine(appointment);
  const top = (s: string) => lay.positions[s].y;
  expect(new Set(['BOOKED', 'CHECKED_IN', 'SEEN'].map(top)).size).toBe(1);
  expect(lay.positions.BOOKED.x < lay.positions.CHECKED_IN.x && lay.positions.CHECKED_IN.x < lay.positions.SEEN.x).toBe(true);
  expect(top('CANCELLED')).toBeGreaterThan(top('BOOKED'));
  expect(top('MISSED')).toBe(top('CANCELLED'));
  expect(Object.keys(lay.routes)).toHaveLength(5);
  // a move along the row is a straight line between neighbours
  const [a, b] = lay.routes.e0.points;
  expect(a.y).toBe(b.y);
  expect(wellDrawn(appointment, lay)).toEqual(WELL);
});

test('a row that would be wider than the drawing may be turns back on a row under it, running the other way', async () => {
  const states = Array.from({ length: 9 }, (_, i) => `STATION_NUMBER_${i}`);
  const m: Machine = { name: 'long', label: 'Long', subject: 'Long', initial: states[0], states, final: [states.at(-1)!], transitions: states.slice(1).map((s, i) => move(states[i], s, ['STAFF'], 'Move on')) };
  expect(happyPath(m)).toHaveLength(states.length - 1);
  const lay = await layoutMachine(m);
  expect(lay.width).toBeLessThanOrEqual(MAX_W);
  const ys = [...new Set(states.map((s) => lay.positions[s].y))];
  expect(ys.length).toBeGreaterThan(1);
  expect(wellDrawn(m, lay)).toEqual(WELL);
  // the second row runs back: its first box is under the end of the first row, the next one to its left
  const first = states.findIndex((s) => lay.positions[s].y === ys[1]);
  expect(lay.positions[states[first]].x).toBeCloseTo(lay.positions[states[first - 1]].x, 0);
  expect(lay.positions[states[first + 1]].x).toBeLessThan(lay.positions[states[first]].x);
});

test('a state that leads back onto the row is drawn over it, a bridge from the box that leads there to the one it leads back to; one that leads back where it came from stands over and right of it', async () => {
  const rescheduled: Machine = {
    ...appointment, states: ['BOOKED', 'CHECKED_IN', 'RESCHEDULED', 'SEEN', 'CANCELLED', 'MISSED'],
    transitions: [{ ...move('BOOKED', 'CHECKED_IN', ['STAFF'], 'Check in'), from: ['BOOKED', 'RESCHEDULED'] }, move('CHECKED_IN', 'SEEN'), move('BOOKED', 'CANCELLED'), move('BOOKED', 'MISSED'), move('BOOKED', 'RESCHEDULED', ['STAFF'], 'Move to another day')],
  };
  const lay = await layoutMachine(rescheduled);
  const mid = (s: string, l = lay) => l.positions[s].x + nodeWidth(s) / 2;
  expect(lay.positions.RESCHEDULED.y).toBeLessThan(lay.positions.BOOKED.y);
  expect(mid('RESCHEDULED')).toBeCloseTo((mid('BOOKED') + mid('CHECKED_IN')) / 2, 0);
  expect(wellDrawn(rescheduled, lay)).toEqual(WELL);

  const review: Machine = {
    name: 'review', label: 'Review', subject: 'Doc', initial: 'DRAFT', states: ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED'], final: ['APPROVED'],
    transitions: [move('DRAFT', 'IN_REVIEW', ['STAFF'], 'Send'), move('IN_REVIEW', 'APPROVED', ['STAFF'], 'Approve'), move('IN_REVIEW', 'CHANGES_REQUESTED', ['STAFF'], 'Ask for changes'), move('CHANGES_REQUESTED', 'IN_REVIEW', ['STAFF'], 'Send again')],
  };
  const r = await layoutMachine(review);
  expect(r.positions.CHANGES_REQUESTED.y).toBeLessThan(r.positions.IN_REVIEW.y);
  expect(mid('CHANGES_REQUESTED', r)).toBeGreaterThan(mid('IN_REVIEW', r));
  expect(wellDrawn(review, r)).toEqual(WELL);
});
