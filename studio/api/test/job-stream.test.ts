import { expect, test } from 'bun:test';
import { EventEmitter } from 'node:events';
import { JobsController } from '../src/studio/jobs/jobs.controller';
import { doneFromRow } from '../src/studio/jobs/jobs.service';

/** A job that finished with no stored `done` (older data): its stream ends with a `done` made from its row, so a page closes on it instead of asking again for ever. */
function stream(job: object, stored: { seq: number; type: string }[] = []) {
  const chunks: string[] = [];
  const res = { status() {}, setHeader() {}, flushHeaders() {}, write: (c: string) => { chunks.push(c); }, end: () => { ended = true; res.closed = true; }, on() {}, closed: false };
  let ended = false;
  const jobs = {
    bus: new EventEmitter(),
    find: async () => job,
    eventsAfter: async (_id: string, after: number) => stored.filter((e) => e.seq > after),
  };
  const run = async (after?: string) => {
    await new JobsController(jobs as never, {} as never).events({ id: 'u1', role: 'USER' } as never, 'j1', after, { headers: {} } as never, res as never);
    const frames = chunks.filter((c) => c.startsWith('id:') || c.startsWith('data:')).map((c) => ({ id: /^id: (\d+)/.exec(c)?.[1], data: JSON.parse(/data: (.*)\n/.exec(c)![1]) }));
    return { frames, ended };
  };
  return run;
}

test('a passed job with no stored done ends its stream with a done that says ok, numbered after what was sent', async () => {
  const { frames, ended } = await stream({ status: 'PASSED', error: null, webPort: 5100, apiPort: 5101 }, [{ seq: 1, type: 'phase' }, { seq: 2, type: 'usage' }])();
  expect(frames.map((f) => f.data.type)).toEqual(['phase', 'usage', 'done']);
  expect(frames[2]).toMatchObject({ id: '3', data: { type: 'done', ok: true, seq: 3, webPort: 5100, apiPort: 5101, gaps: [] } });
  expect(ended).toBe(true);
});

test('a failed or cancelled one says so in its own words, and a job that has nothing stored still gets a done', async () => {
  const failed = await stream({ status: 'FAILED', error: 'Stopped at the $1 cost limit', webPort: null, apiPort: null })();
  expect(failed.frames).toHaveLength(1);
  expect(failed.frames[0].data).toMatchObject({ type: 'done', ok: false, summary: 'Stopped at the $1 cost limit', seq: 1 });
  expect(doneFromRow({ status: 'CANCELLED', error: null, webPort: null, apiPort: null })).toMatchObject({ ok: false, summary: 'Cancelled before it finished.' });
  expect(doneFromRow({ status: 'FAILED', error: null, webPort: null, apiPort: null }).summary).toBe('It stopped before it finished.');
});

test('a job that is still running is not ended, and one that stored its own done gets no second one', async () => {
  const r = await stream({ status: 'RUNNING', error: null })();
  expect([r.frames, r.ended]).toEqual([[], false]);
  const own = await stream({ status: 'PASSED', error: null, webPort: 1, apiPort: 2 }, [{ seq: 1, type: 'phase' }, { seq: 2, type: 'done' }])();
  expect(own.frames.map((f) => f.data.type)).toEqual(['phase', 'done']);
  expect(own.ended).toBe(true);
});
