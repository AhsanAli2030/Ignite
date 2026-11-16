'use client';

import { useId, useState, type ReactNode } from 'react';
import { useLiveCinderShown } from '@/hooks/use-cinder';
import { useDetail } from '@/lib/studio/detail';
import { COPY_DENIED } from '@/lib/studio/failure';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { tip } from './tooltip-attrs';
import { toast } from './toast';
import { useSwap } from './use-swap';

const mountCinder = (el: HTMLElement | null) => { if (el) window.Kiln?.cinder.mount(el); };

/**
 * Kiln ErrorCard: the moment Studio cannot get past something alone. One `sentence` of what did not happen and why, the way
 * forward (`onFix`, and `onRetry` while `tries` are left; the tooltip counts them), and the raw `details` behind a disclosure
 * (open by default in Technical, with `context`). `fixing`: the status turns to a spinner and `work` says what Studio is doing
 * (`verb`: "Fixing it" or "Trying again"). `fixed` folds the card to one line ("Fixed · added a room to appointments").
 * `title` names the card for assistive technology; Kiln has no title on it, "Didn't work" is the status word. `mark`: Cinder's
 * mark beside "Didn't work"; by default drawn only when the page has no live Cinder (one Cinder per page, Kiln's rule); `glyph`:
 * otherwise a warning keeps its place (build-run.js).
 */
export function ErrorCard({ title, sentence, details, state = 'error', verb = 'Fixing it', work, tries = 0, context, fixed, onFix, onRetry, enter, mark, glyph, safe = 'The last working version is still running', piece, className }: {
  title: string;
  sentence: ReactNode;
  /** The raw error. */
  details: string;
  state?: 'error' | 'fixing' | 'fixed';
  verb?: string;
  work?: string;
  /** Tries left; Try again shows while there are some and `onRetry` is given. */
  tries?: number;
  /** Technical's mono context line (`build 7 · page /patients · failed after 14.2s`). */
  context?: string;
  fixed?: { what: string; tip?: string; onOpen?: () => void };
  onFix: () => void;
  onRetry?: () => void;
  /** The card has just arrived: it rises in and is announced. */
  enter?: boolean;
  mark?: boolean;
  /** Where the mark isn't drawn, a warning glyph keeps its place (the Build screens' card). */
  glyph?: boolean;
  /** What "Nothing is lost" means here (its tooltip). */
  safe?: string;
  /** A card that can be pointed at (use-pointing.ts): its key (`job:<id>`) and what a chip names it. */
  piece?: { key: string; label: string };
  className?: string;
}) {
  const live = useLiveCinderShown();
  const rawId = useId();
  const [detail] = useDetail();
  const [picked, setPicked] = useState<boolean | null>(null);
  const open = picked ?? detail === 'technical';
  const [copied, setCopied] = useState(false);
  const [shown, swapping] = useSwap(copied);

  const copy = () => {
    if (copied) return;
    // "Copied" only when it was: a clipboard that refuses (no permission, a page that is not secure) is said once, in a toast
    (navigator.clipboard?.writeText(context ? `${context}\n${details}` : details) ?? Promise.reject(new Error('no clipboard'))).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1800); },
      () => toast.error(COPY_DENIED),
    );
  };
  const busy = state !== 'error';

  return (
    <div className={cn('k-err', className, enter && 'k-err--in')} data-state={state} data-key={piece?.key} data-label={piece?.label} role={enter ? 'alert' : 'group'} aria-label={title}>
      <div className="k-err__full">
        <div className="k-err__in">
          <div className="k-err__head">
            <span className="k-err__status">
              <span className="k-err__s" data-for="error">{(mark ?? !live) ? <span className="k-cinder" data-cinder="mark" data-scale="2" data-mood="help" ref={mountCinder} /> : glyph && <Icon name="warning-circle" size="sm" />}Didn&apos;t work</span>
              <span className="k-err__s" data-for="fixing"><span className="k-spinner k-spinner--heat" /><span className="k-err__verb">{verb}</span></span>
            </span>
            <span className="k-err__safe" tabIndex={0} {...tip(safe)}><Icon name="shield-check" size="sm" />Nothing is lost</span>
          </div>
          <p className="k-err__what">{sentence}</p>
          <div className="k-err__foot">
            <div className="k-err__swap">
              <div className="k-err__acts">
                <button type="button" className="k-btn k-btn--primary k-btn--sm" inert={busy} onClick={onFix}><span className="k-btn__label">Fix it for me</span></button>
                {onRetry && tries > 0 && (
                  <button type="button" className="k-btn k-btn--secondary k-btn--sm" inert={busy} {...tip(`${tries} ${tries === 1 ? 'try' : 'tries'} left`)} onClick={onRetry}><span className="k-btn__label">Try again</span></button>
                )}
              </div>
              <p className="k-err__work">{work}</p>
            </div>
            <button type="button" className="k-err__more" aria-expanded={open} aria-controls={rawId} onClick={() => setPicked(!open)}>
              <Icon name="caret-right" size="sm" /><span>Show technical details</span>
            </button>
          </div>
          <div className="k-err__raw" id={rawId} data-open={open ? '' : undefined} inert={!open}>
            <div className="k-err__raw-clip">
              <div className="k-err__raw-body">
                {context && <p className="k-err__ctx">{context}</p>}
                <pre className="k-err__code k-mono">{details}</pre>
                <button type="button" className="k-btn k-btn--ghost k-btn--sm" data-swapping={swapping ? '' : undefined} onClick={copy}>
                  <span className="k-btn__label">{shown ? <><Icon name="check" size="sm" />Copied</> : <><Icon name="copy" size="sm" />Copy for a developer</>}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="k-err__done">
        <button type="button" className="k-answered k-err__line" {...tip(fixed?.tip)} onClick={fixed?.onOpen}>
          <Icon name="check" size="sm" />
          <span><span className="k-answered__a">Fixed{fixed && <span className="k-err__rest"> · {fixed.what}</span>}</span></span>
        </button>
      </div>
      <span className="k-sr" aria-live="polite">{state === 'fixed' ? 'Fixed' : ''}</span>
    </div>
  );
}
