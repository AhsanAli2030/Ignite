'use client';

import '@xyflow/react/dist/style.css';

import * as React from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import { Loader2, Maximize2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { erdSchema as schema } from '@/lib/mock/erd/data';
import { DETAIL_LEVELS, type DetailLevel } from '@/lib/mock/erd/schema';
import { layoutErd, nodeSize } from './layout-elk';
import { ModuleRail } from './module-rail';
import { TableInspector } from './table-inspector';
import { TableNode, type TableNodeType } from './table-node';

const nodeTypes = { table: TableNode };
const moduleById = new Map(schema.modules.map((m) => [m.id, m]));
const tableById = new Map(schema.tables.map((t) => [t.id, t]));
const CROSS = '#6366F1';

function Canvas() {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const [active, setActive] = React.useState<string>('all');
  const [level, setLevel] = React.useState<DetailLevel>('keys');
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [loading, setLoading] = React.useState(true);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const counts = React.useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of schema.tables) c[t.moduleId] = (c[t.moduleId] ?? 0) + 1;
    return c;
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const visible = active === 'all' ? schema.tables : schema.tables.filter((t) => t.moduleId === active);
      const visibleIds = new Set(visible.map((t) => t.id));

      // Ghost nodes: external tables referenced by (or referencing) the visible set (FR-1.4).
      const ghostIds = new Set<string>();
      if (active !== 'all') {
        for (const r of schema.relationships) {
          if (visibleIds.has(r.fromTable) && !visibleIds.has(r.toTable)) ghostIds.add(r.toTable);
          if (visibleIds.has(r.toTable) && !visibleIds.has(r.fromTable)) ghostIds.add(r.fromTable);
        }
      }

      const nodeIds = [...visibleIds, ...ghostIds];
      const idSet = new Set(nodeIds);
      const sizeInputs = nodeIds.map((id) => {
        const s = nodeSize(tableById.get(id)!, level, ghostIds.has(id));
        return { id, width: s.width, height: s.height };
      });
      const relEdges = schema.relationships.filter((r) => idSet.has(r.fromTable) && idSet.has(r.toTable));

      const boxes = await layoutErd({
        nodes: sizeInputs,
        edges: relEdges.map((r) => ({ id: r.id, source: r.fromTable, target: r.toTable })),
      });
      if (cancelled) return;

      const rfNodes: TableNodeType[] = nodeIds.map((id) => {
        const t = tableById.get(id)!;
        const box = boxes.get(id)!;
        const mod = moduleById.get(t.moduleId)!;
        return {
          id,
          type: 'table',
          position: { x: box.x, y: box.y },
          style: { width: box.width, height: box.height },
          data: { table: t, moduleColor: mod.color, moduleName: mod.name, level, ghost: ghostIds.has(id) },
        };
      });

      const rfEdges: Edge[] = relEdges.map((r) => {
        const cross = r.crossModule || tableById.get(r.fromTable)!.moduleId !== tableById.get(r.toTable)!.moduleId;
        const color = cross ? CROSS : 'var(--border-strong)';
        return {
          id: r.id,
          source: r.fromTable,
          target: r.toTable,
          type: 'smoothstep',
          markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color },
          style: { stroke: color, strokeWidth: 1.5, strokeDasharray: cross ? '5 4' : undefined },
        };
      });

      setNodes(rfNodes);
      setEdges(rfEdges);
      setLoading(false);
      requestAnimationFrame(() => rf.fitView({ padding: 0.2, duration: 300 }));
    })();
    return () => {
      cancelled = true;
    };
  }, [active, level, rf, setNodes, setEdges]);

  const onNodeClick = React.useCallback((_e: React.MouseEvent, node: TableNodeType) => {
    if (node.data.ghost) setActive(node.data.table.moduleId);
    setSelectedId(node.id);
  }, []);

  const selectedTable = selectedId ? tableById.get(selectedId) ?? null : null;

  return (
    <div className="flex h-full min-h-0">
      <ModuleRail
        modules={schema.modules}
        counts={counts}
        active={active}
        total={schema.tables.length}
        onSelect={(id) => {
          setActive(id);
          setSelectedId(null);
        }}
      />

      <div className="relative min-w-0 flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onPaneClick={() => setSelectedId(null)}
          minZoom={0.1}
          maxZoom={2.5}
          fitView
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          // Trackpad: two-finger scroll pans, pinch zooms (⌘/ctrl+scroll also zooms).
          panOnScroll
          zoomOnScroll={false}
          zoomOnPinch
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--border)" />
          <Controls showInteractive={false} className="!border !border-border !bg-card !shadow-[var(--shadow-sm)]" />
          <MiniMap
            pannable
            zoomable
            nodeStrokeWidth={0}
            nodeColor={(n) => moduleById.get((n.data as TableNodeType['data']).table.moduleId)?.color ?? 'var(--muted)'}
            maskColor="color-mix(in srgb, var(--background) 68%, transparent)"
            className="!border !border-border !bg-card"
          />
        </ReactFlow>

        {/* floating toolbar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-card p-1 shadow-[var(--shadow-sm)]">
            {DETAIL_LEVELS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setLevel(d.id)}
                className={cn(
                  'rounded-md px-3 py-1 text-xs font-medium transition-colors',
                  level === d.id ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div className="pointer-events-auto flex items-center gap-2">
            <span className="hidden rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[10px] text-faint shadow-[var(--shadow-sm)] sm:block">
              generated {new Date(schema.generatedAt).toLocaleDateString()}
            </span>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => rf.fitView({ padding: 0.2, duration: 300 })}>
              <Maximize2 className="h-3.5 w-3.5" />
              Fit
            </Button>
          </div>
        </div>

        {loading && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-sm">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>

      <TableInspector
        table={selectedTable}
        schema={schema}
        onOpenChange={(o) => !o && setSelectedId(null)}
        onNavigate={(id) => {
          const t = tableById.get(id);
          if (t && active !== 'all' && t.moduleId !== active) setActive(t.moduleId);
          setSelectedId(id);
        }}
      />
    </div>
  );
}

export function ErdView() {
  return (
    <ReactFlowProvider>
      <Canvas />
    </ReactFlowProvider>
  );
}
