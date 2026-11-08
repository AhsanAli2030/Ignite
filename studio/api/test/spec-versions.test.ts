import { Logger } from '@nestjs/common';
import { afterAll, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SpecService } from '../src/studio/spec.service';
import type { VersionJob } from '../src/studio/shared';
import { isKept, readSpecFile, serve, snapshotSpec, versionAtEnd, versionJobs, versionRoot, versionsOf, walkSpec } from '../src/studio/spec-versions';

/**
 * Versions of an app's spec on plain inputs (spec §11.7, item 2): a temp dir for `specs/` and for the job folders, hand-made job
 * rows, no Nest and no database. A passing job keeps the spec's text files in its own folder; a version is the job's rank among the
 * project's passed SPEC, BUILD and CHANGE jobs.
 */
Logger.overrideLogger(false);   // the failures below are expected: no warning lines in the run
const root = mkdtempSync(path.join(tmpdir(), 'spec-versions-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const specs = path.join(root, 'specs');
const jobs = path.join(root, 'jobs');
const put = (file: string, text: string) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
const live = (rel: string, text: string, slug = 'harbour') => put(path.join(specs, slug, rel), text);
const dirOf = (id: string) => path.join(jobs, id);
const at = (h: number) => new Date(Date.UTC(2026, 10, 7, h));
/** A job that passed at hour `endedH` (the rows the rules read: shared `VersionJob`). */
const job = (id: string, kind: VersionJob['kind'], endedH: number, over: Partial<VersionJob> = {}): VersionJob =>
  ({ id, kind, status: 'PASSED', title: null, prompt: null, started: true, at: at(endedH).getTime(), ...over });
const keep = (id: string, slug = 'harbour') => { mkdirSync(dirOf(id), { recursive: true }); return snapshotSpec(slug, dirOf(id), specs); };
const tree = (n: ReturnType<typeof walkSpec>): string[] => n.flatMap((x) => (x.kind === 'dir' ? tree(x.children ?? []) : [x.path]));

describe('snapshotSpec', () => {
  test('copies the markdown and JSON files, nested ones too, and nothing else', () => {
    live('README.md', '# Harbour');
    live('modules/01-today.md', '# Today');
    live('screens.json', '{"screens":[]}');
    live('workflows/appointment.workflow.json', '{}');
    live('seed/catalog.json', '{}');
    live('notes.txt', 'not spec');
    live('modules/diagram.png', 'png');
    live('.hidden.md', 'hidden');
    live('.git/config.json', '{}');
    expect(keep('plan1')).toBe(true);
    expect(tree(walkSpec(versionRoot(dirOf('plan1')))).sort()).toEqual(['README.md', 'modules/01-today.md', 'screens.json', 'seed/catalog.json', 'workflows/appointment.workflow.json']);
    expect(readFileSync(path.join(versionRoot(dirOf('plan1')), 'modules/01-today.md'), 'utf8')).toBe('# Today');
    expect(existsSync(path.join(versionRoot(dirOf('plan1')), '.hidden.md'))).toBe(false);
  });

  test('is a copy: the live files change and the version does not', () => {
    live('modules/01-today.md', '# Today, changed');
    expect(readFileSync(path.join(versionRoot(dirOf('plan1')), 'modules/01-today.md'), 'utf8')).toBe('# Today');
  });

  test('a second snapshot in the same job folder replaces the first whole, leaving no half copy beside it', () => {
    rmSync(path.join(specs, 'harbour', 'screens.json'));
    expect(keep('plan1')).toBe(true);
    const files = tree(walkSpec(versionRoot(dirOf('plan1'))));
    expect(files).not.toContain('screens.json');
    expect(files).toContain('modules/01-today.md');
    expect(readdirSync(dirOf('plan1'))).toEqual(['spec']);
  });

  test('a project with no spec folder keeps nothing, and says so', () => {
    mkdirSync(dirOf('lonely'), { recursive: true });
    expect(snapshotSpec('nowhere', dirOf('lonely'), specs)).toBe(false);
    expect(readdirSync(dirOf('lonely'))).toEqual([]);
  });

  test('a job folder that cannot be written is not kept, and nothing throws', () => {
    // the job folder is a file: nothing can be made inside it
    put(dirOf('blocked'), 'a file where the folder should be');
    expect(snapshotSpec('harbour', dirOf('blocked'), specs)).toBe(false);
  });
});

describe('readSpecFile: the path guard holds inside a snapshot', () => {
  const snap = () => versionRoot(dirOf('plan1'));
  test('a file of the version', () => {
    expect(readSpecFile(snap(), 'README.md')).toEqual({ ok: true, content: '# Harbour' });
    expect(readSpecFile(snap(), 'modules/01-today.md').ok).toBe(true);
  });
  test('a path that leaves the folder, an absolute one, a wrong extension: 400', () => {
    for (const rel of ['../../specs/harbour/README.md', '../plan1.json', '/etc/passwd', path.join(root, 'specs/harbour/README.md'), 'modules/../../x.md', 'notes.txt', '', '.']) {
      const r = readSpecFile(snap(), rel);
      expect(r).toMatchObject({ ok: false, status: 400, message: 'That file isn’t part of the spec' });
    }
  });
  test.skipIf(process.getuid?.() === 0)('a file that is there and cannot be read is not "No such file": the version cannot be read', () => {
    put(path.join(snap(), 'closed.md'), 'x');
    chmodSync(path.join(snap(), 'closed.md'), 0o000);
    try {
      expect(readSpecFile(snap(), 'closed.md')).toEqual({ ok: false, status: 404, message: 'That version wasn’t kept.' });
    } finally {
      chmodSync(path.join(snap(), 'closed.md'), 0o644);
    }
  });

  test('a path missing in that version, or a folder: 404 "No such file"', () => {
    for (const rel of ['screens.json', 'modules/nope.md']) expect(readSpecFile(snap(), rel)).toEqual({ ok: false, status: 404, message: 'No such file' });
    put(path.join(snap(), 'dir.md', 'x'), 'a folder named like a file');
    expect(readSpecFile(snap(), 'dir.md')).toEqual({ ok: false, status: 404, message: 'No such file' });
  });
});

describe('versionsOf: the rank is among passed SPEC, BUILD and CHANGE jobs, by end then id', () => {
  const list = [
    job('c', 'CHANGE', 14, { title: 'Moved Today first' }),
    job('a', 'SPEC', 10, { prompt: 'Add an emergency contact for each patient', title: 'Added an emergency contact' }),
    job('b', 'BUILD', 12),
    job('first', 'SPEC', 9),
  ];

  test('oldest first, numbered from 1, whatever order the rows came in', () => {
    const v = versionsOf(list, jobs);
    expect(v.map((x) => [x.version, x.jobId, x.kind])).toEqual([[1, 'first', 'plan'], [2, 'a', 'plan'], [3, 'b', 'build'], [4, 'c', 'change']]);
    expect(v[3].at).toBe(at(14).toISOString());
  });

  test('a title and a prompt ride along (the prompt cut at 200 characters), nothing invented when there are none', () => {
    const v = versionsOf([...list, job('long', 'CHANGE', 20, { prompt: 'x'.repeat(500) })], jobs);
    expect(v[1]).toMatchObject({ title: 'Added an emergency contact', prompt: 'Add an emergency contact for each patient' });
    expect(v[0]).toMatchObject({ title: null, prompt: null });
    expect(v[4].prompt).toHaveLength(200);
  });

  test('two jobs that ended together are ranked by id, so two tabs agree', () => {
    const v = versionsOf([job('z', 'BUILD', 5), job('m', 'CHANGE', 5), job('open', 'SPEC', 3)], jobs);
    expect(v.map((x) => x.jobId)).toEqual(['open', 'm', 'z']);
  });

  test('a job row counts from when it ended, else when it started, else when it was made; only a job that began has started', () => {
    const row = (over: object) => ({ id: 'j', kind: 'SPEC' as const, status: 'PASSED', title: null, prompt: null, startedAt: null, endedAt: null, createdAt: at(1), ...over });
    expect(versionJobs([row({ endedAt: at(9), startedAt: at(5) })])[0]).toMatchObject({ at: at(9).getTime(), started: true });
    expect(versionJobs([row({ startedAt: at(5) })])[0].at).toBe(at(5).getTime());
    expect(versionJobs([row({})])[0]).toMatchObject({ at: at(1).getTime(), started: false });
  });

  test('a job that did not pass is no version', () => {
    const v = versionsOf([job('a', 'SPEC', 1), job('f', 'SPEC', 2, { status: 'FAILED' }), job('r', 'BUILD', 3, { status: 'RUNNING' })], jobs);
    expect(v.map((x) => x.jobId)).toEqual(['a']);
  });

  test('a later job only adds a version at the end: the ranks that exist do not move', () => {
    const before = versionsOf(list, jobs);
    const after = versionsOf([...list, job('later', 'CHANGE', 30)], jobs);
    expect(after.slice(0, 4).map((x) => [x.version, x.jobId])).toEqual(before.map((x) => [x.version, x.jobId]));
    expect(after.at(-1)).toMatchObject({ version: 5, jobId: 'later' });
  });

  test('kept is whether the job folder holds a snapshot it can read', () => {
    keep('b');
    keep('c');
    const v = versionsOf(list, jobs);
    expect(v.map((x) => x.kept)).toEqual([false, false, true, true]);
  });

  test('a job folder that is gone, a snapshot that is a file, an empty job folder: not kept, never an error', () => {
    mkdirSync(dirOf('emptyjob'), { recursive: true });
    put(versionRoot(dirOf('filed')), 'not a folder');
    const v = versionsOf([job('gone', 'SPEC', 1), job('emptyjob', 'SPEC', 2), job('filed', 'BUILD', 3)], jobs);
    expect(v.map((x) => x.kept)).toEqual([false, false, false]);
  });

  test.skipIf(process.getuid?.() === 0)('a snapshot folder this process may not list is not kept', () => {
    keep('closed');
    chmodSync(versionRoot(dirOf('closed')), 0o000);
    try {
      expect(isKept(dirOf('closed'))).toBe(false);
    } finally {
      chmodSync(versionRoot(dirOf('closed')), 0o755);
    }
  });
});

describe('versionAtEnd: the number a job says in its done, before it is finished', () => {
  type Row = Parameters<typeof versionJobs>[0][number];
  const row = (id: string, kind: Row['kind'], status: string, h: number, over: Partial<Row> = {}): Row =>
    ({ id, kind, status, title: null, prompt: null, startedAt: at(h - 1), endedAt: status === 'RUNNING' ? null : at(h), createdAt: at(h - 1), ...over });
  const now = at(30).getTime();
  /** What the list says of the job once the worker has finished it: PASSED, ended at `now`. */
  const listed = (rows: Row[], id: string) => versionsOf(versionJobs(rows.map((r) => (r.id === id ? { ...r, status: 'PASSED', endedAt: new Date(now) } : r))), jobs).find((v) => v.jobId === id)?.version;

  test('a plan after a plan, a build and a change is the fourth: the job passed last, among every kind', () => {
    const rows = [row('a', 'SPEC', 'PASSED', 1), row('b', 'BUILD', 'PASSED', 2), row('c', 'CHANGE', 'PASSED', 3), row('d', 'SPEC', 'RUNNING', 4)];
    expect(versionAtEnd(rows, 'd', now)).toBe(4);
    expect(versionAtEnd(rows, 'd', now)).toBe(listed(rows, 'd'));
  });

  test('jobs that did not pass are not versions, so the number skips them', () => {
    const rows = [row('a', 'SPEC', 'PASSED', 1), row('f', 'SPEC', 'FAILED', 2), row('x', 'BUILD', 'CANCELLED', 3), row('d', 'SPEC', 'RUNNING', 4)];
    expect(versionAtEnd(rows, 'd', now)).toBe(2);
    expect(versionAtEnd(rows, 'd', now)).toBe(listed(rows, 'd'));
  });

  test('the first job is version 1, and the answer is the list’s whatever the order of the rows', () => {
    expect(versionAtEnd([row('d', 'SPEC', 'RUNNING', 1)], 'd', now)).toBe(1);
    const rows = [row('d', 'CHANGE', 'RUNNING', 9), row('b', 'BUILD', 'PASSED', 2), row('a', 'SPEC', 'PASSED', 1)];
    expect(versionAtEnd(rows, 'd', now)).toBe(3);
    expect(versionAtEnd(rows, 'd', now)).toBe(listed(rows, 'd'));
  });

  test('a job that is not in the rows has no number', () => {
    expect(versionAtEnd([row('a', 'SPEC', 'PASSED', 1)], 'nope', now)).toBeUndefined();
  });
});

describe('serve: which folder answers ?version=', () => {
  const list = [job('p1', 'SPEC', 1), job('p2', 'SPEC', 2), job('b1', 'BUILD', 3)];
  const livePath = path.join(specs, 'harbour');
  const fresh = () => {
    for (const id of ['p1', 'p2', 'b1']) rmSync(dirOf(id), { recursive: true, force: true });
    live('modules/01-today.md', '# Today');
  };

  test('no version is the latest: its snapshot when it is kept', () => {
    fresh();
    keep('b1');
    expect(serve(versionsOf(list, jobs), undefined, livePath, jobs)).toEqual({ ok: true, version: 3, root: versionRoot(dirOf('b1')), from: 'snapshot' });
  });

  test('the latest that is not kept (a project from before versions) is the live folder', () => {
    fresh();
    const v = versionsOf(list, jobs);
    expect(v.map((x) => x.kept)).toEqual([false, false, false]);
    expect(serve(v, undefined, livePath, jobs)).toEqual({ ok: true, version: 3, root: livePath, from: 'live' });
    expect(serve(v, '3', livePath, jobs)).toEqual({ ok: true, version: 3, root: livePath, from: 'live' });
  });

  test('an earlier version that is kept is its snapshot; one that is not is 404 "That version wasn’t kept."', () => {
    fresh();
    keep('p2');
    keep('b1');
    const v = versionsOf(list, jobs);
    expect(serve(v, '2', livePath, jobs)).toEqual({ ok: true, version: 2, root: versionRoot(dirOf('p2')), from: 'snapshot' });
    expect(serve(v, '1', livePath, jobs)).toEqual({ ok: false, status: 404, message: 'That version wasn’t kept.' });
  });

  test('the latest kept stands in for the live folder even while the live one is being rewritten', () => {
    fresh();
    keep('b1');
    live('modules/01-today.md', '# half written by a running job');
    const r = serve(versionsOf(list, jobs), undefined, livePath, jobs);
    expect(r.ok && readFileSync(path.join(r.root, 'modules/01-today.md'), 'utf8')).toBe('# Today');
  });

  test('a run stopped after the latest version: no version asked for is the live folder, with version null; a version asked for is read as before', () => {
    fresh();
    keep('p2');
    keep('b1');
    live('modules/01-today.md', '# what the stopped run left');
    const v = versionsOf(list, jobs);
    expect(serve(v, undefined, livePath, jobs, true)).toEqual({ ok: true, version: null, root: livePath, from: 'live' });
    expect(serve(v, '', livePath, jobs, true)).toEqual({ ok: true, version: null, root: livePath, from: 'live' });
    expect(serve(v, '2', livePath, jobs, true)).toEqual({ ok: true, version: 2, root: versionRoot(dirOf('p2')), from: 'snapshot' });
    expect(serve(v, '1', livePath, jobs, true)).toEqual({ ok: false, status: 404, message: 'That version wasn’t kept.' });
  });

  test('a version that is not a whole number is 400; one with no job behind it is 404', () => {
    const v = versionsOf(list, jobs);
    for (const q of ['abc', '1.5', '-1', '2x', ' 2']) expect(serve(v, q, livePath, jobs)).toEqual({ ok: false, status: 400, message: 'Which version?' });
    for (const q of ['0', '4', '99']) expect(serve(v, q, livePath, jobs)).toEqual({ ok: false, status: 404, message: 'There is no such version.' });
  });

  test('no version asked for and none made: the live folder, version null; one asked for is "no such version"', () => {
    expect(serve([], undefined, livePath, jobs)).toEqual({ ok: true, version: null, root: livePath, from: 'live' });
    expect(serve([], '', livePath, jobs)).toEqual({ ok: true, version: null, root: livePath, from: 'live' });
    expect(serve([], '1', livePath, jobs)).toEqual({ ok: false, status: 404, message: 'There is no such version.' });
  });
});

describe('SpecService on a fake database', () => {
  type Row = { id: string; kind: VersionJob['kind']; status: string; title: string | null; prompt: string | null; startedAt: Date | null; endedAt: Date | null; createdAt: Date; number: number; briefVersion: number };
  /** A job row as the database has it, ended at hour `h` (the newest has the highest number). */
  const row = (id: string, kind: VersionJob['kind'], status: string, h: number, over: Partial<Row> = {}): Row =>
    ({ id, kind, status, title: null, prompt: null, startedAt: at(h - 1), endedAt: status === 'RUNNING' ? null : at(h), createdAt: at(h - 1), number: h, briefVersion: 1, ...over });
  const service = (found: Row[]) => {
    const asked: unknown[] = [];
    const prisma = { buildJob: { findMany: async (q: unknown) => { asked.push(q); return [...found].sort((a, b) => b.number - a.number); } } };
    const projects = { find: async (_: unknown, slug: string) => ({ id: 'p', slug }) };
    const svc = new SpecService(prisma as never, projects as never);
    Object.assign(svc.roots, { specs, jobs });   // temp folders: no job here has a folder unless a test keeps one
    return { svc, asked };
  };
  const user = { id: 'u', role: 'ADMIN' } as never;
  const ids = (xs: { jobId: string }[]) => xs.map((x) => x.jobId);

  test('it asks for the project’s jobs and lists the passed ones as versions, with nothing stopped', async () => {
    const { svc, asked } = service([row('n1', 'SPEC', 'PASSED', 1), row('n2', 'SPEC', 'PASSED', 2), row('n3', 'BUILD', 'PASSED', 3), row('n4', 'CHANGE', 'PASSED', 4)]);
    const r = await svc.tree(user, 'no-such-spec-folder');
    expect(asked[0]).toMatchObject({ where: { projectId: 'p' } });
    expect(r.versions.map((v) => [v.version, v.kind, v.kept])).toEqual([[1, 'plan', false], [2, 'plan', false], [3, 'build', false], [4, 'change', false]]);
    expect(r.version).toBe(4);
    expect(r.current).toBeNull();
    expect(r.tree).toBeNull();   // the latest is not kept and there is no live folder either
  });

  test('refusals are the API’s own sentences', async () => {
    const { svc } = service([row('r1', 'SPEC', 'PASSED', 1), row('r2', 'BUILD', 'PASSED', 2)]);
    await expect(svc.tree(user, 'x', '1')).rejects.toMatchObject({ status: 404, message: 'That version wasn’t kept.' });
    await expect(svc.tree(user, 'x', '7')).rejects.toMatchObject({ status: 404, message: 'There is no such version.' });
    await expect(svc.tree(user, 'x', 'two')).rejects.toMatchObject({ status: 400, message: 'Which version?' });
    await expect(svc.file(user, 'x', 'README.md', '1')).rejects.toMatchObject({ status: 404, message: 'That version wasn’t kept.' });
    await expect(svc.file(user, 'x', undefined)).rejects.toMatchObject({ status: 400, message: 'Which file?' });
  });

  test('a project that has made nothing: no versions, no tree; a spec that is not on disk says "No spec yet", for a version of the live folder too', async () => {
    const { svc } = service([]);
    expect(await svc.tree(user, 'x')).toEqual({ tree: null, builds: [], versions: [], version: null, current: null });
    await expect(svc.file(user, 'x', 'README.md')).rejects.toMatchObject({ status: 404, message: 'No spec yet' });
    const old = service([row('o1', 'BUILD', 'PASSED', 1)]);   // made before versions were kept: its latest is the live folder, which is gone
    await expect(old.svc.file(user, 'x', 'README.md', '1')).rejects.toMatchObject({ status: 404, message: 'No spec yet' });
  });

  describe('where a run stopped', () => {
    // two versions with snapshots (v1: the first plan, v2: its edit), then jobs after them; the live folder is what the last run wrote
    const slug = 'stopped';
    const setup = () => {
      rmSync(path.join(specs, slug), { recursive: true, force: true });
      for (const id of ['s1', 's2', 's3']) rmSync(dirOf(id), { recursive: true, force: true });
      live('modules/01-today.md', '# Today v1', slug);
      keep('s1', slug);
      live('modules/01-today.md', '# Today v2', slug);
      keep('s2', slug);
      live('modules/01-today.md', '# Today as the run that stopped left it', slug);
    };
    const passed = [row('s1', 'SPEC', 'PASSED', 1), row('s2', 'SPEC', 'PASSED', 2, { prompt: 'Add an emergency contact', title: 'Added an emergency contact' })];
    const text = async (svc: SpecService, version?: string) => (await svc.file(user, slug, 'modules/01-today.md', version)).content;

    test('the newest finished job failed: the spec is read from disk, version null, and `current` says which run', async () => {
      setup();
      const { svc } = service([...passed, row('s3', 'SPEC', 'FAILED', 3, { prompt: 'Keep a room for each appointment' })]);
      const r = await svc.tree(user, slug);
      expect(r.version).toBeNull();
      expect(r.current).toMatchObject({ jobId: 's3', kind: 'plan', title: null, prompt: 'Keep a room for each appointment', at: at(3).toISOString() });
      expect(ids(r.versions)).toEqual(['s1', 's2']);
      expect(r.tree).not.toBeNull();
      const f = await svc.file(user, slug, 'modules/01-today.md');
      expect(f).toMatchObject({ version: null, content: '# Today as the run that stopped left it' });
      // a version asked for is that version, as ever
      expect(await text(svc, '2')).toBe('# Today v2');
      expect(await text(svc, '1')).toBe('# Today v1');
    });

    test('a stopped build counts the same; a failed change does not (it puts the manifest back, so the latest version is the spec)', async () => {
      setup();
      const stoppedBuild = service([...passed, row('s3', 'BUILD', 'CANCELLED', 3)]);
      expect((await stoppedBuild.svc.tree(user, slug)).current).toMatchObject({ jobId: 's3', kind: 'build' });
      const failedChange = service([...passed, row('s3', 'CHANGE', 'FAILED', 3)]);
      const r = await failedChange.svc.tree(user, slug);
      expect([r.current, r.version]).toEqual([null, 2]);
      expect(await text(failedChange.svc)).toBe('# Today v2');
    });

    test('a job running now: the latest version is read, and nothing is said to have stopped', async () => {
      setup();
      const { svc } = service([...passed, row('s3', 'SPEC', 'FAILED', 3), row('s4', 'SPEC', 'RUNNING', 4)]);
      const r = await svc.tree(user, slug);
      expect(r.current).toBeNull();
      expect(r.version).toBe(2);
      expect(await text(svc)).toBe('# Today v2');   // the run is rewriting the folder: the last whole version is what is read
    });

    test('a later job that passed is the latest version: `current` goes away', async () => {
      setup();
      keep('s3', slug);
      const { svc } = service([...passed, row('s3', 'SPEC', 'PASSED', 4), row('f', 'SPEC', 'FAILED', 3)]);
      const r = await svc.tree(user, slug);
      expect(r.current).toBeNull();
      expect(r.version).toBe(3);
      expect(await text(svc)).toBe('# Today as the run that stopped left it');
    });

    test('a job stopped before it began left nothing: the latest version is read', async () => {
      setup();
      const { svc } = service([...passed, row('s3', 'CHANGE', 'CANCELLED', 3, { startedAt: null })]);
      expect((await svc.tree(user, slug)).current).toBeNull();
      expect(await text(svc)).toBe('# Today v2');
    });

    test('a first plan that failed, with nothing before it: the live folder and `current`, no versions', async () => {
      setup();
      const { svc } = service([row('s3', 'SPEC', 'FAILED', 3)]);
      const r = await svc.tree(user, slug);
      expect([r.versions, r.version, r.current?.jobId]).toEqual([[], null, 's3']);
      expect(await text(svc)).toBe('# Today as the run that stopped left it');
    });
  });
});
