import type { ModuleDef } from '../../tools/modctl/src/gen/def';

/**
 * Workforce — shift templates + approved leave, the generated half of the
 * attendance status engine (spec:
 * docs/superpowers/specs/2026-07-30-attendance-status-engine-design.md).
 *
 * First def to exercise two new generator capabilities, added for exactly
 * this module:
 *  - `time` fields (Shift.startTime/endTime) — DateTime @db.Time(0), "HH:mm"
 *    wire format; previously inexpressible in the field vocabulary.
 *  - an EXTERNAL relation (LeaveRequest.employee -> attendance's Employee) —
 *    previously rejected by validateDef (the "Identity Wall"); the
 *    back-reference (`leaveRequests LeaveRequest[]`) is wired into
 *    attendance.prisma via an identity pin, and the form combobox reuses
 *    attendance's existing `{ label, value }[]` options endpoint.
 *
 * LeaveRequest is deliberately minimal (spec D1): a row here IS approved
 * leave — no status/approval workflow, no half-day granularity. Sub-project D
 * adds those on top of this same table. Writes are ADMIN (HR-entered);
 * everyone can read. The Employee->Shift assignment is NOT modeled here:
 * Employee is hand-owned, so it takes a relation-less `shiftId` scalar in
 * attendance.prisma (hand edit), joined manually in the status service —
 * the same pattern records.service.ts's namesFor() already uses.
 */
export const workforce: ModuleDef = {
  name: 'workforce',
  entities: [
    {
      model: 'Shift',
      expose: 'crud',
      audit: true,
      fields: {
        name: 'string!unique',
        startTime: 'time',
        endTime: 'time',
        graceMinutes: 'int=0',
        halfDayThresholdMinutes: 'int',
        minimumMinutes: 'int',
        isOvernight: 'boolean=false',
        active: 'boolean=true',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['name', 'startTime', 'endTime', 'graceMinutes', 'minimumMinutes', 'active'],
        form: [
          'name',
          'startTime',
          'endTime',
          'graceMinutes',
          'halfDayThresholdMinutes',
          'minimumMinutes',
          'isOvernight',
          'active',
        ],
      },
    },
    {
      model: 'LeaveRequest',
      expose: 'crud',
      audit: true,
      fields: {
        employee: {
          relation: 'Employee',
          external: {
            schema: 'api/prisma/schema/attendance.prisma',
            labelFields: ['name'],
            optionsPath: '/attendance/employees/options',
          },
          onDelete: 'Cascade',
        },
        startDate: 'date',
        endDate: 'date',
        reason: 'text?',
      },
      api: {
        list: 'ADMIN|USER',
        detail: 'ADMIN|USER',
        create: 'ADMIN',
        update: 'ADMIN',
        delete: 'ADMIN',
      },
      ui: {
        list: ['employee', 'startDate', 'endDate', 'reason'],
        form: ['employee', 'startDate', 'endDate', 'reason'],
      },
    },
  ],
  nav: {
    section: 'Workforce',
    items: [
      { label: 'Shifts', to: 'shift', roles: ['ADMIN'] },
      { label: 'Leave', to: 'leave-request', roles: ['ADMIN', 'USER'] },
    ],
  },
  seed: true,
};
