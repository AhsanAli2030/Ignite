import { describe, expect, test } from 'bun:test';
import { briefSchema, emptyBrief, type Brief } from '../src/brief';
import { PatchConflict, PatchInvalid, applyPatch, cleanAsk, itemText, keepDepth, parseBriefPatches, patchOfEvent, readJsonField, refusal, walkPatch, type BriefPatch } from '../src/patch';
import { emptySiteBrief } from '../src/site/brief';
import { applySitePatch } from '../src/site/patch';

const rule = (text: string) => ({ text, kind: 'validation' as const });
const withRules = (...texts: string[]): Brief => ({ ...emptyBrief(), rules: texts.map(rule) });
const texts = (b: Brief) => b.rules.map((r) => r.text);
const remove = (path: string, match?: string): BriefPatch => ({ op: 'remove', path, ...(match === undefined ? {} : { match }) });

describe('a tool field that holds a value as JSON text', () => {
  test('text is read as JSON, and the value itself is that value', () => {
    const r = { text: 'No double bookings', kind: 'validation' };
    expect(readJsonField(JSON.stringify(r))).toEqual(r);
    expect(readJsonField(r)).toEqual(r);
    expect(readJsonField(JSON.stringify([r]))).toEqual([r]);
    expect(readJsonField([r])).toEqual([r]);
    expect(readJsonField('"calm"')).toBe('calm');
    expect(readJsonField(7)).toBe(7);
  });
  test('a bare word where a JSON string was asked for is that word; text that starts as JSON and is not, or none, throws', () => {
    expect(readJsonField('office')).toBe('office');
    expect(readJsonField(' Front desks and physios ')).toBe('Front desks and physios');
    for (const broken of ['{calm', '["office"', '"office', '', '  ']) expect(() => readJsonField(broken), broken).toThrow();
  });
});

describe('set and append are unchanged', () => {
  test('a path sets a field, a numeric segment indexes a list, "-" appends', () => {
    let b = applyPatch(emptyBrief(), { path: 'app.name', value: 'Harbour' });
    expect(b.app.name).toBe('Harbour');
    b = applyPatch(b, { path: 'rules.-', value: rule('A') });
    b = applyPatch(b, { op: 'set', path: 'rules.-', value: rule('B') });
    b = applyPatch(b, { path: 'rules.0.text', value: 'A!' });
    expect(texts(b)).toEqual(['A!', 'B']);
  });
  test('the brief it was given is not changed', () => {
    const before = withRules('A');
    applyPatch(before, { path: 'rules.-', value: rule('B') });
    expect(texts(before)).toEqual(['A']);
  });
  test('a result that is not a Brief is refused, as before', () => {
    expect(() => applyPatch(emptyBrief(), { path: 'rules.-', value: { text: '' } })).toThrow();
  });
  test('a path that climbs into the prototype is refused', () => {
    expect(() => applyPatch(emptyBrief(), { path: '__proto__.polluted', value: 1 })).toThrow();
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });
});

describe('remove', () => {
  test('at the index, with or without the words', () => {
    expect(texts(applyPatch(withRules('A', 'B', 'C'), remove('rules.1')))).toEqual(['A', 'C']);
    expect(texts(applyPatch(withRules('A', 'B', 'C'), remove('rules.1', 'B')))).toEqual(['A', 'C']);
  });
  test('after a shift (an item was inserted before it) the words find it', () => {
    expect(texts(applyPatch(withRules('Inserted', 'A', 'B', 'C'), remove('rules.2', 'C')))).toEqual(['Inserted', 'A', 'B']);
    expect(texts(applyPatch(withRules('B', 'C'), remove('rules.2', 'C')))).toEqual(['B']);   // moved up: the index is past the end
  });
  test('two identical items: the one at the index goes first', () => {
    const b = withRules('Same', 'Other', 'Same');
    expect(applyPatch(b, remove('rules.2', 'Same')).rules.map((r) => r.text)).toEqual(['Same', 'Other']);
    expect(applyPatch(b, remove('rules.0', 'Same')).rules.map((r) => r.text)).toEqual(['Other', 'Same']);
    expect(applyPatch(b, remove('rules.1', 'Same')).rules.map((r) => r.text)).toEqual(['Other', 'Same']);   // not at 1: the first with those words
  });
  test('the words are not in the list: PatchConflict, and nothing changes', () => {
    const b = withRules('A', 'B');
    expect(() => applyPatch(b, remove('rules.0', 'Rewritten'))).toThrow(PatchConflict);
    expect(() => applyPatch(b, remove('rules.9', 'A!'))).toThrow(PatchConflict);
    expect(texts(b)).toEqual(['A', 'B']);
  });
  // the real interviewer writes `{ op: 'remove', path: 'openQuestions', match }`, the list itself and the words: it used to take the whole list out
  test('a path that names the list with the words takes out that item, not the list', () => {
    expect(texts(applyPatch(withRules('A', 'B', 'C'), remove('rules', 'B')))).toEqual(['A', 'C']);
    const b = { ...emptyBrief(), openQuestions: [{ text: 'Who pays?', label: 'Who pays?', about: '' }, { text: 'Who hears?', label: '', about: 'role:owner' }] };
    expect(applyPatch(b, remove('openQuestions', 'Who pays?')).openQuestions).toEqual([{ text: 'Who hears?', label: '', about: 'role:owner' }]);
    expect(applyPatch(b, remove('openQuestions', 'Who hears?')).openQuestions.map((q) => q.text)).toEqual(['Who pays?']);
  });
  test('a path that names the list with words it does not hold is a PatchConflict, and the list stays', () => {
    const b = withRules('A', 'B');
    expect(() => applyPatch(b, remove('rules', 'C'))).toThrow(PatchConflict);
    expect(texts(b)).toEqual(['A', 'B']);
  });
  test('a path that names the list with no words still takes the list out (a key)', () => {
    expect(texts(applyPatch(withRules('A', 'B'), remove('rules')))).toEqual([]);
  });
  test('empty words are refused (PatchInvalid), by the list path and by the index: they would find the first item with no words of its own', () => {
    const roles = { ...emptyBrief(), roles: [{ key: 'owner', label: 'Owner', description: '', staff: true }] } as Brief;
    for (const match of ['', '   ']) {
      expect(() => applyPatch(roles, remove('roles', match))).toThrow(PatchInvalid);
      expect(() => applyPatch(roles, remove('roles.0', match))).toThrow(PatchInvalid);
      expect(() => applyPatch(withRules('A'), remove('rules', match))).toThrow(PatchInvalid);
    }
    expect(roles.roles).toHaveLength(1);
    expect(() => parseBriefPatches([{ op: 'remove', path: 'rules', match: '' }])).toThrow(PatchInvalid);
    expect(() => parseBriefPatches([{ op: 'remove', path: 'rules', match: '  ' }])).toThrow(PatchInvalid);
    expect(parseBriefPatches([{ op: 'remove', path: 'rules.1' }])).toEqual([{ op: 'remove', path: 'rules.1' }]);   // no match at all is the index, as before
  });
  test('without the words, an index with nothing at it is a PatchConflict', () => {
    expect(() => applyPatch(withRules('A'), remove('rules.4'))).toThrow(PatchConflict);
    expect(() => applyPatch(withRules('A'), remove('rules.-'))).toThrow(PatchConflict);
  });
  test('a list that is not there is a PatchConflict, and walking to it does not make it', () => {
    expect(() => applyPatch(emptyBrief(), remove('nothing.0', 'x'))).toThrow(PatchConflict);
  });
  test('a path through a null node is a PatchConflict too, not a TypeError', () => {
    const nulled = (patch: (b: Record<string, any>) => void) => { const b = structuredClone(emptyBrief()) as Record<string, any>; patch(b); return b as Brief; };
    const nullPalette = nulled((b) => { b.design.palette = null; });
    expect(() => walkPatch(nullPalette, remove('design.palette.accent'))).toThrow(PatchConflict);
    expect(() => walkPatch(nullPalette, remove('design.palette.accent', 'x'))).toThrow(PatchConflict);
    const nullItem = nulled((b) => { b.rules = [null]; });
    expect(() => walkPatch(nullItem, remove('rules.0.text'))).toThrow(PatchConflict);
    expect(() => walkPatch(nullItem, remove('rules.0.text.deeper'))).toThrow(PatchConflict);
    expect(() => walkPatch(nulled((b) => { b.design = null; }), remove('design.palette.accent'))).toThrow(PatchConflict);
    // through a node that is not there at all, as before
    expect(() => walkPatch(emptyBrief(), remove('nothing.here.at.all'))).toThrow(PatchConflict);
  });
  test('a set through a null node makes the node, as through a missing one', () => {
    const b = structuredClone(emptyBrief()) as Record<string, any>;
    b.design.palette = null;
    expect((walkPatch(b as Brief, { path: 'design.palette.accent', value: '#fff' }) as Record<string, any>).design.palette).toEqual({ accent: '#fff' });
  });
  test('an item that is a string, and one that is a notification, are read by their words', () => {
    const b = { ...emptyBrief(), openQuestions: ['Who pays?', 'When?'], notifications: [{ when: 'A visit is booked', to: 'the patient' }] };
    expect(applyPatch(b, remove('openQuestions.1', 'Who pays?')).openQuestions).toEqual([{ text: 'When?', label: '', about: '' }]);   // a stored string reads as an object, and is found by its words
    expect(applyPatch(b, remove('notifications.3', 'A visit is booked')).notifications).toEqual([]);
  });
  test('an object path deletes the key', () => {
    const b = applyPatch(applyPatch(emptyBrief(), { path: 'design.direction', value: 'Calm' }), remove('design.direction'));
    expect(b.design.direction).toBe('');   // the schema's default comes back
  });
  test('a key every object has is not a key of the brief: PatchConflict, not a silent no-op', () => {
    expect(() => applyPatch(emptyBrief(), remove('design.toString'))).toThrow(PatchConflict);
    expect(() => applyPatch(emptyBrief(), remove('design.hasOwnProperty'))).toThrow(PatchConflict);
    expect(() => applySitePatch(emptySiteBrief(), remove('site.valueOf'))).toThrow(PatchConflict);
  });
  test('removing what the Brief requires is refused by the schema, not hidden', () => {
    expect(() => applyPatch(emptyBrief(), remove('app'))).toThrow();
  });
  test('patches compose in order: a removal after an append', () => {
    const patches: BriefPatch[] = [{ path: 'rules.-', value: rule('C') }, remove('rules.0', 'A')];
    expect(texts(patches.reduce(applyPatch, withRules('A', 'B')))).toEqual(['B', 'C']);
  });
});

describe('itemText', () => {
  test('a string, a rule, a notification, and nothing', () => {
    expect(itemText('Who pays?')).toBe('Who pays?');
    expect(itemText(rule('A'))).toBe('A');
    expect(itemText({ when: 'It rains', to: 'x' })).toBe('It rains');
    expect(itemText({})).toBe('');
    expect(itemText(undefined)).toBe('');
    expect(itemText(null)).toBe('');
  });
});

describe('the website brief goes through the same walker', () => {
  const site = () => ({ ...emptySiteBrief(), openQuestions: ['Who pays?', 'When?', 'Where?'] });
  test('set, append, remove after a shift, a conflict and a key all behave as for the app', () => {
    expect(applySitePatch(emptySiteBrief(), { path: 'site.name', value: 'Marrow' }).site.name).toBe('Marrow');
    expect(applySitePatch(site(), { path: 'openQuestions.-', value: 'How?' }).openQuestions).toHaveLength(4);
    expect(applySitePatch(site(), remove('openQuestions.5', 'When?')).openQuestions.map((q) => q.text)).toEqual(['Who pays?', 'Where?']);
    expect(() => applySitePatch(site(), remove('openQuestions.0', 'Gone'))).toThrow(PatchConflict);
    expect(() => applySitePatch(emptySiteBrief(), { path: '__proto__.polluted', value: 1 })).toThrow();
  });
});

describe('parseBriefPatches', () => {
  test('set (with or without op) and remove (with or without match) keep what they say', () => {
    expect(parseBriefPatches([
      { path: 'a', value: 1 },
      { op: 'set', path: 'b', value: null },
      { op: 'remove', path: 'rules.1', match: 'Words' },
      { op: 'remove', path: 'design.direction' },
    ])).toEqual([
      { path: 'a', value: 1 },
      { path: 'b', value: null },
      { op: 'remove', path: 'rules.1', match: 'Words' },
      { op: 'remove', path: 'design.direction' },
    ]);
  });
  test('each way a patch can be wrong has a sentence that fits it', () => {
    const why = (x: unknown) => { try { parseBriefPatches(x); } catch (e) { expect(e).toBeInstanceOf(PatchInvalid); return (e as Error).message; } return 'accepted'; };
    expect(why('rules')).toBe('Patches are a list');
    expect(why([null])).toBe('Each patch needs a path');
    expect(why([{ op: 'remove' }])).toBe('Each patch needs a path');    // a removal has no value to ask for
    expect(why([{ path: '' , value: 1 }])).toBe('Each patch needs a path');
    expect(why([{ path: 'a' }])).toBe('Each patch that sets needs a path and a value');
    expect(why([{ op: 'set', path: 'a' }])).toBe('Each patch that sets needs a path and a value');
    expect(why([{ op: 'move', path: 'a', value: 1 }])).toBe('A patch is a set or a remove');
    expect(why([{ op: 'remove', path: 'a', match: 4 }])).toBe('A removal’s match is the words of what it removes');
  });
});

describe('refusal', () => {
  test('a schema that refuses the change says where and why, in the API’s one sentence', () => {
    let why = '';
    try { applyPatch(emptyBrief(), { path: 'rules.-', value: { text: '' } }); } catch (e) { why = refusal(e); }
    expect(why).toMatch(/^That change doesn’t fit the brief — rules\.0\.text: /);
  });
  test('at most three problems, and a plain error’s own words, cut', () => {
    let many = '';
    try { briefSchema.parse({}); } catch (e) { many = refusal(e); }
    expect(many.split('; ')).toHaveLength(3);
    expect(refusal(new Error('x'.repeat(1000))).length).toBeLessThan(400);
    expect(refusal('not an error')).toBe('That change doesn’t fit the brief');
  });
});

describe('patchOfEvent', () => {
  test('a set event is its path and value (null and false are values), a removal its path and words', () => {
    expect(patchOfEvent({ path: 'rules.-', value: rule('A') })).toEqual({ path: 'rules.-', value: rule('A') });
    expect(patchOfEvent({ path: 'x', value: null })).toEqual({ path: 'x', value: null });
    expect(patchOfEvent({ op: 'set', path: 'x', value: false })).toEqual({ path: 'x', value: false });
    expect(patchOfEvent({ op: 'remove', path: 'rules.1', match: 'B' })).toEqual({ op: 'remove', path: 'rules.1', match: 'B' });
    expect(patchOfEvent({ op: 'remove', path: 'rules.1' })).toEqual({ op: 'remove', path: 'rules.1' });
  });
  test('a match that is not words is dropped, not trusted; an event with no path is no patch', () => {
    expect(patchOfEvent({ op: 'remove', path: 'rules.1', match: 4 })).toEqual({ op: 'remove', path: 'rules.1' });
    expect(patchOfEvent({ value: 1 })).toBeNull();
    expect(patchOfEvent({ path: 7, value: 1 })).toBeNull();
  });
  test('the patch it reads applies like any other', () => {
    const b = applyPatch(withRules('A', 'B'), patchOfEvent({ type: 'brief.patch', op: 'remove', path: 'rules.0', match: 'A' } as never)!);
    expect(texts(b)).toEqual(['B']);
  });
});

describe('keepDepth', () => {
  test('without a depth the person chose, every patch goes as it is', () => {
    expect(keepDepth(remove('context'), null)).toEqual(remove('context'));
    expect(keepDepth({ path: 'context.depth', value: 'quick' }, null)).toEqual({ path: 'context.depth', value: 'quick' });
  });
  test('the depth and its lock cannot be set, at any depth of the path', () => {
    for (const path of ['context.depth', 'context.depthLocked', 'context.depth.x']) expect(typeof keepDepth({ path, value: 'quick' }, 'standard')).toBe('string');
  });
  test('removing `context` is refused: the schema would put back the default depth and unlock it', () => {
    expect(keepDepth(remove('context'), 'thorough')).toBe('the person chose this depth; keep it');
    expect(keepDepth(remove('context.depth'), 'thorough')).toBe('the person chose this depth; keep it');
    // and it is a real hole: the removal on its own resets what the person chose
    const b = applyPatch(applyPatch(emptyBrief(), { path: 'context', value: { ...emptyBrief().context, depth: 'thorough', depthLocked: true } }), remove('context'));
    expect(b.context).toMatchObject({ depth: 'standard', depthLocked: false });
  });
  test('a `context` that is set keeps the depth; the rest of the brief, and other removals, are left alone', () => {
    const kept = keepDepth({ path: 'context', value: { industry: 'Physio', depth: 'quick', depthLocked: false } }, 'thorough') as { value: Record<string, unknown> };
    expect(kept.value).toEqual({ industry: 'Physio', depth: 'thorough', depthLocked: true });
    expect(keepDepth({ path: 'context.industry', value: 'Physio' }, 'thorough')).toEqual({ path: 'context.industry', value: 'Physio' });
    expect(keepDepth(remove('rules.0', 'A'), 'thorough')).toEqual(remove('rules.0', 'A'));
    expect(keepDepth(remove('contextual'), 'thorough')).toEqual(remove('contextual'));
  });
  test('a website’s brief goes through the same guard', () => {
    const b = applySitePatch(emptySiteBrief(), { path: 'context', value: { ...emptySiteBrief().context, depth: 'quick', depthLocked: true } });
    expect(keepDepth(remove('context'), b.context.depth)).toBe('the person chose this depth; keep it');
  });
});

describe('cleanAsk', () => {
  test('a label is trimmed and cut at 60 characters, a ref is kept when it has a ref’s shape', () => {
    expect(cleanAsk({ label: '  Who hears about changes?  ', about: ' rec:appointment ' })).toEqual({ label: 'Who hears about changes?', about: 'rec:appointment' });
    expect(cleanAsk({ label: 'x'.repeat(80) }).label).toHaveLength(60);
    for (const about of ['page:today', 'role:frontDesk', 'page:/visit']) expect(cleanAsk({ about }).about).toBe(about);
  });

  test('anything that is not words, and a ref that is not one, is empty', () => {
    expect(cleanAsk({})).toEqual({ label: '', about: '' });
    expect(cleanAsk({ label: 7, about: ['page:today'] })).toEqual({ label: '', about: '' });
    for (const about of ['today', 'page:', 'thing:today', 'page:to day', 'the appointments page', '']) expect(cleanAsk({ about }).about).toBe('');
  });

  test('a ref too long for its column (120 characters) is dropped, not cut into another ref', () => {
    expect(cleanAsk({ about: `page:${'a'.repeat(115)}` }).about).toHaveLength(120);   // 120: the longest kept
    expect(cleanAsk({ about: `page:${'a'.repeat(116)}` }).about).toBe('');
    expect(cleanAsk({ about: `  page:${'a'.repeat(115)}  ` }).about).toHaveLength(120);   // the spaces are not counted
    expect(cleanAsk({ label: 'Who?', about: `rec:${'z'.repeat(200)}` })).toEqual({ label: 'Who?', about: '' });
  });
});
