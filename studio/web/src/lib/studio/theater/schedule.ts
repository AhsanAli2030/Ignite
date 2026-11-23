/**
 * When each scene plays and when each thing in it appears. The data model, the workflows, the look and the demo data
 * are made within seconds of Approve (or before it), so they are performed at a watchable pace; the site map and the
 * pages are live. Rules, from the design:
 * - never early: a performed scene starts only once its data exists (else the stage waits on it, live);
 * - the site map is never more than 10 s late: once its frame lands, what is still to be performed squeezes into the
 *   10 s after it (with floors), and a scene whose data comes later still plays as a short cut-in when it lands;
 * - Skip collapses everything not yet revealed to the moment of the Skip.
 * Pure: the same run, the same moment and the same choices always give the same schedule.
 */
import type { Beat, Milestones, Reveal, RevealPlan, SceneKey, Schedule, Sizes } from './types';

type Performed = 'data' | 'workflows' | 'look' | 'demo';
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Natural durations (ms), before the pace. */
function natural(s: Sizes): Record<Performed, number> {
  const n = s.tables.length;
  const data = 2800 + Math.min(n * clamp(7000 / Math.max(1, n), 450, 1300), 11000);
  const each = s.machines.map((m, i) => (i < 4 ? clamp(900 + 300 * m.states.length + 200 * m.moves.length, 2200, 5000) : 700));
  const workflows = s.machines.length ? clamp(each.reduce((a, b) => a + b, 0) + (s.other.length ? 600 : 0), 4000, 16000) : s.other.length ? 2500 : 0;
  const look = 7000 + (s.art ? 1000 : 0);
  const rows = s.featured.reduce((a, f) => a + f.rows, 0);
  const demo = clamp(1400 + rows * 220 + Math.min(6, s.people.length) * 500 + 1000, 5000, 10000);
  return { data, workflows, look, demo };
}

/** Floors a squeezed scene keeps (ms). */
const FLOOR: Record<Performed, number> = { data: 3000, workflows: 3000, look: 2500, demo: 2500 };
const CUT_IN = 2500;

export type ScheduleOptions = { skipAt: number | null; reduced: boolean };

export function schedule(s: Sizes, m: Milestones, o: ScheduleOptions): Schedule {
  const nat = natural(s);
  const sum = nat.data + nat.workflows + nat.look + nat.demo;
  const pace = clamp(46000 / Math.max(1, sum), 0.85, 1.15) * (o.reduced ? 0.25 : 1);
  const dur = (k: Performed) => (o.reduced ? Math.max(1500, nat[k] * pace) : nat[k] * pace);
  const readyAt: Record<Performed, number | null> = {
    // the workflows lead (one-canvas design §3.10): they play once they are written; the tables once they are, or from the plan's own list of them
    workflows: m.workflowsDone,
    data: m.schemaDone ?? (m.plan !== null && s.tables.length ? m.plan : null),
    look: m.look,
    demo: m.seedMade,
  };
  // a scene with nothing in it (no workflows) is not played; workflows not written yet are waited for (they lead, whatever is written first)
  const queue: Performed[] = (['workflows', 'data', 'look', 'demo'] as Performed[]).filter((k) => k !== 'workflows' || s.machines.length || s.other.length || m.workflowsDone === null);

  const beats: Beat[] = [];
  const introEnd = m.plan === null ? null : Math.max(2000, m.plan + 600);
  if (introEnd === null) {
    beats.push({ scene: 'intro', start: 0, end: Number.POSITIVE_INFINITY, mode: 'hold' });
    return finish(beats, s, m, o, Number.POSITIVE_INFINITY, [], pace);
  }
  beats.push({ scene: 'intro', start: 0, end: introEnd, mode: 'performed' });
  const deadline = m.frame === null ? Number.POSITIVE_INFINITY : m.frame + 10000;
  let cursor = introEnd;
  const late: Performed[] = [];

  while (queue.length) {
    // the workflows, then the data model, in order; then whichever of the look and the demo data is ready first
    let next = queue[0];
    if ((next === 'look' || next === 'demo') && queue.length > 1) {
      const other: Performed = next === 'look' ? 'demo' : 'look';
      const a = readyAt[next];
      const b = readyAt[other];
      if ((a === null && b !== null) || (a !== null && b !== null && b < a && a > cursor)) next = other;
    }
    queue.splice(queue.indexOf(next), 1);
    const r = readyAt[next];
    if (cursor >= deadline) { late.push(next); continue; }
    if (r === null || r >= deadline) {
      // its data isn't there: the stage waits on it, live, until it lands or the site map can't wait any longer
      if (deadline === Number.POSITIVE_INFINITY) {
        beats.push({ scene: next, start: cursor, end: Number.POSITIVE_INFINITY, mode: 'live' });
        return finish(beats, s, m, o, Number.POSITIVE_INFINITY, [...late, next, ...queue], pace);
      }
      beats.push({ scene: next, start: cursor, end: deadline, mode: 'live' });
      cursor = deadline;
      late.push(next);
      continue;
    }
    // a moment's wait isn't worth a beat: the scene just starts a little later
    const start = Math.max(cursor, r);
    if (start - cursor > 300) beats.push({ scene: next, start: cursor, end: start, mode: 'live' });
    beats.push({ scene: next, start, end: start + dur(next), mode: 'performed' });
    cursor = start + dur(next);
  }

  // the site map's frame has landed: what would still be performed after it squeezes into the 10 s after it
  if (m.frame !== null && cursor > deadline) squeeze(beats, m.frame, deadline);
  const performedEnd = Math.max(introEnd, ...beats.filter((b) => b.scene !== 'intro').map((b) => b.end));
  return finish(beats, s, m, o, performedEnd, late, pace);
}

/** Beats still running at the frame keep what they had played; the rest is scaled into [frame, deadline], with floors. */
function squeeze(beats: Beat[], frame: number, deadline: number) {
  const anchor = frame;
  const tail = beats.filter((b) => b.scene !== 'intro' && b.end > anchor);
  if (!tail.length) return;
  const left = tail.reduce((n, b) => n + (b.end - Math.max(b.start, anchor)), 0);
  const room = deadline - anchor;
  if (left <= room) return;
  const floors = tail.reduce((n, b) => n + (b.mode === 'performed' ? Math.min(FLOOR[b.scene as Performed] ?? 1500, b.end - Math.max(b.start, anchor)) : 0), 0);
  // even the floors don't fit: what is left plays as one 2 s montage
  const k = floors > room ? 0 : (room - floors) / Math.max(1, left - floors);
  let at = anchor;
  for (const b of tail) {
    const own = b.end - Math.max(b.start, anchor);
    const floor = b.mode === 'performed' ? Math.min(FLOOR[b.scene as Performed] ?? 1500, own) : 0;
    const next = floors > room ? (2000 * own) / Math.max(1, left) : floor + (own - floor) * k;
    if (b.start >= anchor) b.start = at;
    at += next;
    b.end = at;
  }
}

/** The live scenes, the cut-ins for scenes whose data came late, Skip, and every reveal time. */
function finish(beats: Beat[], s: Sizes, m: Milestones, o: ScheduleOptions, performedEnd: number, late: Performed[], pace: number): Schedule {
  // a scene whose data landed after the site map took over plays briefly when it lands; one whose data was there but found no room
  // before the site map plays as soon as the performance is over (one after another): no piece is left hidden for good
  let free = performedEnd;
  for (const k of late) {
    const r = k === 'data' ? m.schemaDone : k === 'workflows' ? m.workflowsDone : k === 'look' ? m.look : m.seedMade;
    if (r === null || !Number.isFinite(performedEnd)) continue;
    const start = Math.max(r, free);
    beats.push({ scene: k, start, end: start + CUT_IN, mode: 'cut-in' });
    free = start + CUT_IN;
  }
  let skipped = false;
  if (o.skipAt !== null && o.skipAt < performedEnd) {
    skipped = true;
    for (const b of beats) {
      if (b.scene === 'intro' || b.mode === 'cut-in') continue;
      if (b.start > o.skipAt) b.start = o.skipAt;
      if (b.end > o.skipAt) b.end = o.skipAt;
    }
    performedEnd = o.skipAt;
  }
  const reveal = revealPlan(beats, s, o, pace);
  return { beats: beats.sort((a, b) => a.start - b.start), reveal, performedEnd, skipped };
}

const beatOf = (beats: Beat[], k: SceneKey) => beats.find((b) => b.scene === k && b.mode !== 'live') ?? null;

function revealPlan(beats: Beat[], s: Sizes, o: ScheduleOptions, pace: number): RevealPlan {
  const INF = Number.POSITIVE_INFINITY;
  const skip = o.skipAt;
  // reveals happen inside their beat; squeezed beats squeeze them; anything after a Skip happens at the Skip
  const within = (b: Beat | null, natural: number) => (b ? (x: number) => {
    const span = b.end - b.start;
    const t = b.start + (natural > 0 ? Math.min(1, x / natural) : 0) * span;
    return skip !== null && t > skip && b.mode !== 'cut-in' ? skip : t;
  } : () => INF);

  // the data model: tables one by one (in waves past 16), each link once both its tables are drawn, the built-in tables last
  const db = beatOf(beats, 'data');
  const n = s.tables.length;
  const nat = natural(s);
  const at = within(db, nat.data);
  const waves = n > 16 ? Math.ceil(n / 14) : 1;
  const step = n ? (nat.data - 2800) / Math.ceil(n / waves) : 0;
  const tables: Reveal[] = s.tables.map((id, i) => ({ id, at: o.reduced ? at(0) : at(400 + Math.floor(i / waves) * step) }));
  const tAt = new Map(tables.map((t) => [t.id, t.at]));
  const baseAt = at(nat.data - 1600);
  const relations: Reveal[] = s.relations.map((r) => ({ id: r.id, at: Math.max(tAt.get(r.from) ?? baseAt, tAt.get(r.to) ?? baseAt) + (o.reduced ? 0 : 350 * pace) }));

  // the workflows: the biggest first; each state along the way through, then its moves, then a token walks it once
  const fb = beatOf(beats, 'workflows');
  const fAt = within(fb, nat.workflows);
  // each machine's share, scaled so they all fit the scene (it is capped): none is left to appear at its very end
  const raw = s.machines.map((mm, i) => (i < 4 ? Math.min(5000, Math.max(2200, 900 + 300 * mm.states.length + 200 * mm.moves.length)) : 700));
  const room = nat.workflows - (s.other.length ? 600 : 0);
  const fit = Math.min(1, room / Math.max(1, raw.reduce((a, b) => a + b, 0)));
  let cursor = 0;
  const machines = s.machines.map((mm, i) => {
    const d = raw[i] * fit;
    const start = cursor;
    cursor += d;
    const states = mm.states.map((id, j) => ({ id, at: fAt(o.reduced ? start : start + 150 + j * Math.min(120, (d * 0.35) / Math.max(1, mm.states.length))) }));
    const movesFrom = start + 150 + mm.states.length * Math.min(120, (d * 0.35) / Math.max(1, mm.states.length));
    const moves = mm.moves.map((id, j) => ({ id, at: fAt(o.reduced ? start : movesFrom + j * Math.min(90, (d * 0.25) / Math.max(1, mm.moves.length))) }));
    const tokenAt = i < 4 && mm.path.length && !o.reduced ? fAt(start + d * 0.62) : null;
    return { key: mm.key, at: fAt(start), states, moves, tokenAt };
  });
  const otherAt = fAt(cursor);

  // the look: its direction, six swatches, the type, the name, a sample page drawn in ink, washed in its colours
  const lb = beatOf(beats, 'look');
  const lAt = within(lb, nat.look);
  const look = {
    directionAt: lAt(0),
    swatches: ['background', 'card', 'foreground', 'primary', 'accent', 'border'].map((id, i) => ({ id, at: lAt(o.reduced ? 0 : 600 + i * 220) })),
    typeAt: lAt(o.reduced ? 0 : 2600),
    nameAt: lAt(o.reduced ? 0 : 3200),
    cardAt: lAt(o.reduced ? 0 : 3900),
    washAt: lAt(o.reduced ? 0 : 4600),
    accentAt: lAt(o.reduced ? 0 : 6000),
  };

  // the demo data: counts, a few rows of the biggest tables, the people you can sign in as
  const deb = beatOf(beats, 'demo');
  const dAt = within(deb, nat.demo);
  const rows: { model: string; i: number; at: number }[] = [];
  let r = 0;
  for (const f of s.featured) for (let i = 0; i < f.rows; i++) rows.push({ model: f.model, i, at: dAt(o.reduced ? 0 : 1200 + r++ * 220) });
  const peopleFrom = 1200 + r * 220 + 200;
  const people = s.people.slice(0, 6).map((id, i) => ({ id, at: dAt(o.reduced ? 0 : peopleFrom + i * 500) }));

  return {
    data: { tables, relations, baseAt },
    flows: { machines, otherAt },
    look,
    demo: { countsAt: dAt(0), rows, people },
  };
}
