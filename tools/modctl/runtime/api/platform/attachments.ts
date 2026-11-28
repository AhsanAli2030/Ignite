/**
 * Files on records, in chat messages, or staged by a form (`AppAttachment`).
 *
 * Unlike the plain `/uploads` key store, every file here knows what it belongs to, and reading it is checked against
 * that: its uploader, a member of its conversation, or someone who may see its record (the same role and ownership
 * checks as the record's own page). Anyone else gets a 404, as if it weren't there.
 *
 * What a file is gets read from its first bytes, never trusted from its name or the browser: images, PDF, office
 * documents, plain text, archives and audio/video. SVG and HTML are never accepted (they can carry script).
 * Files sit under `<upload root>/att/`, which the open `/uploads/:key` route can't reach.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  PayloadTooLargeException,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { uploadRoot } from '../common/storage';
import { PrismaService } from '../prisma/prisma.service';
import { Clock } from './clock';
import { fxOf } from './fx';
import { LiveBus } from './live';
import { AppRegistry } from './registry';
import { ScopeService } from './scope';
import { TX_OPTS, afterCommit, withTxRetry } from './tx';
import type { Actor, EntityMeta, FieldMeta, Tx } from './types';
import { imageSize } from './value-utils';

interface MulterFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export type FileKind = 'image' | 'pdf' | 'office' | 'text' | 'archive' | 'media';

const KEY_RE = /^[a-f0-9-]{36}(\.[a-z0-9]{1,8})?$/;
const STAGE_RE = /^[A-Za-z0-9_-]{8,64}$/;
const HARD_MAX_MB = Number(process.env.ATTACH_HARD_MAX_MB ?? 200);
const DEFAULT_MB = Number(process.env.ATTACH_MAX_MB ?? 20);
const STAGE_TTL_MS = 24 * 3600_000;

/** What a file is, from its bytes (and, for zip-based office files, its name). Null: not something we keep. */
export function sniff(buf: Buffer, name: string): { kind: FileKind; mime: string } | null {
  const ext = extname(name).toLowerCase();
  // a program or script by its name is never taken, whatever its bytes look like (QA 2026-11-28: a text file named
  // "virus.exe" was stored, and would be downloaded as virus.exe)
  if (/^\.(exe|msi|bat|cmd|com|scr|pif|cpl|sh|bash|ps1|psm1|vbs|vbe|wsf|jar|apk|app|dmg|dll|so|dylib|bin|run|php|jsp|asp|aspx)$/.test(ext)) return null;
  const at = (i: number, ...bytes: number[]) => bytes.every((b, k) => buf[i + k] === b);
  const ascii = (i: number, s: string) => buf.subarray(i, i + s.length).toString('latin1') === s;
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { kind: 'image', mime: 'image/png' };
  if (at(0, 0xff, 0xd8, 0xff)) return { kind: 'image', mime: 'image/jpeg' };
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return { kind: 'image', mime: 'image/gif' };
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return { kind: 'image', mime: 'image/webp' };
  if (ascii(4, 'ftypavif')) return { kind: 'image', mime: 'image/avif' };
  if (ascii(0, '%PDF-')) return { kind: 'pdf', mime: 'application/pdf' };
  if (at(0, 0x50, 0x4b, 0x03, 0x04)) {
    const office: Record<string, string> = {
      '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      '.odt': 'application/vnd.oasis.opendocument.text',
      '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
      '.odp': 'application/vnd.oasis.opendocument.presentation',
    };
    if (office[ext]) return { kind: 'office', mime: office[ext] };
    return { kind: 'archive', mime: 'application/zip' };
  }
  if (at(0, 0xd0, 0xcf, 0x11, 0xe0)) {
    const legacy: Record<string, string> = { '.doc': 'application/msword', '.xls': 'application/vnd.ms-excel', '.ppt': 'application/vnd.ms-powerpoint' };
    return legacy[ext] ? { kind: 'office', mime: legacy[ext] } : null;
  }
  if (at(0, 0x1f, 0x8b)) return { kind: 'archive', mime: 'application/gzip' };
  if (at(0, 0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)) return { kind: 'archive', mime: 'application/x-7z-compressed' };
  if (ascii(4, 'ftyp')) return { kind: 'media', mime: ascii(8, 'qt') ? 'video/quicktime' : 'video/mp4' };
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return { kind: 'media', mime: 'video/webm' };
  if (ascii(0, 'ID3') || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { kind: 'media', mime: 'audio/mpeg' };
  if (ascii(0, 'RIFF') && ascii(8, 'WAVE')) return { kind: 'media', mime: 'audio/wav' };
  if (ascii(0, 'OggS')) return { kind: 'media', mime: 'audio/ogg' };
  // plain text: valid UTF-8, no NUL, and not markup a browser would run
  const head = buf.subarray(0, 4096);
  if (head.includes(0)) return null;
  const text = head.toString('utf8');
  if (text.includes('�')) return null;
  if (/^\s*<(\?xml|!doctype|html|svg|script)/i.test(text) || ['.html', '.htm', '.svg', '.xml', '.xhtml', '.js', '.mjs'].includes(ext)) return null;
  const textMime: Record<string, string> = { '.csv': 'text/csv', '.md': 'text/markdown', '.json': 'application/json' };
  return { kind: 'text', mime: textMime[ext] ?? 'text/plain' };
}

/** Where the bytes of a key live; refuses anything that isn't one of our keys. */
function pathOf(key: string): string {
  if (!KEY_RE.test(key)) throw new BadRequestException({ message: 'invalid file key', statusCode: 400 });
  const root = resolve(uploadRoot(), 'att');
  const full = resolve(root, key);
  if (!full.startsWith(root + sep)) throw new BadRequestException({ message: 'invalid file key', statusCode: 400 });
  return full;
}

const notFound = () => new NotFoundException({ message: 'File not found', statusCode: 404 });

type Row = { id: string; key: string; name: string; size: number; mime: string; kind: string; uploaderId: string | null; entity: string | null; recordId: string | null; messageId: string | null; stage: string | null; field?: string | null; width?: number | null; height?: number | null; createdAt: Date };

/** What a file field takes: images for image and signature fields, documents and images for a plain file field. */
function fieldRules(f: FieldMeta): { accept: readonly string[]; maxMb: number } {
  const image = f.kind === 'image' || f.kind === 'signature';
  if (f.kind === 'video') return { accept: f.accept ?? ['media'], maxMb: f.maxMb ?? 200 };
  if (f.kind === 'audio') return { accept: f.accept ?? ['media'], maxMb: f.maxMb ?? 50 };
  if (f.kind === 'pdf') return { accept: f.accept ?? ['pdf'], maxMb: f.maxMb ?? 30 };
  return { accept: f.accept ?? (image ? ['image'] : ['image', 'pdf', 'office', 'text']), maxMb: f.maxMb ?? (image ? 10 : 20) };
}

@Injectable()
export class AttachmentService implements OnModuleInit, OnModuleDestroy {
  /** Set by the chat service: may this person read files of this message? */
  messageReader?: (tx: Tx | PrismaService, userId: string, messageId: string) => Promise<boolean>;
  /** Set by the chat service: what this person may send into this conversation (null: nothing, they aren't in it). */
  chatRules?: (userId: string, conversationId: string) => Promise<{ accept: readonly string[]; maxMb: number } | null>;
  private sweeper?: NodeJS.Timeout;

  constructor(private prisma: PrismaService, private registry: AppRegistry, private scope: ScopeService, private live: LiveBus, private clock: Clock) {}

  onModuleInit(): void {
    // staged files nobody claimed within a day: the form was abandoned
    this.sweeper = setInterval(() => void this.sweep().catch((e) => console.warn('[attachments] sweep', e?.message)), 10 * 60_000);
    this.sweeper.unref?.();
  }

  onModuleDestroy(): void {
    if (this.sweeper) clearInterval(this.sweeper);
  }

  async sweep(): Promise<number> {
    const old = await this.prisma.appAttachment.findMany({ where: { stage: { not: null }, createdAt: { lt: new Date(Date.now() - STAGE_TTL_MS) } }, select: { id: true, key: true }, take: 500 });
    if (!old.length) return 0;
    await this.prisma.appAttachment.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    for (const o of old) void this.unlink(o.key);
    return old.length;
  }

  rules(entity: string): NonNullable<EntityMeta['attachments']> & { meta: EntityMeta } {
    const meta = this.registry.entities.get(entity);
    if (!meta?.attachments) throw notFound();
    return { ...meta.attachments, meta };
  }

  /** The record, if this person may see it (its page's role and ownership checks). */
  private async seeRecord(tx: Tx | PrismaService, meta: EntityMeta, recordId: string, actor: Actor): Promise<Record<string, unknown>> {
    if (!meta.access.detail.includes(actor.role) && !meta.access.list.includes(actor.role)) throw notFound();
    const row = await (tx as any)[meta.delegate].findUnique({ where: { id: recordId } });
    if (!row) throw notFound();
    try {
      await this.scope.assertCanSee(tx as Tx, meta, row, actor);
    } catch {
      throw notFound();
    }
    return row;
  }

  private mayAdd(meta: EntityMeta, actor: Actor): boolean {
    const r = meta.attachments!;
    if (r.add.length) return r.add.includes(actor.role);
    // by default: whoever may change the record, or owns it (a customer adding photos to their own claim)
    return meta.access.update.includes(actor.role) || this.scope.isScoped(meta, actor) || meta.access.create.includes(actor.role);
  }

  async canRead(tx: Tx | PrismaService, a: Row, actor: Actor): Promise<boolean> {
    if (a.uploaderId === actor.id) return true;
    if (a.messageId) return !!(await this.messageReader?.(tx, actor.id, a.messageId));
    if (a.entity && a.recordId) {
      const meta = this.registry.entities.get(a.entity);
      if (!meta) return false;
      // A4: a file field the reader may not see is not theirs to open either
      if (a.field && this.scope.hiddenFor(meta, actor).includes(a.field)) return false;
      try {
        await this.seeRecord(tx, meta, a.recordId, actor);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  /** A visitor (no session): only a file in a public field of a record visitors may see (a listing's photo). */
  async canReadPublic(a: Row): Promise<boolean> {
    if (!a.entity || !a.recordId || !a.field) return false;
    const meta = this.registry.entities.get(a.entity);
    const pub = meta?.public;
    if (!meta || !pub || !(a.field in pub.select)) return false;
    const row = await (this.prisma as any)[meta.delegate].findFirst({ where: { AND: [fxOf(this.registry, this.clock).resolve(pub.where), { id: a.recordId }] }, select: { id: true } });
    return !!row;
  }

  /**
   * A file for a record's file field (`photo: "image"`): it waits, the uploader's, until a create or an update of
   * that entity names it in the field (then it becomes the record's). Abandoned uploads go after a day.
   */
  private async uploadForField(actor: Actor, file: MulterFile, entity: string, field: string, recordId?: string) {
    const meta = this.registry.entities.get(entity);
    const f = meta?.fields[field];
    if (!meta || !f || !(f.type === 'file' || (f.type === 'list' && f.of === 'file'))) throw notFound();
    const owner = this.scope.isScoped(meta, actor);
    if (!meta.access.create.includes(actor.role) && !meta.access.update.includes(actor.role) && !owner) throw new ForbiddenException({ message: 'You are not allowed to add files here', statusCode: 403 });
    if ((meta.locked?.[actor.role] ?? []).includes(field)) throw new ForbiddenException({ message: `You can't set ${field}`, statusCode: 403 });
    if (recordId) await this.seeRecord(this.prisma, meta, recordId, actor);
    const name = (file.originalname || 'file').slice(-200);
    const { accept, maxMb } = fieldRules(f);
    if (file.size > Math.min(maxMb, HARD_MAX_MB) * 1024 * 1024) throw new PayloadTooLargeException({ message: `${name} is larger than ${maxMb} MB`, statusCode: 413 });
    const what = sniff(file.buffer, name);
    if (!what || (!accept.includes(what.kind) && !accept.includes('any'))) throw new BadRequestException({ message: `${name} isn't a kind of file ${field} takes (${accept.join(', ')})`, statusCode: 400 });
    // a person can't park unlimited files: at most 50 waiting uploads each
    if ((await this.prisma.appAttachment.count({ where: { uploaderId: actor.id, stage: 'field' } })) >= 50) throw new BadRequestException({ message: 'Too many files waiting to be saved; save the form first', statusCode: 400 });
    const size = what.kind === 'image' ? imageSize(file.buffer) : null;
    const key = `${randomUUID()}${extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 9)}`;
    await mkdir(resolve(uploadRoot(), 'att'), { recursive: true });
    await writeFile(pathOf(key), file.buffer);
    try {
      const row = await this.prisma.appAttachment.create({ data: { key, name, size: file.size, mime: what.mime, kind: what.kind, uploaderId: actor.id, entity, field, stage: 'field', ...(size ? { width: size.width, height: size.height } : {}) } });
      return { ...this.view(row), width: row.width, height: row.height, field };
    } catch (err) {
      void this.unlink(key);
      throw err;
    }
  }

  async upload(actor: Actor, file: MulterFile | undefined, target: { entity?: string; recordId?: string; stage?: string; chat?: string; field?: string }) {
    if (file && target.entity && target.field) return this.uploadForField(actor, file, target.entity, target.field, target.recordId);
    if (!file) throw new BadRequestException({ message: 'No file (expected the multipart field "file")', statusCode: 400 });
    const name = (file.originalname || 'file').slice(-200);
    let maxMb = DEFAULT_MB;
    let accept: readonly string[] = ['image', 'pdf'];
    let max = 20;
    let place: { entity?: string; recordId?: string; stage?: string } = {};
    if (target.chat) {
      // a chat file waits under the conversation's stage until its message is sent
      const rules = await this.chatRules?.(actor.id, target.chat);
      if (!rules) throw notFound();
      ({ accept, maxMb } = rules);
      max = 10;
      place = { stage: `chat-${target.chat}`.slice(0, 64) };
    } else {
      if (!target.entity) throw new BadRequestException({ message: 'Say what the file belongs to: entity and recordId, or entity and stage', statusCode: 400 });
      const r = this.rules(target.entity);
      maxMb = r.maxMb ?? maxMb;
      accept = r.accept;
      max = r.max;
      if (target.recordId) {
        await this.seeRecord(this.prisma, r.meta, target.recordId, actor);
        if (!this.mayAdd(r.meta, actor)) throw new ForbiddenException({ message: 'You are not allowed to add files here', statusCode: 403 });
        place = { entity: target.entity, recordId: target.recordId };
      } else if (target.stage) {
        if (!STAGE_RE.test(target.stage)) throw new BadRequestException({ message: 'invalid stage', statusCode: 400 });
        if (!r.meta.access.create.includes(actor.role) && !this.mayAdd(r.meta, actor)) throw new ForbiddenException({ message: 'You are not allowed to add files here', statusCode: 403 });
        place = { entity: target.entity, stage: target.stage };
      } else throw new BadRequestException({ message: 'recordId or stage is required', statusCode: 400 });
    }
    if (file.size > Math.min(maxMb, HARD_MAX_MB) * 1024 * 1024) throw new PayloadTooLargeException({ message: `${name} is larger than ${maxMb} MB`, statusCode: 413 });
    const what = sniff(file.buffer, name);
    if (!what || (!accept.includes(what.kind) && !accept.includes('any'))) {
      throw new BadRequestException({ message: `${name} isn't a kind of file you can add here (${accept.join(', ')})`, statusCode: 400 });
    }
    const countWhere = place.recordId ? { entity: place.entity, recordId: place.recordId, field: null } : { stage: place.stage, uploaderId: actor.id };
    if ((await this.prisma.appAttachment.count({ where: countWhere })) >= max) throw new BadRequestException({ message: `At most ${max} files here`, statusCode: 400 });
    const key = `${randomUUID()}${extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 9)}`;
    const path = pathOf(key);
    await mkdir(resolve(uploadRoot(), 'att'), { recursive: true });
    await writeFile(path, file.buffer);
    try {
      const row = await this.prisma.appAttachment.create({ data: { key, name, size: file.size, mime: what.mime, kind: what.kind, uploaderId: actor.id, ...place } });
      if (place.recordId && place.entity) this.live.touched(`${place.entity}`);
      return this.view(row);
    } catch (err) {
      void this.unlink(key);
      throw err;
    }
  }

  view(a: Row) {
    return { id: a.id, name: a.name, size: a.size, mime: a.mime, kind: a.kind, uploaderId: a.uploaderId, entity: a.entity, recordId: a.recordId, messageId: a.messageId, createdAt: a.createdAt, url: `/apis/v1/attachments/${a.id}/file` };
  }

  async list(actor: Actor, q: { entity?: string; recordId?: string; stage?: string; messageId?: string }) {
    let where: Record<string, unknown>;
    if (q.entity && q.recordId) {
      await this.seeRecord(this.prisma, this.rules(q.entity).meta, q.recordId, actor);
      // a record's attachments (its file fields' files show in those fields)
      where = { entity: q.entity, recordId: q.recordId, field: null };
    } else if (q.stage) where = { stage: q.stage, uploaderId: actor.id };
    else if (q.messageId) {
      if (!(await this.messageReader?.(this.prisma, actor.id, q.messageId))) throw notFound();
      where = { messageId: q.messageId };
    } else throw new BadRequestException({ message: 'entity and recordId, stage or messageId', statusCode: 400 });
    const rows = await this.prisma.appAttachment.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 200 });
    const people = await this.names(rows.map((r) => r.uploaderId));
    return rows.map((r) => ({ ...this.view(r), uploaderName: r.uploaderId ? (people.get(r.uploaderId) ?? null) : null }));
  }

  async names(ids: (string | null)[]): Promise<Map<string, string>> {
    const want = [...new Set(ids.filter((x): x is string => !!x))];
    if (!want.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: want } }, select: { id: true, firstName: true, lastName: true } });
    return new Map(users.map((u) => [u.id, `${u.firstName ?? ''} ${u.lastName ?? ''}`.trim()]));
  }

  async open(actor: Actor | undefined, id: string): Promise<Row> {
    const a = await this.prisma.appAttachment.findUnique({ where: { id } });
    if (!a || !(actor ? await this.canRead(this.prisma, a, actor) : await this.canReadPublic(a))) throw notFound();
    return a;
  }

  async remove(actor: Actor, id: string): Promise<void> {
    const a = await this.prisma.appAttachment.findUnique({ where: { id } });
    if (!a || !(await this.canRead(this.prisma, a, actor))) throw notFound();
    // a file field's file goes when the field no longer holds it (an update), not on its own
    if (a.field && a.recordId) throw new BadRequestException({ message: `Clear ${a.field} on the record to remove this file`, statusCode: 400 });
    let allowed = a.uploaderId === actor.id;
    if (!allowed && a.entity && !a.messageId) {
      const meta = this.registry.entities.get(a.entity);
      const r = meta?.attachments;
      allowed = !!meta && !!r && (r.remove === 'uploader' ? meta.access.update.includes(actor.role) : r.remove.includes(actor.role));
    }
    if (!allowed) throw new ForbiddenException({ message: 'Only whoever added this file can remove it', statusCode: 403 });
    await this.prisma.appAttachment.delete({ where: { id } });
    void this.unlink(a.key);
    if (a.entity && a.recordId) this.live.touched(a.entity);
  }

  /** `POST /attachments/claim`: a procedure's form hands its staged files to the record it made. */
  async claimChecked(actor: Actor, stage: string, entity: string, recordId: string): Promise<number> {
    const r = this.rules(entity);
    await this.seeRecord(this.prisma, r.meta, recordId, actor);
    if (!this.mayAdd(r.meta, actor)) throw new ForbiddenException({ message: 'You are not allowed to add files here', statusCode: 403 });
    return withTxRetry(() => this.prisma.$transaction((tx) => this.claim(tx, actor, stage, entity, recordId), TX_OPTS));
  }

  /** A form's staged files become the new record's, in the same transaction that creates it. Only the caller's own files. */
  async claim(tx: Tx, actor: Actor, stage: string, entity: string, recordId: string): Promise<number> {
    if (!STAGE_RE.test(stage)) throw new BadRequestException({ message: 'invalid stage', statusCode: 400 });
    const { count } = await tx.appAttachment.updateMany({ where: { stage, uploaderId: actor.id, entity }, data: { stage: null, recordId } });
    return count;
  }

  /** A chat message takes the files its sender staged for the conversation. */
  async claimForMessage(tx: Tx, userId: string, conversationId: string, messageId: string, ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const { count } = await tx.appAttachment.updateMany({ where: { id: { in: ids }, uploaderId: userId, stage: `chat-${conversationId}`.slice(0, 64) }, data: { stage: null, messageId } });
    return count;
  }

  /** A record (or message) is being removed: its files go with it, from disk once the removal commits. */
  async dropFor(tx: Tx, where: { entity: string; recordId: string } | { messageId: string }): Promise<void> {
    const rows = await tx.appAttachment.findMany({ where, select: { key: true } });
    if (!rows.length) return;
    await tx.appAttachment.deleteMany({ where });
    afterCommit(async () => {
      for (const r of rows) await this.unlink(r.key);
    });
  }

  async unlink(key: string): Promise<void> {
    try {
      await rm(pathOf(key), { force: true });
    } catch (err) {
      console.warn(`[attachments] could not delete ${key}:`, (err as Error).message);
    }
  }

  serve(a: Row, res: Response, download: boolean): void {
    const path = pathOf(a.key);
    if (!existsSync(path)) throw notFound();
    res.setHeader('Content-Type', a.mime);
    res.setHeader('Content-Length', String(a.size));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    // only images and media show in the page; everything else is a download
    const inline = !download && (a.kind === 'image' || a.kind === 'media' || a.kind === 'pdf');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`);
    if (a.kind === 'pdf') res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    createReadStream(path).pipe(res);
  }
}

@Controller('attachments')
export class AttachmentsController {
  constructor(private files: AttachmentService) {}

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: HARD_MAX_MB * 1024 * 1024 } }))
  upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: MulterFile | undefined,
    @Query('entity') entity?: string,
    @Query('recordId') recordId?: string,
    @Query('stage') stage?: string,
    @Query('chat') chat?: string,
    @Query('field') field?: string,
  ) {
    return this.files.upload(user, file, { entity, recordId, stage, chat, field });
  }

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('entity') entity?: string, @Query('recordId') recordId?: string, @Query('stage') stage?: string, @Query('messageId') messageId?: string) {
    return this.files.list(user, { entity, recordId, stage, messageId });
  }

  /** Signed in: a file the person may see. A visitor: a file in a public field of a public record (a listing's photo). */
  @Public()
  @Get(':id/file')
  async file(@CurrentUser() user: AuthUser | undefined, @Param('id') id: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const a = await this.files.open(user ?? undefined, id);
    this.files.serve(a, res, download === '1');
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.files.remove(user, id);
  }

  /** A procedure's form: the staged files become the record's (CRUD create forms do this themselves with `_stage`). */
  @Post('claim')
  @HttpCode(200)
  async claim(@CurrentUser() user: AuthUser, @Body() body: { stage?: string; entity?: string; recordId?: string }) {
    if (!body?.stage || !body.entity || !body.recordId) throw new BadRequestException({ message: 'stage, entity and recordId', statusCode: 400 });
    return { claimed: await this.files.claimChecked(user, body.stage, body.entity, body.recordId) };
  }
}

