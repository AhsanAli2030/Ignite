/**
 * Attendance schemas — zod schemas mirroring the Prisma Employee / AttendanceRecord /
 * CalendarDay models (spec §6). Client-side contract + display constants for the
 * real NestJS endpoints; shared by attendance.service.ts and the module's components.
 */

import { z } from 'zod';

export const ATTENDANCE_TYPES = [
  'OFFICE',
  'HOME',
  'BREAK',
  'HOLIDAY',
  'LEAVE_FULL',
  'LEAVE_HALF',
  'LEAVE_SHORT',
  'PROBATION_LEAVE_FULL',
  'PROBATION_LEAVE_HALF',
  'PROBATION_LEAVE_SHORT',
] as const;
export const attendanceTypeSchema = z.enum(ATTENDANCE_TYPES);
export type AttendanceType = z.infer<typeof attendanceTypeSchema>;

/** Which bucket a type contributes to (spec §7). */
export const TYPE_BUCKET: Record<AttendanceType, 'office' | 'home' | 'break' | 'leave'> = {
  OFFICE: 'office',
  HOME: 'home',
  BREAK: 'break',
  HOLIDAY: 'break',
  LEAVE_FULL: 'leave',
  LEAVE_HALF: 'leave',
  LEAVE_SHORT: 'leave',
  PROBATION_LEAVE_FULL: 'leave',
  PROBATION_LEAVE_HALF: 'leave',
  PROBATION_LEAVE_SHORT: 'leave',
};

export const TYPE_LABELS: Record<AttendanceType, string> = {
  OFFICE: 'Office',
  HOME: 'Home',
  BREAK: 'Break',
  HOLIDAY: 'Holiday',
  LEAVE_FULL: 'Full leave',
  LEAVE_HALF: 'Half-day leave',
  LEAVE_SHORT: 'Short leave',
  PROBATION_LEAVE_FULL: 'Full leave (probation)',
  PROBATION_LEAVE_HALF: 'Half-day leave (probation)',
  PROBATION_LEAVE_SHORT: 'Short leave (probation)',
};

export const roleSchema = z.enum(['ADMIN', 'EMPLOYEE']);

export const employeeSchema = z.object({
  id: z.string(),
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email'),
  role: roleSchema,
  joinedOn: z.string(), // YYYY-MM-DD
  confirmedOn: z.string().nullable(), // null / future = on probation
  committedDailyMinutes: z.number().int().positive().nullable(), // null → org default 480
  timezone: z.string(), // IANA
  active: z.boolean(),
});
export type Employee = z.infer<typeof employeeSchema>;

/** Create/update payload for an employee. */
export const employeeInputSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email'),
  role: roleSchema,
  joinedOn: z.string().min(1, 'Join date is required'),
  confirmedOn: z.string().nullable().optional(),
  committedDailyMinutes: z.number().int().positive().nullable().optional(),
  timezone: z.string().min(1, 'Timezone is required'),
  active: z.boolean().optional(),
});
export type EmployeeInput = z.infer<typeof employeeInputSchema>;

export const attendanceRecordSchema = z.object({
  id: z.string(),
  employeeId: z.string(),
  employeeName: z.string(),
  date: z.string(), // YYYY-MM-DD, bucketed in originTz (TZ-4)
  checkIn: z.string(), // ISO UTC
  checkOut: z.string(), // ISO UTC
  type: attendanceTypeSchema,
  description: z.string().nullable(),
  originTz: z.string(),
  workedMinutes: z.number().int().nonnegative(), // derived, for display
});
export type AttendanceRecord = z.infer<typeof attendanceRecordSchema>;

export const attendanceRecordInputSchema = z.object({
  employeeId: z.string().min(1, 'Employee is required'),
  date: z.string().min(1, 'Date is required'),
  checkIn: z.string().min(1, 'Check-in is required'), // HH:MM local
  checkOut: z.string().min(1, 'Check-out is required'), // HH:MM local
  type: attendanceTypeSchema,
  description: z.string().nullable().optional(),
});
export type AttendanceRecordInput = z.infer<typeof attendanceRecordInputSchema>;

export const calendarDaySchema = z.object({
  date: z.string(), // YYYY-MM-DD
  isWorkingDay: z.boolean(),
  expectedMinutes: z.number().int().nonnegative().nullable(),
  holidayName: z.string().nullable(),
});
export type CalendarDay = z.infer<typeof calendarDaySchema>;
