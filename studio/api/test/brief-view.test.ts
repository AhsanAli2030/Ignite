import { describe, expect, test } from 'bun:test';
import { ProjectsService } from '../src/studio/projects.service';
import { SiteService } from '../src/studio/site/site.service';
import { DEPTH_QUESTIONS, SITE_DEPTH_QUESTIONS, emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';

/**
 * The brief view's `left`: the questions the interview has left (studio-shared `questionsLeft`), measured against the answers the
 * person has given: their messages less the first, which is the one-liner. null once the version is approved. Plain inputs:
 * a hand-made prisma whose message count is a number.
 */
const now = new Date('2026-11-07T10:00:00Z');
const project = (kind: 'APP' | 'SITE') => ({ id: 'p1', slug: `left${kind.toLowerCase()}`, name: 'P', oneLiner: null, kind, archived: false, ownerId: 'u1', createdAt: now, updatedAt: now });
const row = (data: unknown, over: Partial<{ version: number; approvedAt: Date | null }> = {}) => ({ id: `b${over.version ?? 1}`, projectId: 'p1', version: 1, data, coverage: 0, rev: 0, approvedAt: null, createdAt: now, ...over });

function fake(kind: 'APP' | 'SITE', briefs: ReturnType<typeof row>[], persons: number, studio: (string | null)[] = []) {
  const asked: unknown[] = [];
  const rows = [...Array.from({ length: persons }, () => ({ role: 'PERSON', dimension: null })), ...studio.map((dimension) => ({ role: 'STUDIO', dimension }))];
  const prisma = {
    project: { findFirst: async () => project(kind) },
    brief: { findMany: async () => briefs },
    message: { findMany: async (q: unknown) => { asked.push(q); return rows; } },
  };
  const projects = new ProjectsService(prisma as never, {} as never, {} as never);
  const sites = new SiteService(prisma as never, projects);
  const admin = { id: 'u1', role: 'ADMIN' } as never;
  return { asked, app: () => projects.briefView(admin, 'leftapp'), site: () => sites.briefView(project('SITE') as never) };
}

describe('GET brief: left (an app)', () => {
  test('a drafting brief says how many questions are left, from the answers given less the one-liner', async () => {
    const thorough = { ...emptyBrief(), context: { ...emptyBrief().context, depth: 'thorough' as const } };
    const f = fake('APP', [row(thorough)], 1);   // the one-liner only
    expect((await f.app()).left).toBe(DEPTH_QUESTIONS.thorough[0]);
    expect(f.asked).toEqual([{ where: { projectId: 'p1' }, select: { role: true, dimension: true } }]);   // one read of the conversation
    const g = fake('APP', [row(thorough)], 4);   // three answers
    expect((await g.app()).left).toBe(DEPTH_QUESTIONS.thorough[0] - 3);
  });

  test('null once the latest version is approved, with no question asked of the database', async () => {
    const f = fake('APP', [row(BRIEFS.harbour, { approvedAt: now })], 9);
    expect((await f.app()).left).toBeNull();
    expect(f.asked).toEqual([]);
  });

  test('a ready brief that is not approved yet is 0, not null', async () => {
    expect((await fake('APP', [row(BRIEFS.harbour)], 9).app()).left).toBe(0);
  });

  test('a new version after an approval is being interviewed again', async () => {
    const f = fake('APP', [row(BRIEFS.harbour, { approvedAt: now }), row(emptyBrief(), { version: 2 })], 9);
    expect((await f.app()).left).toBeGreaterThanOrEqual(1);
  });

  test('a project with no answers at all (or none counted) never goes below zero', async () => {
    expect((await fake('APP', [row(emptyBrief())], 0).app()).left).toBe(DEPTH_QUESTIONS.standard[0]);
  });
});

describe('GET brief: left (a website)', () => {
  test('a drafting site says how many are left, and null once approved', async () => {
    const b = emptySiteBrief();
    b.context.depth = 'thorough';
    expect((await fake('SITE', [row(b)], 3).site()).left).toBe(SITE_DEPTH_QUESTIONS.thorough[0] - 2);   // two answers
    expect((await fake('SITE', [row(b, { approvedAt: now })], 3).site()).left).toBeNull();
  });

  test('a topic Studio has asked about is not counted again: the site interview never goes back to one', async () => {
    const b = emptySiteBrief();
    b.context.depth = 'quick';   // its least (3) does not hide what is open
    const unasked = (await fake('SITE', [row(b)], 3).site()).left!;
    const asked = (await fake('SITE', [row(b)], 3, ['purpose', 'audience', 'pages']).site()).left!;
    expect(unasked).toBe(8);   // every topic is open and none has been asked
    expect(asked).toBe(5);     // purpose (and its industry), audience and pages have had their question
  });
});
