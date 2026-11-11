import { describe, expect, test } from 'bun:test';
import { applyPatch, applySitePatch, briefSchema, emptyBrief, emptySiteBrief, siteBriefSchema, type Brief } from '../src';

/** `openQuestions` are objects (text, the map's label, what it is about) and a stored string still parses (item 6: no data migration). */
describe('openQuestions', () => {
  const asString = (...qs: unknown[]) => ({ ...emptyBrief(), openQuestions: qs }) as unknown as Brief;

  test('a stored string parses to an object with its text, and no label or ref', () => {
    expect(briefSchema.parse(asString('Who pays?')).openQuestions).toEqual([{ text: 'Who pays?', label: '', about: '' }]);
    expect(siteBriefSchema.parse({ ...emptySiteBrief(), openQuestions: ['Where is the shop?'] }).openQuestions).toEqual([{ text: 'Where is the shop?', label: '', about: '' }]);
  });

  test('an object keeps its label and its ref; what it leaves out is empty', () => {
    const q = { text: 'Who hears about changes?', label: 'Who hears?', about: 'rec:appointment' };
    expect(briefSchema.parse(asString(q)).openQuestions).toEqual([q]);
    expect(briefSchema.parse(asString({ text: 'When?', label: 'When?' })).openQuestions).toEqual([{ text: 'When?', label: 'When?', about: '' }]);
  });

  test('a fact of null is dropped, not refused (a model that fills every key); a fact string and the other keys stay', () => {
    const q = { text: 'Where is the shop?', label: 'The address?', about: 'page:visit' };
    expect(briefSchema.parse(asString({ ...q, fact: null })).openQuestions).toEqual([q]);
    expect('fact' in briefSchema.parse(asString({ ...q, fact: null })).openQuestions[0]).toBe(false);
    expect(siteBriefSchema.parse({ ...emptySiteBrief(), openQuestions: [{ ...q, fact: null }] }).openQuestions).toEqual([q]);
    expect(briefSchema.parse(asString({ ...q, fact: 'app.currency' })).openQuestions).toEqual([{ ...q, fact: 'app.currency' }]);
    expect(applyPatch(emptyBrief(), { path: 'openQuestions.-', value: { ...q, fact: null } }).openQuestions).toEqual([q]);
    expect(() => briefSchema.parse(asString({ ...q, fact: 7 }))).toThrow();
  });

  test('strings and objects mix in one list, in order', () => {
    expect(briefSchema.parse(asString('A?', { text: 'B?', about: 'page:today' }, 'C?')).openQuestions.map((q) => [q.text, q.about])).toEqual([['A?', ''], ['B?', 'page:today'], ['C?', '']]);
  });

  test('a question with no words is refused, as a rule with none is', () => {
    expect(() => briefSchema.parse(asString(''))).toThrow();
    expect(() => briefSchema.parse(asString({ text: '', label: 'x' }))).toThrow();
    expect(() => briefSchema.parse(asString({ label: 'x' }))).toThrow();
    expect(() => briefSchema.parse(asString(7))).toThrow();
  });

  test('parsing what was parsed changes nothing (the stored objects)', () => {
    const once = briefSchema.parse(asString('Who pays?', { text: 'When?', label: 'When?', about: 'role:frontDesk' }));
    expect(briefSchema.parse(once).openQuestions).toEqual(once.openQuestions);
  });

  test('patches: appending a string stores an object; an object’s text is set by its path; its label and ref too', () => {
    const one = applyPatch(emptyBrief(), { path: 'openQuestions.-', value: 'Who pays?' });
    expect(one.openQuestions).toEqual([{ text: 'Who pays?', label: '', about: '' }]);
    const two = applyPatch(one, { path: 'openQuestions.0.text', value: 'Who pays the deposit?' });
    expect(two.openQuestions[0].text).toBe('Who pays the deposit?');
    const three = applyPatch(two, { path: 'openQuestions.-', value: { text: 'When?', label: 'When does it start?', about: 'page:today' } });
    expect(three.openQuestions[1]).toEqual({ text: 'When?', label: 'When does it start?', about: 'page:today' });
    expect(applySitePatch(emptySiteBrief(), { path: 'openQuestions.-', value: { text: 'The address?', about: 'page:visit' } }).openQuestions).toEqual([{ text: 'The address?', label: '', about: 'page:visit' }]);
  });

  test('patches: a question is taken out by its words, whether the brief held it as a string or an object', () => {
    const held = asString('Who pays?', { text: 'When?', label: 'When?' });
    expect(applyPatch(held, { op: 'remove', path: 'openQuestions.1', match: 'When?' }).openQuestions.map((q) => q.text)).toEqual(['Who pays?']);
    expect(applyPatch(held, { op: 'remove', path: 'openQuestions.5', match: 'Who pays?' }).openQuestions.map((q) => q.text)).toEqual(['When?']);   // found where it is now
  });
});
