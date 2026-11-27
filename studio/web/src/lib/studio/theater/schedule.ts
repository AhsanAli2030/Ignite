/**
 * When each scene plays and when each thing in it appears. The data model, the workflows, the look and the demo data
 * are made within seconds of Approve (or before it), so they are performed at a watchable pace; the site map and the
 * pages are live. Rules, from the design:
 * - never early: a performed scene starts only once its data exists (else the stage waits on it, live);
 * - never rushed (2026-11-26 plan, "a calm one-by-one film"): every scene plays whole, one after another with a breath between them, however
 *   far ahead the real build is (it goes on meanwhile: the film may lag it). Each keeps its least time on screen: the database's card powering on
 *   4 s, its tables one after another 0.7 s each at least, each table's demo rows typing in 1.6 s at least, the people 2.5 s, the look 7 s;
 * - Skip collapses everything not yet revealed to the moment of the Skip. A Skip, or a stop, cuts the performance: nothing waits on
 *   past it (a hold on the database ends there, and the scenes after it are not kept waiting behind it); what was ready by then is
 *   shown at once, and what was not plays as a cut-in when it lands, the first to land first (the order no longer matters then).
 * The Build film (2026-11-24 plan-mode design §6.3, a canvas of its own since 2026-11-25): the Build's world draws no workflows (they
 * are the interview's, on the Brief view), so they are never performed here; it plays the database, the demo data and the look,
 * strictly in that order. The database plays from when it really begins being made (the first `spec.db` creating: until then the
 * stage holds on its card, which says the data model is being checked) and is not over before its tables are in it (the stage holds
 * on it, live, until they are); its scene is the card powering on, the tables drawn one after another, their links, then the whole
 * schema at once (`overviewAt`). The demo data is the schema's too: once the tables are in, the stage holds on the schema while the
 * rows load into the database (each table's demo rows panel opening under its fields, waiting), and plays only once they are in
 * (never a row before): the camera glides from table to table as each one's rows type in, then takes in the schema whole, then the
 * people you can sign in as. A hold ends at a real moment. A run that never tells its database plays it from its end, never back-dated
 * (`dbTimes`). The look (2026-11-26 film plan §A.1) plays whole once its colours can be drawn (use-theater.ts waits for them): its swatches, its type,
 * its name, its screen washed in its colours, the stage taking its accent, held a moment. Then the Pages Studio's part, on the same clock (`introOf`): the
 * board revealed, what the build did meanwhile in fast motion, the pages, the end.
 * Pure: the same run, the same moment and the same choices always give the same schedule.
 */
import type { Beat, Intro, Milestones, Reveal, RevealPlan, SceneKey, Schedule, Sizes } from './types';
import { AREA_IN, AREA_STEP, END_IN, LAUNCH_IN, RELEASE, REVEAL_HOLD, REVEAL_MAX, TILE_DRAFT, TILE_MIN, TILE_STEP } from './pace';

type Performed = 'data' | 'workflows' | 'look' | 'demo';
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Natural durations (ms), before the pace. */
/** The database scene's parts (ms, before the pace): the card powering on, the tables one after another, their links, the overview held. */
const DB_POWER = 4000, DB_LINKS = 900, DB_OVERVIEW = 2400;
/** A table drawn after another: at least this far apart (ms), and the tables drawn in waves only past this many (a very large schema). */
const TABLE_STEP = 700, WAVES_PAST = 24;
const wavesOf = (n: number) => (n > WAVES_PAST ? Math.ceil(n / 20) : 1);
const tablesSpan = (n: number) => (n ? Math.ceil(n / wavesOf(n)) * clamp(9000 / n, TABLE_STEP, 1400) : 0);
/** The quiet between one scene and the next (ms). */
const BREATH = 400;
/**
 * The demo data's parts, on the schema: a table's turn (the camera flies to it, its panel opens) to its first row, a row after another, its last row to the
 * next table's turn; the turns' span at most (longer runs of tables are squeezed into it) and a turn's least; the schema seen whole with every row in; the
 * camera to the demo data's own region (its summary lands), a person's card after another (quickly: they are seen together), the people seen before the
 * look; that region alone, with nobody to sign in as.
 */
const TABLE_IN = 700, DEMO_ROW = 260, TABLE_OUT = 850, SEED_SPAN = 26000, TABLE_MIN = 1600;
const DEMO_SCHEMA = 2200, DEMO_PEOPLE_IN = 800, DEMO_PERSON = 200, DEMO_END = 2400, DEMO_BARE = 1800;
/** A panel opens this long into its table's turn (as the camera arrives), or, while the rows load, one after another this far apart (all within `PANELS_MAX`). */
const PANEL_IN = 220, PANEL_STEP = 140, PANELS_MAX = 1500;

/** The demo data's natural plan (ms from its start): each table's turn and its rows' moments, the schema seen whole, the summary, the people, its length. */
function demoPlan(s: Sizes) {
  const spans = s.featured.map((f) => TABLE_IN + Math.max(0, f.rows - 1) * DEMO_ROW + TABLE_OUT);
  const sum = spans.reduce((a, b) => a + b, 0);
  const k = sum > SEED_SPAN ? SEED_SPAN / sum : 1;
  let at = 0;
  const tables = s.featured.map((f, n) => {
    const span = Math.max(TABLE_MIN, spans[n] * k), q = span / spans[n];
    const x = { model: f.model, at, rows: Array.from({ length: f.rows }, (_, i) => at + (TABLE_IN + i * DEMO_ROW) * q) };
    at += span;
    return x;
  });
  const overviewAt = at, countsAt = at + (tables.length ? DEMO_SCHEMA : 0);
  const n = Math.min(6, s.people.length);
  const people = Array.from({ length: n }, (_, i) => countsAt + DEMO_PEOPLE_IN + i * DEMO_PERSON);
  return { tables, overviewAt, countsAt, people, total: countsAt + (n ? DEMO_PEOPLE_IN + (n - 1) * DEMO_PERSON + DEMO_END : DEMO_BARE) };
}

/**
 * The look's parts (ms, before the pace): its direction, six swatches washing in one after another, the type rising, the name, the sample screen washed in
 * its colours, the app's accent taken by the stage, then held a moment so it is seen whole (`LOOK`: its length). (The Build's Look draws no art: none is waited
 * for.)
 */
const LOOK_SWATCH = 600, LOOK_SWATCH_STEP = 220, LOOK_TYPE = 2600, LOOK_NAME = 3200, LOOK_CARD = 3900, LOOK_WASH = 4600, LOOK_ACCENT = 6000, LOOK = 7000;

function natural(s: Sizes): Record<Performed, number> {
  const n = s.tables.length;
  const data = DB_POWER + tablesSpan(n) + (s.relations.length ? DB_LINKS : 300) + DB_OVERVIEW;
  const each = s.machines.map((m, i) => (i < 4 ? clamp(900 + 300 * m.states.length + 200 * m.moves.length, 2200, 5000) : 700));
  const workflows = s.machines.length ? clamp(each.reduce((a, b) => a + b, 0) + (s.other.length ? 600 : 0), 4000, 16000) : s.other.length ? 2500 : 0;
  const demo = clamp(demoPlan(s).total, 4000, 90000);
  return { data, workflows, look: LOOK, demo };
}

const CUT_IN = 2500;

/**
 * `lookAt`: when the look's colours could first be drawn on the page (the Build film's: use-theater.ts), where that was after its scene began (they came late,
 * after the wait for them ran out): the look's reveal plays from then, whole, and its scene lasts until it has.
 */
export type ScheduleOptions = { skipAt: number | null; reduced: boolean; lookAt?: number | null };

/**
 * When the app's database is, as the stage plays it: it begins being made (`start`: the database scene may play), its tables are in
 * (`pushed`: the scene is over, the demo data may play), the demo rows are in (`loaded`: the demo data is over). An older run told
 * neither of the first two: its rows going in stand in for both. A run that never tells its database (stopped before it loaded it,
 * or older than the words for it) plays it once it has ended, from then: never back-dated, so a live page draws it in, not at once.
 */
export function dbTimes(m: Milestones): { start: number | null; pushed: number | null; loaded: number | null } {
  // (never early: the tables are drawn from when the database really begins being made; the seconds before it, the stage holds on the database's
  // card, which says what is happening then: the data model checked)
  if (!m.dbTold) {
    const end = m.specEnd?.at ?? null;
    return { start: end, pushed: end, loaded: end };
  }
  return { start: m.dbStart ?? m.seedLoaded, pushed: m.dbPushed ?? m.seedLoaded, loaded: m.seedLoaded };
}

export function schedule(s: Sizes, m: Milestones, o: ScheduleOptions): Schedule {
  const nat = natural(s);
  // (the workflows are never performed: the Build's world does not draw them, the interview's film did, on the Brief view)
  const sum = nat.data + nat.look + nat.demo;
  // (a short film is let breathe a little; a long one is never hurried: every scene keeps its least time on screen)
  const pace = clamp(46000 / Math.max(1, sum), 1, 1.15) * (o.reduced ? 0.25 : 1);
  const dur = (k: Performed) => (o.reduced ? Math.max(1500, nat[k] * pace) : nat[k] * pace);
  const db = dbTimes(m);
  // when a scene may start: the workflows once they are written, the database once it begins being made, the demo data once its rows are in it (never a
  // row before: until then the stage waits on it, live, the schema held while they load), the look once it is made
  const readyAt: Record<Performed, number | null> = { workflows: m.workflowsDone, data: db.start, demo: db.loaded, look: m.look };
  // when what a scene shows has happened: until then the stage holds on it, live (the database being created)
  const doneAt: Partial<Record<Performed, number | null>> = { data: db.pushed };
  // strictly in order: the rail only ever moves forward
  const queue: Performed[] = ['data', 'demo', 'look'];

  const beats: Beat[] = [];
  const introEnd = m.plan === null ? null : Math.max(2000, m.plan + 600);
  if (introEnd === null) {
    beats.push({ scene: 'intro', start: 0, end: Number.POSITIVE_INFINITY, mode: 'hold' });
    return finish(beats, s, m, o, Number.POSITIVE_INFINITY, [], pace);
  }
  beats.push({ scene: 'intro', start: 0, end: introEnd, mode: 'performed' });
  // a Skip, or a stop, cuts the performance there: nothing waits on past it
  const cut = o.skipAt ?? Number.POSITIVE_INFINITY;
  // the run over (ready, or the plan ended): what has not come by then never will (the film goes on without it, never waits on it for good)
  const over = m.done ?? m.stopped;
  let cursor = introEnd;
  const late: Performed[] = [];

  while (queue.length) {
    const next = queue.shift()!;
    const r = readyAt[next];
    if (r === null && over !== null && cut === Number.POSITIVE_INFINITY) continue;
    if (r === null || r > cut) {
      // its data isn't there: the stage waits on it, live, until it lands, or until the performance is cut (it then plays as a cut-in when it lands)
      if (cut === Number.POSITIVE_INFINITY) {
        beats.push({ scene: next, start: cursor, end: Number.POSITIVE_INFINITY, mode: 'live' });
        return finish(beats, s, m, o, Number.POSITIVE_INFINITY, [...late, next, ...queue], pace);
      }
      if (cut > cursor) beats.push({ scene: next, start: cursor, end: cut, mode: 'live' });
      cursor = Math.max(cursor, cut);
      late.push(next);
      continue;
    }
    // a breath after the scene before (it stays on stage for it); a moment's wait isn't worth a beat: the scene just starts a little later
    const earliest = cursor + (cursor > introEnd ? BREATH : 0);
    const start = Math.max(earliest, r);
    if (r - cursor > 300 && start > earliest) beats.push({ scene: next, start: cursor, end: start, mode: 'live' });
    // (the look's colours that came after its scene began: its reveal plays whole from then, so the scene lasts until it has)
    const painted = next === 'look' && o.lookAt != null && o.lookAt > start ? o.lookAt : null;
    const beatEnd = painted !== null ? Math.max(start + dur(next), painted + dur(next)) : start + dur(next);
    beats.push({ scene: next, start, end: beatEnd, mode: 'performed' });
    cursor = beatEnd;
    // performed, and what it shows has not happened yet (the tables are not in the database, the rows not loaded): the stage holds on it, live, until it
    // has, or until the performance is cut (the scenes after it go on: one ready by then is shown with the rest, one that is not plays when it lands)
    if (!(next in doneAt)) continue;
    const d = doneAt[next] ?? null;
    if (d !== null && d <= cursor) continue;
    if (d === null && over !== null && cut === Number.POSITIVE_INFINITY) continue;
    const end = Math.min(d ?? Number.POSITIVE_INFINITY, cut);
    if (end === Number.POSITIVE_INFINITY) {
      beats.push({ scene: next, start: cursor, end: Number.POSITIVE_INFINITY, mode: 'live' });
      return finish(beats, s, m, o, Number.POSITIVE_INFINITY, [...late, ...queue], pace);
    }
    const until = Math.max(cursor, end);
    if (until - cursor > 300) beats.push({ scene: next, start: cursor, end: until, mode: 'live' });
    cursor = until;
  }

  const performedEnd = Math.max(introEnd, ...beats.filter((b) => b.scene !== 'intro').map((b) => b.end));
  return finish(beats, s, m, o, performedEnd, late, pace);
}

/** The live scenes, the cut-ins for scenes whose data came late, Skip, and every reveal time. */
function finish(beats: Beat[], s: Sizes, m: Milestones, o: ScheduleOptions, performedEnd: number, late: Performed[], pace: number): Schedule {
  // Skip (or a stop) collapses what was still to be performed to that moment (the performance ends there, a hold with it)
  let skipped = false;
  if (o.skipAt !== null && o.skipAt <= performedEnd) {
    skipped = true;
    for (const b of beats) {
      if (b.scene === 'intro' || b.mode === 'cut-in') continue;
      if (b.start > o.skipAt) b.start = o.skipAt;
      if (b.end > o.skipAt) b.end = o.skipAt;
    }
    performedEnd = o.skipAt;
  }
  // a scene whose data landed after the site map took over plays briefly when it lands; one whose data was there but found no room
  // before the site map plays as soon as the performance is over (one after another): no piece is left hidden for good. A cut-in is not
  // held, so it waits for what its scene shows (the database once its tables are in, the demo data once its rows are), and the scenes
  // stay in their order: one not ready yet keeps the ones after it waiting. Once the performance is cut (a Skip, a stop) the order no
  // longer matters: a scene that was ready by then and had not begun is shown with the rest at the cut, and each other one plays as it
  // lands, the first to land first (so one that lands later never moves one that has played)
  const db = dbTimes(m);
  const ready: Record<Performed, number | null> = { workflows: m.workflowsDone, data: db.pushed, demo: db.loaded, look: m.look };
  const cut = o.skipAt;
  const order = cut === null ? late : late.filter((k) => ready[k] !== null).sort((a, b) => ready[a]! - ready[b]!);
  let free = performedEnd;
  for (const k of order) {
    const r = ready[k];
    if (r === null || !Number.isFinite(performedEnd)) break;
    const start = Math.max(r, free);
    if (cut !== null && r <= cut && start >= cut) { beats.push({ scene: k, start: cut, end: cut, mode: 'performed' }); continue; }
    beats.push({ scene: k, start, end: start + CUT_IN, mode: 'cut-in' });
    free = start + CUT_IN;
  }
  const reveal = revealPlan(beats, s, o, pace, m);
  return { beats: beats.sort((a, b) => a.start - b.start), reveal, performedEnd, skipped, intro: introOf(performedEnd, s, m, o) };
}

const beatOf = (beats: Beat[], k: SceneKey) => beats.find((b) => b.scene === k && b.mode !== 'live') ?? null;
/** Long before the run: a piece there from the start, settled (not drawn in). */
const SETTLED = -10000;

function revealPlan(beats: Beat[], s: Sizes, o: ScheduleOptions, pace: number, m: Milestones): RevealPlan {
  const INF = Number.POSITIVE_INFINITY;
  const compiled = m.compiled;
  const skip = o.skipAt;
  // reveals happen inside their beat; squeezed beats squeeze them; anything after a Skip happens at the Skip
  const within = (b: Beat | null, natural: number) => (b ? (x: number) => {
    const span = b.end - b.start;
    const t = b.start + (natural > 0 ? Math.min(1, x / natural) : 0) * span;
    return skip !== null && t > skip && b.mode !== 'cut-in' ? skip : t;
  } : () => INF);

  // the database: its card powers on, then the tables one by one (in waves past 16), each link once both its tables are drawn, the built-in
  // tables last, then the whole schema held (the camera takes it in)
  const db = beatOf(beats, 'data');
  const n = s.tables.length;
  const nat = natural(s);
  const at = within(db, nat.data);
  const waves = wavesOf(n);
  const span = tablesSpan(n);
  const step = n ? span / Math.ceil(n / waves) : 0;
  const tables: Reveal[] = s.tables.map((id, i) => ({ id, at: o.reduced ? at(0) : at(DB_POWER + Math.floor(i / waves) * step) }));
  const tAt = new Map(tables.map((t) => [t.id, t.at]));
  const baseAt = at(o.reduced ? 0 : DB_POWER + span);
  const relations: Reveal[] = s.relations.map((r) => ({ id: r.id, at: Math.max(tAt.get(r.from) ?? baseAt, tAt.get(r.to) ?? baseAt) + (o.reduced ? 0 : 350 * pace) }));
  const poweredAt = at(0);
  const overviewAt = at(o.reduced ? 0 : nat.data - DB_OVERVIEW);

  // the workflows: the biggest first; each state along the way through, then its moves, then a token walks it once. A run compiled from its
  // Brief performs none of it: the interview's film drew them, so they are there, settled, from the start (and no token walks)
  const fb = beatOf(beats, 'workflows');
  const settled = !fb || compiled;
  const fAt: (x: number) => number = settled ? () => SETTLED : within(fb, nat.workflows);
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
    const tokenAt = i < 4 && mm.path.length && !o.reduced && !settled ? fAt(start + d * 0.62) : null;
    return { key: mm.key, at: fAt(start), states, moves, tokenAt };
  });
  const otherAt = fAt(cursor);

  // the look: its direction, six swatches, the type, the name, a sample page drawn in ink, washed in its colours, the stage taking its accent. From when its
  // colours could be drawn: its scene's start, or where they came later than that (`lookAt`), from then, at the scene's pace (never squeezed: every entrance plays)
  const lb = beatOf(beats, 'look');
  const late = lb && o.lookAt != null && o.lookAt > lb.start && (skip === null || o.lookAt < skip) ? o.lookAt : null;
  const lAt = late !== null ? (x: number) => Math.min(late + x * pace, skip ?? INF) : within(lb, nat.look);
  const look = {
    directionAt: lAt(0),
    swatches: ['background', 'card', 'foreground', 'primary', 'accent', 'border'].map((id, i) => ({ id, at: lAt(o.reduced ? 0 : LOOK_SWATCH + i * LOOK_SWATCH_STEP) })),
    typeAt: lAt(o.reduced ? 0 : LOOK_TYPE),
    nameAt: lAt(o.reduced ? 0 : LOOK_NAME),
    cardAt: lAt(o.reduced ? 0 : LOOK_CARD),
    washAt: lAt(o.reduced ? 0 : LOOK_WASH),
    accentAt: lAt(o.reduced ? 0 : LOOK_ACCENT),
  };

  // the demo data, on the schema: each table's turn (the camera on it) and its rows typing in, one table after another, the schema then seen whole, then the
  // demo data's own region (its summary) and the people you can sign in as. Reduced motion: every row at the start, the schema whole, then the people
  const deb = beatOf(beats, 'demo');
  const dAt = within(deb, nat.demo);
  const dp = demoPlan(s), rd = o.reduced;
  const turns: Reveal[] = dp.tables.map((x) => ({ id: x.model, at: dAt(rd ? 0 : x.at) }));
  const rows = dp.tables.flatMap((x) => x.rows.map((at, i) => ({ model: x.model, i, at: dAt(rd ? 0 : at) })));
  // a table's panel opens on its turn, as the camera arrives; or, where the stage holds on the schema while the rows load into the database (once its
  // tables are in: live, before the moment the rows are in is known), one after another from then, waiting for its rows (never past a Skip, and never
  // before its tables are in)
  const pushed = dbTimes(m).pushed;
  const hold = beats.find((b) => b.scene === 'demo' && b.mode === 'live' && b.end > b.start && (!deb || b.end <= deb.start + 1));
  const from = hold && pushed !== null ? Math.max(hold.start, pushed) : null;
  const stagger = dp.tables.length ? Math.min(PANEL_STEP, PANELS_MAX / dp.tables.length) : 0;
  const panels: Reveal[] = dp.tables.map((x, k) => {
    const own = dAt(rd ? 0 : x.at + PANEL_IN);
    const held = from !== null && (skip === null || from <= skip) ? Math.min(from + (rd ? 0 : k * stagger), skip ?? INF) : INF;
    const first = rows.find((r) => r.model === x.model)?.at ?? INF;
    return { id: x.model, at: Math.min(own, held, first) };
  });
  const half = rd ? nat.demo / 2 : null;
  // the people come in together once the summary has landed, a card after another at their own pace: never stretched with a scene that waits for the run
  // (a long beat spread its four cards over many seconds, the camera on two of them while the caption said four)
  const countsT = dAt(half ?? dp.countsAt);
  const personAt = (i: number) => { const t = countsT + DEMO_PEOPLE_IN + i * DEMO_PERSON; return skip !== null && t > skip ? skip : t; };
  const people = s.people.slice(0, 6).map((id, i) => ({ id, at: half !== null ? dAt(half) : personAt(i) }));

  return {
    data: { tables, relations, baseAt, poweredAt, overviewAt },
    flows: { machines, otherAt },
    look,
    demo: { tables: turns, panels, rows, overviewAt: dAt(rd ? 0 : dp.overviewAt), countsAt: dAt(half ?? dp.countsAt), people },
  };
}

/* ---------- the Pages Studio's part ---------- */

/**
 * The board's reveal (ms): the studio takes the stage (`STAGE_IN`: the crossfade into it, before the board's areas draw in), its areas draw in (`AREA_IN`
 * before the first tile), then a tile after another (`TILE_STEP` apart, all within `REVEAL_MAX`), each Drafted for `TILE_DRAFT`, the board held whole a
 * moment (`REVEAL_HOLD`). Then what the build did meanwhile plays on it in fast motion (`presentAt`): `k` times as fast, `k` the backlog over `CATCH_SPAN`
 * (between `K_MIN` and `K_MAX`), until the board meets the build. Pages that turned ready at one moment are shown ready one after another (`RELEASE`
 * apart); the launch after the last of them (`LAUNCH_IN`), and the end card at least `END_IN` after it.
 */
export const STAGE_IN = 450;
export const CATCH_SPAN = 15000, K_MIN = 2, K_MAX = 8;
/** (the board's pace is the website's too: ./pace.ts) */
export { AREA_IN, AREA_STEP, END_IN, LAUNCH_IN, RELEASE, REVEAL_HOLD, REVEAL_MAX, TILE_DRAFT, TILE_STEP };

/**
 * The Pages Studio's part of the film (types.ts `Intro`), on the same clock as the canvas's (2026-11-26 film plan §A.2, "fast-motion catch-up"): from
 * `sitemap` (the canvas's film over) the board waits for the site map to land, then is revealed as it landed (`landed`); once it is whole (`revealEnd`), what
 * the build did meanwhile is played on it k times as fast (`presentAt`: the site map mapped page by page, a mapper on each, the pages written, checked and
 * fixed, each with its writer or fixer on it, in the order they really were) until the board meets the build (`caught`), then live. The burst when the first
 * of the crew comes in (`burstAt`: a mapper or a writer, as the board shows it); the pages scene when the first writer is at work; the pages that turned ready
 * at one moment one after another; the launch once every page is ready and shown, the end card once the app is live and the launch has been seen. A stop
 * ends it there: the board meets the build at once (what was made is shown). Pure: the same run gives the same film, on a reload or in a replay.
 */
export function introOf(sitemap: number, s: Sizes, m: Milestones, o: ScheduleOptions): Intro {
  const rd = o.reduced, n = Math.max(1, s.tiles ?? 0);
  const step = rd ? 0 : clamp(REVEAL_MAX / n, TILE_MIN, TILE_STEP);
  const landed = m.frame;
  const boardAt = !Number.isFinite(sitemap) || landed === null ? null : Math.max(sitemap, landed) + (rd ? 0 : STAGE_IN);
  const revealEnd = boardAt === null ? null : boardAt + (rd ? 400 : AREA_IN + (n - 1) * step + TILE_DRAFT + REVEAL_HOLD);
  // the backlog: how far the build is ahead of the board once the board is whole (at least the reveal's own time), played k times as fast until it meets it
  const backlog = revealEnd === null || landed === null ? 0 : Math.max(1, revealEnd - landed);
  const k = clamp(backlog / CATCH_SPAN, K_MIN, K_MAX);
  let caught = revealEnd === null ? null : revealEnd + backlog / (k - 1);
  if (m.stopped !== null && landed !== null) caught = Math.min(caught ?? m.stopped, m.stopped);
  const clock = { landed, revealEnd, k, caught };
  const at = (b: number) => shownAt(clock, b);
  // the first of the crew as the board shows it (a mapper, else a writer); the first writer opens the pages scene (none: the first page ready, else the board whole)
  const crew = [m.firstMapper, m.firstWriter].filter((v): v is number => v !== null);
  const burstAt = revealEnd === null || !crew.length ? null : at(Math.min(...crew));
  const firsts = Object.values(m.readyAt), firstReady = firsts.length ? Math.min(...firsts) : null;
  const ready = m.allPagesReady ?? m.done ?? m.stopped;
  const pages = revealEnd === null ? null : m.firstWriter !== null ? at(m.firstWriter) : firstReady !== null ? at(firstReady) : ready !== null ? revealEnd : null;
  // each page ready as the board shows it, one after another where many turned ready at once (in the board's reading order)
  const released: Record<string, number> = {};
  let last = Number.NEGATIVE_INFINITY;
  if (revealEnd !== null) {
    const order = new Map((s.order ?? []).map((id, i) => [id, i]));
    const rank = (id: string) => order.get(id) ?? Number.MAX_SAFE_INTEGER;
    for (const [id, a] of Object.entries(m.readyAt).sort((p, q) => p[1] - q[1] || rank(p[0]) - rank(q[0]) || (p[0] < q[0] ? -1 : 1))) {
      last = Math.max(at(a), last + (rd ? 0 : RELEASE));
      released[id] = m.stopped !== null ? Math.min(last, m.stopped) : last;
    }
  }
  const base = { sitemap, boardAt, step, revealEnd, landed, k, caught, burstAt, pages, released };
  if (m.stopped !== null) return { ...base, launch: m.stopped, end: m.stopped };
  const after = pages ?? revealEnd ?? sitemap;
  const launch = ready === null ? null : Math.max(at(ready), Number.isFinite(last) ? last + LAUNCH_IN : 0, after + LAUNCH_IN);
  const end = m.done === null || launch === null ? null : Math.max(at(m.done), launch + (rd ? 300 : END_IN));
  return { ...base, launch, end };
}

type Clock = Pick<Intro, 'landed' | 'revealEnd' | 'k' | 'caught'>;

/**
 * The studio's presentation clock (2026-11-26 film plan §A.2): the moment of the build (ms since the Approve) the board shows at the film's `t`. Live until the
 * site map lands; then the site map as it landed until the board is whole; then k times as fast, `P(t) = landed + k·(t − revealEnd)`, until it meets the build
 * (`caught`), live from then. Never ahead of the build.
 */
export function presentAt(x: Clock, t: number): number {
  if (x.landed === null || t <= x.landed) return t;
  if (x.caught !== null && t >= x.caught) return t;
  if (x.revealEnd === null || t <= x.revealEnd) return x.landed;
  return Math.min(t, x.landed + x.k * (t - x.revealEnd));
}

/** When the board shows what the build did at `at` (`presentAt`'s inverse: the first moment it shows it); never, while the board is still to come. */
export function shownAt(x: Clock, at: number): number {
  if (x.landed === null || at <= x.landed) return at;
  const seg = x.revealEnd === null ? Number.POSITIVE_INFINITY : x.revealEnd + (at - x.landed) / x.k;
  if (x.caught === null) return seg;
  return seg < x.caught ? seg : Math.max(x.caught, at);
}

/** When the board's `i`th tile (in reading order) comes in, and its `k`th area: null before the board is revealed. */
export const tileAt = (x: Intro, i: number) => (x.boardAt === null ? null : x.boardAt + (x.step ? AREA_IN : 0) + i * x.step);
export const areaAt = (x: Intro, k: number, first: number) => (x.boardAt === null ? null : Math.min(x.boardAt + k * (x.step ? AREA_STEP : 0), first));
