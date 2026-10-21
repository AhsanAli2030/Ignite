/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "helpdesk" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write transaction, so
 * whatever it returns is what gets stored.
 *
 * (Import paths are relative to this file's `seams/` folder — `../../common`
 * and `../helpdesk.schema`.)
 */
import type { TxClient } from '../../common/tx';
import type { TicketCreateDto } from '../helpdesk.schema';

/** Resolution targets used when no SlaPolicy row exists for a priority. */
const FALLBACK_RESOLUTION_HOURS: Record<string, number> = {
  URGENT: 4,
  HIGH: 8,
  MEDIUM: 24,
  LOW: 72,
};

const HOUR = 3_600_000;

/**
 * The SLA due time: when the ticket was raised, plus the resolution target the
 * SlaPolicy table sets for its priority.
 *
 * Called on create (the dto has no `createdAt`, so the clock starts now) and on
 * every update, where the generated service passes the stored row merged under
 * the patch — so `createdAt` is the ORIGINAL raise time and a re-prioritised
 * ticket's deadline moves relative to when it was raised, not to the edit.
 * The policy is read through `tx`, inside the same write transaction.
 */
// @intent: Derive Ticket.slaDueAt on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeTicketSlaDueAt(dto: TicketCreateDto, tx: TxClient): Promise<Date> {
  const priority = dto.priority ?? 'MEDIUM';
  const policy = await tx.slaPolicy.findUnique({
    where: { priority },
    select: { resolutionHours: true },
  });
  const hours = policy?.resolutionHours ?? FALLBACK_RESOLUTION_HOURS[priority] ?? 24;

  // Present only on update (the merged stored row); a Date from Prisma there.
  const raisedRaw = (dto as unknown as { createdAt?: Date | string | null }).createdAt;
  const raisedAt = raisedRaw ? new Date(raisedRaw) : new Date();
  const start = Number.isNaN(raisedAt.getTime()) ? Date.now() : raisedAt.getTime();

  return new Date(start + Math.max(0, hours) * HOUR);
}
