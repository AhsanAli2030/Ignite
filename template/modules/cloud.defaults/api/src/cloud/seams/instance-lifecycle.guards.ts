import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { InstanceLifecycleCtx } from '../workflows/instance-lifecycle.machine';

/**
 * [owned] Guard/effect implementations for the "instanceLifecycle" workflow
 * (module "cloud"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. See ./instance-lifecycle.seams.contract.md.
 *
 * There is deliberately no path from RUNNING straight to TERMINATED — that is
 * enforced structurally by the machine's `from` lists, not by a guard here, so
 * the diagram and the row-actions menu both tell the same story: stop it first.
 */

// Refuse to start an instance whose owning account is not ACTIVE.
// @intent: Refuse to start an instance whose owning account is not ACTIVE — a suspended account must not accrue new compute.
export async function guardStart(ctx: InstanceLifecycleCtx): Promise<void> {
  const account = await ctx.tx.account.findUnique({
    where: { id: ctx.row.accountId },
    select: { name: true, status: true },
  });
  if (!account) throw new NotFoundException('The account for this instance no longer exists');

  if (account.status !== 'ACTIVE') {
    throw new BadRequestException(
      `Account ${account.name} is ${account.status.toLowerCase()} — restore it before starting new compute`,
    );
  }
}

// Detach every volume still attached to this instance and return it to
// AVAILABLE.
//
// `Volume.instance` is `onDelete: SetNull` precisely because storage outlives
// compute. Without this the volumes would keep pointing at a terminated
// instance and stay IN_USE forever — un-attachable, still billed, and invisible
// to anyone looking for free capacity.
// @intent: Detach every volume still attached to this instance and return it to AVAILABLE, so the storage outlives the compute instead of being orphaned IN_USE.
export async function effectTerminate(ctx: InstanceLifecycleCtx): Promise<void> {
  await ctx.tx.volume.updateMany({
    where: { instanceId: ctx.row.id },
    data: { instanceId: null, state: 'AVAILABLE' },
  });
}
