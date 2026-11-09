'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useAnswerKeys } from '@/components/kiln/question';

const noop = () => {};

/**
 * The conversation's scroll (`.s-thread`), newest at the bottom. It follows what is added (a message, a streamed word) and
 * keeps the bottom in view when it gets shorter (the composer grows a chip or a line) while the person is at the bottom, and
 * leaves them where they are once they scroll up. `answers` is the open question:
 * 1–N pick an answer (not while typing), and `locked` stops the keys while Studio writes the choice down.
 */
export function Thread({ children, answers }: { children?: ReactNode; answers?: { count: number; locked?: boolean; onPick: (i: number) => void } }) {
  const el = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  useAnswerKeys(answers?.count ?? 0, answers?.onPick ?? noop, !!answers && !answers.locked);

  useEffect(() => {
    const t = el.current;
    if (!t) return;
    t.scrollTo({ top: t.scrollHeight, behavior: 'instant' });
    const onScroll = () => { stuck.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80; };
    const follow = () => { if (stuck.current) t.scrollTo({ top: t.scrollHeight, behavior: 'instant' }); };
    t.addEventListener('scroll', onScroll, { passive: true });
    const watch = new MutationObserver(follow);
    watch.observe(t, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(follow);
    resize.observe(t);
    return () => { t.removeEventListener('scroll', onScroll); watch.disconnect(); resize.disconnect(); };
  }, []);

  return <div className="s-thread" data-k-fade ref={el}>{children}</div>;
}
