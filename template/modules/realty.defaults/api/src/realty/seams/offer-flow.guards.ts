import { BadRequestException, ConflictException } from '@nestjs/common';
import type { OfferFlowCtx } from '../workflows/offer-flow.machine';

/**
 * [owned] Guard/effect implementations for the "offerFlow" workflow
 * (module "realty"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. The generated offer-flow.service.ts dispatches to these by
 * name; see ./offer-flow.seams.contract.md for what each must do.
 *
 * `guardAccept` and `effectAccept` are two halves of one rule: at most one
 * accepted offer per property. The guard proves no rival has *already* won;
 * the effect closes the rest so none can win afterwards. Both run inside
 * apply's `$transaction`, which is what makes the pair atomic — two agents
 * accepting rival offers on the same property at the same instant cannot both
 * commit.
 */

// Refuse unless financing is approved, and refuse outright if this property
// already has an accepted offer.
// @intent: Refuse unless financing is approved, and refuse outright if this property already has an accepted offer.
export async function guardAccept(ctx: OfferFlowCtx): Promise<void> {
  const { tx, row } = ctx;

  if (!row.financingApproved) {
    throw new BadRequestException('Financing is not approved on this offer — confirm it before accepting');
  }

  const alreadyWon = await tx.offer.findFirst({
    where: { propertyId: row.propertyId, state: 'ACCEPTED' },
    select: { id: true },
  });
  if (alreadyWon) {
    // 409, not 400: nothing about *this* offer is malformed — the world moved.
    throw new ConflictException('Another offer on this property has already been accepted');
  }
}

// Move the property to UNDER_OFFER, and reject every other live offer on it.
// @intent: Move the property to UNDER_OFFER, and reject every other live offer on it so the pipeline cannot show two winners.
export async function effectAccept(ctx: OfferFlowCtx): Promise<void> {
  const { tx, row, actor } = ctx;

  await tx.property.update({
    where: { id: row.propertyId },
    data: { status: 'UNDER_OFFER' },
  });

  const rivals = await tx.offer.findMany({
    where: { propertyId: row.propertyId, state: 'SUBMITTED', id: { not: row.id } },
    select: { id: true },
  });
  if (rivals.length === 0) return;

  await tx.offer.updateMany({
    where: { propertyId: row.propertyId, state: 'SUBMITTED', id: { not: row.id } },
    data: { state: 'REJECTED' },
  });
  // Settled in bulk rather than through offerFlow's own service (a nested
  // apply would open a second transaction), so the history rows those
  // transitions would have written are inserted by hand — otherwise a buyer
  // sees their offer rejected with nothing on record saying why.
  await tx.offerFlowTransition.createMany({
    data: rivals.map((rival) => ({
      offerId: rival.id,
      from: 'SUBMITTED' as const,
      to: 'REJECTED' as const,
      action: 'reject',
      actorId: actor.id,
      note: 'A competing offer on this property was accepted.',
    })),
  });
}

// Refuse unless the offer carries an expiresOn date that has actually passed.
// Expiry is a statement of fact, not a decision — withdraw or reject are the
// transitions for "we are ending this early".
// @intent: Refuse unless the offer carries an expiresOn date that has actually passed.
export async function guardExpire(ctx: OfferFlowCtx): Promise<void> {
  const { expiresOn } = ctx.row;
  if (!expiresOn) {
    throw new BadRequestException('This offer has no expiry date — withdraw or reject it instead');
  }
  // `expiresOn` is `date?` → `@db.Date`, i.e. midnight UTC of that day. The
  // offer stands for the whole of its expiry day, so it lapses the day after.
  const lapsesAt = expiresOn.getTime() + 24 * 60 * 60_000;
  if (Date.now() < lapsesAt) {
    throw new BadRequestException(
      `This offer stands until the end of ${expiresOn.toISOString().slice(0, 10)}`,
    );
  }
}
