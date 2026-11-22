'use client';

/**
 * Kit element `thread`: a conversation. Day separators, bubbles grouped by sender, system events as quiet lines,
 * live updates (paused while the tab is hidden), a "new messages" pill when you've scrolled up, a composer that grows
 * (Enter sends, Shift+Enter adds a line), quick replies, and optimistic sending with a retry when a message fails.
 */
import * as React from 'react';
import { ArrowDownIcon, ArrowUpIcon, RotateCcwIcon } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { formatDay, part, toDay, today, type ElBase } from './el-kit';
import { errorMessage } from './api';
import { t } from './text';
import { locale, useRun, useViewList, type RunSpec, type ViewRow } from './view-hooks';

interface Pending {
  key: string;
  body: string;
  state: 'sending' | 'failed';
  error?: string;
}

const timeOf = (v: unknown) => (v ? new Date(v as string).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }) : '');

export function ElThread({
  v,
  conversation,
  entity,
  field,
  body = 'body',
  sender = 'sender',
  time = 'createdAt',
  mine,
  system,
  send,
  quickReplies,
  live = 10,
  placeholder,
  variant = 'bubbles',
  studio,
  parts,
  className,
}: ElBase & {
  conversation: unknown;
  entity: string;
  field: string;
  body?: string;
  sender?: string;
  time?: string;
  mine: Record<string, string>;
  system?: string;
  send?: { spec: RunSpec; record: ViewRow | null };
  quickReplies?: { entity: string; title: string; body: string; sort?: string };
  live?: number;
  placeholder?: string;
}) {
  const convId = conversation && typeof conversation === 'object' ? String((conversation as ViewRow).id ?? '') : String(conversation ?? '');
  const list = useViewList(convId ? { entity, where: { [field]: convId }, sort: `${time}:asc`, limit: 100, live } : null);
  const replies = useViewList(quickReplies ? { entity: quickReplies.entity, sort: quickReplies.sort, limit: 50 } : null);
  const myValue = v.roles.map((r) => mine[r]).find(Boolean);
  const run = useRun(send?.spec ?? null);
  const qc = useQueryClient();
  const [text, setText] = React.useState('');
  const [pending, setPending] = React.useState<Pending[]>([]);
  const log = React.useRef<HTMLDivElement>(null);
  const area = React.useRef<HTMLTextAreaElement>(null);
  const pinned = React.useRef(true);
  const [unseen, setUnseen] = React.useState(false);
  const count = list.rows.length + pending.length;
  React.useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (pinned.current) el.scrollTop = el.scrollHeight;
    else setUnseen(true);
  }, [count]);
  React.useLayoutEffect(() => {
    // the composer grows with its text, up to a few lines
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);
  const deliver = async (p: Pending) => {
    setPending((s) => s.map((x) => (x.key === p.key ? { ...x, state: 'sending', error: undefined } : x)));
    try {
      await run.run(send!.record, { [body]: p.body });
      await qc.invalidateQueries({ queryKey: ['view', entity] });
      setPending((s) => s.filter((x) => x.key !== p.key));
    } catch (err) {
      setPending((s) => s.map((x) => (x.key === p.key ? { ...x, state: 'failed', error: errorMessage(err) } : x)));
    }
  };
  const submit = () => {
    const msg = text.trim();
    if (!msg || !send) return;
    const p: Pending = { key: `p${Date.now()}`, body: msg, state: 'sending' };
    setPending((s) => [...s, p]);
    setText('');
    pinned.current = true;
    void deliver(p);
  };
  // `flat` is the old name of `lines`
  const look = variant === 'flat' ? 'lines' : variant === 'lines' || variant === 'cards' ? variant : 'bubbles';
  // days, then runs of one sender
  const rows = list.rows as ViewRow[];
  const items: React.ReactNode[] = [];
  const thisYear = today().slice(0, 4);
  let lastDay = '';
  rows.forEach((m, i) => {
    const day = toDay(m[time]) ?? '';
    if (day !== lastDay) {
      lastDay = day;
      items.push(
        <div key={`d-${day}-${i}`} {...part('thread', 'day', parts, 'my-2 flex items-center gap-3 text-xs font-medium text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border')}>
          {/* the year only when it isn't this one */}
          {formatDay(day, { weekday: 'long', month: 'long', day: 'numeric', ...(day.slice(0, 4) !== thisYear ? { year: 'numeric' } : {}) })}
        </div>,
      );
    }
    const who = String(m[sender] ?? '');
    if (system && who === system) {
      items.push(
        <p key={String(m.id)} {...part('thread', 'system', parts, 'mx-auto max-w-md text-center text-xs leading-relaxed text-muted-foreground')}>
          {String(m[body] ?? '')}
          <span className="ms-1.5 opacity-70">{timeOf(m[time])}</span>
        </p>,
      );
      return;
    }
    const me = !!myValue && who === myValue;
    const prev = rows[i - 1];
    const first = !prev || String(prev[sender]) !== who || toDay(prev[time]) !== day;
    // a sender's name as the thread shows it: you, or their name (a role or a code reads as words)
    const name = me ? t('el.thread.you') : who.replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
    const face = (
      <span aria-hidden {...part('thread', 'face', parts, cn('flex size-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold uppercase', me ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'))}>
        {name.slice(0, 2)}
      </span>
    );
    if (look === 'lines') {
      // every message on one side: a face and a name over the first of a run, the words under it
      items.push(
        <div key={String(m.id)} {...part('thread', 'group', parts, cn('grid grid-cols-[2rem_1fr] gap-x-3', first ? 'mt-4' : 'mt-0.5'))}>
          {first ? face : <span />}
          <div className="min-w-0">
            {first ? (
              <p className="flex items-baseline gap-2 text-sm">
                <span className="font-semibold text-foreground">{name}</span>
                <span {...part('thread', 'time', parts, 'text-[11px] text-muted-foreground')}>{timeOf(m[time])}</span>
              </p>
            ) : null}
            <div {...part('thread', 'bubble', parts, 'whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground', me ? 'mine' : 'theirs')}>{String(m[body] ?? '')}</div>
          </div>
        </div>,
      );
      return;
    }
    if (look === 'cards') {
      // each message its own card: who and when on top, the words under; yours carry the emphasis along the edge
      items.push(
        <article
          key={String(m.id)}
          {...part(
            'thread',
            'group',
            parts,
            cn('mt-2 rounded-xl border bg-card p-3.5', me ? 'ms-8 border-[var(--sel,var(--foreground))] border-s-4' : 'me-8 border-border'),
            me ? 'mine' : 'theirs',
          )}
        >
          <header className="mb-1.5 flex items-center gap-2">
            {face}
            <span className="text-sm font-semibold text-foreground">{name}</span>
            <span {...part('thread', 'time', parts, 'ms-auto text-[11px] text-muted-foreground')}>{timeOf(m[time])}</span>
          </header>
          <div {...part('thread', 'bubble', parts, 'whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground')}>{String(m[body] ?? '')}</div>
        </article>,
      );
      return;
    }
    items.push(
      <div key={String(m.id)} {...part('thread', 'group', parts, cn('flex flex-col', me ? 'items-end' : 'items-start', first ? 'mt-3' : 'mt-1'))}>
        <div
          {...part(
            'thread',
            'bubble',
            parts,
            cn(
              'max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[70%]',
              me ? 'rounded-ee-md bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'rounded-es-md bg-muted text-foreground',
            ),
            me ? 'mine' : 'theirs',
          )}
        >
          {String(m[body] ?? '')}
        </div>
        <span {...part('thread', 'time', parts, 'mt-1 px-1 text-[11px] text-muted-foreground')}>{timeOf(m[time])}</span>
      </div>,
    );
  });
  for (const p of pending) {
    items.push(
      <div key={p.key} {...part('thread', 'group', parts, 'mt-3 flex flex-col items-end')}>
        <div {...part('thread', 'bubble', parts, cn('max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-ee-md px-4 py-2.5 text-sm sm:max-w-[70%]', p.state === 'failed' ? 'bg-danger-soft text-danger' : 'bg-foreground/70 text-background'), p.state)}>
          {p.body}
        </div>
        {p.state === 'failed' ? (
          <button type="button" onClick={() => void deliver(p)} {...part('thread', 'failed', parts, 'mt-1 inline-flex items-center gap-1.5 px-1 text-xs font-medium text-danger underline underline-offset-2')}>
            <RotateCcwIcon aria-hidden className="size-3" />
            {t('el.thread.retry')}
            {p.error ? <span className="sr-only">: {p.error}</span> : null}
          </button>
        ) : (
          <span className="mt-1 px-1 text-[11px] text-muted-foreground">{t('el.thread.sending')}</span>
        )}
      </div>,
    );
  }
  return (
    <div {...part('thread', 'root', parts, cn('relative flex min-h-0 flex-col', className))} data-studio={studio} data-variant={look}>
      <div
        ref={log}
        role="log"
        aria-live="polite"
        aria-label={t('el.thread.label')}
        tabIndex={0}
        onScroll={(e) => {
          const el = e.currentTarget;
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
          if (pinned.current) setUnseen(false);
        }}
        {...part('thread', 'log', parts, 'min-h-0 flex-1 overflow-y-auto px-1 py-4 outline-none')}
      >
        {list.loading ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => (
              <span key={i} className={cn('h-10 w-2/3 animate-pulse rounded-2xl bg-muted', i % 2 && 'justify-self-end')} />
            ))}
          </div>
        ) : rows.length || pending.length ? (
          items
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">{t('el.thread.empty')}</p>
        )}
      </div>
      {unseen ? (
        <button
          type="button"
          onClick={() => {
            const el = log.current;
            if (el) el.scrollTop = el.scrollHeight;
            setUnseen(false);
          }}
          {...part('thread', 'newer', parts, 'absolute bottom-24 start-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full ds-shape bg-[var(--sel,var(--foreground))] px-3.5 py-1.5 text-xs font-semibold text-[var(--sel-fg,var(--background))] shadow-lg rtl:translate-x-1/2')}
        >
          <ArrowDownIcon aria-hidden className="size-3.5" />
          {t('el.thread.newer')}
        </button>
      ) : null}
      {send ? (
        <div className="grid gap-2 border-t border-border pt-3">
          {quickReplies && replies.rows.length ? (
            <div role="group" aria-label={t('el.thread.replies')} {...part('thread', 'replies', parts, 'flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]')}>
              {(replies.rows as ViewRow[]).map((r) => (
                <button
                  key={String(r.id)}
                  type="button"
                  onClick={() => {
                    setText(String(r[quickReplies.body] ?? ''));
                    area.current?.focus();
                  }}
                  {...part('thread', 'reply', parts, 'shrink-0 rounded-full ds-shape border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:border-foreground')}
                >
                  {String(r[quickReplies.title] ?? '')}
                </button>
              ))}
            </div>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            {...part('thread', 'composer', parts, 'flex items-end gap-2 rounded-3xl border border-border bg-card p-1.5 ps-4 focus-within:ring-2 focus-within:ring-ring')}
          >
            <label htmlFor="el-thread-input" className="sr-only">
              {t('el.thread.composer')}
            </label>
            <textarea
              id="el-thread-input"
              ref={area}
              rows={1}
              value={text}
              placeholder={placeholder ?? t('el.thread.placeholder')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit();
                }
              }}
              {...part('thread', 'input', parts, 'max-h-40 min-h-10 flex-1 resize-none bg-transparent py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground')}
            />
            <button
              type="submit"
              disabled={!text.trim()}
              aria-label={t('el.thread.send')}
              {...part('thread', 'send', parts, 'inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-30')}
            >
              <ArrowUpIcon aria-hidden className="size-4" />
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
