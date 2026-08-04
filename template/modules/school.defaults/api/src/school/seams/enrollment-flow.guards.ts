import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EnrollmentFlowCtx } from '../workflows/enrollment-flow.machine';

/**
 * [owned] Guard/effect implementations for the "enrollmentFlow" workflow
 * (module "school"). Scaffolded once by `module:gen` — never regenerated or
 * overwritten. The generated enrollment-flow.service.ts dispatches to these by
 * name; see ./enrollment-flow.seams.contract.md for what each must do.
 */

// Refuse when the class already holds as many ENROLLED students as its
// capacity allows.
//
// The count is read through `ctx.tx`, and that is the whole point: two
// registrars accepting the last place at the same moment both see the same
// pre-transition row, but only one transaction can commit this count. Reading
// through a fresh client instead would let both through and overfill the class.
export async function guardAccept(ctx: EnrollmentFlowCtx): Promise<void> {
  const { tx, row } = ctx;

  const cls = await tx.class.findUnique({
    where: { id: row.classId },
    select: { name: true, capacity: true },
  });
  // The FK is required and cascades, so this is unreachable in practice — but
  // a missing class must not read as "there was room".
  if (!cls) throw new NotFoundException('The class for this enrollment no longer exists');

  const taken = await tx.enrollment.count({
    where: { classId: row.classId, state: 'ENROLLED' },
  });
  if (taken >= cls.capacity) {
    throw new BadRequestException(
      `${cls.name} is full — ${taken} of ${cls.capacity} places taken. Drop someone first, or raise the capacity.`,
    );
  }
}

// Refuse to complete an enrollment that has no grade recorded.
export async function guardComplete(ctx: EnrollmentFlowCtx): Promise<void> {
  if (!ctx.row.grade?.trim()) {
    throw new BadRequestException('Record a grade on this enrollment before completing it');
  }
}

// Require a note with the reason the student left the class.
export async function guardDrop(ctx: EnrollmentFlowCtx): Promise<void> {
  if (!ctx.note?.trim()) {
    throw new BadRequestException('A note with the reason for dropping is required');
  }
}
