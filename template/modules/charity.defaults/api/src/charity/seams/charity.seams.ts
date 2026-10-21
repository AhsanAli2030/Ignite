/**
 * [owned] Bespoke API-side (server-only) seam functions for the
 * "charity" module. Scaffolded once by `module:gen`; never regenerated
 * or overwritten, so it's yours to fill in and keep.
 *
 * The generated services import the compute* functions below — one per
 * `computed` field. Each is called inside the entity's write
 * transaction, so whatever it returns is what gets stored.
 */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { TxClient } from '../../common/tx';
import type { DonationCreateDto } from '../charity.schema';

/** Campaign states a gift may be recorded against. CLOSED stays open for
 *  late-arriving gifts (a cheque posted before the end date); DRAFT has not
 *  started taking money and CANCELLED never will. */
const ACCEPTS_GIFTS = new Set(['ACTIVE', 'CLOSED']);

/**
 * Issues the donation's receipt number: `DN-<year>-<5-digit sequence>`,
 * sequential per calendar year so a receipt book reads in order.
 *
 * Called on create AND on every update (the generated update path recomputes
 * computed fields from the stored row merged with the patch). On update the
 * merged row already carries its number, which is returned unchanged — a
 * receipt number, once issued, never moves.
 *
 * On create it is also the only [owned] hook that runs inside the create
 * transaction, so it is where "only record gifts against a campaign that is
 * taking them" is enforced (the def has no create-time guard).
 *
 * Two concurrent creates can compute the same next number; the column is
 * @unique, so the second write fails loudly rather than issuing a duplicate.
 */
// @intent: Derive Donation.receiptNumber on the server. It is stripped from the create/update payload, so whatever this returns is what gets stored.
export async function computeDonationReceiptNumber(dto: DonationCreateDto, tx: TxClient): Promise<string> {
  // On update `dto` is the stored row merged with the patch (cast to the
  // create DTO by the generated service), so it carries the issued number.
  const issued = (dto as unknown as Record<string, unknown>).receiptNumber;
  if (typeof issued === 'string' && issued.length > 0) return issued;

  const campaign = await tx.campaign.findUnique({
    where: { id: dto.campaignId },
    select: { title: true, state: true },
  });
  if (!campaign) throw new NotFoundException(`Campaign ${dto.campaignId} not found`);
  if (!ACCEPTS_GIFTS.has(campaign.state)) {
    throw new BadRequestException(
      `"${campaign.title}" is ${campaign.state.toLowerCase()} — gifts can only be recorded against an active or closed campaign`,
    );
  }

  const prefix = `DN-${new Date().getUTCFullYear()}-`;
  const last = await tx.donation.findFirst({
    where: { receiptNumber: { startsWith: prefix } },
    orderBy: { receiptNumber: 'desc' },
    select: { receiptNumber: true },
  });
  const next = last ? Number(last.receiptNumber.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(next).padStart(5, '0')}`;
}
