'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * Kiln Mention: a person, page or record named in prose, in `ink` at 600. `refKey` is Kiln's ref (`page:today`, `role:physio`,
 * `new:Receptionist`; it is not called `ref` because React keeps that name). `isNew`: not in the app yet, dashed. `hot`: Studio
 * just understood it, so it comes in `ember-text` and cools to ink.
 */
export function Mention({ refKey, children, isNew, hot }: { refKey: string; children: ReactNode; isNew?: boolean; hot?: boolean }) {
  const [warm, setWarm] = useState(!!hot);
  useEffect(() => {
    if (!hot) return;
    let id = requestAnimationFrame(() => { id = requestAnimationFrame(() => setWarm(false)); });   // painted hot first, then the colour transition runs
    return () => cancelAnimationFrame(id);
  }, [hot]);
  return (
    <span className={cn('k-mention', isNew && 'k-mention--new', warm && 'is-hot')} contentEditable={false} data-ref={refKey}>
      {children}
    </span>
  );
}

const WRITTEN = /\[\[([^|\]]+)\|([^\]]+)\]\]/g;

/** Text where Kiln's `[[shown words|ref]]` marks a mention (see Kiln.write.render). */
export function Mentions({ text, hot }: { text: string; hot?: boolean }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(WRITTEN)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    out.push(<Mention key={m.index} refKey={m[2]} isNew={m[2].startsWith('new:')} hot={hot}>{m[1]}</Mention>);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}
