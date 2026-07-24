'use client';

import '@xyflow/react/dist/style.css';

import * as React from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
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
import { useMounted } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { erdSchema as schema } from '@/lib/mock/erd/data';
import { DETAIL_LEVELS, type DetailLevel, type ErdRelationship } from '@/lib/mock/erd/schema';
import { layoutErd, nodeSize } from './layout-elk';
import { ModuleRail } from './module-rail';
import { RelationEdge } from './relation-edge';
import { TableInspector } from './table-inspector';
import { TableNode, type TableNodeType } from './table-node';

const nodeTypes = { table: TableNode };
const edgeTypes = { relation: RelationEdge };
const moduleById = new Map(schema.modules.map((m) => [m.id, m]));
const tableById = new Map(schema.tables.map((t) => [t.id, t]));

/** Cardinality from the child's FK column: unique → 1:1, nullable → optional. */
function cardinality(rel: ErdRelationship): { oneToOne: boolean; optional: boolean } {
  const col = tableById.get(rel.fromTable)?.columns.find((c) => c.name === rel.fromColumns[0]);
  return { oneToOne: !!col?.isUnique, optional: !!col?.nullable };
}

function Canvas() {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  const [active, setActive] = React.useState<string>('all');
  const [level, setLevel] = React.useState<DetailLevel>('keys');
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNodeType>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [loading, setLoading] = React.useState(true);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [focusId, setFocusId] = React.useState<string | null>(null);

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
        const { oneToOne, optional } = cardinality(r);
        return {
          id: r.id,
          source: r.fromTable,
          target: r.toTable,
          type: 'relation',
          data: { oneToOne, optional, crossModule: cross, emphasis: 'normal' },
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

  // Neighbourhood of the focused table (itself + everything it links to).
  const near = React.useMemo(() => {
    if (!focusId) return null;
    const s = new Set<string>([focusId]);
    for (const r of schema.relationships) {
      if (r.fromTable === focusId) s.add(r.toTable);
      if (r.toTable === focusId) s.add(r.fromTable);
    }
    return s;
  }, [focusId]);

  // Overlay the highlight onto the laid-out nodes/edges without re-running layout.
  const displayNodes = React.useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: { ...n.data, dimmed: near ? !near.has(n.id) : false, focused: n.id === focusId },
      })),
    [nodes, near, focusId],
  );
  const displayEdges = React.useMemo(
    () =>
      edges.map((e) => {
        const emphasis = !focusId ? 'normal' : e.source === focusId || e.target === focusId ? 'hot' : 'dim';
        return { ...e, data: { ...e.data, emphasis } };
      }),
    [edges, focusId],
  );

  // Single click highlights the neighbourhood; double click opens the inspector.
  const onNodeClick = React.useCallback((_e: React.MouseEvent, node: TableNodeType) => {
    if (node.data.ghost) setActive(node.data.table.moduleId);
    setFocusId(node.id);
  }, []);

  const onNodeDoubleClick = React.useCallback((_e: React.MouseEvent, node: TableNodeType) => {
    setFocusId(node.id);
    setSelectedId(node.id);
  }, []);

  const clearFocus = React.useCallback(() => {
    setFocusId(null);
    setSelectedId(null);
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
          setFocusId(null);
        }}
      />

      <div className="relative min-w-0 flex-1">
        <ReactFlow
          nodes={displayNodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          onNodeDoubleClick={onNodeDoubleClick}
          onPaneClick={clearFocus}
          minZoom={0.1}
          maxZoom={2.5}
          fitView
          colorMode={mounted && resolvedTheme === 'dark' ? 'dark' : 'light'}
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
            <span
              suppressHydrationWarning
              className="hidden rounded-lg border border-border bg-card px-2.5 py-1.5 font-mono text-[10px] text-faint shadow-[var(--shadow-sm)] sm:block"
            >
              generated {mounted ? new Date(schema.generatedAt).toLocaleDateString() : ''}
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
          setFocusId(id);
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
