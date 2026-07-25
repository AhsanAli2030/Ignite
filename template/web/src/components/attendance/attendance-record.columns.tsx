'use client';

import { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DataTableColumnHeader, DataTableRowActions } from '@/components/data-table';
import { formatMinutes, wallClock } from '@/lib/time';
import { TYPE_LABELS, TYPE_BUCKET } from '@/lib/attendance/schemas';
import type { AttendanceRecordRow } from './attendance.service';

const BUCKET_STYLE: Record<string, string> = {
  office: 'border-info text-info',
  home: 'border-success text-success',
  break: 'border-muted-foreground text-muted-foreground',
  leave: 'border-attention text-attention',
};

interface Actions {
  isAdmin: boolean;
  onEdit: (r: AttendanceRecordRow) => void;
  onDelete: (r: AttendanceRecordRow) => void;
}

export function getRecordColumns({ isAdmin, onEdit, onDelete }: Actions): ColumnDef<AttendanceRecordRow>[] {
  const cols: ColumnDef<AttendanceRecordRow>[] = [];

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
    {
      accessorKey: 'type',
      header: 'Type',
      cell: ({ row }) => (
        <Badge variant="outline" className={BUCKET_STYLE[TYPE_BUCKET[row.original.type]]}>
          {TYPE_LABELS[row.original.type]}
        </Badge>
      ),
    },
    {
      id: 'window',
      header: 'In → Out',
      cell: ({ row }) => (
        <span className="tabular-nums text-[13px]">
          {wallClock(row.original.checkIn)} → {wallClock(row.original.checkOut)}
        </span>
      ),
    },
    {
      accessorKey: 'workedMinutes',
      header: 'Duration',
      cell: ({ row }) => <span className="tabular-nums">{formatMinutes(row.original.workedMinutes)}</span>,
    },
    {
      accessorKey: 'originTz',
      header: 'Origin TZ',
      cell: ({ row }) => <span className="text-[12px] text-muted-foreground">{row.original.originTz}</span>,
    },
    {
      id: 'flag',
      header: '',
      cell: ({ row }) =>
        row.original.invalidReason ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" />
                Invalid
              </span>
            </TooltipTrigger>
            <TooltipContent>{row.original.invalidReason}</TooltipContent>
          </Tooltip>
        ) : null,
      enableSorting: false,
    },
    {
      id: 'actions',
      cell: ({ row }) => <DataTableRowActions row={row.original} onEdit={onEdit} onDelete={onDelete} />,
      enableSorting: false,
      enableHiding: false,
    },
  );

  return cols;
}

export const typeOptions = (Object.keys(TYPE_LABELS) as (keyof typeof TYPE_LABELS)[]).map((t) => ({
  label: TYPE_LABELS[t],
  value: t,
}));
