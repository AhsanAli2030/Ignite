import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Response } from 'express';
import { readOf } from '../../builder/src/first-read';
import { FirstReadController, firstReadEntry } from '../src/studio/first-read.controller';
import { FIRST_READ, firstReadAnswerSchema } from '../src/studio/shared';

/**
 * Home's first read (docs/superpowers/specs/2026-11-17-studio-home-alive-design.md §2): the read taken from a model's reply (builder `readOf`), and the route
 * that asks for it. No model is called here: the route is given scripts of this test's own in place of the builder's, and processes of this test's own
 * (the interview's tests put a stand-in in place of Studio's process helpers for the whole run: this file does not depend on which is there).
 */
const LINE = 'A booking tool for a dental practice: the receptionist books appointments and the dentist sees their day';
const at = (words: string): [number, number] => [LINE.indexOf(words), LINE.indexOf(words) + words.length];

/* ---------------- the read in a reply ---------------- */
test('a reply becomes a read: each thing with the span of the words it came from', () => {
  const read = readOf(JSON.stringify({
    kind: 'APP',
    pages: [{ name: 'Bookings', shape: 'calendar', words: 'booking' }, { name: 'My day', shape: 'calendar', words: 'their day' }],
    people: [{ name: 'Receptionist', words: 'receptionist' }],
    records: [{ name: 'Appointment', words: 'appointments' }],
  }), LINE);
  expect(read).toEqual({
    kind: 'APP',
    pages: [{ name: 'Bookings', shape: 'calendar', span: at('booking') }, { name: 'My day', shape: 'calendar', span: at('day') }],   // ("their" is not marked)
    people: [{ name: 'Receptionist', span: at('receptionist') }],
    records: [{ name: 'Appointment', span: at('appointments') }],
  });
  expect(firstReadAnswerSchema.safeParse(read).success).toBe(true);
});

test('a leading article is not marked; the case of the words does not matter; a fence around the JSON does not either', () => {
  const read = readOf('```json\n{"kind":"APP","pages":[],"people":[{"name":"Dentist","words":"The Dentist"}],"records":[]}\n```', LINE)!;
  expect(read.people).toEqual([{ name: 'Dentist', span: at('dentist') }]);
});

test('a thing whose words are not in the sentence is left out, and so is one named twice', () => {
  const read = readOf(JSON.stringify({
    kind: 'APP',
    pages: [{ name: 'Reports', shape: 'dashboard', words: 'reports' }, { name: 'Bookings', shape: 'list', words: 'booking' }, { name: 'bookings', shape: 'list', words: 'books' }],
    people: [{ name: 'Patient', words: '' }, { name: '', words: 'dentist' }],
    records: [],
  }), LINE)!;
  expect(read.pages.map((p) => p.name)).toEqual(['Bookings']);
  expect(read.people).toEqual([]);
});

test('a shape that is not one is a plain page; no kind is the hint, or an app; a long name is cut to what an answer may hold', () => {
  const reply = JSON.stringify({ pages: [{ name: 'B'.repeat(60), shape: 'wizard', words: 'booking' }], people: [], records: [] });
  expect(readOf(reply, LINE)!.kind).toBe('APP');
  const read = readOf(reply, LINE, 'SITE')!;
  expect(read.kind).toBe('SITE');
  expect(read.pages[0].shape).toBe('page');
  expect(read.pages[0].name.length).toBe(FIRST_READ.nameMax);
});

test('no more of a group than an answer may hold; missing groups are empty; a sentence that names nothing is an empty read', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ name: `Page ${i}`, shape: 'list', words: 'booking' }));
  expect(readOf(JSON.stringify({ kind: 'APP', pages: many }), LINE)).toMatchObject({ pages: { length: FIRST_READ.held.pages }, people: [], records: [] });
  expect(readOf('{"kind":"APP","pages":[],"people":[],"records":[]}', 'hello there my friend')).toEqual({ kind: 'APP', pages: [], people: [], records: [] });
});

test('a reply that is not a read is none', () => {
  for (const reply of ['', 'I can’t help with that.', '{"kind":', '[1,2]', 'null']) expect(readOf(reply, LINE)).toBeNull();
});

/* ---------------- the route ---------------- */
const saved = { ...firstReadEntry };
let dir = '';
beforeAll(() => { dir = mkdtempSync(path.join(tmpdir(), 'studio-read-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));
/** A real process in its own group, read line by line, and its end: what proc.ts does, as far as the route uses it. */
const started = (cmd: string, args: string[], opts: { cwd: string; onLine?: (l: string) => void }) => {
  const child = spawn(cmd, args, { cwd: opts.cwd, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let buf = '';
  child.stdout!.on('data', (c: Buffer) => { buf += c; const ls = buf.split('\n'); buf = ls.pop()!; ls.forEach((l) => opts.onLine?.(l)); });
  return { child, done: new Promise<number>((done, fail) => { child.on('error', fail); child.on('close', (code) => (code === 0 ? done(0) : fail(new Error(`exit ${code}`)))); }) };
};
const ended = async (pid?: number | null) => { if (pid) try { process.kill(-pid, 'SIGKILL'); } catch { /* gone */ } };
beforeEach(() => { Object.assign(firstReadEntry, { spawn: started, kill: ended }); });
afterEach(() => { Object.assign(firstReadEntry, saved); });
/** A script in place of the builder's: it runs `body` (which may print events with `out`). */
const script = (name: string, body: string) => {
  const file = path.join(dir, `${name}.ts`);
  writeFileSync(file, `const out = (e: unknown) => process.stdout.write(JSON.stringify(e) + '\\n');\nconst line = process.argv[process.argv.indexOf('--line') + 1];\nconst kind = process.argv.includes('--kind') ? process.argv[process.argv.indexOf('--kind') + 1] : null;\n${body}\n`);
  firstReadEntry.file = file;
};
const user = (id = 'u1') => ({ id, email: `${id}@studio.dev`, roles: ['USER'] }) as never;
/** A response as far as the route uses one: `close()` is the page going away before the answer. */
const response = () => {
  const on: (() => void)[] = [];
  return { res: { writableEnded: false, on: (_: string, f: () => void) => { on.push(f); } } as unknown as Response, close: () => on.forEach((f) => f()) };
};
const status = async (p: Promise<unknown>) => p.then(() => 200, (e: { getStatus?: () => number }) => e.getStatus?.() ?? 0);
const READ = `out({ type: 'usage', turns: 1 }); out({ type: 'read', read: { kind: kind === 'site' ? 'SITE' : 'APP', pages: [{ name: 'Bookings', shape: 'calendar', span: [2, 9] }], people: [], records: [] } });`;

test('a read is answered as the page takes it, with the pause the subscription asks for, and the kind chosen is passed on', async () => {
  script('ok', READ);
  const c = new FirstReadController();
  const answer = await c.read(user(), { line: LINE, kind: 'SITE' }, response().res);
  expect(answer).toEqual({ kind: 'SITE', pages: [{ name: 'Bookings', shape: 'calendar', span: [2, 9] }], people: [], records: [], pauseMs: FIRST_READ.pauseMs.subscription });
  expect(firstReadAnswerSchema.safeParse(answer).success).toBe(true);
});

test('what the page already holds goes on to the read, so that the same things keep their names', async () => {
  script('had', `const had = process.argv.includes('--had') ? JSON.parse(process.argv[process.argv.indexOf('--had') + 1]) : null; out({ type: 'read', read: { kind: 'APP', pages: [{ name: had ? had.length + ' had, ' + had[1] : 'none', shape: 'list', span: [2, 9] }], people: [], records: [] } });`);
  const c = new FirstReadController();
  expect((await c.read(user(), { line: LINE, had: ['page: Bookings (calendar)', 'person: Dentist'] }, response().res)).pages[0].name).toBe('2 had, person: Dentist');
  expect((await c.read(user(), { line: LINE }, response().res)).pages[0].name).toBe('none');
  expect(await status(c.read(user(), { line: LINE, had: 'Bookings' }, response().res))).toBe(400);   // not a list: refused
});

test('words too few to read, or no words, or more than are read: refused before anything is spawned', async () => {
  script('never', `throw new Error('spawned');`);
  const c = new FirstReadController();
  for (const body of [{ line: 'short' }, { line: '        ' }, {}, null, { line: 'x'.repeat(FIRST_READ.maxChars + 1) }, { line: LINE, kind: 'GAME' }]) expect(await status(c.read(user(), body, response().res))).toBe(400);
});

test('a script that ends with no read, prints something that is not one, or a span past the words: 503, never a read that cannot be drawn', async () => {
  const c = new FirstReadController();
  script('none', `process.exit(1);`);
  expect(await status(c.read(user(), { line: LINE }, response().res))).toBe(503);
  script('noise', `console.log('not json'); out({ type: 'read', read: { kind: 'APP', pages: 'many' } });`);
  expect(await status(c.read(user(), { line: LINE }, response().res))).toBe(503);
  script('past', `out({ type: 'read', read: { kind: 'APP', pages: [{ name: 'Bookings', shape: 'list', span: [2, 9999] }], people: [], records: [] } });`);
  expect(await status(c.read(user(), { line: LINE }, response().res))).toBe(503);
});

test('a read that takes too long is given up, and its process is ended', async () => {
  script('slow', `await new Promise((r) => setTimeout(r, 20_000)); ${READ}`);
  firstReadEntry.giveUpMs = 600;
  const t0 = Date.now();
  expect(await status(new FirstReadController().read(user(), { line: LINE }, response().res))).toBe(503);
  expect(Date.now() - t0).toBeLessThan(4000);
});

test('a newer read ends the one before for the same person, and not another person’s; a request that is closed ends its read', async () => {
  const c = new FirstReadController();
  script('slow2', `await new Promise((r) => setTimeout(r, 20_000)); ${READ}`);
  const t0 = Date.now();
  const older = status(c.read(user('a'), { line: LINE }, response().res));
  const gone = response(), closed = status(c.read(user('c'), { line: LINE }, gone.res));
  await new Promise((r) => setTimeout(r, 400));
  script('ok2', READ);
  const other = c.read(user('b'), { line: LINE }, response().res), newer = c.read(user('a'), { line: LINE }, response().res);
  gone.close();
  expect((await newer).pages[0].name).toBe('Bookings');
  expect((await other).pages[0].name).toBe('Bookings');
  expect(await older).toBe(503);
  expect(await closed).toBe(503);
  expect(Date.now() - t0).toBeLessThan(6000);   // none of them waited for the slow script
});
