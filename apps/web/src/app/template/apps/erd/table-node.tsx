'use client';

import { memo } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { KeyRound, Link2 } from 'lucide-react';
import type { DetailLevel, ErdTable } from '@/lib/mock/erd/schema';
import { cn } from '@/lib/utils';

export interface TableNodeData extends Record<string, unknown> {
  table: ErdTable;
  moduleColor: string;
  moduleName: string;
  level: DetailLevel;
  ghost?: boolean;
  dimmed?: boolean;
  focused?: boolean;
}

export type TableNodeType = Node<TableNodeData, 'table'>;

function ColRow({ name, type, pk, fk, nullable }: { name: string; type: string; pk?: boolean; fk?: boolean; nullable?: boolean }) {
  return (
    <div className="flex h-[26px] items-center gap-2 px-3 text-[12px]">
      <span className="flex w-4 shrink-0 justify-center">
        {pk ? <KeyRound className="h-3 w-3 text-primary" /> : fk ? <Link2 className="h-3 w-3 text-info" /> : null}
      </span>
      <span className={cn('min-w-0 flex-1 truncate font-[family-name:var(--font-geist-mono)] text-foreground', pk && 'font-semibold')}>
        {name}
      </span>
      <span className={cn('shrink-0 pl-2 font-[family-name:var(--font-geist-mono)] text-[11px]', nullable ? 'italic text-muted-foreground/70' : 'text-muted-foreground')}>
        {type}
      </span>
    </div>
  );
}

function TableNodeInner({ data, selected }: NodeProps<TableNodeType>) {
  const { table, moduleColor, moduleName, level, ghost, dimmed, focused } = data;

  const header = (
    <div
      className="flex h-11 shrink-0 items-center gap-2 rounded-t-[7px] border-b border-border px-3"
      style={{ borderTop: `3px solid ${moduleColor}` }}
    >
      <span className="min-w-0 flex-1 truncate font-[family-name:var(--font-geist-mono)] text-[13px] font-semibold text-foreground">{table.name}</span>
      {ghost && <span className="shrink-0 rounded bg-muted px-1.5 text-[10px] text-muted-foreground">{moduleName}</span>}
    </div>
  );

  const keyCols = table.columns.filter((c) => c.isPrimaryKey || c.isForeignKey);

  return (
    <div
      className={cn(
        'h-full w-full overflow-hidden rounded-lg border bg-card shadow-[var(--shadow-sm)] transition-opacity',
        focused || selected ? 'border-primary ring-2 ring-primary/40' : 'border-border',
        ghost && 'border-dashed opacity-80',
        dimmed && 'opacity-20',
      )}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-transparent" />

      {header}

      {!ghost && level === 'keys' && (
        <div className="py-1">
          {keyCols.length ? (
            keyCols.map((c) => <ColRow key={c.name} name={c.name} type={c.type} pk={c.isPrimaryKey} fk={c.isForeignKey} nullable={c.nullable} />)
          ) : (
            <div className="px-3 py-1 text-[11px] text-muted-foreground">no keys</div>
          )}
        </div>
      )}

      {!ghost && level === 'full' && (
        <div className="h-[calc(100%-44px)] overflow-y-auto py-1">
          {table.columns.map((c) => (
            <ColRow key={c.name} name={c.name} type={c.type} pk={c.isPrimaryKey} fk={c.isForeignKey} nullable={c.nullable} />
          ))}
        </div>
      )}
    </div>
  );
}

export const TableNode = memo(TableNodeInner);
