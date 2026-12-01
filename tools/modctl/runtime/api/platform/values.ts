/**
 * The richer field types (D1–D14), between what a client sends, what the database keeps and what a reader gets:
 *
 *   in       a create or update body → Prisma data: decimals rounded to their places, a secret hashed, rich text
 *            cleaned, a point split into its two columns, files checked and bound to the record, a many-to-many
 *            list of ids turned into a `connect`/`set`, lists never null, and the defaults the server works out on
 *            create (`$actor`, `now+P3D`, `today`, `$settings.x`).
 *   out      a row → JSON: decimals as numbers, a point as `{ lat, lng }`, lists never null, secrets never.
 *   stamp    after any write (the write gateway): a slug from its source, a generated code, computed values, a tree's
 *            path, markdown's HTML and the full-text column, written back when they changed.
 *   rollups  after a child row's write: its parents' counts and totals, recounted under a lock on the parent (exact
 *            when two people write at once) and written through the gateway, so the parent's own rules hold.
 *   backfill at start: rows written around the API (the seed, an earlier version of the app) get the same.
 */
import { BadRequestException, ConflictException, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { Prisma } from '../prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ident, param, postgres } from './dialect';
import { afterCommit } from './tx';
import { AppRegistry } from './registry';
import { Runtime } from './runtime';
import type { Actor, EntityMeta, FieldMeta, RollupMeta, StepCtx, Tx } from './types';
import type { WriteCtx } from './write';
import { plainText, slugify } from './value-utils';

export { imageSize, plainText, slugify } from './value-utils';

// A decimal reads as a JSON number everywhere (responses, live events, the audit log): Prisma's Decimal would
// otherwise serialise as a string, and `"72.5" + 1` is not what anyone means. Up to 15 significant digits are exact.
(Prisma.Decimal.prototype as unknown as { toJSON: () => number }).toJSON = function (this: Prisma.Decimal) {
  return this.toNumber();
};
// S9: 64-bit money (`app.money: "int64"`) arrives as a BigInt, which JSON can't write: as a number (exact to 9e15 cents)
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function (this: bigint) {
  return Number(this);
};

type Row = Record<string, any>;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TREE_MAX_DEPTH = 32;
const LIST_MAX = 200;

/** The HTML rich text may hold: formatting, links, lists, tables, images, code, task lists and mentions. No script, no styles, no frames. */
const RICH = {
  allowedTags: ['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'pre', 'code', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'mark', 'sub', 'sup', 'a', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'span', 'div', 'label', 'input', 'figure', 'figcaption'],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    span: ['data-type', 'data-id', 'data-label', 'class'],
    div: ['data-type', 'class'],
    li: ['data-type', 'data-checked'],
    ul: ['data-type'],
    input: ['type', 'checked', 'disabled'],
    code: ['class'],
    pre: ['class'],
    th: ['colspan', 'rowspan'],
    td: ['colspan', 'rowspan'],
    mark: ['data-color'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowProtocolRelative: false,
  transformTags: { a: (tag: string, attribs: Record<string, string>) => ({ tagName: tag, attribs: { ...attribs, rel: 'noopener noreferrer nofollow' } }) },
};

/** An optional package of the app's (rich text, markdown): loaded the first time it is needed. */
function optional<T>(name: string): T | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require(name) as T;
  } catch {
    return null;
  }
}

@Injectable()
export class Values implements OnApplicationBootstrap {
  private readonly log = new Logger('Values');
  private sanitizer?: ((html: string, opts: unknown) => string) | null;
  private marked?: { parse: (md: string, o?: unknown) => string } | null;

  constructor(
    private prisma: PrismaService,
    private registry: AppRegistry,
    private rt: Runtime,
  ) {
    rt.values = this;
  }

  private db(tx: Tx | PrismaService, meta: EntityMeta): any {
    return (tx as any)[meta.delegate];
  }

  private fail(status: 400 | 409, message: string): never {
    if (status === 409) throw new ConflictException({ message, statusCode: 409 });
    throw new BadRequestException({ message, statusCode: 400 });
  }

  // ── small conversions (also called by compiled steps) ─────────────────────

  /** A decimal as a number (Prisma gives a Decimal); null stays null. */
  num(v: unknown): number | null {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : Number(String(v));
    return Number.isFinite(n) ? n : null;
  }

  /** A whole number (half up), for a decimal written to an int or money field. */
  round(v: unknown): number | null {
    const n = this.num(v);
    return n === null ? null : Math.round(n);
  }

  /** A value for a Json column: null becomes the database's NULL (Prisma refuses a bare null). */
  json(v: unknown): unknown {
    return v === null || v === undefined ? Prisma.DbNull : v;
  }

  /** A secret, hashed (bcrypt). An empty one is no secret. */
  hash(v: unknown): string | null {
    if (v === null || v === undefined || v === '') return null;
    return bcrypt.hashSync(String(v), 10);
  }

  /** Does `plain` match the stored hash? */
  verify(plain: unknown, hash: unknown): boolean {
    if (typeof hash !== 'string' || !hash || plain === null || plain === undefined) return false;
    return bcrypt.compareSync(String(plain), hash);
  }

  /** Rich text, cleaned: only formatting survives (no script, no event handlers, no styles). */
  clean(html: unknown): string | null {
    if (html === null || html === undefined) return null;
    if (this.sanitizer === undefined) this.sanitizer = optional<(h: string, o: unknown) => string>('sanitize-html');
    if (!this.sanitizer) throw new Error('rich text needs the sanitize-html package (run app:gen to install it)');
    return this.sanitizer(String(html), RICH);
  }

  /** Markdown as clean HTML. */
  markdown(md: unknown): string | null {
    if (md === null || md === undefined || md === '') return md === '' ? '' : null;
    if (this.marked === undefined) this.marked = optional<{ parse: (m: string, o?: unknown) => string }>('marked');
    if (!this.marked) throw new Error('markdown needs the marked package (run app:gen to install it)');
    return this.clean(this.marked.parse(String(md), { async: false, gfm: true, breaks: true }));
  }

  lat(p: unknown): number | null {
    const v = (p as { lat?: unknown } | null | undefined)?.lat;
    return v === null || v === undefined ? null : Number(v);
  }

  lng(p: unknown): number | null {
    const v = (p as { lng?: unknown } | null | undefined)?.lng;
    return v === null || v === undefined ? null : Number(v);
  }

  /** Today's date in the app's time zone, as stored for a `date` field (midnight UTC). */
  today(offsetMs = 0): Date {
    const at = new Date(this.rt.now().getTime() + offsetMs);
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: this.registry.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
    return new Date(`${ymd}T00:00:00Z`);
  }

  // ── in: a body → Prisma data ──────────────────────────────────────────────

  /**
   * A parsed create/update body (keys are the API's) → the Prisma data, in place. Files are checked here and bound
   * once the record exists (`bindFiles`). On create, defaults the server works out fill what wasn't sent.
   */
  async toData(tx: Tx, meta: EntityMeta, data: Row, op: 'create' | 'update', actor: Actor, recordId?: string): Promise<{ files: { field: string; ids: string[] }[] }> {
    const files: { field: string; ids: string[] }[] = [];
    // A1: a new row goes into the workspace the request works in (never one the client names)
    if (meta.tenant && op === 'create') {
      delete data.workspace;
      if (actor.ws) data.workspaceId = actor.ws;
      else if (!actor.system || !data.workspaceId) throw new BadRequestException({ message: 'Choose a workspace first', statusCode: 400, code: 'NO_WORKSPACE' });
    }
    if (meta.tenant && op === 'update') {
      delete data.workspace;
      delete data.workspaceId;
    }
    for (const [name, f] of Object.entries(meta.fields)) {
      const has = Object.prototype.hasOwnProperty.call(data, name);
      if (op === 'create' && (!has || data[name] === null || data[name] === undefined) && f.dynamicDefault) {
        const v = await this.dynamicDefault(tx, f, actor);
        if (v !== undefined) {
          if (f.type === 'relation') data[f.fk!] = v;
          else data[name] = v;
          continue;
        }
      }
      // a value the DTO cleared (a blank on a field that keeps its default) is left out, not written as null
      if (has && data[name] === undefined) {
        delete data[name];
        continue;
      }
      if (!has) {
        if (op === 'create' && f.type === 'list') data[name] = [];
        continue;
      }
      const v = data[name];
      switch (f.type) {
        case 'decimal':
          data[name] = v === null || v === undefined ? v : new Prisma.Decimal(String(v)).toDecimalPlaces(f.scale ?? 2);
          break;
        case 'secret':
          data[name] = this.hash(v);
          break;
        case 'text':
          if (f.kind === 'richtext') data[name] = this.clean(v);
          break;
        case 'json':
          data[name] = this.json(v);
          break;
        case 'list':
          if (f.of === 'file') {
            const list = Array.isArray(v) ? v : [];
            const resolved = await this.resolveFiles(tx, meta, name, list, actor, recordId);
            data[name] = resolved;
            files.push({ field: name, ids: resolved.map((x) => x.id).filter(Boolean) as string[] });
          } else data[name] = Array.isArray(v) ? [...new Set(v)].slice(0, LIST_MAX) : [];
          break;
        case 'file': {
          if (v === null || v === undefined) {
            data[name] = Prisma.DbNull;
            files.push({ field: name, ids: [] });
            break;
          }
          const [one] = await this.resolveFiles(tx, meta, name, [v], actor, recordId);
          data[name] = one;
          files.push({ field: name, ids: one.id ? [one.id] : [] });
          break;
        }
        case 'geo':
          delete data[name];
          data[`${name}Lat`] = this.lat(v);
          data[`${name}Lng`] = this.lng(v);
          break;
        case 'relation':
          if (f.many) {
            const ids = (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!x);
            data[name] = op === 'create' ? { connect: ids.map((id) => ({ id })) } : { set: ids.map((id) => ({ id })) };
          }
          break;
      }
    }
    return { files };
  }

  /** A compiled `create` step's default for a field it doesn't set (`$actor`, `now+P3D`, a setting). */
  defaultFor(tx: Tx, entity: string, field: string, actor: Actor): Promise<unknown> {
    const f = this.registry.entity(entity).fields[field];
    return f?.dynamicDefault ? this.dynamicDefault(tx, f, actor) : Promise.resolve(undefined);
  }

  private async dynamicDefault(tx: Tx, f: FieldMeta, actor: Actor): Promise<unknown> {
    const d = f.dynamicDefault!;
    if (d.actor) {
      if (actor.system) return undefined;
      if (f.target === 'User') return actor.id;
      // the actor's own profile row (a principal of their role)
      const p = this.registry.principals.get(actor.role);
      if (!p || p.entity !== f.target) return undefined;
      const row = await (tx as any)[p.delegate].findFirst({ where: { [p.userFk]: actor.id }, select: { id: true } });
      return row?.id;
    }
    if (d.setting) {
      const v = this.registry.settings[d.setting];
      return f.type === 'decimal' && v !== undefined ? new Prisma.Decimal(String(v)) : v;
    }
    if (d.base === 'today') return this.today(d.offsetMs ?? 0);
    if (d.base === 'now') return new Date(this.rt.now().getTime() + (d.offsetMs ?? 0));
    return undefined;
  }

  /**
   * The files a body names (`{ id }` from an upload, or the value already stored), as the JSON the column keeps.
   * An uploaded file must be the caller's own, uploaded for this entity's field, or already this record's.
   */
  /** Whether `url` is one of the files this record's field already holds (a form sending back what it was given). */
  private async storedUrl(tx: Tx, meta: EntityMeta, field: string, recordId: string | undefined, url: string): Promise<boolean> {
    if (!recordId) return false;
    const row: Row | null = await this.db(tx, meta)
      .findUnique({ where: { id: recordId }, select: { [field]: true } })
      .catch(() => null);
    const held = row?.[field];
    return (Array.isArray(held) ? held : [held]).some((x) => !!x && typeof x === 'object' && (x as Row).url === url);
  }

  private async resolveFiles(tx: Tx, meta: EntityMeta, field: string, values: unknown[], actor: Actor, recordId?: string): Promise<Row[]> {
    if (values.length > LIST_MAX) this.fail(400, `${field}: at most ${LIST_MAX} files`);
    const out: Row[] = [];
    for (const raw of values) {
      const id = typeof raw === 'string' ? raw : (raw as { id?: unknown } | null)?.id;
      if (typeof id !== 'string' || !id) {
        // a file that lives elsewhere (seed data, an outside link): kept as it is, if it is a web address
        const url = (raw as { url?: unknown } | null)?.url;
        if (typeof url === 'string' && (/^(https?:\/\/|unsplash:|\/(?!\/))/.test(url) || (await this.storedUrl(tx, meta, field, recordId, url)))) {
          out.push({ url, name: String((raw as { name?: unknown }).name ?? url.split('/').pop() ?? 'file').slice(0, 200), mime: String((raw as { mime?: unknown }).mime ?? '') || null });
          continue;
        }
        this.fail(400, `${field}: upload the file first, then send its id`);
      }
      const a = await tx.appAttachment.findUnique({ where: { id } });
      const mine = !!a && a.entity === meta.name && (a.field ?? null) === field && ((recordId && a.recordId === recordId) || (!a.recordId && a.uploaderId === actor.id));
      if (!a || !mine) this.fail(400, `${field}: that file can't be used here (upload it to this field first)`);
      out.push(this.fileJson(a));
    }
    return out;
  }

  /** What a file field keeps about a file: enough to show it without another read. */
  fileJson(a: { id: string; name: string; size: number; mime: string; kind: string; width?: number | null; height?: number | null }): Row {
    return { id: a.id, name: a.name, size: a.size, mime: a.mime, kind: a.kind, url: `/apis/v1/attachments/${a.id}/file`, ...(a.width ? { width: a.width, height: a.height } : {}) };
  }

  /** After the write: the record's files are its own (and a file a field no longer holds is deleted). */
  async bindFiles(tx: Tx, meta: EntityMeta, recordId: string, files: { field: string; ids: string[] }[]): Promise<void> {
    for (const { field, ids } of files) {
      if (ids.length) await tx.appAttachment.updateMany({ where: { id: { in: ids } }, data: { recordId, stage: null } });
      const gone = await tx.appAttachment.findMany({ where: { entity: meta.name, recordId, field, ...(ids.length ? { id: { notIn: ids } } : {}) }, select: { id: true, key: true } });
      if (gone.length) {
        await tx.appAttachment.deleteMany({ where: { id: { in: gone.map((g) => g.id) } } });
        afterCommit(async () => {
          for (const g of gone) await this.rt.files.unlink(g.key);
        });
      }
    }
  }

  // ── out: a row → JSON ─────────────────────────────────────────────────────

  out(meta: EntityMeta, row: Row | null | undefined): Row | null | undefined {
    if (!row || typeof row !== 'object') return row;
    for (const [name, f] of Object.entries(meta.fields)) {
      switch (f.type) {
        case 'decimal':
          if (name in row) row[name] = this.num(row[name]);
          break;
        case 'money':
        case 'int':
          if (typeof row[name] === 'bigint') row[name] = Number(row[name]);
          break;
        case 'list':
          if (name in row && !Array.isArray(row[name])) row[name] = [];
          break;
        case 'secret':
          delete row[name];
          break;
        case 'geo': {
          if (!(`${name}Lat` in row)) break;
          const la = row[`${name}Lat`];
          const lo = row[`${name}Lng`];
          row[name] = la === null || la === undefined || lo === null || lo === undefined ? null : { lat: Number(la), lng: Number(lo) };
          delete row[`${name}Lat`];
          delete row[`${name}Lng`];
          break;
        }
      }
    }
    delete row.searchText;
    return row;
  }

  // ── stamps: what the server keeps on a row ────────────────────────────────

  /** True when rows of this entity carry values the server keeps (slug, code, computed, tree, markdown, search). */
  hasStamps(meta: EntityMeta): boolean {
    return !!(meta.stamps ?? false);
  }

  /** Work out the kept values of a row just written; write back the ones that changed. Returns the row as stored. */
  async stamp(tx: Tx, meta: EntityMeta, row: Row, old: Row | null, ctx?: Partial<StepCtx>): Promise<Row> {
    if (!row?.id || !meta.stamps) return row;
    const patch: Row = {};
    for (const [name, f] of Object.entries(meta.fields)) {
      if (f.kind === 'slug' && (row[name] === null || row[name] === undefined || row[name] === '')) {
        patch[name] = await this.uniqueSlug(tx, meta, name, row[f.from ?? ''] ?? row.id, row.id);
      } else if (f.kind === 'code' && f.type === 'string' && (row[name] === null || row[name] === undefined || row[name] === '')) {
        patch[name] = await this.uniqueCode(tx, meta, name, f.length ?? 8);
      } else if (f.kind === 'markdown' && (row[`${name}Html`] === null || row[`${name}Html`] === undefined || !old || old[name] !== row[name])) {
        const html = this.markdown(row[name]);
        if (html !== row[`${name}Html`]) patch[`${name}Html`] = html;
      }
    }
    // computed values, from the row as it is now
    if (meta.computed) {
      const c = { tx, rt: this.rt, actor: ctx?.actor ?? { id: 'system', role: 'SYSTEM', system: true }, row: { ...row, ...patch }, input: {}, note: null, depth: ctx?.depth ?? 0, cause: ctx?.cause ?? 'stamp' } as StepCtx;
      for (const [name, fn] of Object.entries(meta.computed)) {
        let v = await fn(c);
        const f = meta.fields[name];
        if (f?.type === 'decimal' && v !== null && v !== undefined) v = new Prisma.Decimal(String(v)).toDecimalPlaces(f.scale ?? 4);
        if (f?.type === 'int' || f?.type === 'money') v = v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.round(Number(v));
        if (f?.type === 'string' && v !== null && v !== undefined) v = String(v).slice(0, 191);
        if (!this.same(v, row[name])) patch[name] = v;
        // the next computed value may read this one (a total from the VAT): it sees the new value, not the stored one
        (c.row as Row)[name] = v;
      }
    }
    if (meta.tree) Object.assign(patch, await this.treePatch(tx, meta, { ...row, ...patch }, old));
    if (meta.fulltext?.length) {
      const merged = { ...row, ...patch };
      const text = meta.fulltext
        .map((n) => (meta.fields[n]?.kind === 'richtext' ? plainText(merged[n]) : merged[n] == null ? '' : String(merged[n])))
        .filter(Boolean)
        .join(' \n')
        .slice(0, 1_000_000);
      if (text !== (row.searchText ?? '')) patch.searchText = text;
    }
    if (!Object.keys(patch).length) return row;
    return this.db(tx, meta).update({ where: { id: row.id }, data: patch });
  }

  private same(a: unknown, b: unknown): boolean {
    if (a instanceof Date || b instanceof Date) return a instanceof Date && b instanceof Date && a.getTime() === b.getTime();
    if (a === null || a === undefined || b === null || b === undefined) return (a ?? null) === (b ?? null);
    if (typeof a === 'object' || typeof b === 'object') return String(a) === String(b);
    return a === b;
  }

  private async uniqueSlug(tx: Tx, meta: EntityMeta, field: string, source: unknown, id: string): Promise<string> {
    const base = slugify(source) || slugify(id) || 'item';
    for (let n = 1; n < 50; n++) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      const taken = await this.db(tx, meta).findFirst({ where: { [field]: candidate, id: { not: id } }, select: { id: true } });
      if (!taken) return candidate;
    }
    return `${base}-${id.slice(-6)}`;
  }

  private async uniqueCode(tx: Tx, meta: EntityMeta, field: string, length: number): Promise<string> {
    for (let attempt = 0; attempt < 8; attempt++) {
      let code = '';
      for (let i = 0; i < length; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      const taken = await this.db(tx, meta).findFirst({ where: { [field]: code }, select: { id: true } });
      if (!taken) return code;
    }
    this.fail(409, `Could not make a unique ${field}; try again`);
  }

  /** A generated code for a step (`generate`): unique in that field. */
  code(tx: Tx, entity: string, field: string, length = 8): Promise<string> {
    return this.uniqueCode(tx, this.registry.entity(entity), field, length);
  }

  /**
   * D12: a tree row's place: its path of ancestor ids (`/root/…/self/`) and depth. Moving a row moves its subtree; a
   * row can't go under itself or one of its own descendants.
   */
  private async treePatch(tx: Tx, meta: EntityMeta, row: Row, old: Row | null): Promise<Row> {
    const t = meta.tree!;
    const parentId: string | null = row[t.fk] ?? null;
    const moved = !old || old[t.fk] !== row[t.fk] || !row.treePath;
    if (!moved) return {};
    let parent: Row | null = null;
    if (parentId) {
      if (parentId === row.id) this.fail(409, `A ${meta.name.toLowerCase()} can't be inside itself`);
      parent = await this.db(tx, meta).findUnique({ where: { id: parentId }, select: { id: true, treePath: true, treeDepth: true } });
      if (!parent) this.fail(400, `${t.field}: no such ${meta.name}`);
      if (String(parent.treePath ?? '').includes(`/${row.id}/`)) this.fail(409, `A ${meta.name.toLowerCase()} can't go inside one of its own`);
      if ((parent.treeDepth ?? 0) + 1 >= TREE_MAX_DEPTH) this.fail(409, `At most ${TREE_MAX_DEPTH} levels deep`);
    }
    const path = `${parent?.treePath ?? '/'}${row.id}/`;
    const depth = parent ? (parent.treeDepth ?? 0) + 1 : 0;
    if (path === row.treePath && depth === row.treeDepth) return {};
    const was: string | null = old?.treePath ?? row.treePath ?? null;
    if (was && was !== path) {
      // the subtree follows: every descendant's path starts with the new one (one statement, in this write)
      const table = meta.table ?? meta.name;
      await tx.$executeRawUnsafe(
        postgres()
          ? `UPDATE ${ident(table)} SET "treePath" = $1::text || SUBSTRING("treePath" FROM $2::int), "treeDepth" = "treeDepth" + $3::int WHERE "treePath" LIKE $4::text AND id <> $5::text`
          : `UPDATE \`${table}\` SET treePath = CONCAT(?, SUBSTRING(treePath, ?)), treeDepth = treeDepth + ? WHERE treePath LIKE ? AND id <> ?`,
        path,
        was.length + 1,
        depth - (old?.treeDepth ?? row.treeDepth ?? 0),
        `${was.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
        row.id,
      );
    }
    return { treePath: path, treeDepth: depth };
  }

  // ── rollups: a parent's counts and totals ─────────────────────────────────

  /**
   * Lock the rollup parents a write is about to touch, before it writes: inserting a child share-locks its parent
   * (the foreign key check), so two children written at once would each hold that and wait for the other's lock to
   * recount. Locked first, in id order, they simply take turns.
   */
  async lockParents(tx: Tx, meta: EntityMeta, rows: (Row | null | undefined)[]): Promise<void> {
    if (!meta.feeds?.length) return;
    const want = new Map<string, Set<string>>();
    for (const r of meta.feeds) {
      for (const row of rows) {
        const v = row?.[r.fk];
        if (typeof v !== 'string' || !v) continue;
        if (!want.has(r.parent)) want.set(r.parent, new Set());
        want.get(r.parent)!.add(v);
      }
    }
    for (const [parent, ids] of [...want].sort(([a], [b]) => a.localeCompare(b))) {
      const pm = this.registry.entity(parent);
      for (const id of [...ids].sort()) await tx.$queryRawUnsafe(`SELECT id FROM ${ident(pm.table ?? pm.name)} WHERE id = ${param(1)} FOR UPDATE`, id);
    }
  }

  /** Does writing this entity's rows change some parent's rollup? */
  feeds(meta: EntityMeta): boolean {
    return !!meta.feeds?.length;
  }

  /** A child row was written (or removed: `row` null): recount the rollups of the parents it belongs (or belonged) to. */
  async rollups(tx: Tx, ctx: WriteCtx, meta: EntityMeta, row: Row | null, old: Row | null): Promise<void> {
    if (!meta.feeds?.length) return;
    const byParent = new Map<string, { parent: string; ids: Set<string>; rollups: RollupMeta[] }>();
    for (const r of meta.feeds) {
      const key = r.parent;
      if (!byParent.has(key)) byParent.set(key, { parent: r.parent, ids: new Set(), rollups: [] });
      const g = byParent.get(key)!;
      g.rollups.push(r);
      for (const v of [row?.[r.fk], old?.[r.fk]]) if (typeof v === 'string' && v) g.ids.add(v);
    }
    for (const g of byParent.values()) {
      const pm = this.registry.entity(g.parent);
      // only the rollups whose child key the write touched, or whose counted values changed
      for (const id of [...g.ids].sort()) await this.recount(tx, ctx, pm, id, g.rollups);
    }
  }

  /** Recount some of a parent's rollups (all of them by default) and write what changed through the gateway. */
  async recount(tx: Tx, ctx: WriteCtx, pm: EntityMeta, id: string, only?: RollupMeta[]): Promise<void> {
    const rollups = only ?? pm.rollups ?? [];
    if (!rollups.length) return;
    const table = pm.table ?? pm.name;
    // the parent's row lock first: two children written at once are counted one after the other (read committed)
    const locked = (await tx.$queryRawUnsafe(`SELECT id FROM ${ident(table)} WHERE id = ${param(1)} FOR UPDATE`, id)) as unknown[];
    if (!locked.length) return;
    const current = await this.db(tx, pm).findUnique({ where: { id } });
    if (!current) return;
    const patch: Row = {};
    for (const r of rollups) {
      const v = await this.aggregate(tx, r, id);
      if (!this.same(v, current[r.field])) patch[r.field] = v;
    }
    if (!Object.keys(patch).length) return;
    await this.rt.write.update(tx, { ...ctx, cause: ctx.cause === 'crud' ? 'rollup' : ctx.cause }, pm.name, id, () => this.db(tx, pm).update({ where: { id }, data: patch }), current);
  }

  private async aggregate(tx: Tx | PrismaService, r: RollupMeta, parentId: string): Promise<unknown> {
    const child = this.registry.entity(r.child);
    // P5: a child in the trash no longer counts
    const where = { AND: [{ [r.fk]: parentId }, ...(child.trash ? [{ trashedAt: null }] : []), ...(r.where ? [r.where] : [])] };
    if (r.agg === 'count') return this.db(tx, child).count({ where });
    const a = await this.db(tx, child).aggregate({ where, [`_${r.agg}`]: { [r.childField!]: true } });
    const v = a[`_${r.agg}`]?.[r.childField!];
    if (r.agg === 'sum') return v ?? 0;
    return v ?? null;
  }

  /** Before a row is deleted: the rollup parents its cascade-deleted children feed (they lose those children too). */
  async cascadeParents(tx: Tx, meta: EntityMeta, id: string): Promise<{ parent: string; id: string }[]> {
    const out: { parent: string; id: string }[] = [];
    for (const c of meta.cascades ?? []) {
      const cm = this.registry.entities.get(c.child);
      if (!cm?.feeds?.length) continue;
      for (const r of cm.feeds) {
        if (r.parent === meta.name && r.fk === c.fk) continue;
        const rows: Row[] = await this.db(tx, cm).findMany({ where: { [c.fk]: id }, select: { [r.fk]: true }, distinct: [r.fk], take: 1000 });
        for (const x of rows) if (x[r.fk]) out.push({ parent: r.parent, id: x[r.fk] });
      }
    }
    return out;
  }

  // ── backfill at start ─────────────────────────────────────────────────────

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.APP_BACKFILL === 'off') return;
    try {
      await this.backfill();
    } catch (err) {
      this.log.warn(`backfill: ${(err as Error).message}`);
    }
  }

  /** Rows written around the API get their kept values; every rollup is checked against its children. */
  async backfill(): Promise<{ stamped: number; recounted: number }> {
    let stamped = 0;
    let recounted = 0;
    for (const meta of this.registry.entities.values()) {
      if (!meta.delegate || !meta.stamps) continue;
      const missing: Row[] = [];
      for (const [name, f] of Object.entries(meta.fields)) {
        if (f.kind === 'slug' || (f.kind === 'code' && f.type === 'string') || f.derived === 'computed') missing.push({ [name]: null });
        if (f.kind === 'markdown') missing.push({ [`${name}Html`]: null });
      }
      if (meta.tree) missing.push({ treePath: null });
      if (meta.fulltext?.length) missing.push({ searchText: null });
      if (!missing.length) continue;
      // tree rows go top-down: a row's path needs its parent's
      for (let pass = 0; pass < TREE_MAX_DEPTH + 1; pass++) {
        const where = meta.tree ? { AND: [{ OR: missing }, { OR: [{ [meta.tree.fk]: null }, { [meta.tree.field]: { treePath: { not: null } } }] }] } : { OR: missing };
        const rows: Row[] = await this.db(this.prisma, meta).findMany({ where, take: 200, orderBy: { id: 'asc' } });
        if (!rows.length) break;
        let progressed = 0;
        for (const row of rows) {
          await this.prisma.$transaction(async (tx) => {
            const after = await this.stamp(tx as Tx, meta, row, null);
            if (after !== row) progressed++;
          });
        }
        stamped += progressed;
        if (!progressed) break;
      }
    }
    for (const pm of this.registry.entities.values()) {
      if (!pm.rollups?.length) continue;
      const total = await this.db(this.prisma, pm).count();
      if (total > 20_000) {
        this.log.warn(`backfill: ${pm.name} has ${total} rows; its rollups are kept by writes only`);
        continue;
      }
      for (let skip = 0; skip < total; skip += 500) {
        const rows: Row[] = await this.db(this.prisma, pm).findMany({ select: { id: true, ...Object.fromEntries(pm.rollups.map((r) => [r.field, true])) }, orderBy: { id: 'asc' }, skip, take: 500 });
        for (const row of rows) {
          const patch: Row = {};
          for (const r of pm.rollups) {
            const v = await this.aggregate(this.prisma, r, row.id);
            if (!this.same(v, row[r.field])) patch[r.field] = v;
          }
          if (Object.keys(patch).length) {
            await this.db(this.prisma, pm).update({ where: { id: row.id }, data: patch });
            recounted++;
          }
          // a value worked out from these sums (a balance: owed − paid) is stored too, and seeded rows hold the column's
          // default (0, not null, so the pass above skips them): work it out again from the row as it is now (QA 2026-11-29)
          if (pm.computed && pm.stamps) {
            const full: Row | null = await this.db(this.prisma, pm).findUnique({ where: { id: row.id } });
            if (full) await this.prisma.$transaction(async (tx) => { if ((await this.stamp(tx as Tx, pm, full, null)) !== full) stamped++; });
          }
        }
      }
    }
    if (stamped || recounted) this.log.log(`backfill: ${stamped} row(s) stamped, ${recounted} rollup row(s) recounted`);
    return { stamped, recounted };
  }
}
