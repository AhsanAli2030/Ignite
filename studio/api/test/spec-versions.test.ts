import { Logger } from '@nestjs/common';
import { afterAll, describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SpecService } from '../src/studio/spec.service';
import { isKept, readSpecFile, serve, snapshotSpec, versionRoot, versionsOf, walkSpec, type PassedJob } from '../src/studio/spec-versions';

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
const job = (id: string, kind: PassedJob['kind'], endedH: number | null, over: Partial<PassedJob> = {}): PassedJob =>
  ({ id, kind, title: null, prompt: null, startedAt: at(0), endedAt: endedH === null ? null : at(endedH), createdAt: at(0), ...over });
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

  test('two jobs that ended together are ranked by id, so two tabs agree; a job with no end counts from its start', () => {
    const v = versionsOf([job('z', 'BUILD', 5), job('m', 'CHANGE', 5), job('open', 'SPEC', null, { startedAt: at(3) })], jobs);
    expect(v.map((x) => x.jobId)).toEqual(['open', 'm', 'z']);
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
    expect(serve(versionsOf(list, jobs), undefined, livePath, jobs)).toEqual({ ok: true, version: 3, root: versionRoot(dirOf('b1')) });
  });

  test('the latest that is not kept (a project from before versions) is the live folder', () => {
    fresh();
    const v = versionsOf(list, jobs);
    expect(v.map((x) => x.kept)).toEqual([false, false, false]);
    expect(serve(v, undefined, livePath, jobs)).toEqual({ ok: true, version: 3, root: livePath });
    expect(serve(v, '3', livePath, jobs)).toEqual({ ok: true, version: 3, root: livePath });
  });

  test('an earlier version that is kept is its snapshot; one that is not is 404 "That version wasn’t kept."', () => {
    fresh();
    keep('p2');
    keep('b1');
    const v = versionsOf(list, jobs);
    expect(serve(v, '2', livePath, jobs)).toEqual({ ok: true, version: 2, root: versionRoot(dirOf('p2')) });
    expect(serve(v, '1', livePath, jobs)).toEqual({ ok: false, status: 404, message: 'That version wasn’t kept.' });
  });

  test('the latest kept stands in for the live folder even while the live one is being rewritten', () => {
    fresh();
    keep('b1');
    live('modules/01-today.md', '# half written by a running job');
    const r = serve(versionsOf(list, jobs), undefined, livePath, jobs);
    expect(r.ok && readFileSync(path.join(r.root, 'modules/01-today.md'), 'utf8')).toBe('# Today');
  });

  test('a version that is not a whole number is 400; one with no job behind it is 404', () => {
    const v = versionsOf(list, jobs);
    for (const q of ['abc', '1.5', '-1', '2x', ' 2']) expect(serve(v, q, livePath, jobs)).toEqual({ ok: false, status: 400, message: 'Which version?' });
    for (const q of ['0', '4', '99']) expect(serve(v, q, livePath, jobs)).toEqual({ ok: false, status: 404, message: 'There is no such version.' });
  });

  test('no version asked for and none made: the live folder, version null; one asked for is "no such version"', () => {
    expect(serve([], undefined, livePath, jobs)).toEqual({ ok: true, version: null, root: livePath });
    expect(serve([], '', livePath, jobs)).toEqual({ ok: true, version: null, root: livePath });
    expect(serve([], '1', livePath, jobs)).toEqual({ ok: false, status: 404, message: 'There is no such version.' });
  });
});

describe('SpecService on a fake database', () => {
  // a project whose passed jobs have no folder on disk: every version is not kept, and its live folder (specs/<slug>) is not there
  const rows = (kinds: PassedJob['kind'][]) => kinds.map((kind, i) => ({ ...job(`nofolder-${i}`, kind, i + 1), number: i + 1, briefVersion: 1 }));
  const service = (found: ReturnType<typeof rows>) => {
    const asked: unknown[] = [];
    const prisma = { buildJob: { findMany: async (q: unknown) => { asked.push(q); return [...found].reverse(); } } };
    const projects = { find: async (_: unknown, slug: string) => ({ id: 'p', slug }) };
    return { svc: new SpecService(prisma as never, projects as never), asked };
  };
  const user = { id: 'u', role: 'ADMIN' } as never;

  test('it asks for the passed jobs of the project and lists every one as a version', async () => {
    const { svc, asked } = service(rows(['SPEC', 'SPEC', 'BUILD', 'CHANGE']));
    const r = await svc.tree(user, 'no-such-spec-folder');
    expect(asked[0]).toMatchObject({ where: { projectId: 'p', status: 'PASSED' } });
    expect(r.versions.map((v) => [v.version, v.kind, v.kept])).toEqual([[1, 'plan', false], [2, 'plan', false], [3, 'build', false], [4, 'change', false]]);
    expect(r.version).toBe(4);
    expect(r.tree).toBeNull();   // the latest is not kept and there is no live folder either
  });

  test('refusals are the API’s own sentences', async () => {
    const { svc } = service(rows(['SPEC', 'BUILD']));
    await expect(svc.tree(user, 'x', '1')).rejects.toMatchObject({ status: 404, message: 'That version wasn’t kept.' });
    await expect(svc.tree(user, 'x', '7')).rejects.toMatchObject({ status: 404, message: 'There is no such version.' });
    await expect(svc.tree(user, 'x', 'two')).rejects.toMatchObject({ status: 400, message: 'Which version?' });
    await expect(svc.file(user, 'x', 'README.md', '1')).rejects.toMatchObject({ status: 404, message: 'That version wasn’t kept.' });
    await expect(svc.file(user, 'x', undefined)).rejects.toMatchObject({ status: 400, message: 'Which file?' });
  });

  test('a project that has made nothing: no versions, no tree', async () => {
    const { svc } = service([]);
    expect(await svc.tree(user, 'x')).toEqual({ tree: null, builds: [], versions: [], version: null });
    await expect(svc.file(user, 'x', 'README.md')).rejects.toMatchObject({ status: 404, message: 'No spec yet' });
  });
});
