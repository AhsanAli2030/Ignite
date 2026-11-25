'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { followWork, workOver } from '@/components/studio/workspace/follow-work';

/**
 * What is being done in the conversation now: a step that runs (not one folded away: a build's pages are their one step then; nor the app interview's plan
 * steps, pinned in view at the top: plan-steps.tsx), a thought that is written, a change that is applied.
 */
const LIVE = '.k-step[data-s="live"]:not([inert] *):not([data-plan-steps] *), .k-msg__think[data-state="live"], .k-change[data-state="applying"]';
/** What is pinned at the top of the conversation as it scrolls (an app interview's plan steps): a question the rail rests on is kept clear of it. */
const PINNED = '[data-plan-steps]';

/**
 * The conversation's scroll (`.s-thread`), newest at the bottom. It follows what is added (a message, a streamed word) and
 * keeps the bottom in view when it gets shorter (the composer grows a chip or a line) while the person is at the bottom, and
 * leaves them where they are once they scroll up. An open question that, with what follows it, is more than the rail holds is shown from its top, not from its end.
 */
export function Thread({ children, turn }: { children?: ReactNode; /** The interview's turn is in the rail (a question, or the wait): `data-turn`, for the room a character needs under it. */ turn?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);

  useEffect(() => {
    const t = el.current;
    if (!t) return;
    // Where the conversation rests: its end. But when the open question and what follows it (its answers, a card under them) are more than the rail holds, it rests
    // at the question's top: the words are read before the answers, and whatever does not fit is a scroll below (Enter sends from anywhere). Of a question and the
    // card that says the brief is ready, when both do not fit, the question is the one in view: the brief's own header and the character say it is ready too.
    // `said`: the question the rail last came to rest on.
    let said: string | null = null;
    const rest = () => {
      const q = t.querySelector<HTMLElement>('.k-ask__q'), ask = q?.closest<HTMLElement>('.k-ask') ?? null, end = t.scrollHeight - t.clientHeight;
      const pin = t.querySelector<HTMLElement>(PINNED)?.offsetHeight ?? 0;
      let y = 0, n: HTMLElement | null = ask;
      while (n && n !== t && t.contains(n)) { y += n.offsetTop; n = n.offsetParent as HTMLElement | null; }   // its place in the rail's content, whatever is moving it on screen
      if (ask && n !== t) y -= t.offsetTop;
      return { key: q?.textContent ?? null, top: ask ? Math.min(end, Math.max(0, y - 16 - pin)) : end };
    };
    const onScroll = () => { stuck.current = t.scrollTop >= rest().top - 80; };
    const follow = () => {
      if (!stuck.current) return;
      const { key, top } = rest();
      // a new question (or none any more) is come to; within one question the person may be anywhere between its top and the end, and is left there
      if (key !== said || t.scrollTop < top) t.scrollTo({ top, behavior: 'instant' });
      said = key;
    };
    follow();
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

  return <div className="s-thread" data-k-fade data-turn={turn ? '' : undefined} ref={el}>{children}</div>;
}
