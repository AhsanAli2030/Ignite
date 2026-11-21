'use client';

/**
 * The Build theater's one canvas and its camera. React Flow draws the world (laid out once) and moves the camera; the
 * camera flies — a smooth zoom out and in — to whatever the director points at, unless the person has taken it (a drag
 * or a scroll), until they ask to follow again. Flights never wait on each other: a newer one simply takes over.
 */
import '@xyflow/react/dist/style.css';

import { useEffect, useRef, useState } from 'react';
import { Background, BackgroundVariant, ReactFlow, ReactFlowProvider, getViewportForBounds, useReactFlow, type Edge, type EdgeTypes, type Node, type NodeTypes } from '@xyflow/react';
import { useTheme } from 'next-themes';
import type { Rect } from '@/lib/studio/theater/world';
import { edgeTypes, nodeTypes } from './nodes';

export type CameraTarget = { key: string; rect: Rect; zoom: 'storyboard' | 'region' | 'item' };
export type Insets = { top: number; right: number; bottom: number; left: number };

const MAX_ZOOM: Record<CameraTarget['zoom'], number> = { storyboard: 0.55, region: 0.9, item: 1.25 };

function Camera({ target, follow, insets, reduced, box, onFlying, ready }: { target: CameraTarget | null; follow: boolean; insets: Insets; reduced: boolean; box: React.RefObject<HTMLDivElement | null>; onFlying: (on: boolean) => void; ready: boolean }) {
  const rf = useReactFlow();
  const last = useRef<string>('');
  const flown = useRef(false);
  const flight = useRef(0);
  const lastRect = useRef<CameraTarget['rect'] | null>(null);
  const lastAt = useRef(0);
  const lastFollow = useRef(true);
  // following again flies back even to the same place (the person may have moved away from it)
  useEffect(() => { if (!follow) { last.current = ''; lastRect.current = null; } }, [follow]);
  useEffect(() => {
    const el = box.current;
    // a flight asked for before React Flow has its camera would be lost: wait until it is ready
    if (!ready || !target || !follow || !el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const sig = `${target.key}:${Math.round(target.rect.x)}:${Math.round(target.rect.y)}:${Math.round(target.rect.width)}:${Math.round(target.rect.height)}:${w}:${h}:${insets.right}`;
    if (sig === last.current) return;
    // the same place, a little bigger (a page drafted, a row added): fly again only now and then, and only for a real change
    const same = last.current.split(':')[0] === target.key && !!lastRect.current && lastFollow.current === follow;
    if (same) {
      const r0 = lastRect.current!;
      const grew = Math.max(Math.abs(target.rect.width - r0.width) / Math.max(1, r0.width), Math.abs(target.rect.height - r0.height) / Math.max(1, r0.height));
      if (grew < 0.15 || Date.now() - lastAt.current < 3500) return;
    }
    const first = !flown.current;
    flown.current = true;
    last.current = sig;
    lastRect.current = target.rect;
    lastAt.current = Date.now();
    lastFollow.current = follow;
    const pad = { top: `${insets.top}px`, right: `${insets.right}px`, bottom: `${insets.bottom}px`, left: `${insets.left}px` } as const;
    const vp = getViewportForBounds(target.rect, w, h, 0.04, MAX_ZOOM[target.zoom], pad);
    const cur = rf.getViewport();
    // longer for farther: across the canvas, or a big change of zoom
    const far = Math.hypot(vp.x - cur.x, vp.y - cur.y) / Math.max(w, h) + Math.abs(Math.log((vp.zoom || 1) / (cur.zoom || 1)));
    const duration = first || reduced ? 0 : Math.round(Math.min(1800, 700 + far * 420));
    const id = ++flight.current;
    if (duration) onFlying(true);
    void rf.setViewport(vp, { duration, interpolate: 'smooth' });
    if (duration) setTimeout(() => { if (flight.current === id) onFlying(false); }, duration + 60);
  });
  return null;
}

/** `types`: the node and edge kinds drawn (an app's by default; a website's theater passes its own). */
export function WorldCanvas({ world, target, follow, onTakeOver, insets, reduced, onFlying, types }: {
  world: { nodes: unknown[]; edges: unknown[] }; target: CameraTarget | null; follow: boolean; onTakeOver: () => void; insets: Insets; reduced: boolean; onFlying: (on: boolean) => void;
  types?: { nodes: NodeTypes; edges: EdgeTypes };
}) {
  const { resolvedTheme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  return (
    <div ref={box} className="absolute inset-0">
      <ReactFlowProvider>
        <ReactFlow
          nodes={world.nodes as Node[]}
          edges={world.edges as Edge[]}
          nodeTypes={types?.nodes ?? nodeTypes}
          edgeTypes={types?.edges ?? edgeTypes}
          minZoom={0.04}
          maxZoom={1.8}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          zoomOnDoubleClick={false}
          // the person moved the camera themselves: stop following until they ask
          onMove={(e) => { if (e) onTakeOver(); }}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
          proOptions={{ hideAttribution: true }}
          onInit={() => setReady(true)}
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1.1} color="var(--border-strong)" />
          <Camera target={target} follow={follow} insets={insets} reduced={reduced} box={box} onFlying={onFlying} ready={ready} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
