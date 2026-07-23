'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AddEventInput, EventCategory } from '@/lib/mock/calendar/schema';

const categories: EventCategory[] = ['work', 'meeting', 'personal', 'reminder'];

export function AddEventDialog({
  open,
  onOpenChange,
  initialDate,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDate: string;
  onAdd: (input: AddEventInput) => void;
}) {
  const [title, setTitle] = React.useState('');
  const [date, setDate] = React.useState(initialDate);
  const [category, setCategory] = React.useState<EventCategory>('work');
  const [time, setTime] = React.useState('');

  // Reset the form each time the dialog opens for a (possibly new) date.
  React.useEffect(() => {
    if (open) {
      setTitle('');
      setDate(initialDate);
      setCategory('work');
      setTime('');
    }
  }, [open, initialDate]);

  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    onAdd({ title: trimmed, date, category, time: time || undefined });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New event</DialogTitle>
          <DialogDescription>Add an event to your calendar.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="event-title">Title</Label>
            <Input
              id="event-title"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
              placeholder="What's happening?"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="event-date">Date</Label>
              <Input id="event-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="event-time">Time</Label>
              <Input id="event-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Category</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as EventCategory)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c} value={c} className="capitalize">
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit}>Add event</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
