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
