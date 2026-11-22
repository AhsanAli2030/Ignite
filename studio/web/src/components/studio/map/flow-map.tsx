'use client';

import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react';
import type { MapData, MapLook, MapStage, StateInit } from 'studio-shared';
import { cn } from '@/lib/utils';
import { FlowMapEngine, type FlowMapOptions } from './flowmap';
import './flowmap.css';

export type FlowMapProps = {
  data: MapData;
  stage?: MapStage;
  /** Initial states (a string sets every node and record); a later change sets the pieces whose value changed. */
  state?: StateInit;
  look?: MapLook | null;
  /** Read whenever the engine renders a node's slot (setStage, redraw, Simple/Technical); changing it redraws nothing. */
  content?: FlowMapOptions['content'];
  onPick?: FlowMapOptions['onPick'];
  onLight?: FlowMapOptions['onLight'];
  /** The engine: setStage, state, fill, hot, wear, setLook, redraw, slot, node, record, edge, light, fade, layout, orient, states. */
  ref?: Ref<FlowMapEngine>;
  className?: string;
};

/**
 * The flow map (the Brief view and the Build view draw the same map, in the same places: an app's at the plan stage from the Brief
 * on, a website's Brief at the brief stage, with no records lane, so its pages have the room in the narrower pane): mounts the engine
 * once, forwards prop changes to its API, and destroys it on unmount. React never renders the board; size the root with `className`.
 */
export function FlowMap({ data, stage = 'plan', state, look = null, content, onPick, onLight, ref, className }: FlowMapProps) {
  const root = useRef<HTMLDivElement>(null);
  const map = useRef<FlowMapEngine | null>(null);
  const latest = useRef({ data, stage, state, look, content, onPick, onLight });
  const shown = useRef(state);

  useLayoutEffect(() => { latest.current = { data, stage, state, look, content, onPick, onLight }; });
  useLayoutEffect(() => {
    const p = latest.current;
    const m = new FlowMapEngine(root.current!, {
      data: p.data, stage: p.stage, state: p.state, look: p.look,
      content: (n, s) => latest.current.content?.(n, s) ?? null,
      onPick: (key, el) => latest.current.onPick?.(key, el),
      onLight: (key) => latest.current.onLight?.(key),
    });
    map.current = m;
    shown.current = p.state;
    return () => { m.destroy(); map.current = null; };
  }, []);
  useImperativeHandle(ref, () => map.current!, []);

  useLayoutEffect(() => { const m = map.current; if (m && m.data !== data) m.setData(data, latest.current.state); }, [data]);
  useLayoutEffect(() => { const m = map.current; if (m && m.stage() !== stage) m.setStage(stage); }, [stage]);
  useLayoutEffect(() => { map.current?.setLook(look); }, [look]);
  useLayoutEffect(() => {
    const m = map.current, was = shown.current;
    shown.current = state;
    if (!m || was === state) return;
    for (const id of m.ids()) {
      const s = typeof state === 'string' ? state : state?.[id], w = typeof was === 'string' ? was : was?.[id];
      if (s && s !== w) m.state(id, s);
    }
  }, [state]);

  return <div ref={root} className={cn('s-fm', className)} />;
}
