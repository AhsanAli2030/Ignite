import { expect, test } from 'bun:test';
import { defaultAttr } from '../../../tools/modctl/src/app/emit/prisma';

/** What an app's Prisma schema says of a field's default. A date that defaults to today must be one MySQL takes (the Spec stage pushes the schema to a real database). */
const field = (type: string, def?: string) => ({ type, default: def }) as never;

test('a date that defaults to now is today by an expression: MySQL refuses CURRENT_TIMESTAMP as the default of a DATE column', () => {
  expect(defaultAttr(field('date', 'now'))).toBe(' @default(dbgenerated("(CURDATE())"))');
});

test('a datetime that defaults to now stays @default(now()), and the other defaults are as they were', () => {
  expect(defaultAttr(field('datetime', 'now'))).toBe(' @default(now())');
  expect(defaultAttr(field('string', 'x'))).toBe(' @default("x")');
  expect(defaultAttr(field('number', '3'))).toBe(' @default(3)');
  expect(defaultAttr(field('date'))).toBe('');
});
