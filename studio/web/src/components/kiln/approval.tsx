'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { Mark } from './steps';
import { Kbds } from './kbd';
import { tip } from './tooltip-attrs';
import { useSwap } from './use-swap';

export type ApprovalKind = 'brief' | 'plan' | 'risk';

const WORDS: Record<ApprovalKind, { approve?: string; keep?: string; done: string }> = {
  brief: { approve: 'Approve and build', keep: 'Keep refining', done: 'Brief approved' },
  plan: { approve: 'Approve the plan and build', keep: 'Try another look', done: 'Plan approved' },
  risk: { done: '' },
};

/**
 * Kiln ApprovalCard: stops Studio until the person decides (the brief before it builds, an old project's plan before it builds, an
 * irreversible change). `open` waits; `busy` is the beat after the click (the primary swaps to a check and "Approved");
 * `done` folds the card to one line that opens what was approved. ⌘↵ approves an open brief or plan card, never a `risk` one.
 * `held`: the primary waits for something the card says is under way (a look being made again), and `held` says what for (its tooltip): it is dimmed, stays in the tab
 * order (`aria-disabled`) and does nothing, ⌘↵ too.
 * `chord` false: ⌘↵ is left to the page, for a card drawn as a specimen beside cards that take it (the gallery's): the first open card to listen takes the chord,
 * and a specimen mounted before them would take it from them. Its key hint still shows, as it does on the card it stands for.
 * The words keep their names in both Simple and Technical; `detail` is Technical's mono gate line. A `risk` card must bring its
 * own verbs (`approveLabel`, `keepLabel`, `approvedLabel`, `done`): "Remove phone numbers", never "Confirm".
 */
export function ApprovalCard({ kind, state, title, facts, detail, approveLabel, keepLabel, approvedLabel = 'Approved', done, held, chord = true, onApprove, onSecondary, onOpen, enter, children }: {
  kind: ApprovalKind;
  state: 'open' | 'busy' | 'done';
  title: string;
  /** One line of what decides it ("88% covered · nothing blocking · version 2"); use `<span className="k-num">` for numbers. */
  facts: ReactNode;
  detail?: string;
  approveLabel?: string;
  keepLabel?: string;
  /** The primary after the click ("Approved"; "Removed" for a `risk` card). */
  approvedLabel?: string;
  /** The folded line: "Plan approved" and, after a dot, `rest` ("6 screens"). */
  done?: { text?: string; rest?: ReactNode };
  /** The primary waits (see above). */
  held?: string;
  /** ⌘↵ approves this card while it is open (the default); false leaves the chord to the page (see above). */
  chord?: boolean;
  onApprove: () => void;
  /** Keep refining, Try another look, or the risk card's "Keep …". */
  onSecondary?: () => void;
  /** The folded line opens what was approved. */
  onOpen?: () => void;
  /** The card has just arrived: it rises in. */
  enter?: boolean;
  /**
   * An app's body (plan mode), between the facts and the actions (`.k-approval__body`): what will be built (`.k-approval__summary`), what Studio decided
   * (`.k-approval__decided`) and what is ready for the build (`.k-approval__ready`). It folds away with the card.
   */
  children?: ReactNode;
}) {
  const titleId = useId();
  const words = WORDS[kind];
  const [approved, swapping] = useSwap(state !== 'open');
  const latest = useRef(onApprove);
  useEffect(() => { latest.current = onApprove; });

  useEffect(() => {
    if (state !== 'open' || kind === 'risk' || held || !chord) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.repeat && !e.defaultPrevented) { e.preventDefault(); latest.current(); }   // the first open card takes the chord
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state, kind, held, chord]);

  const line = done?.text ?? words.done;
  return (
    <div className={cn('k-approval', enter && 'k-approval--in')} data-state={state === 'open' ? 'waiting' : state === 'busy' ? 'approving' : 'done'} data-kind={kind} role="group" aria-labelledby={titleId}>
      <div className="k-approval__full">
        <div className="k-approval__in">
          <div className="k-approval__head">
            <h3 className="k-approval__title" id={titleId}>{title}</h3>
            <p className="k-approval__meta">
              {kind === 'risk' && <><span className="k-approval__risk"><Icon name="warning-octagon" size="sm" />Can&apos;t be undone</span> · </>}
              {facts}
            </p>
            {detail && <p className="k-approval__detail">{detail}</p>}
          </div>
          {children && <div className="k-approval__body">{children}</div>}
          <div className="k-approval__acts">
            <button type="button" className={cn('k-btn', kind === 'risk' ? 'k-btn--danger' : 'k-btn--primary')} data-swapping={swapping ? '' : undefined} aria-disabled={held ? true : undefined} {...tip(held)} onClick={() => { if (state === 'open' && !held) onApprove(); }}>
              <span className="k-btn__label">
                {approved ? <><Icon name="check" />{approvedLabel}</> : <>{approveLabel ?? words.approve}{kind !== 'risk' && <> <Kbds keys={['⌘', '↵']} hint /></>}</>}
              </span>
            </button>
            <button type="button" className="k-btn k-btn--secondary" onClick={() => { if (state === 'open') onSecondary?.(); }}><span className="k-btn__label">{keepLabel ?? words.keep}</span></button>
          </div>
        </div>
      </div>
      <div className="k-approval__done">
        <button type="button" className="k-answered k-approval__line" {...tip('Open it')} onClick={onOpen}>
          <span className="k-answered__mark"><Mark s="done" /></span>
          <span><span className="k-answered__a">{line}{done?.rest && <span className="k-approval__rest"> · {done.rest}</span>}</span></span>
        </button>
      </div>
      <span className="k-sr" aria-live="polite">{state === 'done' ? line : ''}</span>
    </div>
  );
}
