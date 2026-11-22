import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Brief as BriefRow, Prisma } from '../prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { BRIEF_MOVED, PatchConflict, PatchInvalid, REMOVE_CONFLICT, parseBriefPatches, refusal, type BriefPatch } from './shared';

const BUSY = 'Studio is changing this brief right now. Try again in a moment.';
const TRIES = 3;

/** The patches of a PATCH /brief body, checked (400 with the sentence that fits what is wrong). The mock checks them with the same function. */
export function parsePatches(raw: unknown): BriefPatch[] {
  try {
    return parseBriefPatches(raw);
  } catch (e) {
    if (e instanceof PatchInvalid) throw new BadRequestException(e.message);
    throw e;
  }
}

/** A change that could not be applied, in the words of the API: a removal that found nothing is a 409, anything else the Brief refuses is a 400. */
export function refuseChange(e: unknown): never {
  if (e instanceof PatchConflict) throw new ConflictException(REMOVE_CONFLICT);
  throw new BadRequestException(refusal(e));
}

/**
 * Writes a change to the working Brief of a project: its latest version while unapproved, or the next version after approval.
 * `build` turns the latest stored row into what is stored (it applies the change, so it throws what `refuseChange` words); with `fresh`
 * it is stored as the next version even while the latest is unapproved (a site explored again keeps the brief it had as a version).
 *
 * The write is refused when another writer got there first: an unapproved version is written only if `rev` is still what
 * `build` read (the write adds one), a new version only if its number is free. The change is then built again on the
 * latest, so an interview turn and a person's edit both land and neither overwrites the other. After three tries the
 * Brief is too busy and the change is refused as busy.
 */
export async function writeBrief<T>(
  db: Pick<PrismaService, 'brief'>,
  projectId: string,
  build: (cur: BriefRow) => { next: T; json: Prisma.InputJsonValue; coverage: number; fresh?: boolean },
): Promise<{ row: BriefRow; next: T }> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const cur = await db.brief.findFirst({ where: { projectId }, orderBy: { version: 'desc' } });
    if (!cur) throw new NotFoundException('This project has no brief');
    const { next, json, coverage, fresh } = build(cur);
    if (cur.approvedAt || fresh) {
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

/**
 * Writes what a background job made for one stored version into that version in place, approved or not (the look and demo rows a LOOK job
 * prepared for it): `build` gets the row as it is now and returns what is stored, or null when the row no longer takes it (it changed
 * since, and the result no longer fits). Guarded by `rev` as `writeBrief` is, so an edit that landed first is built on and never undone.
 * False when the row is gone or did not take it; after three tries the Brief is too busy.
 */
export async function writeBriefRow(
  db: Pick<PrismaService, 'brief'>,
  id: string,
  build: (cur: BriefRow) => { json: Prisma.InputJsonValue; coverage: number } | null,
): Promise<boolean> {
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const cur = await db.brief.findUnique({ where: { id } });
    if (!cur) return false;
    const next = build(cur);
    if (!next) return false;
    const { count } = await db.brief.updateMany({ where: { id, rev: cur.rev }, data: { data: next.json, coverage: next.coverage, rev: { increment: 1 } } });
    if (count) return true;
  }
  throw new ServiceUnavailableException(BUSY);
}

/**
 * Approves the brief as `cur`, the row that was linted and counted for coverage. It is approved only if no one has written to it
 * since (`rev` is what `cur` read, and the approval adds one): a turn that landed in between would be approved without ever being
 * checked. A refused approval is a 409 in the person's words; they look at the brief and approve again. An approved version
 * stays as it is.
 */
export async function approveBrief(db: Pick<PrismaService, 'brief'>, cur: BriefRow): Promise<BriefRow> {
  if (cur.approvedAt) return cur;
  const approvedAt = new Date();
  const { count } = await db.brief.updateMany({ where: { id: cur.id, rev: cur.rev, approvedAt: null }, data: { approvedAt, rev: { increment: 1 } } });
  if (!count) throw new ConflictException(BRIEF_MOVED);
  return { ...cur, approvedAt, rev: cur.rev + 1 };
}
