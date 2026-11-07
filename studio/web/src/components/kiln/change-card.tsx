'use client';

import { useEffect, useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { tip as tipAttrs } from './tooltip-attrs';

export type ChangeState = 'applying' | 'applied' | 'undone' | 'stopped' | 'failed' | 'data';
export type ChangePage = { name: string; path?: string; /** The page Studio is changing now (while applying): an ember dot in place of the glyph. */ live?: boolean };

/** "Applying 0:12": counts from `since` (epoch ms). */
function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return <span className="k-num k-change__clock" suppressHydrationWarning>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}

/**
 * Kiln ChangeCard: the record of one change made to a live app: its title (a name for the change, not the person's sentence), the
 * pages it touched (chips that open them; paths in Technical) and what can be done with it. Only the `latest` change has Undo;
 * an older one has Restore. `when` is "2m ago" and `tip` its tooltip ("Change 14 · 38s · $0.31"). `data` is the needs-new-data
 * hand-off (`say` the one sentence, `detail` Technical's data change, `onPlan` opens the Plan with the ask in the composer);
 * `failed` carries `say` ("Nothing changed in the app.") and `onRetry`. `fresh`: it has just landed (the heat flares once).
 */
export function ChangeCard({ state, thing = 'app', title, pages, when, tip, latest, say, detail, startedAt, fresh, enter, comparing, onUndo, onCompare, onRestore, onRetry, onPlan, onOpenPage }: {
  /** What was changed, in the person's word: an app or a site. */
  thing?: 'app' | 'site';
  state: ChangeState;
  /** Its before and after are open over the preview (Compare is pressed). */
  comparing?: boolean;
  title: string;
  pages: ChangePage[];
  when?: string;
  tip?: string;
  latest: boolean;
  say?: string;
  detail?: string;
  /** When it started (epoch ms): the running timer in the badge while applying. */
  startedAt?: number;
  fresh?: boolean;
  /** The card has just arrived: it rises in. */
  enter?: boolean;
  onUndo?: () => void;
  onCompare?: () => void;
  onRestore?: () => void;
  onRetry?: () => void;
  onPlan?: () => void;
  onOpenPage?: (page: ChangePage) => void;
}) {
  const titleId = useId();
  const badge = (name: string, label: string, icon: string) => <span className="k-change__b" data-for={name}><Icon name={icon} size="sm" />{label}</span>;
  return (
    <div className={cn('k-change', enter && 'k-change--in')} data-state={state} data-latest={latest ? 'true' : 'false'} data-fresh={fresh ? '' : undefined} role="group" aria-labelledby={titleId}>
      <div className="k-change__body">
        <div className="k-change__head">
          <p className="k-change__title" id={titleId}>{title}</p>
          <span className="k-change__badge" aria-live="polite">
            <span className="k-change__b" data-for="applying"><span className="k-spinner k-spinner--heat" />Applying{startedAt !== undefined && <Clock since={startedAt} />}</span>
            {badge('applied', 'Live', 'check')}
            {badge('undone', 'Undone', 'arrow-u-up-left')}
            {badge('stopped', 'Stopped', 'stop')}
            {badge('failed', "Didn't work", 'warning-circle')}
            {badge('data', 'Needs new data', 'database')}
          </span>
        </div>
        {say && <p className="k-change__say">{say}</p>}
        {state === 'data' && detail && <p className="k-change__detail">{detail}</p>}
        {pages.length > 0 && (
          <div className="k-change__pages">
            {pages.map((p) => (
              <button key={p.name} type="button" className="k-change__page" {...tipAttrs(`Open ${p.name}`)} onClick={() => onOpenPage?.(p)}>
                {state === 'applying' && p.live ? <span className="k-live" /> : <Icon name="browser" size="sm" />}
                <span className="k-change__name">{p.name}{p.path && <span className="k-change__path">{p.path}</span>}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="k-change__foot">
        <div className="k-change__clip">
          <div className="k-change__acts">
            {onCompare && <button type="button" className="k-btn k-btn--ghost k-btn--sm k-change__compare" {...tipAttrs('See the page before and after')} aria-pressed={!!comparing} onClick={onCompare}><span className="k-btn__label"><Icon name="columns" size="sm" />Compare</span></button>}
            {onUndo && <button type="button" className="k-btn k-btn--ghost k-btn--sm k-change__undo" onClick={onUndo}><span className="k-btn__label"><Icon name="arrow-u-up-left" size="sm" />Undo</span></button>}
            {onRestore && <button type="button" className="k-btn k-btn--ghost k-btn--sm k-change__restore" {...tipAttrs(`Put the ${thing} back as it was before this change. Later changes stay in the history.`)} onClick={onRestore}><span className="k-btn__label"><Icon name="clock-counter-clockwise" size="sm" />Restore</span></button>}
            {onRetry && <button type="button" className="k-btn k-btn--secondary k-btn--sm k-change__retry" onClick={onRetry}><span className="k-btn__label"><Icon name="arrow-clockwise" size="sm" />Try again</span></button>}
            {onPlan && <button type="button" className="k-btn k-btn--secondary k-btn--sm k-change__plan" {...tipAttrs('Opens the plan with your request ready to send')} onClick={onPlan}><span className="k-btn__label">Open the plan<Icon name="arrow-right" size="sm" /></span></button>}
            {when && <span className="k-change__meta" tabIndex={tip ? 0 : undefined} {...tipAttrs(tip)}>{when}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
