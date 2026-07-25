'use client';

import { useMemo } from 'react';
import { toast } from 'sonner';
import { PageHeader, ConfirmDialog, StatTile } from '@/components/common';
import { DataTable } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarList } from '@/components/charts/bar-list';
import { DonutChart } from '@/components/charts/donut-chart';
import { MiniArea } from '@/components/charts/mini-area';
import { ProgressBar } from '@/components/charts/progress-bar';
import { SplitBar } from '@/components/charts/split-bar';

const REGION_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-4)', 'var(--muted-foreground)'];
import { useModal, useConfirmModal } from '@/hooks';
import { useEmployees, useEmployeeMutations } from './use-attendance';
import { getEmployeeColumns } from './employee.columns';
import { EmployeeFormDialog } from './employee-form-dialog';
import type { Employee, EmployeeInput } from '@/lib/attendance/schemas';

function isProbation(e: Employee): boolean {
  return !e.confirmedOn || e.confirmedOn > '2026-07-19';
}
function region(tz: string): string {
  const head = tz.split('/')[0];
  return head === 'America' ? 'Americas' : head;
}

export function EmployeesContent() {
  const { data: page, isLoading } = useEmployees({ limit: 100 });
  const employees = useMemo(() => page?.data ?? [], [page]);
  const { create, update, remove } = useEmployeeMutations();

  const formModal = useModal<Employee>();
  const deleteModal = useConfirmModal<Employee>();

  const columns = useMemo(
    () => getEmployeeColumns({ onEdit: formModal.openEdit, onDelete: deleteModal.open }),
    [formModal.openEdit, deleteModal.open],
  );

  const m = useMemo(() => {
    const active = employees.filter((e) => e.active).length;
    const probation = employees.filter(isProbation).length;

    const byYear = new Map<number, number>();
    employees.forEach((e) => {
      const y = Number(e.joinedOn.slice(0, 4));
      byYear.set(y, (byYear.get(y) ?? 0) + 1);
    });
    const years = [...byYear.keys()].sort((a, b) => a - b);
    // cumulative headcount, computed without render-time mutation
    const growth = years.map((_, i) =>
      years.slice(0, i + 1).reduce((sum, y) => sum + (byYear.get(y) ?? 0), 0),
    );

    const distinctTz = new Set(employees.map((e) => e.timezone));
    const reg = new Map<string, number>();
    employees.forEach((e) => {
      const r = region(e.timezone);
      reg.set(r, (reg.get(r) ?? 0) + 1);
    });
    const regionList = [...reg.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);

    return {
      total: employees.length,
      active,
      inactive: employees.length - active,
      probation,
      confirmed: employees.length - probation,
      growth: growth.length ? growth : [0],
      regionList,
      tzCount: distinctTz.size,
    };
  }, [employees]);

  const handleSubmit = async (data: EmployeeInput) => {
    try {
      if (formModal.mode === 'edit' && formModal.data) {
        await update.mutateAsync({ id: formModal.data.id, data });
        toast.success('Employee updated');
      } else {
        await create.mutateAsync(data);
        toast.success('Employee added');
      }
    } catch {
      toast.error('Could not save employee');
    }
  };

  const handleDelete = async () => {
    if (!deleteModal.data) return;
    try {
      await remove.mutateAsync(deleteModal.data.id);
      toast.success('Employee removed');
    } catch {
      toast.error('Could not remove employee');
    }
    deleteModal.close();
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Employees"
        description="The roster — committed hours, timezone, and confirmation standing."
        actions={<Button onClick={formModal.openCreate}>Add employee</Button>}
      />

      <div className="space-y-6 p-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile
            label="Employees"
            value={m.total}
            hint="headcount over time"
            viz={<MiniArea points={m.growth} color="var(--chart-1)" height={34} />}
          />
          <StatTile
            label="Active"
            value={m.active}
            tone="positive"
            hint={`${m.inactive} inactive`}
            viz={<ProgressBar value={m.active} max={m.total} color="var(--chart-2)" />}
          />
          <StatTile
            label="On probation"
            value={m.probation}
            tone={m.probation ? 'warning' : 'default'}
            hint="awaiting confirmation"
            viz={<ProgressBar value={m.probation} max={m.total} color="var(--chart-4)" />}
          />
          <StatTile
            label="Timezones"
            value={m.tzCount}
            hint="regions represented"
            viz={<SplitBar segments={m.regionList.map((r, i) => ({ label: r.label, value: r.value, color: REGION_COLORS[i % REGION_COLORS.length] }))} legend />}
          />
        </div>

        {/* Charts */}
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-[15px]">Team by region</CardTitle>
            </CardHeader>
            <CardContent>
              {m.regionList.length ? (
                <BarList data={m.regionList} color="var(--chart-1)" formatValue={(n) => `${n}`} />
              ) : (
                <p className="text-[13px] text-muted-foreground">No data.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-[15px]">Confirmation standing</CardTitle>
            </CardHeader>
            <CardContent className="flex items-center justify-center pt-2">
              <DonutChart
                centerValue={m.total}
                centerLabel="people"
                segments={[
                  { label: 'Confirmed', value: m.confirmed, color: 'var(--chart-2)' },
                  { label: 'Probation', value: m.probation, color: 'var(--chart-4)' },
                ]}
              />
            </CardContent>
          </Card>
        </div>

        <DataTable columns={columns} data={employees} loading={isLoading} searchPlaceholder="Search employees…" />
      </div>

      {formModal.isOpen && (
        <EmployeeFormDialog
          key={formModal.mode === 'edit' ? formModal.data?.id : 'create'}
          open
          onOpenChange={(o) => !o && formModal.close()}
          employee={formModal.mode === 'edit' ? formModal.data : null}
          onSubmit={handleSubmit}
        />
      )}

      <ConfirmDialog
        open={deleteModal.isOpen}
        onOpenChange={(o) => !o && deleteModal.close()}
        title="Remove employee"
        description={`Remove ${deleteModal.data?.name}? Their attendance history is retained.`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
      />
    </div>
  );
}
