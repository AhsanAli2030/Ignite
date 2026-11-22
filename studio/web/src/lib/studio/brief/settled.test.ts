import { describe, expect, test } from 'bun:test';
import { briefSchema, mapFromBrief, questionNotes, withDetails, type Brief, type MapData } from 'studio-shared';
import { BRIEFS } from '@/lib/mock/studio/fixtures';
import { settledOf } from './settled';

const harbour = BRIEFS.harbour;
const withBrief = (over: Partial<Brief>) => briefSchema.parse({ ...harbour, ...over });
/** The Brief view's map: the plan stage's pieces, and a note for each question the Brief holds open. */
const mapOf = (b: Brief): MapData => {
  const d = withDetails(mapFromBrief(b)), q = questionNotes(b, d);
  return { ...d, notes: q.notes, edges: [...d.edges, ...q.edges] };
};
const ids = (d: MapData) => [...d.nodes.map((n) => n.id), ...d.records.map((r) => `rec:${r.id}`)];

describe('settledOf: what the Brief says enough about to be planned', () => {
  test('a whole brief: every page, the gate and every record', () => {
    const d = mapOf(harbour);
    expect([...settledOf(harbour, d)].sort()).toEqual(ids(d).sort());
  });

  test('a page with no purpose, or with nobody the Brief has, is raw', () => {
    const b = withBrief({ screens: harbour.screens.map((s) => (s.key === 'clinics' ? { ...s, purpose: '' } : s.key === 'invoices' ? { ...s, roles: ['accountant'] } : s)) });
    const s = settledOf(b, mapOf(b));
    expect(s.has('clinics')).toBe(false);
    expect(s.has('invoices')).toBe(false);
    expect(s.has('today')).toBe(true);
  });

  test('a record with no detail is raw', () => {
    const b = withBrief({ records: harbour.records.map((r) => (r.key === 'clinic' ? { ...r, fields: [] } : r)) });
    const s = settledOf(b, mapOf(b));
    expect(s.has('rec:clinic')).toBe(false);
    expect(s.has('rec:invoice')).toBe(true);
  });

  test('a question the Brief holds open leaves what it is about raw: the page it hangs from, or the record it names (not the page by it)', () => {
    const b = withBrief({ openQuestions: [{ text: 'Who hears when it moves?', label: '', about: 'page:appointments' }, { text: 'Is a deposit refunded?', label: '', about: 'rec:invoice' }] });
    const s = settledOf(b, mapOf(b));
    expect(s.has('appointments')).toBe(false);
    expect(s.has('rec:invoice')).toBe(false);
    expect(s.has('invoices')).toBe(true);
    // the question being asked now is not one the Brief holds
    const d = mapOf(harbour), asked = questionNotes(harbour, d, { text: 'What should happen when one is missed?', about: 'page:today' });
    expect(settledOf(harbour, { ...d, notes: asked.notes }).has('today')).toBe(true);
  });

  test('the gate: planned when the Brief says how every staff role gets an account, or has a Sign in screen that says what happens there', () => {
    const none = withBrief({ screens: harbour.screens.filter((s) => s.key !== 'signIn') });
    expect(settledOf(none, mapOf(none)).has('sign-in')).toBe(false);
    const said = withBrief({ screens: none.screens, access: { ...harbour.access, signUp: [{ role: 'frontDesk', how: 'created' }, { role: 'physio', how: 'invite' }, { role: 'manager', how: 'created' }] } });
    expect(settledOf(said, mapOf(said)).has('sign-in')).toBe(true);
    const half = withBrief({ screens: none.screens, access: { ...harbour.access, signUp: [{ role: 'frontDesk', how: 'created' }] } });
    expect(settledOf(half, mapOf(half)).has('sign-in')).toBe(false);
    expect(settledOf(harbour, mapOf(harbour)).has('sign-in')).toBe(true);
  });
});
