'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ConfirmDialog } from '@/components/kiln/dialog';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useChange } from '@/components/studio/thread/change';
import { useJobs } from '@/lib/studio/api';
import { titleOf, usd, versionsOf, whenOf } from '@/lib/studio/changes';
import { useWorkspace } from './workspace-frame';

/**
 * Kiln VersionsPopover, from the history icon beside the project's name while the app is live (shell.js): every build and change,
 * newest first. The current one says Live, an undone one Undone; any older one can be restored, after the Restore question.
 * Opened with the pointer it grows from the icon; from the keyboard it opens at once on its first button. Esc closes and gives
 * focus back, tabbing out or a click outside closes. All versions opens the Build view.
 */
export function Versions() {
  const { slug, setView } = useWorkspace();
  const { askRestore } = useChange();
  const { data: jobs } = useJobs(slug);
  const rows = useMemo(() => versionsOf(jobs ?? []), [jobs]);
  const [open, setOpen] = useState(false);
  const [instant, setInstant] = useState(false);
  const [origin, setOrigin] = useState('12px 0');
  const anchor = useRef<HTMLDivElement>(null);
  const trig = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const show = (kbd: boolean) => {
    const t = trig.current, p = panel.current;
    if (t && p) setOrigin(`${Math.max(12, t.offsetLeft + t.offsetWidth / 2 - p.offsetLeft)}px 0`);
    setInstant(kbd);
    setOpen(true);
  };
  const close = (kbd: boolean, back = kbd) => {
    setInstant(kbd);
    setOpen(false);
    if (back) trig.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    if (instant) panel.current?.querySelector('button')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => { if (!anchor.current?.contains(e.target as Node)) { setInstant(false); setOpen(false); } };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, instant]);

  return (
    <div
      className="k-versions-anchor"
      ref={anchor}
      onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); close(true); } }}
      onBlur={(e) => { if (open && e.relatedTarget && !anchor.current?.contains(e.relatedTarget as Node)) close(true, false); }}
    >
      <button ref={trig} type="button" className="k-iconbtn" data-ver-trigger aria-haspopup="dialog" aria-expanded={open} aria-label="Versions" {...tip('Versions')} onClick={(e) => (open ? close(e.detail === 0) : show(e.detail === 0))}>
        <Icon name="clock-counter-clockwise" />
      </button>
      <div ref={panel} className="k-versions" role="dialog" aria-label="Versions" data-open={open ? '' : undefined} data-instant={instant ? '' : undefined} style={{ '--k-origin': origin } as CSSProperties}>
        <ul className="k-versions__list">
          {rows.map((v) => (
            <li key={v.job.id} className="k-versions__row" aria-current={v.status === 'live' ? 'true' : undefined} data-undone={v.status === 'undone' ? '' : undefined}>
              <Icon name={v.kind === 'build' ? 'cube' : 'pencil-simple'} className="k-versions__kind" />
              <div className="k-versions__main">
                <span className="k-versions__title" data-trunc>{v.title}</span>
                <span className="k-versions__when">{whenOf(v.job.endedAt)}<span className="k-versions__tech"> · {usd(v.job.costUsd)}</span></span>
              </div>
              {v.status === 'live' ? <span className="k-versions__status k-versions__status--live">Live</span>
                : v.status === 'undone' ? <span className="k-versions__status"><Icon name="arrow-u-up-left" size="sm" />Undone</span>
                : v.status === 'restore' ? (
                  <button type="button" className="k-iconbtn k-iconbtn--xs k-versions__restore" aria-label="Restore to before this" {...tip('Restore to before this')} onClick={() => { close(true, true); askRestore(v.job); }}>
                    <Icon name="arrow-counter-clockwise" />
                  </button>
                ) : null}
            </li>
          ))}
        </ul>
        <button type="button" className="k-versions__all" onClick={(e) => { close(e.detail === 0); setView('build'); }}><span>All versions</span><Icon name="arrow-up-right" size="sm" /></button>
      </div>
    </div>
  );
}

const COUNT = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** Restore to before a change (from its card or from Versions): the question, with what it undoes and what stays. */
export function RestoreDialog() {
  const { restoring: c, closeRestore, undo, changes } = useChange();
  const later = c ? changes.asks.filter((x) => x.number > c.number && changes.standing(x) === 'applied').length : 0;
  const body = c ? `This undoes “${titleOf(c)}”${later ? ` and ${COUNT[later] ?? later} later change${later === 1 ? '' : 's'}` : ''}. Everything saved in the app stays.` : '';
  return (
    <ConfirmDialog open={!!c} title="Restore to before this change?" body={body} confirm="Restore" onClose={closeRestore} onConfirm={() => { if (c) undo(c.id); }} />
  );
}
