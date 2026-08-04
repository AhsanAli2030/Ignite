import { BadRequestException, ConflictException } from '@nestjs/common';
import type { VendorOnboardingCtx } from '../workflows/vendor-onboarding.machine';

/**
 * [owned] Guard/effect implementations for the "vendorOnboarding" workflow.
 * Scaffolded once by `module:gen` — never regenerated, so it's yours to keep.
 */

// Require a plausible contactEmail and a commission between 0 and 5000 bps.
export async function guardVerify(ctx: VendorOnboardingCtx): Promise<void> {
  const { row } = ctx;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.contactEmail)) {
    throw new BadRequestException(`contactEmail "${row.contactEmail}" is not a valid address`);
  }
  if (row.commissionBasisPoints < 0 || row.commissionBasisPoints > 5000) {
    throw new BadRequestException('commission must be between 0 and 5000 basis points');
  }
}

// Require a note explaining the suspension.
export async function guardSuspend(ctx: VendorOnboardingCtx): Promise<void> {
  if (!ctx.note?.trim()) throw new BadRequestException('A note explaining the suspension is required');
}

// Deactivate every listing belonging to this vendor.
export async function effectSuspend(ctx: VendorOnboardingCtx): Promise<void> {
  await ctx.tx.listing.updateMany({ where: { vendorId: ctx.row.id }, data: { isActive: false } });
}

// Require a note; refuse while unsettled orders remain.
export async function guardClose(ctx: VendorOnboardingCtx): Promise<void> {
  if (!ctx.note?.trim()) throw new BadRequestException('A note is required to close a vendor');
  const open = await ctx.tx.vendorOrder.count({
    where: { vendorId: ctx.row.id, state: { in: ['PLACED', 'ACCEPTED', 'SHIPPED'] } },
  });
  if (open > 0) throw new ConflictException(`${open} order(s) are not settled — settle or cancel them first`);
}
