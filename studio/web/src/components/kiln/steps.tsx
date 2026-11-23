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

/** A step's state as Kiln draws it (`data-s`). */
export const STEP_S: Record<StepState, string> = { todo: 'next', doing: 'live', done: 'done', stopped: 'stopped', failed: 'failed' };

/**
 * Kiln's step mark, one family drawn small: an outline for what is to come, heat while it runs, a dot of ink once done, a grey square where it was stopped,
 * the warning glyph where it failed; for a scene, a dash where it was passed over and a ring of heat while it waits. Decorative: the step's words say it.
 */
export type MarkState = 'next' | 'waiting' | 'live' | 'done' | 'stopped' | 'failed' | 'skipped';
export function Mark({ s, className }: { s: MarkState; className?: string }) {
  return s === 'failed' ? <Icon name="warning-circle" size="sm" className={cn('k-mark--failed', className)} /> : <span className={cn('k-mark', className)} data-s={s} aria-hidden="true" />;
}

/** A step's glyph: each state's mark, one shown at a time, crossfading as the step's `data-s` changes. */
export function StepIcon() {
  return (
    <span className="k-step__icon">
      <span className="k-step__g k-step__g--next"><Mark s="next" /></span>
      <span className="k-step__g k-step__g--live"><Mark s="live" /></span>
      <span className="k-step__g k-step__g--done"><Mark s="done" /></span>
      <span className="k-step__g k-step__g--stopped"><Mark s="stopped" /></span>
      <span className="k-step__g k-step__g--failed"><Mark s="failed" /></span>
    </span>
  );
}

/**
 * Kiln StepList: the steps Studio takes, worded as outcomes, shown while it plans or builds and kept as the record. A stopped
 * or failed step carries its own word ("Stopped", "Didn't finish"). `enter`: arriving steps rise in, one after another.
 */
export function Steps({ steps, enter, label, className }: { steps: StepItem[]; enter?: boolean; label?: string; className?: string }) {
  return (
    // [&_a>svg]: Tailwind's preflight makes every svg a block; a step link's arrow follows its last word, as Kiln draws it
    <ol className={cn('k-steps [&_a>svg]:inline-block', enter && 'k-steps--enter', className)} aria-label={label}>
      {steps.map((s, i) => (
        <li key={i} className="k-step" data-s={STEP_S[s.state]} style={{ '--i': i } as CSSProperties} aria-current={s.state === 'doing' ? 'step' : undefined}>
          <StepIcon />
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
