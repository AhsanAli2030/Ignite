'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import { useSplit, type Side, type SplitOptions } from '@/hooks/use-split';
import { PaneRail } from './rail';

export type SplitPane = { className: string; label: string; children: ReactNode; live?: boolean; /** Simple to Technical changes what is in it: it takes part in the crossfade (`data-k-fade`). */ fade?: boolean };

/**
 * Two panes, the Kiln Splitter between them and a PaneRail for each side that can fold (rules in hooks/use-split). The
 * children pass through untouched, so resizing re-renders the split, never what is inside the panes. The options come as
 * `opts` because React keeps `key` for itself.
 */
export function Split({ opts, a, b, ...rest }: HTMLAttributes<HTMLDivElement> & { opts: SplitOptions; a: SplitPane; b: SplitPane }) {
  const s = useSplit(opts);
  const pane = (k: Side, p: SplitPane) => <section className={p.className} aria-label={p.label} data-k-fade={p.fade ? '' : undefined} {...s.paneProps(k)}>{p.children}</section>;
  const rail = (k: Side, p: SplitPane) => {
    const f = opts.fold[k];
    return f && <PaneRail icon={f.icon} label={f.label} foot={f.foot} inside={opts.kind === 'line'} live={p.live} {...s.railProps(k)} />;
  };
  return (
    <div {...rest} {...s.containerProps}>
      {pane('a', a)}
      <div {...s.handleProps} />
      {pane('b', b)}
      {rail('a', a)}
      {rail('b', b)}
    </div>
  );
}
