import { describe, expect, test } from 'bun:test';
import { SiteRun, SiteWorker } from '../src/studio/site/site-worker';

/**
 * How a website's run ends, at the worker, with hand-made fakes and no Nest: the kind a stop gets is what the Build page says
 * about it ("The build stopped: the site didn’t start."), so each way of stopping names its own.
 */
const limits = { turns: 120, costUsd: 12, minutes: 45, gateRounds: 3 };
const run = (kind: 'SPEC' | 'BUILD' | 'CHANGE' = 'BUILD') => new SiteRun('job1', 'prj1', 'site1', {} as never, 5999, limits, kind, 1, null, null, null);
const events: { type: string; [k: string]: unknown }[] = [];
const fake = (started: { ok: boolean; logTail: string }) => new SiteWorker(
  {} as never,
  { emit: async (_id: string, e: never) => { events.push(e); }, finish: async () => undefined, broadcast: () => undefined } as never,
  { startSite: async () => started, stop: async () => undefined } as never,
  { clearPending: () => undefined } as never,
  {} as never,
  { lookEnv: async () => ({}) } as never,
);
const priv = (w: SiteWorker) => w as unknown as {
  stop: (r: SiteRun, why: string, kind?: string) => void;
  startLive: (r: SiteRun) => Promise<void>;
  ensureRunning: (r: SiteRun) => Promise<void>;
};

describe('SiteWorker stops', () => {
  test('a stop that names no kind is the person’s, as WorkerService’s', () => {
    const r = run();
    priv(fake({ ok: true, logTail: '' })).stop(r, 'Cancelled by you');
    expect(r.cancelled).toBe(true);
    expect(r.stopKind).toBe('user');
  });

  test('a site that will not start while the build writes it ends the build as `start`', async () => {
    const r = run();
    await priv(fake({ ok: false, logTail: 'EADDRINUSE\nport 5999 is taken' })).startLive(r);
    expect(r.cancelled).toBe(true);
    expect(r.stopKind).toBe('start');
    expect(r.reason).toContain('The site didn’t start.');
  });

  test('a site that will not start for a change or the end of a build is a `start` stop too', async () => {
    const err = await priv(fake({ ok: false, logTail: 'compile error' })).ensureRunning(run()).catch((e) => e as { kind: string; message: string });
    expect(err).toMatchObject({ kind: 'start' });
    expect((err as { message: string }).message).toContain('The site didn’t start.');
  });
});
