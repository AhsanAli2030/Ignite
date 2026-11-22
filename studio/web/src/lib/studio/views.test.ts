import { describe, expect, test } from 'bun:test';
import type { Project, ProjectStatus } from '@/lib/mock/studio/schemas';
import { askedView, composerMode, defaultView, homeHref, liveView, PLAN_GAP, readOnly, shown, statusWords, viewHref, viewLabel, viewLocks } from './views';

const project = (status: ProjectStatus, over: Partial<Project> = {}): Project => ({
  id: 'prj_harbour', slug: 'harbour', name: 'Harbour Clinics', oneLiner: null, status, kind: 'APP', coverage: 92, briefVersion: 1,
  lastBuild: null, preview: null, accent: '#1F7A6D', createdAt: '', updatedAt: '', briefReady: true, briefApproved: false, specApproved: false, ...over,
});
const live = { webUrl: 'http://localhost:4120', awake: true, logins: [] };

/** spec §11.4, one row per status: default view and what the composer does */
const ROWS: [ProjectStatus, Partial<Project>, ReturnType<typeof defaultView>, ReturnType<typeof composerMode>][] = [
  ['DRAFTING', {}, 'brief', 'answer'],
  ['READY', { briefApproved: true }, 'build', 'stop'],
  ['SPECCING', { briefApproved: true }, 'build', 'stop'],
  ['SPEC_READY', { briefApproved: true }, 'build', 'edit-plan'],
  ['SPEC_FAILED', { briefApproved: true }, 'build', 'fix'],
  ['BUILDING', { briefApproved: true, specApproved: true }, 'build', 'stop'],
  ['FAILED', { briefApproved: true, specApproved: true }, 'build', 'fix'],
  ['LIVE', { briefApproved: true, specApproved: true, preview: live }, 'app', 'change'],
  ['STOPPED', { briefApproved: true, specApproved: true, preview: { ...live, awake: false } }, 'app', 'wake'],
  ['ARCHIVED', { briefApproved: true, specApproved: true, preview: live }, 'app', 'none'],
];

describe('status → view and composer (spec §11.4)', () => {
  for (const [status, over, view, mode] of ROWS) {
    test(status, () => {
      const p = project(status, over);
      expect(defaultView(p)).toBe(view);
      expect(composerMode(p)).toBe(mode);
    });
  }
  test('ARCHIVED opens the last view the project reached', () => {
    expect(defaultView(project('ARCHIVED'))).toBe('brief');
    expect(defaultView(project('ARCHIVED', { briefApproved: true }))).toBe('build');
    expect(defaultView(project('ARCHIVED', { briefApproved: true, specApproved: true, lastBuild: { id: 'job1', number: 1, status: 'FAILED', startedAt: null, endedAt: null } }))).toBe('build');
  });
  test('a change in progress turns the composer into Stop', () => {
    expect(composerMode(project('LIVE', { preview: live, changing: true }))).toBe('stop');
  });
});

describe('view locks (spec §5.3, wording of the approved screens)', () => {
  test('drafting: nothing after the brief is open', () => {
    expect(viewLocks(project('DRAFTING', { briefReady: false }))).toEqual({ build: 'Approve the brief first', app: 'Nothing built yet' });
    expect(viewLocks(project('DRAFTING')).build).toBe('Approve the brief first');
  });
  test('approved, the build is open from the first moment: the plan is made there; the app waits', () => {
    for (const s of ['READY', 'SPECCING', 'SPEC_READY', 'SPEC_FAILED'] as const) {
      expect(viewLocks(project(s, { briefApproved: true }))).toEqual({ app: 'Nothing built yet' });
    }
  });
  test('an app that was built keeps its build open while its brief is changed again', () => {
    expect(viewLocks(project('DRAFTING', { specApproved: true, lastBuild: { id: 'job1', number: 1, status: 'PASSED', startedAt: null, endedAt: null }, preview: live }))).toEqual({});
  });
  test('building and failed: only the app waits', () => {
    for (const s of ['BUILDING', 'FAILED'] as const) expect(viewLocks(project(s, { briefApproved: true, specApproved: true }))).toEqual({ app: 'Nothing built yet' });
  });
  test('live: nothing is locked, and a failed rebuild keeps the app open', () => {
    expect(viewLocks(project('LIVE', { briefApproved: true, specApproved: true, preview: live }))).toEqual({});
    expect(viewLocks(project('FAILED', { briefApproved: true, specApproved: true, preview: live }))).toEqual({});
  });
});

describe('where the ember dot goes', () => {
  test('approved, planning and building are all on Build', () => {
    expect(liveView(project('READY'))).toBe('build');
    expect(liveView(project('SPECCING'))).toBe('build');
    expect(liveView(project('BUILDING'))).toBe('build');
  });
  test('live is quiet, until a change is being made', () => {
    expect(liveView(project('LIVE', { preview: live }))).toBeNull();
    expect(liveView(project('LIVE', { preview: live, changing: true }))).toBe('app');
    expect(liveView(project('DRAFTING'))).toBeNull();
    expect(liveView(project('SPEC_READY'))).toBeNull();
  });
});

describe('read-only', () => {
  test('the brief can be changed until a plan is being made, and again when a stage fails', () => {
    for (const s of ['DRAFTING', 'READY', 'SPEC_FAILED', 'FAILED'] as const) expect(readOnly(project(s))).toBe(false);
    for (const s of ['SPECCING', 'SPEC_READY', 'BUILDING', 'LIVE', 'STOPPED', 'ARCHIVED'] as const) expect(readOnly(project(s))).toBe(true);
  });
});

describe('words', () => {
  test('simple words, glyphs and tones per status (Kiln StatusBadge)', () => {
    expect(statusWords(project('DRAFTING'), 'simple')).toEqual({ label: 'Drafting', icon: 'note-pencil', tone: 'muted' });
    expect(statusWords(project('READY'), 'simple')).toEqual({ label: 'Building', icon: 'live', tone: 'heat' });
    expect(statusWords(project('SPECCING'), 'simple')).toEqual({ label: 'Building', icon: 'live', tone: 'heat' });
    expect(statusWords(project('SPEC_READY'), 'simple')).toEqual({ label: 'Ready to build', icon: 'list-checks', tone: 'muted' });
    expect(statusWords(project('SPEC_FAILED'), 'simple')).toEqual({ label: 'Needs a fix', icon: 'warning', tone: 'danger' });
    expect(statusWords(project('BUILDING'), 'simple')).toEqual({ label: 'Building', icon: 'live', tone: 'heat' });
    expect(statusWords(project('LIVE'), 'simple')).toEqual({ label: 'Live', icon: 'check-circle', tone: 'ok' });
    expect(statusWords(project('FAILED'), 'simple').label).toBe('Needs a fix');
  });
  test('a sleeping app is Live in Simple and Stopped in Technical', () => {
    expect(statusWords(project('STOPPED'), 'simple').label).toBe('Live');
    expect(statusWords(project('STOPPED'), 'technical')).toEqual({ label: 'Stopped', icon: 'check-circle', tone: 'muted' });
  });
  test('a website says Site for its fourth view, and says the same status words', () => {
    expect(viewLabel(project('LIVE'), 'app')).toBe('App');
    expect(viewLabel(project('LIVE', { kind: 'SITE' }), 'app')).toBe('Site');
    expect(viewLabel(project('LIVE', { kind: 'SITE' }), 'build')).toBe('Build');
    expect(statusWords(project('SPEC_READY', { kind: 'SITE' }), 'simple').label).toBe('Ready to build');
  });
});

describe('links', () => {
  test('viewHref', () => {
    expect(viewHref('harbour', 'build', { ask: 'x' })).toBe('/p/harbour?view=build&ask=x');
    expect(viewHref('harbour', 'build', { job: 'job_harbour_2' })).toBe('/p/harbour?view=build&job=job_harbour_2');
    expect(viewHref('harbour', 'brief')).toBe('/p/harbour?view=brief');
    expect(viewHref('harbour', 'build', { ask: 'Keep a patient’s emergency contact' })).toBe('/p/harbour?view=build&ask=Keep%20a%20patient%E2%80%99s%20emergency%20contact');
  });
  test('a link to the Plan view that was opens Build; anything else that is not a view opens nothing', () => {
    expect(askedView('plan')).toBe('build');
    for (const v of ['brief', 'build', 'app'] as const) expect(askedView(v)).toBe(v);
    expect(askedView('spec')).toBeNull();
    expect(askedView(null)).toBeNull();
  });
  test('Home opens a project on its default view', () => {
    expect(homeHref(project('DRAFTING'))).toBe('/p/harbour?view=brief');
    expect(homeHref(project('BUILDING', { briefApproved: true, specApproved: true }))).toBe('/p/harbour?view=build');
    expect(homeHref(project('LIVE', { preview: live }))).toBe('/p/harbour?view=app');
  });
});

describe('a status this Studio has never heard of (the API is newer)', () => {
  const unknown = project('PAUSED' as ProjectStatus, { briefApproved: true, specApproved: true, preview: live });
  test('it opens on the brief, sends nothing, is read-only, and is said plainly', () => {
    expect(defaultView(unknown)).toBe('brief');
    expect(composerMode(unknown)).toBe('none');
    expect(readOnly(unknown)).toBe(true);
    expect(liveView(unknown)).toBeNull();
    expect(statusWords(unknown, 'simple')).toEqual({ label: 'Status unknown', icon: 'question', tone: 'muted' });
    expect(homeHref(unknown)).toBe('/p/harbour?view=brief');
  });
});

describe('a plan that has passed: on its way to its build, or waiting for Approve (views.ts shown)', () => {
  const ended = '2026-11-23T10:00:00.000Z', at = (ms: number) => Date.parse(ended) + ms;
  const ready = project('SPEC_READY', { briefApproved: true, spec: { jobId: 'job1', number: 1, status: 'PASSED', approvedAt: null, editing: false, endedAt: ended } });
  test('inside the gap it reads and draws as being built: no approval, no Ready to build', () => {
    for (const ms of [0, 1000, PLAN_GAP - 1]) {
      const p = shown(ready, at(ms));
      expect(p.status).toBe('SPECCING');
      expect(statusWords(p, 'simple').label).toBe('Building');
      expect(composerMode(p)).toBe('stop');
      expect(liveView(p)).toBe('build');
    }
  });
  test('after it, the plan waits: Ready to build, and the composer asks for a change to the plan', () => {
    for (const ms of [PLAN_GAP, 60_000]) {
      const p = shown(ready, at(ms));
      expect(p.status).toBe('SPEC_READY');
      expect(statusWords(p, 'simple').label).toBe('Ready to build');
      expect(composerMode(p)).toBe('edit-plan');
    }
  });
  test('an end told by the jobs counts as the project’s own; with no end known the plan waits; other statuses are as they are', () => {
    const bare = { ...ready, spec: { ...ready.spec!, endedAt: undefined } };
    expect(shown(bare, at(1000), ended).status).toBe('SPECCING');
    expect(shown(bare, at(1000)).status).toBe('SPEC_READY');
    for (const s of ['SPECCING', 'BUILDING', 'LIVE', 'SPEC_FAILED'] as const) expect(shown(project(s, { spec: ready.spec }), at(0))).toEqual(project(s, { spec: ready.spec }));
  });
});
