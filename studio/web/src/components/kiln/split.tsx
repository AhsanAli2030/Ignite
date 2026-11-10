'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import { useSplit, type Side, type SplitOptions } from '@/hooks/use-split';
import { PaneRail } from './rail';

export type SplitPane = { className: string; label: string; children: ReactNode; live?: boolean; /** Simple to Technical changes what is in it: it takes part in the crossfade (`data-k-fade`); `'veil'`: a pane too large to dip as a group dips as a veil over it (Kiln's `data-k-fade="veil"`). */ fade?: boolean | 'veil' };

/**
 * Two panes, the Kiln Splitter between them and a PaneRail for each side that can fold (rules in hooks/use-split). The
 * children pass through untouched, so resizing re-renders the split, never what is inside the panes. The options come as
 * `opts` because React keeps `key` for itself. Without `b` it is the first pane alone (no edge, no rails, no columns): the
 * pane keeps its place in the tree, so what is in it is not made again when the second pane comes or goes.
 */
export function Split({ opts, a, b, ...rest }: HTMLAttributes<HTMLDivElement> & { opts: SplitOptions; a: SplitPane; b?: SplitPane }) {
  const s = useSplit(opts, !!b);
  const pane = (k: Side, p: SplitPane) => <section className={p.className} aria-label={p.label} data-k-fade={p.fade === 'veil' ? 'veil' : p.fade ? '' : undefined} {...(b ? s.paneProps(k) : {})}>{p.children}</section>;
  const rail = (k: Side, p: SplitPane) => {
    const f = opts.fold[k];
    return f && <PaneRail icon={f.icon} label={f.label} foot={f.foot} inside={opts.kind === 'line'} live={p.live} {...s.railProps(k)} />;
  };
  return (
    <div {...rest} {...(b ? s.containerProps : {})}>
      {pane('a', a)}
      {b && <div {...s.handleProps} data-k-fade={b.fade ? '' : undefined} />}   {/* the edge comes and goes with its pane, dipped with it: a hairline at full strength beside a pane at the trough is a pop */}
      {b && pane('b', b)}
      {b && rail('a', a)}
      {b && rail('b', b)}
    </div>
  );
}
