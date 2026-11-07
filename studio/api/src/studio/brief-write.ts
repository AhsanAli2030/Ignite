import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { Brief as BriefRow, Prisma } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { PatchConflict, REMOVE_CONFLICT, type BriefPatch } from './shared';

const BUSY = 'Studio is changing this brief right now. Try again in a moment.';
const TRIES = 3;

/** The patches of a PATCH /brief body, checked: `set` (the default) and `remove` are the ops there are. */
export function parsePatches(raw: unknown[]): BriefPatch[] {
  return raw.map((x) => {
    const p = x as { op?: unknown; path?: unknown; value?: unknown; match?: unknown } | null;
    if (!p || typeof p.path !== 'string') throw new BadRequestException('Each patch needs a path and a value');
    if (p.op === 'remove') {
      const { match } = p;
      if (match === undefined) return { op: 'remove', path: p.path };
      if (typeof match !== 'string') throw new BadRequestException('A removal’s match is the words of what it removes');
      return { op: 'remove', path: p.path, match };
    }
    if (p.op !== undefined && p.op !== 'set') throw new BadRequestException('A patch is a set or a remove');
    return { path: p.path, value: p.value };
  });
}

/** A change that could not be applied, in the words of the API: a removal that found nothing is a 409, anything else the Brief refuses is a 400. */
export function refuseChange(e: unknown): never {
  if (e instanceof PatchConflict) throw new ConflictException(REMOVE_CONFLICT);
  const why = e instanceof z.ZodError
    ? e.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'brief'}: ${i.message}`).join('; ')
    : e instanceof Error ? e.message.slice(0, 300) : '';
  throw new BadRequestException(`That change doesn’t fit the brief${why ? ` — ${why}` : ''}`);
}

/**
 * Writes a change to the working Brief of a project: its latest version while unapproved, or the next version after approval.
 * `build` turns the latest stored row into what is stored (it applies the change, so it throws what `refuseChange` words).
 *
 * The write is refused when another writer got there first: an unapproved version is written only if `rev` is still what
 * `build` read (the write adds one), a new version only if its number is free. The change is then built again on the
 * latest, so an interview turn and a person's edit both land and neither overwrites the other. After three tries the
 * Brief is too busy and the change is refused as busy.
 */
export async function writeBrief<T>(
  db: Pick<PrismaService, 'brief'>,
  projectId: string,
  build: (cur: BriefRow) => { next: T; json: Prisma.InputJsonValue; coverage: number },
): Promise<{ row: BriefRow; next: T }> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const cur = await db.brief.findFirst({ where: { projectId }, orderBy: { version: 'desc' } });
    if (!cur) throw new NotFoundException('This project has no brief');
    const { next, json, coverage } = build(cur);
    if (cur.approvedAt) {
      try {
        return { row: await db.brief.create({ data: { projectId, version: cur.version + 1, data: json, coverage } }), next };
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002') throw e;   // the next version was made first: build on it
      }
    } else {
      const { count } = await db.brief.updateMany({ where: { id: cur.id, rev: cur.rev }, data: { data: json, coverage, rev: { increment: 1 } } });
      if (count) return { row: { ...cur, data: json as Prisma.JsonValue, coverage, rev: cur.rev + 1 }, next };
    }
  }
  throw new ServiceUnavailableException(BUSY);
}
