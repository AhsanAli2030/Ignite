'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ChevronDown, Plus, Zap, Rows3, LayoutList, CalendarDays, X } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import { PageHeader, ConfirmDialog, StatTile } from '@/components/common';
import { DataTable, DataTableColumnHeader } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Combobox } from '@/components/ui/combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ColumnChart } from '@/components/charts/column-chart';
import { DonutChart } from '@/components/charts/donut-chart';
import { MiniArea } from '@/components/charts/mini-area';
import { ProgressBar } from '@/components/charts/progress-bar';
import { useModal, useConfirmModal } from '@/hooks';
import { useAuthStore } from '@/lib/stores';
import { useRecords, useRecordMutations, useEmployeeOptions } from './use-attendance';
import { getRecordColumns, typeOptions } from './attendance-record.columns';
import { AttendanceRecordDialog } from './attendance-record-dialog';
import { QuickEntryDialog } from './quick-entry-dialog';
import { BulkEntryDialog } from './bulk-entry-dialog';
import { bucketTotals, workedByDay, workedMinutes, distinctDays } from './derive';
import { formatMinutes } from '@/lib/time';
import { TYPE_BUCKET } from '@/lib/attendance/schemas';
import type { AttendanceRecordRow, RecordFilters } from './attendance.service';
import type { AttendanceRecordInput, AttendanceType } from '@/lib/attendance/schemas';

const ALL = '__all__';

export function AttendanceContent() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.roles?.includes('ADMIN') ?? false;
  // D3: no client-side employee id — User.id ≠ Employee.id under link-to-existing. For non-admins the
  // dialogs omit employeeId entirely and the server resolves the employee from the session.

  const [filters, setFilters] = useState<RecordFilters>({});
  const [view, setView] = useState<'records' | 'byday'>('records');

  const { data: employeeOpts } = useEmployeeOptions(isAdmin);
  const employeeOptions = employeeOpts ?? [];
  const { data: page, isLoading } = useRecords({ ...filters, limit: 500 });
  const records = useMemo(() => page?.data ?? [], [page]);
  const { create, bulkCreate, update, remove } = useRecordMutations();

  const summary = useMemo(() => {
    const buckets = bucketTotals(records);
    const segments = [
      { label: 'Office', value: buckets.office, color: 'var(--chart-1)' },
      { label: 'Home', value: buckets.home, color: 'var(--chart-2)' },
      { label: 'Break', value: buckets.break, color: 'var(--muted-foreground)' },
      { label: 'Leave', value: buckets.leave, color: 'var(--chart-4)' },
    ].filter((s) => s.value > 0);
    const byDay = workedByDay(records);
    const recPerDay = new Map<string, number>();
    records.forEach((r) => recPerDay.set(r.date, (recPerDay.get(r.date) ?? 0) + 1));
    const recSeries = [...recPerDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, c]) => c);
    return {
      count: records.length,
      worked: workedMinutes(records),
      invalid: records.filter((r) => r.invalidReason).length,
      days: distinctDays(records),
      trend: byDay.map((d) => ({ label: d.date.slice(8), value: d.minutes, title: `${d.date}: ${formatMinutes(d.minutes)}` })),
      workedSpark: byDay.length ? byDay.map((d) => d.minutes / 60) : [0],
      recSeries: recSeries.length ? recSeries : [0],
      segments,
    };
  }, [records]);

  const editModal = useModal<AttendanceRecordRow>();
  const deleteModal = useConfirmModal<AttendanceRecordRow>();
  const [quickOpen, setQuickOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);

  const columns = useMemo(
    () => getRecordColumns({ isAdmin, onEdit: editModal.openEdit, onDelete: deleteModal.open }),
    [isAdmin, editModal.openEdit, deleteModal.open],
  );

  const saveSingle = async (data: AttendanceRecordInput) => {
    try {
      if (editModal.mode === 'edit' && editModal.data) {
        await update.mutateAsync({ id: editModal.data.id, data });
        toast.success('Record updated');
      } else {
        await create.mutateAsync(data);
        toast.success('Record added');
      }
    } catch {
      toast.error('Could not save record');
    }
  };

  const createMany = async (rows: AttendanceRecordInput[]) => {
    try {
      for (const r of rows) await create.mutateAsync(r);
      toast.success(`Added ${rows.length} record${rows.length === 1 ? '' : 's'}`);
    } catch {
      toast.error('Could not add records');
    }
  };

  const bulkCreateMany = async (rows: AttendanceRecordInput[]) => {
    try {
      const res = await bulkCreate.mutateAsync(rows);
      toast.success(`Imported ${res.created} records`);
      return res.created;
    } catch {
      toast.error('Bulk import failed');
      return 0;
    }
  };

  const handleDelete = async () => {
    if (!deleteModal.data) return;
    try {
      await remove.mutateAsync(deleteModal.data.id);
      toast.success('Record deleted');
    } catch {
      toast.error('Could not delete record');
    }
    deleteModal.close();
  };

  const hasFilters = Boolean(filters.employeeId || filters.type || filters.from || filters.to || filters.invalidOnly);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Attendance"
        description={isAdmin ? 'All employees — records, filters, and entry.' : 'Your daily attendance records.'}
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-sm border">
              <Button variant={view === 'records' ? 'secondary' : 'ghost'} size="sm" className="rounded-none rounded-l-sm" onClick={() => setView('records')}>
                <LayoutList className="mr-1.5 h-4 w-4" /> Records
              </Button>
              <Button variant={view === 'byday' ? 'secondary' : 'ghost'} size="sm" className="rounded-none rounded-r-sm" onClick={() => setView('byday')}>
                <CalendarDays className="mr-1.5 h-4 w-4" /> By day
              </Button>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" className="gap-1.5">
                  <Plus className="h-4 w-4" /> New <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={editModal.openCreate}>
                  <Rows3 className="mr-2 h-4 w-4" /> Single record
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setQuickOpen(true)}>
                  <Zap className="mr-2 h-4 w-4" /> Quick entry
                </DropdownMenuItem>
                {isAdmin && (
                  <DropdownMenuItem onClick={() => setBulkOpen(true)}>
                    <LayoutList className="mr-2 h-4 w-4" /> Bulk entry
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <div className="space-y-4 p-6">
        {/* Filter toolbar */}
        <div className="flex flex-wrap items-end gap-3">
          {isAdmin && (
            <Filter label="Employee">
              <Combobox
                className="h-8 w-56"
                value={filters.employeeId ?? ALL}
                onValueChange={(v) => setFilters((f) => ({ ...f, employeeId: v === ALL ? undefined : v }))}
                options={[{ value: ALL, label: 'All employees' }, ...employeeOptions]}
                searchPlaceholder="Search employees…"
                emptyText="No employees found."
              />
            </Filter>
          )}
          <Filter label="Type">
            <Select value={filters.type ?? ALL} onValueChange={(v) => setFilters((f) => ({ ...f, type: v === ALL ? undefined : (v as AttendanceType) }))}>
              <SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All types</SelectItem>
                {typeOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Filter>
          <Filter label="From">
            <Input type="date" className="h-8 w-40" value={filters.from ?? ''} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value || undefined }))} />
          </Filter>
          <Filter label="To">
            <Input type="date" className="h-8 w-40" value={filters.to ?? ''} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value || undefined }))} />
          </Filter>
          <Button
            variant={filters.invalidOnly ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilters((f) => ({ ...f, invalidOnly: f.invalidOnly ? undefined : true }))}
          >
            Invalid only
          </Button>
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={() => setFilters({})} className="gap-1.5 text-muted-foreground">
              <X className="h-4 w-4" /> Clear
            </Button>
          )}
        </div>

        {/* Summary reflecting the current filter */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Records" value={summary.count} hint="in view" viz={<MiniArea points={summary.recSeries} color="var(--chart-1)" height={34} />} />
          <StatTile label="Worked hours" value={formatMinutes(summary.worked)} hint="office + home" viz={<MiniArea points={summary.workedSpark} color="var(--chart-2)" height={34} />} />
          <StatTile label="Days" value={summary.days} hint="with records" viz={<ProgressBar value={summary.days} max={10} color="var(--chart-1)" />} />
          <StatTile label="Invalid" value={summary.invalid} tone={summary.invalid ? 'critical' : 'default'} hint="need review" viz={<ProgressBar value={summary.invalid} max={Math.max(1, summary.count)} color="var(--destructive)" />} />
        </div>
        <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-[15px]">Worked hours by day</CardTitle></CardHeader>
            <CardContent>
              <ColumnChart data={summary.trend} color="var(--chart-1)" formatValue={formatMinutes} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-[15px]">Type split</CardTitle></CardHeader>
            <CardContent className="flex items-center justify-center pt-2">
              {summary.segments.length ? (
                <DonutChart centerValue={`${Math.round(summary.worked / 60)}h`} centerLabel="worked" segments={summary.segments} />
              ) : (
                <p className="text-[13px] text-muted-foreground">No records.</p>
              )}
            </CardContent>
          </Card>
        </div>

        {view === 'records' ? (
          <DataTable columns={columns} data={records} loading={isLoading} searchPlaceholder="Search descriptions…" />
        ) : (
          <ByDayView records={records} isAdmin={isAdmin} />
        )}
      </div>

      <AttendanceRecordDialog
        open={editModal.isOpen}
        onOpenChange={(o) => !o && editModal.close()}
        isAdmin={isAdmin}
        employeeOptions={employeeOptions}
        record={editModal.mode === 'edit' ? editModal.data : null}
        onSubmit={saveSingle}
      />
      {quickOpen && (
        <QuickEntryDialog
          open
          onOpenChange={setQuickOpen}
          isAdmin={isAdmin}
          employeeOptions={employeeOptions}
          onCreateMany={createMany}
        />
      )}
      {isAdmin && bulkOpen && (
        <BulkEntryDialog open onOpenChange={setBulkOpen} employeeOptions={employeeOptions} onBulkCreate={bulkCreateMany} />
      )}
      <ConfirmDialog
        open={deleteModal.isOpen}
        onOpenChange={(o) => !o && deleteModal.close()}
        title="Delete record"
        description="This attendance record will be permanently removed."
        confirmLabel="Delete"
        onConfirm={handleDelete}
      />
    </div>
  );
}

function Filter({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

// FR-A3: aggregate a day's multiple records into per-day totals by bucket.
interface DayGroup {
  employeeName: string;
  date: string;
  office: number;
  home: number;
  break: number;
  leave: number;
}

function minutesColumn(key: 'office' | 'home' | 'break' | 'leave', title: string): ColumnDef<DayGroup> {
  return {
    accessorKey: key,
    header: ({ column }) => (
      <div className="flex justify-end">
        <DataTableColumnHeader column={column} title={title} className="-mr-3" />
      </div>
    ),
    cell: ({ row }) => (
      <div className="text-right tabular-nums">{row.original[key] ? formatMinutes(row.original[key]) : '—'}</div>
    ),
  };
}

function getDayColumns(isAdmin: boolean): ColumnDef<DayGroup>[] {
  const cols: ColumnDef<DayGroup>[] = [];
  if (isAdmin) {
    cols.push({
      accessorKey: 'employeeName',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Employee" />,
      cell: ({ row }) => <span className="font-medium">{row.original.employeeName}</span>,
    });
  }
  cols.push(
    {
      accessorKey: 'date',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />,
      cell: ({ row }) => <span className="tabular-nums">{row.original.date}</span>,
    },
    minutesColumn('office', 'Office'),
    minutesColumn('home', 'Home'),
    minutesColumn('break', 'Break'),
    minutesColumn('leave', 'Leave'),
    {
      id: 'worked',
      accessorFn: (g) => g.office + g.home,
      header: ({ column }) => (
        <div className="flex justify-end">
          <DataTableColumnHeader column={column} title="Worked" className="-mr-3" />
        </div>
      ),
      cell: ({ row }) => (
        <div className="text-right font-semibold tabular-nums">{formatMinutes(row.original.office + row.original.home)}</div>
      ),
    },
  );
  return cols;
}

function ByDayView({ records, isAdmin }: { records: AttendanceRecordRow[]; isAdmin: boolean }) {
  const groups = useMemo(() => {
    const map = new Map<string, DayGroup>();
    for (const r of records) {
      const key = `${r.employeeId}|${r.date}`;
      const g = map.get(key) ?? { employeeName: r.employeeName, date: r.date, office: 0, home: 0, break: 0, leave: 0 };
      g[TYPE_BUCKET[r.type]] += r.workedMinutes;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => (a.date === b.date ? a.employeeName.localeCompare(b.employeeName) : b.date.localeCompare(a.date)));
  }, [records]);

  const columns = useMemo(() => getDayColumns(isAdmin), [isAdmin]);

  return <DataTable columns={columns} data={groups} searchPlaceholder="Search employee or date…" />;
}
