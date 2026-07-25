'use client';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { typeOptions } from './attendance-record.columns';
import { wallClock } from '@/lib/time';
import type { AttendanceRecordRow, SelectOption } from './attendance.service';
import type { AttendanceRecordInput } from '@/lib/attendance/schemas';

// No cross-field time check — check-out ≤ check-in is saved and flagged, not blocked (FR-A14).
const formSchema = z.object({
  employeeId: z.string().min(1, 'Employee is required'),
  date: z.string().min(1, 'Date is required'),
  type: z.string().min(1),
  checkIn: z.string().min(1, 'Required'),
  checkOut: z.string().min(1, 'Required'),
  description: z.string().optional(),
});
type FormValues = z.infer<typeof formSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
  employeeOptions: SelectOption[];
  currentEmployeeId: string;
  record?: AttendanceRecordRow | null;
  onSubmit: (data: AttendanceRecordInput) => Promise<void>;
}

export function AttendanceRecordDialog({
  open, onOpenChange, isAdmin, employeeOptions, currentEmployeeId, record, onSubmit,
}: Props) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toForm(record, currentEmployeeId),
  });

  useEffect(() => {
    if (open) form.reset(toForm(record, currentEmployeeId));
  }, [open, record, currentEmployeeId, form]);

  const submit = async (v: FormValues) => {
    await onSubmit({
      employeeId: v.employeeId,
      date: v.date,
      type: v.type as AttendanceRecordInput['type'],
      checkIn: v.checkIn,
      checkOut: v.checkOut,
      description: v.description?.trim() ? v.description : null,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{record ? 'Edit record' : 'New attendance record'}</DialogTitle>
          <DialogDescription>Times are entered in the employee&apos;s local wall-clock.</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(submit)} className="grid grid-cols-2 gap-4">
            {isAdmin && (
              <FormField control={form.control} name="employeeId" render={({ field }) => (
                <FormItem className="col-span-2">
                  <FormLabel>Employee</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {employeeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />
            )}

            <FormField control={form.control} name="date" render={({ field }) => (
              <FormItem>
                <FormLabel>Date</FormLabel>
                <FormControl><Input type="date" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="type" render={({ field }) => (
              <FormItem>
                <FormLabel>Type</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent>
                    {typeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="checkIn" render={({ field }) => (
              <FormItem>
                <FormLabel>Check-in</FormLabel>
                <FormControl><Input type="time" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="checkOut" render={({ field }) => (
              <FormItem>
                <FormLabel>Check-out</FormLabel>
                <FormControl><Input type="time" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="description" render={({ field }) => (
              <FormItem className="col-span-2">
                <FormLabel>Work done</FormLabel>
                <FormControl><Textarea rows={2} placeholder="Short description…" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <DialogFooter className="col-span-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function toForm(r: AttendanceRecordRow | null | undefined, currentEmployeeId: string): FormValues {
  return {
    employeeId: r?.employeeId ?? currentEmployeeId,
    date: r?.date ?? '2026-07-18',
    type: r?.type ?? 'OFFICE',
    checkIn: r ? wallClock(r.checkIn) : '09:00',
    checkOut: r ? wallClock(r.checkOut) : '17:30',
    description: r?.description ?? '',
  };
}
