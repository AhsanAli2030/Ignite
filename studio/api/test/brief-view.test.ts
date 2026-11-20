import { describe, expect, test } from 'bun:test';
import { AssetsService } from '../src/studio/assets.service';
import { InterviewRuns } from '../src/studio/interview-runs';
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

/** The conversation, in order: `P` is a message of the person's, anything else a question of Studio's about that dimension. */
const talk = (...said: string[]) => said.map((s) => (s === 'P' ? { role: 'PERSON', dimension: null } : { role: 'STUDIO', dimension: s }));
const people = (n: number) => talk(...Array<string>(n).fill('P'));

function fake(kind: 'APP' | 'SITE', briefs: ReturnType<typeof row>[], rows: { role: string; dimension: string | null }[]) {
  const asked: unknown[] = [];
  const prisma = {
    project: { findFirst: async () => project(kind) },
    brief: { findMany: async () => briefs },
    message: { findMany: async (q: unknown) => { asked.push(q); return rows; } },   // the messages, in the order asked for
  };
  const projects = new ProjectsService(prisma as never, {} as never, {} as never, new InterviewRuns());
  const sites = new SiteService(prisma as never, projects, new AssetsService());
  const admin = { id: 'u1', role: 'ADMIN' } as never;
  return { asked, app: () => projects.briefView(admin, 'leftapp'), site: () => sites.briefView(project('SITE') as never) };
}

describe('GET brief: left (an app)', () => {
  test('a drafting brief says how many questions are left, from the answers given less the one-liner', async () => {
    const thorough = { ...emptyBrief(), context: { ...emptyBrief().context, depth: 'thorough' as const } };
    const f = fake('APP', [row(thorough)], people(1));   // the one-liner only
    expect((await f.app()).left).toBe(DEPTH_QUESTIONS.thorough[0]);
    expect(f.asked).toEqual([{ where: { projectId: 'p1' }, orderBy: { createdAt: 'asc' }, select: { role: true, dimension: true } }]);   // one read of the conversation, in order
    const g = fake('APP', [row(thorough)], people(4));   // three answers
    expect((await g.app()).left).toBe(DEPTH_QUESTIONS.thorough[0] - 3);
  });

  test('null once the latest version is approved, with no question asked of the database', async () => {
    const f = fake('APP', [row(BRIEFS.harbour, { approvedAt: now })], people(9));
    expect((await f.app()).left).toBeNull();
    expect(f.asked).toEqual([]);
  });

  test('a ready brief that is not approved yet is 0, not null', async () => {
    expect((await fake('APP', [row(BRIEFS.harbour)], people(9)).app()).left).toBe(0);
  });

  test('a new version after an approval is being interviewed again', async () => {
    const f = fake('APP', [row(BRIEFS.harbour, { approvedAt: now }), row(emptyBrief(), { version: 2 })], people(9));
    expect((await f.app()).left).toBeGreaterThanOrEqual(1);
  });

  test('a project with no answers at all (or none counted) never goes below zero', async () => {
    expect((await fake('APP', [row(emptyBrief())], people(0)).app()).left).toBe(DEPTH_QUESTIONS.standard[0]);
  });
});

describe('GET brief: an app’s left counts its open questions, a website’s does not (item 6)', () => {
  test('an app brief that is not ready counts each, and a stored string and an object count alike', async () => {
    const b = { ...emptyBrief(), openQuestions: ['Who pays?', { text: 'Who hears about changes?', label: 'Who hears?', about: 'rec:appointment' }] } as never;
    const without = (await fake('APP', [row(emptyBrief())], people(40)).app()).left!;
    expect((await fake('APP', [row(b)], people(40)).app()).left).toBe(without + 2);
  });

  test('a ready brief is 0 with questions open: they wait in the brief', async () => {
    expect((await fake('APP', [row({ ...BRIEFS.harbour, openQuestions: [{ text: 'Who pays?', label: '', about: '' }] })], people(9)).app()).left).toBe(0);
  });

  test('a website’s do not: they are facts the person settles on the Brief page', async () => {
    const b = emptySiteBrief();
    const held = { ...b, openQuestions: ['The address for Visit?', { text: 'Opening hours?', label: 'Hours?', about: 'page:visit' }] } as never;
    expect((await fake('SITE', [row(held)], people(40)).site()).left).toBe((await fake('SITE', [row(b)], people(40)).site()).left!);
  });
});

describe('GET messages: the label and what it is about', () => {
  const rows = [
    { id: 'm1', projectId: 'p1', role: 'STUDIO', text: 'Who should hear when an appointment changes?', dimension: 'notifications', suggestions: ['The patient'], label: 'Who hears about changes?', about: 'rec:appointment', createdAt: now },
    { id: 'm2', projectId: 'p1', role: 'PERSON', text: 'The patient', dimension: null, suggestions: null, label: null, about: null, createdAt: now },
    { id: 'm3', projectId: 'p1', role: 'STUDIO', text: 'Anything else?', dimension: 'purpose', suggestions: [], createdAt: now },   // a row from before the columns
  ];
  const projects = new ProjectsService({ project: { findFirst: async () => project('APP') }, message: { findMany: async () => rows } } as never, {} as never, {} as never, new InterviewRuns());

  test('every message carries both, null when it has none (a question from before them too)', async () => {
    const out = await projects.messages({ id: 'u1', role: 'ADMIN' } as never, 'leftapp');
    expect(out.map((m) => [m.id, m.label, m.about])).toEqual([['m1', 'Who hears about changes?', 'rec:appointment'], ['m2', null, null], ['m3', null, null]]);
  });

  test('the previews of a question are shown as it holds them, and what a pick that was applied left in their place is no previews', async () => {
    const set = [{ path: 'rules.-', value: { text: 'No double bookings', kind: 'validation' } }];
    const view = (effects: unknown) => projects.messageView({ ...rows[0], effects, createdAt: now } as never);
    expect(view([set]).effects).toEqual([set]);
    for (const left of [{ option: 0, applied: set }, { options: [0], applied: set }]) expect(view(left).effects).toBeNull();
    expect(view(null).effects).toBeNull();
  });

  test('a question is made with them, and without them (empty is null, not an empty string)', async () => {
    const made: unknown[] = [];
    const p = new ProjectsService({ message: { create: async (a: { data: unknown }) => { made.push(a.data); return {}; } }, project: { update: async () => ({}) } } as never, {} as never, {} as never, new InterviewRuns());
    await p.addMessage('p1', { role: 'STUDIO', text: 'Q?', dimension: 'rules', suggestions: [], label: 'Q?', about: 'page:today' });
    await p.addMessage('p1', { role: 'STUDIO', text: 'Q?', dimension: 'rules', suggestions: [], label: '', about: '' });
    await p.addMessage('p1', { role: 'PERSON', text: 'A' });
    expect(made.map((d) => [(d as { label: unknown }).label, (d as { about: unknown }).about])).toEqual([['Q?', 'page:today'], [null, null], [null, null]]);
  });
});

describe('GET brief: left (a website)', () => {
  test('a drafting site says how many are left, and null once approved', async () => {
    const b = emptySiteBrief();
    b.context.depth = 'thorough';
    expect((await fake('SITE', [row(b)], people(3)).site()).left).toBe(SITE_DEPTH_QUESTIONS.thorough[0] - 2);   // two answers
    expect((await fake('SITE', [row(b, { approvedAt: now })], people(3)).site()).left).toBeNull();
  });

  test('a topic Studio has asked about, and the person has answered, is not counted again: the site interview never goes back to one', async () => {
    const b = emptySiteBrief();
    b.context.depth = 'quick';   // its least (3) does not hide what is open
    const unasked = (await fake('SITE', [row(b)], talk('P', 'purpose', 'P', 'audience', 'P', 'pages', 'P')).site()).left!;
    expect(unasked).toBe(5);   // purpose (and its industry), audience and pages have had their question and their answer: the other five topics are left
    expect((await fake('SITE', [row(b)], people(4)).site()).left).toBe(8);   // asked of none (no dimensions on the messages): every topic is open
  });

  test('the question that is open counts: while it waits for its answer its topic is still to be asked', async () => {
    const b = emptySiteBrief();
    b.context.depth = 'quick';
    // purpose and audience answered, the question about pages is open (Studio spoke last)
    const open = (await fake('SITE', [row(b)], talk('P', 'purpose', 'P', 'audience', 'P', 'pages')).site()).left!;
    // …and once the person has answered it, the topic is done
    const answered = (await fake('SITE', [row(b)], talk('P', 'purpose', 'P', 'audience', 'P', 'pages', 'P')).site()).left!;
    expect(open).toBe(6);       // pages, content, voice, contact, look, motion: the Brief head says "About 6 more questions" with the first of them open
    expect(answered).toBe(5);   // one lower after the answer, as for an app
    // the opening question alone: nothing has been asked and answered yet
    expect((await fake('SITE', [row(b)], talk('P', 'purpose')).site()).left).toBe(8);
  });
});

/* ---------------- the project's approval: the latest version's ---------------- */
describe('a project’s briefApproved and status', () => {
  /** The project as the list and the page read it, from its briefs (newest last) and its plan jobs. */
  const viewOf = async (briefs: ReturnType<typeof row>[], jobs: unknown[]) => {
    const projects = new ProjectsService({ brief: { count: async () => briefs.filter((b) => b.approvedAt).length } } as never, { isRunning: () => false, reachable: async () => false, hasSnap: () => true, thumb: () => null } as never, {} as never, new InterviewRuns());
    return projects.view(project('APP') as never, { jobs: jobs as never, brief: briefs[briefs.length - 1] as never, costUsd: 0 });
  };
  const plan = (briefVersion: number) => ({ id: 'j1', number: 1, kind: 'SPEC', status: 'PASSED', briefVersion, approvedAt: null, prompt: null, startedAt: now, endedAt: now });

  test('the brief approved and planned: the plan waits for its approval', async () => {
    const v = await viewOf([row(BRIEFS.harbour, { approvedAt: now })], [plan(1)]);
    expect([v.status, v.briefApproved, v.briefReady]).toEqual(['SPEC_READY', true, true]);
  });

  test('the brief changed after its approval (version 2, as an answer read while it was approved made it): not approved, so the page offers to approve version 2', async () => {
    const v = await viewOf([row(BRIEFS.harbour, { approvedAt: now }), row(BRIEFS.harbour, { version: 2 })], [plan(1)]);
    expect([v.status, v.briefApproved, v.briefReady, v.briefVersion]).toEqual(['DRAFTING', false, true, 2]);
  });
});
