import { describe, expect, test } from 'bun:test';
import { LOOK_REQUEST, briefSchema, demoKey, lookKey, type Brief } from 'studio-shared';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import type { Job } from '@/lib/mock/studio/schemas';
import { lookAgainOf, lookStateOf, prepStateOf } from './brief-prep';

/** What a card or a map may call "the look": made for the brief as it is, and not the one a LOOK job the person asked for is replacing. */
const base = briefSchema.parse({ app: { name: 'Harbour', oneLiner: 'Clinics' }, design: {}, demo: {} });
const made: Brief = briefSchema.parse({ ...base, look: { key: lookKey(base), theme: {}, design: {}, tokens: { colors: { primary: '#1F7A6D' } }, direction: { seed: {}, seedIds: {}, summary: 'Salt', source: { kind: 'new', text: '' } } } });
const job = (over: Partial<Job>) => ({ id: 'j', number: 1, kind: 'LOOK', status: 'RUNNING', prompt: null, ...over }) as Job;

describe('lookStateOf', () => {
  test('a look made for the brief as it is is ready, whatever plain look job is running beside it', () => {
    expect(lookStateOf(made).kind).toBe('ready');
    expect(lookStateOf(made, [job({})]).kind).toBe('ready');   // the demo rows being made again: the look is the brief's
  });

  test('a look the person asked for being made makes the one the brief has not ready: it is not the look the app will wear', () => {
    for (const status of ['QUEUED', 'RUNNING'] as const) {
      expect(lookStateOf(made, [job({ prompt: LOOK_REQUEST, status })]).kind, status).toBe('preparing');
      expect(lookAgainOf([job({ prompt: LOOK_REQUEST, status })])).toBe(true);
    }
  });

  test('once that run has ended, passed or failed, the brief\'s look is ready again (a passed run has put its look there)', () => {
    for (const status of ['PASSED', 'FAILED', 'CANCELLED'] as const) {
      expect(lookStateOf(made, [job({ prompt: LOOK_REQUEST, status })]).kind, status).toBe('ready');
      expect(lookAgainOf([job({ prompt: LOOK_REQUEST, status })])).toBe(false);
    }
  });

  test('no look, a look for an earlier brief, and a look being made for the first time', () => {
    expect(lookStateOf(base).kind).toBe('none');
    expect(lookStateOf({ ...made, look: { ...made.look!, key: 'earlier' } }).kind).toBe('stale');
    expect(lookStateOf(base, [job({})]).kind).toBe('preparing');
  });
});

describe('prepStateOf: what an app’s build starts from, as the approval card lists it', () => {
  const words = (b: Brief, jobs?: Job[]) => prepStateOf(b, jobs).map((x) => `${x.label}: ${x.words}${x.ready ? '' : ' (to come)'}`);
  /** Harbour (a skeleton that compiles) with its look made for it as it is, and demo rows made for it, the data check passed. */
  const ready = (over: { briefKey?: string; ok?: boolean } = {}): Brief => {
    const b = BRIEFS.harbour;
    return briefSchema.parse({
      ...b,
      look: { key: lookKey(b), theme: {}, design: {}, tokens: { colors: { primary: '#1F7A6D' } }, direction: { seed: {}, seedIds: {}, summary: 'Salt', source: { kind: 'new', text: '' } } },
      demo: { ...b.demo, seed: { key: 'seed', briefKey: over.briefKey ?? demoKey(b), catalog: {}, users: {}, rows: 36, people: 4, checked: { ok: over.ok ?? true, errors: 0, warnings: 0 } } },
    });
  };

  test('a skeleton compiles to its data model and workflows at once: they are ready before the look job ends', () => {
    expect(words(BRIEFS.harbour)).toEqual(['Data model: 4 tables', 'Workflows: 1 workflow', 'Look: Designed after you approve (to come)', 'Demo data: Made after you approve (to come)']);
  });

  test('while the look job runs, the look is being designed and the demo rows are being made (to come: never drawn as work under way)', () => {
    expect(words(BRIEFS.harbour, [job({})])).toEqual(['Data model: 4 tables', 'Workflows: 1 workflow', 'Look: Being designed (to come)', 'Demo data: Being made (to come)']);
  });

  test('once it has made them for the brief as it is, everything is ready, and the data model says it was checked', () => {
    expect(words(ready())).toEqual(['Data model: 4 tables · checked', 'Workflows: 1 workflow', 'Look: Ready', 'Demo data: 36 rows · 4 people']);
    expect(prepStateOf(ready()).every((x) => x.ready)).toBe(true);
    expect(words(ready({ ok: false }))[0]).toBe('Data model: 4 tables');   // a check that found problems claims nothing (the build mends the data model)
  });

  test('demo rows made for an earlier version of the brief are not its rows, and their check is not this data model’s', () => {
    expect(words(ready({ briefKey: 'earlier' }))).toEqual(['Data model: 4 tables', 'Workflows: 1 workflow', 'Look: Ready', 'Demo data: Made after you approve (to come)']);
  });

  test('a brief with no skeleton has its data model and workflows designed after Approve', () => {
    expect(words(base)).toEqual(['Data model: Designed after you approve (to come)', 'Workflows: Designed after you approve (to come)', 'Look: Designed after you approve (to come)', 'Demo data: Made after you approve (to come)']);
  });
});
