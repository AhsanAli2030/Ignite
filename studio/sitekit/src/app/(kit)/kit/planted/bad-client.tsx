'use client';

import { useEffect, useRef, useState } from 'react';

/** Not in the server's HTML: with no JavaScript there is nothing. */
export function ClientOnly() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  return on ? <p>Only there after the page has loaded</p> : null;
}

/** Moves for ever, whatever the visitor asked for. */
export function Moving() {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    let frame = 0;
    const tick = (t: number) => {
      if (ref.current) ref.current.style.transform = `translateX(${Math.round(Math.sin(t / 173) * 40)}px)`;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return <p ref={ref} className="w-fit">Moves for ever</p>;
}
