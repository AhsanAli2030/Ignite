'use client';

import * as React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Search,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';

type Status = 'Active' | 'Invited' | 'Suspended';

type Employee = {
  name: string;
  email: string;
  department: string;
  status: Status;
  salary: number;
};

const employees: Employee[] = [
  { name: 'Dana Whitfield', email: 'dana@company.com', department: 'Engineering', status: 'Active', salary: 142000 },
  { name: 'Marcus Lee', email: 'marcus@company.com', department: 'Design', status: 'Active', salary: 118000 },
  { name: 'Priya Nair', email: 'priya@company.com', department: 'Engineering', status: 'Active', salary: 129000 },
  { name: 'Tom Becker', email: 'tom@company.com', department: 'QA', status: 'Invited', salary: 96000 },
  { name: 'Sofia Ramos', email: 'sofia@company.com', department: 'Engineering', status: 'Active', salary: 124000 },
  { name: 'Alex Kim', email: 'alex@company.com', department: 'Data', status: 'Suspended', salary: 133000 },
  { name: 'Nina Alvarez', email: 'nina@company.com', department: 'Design', status: 'Active', salary: 112000 },
  { name: 'Omar Haddad', email: 'omar@company.com', department: 'Sales', status: 'Active', salary: 88000 },
  { name: 'Grace Liu', email: 'grace@company.com', department: 'Data', status: 'Invited', salary: 121000 },
  { name: 'Ben Foster', email: 'ben@company.com', department: 'Sales', status: 'Active', salary: 91000 },
  { name: 'Yara Saab', email: 'yara@company.com', department: 'QA', status: 'Active', salary: 98000 },
  { name: 'Leo Marchetti', email: 'leo@company.com', department: 'Engineering', status: 'Suspended', salary: 137000 },
];

const departments = ['All', 'Engineering', 'Design', 'QA', 'Data', 'Sales'];

const statusStyles: Record<Status, string> = {
  Active: 'bg-success-soft text-success',
  Invited: 'bg-info-soft text-info',
  Suspended: 'bg-danger-soft text-danger',
};

type SortKey = 'name' | 'department' | 'salary';
type SortDir = 'asc' | 'desc';

const PAGE_SIZE = 6;

function initials(name: string) {
  return name
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2);
}

export default function DataTablePage() {
  const [query, setQuery] = React.useState('');
  const [dept, setDept] = React.useState('All');
  const [sortKey, setSortKey] = React.useState<SortKey>('name');
  const [sortDir, setSortDir] = React.useState<SortDir>('asc');
  const [page, setPage] = React.useState(0);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = employees.filter((e) => {
      const matchesQuery =
        !q || e.name.toLowerCase().includes(q) || e.email.toLowerCase().includes(q);
      const matchesDept = dept === 'All' || e.department === dept;
      return matchesQuery && matchesDept;
    });
    const sorted = [...rows].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'salary') cmp = a.salary - b.salary;
      else cmp = a[sortKey].localeCompare(b[sortKey]);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [query, dept, sortKey, sortDir]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  React.useEffect(() => {
    setPage(0);
  }, [query, dept, sortKey, sortDir]);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return <ChevronsUpDown className="h-3.5 w-3.5 text-faint" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-primary" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-primary" />
    );
  }

  function SortableHead({
    column,
    label,
    className,
  }: {
    column: SortKey;
    label: string;
    className?: string;
  }) {
    return (
      <TableHead className={className}>
        <button
          type="button"
          onClick={() => toggleSort(column)}
          className={cn(
            'inline-flex items-center gap-1.5 font-medium transition-colors hover:text-foreground',
            className?.includes('text-right') && 'ml-auto',
          )}
        >
          {label}
          <SortIcon column={column} />
        </button>
      </TableHead>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">TABLES · DATA TABLE</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Data table</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Client-side search, sorting, filtering, and pagination over mock records.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4">
          {/* Controls */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name or email..."
                className="pl-9"
              />
            </div>
            <Select value={dept} onValueChange={setDept}>
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Department" />
              </SelectTrigger>
              <SelectContent>
                {departments.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d === 'All' ? 'All departments' : d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Table */}
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableHead column="name" label="Name" />
                  <TableHead>Email</TableHead>
                  <SortableHead column="department" label="Department" />
                  <TableHead>Status</TableHead>
                  <SortableHead column="salary" label="Salary" className="text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageRows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="h-24 text-center text-muted-foreground">
                      No employees match your filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  pageRows.map((e) => (
                    <TableRow key={e.email} className="hover:bg-primary-soft">
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar>
                            <AvatarFallback className="bg-primary-soft text-xs font-medium text-primary">
                              {initials(e.name)}
                            </AvatarFallback>
                          </Avatar>
                          <span className="font-medium">{e.name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{e.email}</TableCell>
                      <TableCell>{e.department}</TableCell>
                      <TableCell>
                        <Badge className={cn('border-transparent', statusStyles[e.status])}>
                          {e.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        ${e.salary.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
            </p>
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs text-muted-foreground">
                Page {current + 1} of {pageCount}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={current === 0}
                >
                  <ChevronLeft className="h-4 w-4" /> Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  disabled={current >= pageCount - 1}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
