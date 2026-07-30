import { Prisma } from '@prisma/client';

/**
 * SQL twin of `invalidReason()` in attendance.compute.ts — keep the two in sync.
 * `workedMinutes > 12h` ⇔ round(seconds/60) > 720 ⇔ seconds >= 43230.
 * Expects the AttendanceRecord table aliased as `a`.
 */
export const INVALID_PREDICATE_SQL = Prisma.sql`(a.checkOut <= a.checkIn OR TIMESTAMPDIFF(SECOND, a.checkIn, a.checkOut) >= 43230)`;
