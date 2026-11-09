import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { stopIn, writeStop } from '../../builder/src/stop';
import { gaveUpWords, readStop, stopInfo, stopReason } from '../src/studio/jobs/stop-reason';
import type { StopKind } from '../src/studio/shared';

/**
 * Why a build stopped, in words for the person (the Build page: "The build stopped: it reached its $12 limit."). Plain inputs: the
 * limits as the job had them, and a temp folder for the stop.json a run leaves; no Nest, no database.
 */
const limits = { costUsd: 12, minutes: 45 };
const root = mkdtempSync(path.join(tmpdir(), 'stop-reason-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const jobWith = (name: string, stop: unknown) => {
  const dir = path.join(root, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'stop.json'), typeof stop === 'string' ? stop : JSON.stringify(stop));
  return dir;
};

describe('stopReason', () => {
  test('each kind says its own cause', () => {
    expect(stopReason('time', limits)).toBe('it reached its 45-minute limit');
    expect(stopReason('cost', limits)).toBe('it reached its $12 limit');
    expect(stopReason('stall', limits)).toBe('Claude stopped answering; your plan’s limit was probably reached');
    expect(stopReason('restart', limits)).toBe('Studio restarted while it ran');
    expect(stopReason('generator', limits)).toBe('the generator couldn’t turn the pages into an app');
    expect(stopReason('crash', limits)).toBe('Studio hit a problem of its own');
    expect(stopReason('start', limits)).toBe('the site didn’t start');
  });

  test('a site that would not start says so, whatever a run said besides', () => {
    expect(stopReason('start', limits, 'a picture is missing')).toBe('the site didn’t start');
  });

  test('the time and the cost read the job’s own limits', () => {
    expect(stopReason('time', { costUsd: 12, minutes: 20 })).toBe('it reached its 20-minute limit');
    expect(stopReason('cost', { costUsd: 7.5, minutes: 45 })).toBe('it reached its $7.5 limit');
  });

  test('unresolved: what the run said, else one of its checks still fails', () => {
    expect(stopReason('unresolved', limits, 'appointments don’t keep a room yet')).toBe('appointments don’t keep a room yet');
    expect(stopReason('unresolved', limits, 'appointments don’t keep a room yet.')).toBe('appointments don’t keep a room yet');
    expect(stopReason('unresolved', limits)).toBe('one of its checks still fails');
    expect(stopReason('unresolved', limits, '  ')).toBe('one of its checks still fails');
    expect(stopReason('unresolved', limits, 7)).toBe('one of its checks still fails');
  });

  test('the person’s Stop, missing setup, an unready spec and a kind it does not know have none: the page says only that it stopped', () => {
    for (const kind of ['user', 'setup', 'spec', 'nonsense'] as StopKind[]) expect(stopReason(kind, limits, 'something')).toBeUndefined();
  });
});

describe('readStop', () => {
  test('a run’s reason and page come through as written', () => {
    const dir = jobWith('said', { kind: 'unresolved', message: 'The build can’t resolve 1 problem', page: 'patients', reason: 'appointments don’t keep a room yet', at: 'now' });
    expect(readStop(dir)).toMatchObject({ kind: 'unresolved', page: 'patients', reason: 'appointments don’t keep a room yet' });
  });

  test('a reason is read as every reason is: whitespace folded, its closing full stop gone, cut at 140 characters', () => {
    expect(readStop(jobWith('plain', { kind: 'unresolved', message: 'm', reason: ' a room\nis missing. ' }))?.reason).toBe('a room is missing');
    const long = readStop(jobWith('long', { kind: 'unresolved', message: 'm', reason: 'a room that appointments need '.repeat(20) }))?.reason;
    expect(long!.length).toBeLessThanOrEqual(140);
  });

  test('a reason or page that is not words is left out; a stop without them is as it was', () => {
    const odd = readStop(jobWith('odd', { kind: 'crash', message: 'm', reason: 7, page: ['x'] }))!;
    expect('reason' in odd).toBe(false);
    expect('page' in odd).toBe(false);
    expect(readStop(jobWith('bare', { kind: 'cost', message: 'm' }))).toEqual({ kind: 'cost', message: 'm' });
  });

  test('no file, or one that is not a stop: none', () => {
    expect(readStop(path.join(root, 'missing'))).toBeNull();
    expect(readStop(jobWith('junk', '{ not json'))).toBeNull();
    expect(readStop(jobWith('shape', { kind: 5 }))).toBeNull();
  });
});

describe('stopInfo', () => {
  const kept = { ok: true, ready: 7, total: 8 };

  test('a run’s reason passes into the stop the Build page reads, with its page', () => {
    const said = readStop(jobWith('info', { kind: 'unresolved', message: 'm', page: 'patients', reason: 'appointments don’t keep a room yet.' }))!;
    expect(stopInfo(said.kind, kept, limits, 'The build can’t resolve 1 problem by itself', said)).toEqual({
      kind: 'unresolved', resumable: true, ready: 7, total: 8, detail: 'The build can’t resolve 1 problem by itself', reason: 'appointments don’t keep a room yet', page: 'patients',
    });
  });

  test('a limit says its own cause, with no page', () => {
    expect(stopInfo('cost', kept, limits, 'Stopped at the $12 cost limit')).toEqual({ kind: 'cost', resumable: true, ready: 7, total: 8, detail: 'Stopped at the $12 cost limit', reason: 'it reached its $12 limit' });
  });

  test('a stop with no cause to give carries none: the Stop of the person', () => {
    const info = stopInfo('user', { ok: true, ready: 3, total: 8 }, limits, 'Cancelled by you');
    expect('reason' in info).toBe(false);
    expect('page' in info).toBe(false);
  });
});

describe('a website’s stop', () => {
  test('has no resume to keep: it can go on (a rebuild keeps what is written) unless Claude is not set up', () => {
    expect(stopInfo('cost', undefined, limits, 'Stopped at the $12 cost limit')).toEqual({ kind: 'cost', resumable: true, detail: 'Stopped at the $12 cost limit', reason: 'it reached its $12 limit' });
    expect(stopInfo('setup', undefined, limits, 'Claude access isn’t set up')).toEqual({ kind: 'setup', resumable: false, detail: 'Claude access isn’t set up' });
  });

  test('a site that would not start is told as that, not as a check that failed', () => {
    expect(stopInfo('start', undefined, limits, 'The site didn’t start.')).toEqual({ kind: 'start', resumable: true, detail: 'The site didn’t start.', reason: 'the site didn’t start' });
  });

  test('the runner’s stop.json carries its kind to the worker: the builder writes it, the worker reads it, the page gets the reason', () => {
    const dir = path.join(root, 'site-runner');
    mkdirSync(dir, { recursive: true });
    stopIn(dir);
    writeStop({ kind: 'start', message: 'The site didn’t start.' });
    const said = readStop(dir)!;
    expect(said.kind).toBe('start');
    expect(stopInfo(said.kind, undefined, limits, said.message, said).reason).toBe('the site didn’t start');
  });
});

describe('gaveUpWords', () => {
  const gaveUp = 'The site still has problems after its fix rounds';
  test('a check that stayed failed is told as it always was', () => {
    expect(gaveUpWords(null, gaveUp, 'a · b', limits)).toEqual({ message: `${gaveUp}: a · b`, summary: gaveUp, kind: 'unresolved' });
    expect(gaveUpWords({ kind: 'unresolved', message: 'x' }, gaveUp, '', limits)).toEqual({ message: `${gaveUp}.`, summary: gaveUp, kind: 'unresolved' });
  });
  test('a site that did not start is not said to have problems after its fix rounds: the details agree with the sentence', () => {
    const g = gaveUpWords({ kind: 'start', message: 'The site didn’t start. port 5999 is taken' }, gaveUp, 'tail', limits);
    expect(g.kind).toBe('start');
    expect(g.message).toBe('The site didn’t start. port 5999 is taken');
    expect(g.summary + g.message).not.toContain('fix rounds');
  });
  test('a stop that wrote no words of its own has the words its kind always has, so the details still agree', () => {
    for (const [kind, words] of [['cost', 'The build reached its $12 cost limit.'], ['time', 'The build reached its 45-minute limit.'], ['start', 'The site didn’t start.']] as const) {
      const g = gaveUpWords({ kind, message: '  ' }, gaveUp, 'tail', limits);
      expect(g).toEqual({ message: words, summary: words, kind });
      expect(g.message).not.toContain('fix rounds');
    }
  });
});
