import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

/**
 * Employee-scoping helpers shared by the attendance sub-resources (records,
 * status). Extracted from records.service.ts verbatim when the status
 * endpoint needed identical scoping — logic unchanged, just given an explicit
 * `prisma` parameter instead of `this.prisma`.
 */

/** Resolve the caller's own employeeId (the chassis principal carries only id+role). */
export async function employeeIdFor(prisma: PrismaService, user: AuthUser): Promise<string | null> {
  const emp = await prisma.employee.findUnique({ where: { userId: user.id }, select: { id: true } });
  return emp?.id ?? null;
}

/** Read/authorize scope: admins → undefined (org-wide); non-admins → their own employeeId, or a
 * sentinel that matches nothing (never collapse a non-admin to org-wide). */
export async function filterScope(prisma: PrismaService, user: AuthUser): Promise<string | undefined> {
  if (user.role === 'ADMIN') return undefined;
  return (await employeeIdFor(prisma, user)) ?? '__none__';
}

/** Write scope: admins target the client-supplied employeeId; non-admins are forced to their own
 * (any client value is ignored). Server-authoritative. */
export async function writeScope(prisma: PrismaService, user: AuthUser, dtoEmployeeId?: string): Promise<string> {
  if (user.role !== 'ADMIN') {
    const own = await employeeIdFor(prisma, user);
    if (!own) throw new ForbiddenException('Not permitted');
    return own;
  }
  if (!dtoEmployeeId) throw new BadRequestException('employeeId is required');
  return dtoEmployeeId;
}
