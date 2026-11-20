import { expect, test } from 'bun:test';
import { ADDED_COLUMNS, SchemaBehind, checkSchema } from '../src/prisma/schema-check';

/** At boot, the API checks that the columns the schema added are in the database: one stop, with the fix in its words, never a Prisma error on every query later. */
const all = Object.entries(ADDED_COLUMNS).flatMap(([tbl, cols]) => cols.map((col) => ({ tbl, col })));
const log = () => { const said: string[] = []; return { said, warn: (m: string) => said.push(`warn: ${m}`), error: (m: string) => said.push(`error: ${m}`) }; };

test('a database that has every added column starts', async () => {
  const l = log();
  await checkSchema(async () => [...all, { tbl: 'Brief', col: 'data' }], l);
  expect(l.said).toEqual([]);
});

test('the columns it looks for are the ones the schema added', () => {
  expect(ADDED_COLUMNS).toEqual({ Brief: ['rev'], BuildJob: ['assets'], Message: ['label', 'about', 'effects', 'control', 'focus'] });
});

test('a missing column stops the API with the words that fix it, and the log names what is missing', async () => {
  const l = log();
  const e = await checkSchema(async () => all.filter((c) => !(c.tbl === 'Brief' && c.col === 'rev') && c.col !== 'effects'), l).then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(SchemaBehind);
  expect((e as SchemaBehind).message).toBe('Database schema is behind: run `bun --cwd studio/api prisma:push`');
  expect((e as SchemaBehind).missing).toEqual(['Brief.rev', 'Message.effects']);
  expect(l.said).toEqual(['error: The database has no Brief.rev, Message.effects.']);
});

test('a database with no tables yet is behind too, and a table’s case is the server’s', async () => {
  expect(await checkSchema(async () => [], log()).then(() => 'started', (x: unknown) => (x as SchemaBehind).missing.length)).toBe(7);
  expect(await checkSchema(async () => all.map((c) => ({ ...c, tbl: c.tbl.toLowerCase() })), log()).then(() => 'started')).toBe('started');
});

test('a database that cannot be read says nothing of its schema: a warning, and the API starts', async () => {
  const l = log();
  await checkSchema(async () => { throw new Error('connect ECONNREFUSED'); }, l);
  expect(l.said).toEqual(['warn: Couldn’t check the database schema: connect ECONNREFUSED']);
});
