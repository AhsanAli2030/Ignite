'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { TYPE_LABELS } from '@/lib/attendance/schemas';
import { cn } from '@/lib/utils';
import type { AttendanceRecordInput, AttendanceType } from '@/lib/attendance/schemas';
import type { SelectOption } from './attendance.service';

type PresetRow = { type: AttendanceType; checkIn: string; checkOut: string; description: string };
const PRESETS: { id: string; label: string; hint: string; rows: PresetRow[] }[] = [
  { id: 'office', label: 'Office day', hint: '09:00–17:30 + lunch', rows: [
    { type: 'OFFICE', checkIn: '09:00', checkOut: '17:30', description: 'On-site' },
    { type: 'BREAK', checkIn: '13:00', checkOut: '13:45', description: 'Lunch' },
  ] },
  { id: 'remote', label: 'Remote day', hint: '09:00–17:30 + lunch', rows: [
    { type: 'HOME', checkIn: '09:00', checkOut: '17:30', description: 'Remote' },
    { type: 'BREAK', checkIn: '13:00', checkOut: '13:45', description: 'Lunch' },
  ] },
  { id: 'halfday', label: 'Half day', hint: 'Morning leave + afternoon', rows: [
    { type: 'LEAVE_HALF', checkIn: '09:00', checkOut: '13:00', description: 'Half day' },
    { type: 'OFFICE', checkIn: '13:30', checkOut: '17:30', description: 'Afternoon' },
  ] },
  { id: 'fullleave', label: 'Full leave', hint: 'Whole day', rows: [
    { type: 'LEAVE_FULL', checkIn: '09:00', checkOut: '17:00', description: 'Annual leave' },
  ] },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
  employeeOptions: SelectOption[];
  onCreateMany: (records: AttendanceRecordInput[]) => Promise<void>;
}

export function QuickEntryDialog({ open, onOpenChange, isAdmin, employeeOptions, onCreateMany }: Props) {
  // Fresh fields every open: parent mounts this only while open (see AttendanceContent),
  // so initial state is the reset — no effect needed.
  // D3: employeeId is admin-only; non-admins omit it and the server scopes to their own profile.
  const [employeeId, setEmployeeId] = useState('');
  const [date, setDate] = useState('2026-07-18');
  const [presetId, setPresetId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const preset = PRESETS.find((p) => p.id === presetId);
  const needsEmployee = isAdmin && !employeeId;

  const confirm = async () => {
    if (!preset || needsEmployee) return;
    setBusy(true);
    try {
      await onCreateMany(preset.rows.map((r) => ({ ...(isAdmin && employeeId ? { employeeId } : {}), date, ...r })));
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Quick entry</DialogTitle>
          <DialogDescription>Pick a preset — it fills the day&apos;s records with default times.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-4">
          {isAdmin && (
            <div className="col-span-2 space-y-1.5">
              <Label>Employee</Label>
              <Select value={employeeId} onValueChange={setEmployeeId}>
                <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
                <SelectContent>
                  {employeeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Date</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={cn(
                'flex flex-col items-start rounded-md border p-3 text-left transition-colors hover:bg-accent',
                presetId === p.id && 'border-primary ring-1 ring-primary',
              )}
            >
              <span className="flex w-full items-center justify-between text-[14px] font-medium">
                {p.label}
                {presetId === p.id && <Check className="h-4 w-4 text-primary" />}
              </span>
              <span className="text-[12px] text-muted-foreground">{p.hint}</span>
            </button>
          ))}
        </div>

        {preset && (
          <div className="rounded-md border bg-muted/40 p-3">
            <p className="mb-2 text-[12px] uppercase tracking-wide text-muted-foreground">Will create</p>
            <ul className="space-y-1">
              {preset.rows.map((r, i) => (
                <li key={i} className="flex items-center gap-2 text-[13px]">
                  <Badge variant="outline">{TYPE_LABELS[r.type]}</Badge>
                  <span className="tabular-nums">{r.checkIn} → {r.checkOut}</span>
                  <span className="text-muted-foreground">{r.description}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" disabled={!preset || needsEmployee || busy} onClick={confirm}>
            {busy ? 'Adding…' : 'Add records'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
