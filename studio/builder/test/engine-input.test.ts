import { describe, expect, test } from 'bun:test';
import { z } from 'zod';
import { lineList, toolNames } from '../src/engine';

/** What a tool takes from the model without sending it back: each call sent back is a model turn spent, seconds the person waits. */
describe('lineList', () => {
  const ask = z.object({ lead: lineList.nullish() });
  test('one line written as text is the list of that line', () => {
    expect(ask.parse({ lead: 'Deposits are refundable.' }).lead).toEqual(['Deposits are refundable.']);
  });
  test('a list, null and nothing are as written', () => {
    expect(ask.parse({ lead: ['a', 'b'] }).lead).toEqual(['a', 'b']);
    expect(ask.parse({ lead: null }).lead).toBeNull();
    expect(ask.parse({}).lead).toBeUndefined();
  });
  test('what is neither is refused', () => {
    expect(ask.safeParse({ lead: 7 }).success).toBe(false);
    expect(ask.safeParse({ lead: [7] }).success).toBe(false);
  });
  test('the schema the model is sent still says a list', () => {
    const lead = (z.toJSONSchema(ask, { io: 'input' }).properties as Record<string, unknown>).lead;
    expect(lead).toEqual({ anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] });
  });
});

describe('toolNames', () => {
  test('says each tool by the name Claude Code registers it under', () => {
    const said = toolNames([{ name: 'update_brief' }, { name: 'ask' }]);
    expect(said).toContain('`update_brief` is `mcp__studio__update_brief`');
    expect(said).toContain('`ask` is `mcp__studio__ask`');
  });
});
