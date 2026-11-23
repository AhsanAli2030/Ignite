'use client';

/**
 * A build's pages as one step in the thread, in the place of a line per page: what is being written now (the page by its name, the part it is on),
 * how many are made of how many, and a field of small marks, one per page in the build's order, each in the colour of the role whose page it is (as its
 * card is on the canvas): an outline to come, heat while it is written, its role's colour once made, the danger edge where it failed, grey where a stop
 * left it. Pressing it opens the line per page as it was (their Technical tails, the link that shows a page on the canvas); pressing again folds it.
 */
import { useId, useState, type CSSProperties } from 'react';
import { Icon } from '@/components/kiln/icon';
import { STEP_S, StepIcon, Steps, type StepItem, type StepState } from '@/components/kiln/steps';
import { tip } from '@/components/kiln/tooltip-attrs';
import { roleVars, type RoleTone } from '@/lib/studio/theater/roles';
import { cn } from '@/lib/utils';
import { numWord } from './plan-run';
import './page-count.css';

export function PageCount({ items, tones, end, enter }: {
  /** A step per page, worded and linked as the list draws them, in the build's order. */
  items: StepItem[];
  /** Each page's role colour, in the same order (null: drawn in ink). */
  tones: (RoleTone | null)[];
  /** The build is over without every page made: stopped by the person, or failed (where no page says so itself: a limit, a restart). */
  end: 'stopped' | 'failed' | null;
  /** It arrives while you watch: it rises in, as arriving steps do. */
  enter?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const n = items.length, made = items.filter((s) => s.state === 'done').length;
  // the page that says where the build is: the one being written, else the one that failed, else the one a stop left
  const at = items.find((s) => s.state === 'doing') ?? items.find((s) => s.state === 'failed') ?? items.find((s) => s.state === 'stopped');
  const state: StepState = at?.state ?? (made === n ? 'done' : end ?? (made ? 'doing' : 'todo'));
  const all = n === 1 ? 'page' : `${numWord(n)} pages`;
  const label = at?.label ?? (state === 'done' ? `Made the ${all}` : state === 'doing' ? `Making the ${all}` : `Make the ${all}`);
  const sub = state === 'stopped' ? <span className="k-step__word">Stopped</span>
    : state === 'failed' ? <span className="k-step__word">Didn&apos;t finish</span>
    : at?.sub;
  return (
    <div className={cn('s-pages', enter && 's-pages--enter')} data-open={open ? '' : undefined}>
      <button
        type="button" className="k-step s-pages__head" data-s={STEP_S[state]} aria-current={state === 'doing' ? 'step' : undefined}
        aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} {...tip(open ? 'Fold the pages' : 'Show every page')}
      >
        <StepIcon />
        <span className="k-step__body">
          <span className="s-pages__top">
            {/* a new page's name comes in as the last one goes: keyed, so it swaps rather than changing under the eye */}
            <span key={label} className="k-step__label s-pages__label">{label}</span>
            <span className="s-pages__n"><span className="k-num s-pages__made">{made}</span> of <span className="k-num">{n}</span></span>
            <Icon name="caret-right" size="sm" className="s-pages__caret" />
          </span>
          <span className="k-step__subwrap"><span className="k-step__subclip"><span className="k-step__sub">{sub}</span></span></span>
          <span className="s-pages__field" aria-hidden="true">
            {items.map((s, i) => {
              const t = tones[i];
              return <i key={i} className="s-pages__m" data-s={STEP_S[s.state]} style={t ? ({ '--c': roleVars(t).line } as CSSProperties) : undefined} />;
            })}
          </span>
          <span className="k-step__detail">{at?.tech ?? `put_page ×${n}`}</span>
        </span>
      </button>
      <div className="s-pages__more" id={id} inert={!open}>
        <div className="s-pages__clip"><Steps steps={items} label="Pages" /></div>
      </div>
    </div>
  );
}
