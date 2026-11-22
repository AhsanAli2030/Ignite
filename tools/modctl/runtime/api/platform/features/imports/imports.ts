/**
 * P14 (`import` on an entity): a spreadsheet brought in. Upload a CSV or XLSX file; map its columns to fields (a guess
 * by name is offered); a dry run checks every row and says what is wrong where; then the import runs in the
 * background through the same rules as a form (each row its own write: access, workspace, ownership, invariants), and
 * reports. With a key field, a row whose key exists changes that record instead of adding one.
 *
 *   POST /imports/:entity            (multipart `file`) → { id, columns, sample, fields, mapping, key }
 *   POST /imports/:id/check { mapping, key? }  → { creates, updates, errors: [{ row, field, message }] }
 *   POST /imports/:id/run                       → starts it; GET /imports/:id for its progress and report
 *   GET  /imports/:id
 *
 * Values: numbers as written ("1,800.50"); money in the currency's units ("18000" is 18,000.00); yes/no, true/false,
 * 1/0; dates as 2026-03-31 (or what a spreadsheet stores); a choice by its value or its words; a related record by
 * its name (or id); a list as "a; b; c".
 */
import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpException, Injectable, Logger, NotFoundException, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { CrudService } from '../../crud';
import { AppRegistry } from '../../registry';
import { ScopeService } from '../../scope';
import type { Actor, EntityMeta, FieldMeta } from '../../types';

const MAX_ROWS = 5000;
const MAX_MB = 5;

interface Upload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** RFC 4180: quoted fields, doubled quotes, commas and line breaks inside quotes; `;` or tab when the header says so. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const sep = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') (cell += '"', i++);
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) (row.push(cell), (cell = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) (row.push(cell), rows.push(row));
  return rows.filter((r) => r.some((x) => x.trim() !== ''));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (k: string) => {
  const w = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
};

/** What `import` on an entity says (from the generated registry). */
export interface ImportRules {
  /** the field a row is matched by (a row with an existing key changes that record) */
  key?: string;
}

interface Field {
  name: string;
  label: string;
  type: string;
  required: boolean;
  meta: FieldMeta;
}

@Injectable()
export class ImportsService {
  private readonly log = new Logger('Imports');

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private crud: CrudService,
    private scope: ScopeService,
  ) {}

  private meta(path: string, actor: Actor): EntityMeta & { import: ImportRules } {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path) as (EntityMeta & { import?: ImportRules }) | undefined;
    if (!meta?.import) throw new NotFoundException({ message: 'Nothing can be imported here', statusCode: 404 });
    if (!meta.access.create.includes(actor.role) || actor.deny?.includes(`${meta.name}:create`)) throw new ForbiddenException({ message: 'You are not allowed to import these', statusCode: 403 });
    return meta as EntityMeta & { import: ImportRules };
  }

  /** The fields a column can fill: what a form could set (never what the server keeps). */
  private fields(meta: EntityMeta, actor: Actor): Field[] {
    const hidden = new Set([...this.scope.hiddenFor(meta, actor), ...this.scope.lockedFor(meta, actor)]);
    const shape = ((meta.createSchema as unknown as { shape?: Record<string, { isOptional?: () => boolean }> })?.shape ?? {}) as Record<string, { isOptional?: () => boolean }>;
    const out: Field[] = [];
    for (const [name, f] of Object.entries(meta.fields)) {
      const key = f.type === 'relation' && !f.many ? f.fk! : name;
      if (meta.system.includes(name) || hidden.has(name) || !(key in shape) || ['file', 'json', 'geo', 'secret'].includes(f.type)) continue;
      out.push({ name, label: words(name), type: f.type, required: !(shape[key]?.isOptional?.() ?? true), meta: f });
    }
    return out;
  }

  private async read(file: Upload): Promise<string[][]> {
    const name = file.originalname.toLowerCase();
    if (name.endsWith('.xlsx')) {
      let ExcelJS: any;
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        ExcelJS = require('exceljs');
      } catch {
        throw new BadRequestException({ message: 'This app reads CSV files: save the sheet as CSV and try again', statusCode: 400 });
      }
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(file.buffer);
      const ws = wb.worksheets[0];
      const rows: string[][] = [];
      ws?.eachRow({ includeEmpty: false }, (r: any) => {
        const vals = (r.values as unknown[]).slice(1).map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v && typeof v === 'object' && 'text' in (v as object) ? String((v as { text: unknown }).text) : v && typeof v === 'object' && 'result' in (v as object) ? String((v as { result: unknown }).result) : v === null || v === undefined ? '' : String(v)));
        rows.push(vals);
      });
      return rows;
    }
    if (!/\.(csv|txt|tsv)$/.test(name) && !/csv|text\/plain/.test(file.mimetype)) throw new BadRequestException({ message: 'Choose a CSV or XLSX file', statusCode: 400 });
    return parseCsv(file.buffer.toString('utf8'));
  }

  async upload(actor: Actor, path: string, file: Upload | undefined) {
    const meta = this.meta(path, actor);
    if (!file?.buffer?.length) throw new BadRequestException({ message: 'Choose a file', statusCode: 400 });
    if (file.size > MAX_MB * 1024 * 1024) throw new BadRequestException({ message: `At most ${MAX_MB} MB`, statusCode: 400 });
    const all = await this.read(file);
    if (all.length < 2) throw new BadRequestException({ message: 'The file needs a header row and at least one row of data', statusCode: 400 });
    const columns = all[0].map((c, i) => c.trim() || `Column ${i + 1}`);
    const rows = all.slice(1, MAX_ROWS + 1);
    const fields = this.fields(meta, actor);
    // a guess by name: a column called "Budget" or "budget_cents" goes to budgetCents
    const mapping: Record<string, string> = {};
    for (const [i, c] of columns.entries()) {
      const n = norm(c);
      const hit = fields.find((f) => norm(f.name) === n || norm(f.label) === n || norm(f.name).startsWith(n) || n.startsWith(norm(f.name)));
      if (hit && !Object.values(mapping).includes(hit.name)) mapping[String(i)] = hit.name;
    }
    const imp = await this.prisma.appImport.create({
      data: { entity: meta.name, workspaceId: actor.ws ?? null, ownerId: actor.id, fileName: file.originalname.slice(0, 255), columns, rows, mapping, key: meta.import.key ?? null, status: 'uploaded', total: rows.length },
    });
    return {
      id: imp.id,
      fileName: imp.fileName,
      columns,
      sample: rows.slice(0, 5),
      total: rows.length,
      truncated: all.length - 1 > MAX_ROWS,
      fields: fields.map(({ name, label, type, required }) => ({ name, label, type, required })),
      mapping,
      key: meta.import.key ?? null,
    };
  }

  private async mine(actor: Actor, id: string) {
    const imp = await this.prisma.appImport.findUnique({ where: { id } });
    if (!imp || imp.ownerId !== actor.id || (imp.workspaceId ?? null) !== (actor.ws ?? null)) throw new NotFoundException({ message: 'No such import', statusCode: 404 });
    return { imp, meta: this.meta(imp.entity, actor) };
  }

  /** A related record named in a cell: by id, or by its name (its label), among those the importer may read. */
  private async lookups(meta: EntityMeta, actor: Actor, fields: Field[]): Promise<Map<string, Map<string, string>>> {
    const out = new Map<string, Map<string, string>>();
    for (const f of fields) {
      if (f.type !== 'relation') continue;
      const target = f.meta.target!;
      const m = new Map<string, string>();
      if (target === 'User') {
        const users = await this.prisma.user.findMany({ where: { isActive: true }, select: { id: true, email: true, firstName: true, lastName: true }, take: 5000 });
        for (const u of users) for (const k of [u.id, u.email, `${u.firstName} ${u.lastName}`.trim()]) m.set(k.toLowerCase(), u.id);
      } else {
        const tm = this.registry.entity(target);
        const where = await this.scope.where(this.prisma as never, tm, actor);
        const rows: Record<string, unknown>[] = await (this.prisma as any)[tm.delegate].findMany({ where, select: Object.fromEntries(['id', ...tm.label].map((k) => [k, true])), take: 5000 });
        for (const r of rows) {
          m.set(String(r.id).toLowerCase(), String(r.id));
          const label = tm.label.map((k) => r[k]).filter((x) => x !== null && x !== undefined && x !== '').join(' · ');
          if (label) m.set(label.toLowerCase(), String(r.id));
          for (const k of tm.label) if (r[k]) m.set(String(r[k]).toLowerCase(), String(r.id));
        }
      }
      out.set(f.name, m);
    }
    return out;
  }

  /** One cell as the field's value, or a reason it can't be. */
  private value(f: Field, raw: string, lookups: Map<string, Map<string, string>>): { v?: unknown; error?: string } {
    const s = raw.trim();
    if (s === '') return { v: undefined };
    switch (f.type) {
      case 'int': {
        const kept = s.replace(/[\s,]/g, '');
        const n = /^-?\d+$/.test(kept) ? Number(kept) : NaN;
        return Number.isInteger(n) ? { v: n } : { error: `"${s}" is not a whole number` };
      }
      case 'decimal':
      case 'percent': {
        const kept = s.replace(/[\s,%]/g, '');
        const n = /^-?\d+(\.\d+)?$/.test(kept) ? Number(kept) : NaN;
        return Number.isFinite(n) ? { v: n } : { error: `"${s}" is not a number` };
      }
      case 'money': {
        // a figure with its currency sign or thousands marks ("$21,000.00"); anything without digits is not one
        const kept = s.replace(/[\s,$€£¥]/g, '');
        const n = /^-?\d+(\.\d+)?$/.test(kept) ? Number(kept) : NaN;
        if (!Number.isFinite(n)) return { error: `"${s}" is not an amount` };
        const minor = new Intl.NumberFormat('en', { style: 'currency', currency: this.registry.currency }).resolvedOptions().maximumFractionDigits ?? 2;
        return { v: Math.round(n * 10 ** minor) };
      }
      case 'boolean': {
        const b = s.toLowerCase();
        if (['yes', 'y', 'true', '1', 'x'].includes(b)) return { v: true };
        if (['no', 'n', 'false', '0'].includes(b)) return { v: false };
        return { error: `"${s}" is not yes or no` };
      }
      case 'date':
      case 'datetime': {
        const iso = /^\d{4}-\d{2}-\d{2}/.test(s) ? s : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.test(s) ? s.replace(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/, (_m, d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) : '';
        const t = Date.parse(iso);
        if (!iso || Number.isNaN(t)) return { error: `"${s}" is not a date (2026-03-31)` };
        return { v: f.type === 'date' ? iso.slice(0, 10) : new Date(t).toISOString() };
      }
      case 'enum': {
        const want = norm(s);
        const hit = f.meta.values?.find((x) => norm(x) === want);
        return hit ? { v: hit } : { error: `"${s}" is not one of ${f.meta.values?.join(', ')}` };
      }
      case 'list': {
        const parts = s.split(/[;|]/).map((x) => x.trim()).filter(Boolean);
        if (f.meta.of === 'enum') {
          const bad = parts.find((p) => !f.meta.values?.some((x) => norm(x) === norm(p)));
          if (bad) return { error: `"${bad}" is not one of ${f.meta.values?.join(', ')}` };
          return { v: parts.map((p) => f.meta.values!.find((x) => norm(x) === norm(p))) };
        }
        if (f.meta.of === 'int') return { v: parts.map(Number) };
        return { v: parts };
      }
      case 'relation': {
        const m = lookups.get(f.name)!;
        if (f.meta.many) {
          const parts = s.split(/[;|]/).map((x) => x.trim()).filter(Boolean);
          const ids = parts.map((p) => m.get(p.toLowerCase()));
          const miss = parts.find((_p, i) => !ids[i]);
          return miss ? { error: `no ${f.meta.target} called "${miss}"` } : { v: ids };
        }
        const id = m.get(s.toLowerCase());
        return id ? { v: id } : { error: `no ${f.meta.target === 'User' ? 'person' : f.meta.target} called "${s}"` };
      }
      default:
        return { v: s };
    }
  }

  /** Every row as the API keys its save takes, with its problems and whether its key is new. */
  private async prepare(meta: EntityMeta & { import: ImportRules }, actor: Actor, imp: { rows: unknown; mapping: unknown; key: string | null }) {
    const fields = this.fields(meta, actor);
    const byName = new Map(fields.map((f) => [f.name, f]));
    const mapping = (imp.mapping ?? {}) as Record<string, string>;
    const lookups = await this.lookups(meta, actor, fields.filter((f) => Object.values(mapping).includes(f.name)));
    const key = imp.key;
    const existing = new Map<string, string>();
    if (key) {
      const where = await this.scope.where(this.prisma as never, meta, actor);
      const rows: Record<string, unknown>[] = await (this.prisma as any)[meta.delegate].findMany({ where, select: { id: true, [key]: true }, take: 20000 });
      for (const r of rows) if (r[key] !== null && r[key] !== undefined) existing.set(String(r[key]).toLowerCase(), String(r.id));
    }
    const out: { row: number; data: Record<string, unknown>; id?: string; errors: { field: string; message: string }[] }[] = [];
    for (const [i, cells] of ((imp.rows as string[][]) ?? []).entries()) {
      const data: Record<string, unknown> = {};
      const errors: { field: string; message: string }[] = [];
      for (const [col, name] of Object.entries(mapping)) {
        const f = byName.get(name);
        if (!f) continue;
        const r = this.value(f, String(cells[Number(col)] ?? ''), lookups);
        if (r.error) errors.push({ field: name, message: r.error });
        else if (r.v !== undefined) data[f.type === 'relation' && !f.meta.many ? f.meta.fk! : name] = r.v;
      }
      const id = key && data[key] !== undefined ? existing.get(String(data[key]).toLowerCase()) : undefined;
      // a new record needs what a form needs; the form's own checks too
      if (!id) for (const f of fields) if (f.required && data[f.type === 'relation' && !f.meta.many ? f.meta.fk! : f.name] === undefined && !errors.some((e) => e.field === f.name)) errors.push({ field: f.name, message: `${f.label} is required` });
      const schema = id ? meta.updateSchema : meta.createSchema;
      const parsed = schema?.safeParse(data);
      if (parsed && !parsed.success) for (const iss of parsed.error.issues) if (!errors.some((e) => e.field === String(iss.path[0]))) errors.push({ field: String(iss.path[0] ?? ''), message: iss.message });
      out.push({ row: i + 2, data, ...(id ? { id } : {}), errors });
    }
    return out;
  }

  async check(actor: Actor, id: string, b: { mapping?: unknown; key?: unknown }) {
    const { imp, meta } = await this.mine(actor, id);
    if (imp.status === 'running') throw new BadRequestException({ message: 'It is running', statusCode: 400 });
    const fields = new Set(this.fields(meta, actor).map((f) => f.name));
    const mapping: Record<string, string> = {};
    if (b.mapping && typeof b.mapping === 'object') for (const [col, f] of Object.entries(b.mapping as Record<string, unknown>)) if (typeof f === 'string' && fields.has(f)) mapping[col] = f;
    const key = typeof b.key === 'string' && b.key ? b.key : meta.import.key ?? null;
    if (key && !Object.values(mapping).includes(key)) throw new BadRequestException({ message: `Map a column to ${words(key)}: rows are matched by it`, statusCode: 400, errors: [{ path: ['key'], message: 'Not mapped' }] });
    await this.prisma.appImport.update({ where: { id }, data: { mapping, key, status: 'checked' } });
    const rows = await this.prepare(meta, actor, { rows: imp.rows, mapping, key });
    const errors = rows.flatMap((r) => r.errors.map((e) => ({ row: r.row, ...e })));
    const bad = new Set(rows.filter((r) => r.errors.length).map((r) => r.row));
    return { total: rows.length, creates: rows.filter((r) => !r.id && !r.errors.length).length, updates: rows.filter((r) => r.id && !r.errors.length).length, skipped: bad.size, errors: errors.slice(0, 200), moreErrors: Math.max(0, errors.length - 200) };
  }

  async run(actor: Actor, id: string) {
    const { imp, meta } = await this.mine(actor, id);
    if (imp.status === 'running') throw new BadRequestException({ message: 'It is already running', statusCode: 400 });
    if (imp.status !== 'checked') throw new BadRequestException({ message: 'Check it first (a dry run)', statusCode: 400 });
    if (imp.key && !meta.access.update.includes(actor.role)) throw new ForbiddenException({ message: 'Matching rows by a key changes records: you may only add them', statusCode: 403 });
    await this.prisma.appImport.update({ where: { id }, data: { status: 'running', done: 0, report: undefined } });
    // in the background: each row its own write (refused or not on its own), the progress kept as it goes
    void this.work(actor, id, meta).catch(async (err) => {
      this.log.error(`import ${id}: ${(err as Error).message}`);
      await this.prisma.appImport.update({ where: { id }, data: { status: 'failed', report: { error: String((err as Error).message).slice(0, 500) } } });
    });
    return { id, status: 'running' };
  }

  private async work(actor: Actor, id: string, meta: EntityMeta & { import: ImportRules }) {
    const imp = await this.prisma.appImport.findUniqueOrThrow({ where: { id } });
    const rows = await this.prepare(meta, actor, imp);
    let created = 0;
    let updated = 0;
    const failed: { row: number; message: string }[] = [];
    for (const [i, r] of rows.entries()) {
      if (r.errors.length) failed.push({ row: r.row, message: r.errors.map((e) => `${e.field}: ${e.message}`).join('; ') });
      else {
        try {
          if (r.id) {
            const data = { ...r.data };
            if (meta.version) data._ifUnchangedSince = new Date(((await this.crud.detail(meta, actor, r.id)) as { updatedAt: string | Date }).updatedAt).toISOString();
            await this.crud.update(meta, actor, r.id, data);
            updated++;
          } else {
            await this.crud.create(meta, actor, r.data);
            created++;
          }
        } catch (err) {
          const resp = err instanceof HttpException ? err.getResponse() : null;
          const m = typeof resp === 'string' ? resp : ((resp as { message?: unknown } | null)?.message ?? (err as Error).message);
          failed.push({ row: r.row, message: Array.isArray(m) ? m.join('; ') : String(m) });
        }
      }
      if (i % 25 === 24) await this.prisma.appImport.update({ where: { id }, data: { done: i + 1 } });
    }
    await this.prisma.appImport.update({ where: { id }, data: { status: 'done', done: rows.length, report: { created, updated, failed: failed.slice(0, 500), failedCount: failed.length } } });
  }

  async status(actor: Actor, id: string) {
    const { imp } = await this.mine(actor, id);
    return { id: imp.id, entity: imp.entity, fileName: imp.fileName, status: imp.status, total: imp.total, done: imp.done, report: imp.report, createdAt: imp.createdAt };
  }
}

@Controller('imports')
export class ImportsController {
  constructor(private imports: ImportsService) {}

  @Post(':entity')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_MB * 1024 * 1024 } }))
  upload(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @UploadedFile() file: Upload | undefined) {
    return this.imports.upload(u, entity, file);
  }
  @Post(':id/check') check(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() b: any) {
    return this.imports.check(u, id, b ?? {});
  }
  @Post(':id/run') run(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.imports.run(u, id);
  }
  @Get(':id') status(@CurrentUser() u: AuthUser, @Param('id') id: string) {
    return this.imports.status(u, id);
  }
}
