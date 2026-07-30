/**
 * Attendance services — calls the real NestJS /attendance endpoints via apiClient.
 */

import { apiClient } from '@/lib/services/api-client';
import type { PaginatedResponse } from '@/lib/services';
import type {
  Employee,
  EmployeeInput,
  AttendanceRecord,
  AttendanceRecordInput,
  CalendarDay,
  AttendanceType,
} from '@/lib/attendance/schemas';

export type AttendanceRecordRow = AttendanceRecord & { invalidReason: string | null };
export type SelectOption = { label: string; value: string };

/** D4: a chassis User with no employee profile yet — the pool the create form's user picker draws from. */
export type AvailableUser = { id: string; name: string; email: string; role: string };

/** Stringify defined filter values for apiClient's `params` option (Record<string, string>). */
function strParams(params: object): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) out[k] = String(v);
  }
  return out;
}

export interface EmployeeFilters {
  search?: string;
  active?: boolean;
  page?: number;
  limit?: number;
}

export const employeesService = {
  list: (f: EmployeeFilters = {}) =>
    apiClient.get<PaginatedResponse<Employee>>('/attendance/employees', { params: strParams(f) }),
  options: () => apiClient.get<SelectOption[]>('/attendance/employees/options'),
  availableUsers: () => apiClient.get<AvailableUser[]>('/attendance/employees/available-users'),
  create: (data: EmployeeInput) => apiClient.post<Employee>('/attendance/employees', data),
  update: (id: string, data: Partial<EmployeeInput>) => apiClient.patch<Employee>(`/attendance/employees/${id}`, data),
  remove: (id: string) => apiClient.delete<void>(`/attendance/employees/${id}`),
};

export interface RecordFilters {
  employeeId?: string;
  type?: AttendanceType;
  from?: string;
  to?: string;
  search?: string;
  invalidOnly?: boolean;
  page?: number;
  limit?: number;
}

export const recordsService = {
  list: (f: RecordFilters = {}) =>
    apiClient.get<PaginatedResponse<AttendanceRecordRow>>('/attendance/records', { params: strParams(f) }),
  create: (data: AttendanceRecordInput) => apiClient.post<AttendanceRecordRow>('/attendance/records', data),
  bulkCreate: (records: AttendanceRecordInput[]) =>
    apiClient.post<{ created: number; records: AttendanceRecord[] }>('/attendance/records/bulk', { records }),
  update: (id: string, data: Partial<AttendanceRecordInput>) =>
    apiClient.patch<AttendanceRecordRow>(`/attendance/records/${id}`, data),
  remove: (id: string) => apiClient.delete<void>(`/attendance/records/${id}`),
};

export const calendarService = {
  list: (from?: string, to?: string) =>
    apiClient.get<CalendarDay[]>('/attendance/calendar', { params: strParams({ from, to }) }),
  upsertDay: (date: string, patch: Partial<Omit<CalendarDay, 'date'>>) =>
    apiClient.patch<CalendarDay>('/attendance/calendar', { date, ...patch }),
};
