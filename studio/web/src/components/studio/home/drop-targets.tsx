'use client';

/**
 * The two places a carried tile can be dropped, shown only while one is carried: the archive tray, which rises at the bottom edge of the
 * page, and a dashed ring round Gather (the character itself is drawn by its own runtime: the ring is the page's word for "here").
 * Both light when the carried tile is over them. Neither is reachable without a pointer: the tile's menu is the other way to do
 * what they do.
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/kiln/icon';
import { gatherBox, useCarried } from './carry';

export function DropTargets() {
  const c = useCarried();
  const ring = useRef<HTMLDivElement>(null);
  const on = !!c;
  // Gather moves (it hops, it follows the pointer): the ring follows it, a frame at a time, while a tile is carried
  useEffect(() => {
    if (!on) return;
    return window.Kiln.motion.run(() => {
      const el = ring.current, r = gatherBox();
      if (!el) return;
      el.hidden = !r;
      if (r) { el.style.transform = `translate(${r.left}px, ${r.top}px)`; el.style.width = `${r.right - r.left}px`; el.style.height = `${r.bottom - r.top}px`; }
    });
  }, [on]);
  if (typeof document === 'undefined') return null;
  return createPortal(
    <>
      <div ref={ring} className="s-ring" hidden data-up={on ? '' : undefined} data-over={c?.over === 'gather' ? '' : undefined} aria-hidden="true" />
      <div className="s-tray" data-up={c && !c.archived ? '' : undefined} data-over={c?.over === 'tray' ? '' : undefined} aria-hidden="true" inert>
        <Icon name="archive" />
        <span>Archive</span>
      </div>
    </>,
    document.body,
  );
}
