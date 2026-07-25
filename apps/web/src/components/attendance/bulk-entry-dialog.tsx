'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { typeOptions } from './attendance-record.columns';
import type { AttendanceRecordInput, AttendanceType } from '@/lib/attendance/schemas';
import type { SelectOption } from './attendance.service';

type Row = { employeeId: string; date: string; type: AttendanceType; checkIn: string; checkOut: string };
const blankRow = (): Row => ({ employeeId: '', date: '2026-07-18', type: 'OFFICE', checkIn: '09:00', checkOut: '17:30' });

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeOptions: SelectOption[];
  onBulkCreate: (records: AttendanceRecordInput[]) => Promise<number>;
}

export function BulkEntryDialog({ open, onOpenChange, employeeOptions, onBulkCreate }: Props) {
  // Fresh rows every open: parent mounts this only while open (see AttendanceContent),
  // so initial state is the reset — no effect needed.
  const [rows, setRows] = useState<Row[]>([blankRow(), blankRow(), blankRow()]);
  const [busy, setBusy] = useState(false);

  const update = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const addRow = () => setRows((rs) => [...rs, blankRow()]);
  const removeRow = (i: number) => setRows((rs) => rs.filter((_, idx) => idx !== i));

  const ready = rows.filter((r) => r.employeeId && r.date && r.checkIn && r.checkOut);

  const submit = async () => {
    if (!ready.length) return;
    setBusy(true);
    try {
      await onBulkCreate(ready);
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[820px]">
        <DialogHeader>
          <DialogTitle>Bulk entry</DialogTitle>
          <DialogDescription>Add multiple attendance records at once. Empty rows are ignored.</DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <div className="grid grid-cols-[1.6fr_1.2fr_1.4fr_0.9fr_0.9fr_auto] gap-2 px-1 text-[11px] uppercase tracking-wide text-muted-foreground">
            <span>Employee</span><span>Date</span><span>Type</span><span>In</span><span>Out</span><span />
          </div>
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-[1.6fr_1.2fr_1.4fr_0.9fr_0.9fr_auto] items-center gap-2">
              <Select value={row.employeeId} onValueChange={(v) => update(i, { employeeId: v })}>
                <SelectTrigger className="h-8"><SelectValue placeholder="Employee" /></SelectTrigger>
                <SelectContent>
                  {employeeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input type="date" className="h-8" value={row.date} onChange={(e) => update(i, { date: e.target.value })} />
              <Select value={row.type} onValueChange={(v) => update(i, { type: v as AttendanceType })}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {typeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <Input type="time" className="h-8" value={row.checkIn} onChange={(e) => update(i, { checkIn: e.target.value })} />
              <Input type="time" className="h-8" value={row.checkOut} onChange={(e) => update(i, { checkOut: e.target.value })} />
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeRow(i)} disabled={rows.length === 1}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={addRow} className="gap-1.5">
            <Plus className="h-4 w-4" /> Add row
          </Button>
        </div>

        <DialogFooter>
          <span className="mr-auto self-center text-[13px] text-muted-foreground">{ready.length} ready</span>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" disabled={!ready.length || busy} onClick={submit}>
            {busy ? 'Importing…' : `Add ${ready.length} record${ready.length === 1 ? '' : 's'}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
