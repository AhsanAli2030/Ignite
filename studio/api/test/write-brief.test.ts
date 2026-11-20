import { describe, expect, spyOn, test } from 'bun:test';
import { BadRequestException, ConflictException, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '../src/prisma/client';
import { AssetsService } from '../src/studio/assets.service';
import { approveBrief, parsePatches, refuseChange, writeBrief } from '../src/studio/brief-write';
import { applyPick } from '../src/studio/interview-ask';
import { InterviewRuns } from '../src/studio/interview-runs';
import { ProjectsService } from '../src/studio/projects.service';
import { SiteService } from '../src/studio/site/site.service';
import { BRIEF_MOVED, PatchConflict, REMOVE_CONFLICT, applyPatch, briefSchema, coverage, emptyBrief, emptySiteBrief, refusal, siteBriefSchema, type Brief, type BriefPatch } from '../src/studio/shared';

/**
 * writeBrief on plain inputs: a hand-made prisma whose `brief` table is an array, with `updateMany` honouring `rev`
 * the way the database does, and a hook that lets "another writer" act between a read and a write.
 */
type Row = { id: string; projectId: string; version: number; data: unknown; coverage: number; rev: number; approvedAt: Date | null; createdAt: Date };

function fakePrisma(rows: Row[], hooks: { beforeUpdate?: () => void; beforeCreate?: () => void } = {}) {
  const calls = { findFirst: 0, updateMany: 0, create: 0 };
  const brief = {
    findFirst: async () => { calls.findFirst++; const r = rows.reduce<Row | null>((a, x) => (!a || x.version > a.version ? x : a), null); return r && structuredClone(r); },
    updateMany: async ({ where, data }: { where: { id: string; rev?: number; approvedAt?: null }; data: { data?: unknown; coverage?: number; approvedAt?: Date; rev: { increment: number } } }) => {
      calls.updateMany++;
      hooks.beforeUpdate?.();
      const r = rows.find((x) => x.id === where.id && (where.rev === undefined || x.rev === where.rev) && (where.approvedAt === undefined || x.approvedAt === null));
      if (!r) return { count: 0 };
      const { rev, ...set } = data;
      Object.assign(r, set, { rev: r.rev + rev.increment });
      return { count: 1 };
    },
    create: async ({ data }: { data: Omit<Row, 'id' | 'rev' | 'approvedAt' | 'createdAt'> }) => {
      calls.create++;
      hooks.beforeCreate?.();
      if (rows.some((x) => x.projectId === data.projectId && x.version === data.version)) throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
      const r: Row = { ...data, id: `b${rows.length + 1}`, rev: 0, approvedAt: null, createdAt: new Date() };
      rows.push(r);
      return structuredClone(r);
    },
  };
  return { db: { brief } as never, calls };
}

const rule = (text: string) => ({ text, kind: 'validation' as const });
const briefWith = (...texts: string[]): Brief => ({ ...emptyBrief(), rules: texts.map(rule) });
const row = (data: Brief, over: Partial<Row> = {}): Row => ({ id: 'b1', projectId: 'p1', version: 1, data, coverage: 0, rev: 0, approvedAt: null, createdAt: new Date(), ...over });
const texts = (r: Row) => briefSchema.parse(r.data).rules.map((x) => x.text);

/** What the services give writeBrief: apply the patches to the row it is handed. */
const build = (patches: BriefPatch[], seen: string[][] = []) => (cur: { data: unknown }) => {
  const stored = briefSchema.parse(cur.data);
  seen.push(stored.rules.map((r) => r.text));
  let next: Brief;
  try { next = patches.reduce(applyPatch, stored); } catch (e) { refuseChange(e); }
  return { next, json: next as never, coverage: coverage(next).total };
};

describe('writeBrief', () => {
  test('writes the latest version and counts the write', async () => {
    const rows = [row(briefWith('A', 'B'))];
    const { db, calls } = fakePrisma(rows);
    const out = await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.0', match: 'A' }]));
    expect(texts(rows[0])).toEqual(['B']);
    expect(rows[0].rev).toBe(1);
    expect(out.row.rev).toBe(1);
    expect(out.next.rules).toHaveLength(1);
    expect(calls).toEqual({ findFirst: 1, updateMany: 1, create: 0 });
  });

  test('updateMany finds nothing once (another writer got there first): it reads again and the same patches replay on what is there now', async () => {
    const rows = [row(briefWith('A', 'B', 'C'))];
    let studio = true;
    // Studio's interview turn lands between this writer's read and its write: a rule at the top, and a rev bump
    const { db, calls } = fakePrisma(rows, {
      beforeUpdate: () => {
        if (!studio) return;
        studio = false;
        rows[0].data = briefWith('Studio’s', 'A', 'B', 'C');
        rows[0].rev++;
      },
    });
    const seen: string[][] = [];
    await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.2', match: 'C' }], seen));
    expect(seen).toEqual([['A', 'B', 'C'], ['Studio’s', 'A', 'B', 'C']]);   // built twice, the second time on the re-read
    expect(texts(rows[0])).toEqual(['Studio’s', 'A', 'B']);                 // the right rule went and Studio's stayed
    expect(rows[0].rev).toBe(2);
    expect(calls).toEqual({ findFirst: 2, updateMany: 2, create: 0 });
  });

  test('on the retry the removal can find nothing: PatchConflict becomes a 409 and nothing is written', async () => {
    const rows = [row(briefWith('A', 'B'))];
    const { db } = fakePrisma(rows, { beforeUpdate: () => { if (rows[0].rev === 0) { rows[0].data = briefWith('A'); rows[0].rev++; } } });
    const err = await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.1', match: 'B' }])).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.message).toBe('That sentence changed, so it wasn’t removed.');
    expect(texts(rows[0])).toEqual(['A']);
  });

  test('three tries, then the brief is too busy: 503, and the last writer’s data is untouched', async () => {
    const rows = [row(briefWith('A', 'B'))];
    const { db, calls } = fakePrisma(rows, { beforeUpdate: () => { rows[0].rev++; } });
    const err = await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.0', match: 'A' }])).catch((e) => e);
    expect(err).toBeInstanceOf(ServiceUnavailableException);
    expect(calls.updateMany).toBe(3);
    expect(texts(rows[0])).toEqual(['A', 'B']);
  });

  test('an approved latest version gets a new version: the approved one is not touched', async () => {
    const rows = [row(briefWith('A', 'B'), { approvedAt: new Date(), rev: 4 })];
    const { db, calls } = fakePrisma(rows);
    const out = await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.0', match: 'A' }]));
    expect(rows.map((r) => r.version)).toEqual([1, 2]);
    expect(texts(rows[0])).toEqual(['A', 'B']);
    expect(texts(rows[1])).toEqual(['B']);
    expect(out.row.version).toBe(2);
    expect(calls).toEqual({ findFirst: 1, updateMany: 0, create: 1 });
  });

  test('two writers after an approval: the one whose version number is taken builds again on the new version', async () => {
    const rows = [row(briefWith('A', 'B'), { approvedAt: new Date() })];
    let other = true;
    const { db, calls } = fakePrisma(rows, {
      beforeCreate: () => {   // the other writer's version 2 is saved first
        if (!other) return;
        other = false;
        rows.push(row(briefWith('Other’s', 'A', 'B'), { id: 'b2', version: 2 }));
      },
    });
    const seen: string[][] = [];
    const out = await writeBrief(db, 'p1', build([{ op: 'remove', path: 'rules.1', match: 'B' }], seen));
    expect(seen).toEqual([['A', 'B'], ['Other’s', 'A', 'B']]);
    expect(out.row.version).toBe(2);
    expect(texts(rows[1])).toEqual(['Other’s', 'A']);
    expect(rows).toHaveLength(2);
    expect(calls.create).toBe(1);   // the loser's create threw; the retry updated version 2
    expect(calls.updateMany).toBe(1);
  });

  test('another database error is not swallowed', async () => {
    const rows = [row(briefWith('A'), { approvedAt: new Date() })];
    const { db } = fakePrisma(rows, { beforeCreate: () => { throw Object.assign(new Error('connection lost'), { code: 'P1001' }); } });
    await expect(writeBrief(db, 'p1', build([{ path: 'rules.-', value: rule('B') }]))).rejects.toThrow('connection lost');
  });

  test('no brief: 404', async () => {
    const { db } = fakePrisma([]);
    await expect(writeBrief(db, 'p1', build([]))).rejects.toBeInstanceOf(NotFoundException);
  });

  test('a change the brief refuses is a 400 with the reason, and nothing is written', async () => {
    const rows = [row(briefWith('A'))];
    const { db, calls } = fakePrisma(rows);
    const err = await writeBrief(db, 'p1', build([{ path: 'rules.-', value: { text: '' } }])).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestException);
    expect(err.message).toMatch(/^That change doesn’t fit the brief — rules\.1/);
    expect(calls.updateMany).toBe(0);
  });
});

describe('refuseChange', () => {
  test('a removal that found nothing is a 409 in the sentence the screen shows', () => {
    expect(() => refuseChange(new PatchConflict('x'))).toThrow(ConflictException);
    try { refuseChange(new PatchConflict('x')); } catch (e) { expect((e as Error).message).toBe(REMOVE_CONFLICT); }
    expect(REMOVE_CONFLICT).toBe('That sentence changed, so it wasn’t removed.');
  });
  test('what the Brief refuses is the shared sentence, word for word: the mock answers with the same function', () => {
    let refused: unknown;
    try { applyPatch(emptyBrief(), { path: 'rules.-', value: { text: '' } }); } catch (e) { refused = e; }
    try { refuseChange(refused); } catch (e) {
      expect(e).toBeInstanceOf(BadRequestException);
      expect((e as Error).message).toBe(refusal(refused));
      expect((e as Error).message).toMatch(/^That change doesn’t fit the brief — rules\.0\.text: /);
    }
  });
  test('anything else is a 400, short', () => {
    expect(() => refuseChange(new Error('x'.repeat(1000)))).toThrow(BadRequestException);
    try { refuseChange(new Error('x'.repeat(1000))); } catch (e) { expect((e as Error).message.length).toBeLessThan(400); }
  });
});

describe('parsePatches', () => {
  test('the API wraps the shared check: a patch it refuses is a 400 in the shared sentence', () => {
    expect(parsePatches([{ op: 'remove', path: 'rules.1', match: 'Words' }, { path: 'a', value: 1 }])).toEqual([{ op: 'remove', path: 'rules.1', match: 'Words' }, { path: 'a', value: 1 }]);
    const why = (x: unknown) => { try { parsePatches(x); } catch (e) { expect(e).toBeInstanceOf(BadRequestException); return (e as Error).message; } return 'accepted'; };
    expect(why({})).toBe('Patches are a list');
    expect(why([{ op: 'remove' }])).toBe('Each patch needs a path');
    expect(why([{ path: 'a' }])).toBe('Each patch that sets needs a path and a value');
    expect(why([{ op: 'move', path: 'a', value: 1 }])).toBe('A patch is a set or a remove');
    expect(why([{ op: 'remove', path: 'a', match: 4 }])).toBe('A removal’s match is the words of what it removes');
  });
});

describe('approveBrief', () => {
  test('approves the row that was read and counts the write', async () => {
    const rows = [row(briefWith('A'), { rev: 3 })];
    const { db } = fakePrisma(rows);
    const out = await approveBrief(db, structuredClone(rows[0]));
    expect(rows[0].approvedAt).toBeInstanceOf(Date);
    expect(rows[0].rev).toBe(4);
    expect(out.approvedAt).toEqual(rows[0].approvedAt);
    expect(out.rev).toBe(4);
  });

  test('a writer between the read and the approval: refused in the person’s words, and nothing is approved', async () => {
    const rows = [row(briefWith('A'))];
    const read = structuredClone(rows[0]);   // what the approval linted
    const { db } = fakePrisma(rows, { beforeUpdate: () => { rows[0].data = briefWith('A', 'An interview turn’s rule that was never linted'); rows[0].rev++; } });
    const err = await approveBrief(db, read).catch((e) => e);
    expect(err).toBeInstanceOf(ConflictException);
    expect(err.message).toBe('The brief changed while you were approving it. Have a look, then approve again.');
    expect(err.message).toBe(BRIEF_MOVED);
    expect(rows[0].approvedAt).toBeNull();
    expect(texts(rows[0])).toEqual(['A', 'An interview turn’s rule that was never linted']);
  });

  test('a second approval of the same row (two tabs) is refused, not applied twice', async () => {
    const rows = [row(briefWith('A'))];
    const { db } = fakePrisma(rows);
    const read = structuredClone(rows[0]);
    await approveBrief(db, structuredClone(read));
    await expect(approveBrief(db, structuredClone(read))).rejects.toBeInstanceOf(ConflictException);
    expect(rows[0].rev).toBe(1);
  });

  test('a version that is approved already is left alone: no write', async () => {
    const approvedAt = new Date('2026-01-01');
    const rows = [row(briefWith('A'), { approvedAt, rev: 2 })];
    const { db, calls } = fakePrisma(rows);
    const out = await approveBrief(db, structuredClone(rows[0]));
    expect(out.approvedAt).toEqual(approvedAt);
    expect(calls.updateMany).toBe(0);
  });
});

/**
 * The project's name and one-liner are copies of what the brief says, made after the brief is written. A copy that fails is no failed write: the services' `writeBrief` throws only
 * when the brief was not written, so a caller that takes a throw for "not written" (a picked answer's effects put back to be applied again) is not wrong about it.
 */
describe.each([['an app', 'APP'], ['a website', 'SITE']] as const)('the name copied to %s after its brief is written', (_, kind) => {
  const project = { id: 'p1', slug: 'harbour', name: 'Old name', oneLiner: 'Old line', kind } as never;
  const start = kind === 'APP' ? emptyBrief() : emptySiteBrief();
  const parse = (data: unknown) => (kind === 'APP' ? briefSchema.parse(data).app : siteBriefSchema.parse(data).site);
  const rename: BriefPatch[] = [{ path: kind === 'APP' ? 'app.name' : 'site.name', value: 'Harbour Clinics' }];

  /** The services over a prisma whose brief table is `rows` and whose project table fails to update when `failName` is set; `warned` is what they logged. */
  function services(rows: Row[], failName: boolean, over: { updateMany?: () => Promise<{ count: number }> } = {}) {
    const brief = fakePrisma(rows).db.brief;
    const copies: unknown[] = [];
    const prisma = {
      brief: over.updateMany ? { ...brief, updateMany: over.updateMany } : brief,
      project: { update: async (a: unknown) => { copies.push(a); if (failName) throw new Error('the project row is locked'); } },
      message: { update: async () => undefined },
    };
    const projects = new ProjectsService(prisma as never, {} as never, {} as never, new InterviewRuns());
    const sites = new SiteService(prisma as never, projects, new AssetsService());
    const warned: string[] = [];
    spyOn((projects as unknown as { log: Logger }).log, 'warn').mockImplementation((m: unknown) => { warned.push(String(m)); });
    return { projects, sites, copies, warned, write: (patches: BriefPatch[]) => (kind === 'APP' ? projects.writeBrief(project, { patches }) : sites.writeBrief(project, { patches })) };
  }

  test('copies the name when it can', async () => {
    const rows = [row(start as never)], s = services(rows, false);
    await s.write(rename);
    expect(s.copies).toEqual([{ where: { id: 'p1' }, data: { name: 'Harbour Clinics', oneLiner: 'Old line' } }]);
    expect(s.warned).toEqual([]);
  });

  test('a copy that fails is logged, and the write has happened: the brief is written and the write returns', async () => {
    const rows = [row(start as never)], s = services(rows, true);
    const out = await s.write(rename);
    expect(parse(rows[0].data).name).toBe('Harbour Clinics');
    expect(rows[0].rev).toBe(1);
    expect(out.rev).toBe(1);
    expect(s.warned).toHaveLength(1);
    expect(s.warned[0]).toContain('harbour');
    expect(s.warned[0]).toContain('the project row is locked');
    await s.write([{ path: kind === 'APP' ? 'app.name' : 'site.name', value: 'Harbour' }]);   // the next write copies it again
    expect(parse(rows[0].data).name).toBe('Harbour');
    expect(s.copies.at(-1)).toMatchObject({ data: { name: 'Harbour' } });
  });

  test('a write that did not happen still throws: a brief that refuses the change, and a brief that stays busy', async () => {
    const refused = services([row(start as never)], true);
    await expect(refused.write([{ path: rename[0].path, value: 42 }])).rejects.toThrow(BadRequestException);   // a name that is not words
    expect(refused.copies).toEqual([]);   // no copy of a name that was never written
    const busy = services([row(start as never)], false, { updateMany: async () => ({ count: 0 }) });
    await expect(busy.write(rename)).rejects.toThrow(ServiceUnavailableException);
    expect(busy.copies).toEqual([]);
  });

  test('a picked answer whose patches were written is not undone when the copy of the name fails: the effects are not put back, so a retry cannot apply them twice', async () => {
    const rows = [row(start as never)], s = services(rows, true), updates: unknown[] = [];
    const db = { message: { update: async ({ data }: { data: { effects: unknown } }) => { updates.push(data.effects === Prisma.DbNull ? 'clear' : Array.isArray(data.effects) ? 'restore' : 'record'); } } };
    const effects = [rename, null];
    const emitted: unknown[] = [], logs: string[] = [];
    const picked = await applyPick(db as never, [
      { id: 'q', role: 'STUDIO', text: 'Name?', suggestions: ['Harbour Clinics', 'Other'], effects, control: { kind: 'choice' } },
      { id: 'a', role: 'PERSON', text: 'Harbour Clinics', suggestions: [], effects: null },
    ], { message: 'q', option: 0 }, s.write, (e) => emitted.push(e), (why) => logs.push(why));
    expect(picked).toEqual({ option: 0, applied: rename });
    expect(updates).toEqual(['clear', 'record']);   // never 'restore'
    expect(parse(rows[0].data).name).toBe('Harbour Clinics');   // written once
    expect(rows[0].rev).toBe(1);
    expect(emitted).toHaveLength(1);
    expect(logs).toEqual([]);
  });
});
