import { describe, expect, test } from 'bun:test';
import type { Target } from '../src/studio/shared';
import { resolveAll, resolvePiece, type Sources } from '../src/studio/target';
import { BRIEFS } from '../../web/src/lib/mock/studio/fixtures';
import { HARBOUR_SCREENS, harbourModel } from '../../web/src/lib/mock/studio/harbour';
import { SITES } from '../../web/src/lib/mock/studio/site/fixtures';

/** The resolver turns what the screen sent (`piece`, `bind`, `text`) into the piece of the brief or the plan it was: one case per row of the spec's table. */
const harbour = { ...BRIEFS.harbour, openQuestions: ['Do patients pay at the desk or online?', 'Which clinics open on Sundays?', 'Who may refund an invoice?'].map((text) => ({ text, label: '', about: 'page:today' })) };
const jobs = [{ id: 'j1', kind: 'BUILD', status: 'FAILED', phase: 'pages', error: 'Today did not pass', stop: { kind: 'unresolved', message: 'stuck' } }, { id: 'j2', kind: 'BUILD', status: 'PASSED', phase: 'done', error: null }];
const app = (plan = true, before: object[] = []): Sources => ({ kind: 'APP', slug: 'harbour', brief: harbour, model: { ...harbourModel(1), workflows: [...before, ...harbourModel(1).workflows], ...(plan ? { screens: HARBOUR_SCREENS } : {}) } as never, sitePlan: null, manifest: null, jobs });
const pick = (piece: string, extra: Partial<Target> = {}): Target => ({ surface: 'studio', piece, label: piece, ...extra });
const at = (src: Sources, piece: string, extra?: Partial<Target>) => resolvePiece(src, pick(piece, extra));

describe('an app', () => {
  test('node: the plan’s page by id, else the brief’s screen by its key; the record it shows with its fields', () => {
    const planned = at(app(), 'node:today')!;
    expect(planned).toMatchObject({ kind: 'page', exact: true, data: { id: 'today', path: '/today', kind: 'dashboard', entity: 'Appointment', record: { key: 'appointment' } } });
    expect((planned.data as { record: { fields: unknown[] } }).record.fields.length).toBeGreaterThan(2);
    expect(at(app(false), 'node:my-day')).toMatchObject({ kind: 'page', data: { id: 'my-day', title: 'My day', path: '/my-day', kind: 'list' } });
    expect(at(app(), 'node:nowhere')).toBeNull();
  });

  test('sec: a map section is the page and the part of its sketch, not exact; a Plan step is the workflow’s transition', () => {
    const part = at(app(), 'sec:today/s1')!;
    expect(part).toMatchObject({ kind: 'part', exact: false, data: { page: { id: 'today' }, part: { id: 's1', kind: 'nums' } } });
    expect(part.why).toContain('no separate piece');
    expect(at(app(), 'sec:today/step:cancel')).toMatchObject({ kind: 'part', exact: true, data: { page: { id: 'today' }, step: { action: 'cancel', workflow: 'appointmentFlow' } } });
    expect(at(app(), 'sec:today/act:s2:Mark as paid')).toMatchObject({ exact: false, data: { part: { id: 's2' }, action: 'Mark as paid' } });
    expect(at(app(), 'sec:today/s9')).toBeNull();
    expect(at(app(), 'sec:today/step:vanish')).toBeNull();
  });

  test('sec: two records share an action name (cancel): the step is the one of the page’s own record, whichever workflow comes first', () => {
    const invoiceFlow = { kind: 'stateMachine', name: 'invoiceFlow', subject: 'Invoice', transitions: [{ action: 'cancel', from: 'OPEN', to: 'VOID', roles: 'MANAGER' }] };
    const src = app(true, [invoiceFlow]);
    expect(at(src, 'sec:today/step:cancel')).toMatchObject({ exact: true, data: { step: { workflow: 'appointmentFlow' } } });
    expect(at(src, 'sec:invoices/step:cancel')).toMatchObject({ exact: true, data: { step: { workflow: 'invoiceFlow', to: 'VOID' } } });
    expect(at(src, 'sec:invoices/step:checkIn')).toBeNull();   // the page’s workflow has no such step: the other record’s is not offered
    expect(at(src, 'sec:clinics/step:cancel')).toMatchObject({ data: { step: { workflow: 'invoiceFlow' } } });   // a page with no workflow of its own: the first that has the action
  });

  test('rec: the brief’s record and its model entity', () => {
    expect(at(app(), 'rec:appointment')).toMatchObject({ kind: 'record', data: { key: 'appointment', entity: { model: 'Appointment' } } });
    expect(at(app(), 'rec:nothing')).toBeNull();
  });

  test('note: q-<i> is believed while its words are there; moved, it is found where it went; gone, it is not named (review focus 3)', () => {
    const q = (i: number, text: string) => at(app(), `note:q-${i}`, { text });
    expect(q(2, 'Who may refund an invoice?')).toMatchObject({ kind: 'question', data: { path: 'openQuestions.2', value: { text: 'Who may refund an invoice?' } } });
    expect(q(2, ' Which  clinics\nopen on Sundays? ')).toMatchObject({ data: { path: 'openQuestions.1' } });   // an earlier question went: the words are now at q-1
    expect(q(2, 'Who pays the courier?')).toBeNull();
    expect(at(app(), 'note:q-2')).toBeNull();   // no words, no belief
  });

  test('note: q-open, the question being asked: found in the brief by its words, else the pick’s own words are the question', () => {
    expect(at(app(), 'note:q-open', { text: 'Which clinics open on Sundays?' })).toMatchObject({ kind: 'question', exact: true, data: { path: 'openQuestions.1' } });
    const asking = at(app(), 'note:q-open', { text: 'Do we take card at the desk?' })!;
    expect(asking).toMatchObject({ kind: 'question', exact: false, data: { text: 'Do we take card at the desk?', asking: true }, why: 'This is the question Studio is asking now; it is not in the brief yet.' });
    expect(at(app(), 'note:q-open')).toBeNull();
    expect(at(app(), 'note:q-7', { text: 'Do we take card at the desk?' })).toBeNull();   // only the question being asked has no place in the list
  });

  test('note: q-open with only whitespace is a question with no words: not named', () => {
    for (const text of ['', ' ', ' \n\t ']) expect(at(app(), 'note:q-open', { text })).toBeNull();
  });

  test('node: a screens.json with no pages or no auth is not a plan: the brief’s screen stands in, and nothing throws', () => {
    const none = at(app(false), 'node:my-day');
    expect(none).toMatchObject({ kind: 'page', data: { id: 'my-day', title: 'My day', path: '/my-day' } });
    for (const screens of [{ ...HARBOUR_SCREENS, pages: undefined }, { ...HARBOUR_SCREENS, auth: undefined }, { ...HARBOUR_SCREENS, auth: {} }]) {
      const src = { ...app(), model: { ...app().model, screens } } as Sources;
      for (const id of ['my-day', 'today', 'nowhere']) expect(at(src, `node:${id}`)).toEqual(at(app(false), `node:${id}`));
    }
  });

  test('node: a null (or other non-object) entry among the plan’s pages is not a page: the others resolve as they did, and nothing throws', () => {
    const src = { ...app(), model: { ...app().model, screens: { ...HARBOUR_SCREENS, pages: [null, 7, 'x', ...HARBOUR_SCREENS.pages] } } } as Sources;
    expect(at(src, 'node:today')).toEqual(at(app(), 'node:today'));
    expect(at(src, 'node:nowhere')).toBeNull();
  });

  test('line: a bound sentence by its path and words; one with no bind is the part of the brief its id names', () => {
    expect(at(app(), 'line:rule-1', { bind: 'rules.1.text', text: 'Patients can move or cancel up to 24 hours before' })).toMatchObject({ kind: 'sentence', data: { path: 'rules.1.text' } });
    expect(at(app(), 'line:rule-0', { bind: 'rules.0.text', text: 'Patients can move or cancel up to 24' })).toMatchObject({ data: { path: 'rules.1.text' } });   // searched, and cut at 200 by the pick
    expect(at(app(), 'line:rule-0', { bind: 'rules.0.text', text: 'A rule nobody wrote' })).toBeNull();
    expect(at(app(), 'line:oneLiner', { bind: 'app.oneLiner' })).toMatchObject({ data: { path: 'app.oneLiner' } });   // not a position: believed
    expect(at(app(), 'line:look')).toMatchObject({ data: { path: 'design' } });
    expect(at(app(), 'line:roles')).toMatchObject({ data: { path: 'roles' } });
    expect(at(app(), 'line:role-physio')).toMatchObject({ data: { path: 'roles.2', value: { key: 'physio' } } });
    expect(at(app(), 'line:flow-appointment')).toMatchObject({ data: { path: 'lifecycles.0' } });
    expect(at(app(), 'line:screen-my-day')).toMatchObject({ data: { value: { key: 'myDay' } } });
    expect(at(app(), 'line:report-1', { text: 'Missed appointments report: missed over booked, by clinic.' })).toMatchObject({ data: { path: 'reports.1' } });
    expect(at(app(), 'line:notify-1', { text: 'When an appointment is missed, tell the patient, with open times that week.' })).toMatchObject({ data: { path: 'notifications.1' } });
    expect(at(app(), 'line:notify-1', { text: 'When a clinic closes, tell the manager.' })).toBeNull();
  });

  test('ref: a page, a person or a record by key; new: names nothing yet', () => {
    expect(at(app(), 'ref:page:today')).toMatchObject({ kind: 'mention', data: { id: 'today' } });
    expect(at(app(), 'ref:role:physio')).toMatchObject({ kind: 'mention', data: { path: 'roles.2' } });
    expect(at(app(), 'ref:rec:invoice')).toMatchObject({ kind: 'mention', data: { key: 'invoice' } });
    expect(at(app(), 'ref:new:page:reports')).toBeNull();
  });

  test('job: this project’s failed or stopped run with its stop.json; a passed one, or another’s, is not named', () => {
    expect(at(app(), 'job:j1')).toMatchObject({ kind: 'run', data: { kind: 'BUILD', phase: 'pages', error: 'Today did not pass', stop: { kind: 'unresolved' } } });
    expect(at(app(), 'job:j2')).toBeNull();
    expect(at(app(), 'job:other')).toBeNull();
  });

  test('a target inside the app is not a Studio piece (target-app.test.ts resolves it); the file has only what resolved', () => {
    expect(resolvePiece(app(), { surface: 'app', label: 'Cell', marks: ['pages/today/content/0'] })).toBeNull();
    expect(resolveAll(app(), pick('node:nowhere'))).toEqual({});
  });
});

describe('a website', () => {
  // a copy: what the resolver hands back is the brief's own page, and `toMatchObject` writes its matcher into what it is given, which would leave the shared fixture
  // holding one for every test file that runs after this (the interviewer's clone of it then fails)
  const marrow = SITES.find((s) => s.slug === 'marrowgrain')!, brief = structuredClone(marrow.brief), plan = structuredClone(marrow.plan);
  const site = (built = false, withPlan = true): Sources => ({ kind: 'SITE', slug: 'marrowgrain', brief, model: null, sitePlan: withPlan ? plan : null, manifest: null, jobs: built ? [{ id: 'b1', kind: 'BUILD', status: 'PASSED', phase: 'done', error: null }] : [] });

  test('node: the plan’s page by key, else the brief’s page', () => {
    expect(at(site(), 'node:coffees')).toMatchObject({ kind: 'page', data: { key: 'coffees', path: '/coffees', sections: [{ id: 'list' }, { id: 'roast' }] } });
    expect(at(site(false, false), 'node:coffees')).toMatchObject({ data: { key: 'coffees', purpose: expect.any(String) } });
    expect(at(site(), 'node:nowhere')).toBeNull();
  });

  test('sec: the plan’s section by id in that page, and its file once the site is built', () => {
    expect(at(site(), 'sec:wholesale/numbers')).toMatchObject({ kind: 'section', exact: true, data: { page: { key: 'wholesale' }, section: { id: 'numbers' } } });
    expect(at(site(), 'sec:wholesale/numbers')!.data).not.toHaveProperty('file');
    expect(at(site(true), 'sec:wholesale/numbers')!.data).toMatchObject({ file: 'src/sections/wholesale/numbers.tsx' });
    expect(at(site(), 'sec:wholesale/hero')).toBeNull();   // another page's section
  });

  test('rec: the form by key', () => {
    expect(at(site(), 'rec:wholesale')).toMatchObject({ kind: 'record', data: { key: 'wholesale' } });
    expect(at(site(), 'rec:nothing')).toBeNull();
  });
});
