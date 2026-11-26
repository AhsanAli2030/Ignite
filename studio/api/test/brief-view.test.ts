import { describe, expect, test } from 'bun:test';
import { AssetsService } from '../src/studio/assets.service';
import { InterviewRuns } from '../src/studio/interview-runs';
import { ProjectsService } from '../src/studio/projects.service';
import { SiteService } from '../src/studio/site/site.service';
import { SITE_DEPTH_QUESTIONS, batchQuestionSchema, emptyBrief, emptySiteBrief } from '../src/studio/shared';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';

/**
 * The brief view's `left`: the questions a website's interview has left (studio-shared `questionsLeft`), measured against the answers the
 * person has given: their messages less the first, which is the one-liner. null once the version is approved. An app's is always null:
 * its interview reads the description and asks at most one round. Plain inputs: a hand-made prisma whose message count is a number.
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
  test('null, drafting or approved, ready or not: an app’s interview asks at most one round, and its conversation is not read for a count', async () => {
    const thorough = { ...emptyBrief(), context: { ...emptyBrief().context, depth: 'thorough' as const } };
    for (const briefs of [[row(thorough)], [row(BRIEFS.harbour)], [row(BRIEFS.harbour, { approvedAt: now })], [row(BRIEFS.harbour, { approvedAt: now }), row(emptyBrief(), { version: 2 })]]) {
      const f = fake('APP', briefs, people(4));
      expect((await f.app()).left).toBeNull();
      expect(f.asked).toEqual([]);
    }
  });
});

describe('GET brief: an app’s open questions wait in its brief, a website’s are not counted (item 6)', () => {
  test('an app’s left is null with questions open or none', async () => {
    const b = { ...emptyBrief(), openQuestions: ['Who pays?', { text: 'Who hears about changes?', label: 'Who hears?', about: 'rec:appointment' }] } as never;
    expect((await fake('APP', [row(b)], people(40)).app()).left).toBeNull();
    expect((await fake('APP', [row({ ...BRIEFS.harbour, openQuestions: [{ text: 'Who pays?', label: '', about: '' }] })], people(9)).app()).left).toBeNull();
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

/** An app interview's round, as its message keeps it: one question, Studio's pick its second answer. */
const ROUND = { kind: 'questions', batch: 1, recap: 'Six clinics.', questions: [{ id: 'cancel', header: 'Cancellations', question: 'What happens when a patient cancels late?', lead: '', dimension: 'rules', about: '', control: { kind: 'choice' }, suggestions: [{ label: 'Charge a fee', detail: '' }, { label: 'Ask them to rebook', detail: '' }], pick: 1 }] };
const DONE = { kind: 'done', summary: 'Bookings for six clinics.', decided: ['Staff are invited by the owner'], ready: true };

describe('GET messages: an app interview’s form', () => {
  const at = (i: number, role: string, form: unknown) => ({ id: `m${i}`, projectId: 'p1', role, text: 'words', dimension: null, suggestions: [], label: null, about: null, form, createdAt: now });
  const projects = new ProjectsService({} as never, {} as never, {} as never, new InterviewRuns());

  test('a message carries its form as it reads: null without one, and null for one that does not read (an older interview’s)', () => {
    expect(projects.messageView(at(1, 'STUDIO', null) as never).form).toBeNull();
    expect(projects.messageView(at(1, 'STUDIO', ROUND) as never).form).toEqual(ROUND);
    expect(projects.messageView(at(2, 'STUDIO', DONE) as never).form).toEqual(DONE);
    const before = { kind: 'questions', batch: 1, intro: 'A few things only you can decide.', recap: '', questions: [{ id: 'pay', header: 'Payments', question: 'How?', dimension: 'rules', options: [{ label: 'Card' }, { label: 'Cash' }] }] };
    expect(projects.messageView(at(3, 'STUDIO', before) as never).form).toBeNull();
  });

  test('the answers are kept to what the card could send: the round’s questions, its answers’ labels, one pick of a single choice, a number only on a number', async () => {
    const made: { text: string; form: unknown }[] = [];
    const p = new ProjectsService({ message: { create: async (a: { data: { text: string; form: unknown } }) => { made.push(a.data); return a.data; } }, project: { update: async () => ({}) } } as never, {} as never, {} as never, new InterviewRuns());
    const multi = { ...ROUND.questions[0], id: 'alerts', header: 'Alerts', question: 'Who hears about a cancellation?', control: { kind: 'multi', on: [0] }, suggestions: [{ label: 'The patient', detail: '' }, { label: 'The physio', detail: '' }], pick: null };
    const questions = [batchQuestionSchema.parse(ROUND.questions[0]), batchQuestionSchema.parse(multi)];
    await p.addAnswers('p1', {
      questionsId: 'm1',
      answers: [
        { id: 'cancel', selected: ['Charge a fee', 'Ask them to rebook', 'A stale label'], value: 3, other: '  ' },
        { id: 'alerts', selected: ['The physio', 'The physio'], other: ' Text them ' },
        { id: 'nowhere', selected: ['x'], other: '' },
      ],
      note: '  Keep it simple ',
    }, questions);
    expect(made[0].form).toEqual({ kind: 'answers', batch: 1, questionsId: 'm1', answers: [{ id: 'cancel', selected: ['Charge a fee'], other: '' }, { id: 'alerts', selected: ['The physio'], other: 'Text them' }], note: 'Keep it simple' });
    expect(made[0].text).toBe('Cancellations: Charge a fee\nAlerts: The physio; Text them\nAlso: Keep it simple');
    // a follow-up round's answers carry its batch, and their words say it is one
    await p.addAnswers('p1', { questionsId: 'm3', answers: [], note: '' }, questions, 2);
    expect(made[1].form).toMatchObject({ kind: 'answers', batch: 2, questionsId: 'm3' });
    expect(made[1].text.split('\n')[0]).toBe('Follow-up:');
  });

  test('an answer that names nothing on the card is blank, Studio’s pick; a multi with nothing ticked is the person’s own “None”', async () => {
    const made: { form: { answers: unknown[] } }[] = [];
    const p = new ProjectsService({ message: { create: async (a: { data: { form: { answers: unknown[] } } }) => { made.push(a.data); return a.data; } }, project: { update: async () => ({}) } } as never, {} as never, {} as never, new InterviewRuns());
    const multi = { ...ROUND.questions[0], id: 'alerts', header: 'Alerts', control: { kind: 'multi', on: [0] }, suggestions: [{ label: 'The patient', detail: '' }, { label: 'The physio', detail: '' }], pick: null };
    const questions = [batchQuestionSchema.parse(ROUND.questions[0]), batchQuestionSchema.parse(multi)];
    await p.addAnswers('p1', { questionsId: 'm1', answers: [{ id: 'cancel', selected: ['A stale label'], other: '' }, { id: 'alerts', selected: [], other: '' }], note: '' }, questions);
    expect(made[0].form.answers).toEqual([{ id: 'alerts', selected: [], other: '' }]);
    await p.addAnswers('p1', { questionsId: 'm1', answers: [{ id: 'alerts', selected: ['Gone'], other: '' }], note: '' }, questions);
    expect(made[1].form.answers).toEqual([]);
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
  /** The project as the list and the page read it, from its briefs (newest last), its plan jobs and its messages (`said`: role and form). */
  const viewOf = async (briefs: ReturnType<typeof row>[], jobs: unknown[], said: { role: string; form?: unknown }[] = [{ role: 'PERSON' }, { role: 'STUDIO', form: DONE }], runs = new InterviewRuns(), kind: 'APP' | 'SITE' = 'APP') => {
    const asked: unknown[] = [];
    const prisma = { brief: { count: async () => briefs.filter((b) => b.approvedAt).length }, message: { findMany: async (q: unknown) => { asked.push(q); return said.map((m, i) => ({ id: `m${i}`, form: null, ...m })); } } };
    const projects = new ProjectsService(prisma as never, { isRunning: () => false, reachable: async () => false, hasSnap: () => true, thumb: () => null } as never, {} as never, runs);
    const v = await projects.view(project(kind) as never, { jobs: jobs as never, brief: briefs[briefs.length - 1] as never, costUsd: 0 });
    return Object.assign(v, { asked, projects });
  };
  const plan = (briefVersion: number) => ({ id: 'j1', number: 1, kind: 'SPEC', status: 'PASSED', briefVersion, approvedAt: null, prompt: null, startedAt: now, endedAt: now });

  test('the brief approved and planned: the plan waits for its approval; the interview is over, and its conversation is not read for it', async () => {
    const v = await viewOf([row(BRIEFS.harbour, { approvedAt: now })], [plan(1)]);
    expect([v.status, v.briefApproved, v.briefReady, v.interview]).toEqual(['SPEC_READY', true, true, 'done']);
    expect(v.asked).toEqual([]);
  });

  test('the brief changed after its approval (version 2, as an answer read while it was approved made it): not approved, so the page offers to approve version 2', async () => {
    const v = await viewOf([row(BRIEFS.harbour, { approvedAt: now }), row(BRIEFS.harbour, { version: 2 })], [plan(1)]);
    expect([v.status, v.briefApproved, v.briefReady, v.briefVersion, v.interview]).toEqual(['DRAFTING', false, true, 2, 'done']);
    expect(v.asked).toEqual([{ where: { projectId: 'p1' }, orderBy: { createdAt: 'asc' }, select: { id: true, role: true, form: true } }]);   // one read of the forms
  });

  test('an app’s brief opens once its interview is done, or is an older one: never while its round waits, while Studio reads, or after a read stalled', async () => {
    const ready = [row(BRIEFS.harbour)];
    const at = async (said: { role: string; form?: unknown }[], runs?: InterviewRuns) => {
      const v = await viewOf(ready, [], said, runs);
      return [v.interview, v.briefReady, v.thinking];
    };
    expect(await at([{ role: 'PERSON' }, { role: 'STUDIO', form: DONE }])).toEqual(['done', true, false]);
    expect(await at([{ role: 'PERSON' }, { role: 'STUDIO' }, { role: 'PERSON' }])).toEqual(['legacy', true, false]);   // an older interview, one question a turn
    expect(await at([{ role: 'PERSON' }, { role: 'STUDIO', form: ROUND }])).toEqual(['asking', false, false]);
    expect(await at([{ role: 'PERSON' }])).toEqual(['stalled', false, false]);
    const reading = new InterviewRuns();
    reading.begin('p1', 'opening');
    expect(await at([{ role: 'PERSON' }], reading)).toEqual(['reading', false, true]);
    const answering = new InterviewRuns();
    answering.begin('p1', 'answers');
    expect(await at([{ role: 'PERSON' }, { role: 'STUDIO', form: ROUND }, { role: 'PERSON', form: { kind: 'answers', batch: 1, questionsId: 'm1', answers: [], note: '' } }], answering)).toEqual(['working', false, true]);
    const changing = new InterviewRuns();
    changing.begin('p1', 'edit');   // a change is read quietly: Studio is not thinking
    expect(await at([{ role: 'PERSON' }, { role: 'STUDIO', form: DONE }], changing)).toEqual(['done', true, false]);
    // a brief that can't be approved stays closed, whatever the interview says
    expect((await viewOf([row(emptyBrief())], [])).briefReady).toBe(false);
  });

  test('why a read stopped is on the project while its interview is stalled (or is an older one a read could not finish), and only then', async () => {
    const stalled = await viewOf([row(emptyBrief())], [], [{ role: 'PERSON' }]);
    expect(stalled.interviewError).toBeNull();   // none kept: after a restart a stalled interview says no reason
    stalled.projects.interviewErrors.set('p1', 'Studio took too long writing the brief. Try again.');
    const again = await stalled.projects.view(project('APP') as never, { jobs: [], brief: row(emptyBrief()) as never, costUsd: 0 });
    expect([again.interview, again.interviewError]).toEqual(['stalled', 'Studio took too long writing the brief. Try again.']);
    const done = await viewOf([row(BRIEFS.harbour)], []);
    done.projects.interviewErrors.set('p1', 'An old failure');
    expect((await done.projects.view(project('APP') as never, { jobs: [], brief: row(BRIEFS.harbour) as never, costUsd: 0 })).interviewError).toBeNull();
  });

  test('a website from the interview has its interview read like an app’s (stalled, then done) and opens its brief once the site can be built; one read from its address has none', async () => {
    const marrow = SITES.find((f) => f.slug === 'marrowgrain')!.brief;
    expect((await viewOf([row(marrow)], [], [{ role: 'PERSON' }], new InterviewRuns(), 'SITE')).interview).toBe('stalled');
    const done = await viewOf([row(marrow)], [], undefined, new InterviewRuns(), 'SITE');
    expect([done.interview, done.briefReady]).toEqual(['done', true]);
    expect(done.asked).toHaveLength(1);   // its messages are read for the state
    const thin = await viewOf([row(emptySiteBrief())], [], undefined, new InterviewRuns(), 'SITE');
    expect([thin.interview, thin.briefReady]).toEqual(['done', false]);   // a site that can't be built yet stays closed, whatever the interview says
    const fromUrl = await viewOf([row({ ...emptySiteBrief(), source: { url: 'https://bakery.test', request: '' } })], [], undefined, new InterviewRuns(), 'SITE');
    expect([fromUrl.interview, fromUrl.interviewError]).toEqual([null, null]);
    expect(fromUrl.asked).toEqual([]);
  });
});
