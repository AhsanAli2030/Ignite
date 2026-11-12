import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PictureCache } from '../src/studio/pictures';
import { InterviewRuns } from '../src/studio/interview-runs';
import { ProjectsService } from '../src/studio/projects.service';
import type { TilePicture } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';
import { planOf } from '../../web/src/lib/mock/studio/spec-model';

/**
 * The tile picture cache on plain inputs: a temp dir for specs/ and site-specs/, hand-made brief rows, no database. A picture
 * is kept while its key (the brief row's id and rev, the kind of picture, the plan files' mtimes) holds; the same object comes
 * back, so nothing was read or derived. Any change to the key draws it again.
 */
const root = mkdtempSync(path.join(tmpdir(), 'pictures-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const plan = planOf('harbour', BRIEFS.harbour);
const tejo = SITES.find((s) => s.slug === 'ateliertejo')!;
const roots = { specs: path.join(root, 'specs'), sites: path.join(root, 'site-specs') };
const put = (dir: string, file: string, data: unknown) => { mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); writeFileSync(path.join(dir, file), typeof data === 'string' ? data : JSON.stringify(data)); };
const appDir = path.join(roots.specs, 'harbour');
const siteDir = path.join(roots.sites, 'ateliertejo');
const writeApp = (screens = plan.screens) => {
  put(appDir, 'harbour.manifest.json', { backend: { roles: plan.model.roles, entities: plan.model.entities } });
  put(appDir, 'screens.json', screens);
  put(appDir, 'seed/users.json', { users: plan.seed.demo });
  put(appDir, 'seed/catalog.json', plan.seed.sample);
};
const writeSite = () => { put(siteDir, 'plan.json', tejo.plan); put(siteDir, 'look.json', tejo.look); };
const later = (file: string, s = 5) => { const t = new Date(Date.now() + s * 1000); utimesSync(file, t, t); };

const brief = (over: Partial<{ id: string; rev: number; data: unknown }> = {}) => ({ id: 'b1', rev: 0, data: BRIEFS.harbour as unknown, ...over });
const siteBrief = (over: Partial<{ id: string; rev: number; data: unknown }> = {}) => ({ id: 'sb1', rev: 0, data: tejo.brief as unknown, ...over });
const app = { slug: 'harbour', kind: 'APP' as const };
const site = { slug: 'ateliertejo', kind: 'SITE' as const };
const pageOf = (p: TilePicture | null) => { if (p?.kind !== 'page') throw new Error(`not a page: ${JSON.stringify(p)?.slice(0, 80)}`); return p; };

let errors: [string, unknown][];
let cache: PictureCache;
beforeEach(() => {
  rmSync(roots.specs, { recursive: true, force: true });
  rmSync(roots.sites, { recursive: true, force: true });
  writeApp();
  writeSite();
  errors = [];
  cache = new PictureCache(roots, (slug, e) => errors.push([slug, e]));
});

describe('PictureCache', () => {
  test('the same key is a hit: the very same picture comes back', () => {
    const a = cache.of(app, brief(), 'LIVE', true);
    expect(pageOf(a).node).toBeTruthy();
    expect(cache.of(app, brief(), 'LIVE', true)).toBe(a);
    // a brief row object read again from the database is still the same row
    expect(cache.of(app, { ...brief() }, 'LIVE', true)).toBe(a);
  });

  test('a write to the brief (its rev), or a new version, draws it again', () => {
    const a = cache.of(app, brief(), 'LIVE', true);
    const b = cache.of(app, brief({ rev: 1 }), 'LIVE', true);
    expect(b).not.toBe(a);
    expect(b).toEqual(a);
    const c = cache.of(app, brief({ id: 'b2' }), 'LIVE', true);
    expect(c).not.toBe(b);
    expect(cache.of(app, brief({ id: 'b2' }), 'LIVE', true)).toBe(c);
  });

  test('a plan file written again (its mtime) draws it again, and the new plan shows', () => {
    const a = pageOf(cache.of(app, brief(), 'LIVE', true));
    const first = a.map.nodes.find((n) => n.id === a.node)!.name;
    const screens = structuredClone(plan.screens);
    screens.pages.find((p) => p.id === a.node)!.title = 'Front desk board';
    put(appDir, 'screens.json', screens);
    later(path.join(appDir, 'screens.json'));
    const b = pageOf(cache.of(app, brief(), 'LIVE', true));
    expect(b).not.toBe(a);
    expect(b.map.nodes.find((n) => n.id === b.node)!.name).toBe('Front desk board');
    expect(first).not.toBe('Front desk board');
  });

  test('each file of the manifest, screens, look and seed counts', () => {
    for (const f of ['harbour.manifest.json', 'screens.json', 'seed/catalog.json', 'seed/users.json']) {
      const a = cache.of(app, brief(), 'LIVE', true);
      later(path.join(appDir, f), 60 + f.length);
      expect(cache.of(app, brief(), 'LIVE', true)).not.toBe(a);
    }
    const a = cache.of(app, brief(), 'LIVE', true);
    put(appDir, 'look.json', { summary: 'Calm' });   // a file that was missing now exists
    expect(cache.of(app, brief(), 'LIVE', true)).not.toBe(a);
  });

  test('the status turning to building draws every page, and back again', () => {
    const one = pageOf(cache.of(app, brief(), 'SPEC_READY', false));
    const all = pageOf(cache.of(app, brief(), 'BUILDING', false));
    expect(all).not.toBe(one);
    expect(all.map.nodes.filter((n) => n.secs.length).length).toBeGreaterThan(1);
    expect(one.map.nodes.filter((n) => n.secs.length).length).toBe(1);
    expect(cache.of(app, brief(), 'BUILDING', false)).toBe(all);
    expect(pageOf(cache.of(app, brief(), 'LIVE', true)).map.nodes.filter((n) => n.secs.length).length).toBe(1);
  });

  test('a drafting project is the sketch and reads no file', () => {
    rmSync(roots.specs, { recursive: true });
    const a = cache.of(app, brief(), 'DRAFTING', false);
    expect(a?.kind).toBe('sketch');
    expect(cache.of(app, brief(), 'DRAFTING', false)).toBe(a);
    expect(errors).toEqual([]);
  });

  test('files deleted: the picture is drawn from the brief alone, and from the plan again when they come back', () => {
    const planned = pageOf(cache.of(app, brief(), 'LIVE', true));
    rmSync(appDir, { recursive: true });
    const gone = pageOf(cache.of(app, brief(), 'LIVE', true));
    expect(gone).not.toBe(planned);
    expect(cache.of(app, brief(), 'LIVE', true)).toBe(gone);
    expect(gone.map.nodes.some((n) => n.secs.length)).toBe(true);   // the brief's page, not nothing
    // the plan's seed gives the records their example rows; the brief has none
    expect(planned.map.records.some((r) => r.rows.length)).toBe(true);
    expect(gone.map.records.every((r) => r.rows.length === 0)).toBe(true);
    writeApp();
    expect(pageOf(cache.of(app, brief(), 'LIVE', true)).map.records.some((r) => r.rows.length)).toBe(true);
  });

  test('a plan that does not read is the brief\'s page, not an error', () => {
    const planned = pageOf(cache.of(app, brief(), 'LIVE', true));
    put(appDir, 'screens.json', '{ not json');
    later(path.join(appDir, 'screens.json'));
    expect(planned.map.records.some((r) => r.rows.length)).toBe(true);
    expect(pageOf(cache.of(app, brief(), 'LIVE', true)).map.records.every((r) => r.rows.length === 0)).toBe(true);
    expect(errors).toEqual([]);
  });

  test('a brief that does not parse is no picture: null, said once, and not tried again until the key changes', () => {
    const bad = brief({ data: { app: 7 } });
    expect(cache.of(app, bad, 'LIVE', true)).toBeNull();
    expect(cache.of(app, bad, 'LIVE', true)).toBeNull();
    expect(errors).toHaveLength(1);
    expect(errors[0][0]).toBe('harbour');
    expect(cache.of(app, brief({ rev: 1 }), 'LIVE', true)?.kind).toBe('page');
    expect(errors).toHaveLength(1);
  });

  test('a project with no brief has no picture', () => {
    expect(cache.of(app, null, 'DRAFTING', false)).toBeNull();
  });

  test('a website: its plan and look, drawn again when either is written', () => {
    const a = pageOf(cache.of(site, siteBrief(), 'LIVE', true));
    expect(a.map.layout).toBe('tree');
    expect(cache.of(site, siteBrief(), 'LIVE', true)).toBe(a);
    later(path.join(siteDir, 'look.json'));
    const b = cache.of(site, siteBrief(), 'LIVE', true);
    expect(b).not.toBe(a);
    rmSync(siteDir, { recursive: true });
    const c = pageOf(cache.of(site, siteBrief(), 'LIVE', true));
    expect(c.map.nodes.map((n) => n.name)).toEqual(tejo.brief.pages.map((p) => p.title));
    expect(c.map.nodes.every((n) => n.secs.length === 0)).toBe(true);
  });

  test('every project has its own entry', () => {
    const a = cache.of(app, brief(), 'LIVE', true);
    const s = cache.of(site, siteBrief(), 'LIVE', true);
    expect(cache.of(app, brief(), 'LIVE', true)).toBe(a);
    expect(cache.of(site, siteBrief(), 'LIVE', true)).toBe(s);
  });
});

describe('ProjectsService.list', () => {
  const now = new Date('2026-11-07T10:00:00Z');
  const row = (slug: string, kind: 'APP' | 'SITE') => ({ id: `p_${slug}`, slug, name: slug, oneLiner: null, kind, archived: false, ownerId: 'u1', createdAt: now, updatedAt: now });
  const rows = [row('harbour', 'APP'), row('ateliertejo', 'SITE')];
  const briefs: Record<string, { id: string; rev: number; version: number; coverage: number; data: unknown; approvedAt: Date | null }> = {
    p_harbour: { id: 'b1', rev: 3, version: 1, coverage: 90, data: BRIEFS.harbour, approvedAt: now },
    p_ateliertejo: { id: 'sb1', rev: 1, version: 1, coverage: 90, data: tejo.brief, approvedAt: now },
  };
  const job = (projectId: string) => ({ id: `job_${projectId}`, number: 2, projectId, briefVersion: 1, kind: 'BUILD', status: 'PASSED', webPort: 4120, apiPort: 4121, startedAt: new Date('2026-11-07T09:00:00Z'), endedAt: new Date('2026-11-07T09:10:00Z'), approvedAt: null, prompt: null });
  const prisma = {
    project: { findMany: async () => rows, findFirst: async ({ where }: { where: { slug: string } }) => rows.find((r) => r.slug === where.slug) ?? null },
    buildJob: { findMany: async ({ where }: { where: { projectId: string } }) => [job(where.projectId)] },
    brief: {
      findFirst: async ({ where }: { where: { projectId: string } }) => briefs[where.projectId] ?? null,
      count: async () => 1,
    },
  };
  const preview = { isRunning: () => true, reachable: async () => true, hasSnap: () => true, snap: () => undefined, thumb: () => null, touch: () => undefined };
  const usage = { totals: async () => new Map<string, number>() };
  const svc = new ProjectsService(prisma as never, preview as never, usage as never, new InterviewRuns());
  Object.assign(svc, { pictures: new PictureCache(roots) });
  const admin = { id: 'u1', role: 'ADMIN' } as never;

  test('every project of the list carries its picture, apps and websites alike', async () => {
    const list = await svc.list(admin);
    expect(list.map((p) => [p.slug, p.picture?.kind])).toEqual([['harbour', 'page'], ['ateliertejo', 'page']]);
    expect(JSON.stringify(list[0].picture).length).toBeLessThanOrEqual(4096);
  });

  test('the last build says its id and when it started', async () => {
    const [p] = await svc.list(admin);
    expect(p.lastBuild).toEqual({ id: 'job_p_harbour', number: 2, status: 'PASSED', startedAt: '2026-11-07T09:00:00.000Z', endedAt: '2026-11-07T09:10:00.000Z' });
  });

  test('one project\'s own endpoint carries no picture', async () => {
    const p = await svc.get(admin, 'harbour');
    expect('picture' in p).toBe(false);
    expect(p.lastBuild?.id).toBe('job_p_harbour');
  });
});
