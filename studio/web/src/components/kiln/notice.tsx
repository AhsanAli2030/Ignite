import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from './icon';

export type NoticeKind = 'info' | 'success' | 'warning' | 'danger';

const GLYPH: Record<NoticeKind, string> = { info: 'info', success: 'check-circle', warning: 'warning', danger: 'warning-circle' };
const WORD: Record<NoticeKind, string> = { info: 'Note: ', success: 'Done: ', warning: 'Warning: ', danger: 'Problem: ' };

/**
 * Kiln Notice: one sentence about the state of the work, and where useful an action that ends it ("See why"). A hidden status
 * word leads the sentence for screen readers; `tech` is Technical's mono line under it. `action.busy`: the action is under way (a read
 * that is being tried again): the button stays where it is, says so to assistive technology, and a second press does nothing.
 */
export function Notice({ kind, children, action, tech, className }: { kind: NoticeKind; children: ReactNode; action?: { label: string; onClick: () => void; busy?: boolean }; tech?: string; /** Where the screen places it (layout only). */ className?: string }) {
  return (
    <div className={`k-notice k-notice--${kind}${className ? ` ${className}` : ''}`} role={kind === 'danger' ? 'alert' : 'status'}>
      <Icon name={GLYPH[kind]} className="k-notice__glyph" />
      <p className="k-notice__text">
        <span className="k-sr">{WORD[kind]}</span>{children}
        {action && <> <button type="button" className="k-notice__action" aria-busy={action.busy || undefined} onClick={action.busy ? undefined : action.onClick}>{action.label}<Icon name="caret-right" size="sm" /></button></>}
        {tech && <span className="k-notice__tech">{tech}</span>}
      </p>
    </div>
  );
}

/**
 * A panel's slot for a notice: it unfolds over the content, which stays in place (the last good thing stays visible). It folds away the way it
 * came, so its words stay while it does (and go when it has: a closed slot holds nothing). Opacity and the fold only; the fold alone goes under reduced motion.
 */
export function NoticeSlot({ open, children }: { open: boolean; children: ReactNode }) {
  const [held, setHeld] = useState<ReactNode>(null);   // what it said last, to say while it leaves
  if (open && held !== children) setHeld(children);
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => setHeld(null), 260);   // --dur-exit and a beat
    return () => clearTimeout(t);
  }, [open]);
  return (
    <div className="k-notice-slot" data-open={open ? '' : undefined} inert={!open}>
      <div className="k-notice-slot__clip"><div className="k-notice-slot__in">{open ? children : held}</div></div>
    </div>
  );
}
