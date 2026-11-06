import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';

export type StepState = 'todo' | 'doing' | 'done' | 'stopped' | 'failed';
export type StepItem = {
  /** The outcome, worded for the state (Make, Making, Made the Today page): one subject through every state. */
  label: string;
  state: StepState;
  /** What is happening now, as a number when there is one ("Adding example appointments · 18 of 36"); for a failed step, why. */
  sub?: ReactNode;
  /** Technical's mono line: the tool and its time (`put_page today · 4.2s`). */
  tech?: string;
  /** A step that names a page that exists links to it. */
  href?: string;
  onOpen?: () => void;
};

const S: Record<StepState, string> = { todo: 'next', doing: 'live', done: 'done', stopped: 'stopped', failed: 'failed' };

/**
 * Kiln StepList: the steps Studio takes, worded as outcomes, shown while it plans or builds and kept as the record. A stopped
 * or failed step carries its own word ("Stopped", "Didn't finish"). `enter`: arriving steps rise in, one after another.
 */
export function Steps({ steps, enter, label, className }: { steps: StepItem[]; enter?: boolean; label?: string; className?: string }) {
  return (
    // [&_a>svg]: Tailwind's preflight makes every svg a block; a step link's arrow follows its last word, as Kiln draws it
    <ol className={cn('k-steps [&_a>svg]:inline-block', enter && 'k-steps--enter', className)} aria-label={label}>
      {steps.map((s, i) => (
        <li key={i} className="k-step" data-s={S[s.state]} style={{ '--i': i } as CSSProperties} aria-current={s.state === 'doing' ? 'step' : undefined}>
          <span className="k-step__icon">
            <span className="k-step__g k-step__g--next"><span className="k-step__hollow" /></span>
            <span className="k-step__g k-step__g--live"><span className="k-spinner k-spinner--heat" /></span>
            <span className="k-step__g k-step__g--done"><Icon name="check" size="sm" /></span>
            <span className="k-step__g k-step__g--stopped"><span className="k-step__square" /></span>
            <span className="k-step__g k-step__g--failed"><Icon name="warning-circle" size="sm" /></span>
          </span>
          <span className="k-step__body">
            <span className="k-step__label">
              {s.href ? (
                <a className="k-step__link" href={s.href} onClick={s.onOpen && ((e) => { e.preventDefault(); s.onOpen?.(); })}>{s.label}<Icon name="arrow-up-right" size="sm" /></a>
              ) : s.label}
            </span>
            <span className="k-step__subwrap">
              <span className="k-step__subclip">
                <span className="k-step__sub">
                  {s.state === 'stopped' ? <span className="k-step__word">Stopped</span>
                    : s.state === 'failed' ? <><span className="k-step__word">Didn&apos;t finish</span>{s.sub && <> · {s.sub}</>}</>
                    : s.sub}
                </span>
              </span>
            </span>
            {s.tech && <span className="k-step__detail">{s.tech}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
