/**
 * Reactions on records: a heart under a post, 👍 🎉 under an update. Whoever may open a record may react to it, once per
 * emoji; reacting again takes it back. Counts are per emoji, and say which the reader gave.
 *
 *   GET  /reactions/:entity?ids=a,b,c        counts for many records at once (a feed's page), { [id]: { counts, mine } }
 *   GET  /reactions/:entity/:recordId        { counts: { "❤️": 3 }, mine: ["❤️"] }
 *   POST /reactions/:entity/:recordId { emoji }   toggles the reader's reaction; answers the new counts
 */
import { BadRequestException, Body, Controller, Get, Injectable, NotFoundException, Param, Post, Query } from '@nestjs/common';
import { AuthUser, CurrentUser } from '../../../common/decorators/current-user.decorator';
import { PrismaService } from '../../../prisma/prisma.service';
import { LiveBus } from '../../live';
import { AppRegistry } from '../../registry';
import { ScopeService } from '../../scope';
import type { Actor, EntityMeta } from '../../types';

// one emoji (with its modifiers and joiners), never words
const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Component}|‍|️){1,12}$/u;

type Counts = { counts: Record<string, number>; mine: string[] };

@Injectable()
export class ReactionsService {
  constructor(private prisma: PrismaService, private registry: AppRegistry, private scope: ScopeService, private live: LiveBus) {}

  private meta(path: string): EntityMeta {
    const meta = [...this.registry.entities.values()].find((m) => m.path === path || m.name === path);
    if (!meta) throw new NotFoundException({ message: 'Not found', statusCode: 404 });
    return meta;
  }

  /** The ids among these that this person may open (others are answered as if they weren't there). */
  private async readable(meta: EntityMeta, actor: Actor, ids: string[]): Promise<Set<string>> {
    if (!meta.access.detail.includes(actor.role) && !meta.access.list.includes(actor.role)) return new Set();
    const where = await this.scope.where(this.prisma as never, meta, actor);
    const rows: { id: string; workspaceId?: string }[] = await (this.prisma as any)[meta.delegate].findMany({ where: { AND: [{ id: { in: ids } }, where] }, select: { id: true } });
    return new Set(rows.map((r) => r.id));
  }

  private async countsOf(entity: string, ids: string[], userId: string): Promise<Map<string, Counts>> {
    const out = new Map<string, Counts>(ids.map((id) => [id, { counts: {}, mine: [] }]));
    if (!ids.length) return out;
    const groups = await this.prisma.appReaction.groupBy({ by: ['recordId', 'emoji'], where: { entity, recordId: { in: ids } }, _count: { _all: true } });
    for (const g of groups) out.get(g.recordId)!.counts[g.emoji] = g._count._all;
    const mine = await this.prisma.appReaction.findMany({ where: { entity, recordId: { in: ids }, userId }, select: { recordId: true, emoji: true } });
    for (const m of mine) out.get(m.recordId)!.mine.push(m.emoji);
    return out;
  }

  async many(actor: Actor, path: string, idsCsv: string) {
    const meta = this.meta(path);
    const ids = [...new Set(String(idsCsv ?? '').split(',').filter(Boolean))].slice(0, 200);
    const ok = await this.readable(meta, actor, ids);
    const counts = await this.countsOf(meta.name, [...ok], actor.id);
    return Object.fromEntries(counts);
  }

  async one(actor: Actor, path: string, recordId: string): Promise<Counts> {
    const meta = this.meta(path);
    if (!(await this.readable(meta, actor, [recordId])).has(recordId)) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    return (await this.countsOf(meta.name, [recordId], actor.id)).get(recordId)!;
  }

  async toggle(actor: Actor, path: string, recordId: string, emoji: unknown): Promise<Counts> {
    const meta = this.meta(path);
    if (typeof emoji !== 'string' || !EMOJI.test(emoji)) throw new BadRequestException({ message: 'Pick an emoji', statusCode: 400, errors: [{ path: ['emoji'], message: 'Pick an emoji' }] });
    if (!(await this.readable(meta, actor, [recordId])).has(recordId)) throw new NotFoundException({ message: `${meta.name} not found`, statusCode: 404 });
    const key = { entity_recordId_userId_emoji: { entity: meta.name, recordId, userId: actor.id, emoji } };
    const had = await this.prisma.appReaction.findUnique({ where: key });
    if (had) await this.prisma.appReaction.delete({ where: key });
    else await this.prisma.appReaction.create({ data: { entity: meta.name, recordId, userId: actor.id, emoji, workspaceId: actor.ws ?? null } }).catch(() => undefined);
    this.live.touched(meta.name);
    return (await this.countsOf(meta.name, [recordId], actor.id)).get(recordId)!;
  }
}

@Controller('reactions')
export class ReactionsController {
  constructor(private reactions: ReactionsService) {}

  @Get(':entity') many(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Query('ids') ids = '') {
    return this.reactions.many(u, entity, ids);
  }
  @Get(':entity/:recordId') one(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string) {
    return this.reactions.one(u, entity, recordId);
  }
  @Post(':entity/:recordId') toggle(@CurrentUser() u: AuthUser, @Param('entity') entity: string, @Param('recordId') recordId: string, @Body() b: any) {
    return this.reactions.toggle(u, entity, recordId, b?.emoji);
  }
}
