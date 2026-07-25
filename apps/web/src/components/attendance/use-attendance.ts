'use client';

/**
 * A1 data hooks — tanstack-query over the real attendance API.
 * Queries key on their filters; mutations invalidate the relevant lists.
 */

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  employeesService,
  recordsService,
  calendarService,
  type EmployeeFilters,
  type RecordFilters,
} from './attendance.service';
import type { EmployeeInput, AttendanceRecordInput, CalendarDay } from '@/lib/attendance/schemas';

// ---- Employees ----

export function useEmployees(filters: EmployeeFilters) {
  return useQuery({ queryKey: ['employees', filters], queryFn: () => employeesService.list(filters) });
}

export function useEmployeeOptions(enabled = true) {
  return useQuery({
    queryKey: ['employee-options'],
    queryFn: () => employeesService.options(),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

/** D4: chassis Users without an employee profile yet — feeds the employee form's user picker. */
export function useAvailableUsers(enabled = true) {
  return useQuery({
    queryKey: ['available-users'],
    queryFn: () => employeesService.availableUsers(),
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useEmployeeMutations() {
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: ['employees'] });
  // create/remove change which chassis Users are linked to an employee, so the
  // available-users picker (D4) must be invalidated alongside the employees list.
  const onSuccessWithAvailableUsers = () => {
    qc.invalidateQueries({ queryKey: ['employees'] });
    qc.invalidateQueries({ queryKey: ['available-users'] });
  };
  return {
    create: useMutation({ mutationFn: (data: EmployeeInput) => employeesService.create(data), onSuccess: onSuccessWithAvailableUsers }),
    update: useMutation({
      mutationFn: (v: { id: string; data: Partial<EmployeeInput> }) => employeesService.update(v.id, v.data),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (id: string) => employeesService.remove(id), onSuccess: onSuccessWithAvailableUsers }),
  };
}

// ---- Records ----

export function useRecords(filters: RecordFilters) {
  return useQuery({ queryKey: ['records', filters], queryFn: () => recordsService.list(filters) });
}

export function useRecordMutations() {
  const qc = useQueryClient();
  const onSuccess = () => qc.invalidateQueries({ queryKey: ['records'] });
  return {
    create: useMutation({ mutationFn: (data: AttendanceRecordInput) => recordsService.create(data), onSuccess }),
    bulkCreate: useMutation({ mutationFn: (rows: AttendanceRecordInput[]) => recordsService.bulkCreate(rows), onSuccess }),
    update: useMutation({
      mutationFn: (v: { id: string; data: Partial<AttendanceRecordInput> }) => recordsService.update(v.id, v.data),
      onSuccess,
    }),
    remove: useMutation({ mutationFn: (id: string) => recordsService.remove(id), onSuccess }),
  };
}

// ---- Calendar ----

export function useCalendar(from: string, to: string) {
  return useQuery({ queryKey: ['calendar', from, to], queryFn: () => calendarService.list(from, to) });
}

export function useCalendarMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { date: string; patch: Partial<Omit<CalendarDay, 'date'>> }) =>
      calendarService.upsertDay(v.date, v.patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['calendar'] }),
  });
}
