'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Clock } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { formatTime } from '@/lib/time';
import type { Employee, EmployeeInput } from '@/lib/attendance/schemas';

const TIMEZONES = [
  'Africa/Lagos', 'Africa/Accra', 'Africa/Casablanca', 'Asia/Karachi', 'Asia/Dubai', 'Asia/Kolkata',
  'Asia/Singapore', 'Asia/Tokyo', 'Europe/Madrid', 'Europe/Prague', 'Europe/Berlin', 'America/Sao_Paulo',
  'America/New_York', 'America/Los_Angeles', 'UTC',
];

const formSchema = z.object({
  name: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email'),
  role: z.enum(['ADMIN', 'EMPLOYEE']),
  timezone: z.string().min(1, 'Timezone is required'),
  committedHours: z.string().optional(),
  joinedOn: z.string().min(1, 'Join date is required'),
  confirmedOn: z.string().optional(),
  active: z.boolean(),
});
type FormValues = z.infer<typeof formSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employee?: Employee | null;
  onSubmit: (data: EmployeeInput) => Promise<void>;
}

export function EmployeeFormDialog({ open, onOpenChange, employee, onSubmit }: Props) {
  // Fresh form every open: parent mounts this only while open, keyed by employee
  // (see EmployeesContent), so defaultValues compute fresh at mount — no reset effect needed.
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toForm(employee),
  });

  // Live clock so the preview shows the employee's current local time.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const v = form.watch();
  const initials = (v.name || '').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '—';
  const probation = !v.confirmedOn || v.confirmedOn > '2026-07-19';
  const localTime = safeLocalTime(now, v.timezone);

  const submit = async (values: FormValues) => {
    const hours = values.committedHours?.trim();
    await onSubmit({
      name: values.name,
      email: values.email,
      role: values.role,
      timezone: values.timezone,
      joinedOn: values.joinedOn,
      confirmedOn: values.confirmedOn?.trim() ? values.confirmedOn : null,
      committedDailyMinutes: hours ? Math.round(Number(hours) * 60) : null,
      active: values.active,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-[780px]">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>{employee ? 'Edit employee' : 'Add employee'}</DialogTitle>
          <DialogDescription>
            {employee ? 'Update roster details — the preview reflects your changes.' : 'Fill the form; the profile builds as you go.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(submit)}>
            <div className="flex flex-col sm:flex-row">
              {/* Live profile preview */}
              <aside className="shrink-0 border-b bg-muted/40 px-6 py-6 sm:w-[276px] sm:border-b-0 sm:border-r">
                <div className="flex flex-col items-center text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-md bg-secondary text-xl font-bold text-foreground">
                    {initials}
                  </div>
                  <div className="mt-3 text-[16px] font-bold">{v.name || 'New employee'}</div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    <Badge variant={v.role === 'ADMIN' ? 'default' : 'secondary'}>{v.role}</Badge>
                    <Badge className={probation ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'}>
                      {probation ? 'Probation' : 'Confirmed'}
                    </Badge>
                  </div>
                </div>

                <div className="mt-5 space-y-3 border-t pt-4">
                  <Fact label="Email" value={v.email || '—'} />
                  <Fact
                    label="Local time"
                    value={
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        {localTime ? `${localTime}` : '—'}
                        <span className="text-muted-foreground">· {shortZone(v.timezone)}</span>
                      </span>
                    }
                  />
                  <Fact label="Committed / day" value={v.committedHours?.trim() ? `${v.committedHours}h` : '8h · default'} />
                  <Fact label="Joined" value={v.joinedOn || '—'} />
                </div>
              </aside>

              {/* Form */}
              <div className="max-h-[64vh] flex-1 space-y-4 overflow-y-auto p-6">
                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="name" render={({ field }) => (
                    <FormItem className="col-span-2">
                      <FormLabel>Full name</FormLabel>
                      <FormControl><Input placeholder="Jordan Ellis" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="email" render={({ field }) => (
                    <FormItem className="col-span-2">
                      <FormLabel>Email</FormLabel>
                      <FormControl><Input type="email" placeholder="jordan@workplacecentral.io" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="role" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Role</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="EMPLOYEE">Employee</SelectItem>
                          <SelectItem value="ADMIN">Admin</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="timezone" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Home timezone</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl><SelectTrigger><SelectValue placeholder="Select timezone" /></SelectTrigger></FormControl>
                        <SelectContent>
                          {TIMEZONES.map((tz) => <SelectItem key={tz} value={tz}>{tz}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="committedHours" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Committed hours / day</FormLabel>
                      <FormControl><Input type="number" step="0.5" min="0" placeholder="8" {...field} /></FormControl>
                      <FormDescription>Blank = org default (8h)</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="joinedOn" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Joined on</FormLabel>
                      <FormControl><Input type="date" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="confirmedOn" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Confirmed on</FormLabel>
                      <FormControl><Input type="date" {...field} /></FormControl>
                      <FormDescription>Blank = on probation</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="active" render={({ field }) => (
                    <FormItem className="col-span-2 flex flex-row items-center justify-between rounded-md border p-3">
                      <div>
                        <FormLabel className="!mt-0">Active</FormLabel>
                        <FormDescription>Inactive employees keep their history but leave the active roster.</FormDescription>
                      </div>
                      <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>
            </div>

            <DialogFooter className="border-t px-6 py-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? 'Saving…' : employee ? 'Save changes' : 'Add employee'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-muted-foreground">{label}</div>
      <div className="mt-0.5 truncate text-[13px] font-medium text-foreground">{value}</div>
    </div>
  );
}

function safeLocalTime(now: Date, tz: string): string | null {
  try {
    return formatTime(now, tz);
  } catch {
    return null;
  }
}

function shortZone(tz: string): string {
  return (tz.split('/').pop() ?? tz).replace(/_/g, ' ');
}

function toForm(e?: Employee | null): FormValues {
  return {
    name: e?.name ?? '',
    email: e?.email ?? '',
    role: e?.role ?? 'EMPLOYEE',
    timezone: e?.timezone ?? 'UTC',
    committedHours: e?.committedDailyMinutes ? String(e.committedDailyMinutes / 60) : '',
    joinedOn: e?.joinedOn ?? '',
    confirmedOn: e?.confirmedOn ?? '',
    active: e?.active ?? true,
  };
}
