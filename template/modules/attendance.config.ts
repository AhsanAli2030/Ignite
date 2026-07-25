import type { ModuleManifest } from '../../tools/modctl/src/types';

/**
 * Attendance — a full-stack module (mirrors eCommerce): employee roster,
 * attendance records, and the working-day calendar. Employees link to
 * existing chassis Users (identity pin); the module never mints Users of
 * its own — the admin Users table stays the only place for that.
 */
export const manifest: ModuleManifest = {
  name: 'attendance',
  description: 'Employee roster, attendance records, and the working-day calendar.',
  uses: ['ui', 'data-table', 'charts', 'common'],
  files: [
    'web/src/app/(app)/attendance/**',
    'web/src/components/attendance/**',
    'web/src/lib/attendance/**',
    'web/src/lib/time.ts',
    'api/src/attendance/**',
    'api/src/common/pagination.ts',
    'api/prisma/schema/attendance.prisma',
    'api/prisma/seed-attendance.ts',
  ],
  pins: {
    identity: [
      { schema: 'api/prisma/schema/auth.prisma', model: 'User', field: 'employee', type: 'Employee?', comment: 'attendance profile' },
    ],
    apiModules: [{ name: 'AttendanceModule', from: './attendance/attendance.module' }],
    nav: [{ export: 'attendanceNav', from: '@/components/attendance/attendance.nav', into: 'moduleNav' }],
    seed: [{ name: 'seedAttendance', from: './seed-attendance', call: 'await seedAttendance(prisma);' }],
    prune: ["DELETE FROM User WHERE email LIKE '%@attendance.demo'"],
    roles: [],
    env: [],
  },
};
