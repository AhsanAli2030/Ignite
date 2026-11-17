'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useAnswerKeys } from '@/components/kiln/question';
import { followWork, workOver } from '@/components/studio/workspace/follow-work';

const noop = () => {};
/** What is being done in the conversation now: a step that runs, a thought that is written, a change that is applied. */
const LIVE = '.k-step[data-s="live"], .k-msg__think[data-state="live"], .k-change[data-state="applying"]';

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
    // away from its end while Studio works, the conversation says so at its foot (follow-work.ts): it keeps its end by itself, and does not glide
    let raf = 0;
    const live = () => {
      raf = 0;
      const el = [...t.querySelectorAll(LIVE)].pop();
      if (el) void followWork(el, { run: 'thread', key: 'live', say: 'Studio is working', scroller: t, own: { paused: () => !stuck.current }, quiet: true });
      else workOver('thread');
    };
    const mutated = () => { follow(); raf ||= requestAnimationFrame(live); };
    const watch = new MutationObserver(mutated);
    watch.observe(t, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-s', 'data-state'] });
    const resize = new ResizeObserver(follow);
    resize.observe(t);
    live();
    return () => { t.removeEventListener('scroll', onScroll); watch.disconnect(); resize.disconnect(); cancelAnimationFrame(raf); workOver('thread'); };
  }, []);

  return <div className="s-thread" data-k-fade ref={el}>{children}</div>;
}
