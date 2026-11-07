'use client';

/**
 * The preview's Inbox (a website's App view): what visitors sent through the site's forms, newest first, from an icon in the
 * preview's bar. Built from Kiln's VersionsPopover: its panel, its rows (a kind icon, the form over who sent it and when, an end
 * slot that says "New") and the same opening and closing. A row opens to what was sent; a long message wraps and scrolls inside
 * its row. The icon's label says how many are new (read when the panel closes, remembered per site and browser). A failed load says so
 * and offers Try again; an old list stays while a later read fails.
 */
import { useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Notice } from '@/components/kiln/notice';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useAnchored } from '@/components/kiln/use-anchored';
import type { OutboxMessage } from '@/lib/mock/studio/site/schemas';
import { useSiteOutbox } from '@/lib/studio/api';
import { agoOf } from '@/lib/studio/changes';
import './site-inbox.css';

const seenKey = (slug: string) => `studio.inbox.seen.${slug}`;
const readSeen = (slug: string) => { try { return localStorage.getItem(seenKey(slug)) ?? ''; } catch { return ''; } };

/** Who sent it: the first answer to a field about a name, else the first answer. */
const whoOf = (m: OutboxMessage) => (m.fields.find((f) => /name/i.test(f.key) && f.value) ?? m.fields.find((f) => f.value))?.value ?? '';

export function SiteInbox({ slug }: { slug: string }) {
  const { data: messages, error, isFetching, refetch } = useSiteOutbox(slug);
  const { open, close, anchor, trig, panel, toggle, anchorProps, panelProps } = useAnchored();
  const [seen, setSeen] = useState(() => readSeen(slug));   // the newest message read; those after it are new
  const [shown, setShown] = useState<string | null>(null);   // the message opened to read
  const [quick, setQuick] = useState(false);   // opened from the keyboard: it unfolds at once
  const list = messages ?? [];
  const fresh = list.filter((m) => m.at > seen).length;
  const label = `Inbox${fresh ? `, ${fresh} new` : ''}`;

  /** Closing reads them: the marks stay while the panel is open, and go once it is closed. */
  const leave = (kbd: boolean, back?: boolean) => {
    close(kbd, back);
    const newest = list[0]?.at;
    if (newest && newest > seen) {
      setSeen(newest);
      try { localStorage.setItem(seenKey(slug), newest); } catch { /* private mode: it holds for this visit */ }
    }
  };
  const aClose = { ...anchorProps, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); leave(true); } } };

  return (
    <div className="k-versions-anchor s-inbox" ref={anchor} {...aClose}>
      <button ref={trig} type="button" className="k-iconbtn" aria-haspopup="dialog" aria-expanded={open} aria-label={label} {...tip(label)} onClick={(e) => (open ? leave(e.detail === 0) : toggle(e))}>
        <Icon name="envelope-simple" />
      </button>
      <div ref={panel} className="k-versions" role="dialog" aria-label="Inbox" {...panelProps}>
        {error && !messages ? (
          <div className="s-inbox__state" role="alert">
            <p>The inbox didn’t load.</p>
            <button type="button" className="k-btn k-btn--secondary k-btn--sm" aria-busy={isFetching || undefined} onClick={() => void refetch()}><span className="k-btn__label">Try again</span><span className="k-spinner" /></button>
          </div>
        ) : !messages ? (
          <p className="s-inbox__state" role="status">Loading messages</p>
        ) : (
          <>
            {error && <div className="s-inbox__stale"><Notice kind="warning" action={{ label: 'Try again', onClick: () => void refetch() }}>The list may be out of date.</Notice></div>}
            {list.length === 0 ? <p className="s-inbox__state">No messages yet</p> : (
              <ul className="k-versions__list s-inbox__list">
                {list.map((m) => {
                  const isNew = m.at > seen, who = whoOf(m), reading = shown === m.id, id = `inbox-${m.id}`;
                  return (
                    <li key={m.id} className="s-inbox__item" data-open={reading ? '' : undefined} data-instant={quick ? '' : undefined}>
                      <button type="button" className="k-versions__row s-inbox__row" aria-expanded={reading} aria-controls={id} onClick={(e) => { setQuick(e.detail === 0); setShown(reading ? null : m.id); }}>
                        <Icon name="envelope-simple" className="k-versions__kind" />
                        <span className="k-versions__main">
                          <span className="k-versions__title" data-trunc>{m.formTitle}</span>
                          <span className="k-versions__when" data-trunc>{who ? `${who} · ` : ''}{agoOf(m.at)}</span>
                        </span>
                        {isNew ? <span className="k-versions__status">New</span> : <Icon name="caret-down" size="sm" className="s-inbox__caret" />}
                      </button>
                      <div className="s-inbox__body" id={id} inert={!reading}>
                        <div className="s-inbox__clip">
                          <dl className="s-inbox__fields" role="group" aria-label={who ? `What ${who} sent` : 'What was sent'} tabIndex={0}>
                            {m.fields.map((f) => <div key={f.key}><dt>{f.label}</dt><dd>{f.value || '—'}</dd></div>)}
                          </dl>
                          <p className="s-inbox__to">{m.delivered === 'smtp' ? 'Emailed to' : 'Kept here, for'} {m.to || 'no address yet'}</p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
