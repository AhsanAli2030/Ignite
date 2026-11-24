import { expect, test } from 'bun:test';
import type { Machine, MachineTransition } from 'studio-shared';
import { MAX_W, NODE_H, happyPath, layoutMachine, nodeWidth } from './workflow-model';

const move = (from: string, to: string, roles = ['STAFF']): MachineTransition => ({ action: `${from}_${to}`.toLowerCase(), label: `${from} to ${to}`, from: [from], to, roles, system: false, guarded: false, effects: [], input: [] });
const appointment: Machine = {
  name: 'appointmentFlow', label: 'Appointment', subject: 'Appointment', initial: 'BOOKED', states: ['BOOKED', 'CHECKED_IN', 'SEEN', 'CANCELLED', 'MISSED'], final: ['SEEN', 'CANCELLED', 'MISSED'],
  transitions: [move('BOOKED', 'CHECKED_IN'), move('CHECKED_IN', 'SEEN'), move('BOOKED', 'CANCELLED'), move('BOOKED', 'MISSED')],
};
const boxes = (pos: Record<string, { x: number; y: number }>) => Object.entries(pos).map(([s, p]) => ({ s, x: p.x, y: p.y, w: nodeWidth(s), h: NODE_H }));
const apart = (b: ReturnType<typeof boxes>) => b.every((a, i) => b.every((c, j) => j <= i || a.x + a.w <= c.x || c.x + c.w <= a.x || a.y + a.h <= c.y || c.y + c.h <= a.y));

test('the happy path is one straight row, left to right; the ways out hang under it; no two stations cover each other', async () => {
  const lay = await layoutMachine(appointment);
  const dotY = (s: string) => lay.positions[s].y;
  expect(new Set(['BOOKED', 'CHECKED_IN', 'SEEN'].map(dotY)).size).toBe(1);
  expect(lay.positions.BOOKED.x < lay.positions.CHECKED_IN.x && lay.positions.CHECKED_IN.x < lay.positions.SEEN.x).toBe(true);
  expect(dotY('CANCELLED')).toBeGreaterThan(dotY('BOOKED'));
  expect(dotY('MISSED')).toBe(dotY('CANCELLED'));
  expect(apart(boxes(lay.positions))).toBe(true);
  expect(Object.keys(lay.routes)).toHaveLength(4);
});

test('a track that would be wider than the drawing may be turns back on a row under it, running the other way', async () => {
  const states = Array.from({ length: 9 }, (_, i) => `STATION_NUMBER_${i}`);
  const m: Machine = { name: 'long', label: 'Long', subject: 'Long', initial: states[0], states, final: [states.at(-1)!], transitions: states.slice(1).map((s, i) => move(states[i], s)) };
  expect(happyPath(m)).toHaveLength(states.length - 1);
  const lay = await layoutMachine(m);
  expect(lay.width).toBeLessThanOrEqual(MAX_W);
  const ys = [...new Set(states.map((s) => lay.positions[s].y))];
  expect(ys.length).toBeGreaterThan(1);
  expect(apart(boxes(lay.positions))).toBe(true);
  // the second row runs back: its first station is under the end of the first row, the next one to its left
  const first = states.findIndex((s) => lay.positions[s].y === ys[1]);
  expect(lay.positions[states[first]].x + nodeWidth(states[first]) / 2).toBeCloseTo(lay.positions[states[first - 1]].x + nodeWidth(states[first - 1]) / 2, 0);
  expect(lay.positions[states[first + 1]].x).toBeLessThan(lay.positions[states[first]].x);
});
