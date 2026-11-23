import { describe, expect, test } from 'bun:test';
import { LOOK_REQUEST, briefSchema, lookKey, type Brief } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';
import { lookAgainOf, lookStateOf } from './brief-prep';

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
