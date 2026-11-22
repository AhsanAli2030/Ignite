/**
 * Work over many records at once, through the same rules as one at a time (every access rule, the write gateway):
 *
 *   POST /bulk/:entity { ids, op: "update" | "delete" | "transition", data?, action?, note? }   P27: an answer per row
 *   GET  /export/:entity?format=csv&<the list's own filters>                                  P13: what the reader may see
 *   GET  /search?q=&limit=                                                                     P10: across every entity
 */
import { BadRequestException, Body, Controller, Get, HttpException, Injectable, Param, Post, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { CrudService } from './crud';
import { AppRegistry } from './registry';
import { ScopeService } from './scope';
import type { Actor, EntityMeta } from './types';
import { WorkflowEngine } from './workflow';

const BULK_MAX = 200;
const EXPORT_MAX = 10_000;

/** A value as one CSV cell: quoted when it must be; dates as ISO; a related row as its label. */
function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  let s: string;
  if (v instanceof Date) s = v.toISOString();
  else if (Array.isArray(v)) s = v.map((x) => (x && typeof x === 'object' ? (labelOf(x) ?? JSON.stringify(x)) : String(x))).join('; ');
  else if (typeof v === 'object') s = labelOf(v) ?? JSON.stringify(v);
  else s = String(v);
  // a cell a spreadsheet would run as a formula starts with a quote mark instead
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function labelOf(o: unknown): string | undefined {
  const r = o as Record<string, unknown>;
  const keys = ['label', 'name', 'title', 'fullName', 'number', 'code', 'email'];
  for (const k of keys) if (typeof r?.[k] === 'string' && r[k]) return r[k] as string;
  if (typeof r?.firstName === 'string') return `${r.firstName} ${r.lastName ?? ''}`.trim();
  return undefined;
}

/** A field's name as a column heading: "budgetCents" is "Budget cents". */
const words = (k: string) => {
  const w = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
};

@Injectable()
export class RecordsService {
  constructor(
    private registry: AppRegistry,
    private crud: CrudService,
    private workflows: WorkflowEngine,
    private scope: ScopeService,
  ) {}

  private meta(path: string): EntityMeta {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path);
    if (!meta) throw new BadRequestException({ message: `No such records: ${path}`, statusCode: 400 });
    return meta;
  }

  /** P27: the same change to many rows; each row is its own write, refused or not on its own. */
  async bulk(actor: Actor, path: string, body: { ids?: unknown; op?: unknown; data?: unknown; action?: unknown; note?: unknown }) {
    const meta = this.meta(path);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((x): x is string => typeof x === 'string'))] : [];
    if (!ids.length) throw new BadRequestException({ message: 'Choose at least one row', statusCode: 400, errors: [{ path: ['ids'], message: 'Choose at least one row' }] });
    if (ids.length > BULK_MAX) throw new BadRequestException({ message: `At most ${BULK_MAX} rows at once`, statusCode: 400, errors: [{ path: ['ids'], message: `At most ${BULK_MAX} rows at once` }] });
    const op = String(body.op ?? '');
    if (!['update', 'delete', 'transition'].includes(op)) throw new BadRequestException({ message: 'op is update, delete or transition', statusCode: 400, errors: [{ path: ['op'], message: 'update, delete or transition' }] });
    const results: { id: string; ok: boolean; status: number; message?: string }[] = [];
    for (const id of ids) {
      try {
        if (op === 'update') {
          const data = body.data && typeof body.data === 'object' ? { ...(body.data as Record<string, unknown>) } : {};
          // a versioned record: this row as it is now (a bulk edit means "set this", whatever changed meanwhile)
          if (meta.version) data._ifUnchangedSince = new Date(((await this.crud.detail(meta, actor, id)) as { updatedAt: string | Date }).updatedAt).toISOString();
          await this.crud.update(meta, actor, id, data);
        } else if (op === 'delete') await this.crud.remove(meta, actor, id);
        else await this.workflows.http(meta.name, id, String(body.action ?? ''), actor, { note: body.note ?? null });
        results.push({ id, ok: true, status: 200 });
      } catch (err) {
        const status = err instanceof HttpException ? err.getStatus() : 500;
        const r = err instanceof HttpException ? err.getResponse() : null;
        const message = typeof r === 'string' ? r : ((r as { message?: unknown } | null)?.message ?? (err as Error).message);
        results.push({ id, ok: false, status, message: Array.isArray(message) ? message.join('; ') : String(message) });
      }
    }
    return { done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, results };
  }

  /** The columns an export has: what the reader may see, as words. */
  private columns(meta: EntityMeta, actor: Actor): { key: string; label: string }[] {
    const hidden = new Set(this.scope.hiddenFor(meta, actor));
    const cols = [{ key: 'id', label: 'Id' }];
    if (meta.numbering) cols.push({ key: meta.numbering.field, label: words(meta.numbering.field) });
    for (const [name, f] of Object.entries(meta.fields)) {
      if (hidden.has(name) || cols.some((c) => c.key === name) || f.type === 'secret' || f.type === 'json' || f.type === 'file') continue;
      cols.push({ key: name, label: words(name) });
    }
    if (meta.workflow) cols.push({ key: 'state', label: 'State' });
    cols.push({ key: 'createdAt', label: 'Created' }, { key: 'updatedAt', label: 'Updated' });
    return cols;
  }

  /** P13: every row the list would show (its filters, its order), up to 10,000, as CSV. */
  async export(actor: Actor, path: string, q: Record<string, string>, res: Response) {
    const meta = this.meta(path);
    const cols = this.columns(meta, actor);
    const rows: Record<string, unknown>[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page = await this.crud.list(meta, actor, { ...q, limit: '200', ...(cursor ? { cursor } : {}) });
      rows.push(...(page.data as Record<string, unknown>[]));
      cursor = page.nextCursor ?? undefined;
      if (!cursor || rows.length >= EXPORT_MAX || !page.data.length) break;
    }
    const csv = [cols.map((c) => cell(c.label)).join(','), ...rows.slice(0, EXPORT_MAX).map((r) => cols.map((c) => cell(r[c.key])).join(','))].join('\r\n');
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${meta.path}-${stamp}.csv"`);
    res.setHeader('Cache-Control', 'private, no-store');
    // a byte-order mark, so a spreadsheet reads the accents right
    res.send(`﻿${csv}\r\n`);
  }

  /** P10: a few matches from every entity the reader may list and search, each with its label. */
  async search(actor: Actor, q: { q?: string; limit?: string }) {
    const text = String(q.q ?? '').trim();
    if (text.length < 2) return { data: [] };
    const per = Math.min(Math.max(Number(q.limit) || 5, 1), 20);
    const out: { entity: string; path: string; id: string; label: string; sub?: string }[] = [];
    for (const meta of this.registry.entities.values()) {
      if (!meta.access.list.includes(actor.role) || actor.deny?.includes(`${meta.name}:list`) || !(meta.search.length || meta.fulltext?.length)) continue;
      try {
        const page = await this.crud.list(meta, actor, { q: text, limit: String(per) });
        for (const r of page.data as Record<string, unknown>[]) {
          const label = meta.label.map((k) => r[k]).filter((x) => x !== null && x !== undefined && x !== '').map(String).join(' · ') || String(r.id);
          out.push({ entity: meta.name, path: meta.path, id: String(r.id), label, ...(meta.workflow && r.state ? { sub: String(r.state) } : {}) });
        }
      } catch {
        // an entity this reader can't search is simply left out
      }
    }
    return { data: out };
  }
}

@Controller()
export class RecordsController {
  constructor(private records: RecordsService) {}

  @Post('bulk/:entity') bulk(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Body() b: any) {
    return this.records.bulk(u, entity, b ?? {});
  }
  @Get('export/:entity') export(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Query() q: Record<string, string>, @Res() res: Response) {
    return this.records.export(u, entity, q, res);
  }
  @Get('search') search(@CurrentUser() u: AuthUser, @Query() q: { q?: string; limit?: string }) {
    return this.records.search(u, q);
  }
}
