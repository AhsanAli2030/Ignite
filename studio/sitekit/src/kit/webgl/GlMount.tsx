'use client';

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { cn } from '../cn';
import { observeViewport, useMediaQuery } from '../internal/motion';
import { readPalette, useGl, type Palette } from './internal';

/** What every lazily loaded canvas is given, beside its own props. */
export type MountedProps = { palette: Palette; still: boolean; running: boolean; phone: boolean; onReady: () => void; onLost: () => void };

export interface GlMountProps<P> {
  /** The canvas module, imported only when the box nears the screen and WebGL may draw. */
  load: () => Promise<{ default: ComponentType<P & MountedProps> }>;
  props: P;
  /** What shows before the scene draws, and instead of it: in the server's HTML. */
  fallback: ReactNode;
  /** A product the visitor handles: drawn under reduced motion too, but still. */
  interactive?: boolean;
  /** Takes a WebGL context even past the page's budget (an inspector the visitor opened). */
  force?: boolean;
  className?: string;
  /** Told whether the scene is up (so the piece can show its controls). */
  onState?: (s: { ready: boolean; still: boolean }) => void;
  /** The canvas lies over cards that take the pointer themselves: it takes none. */
  passive?: boolean;
  children?: ReactNode;
}

/**
 * A three.js canvas over its own fallback, filling its positioned parent (GlLayer's general form, for the showroom
 * pieces). The module loads only when the box comes near the screen and WebGL may draw; the scene fades in over the
 * fallback once its first frame is up, stops drawing while off screen, and gives way to the fallback if the context is lost.
 */
export function GlMount<P>({ load, props, fallback, interactive, force, className, onState, passive, children }: GlMountProps<P>) {
  const box = useRef<HTMLDivElement>(null);
  const { draw, still } = useGl(box, '300px', { interactive, force });
  const phone = useMediaQuery('(max-width: 47.99rem)');
  const [Comp, setComp] = useState<ComponentType<P & MountedProps> | null>(null);
  const [palette, setPalette] = useState<Palette | null>(null);
  const [ready, setReady] = useState(false);
  const [lost, setLost] = useState(false);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!draw || lost) return;
    let alive = true;
    if (box.current) setPalette(readPalette(box.current));
    load().then((m) => { if (alive) setComp(() => m.default); }).catch(() => setLost(true));
    return () => { alive = false; };
  }, [draw, lost, load]);

  useEffect(() => {
    const el = box.current;
    if (!el || !draw) return;
    const o = observeViewport(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' });
    o.observe(el);
    return () => o.disconnect();
  }, [draw]);

  const up = ready && !lost && !!Comp && draw;
  useEffect(() => { onState?.({ ready: up, still }); }, [up, still, onState]);

  return (
    <div ref={box} data-webgl="" data-webgl-passive={passive ? '' : undefined} data-ready={up ? 'true' : 'false'} className={cn('absolute inset-0', className)}>
      <div data-fit-allow="" aria-hidden="true" className={cn('absolute inset-0 transition-opacity duration-700', up && 'opacity-0')}>{fallback}</div>
      {Comp && palette && !lost && draw && (
        <div aria-hidden="true" className={cn('absolute inset-0', !still && 'transition-opacity duration-1000 ease-out', ready ? 'opacity-100' : 'opacity-0')}>
          <Comp {...props} palette={palette} still={still} running={visible} phone={phone} onReady={() => setReady(true)} onLost={() => setLost(true)} />
        </div>
      )}
      {children}
    </div>
  );
}
