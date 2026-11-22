import type { CodeCtx } from '../../platform/code';

type In = { habit: string; date: string; done: boolean; note?: string | null };

const DAY = 86400000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const ms = (s: string) => Date.parse(s.slice(0, 10) + 'T00:00:00Z');
const weekKey = (t: number) => {
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  return t - dow * DAY;
};
const NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export async function run(c: CodeCtx<In>) {
  const today = ms(iso(Date.now()));
  const day = ms(String(c.input.date));
  if (Number.isNaN(day)) c.fail(400, 'Pick a valid day');
  if (day > today) c.fail(409, 'A check-in cannot be dated in the future');
  if (day < today - 7 * DAY) c.fail(409, 'You can only change the last 7 days');

  const habit = await c.tx.habit.findUnique({ where: { id: c.input.habit } });
  if (!habit) c.fail(404, 'Habit not found');
  if (habit.state !== 'ACTIVE') c.fail(409, 'Only active habits can be ticked');

  const dayDate = new Date(day);
  const existing = await c.tx.checkIn.findFirst({ where: { habit: habit.id, date: dayDate } });
  if (existing) {
    await c.write.update('CheckIn', existing.id, () =>
      c.tx.checkIn.update({ where: { id: existing.id }, data: { done: !!c.input.done, note: c.input.note ?? null } }),
    );
  } else {
    await c.write.create('CheckIn', () =>
      c.tx.checkIn.create({ data: { habit: habit.id, date: dayDate, done: !!c.input.done, note: c.input.note ?? null } }),
    );
  }

  const rows = await c.tx.checkIn.findMany({ where: { habit: habit.id, done: true } });
  const done = new Set<number>(rows.map((r: any) => ms(iso(new Date(r.date).getTime()))));
  const start = ms(iso(new Date(habit.startDate).getTime()));
  const wd: string[] = (habit.weekdays ?? []).map((w: string) => String(w).slice(0, 3).toLowerCase());
  const scheduled = (t: number) =>
    t >= start && (habit.frequency === 'EVERY_DAY' || wd.includes(NAMES[new Date(t).getUTCDay()]));

  // current: walk back from today (today pending if not yet done)
  let current = 0;
  const used = new Set<number>();
  for (let t = today; t >= start; t -= DAY) {
    if (!scheduled(t)) continue;
    if (done.has(t)) { current++; continue; }
    if (t === today) continue;
    const wk = weekKey(t);
    if (!used.has(wk)) { used.add(wk); continue; }
    break;
  }

  // longest: walk forward
  let longest = 0, run = 0;
  const usedF = new Set<number>();
  for (let t = start; t <= today; t += DAY) {
    if (!scheduled(t)) continue;
    if (done.has(t)) { run++; if (run > longest) longest = run; continue; }
    if (t === today) continue;
    const wk = weekKey(t);
    if (!usedF.has(wk)) { usedF.add(wk); continue; }
    run = 0;
  }
  longest = Math.max(longest, current);

  await c.write.update('Habit', habit.id, () =>
    c.tx.habit.update({ where: { id: habit.id }, data: { currentStreak: current, longestStreak: longest } }),
  );
  return { currentStreak: current, longestStreak: longest, message: c.input.done ? 'Ticked.' : 'Unticked.' };
}
