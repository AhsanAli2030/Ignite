'use client';

/**
 * Kit element `comments` (P6, P8): the discussion on a record (an entity with `comments`). Whoever may open the record
 * reads it; the roles the spec names write. Replies sit under the comment they answer (one level); a comment's author
 * edits it for a while and removes it (a manager of the record can too, leaving "removed"); a thread can be resolved.
 * Typing `@` offers the people who may read the record: a mention tells them (and only them). New comments arrive as
 * they are written. `threaded` indents replies on a spine; `flat` is one column, oldest first; `margin` is a compact
 * side panel (resolved threads folded away).
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AtSign, Check, CornerDownRight, Loader2, MessageSquare, MoreHorizontal, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { comments as api, errorMessage, type CommentRow } from './api';
import { initials, part, type ElBase } from './el-kit';
import { formatDateTime, timeAgo } from './format';
import { useLive } from './live';
import { t, tn } from './text';

type Parts = Record<string, string> | undefined;
const MENTION = /@\[([^\]]{1,80})\]\(user:([a-z0-9]{8,40})\)/gi;

/** A comment's words, its mentions as names (never markup). */
function Body({ text }: { text: string }) {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION)) {
    if (m.index! > last) out.push(text.slice(last, m.index));
    out.push(
      <span key={m.index} data-part="mention" className="rounded bg-primary-soft px-1 font-medium text-primary">
        @{m[1]}
      </span>,
    );
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">{out}</p>;
}

/**
 * Where to write: `@` opens the people who may be mentioned (↑ ↓ choose, Enter or Tab puts them in, Escape closes),
 * Enter with Cmd/Ctrl sends.
 */
function Composer({ entity, record, onSend, autoFocus, initial = '', submitLabel, onCancel, parts }: { entity: string; record: string; onSend: (body: string) => Promise<void>; autoFocus?: boolean; initial?: string; submitLabel: string; onCancel?: () => void; parts: Parts }) {
  const [text, setText] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [at, setAt] = React.useState<{ start: number; q: string } | null>(null);
  const [people, setPeople] = React.useState<{ id: string; name: string }[]>([]);
  const [pick, setPick] = React.useState(0);
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const listId = React.useId();
  React.useEffect(() => {
    if (!at) return;
    let gone = false;
    const timer = setTimeout(() => {
      api
        .people(entity, record, at.q)
        .then((r) => !gone && (setPeople(r.data), setPick(0)))
        .catch(() => !gone && setPeople([]));
    }, 120);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [at, entity, record]);
  const watch = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(before);
    setAt(m ? { start: caret - m[2].length - 1, q: m[2] } : null);
  };
  const put = (p: { id: string; name: string }) => {
    if (!at) return;
    const caret = ref.current?.selectionStart ?? text.length;
    const token = `@[${p.name}](user:${p.id}) `;
    const next = text.slice(0, at.start) + token + text.slice(caret);
    setText(next);
    setAt(null);
    requestAnimationFrame(() => {
      const pos = at.start + token.length;
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
    });
  };
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      await onSend(text);
      setText('');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const open = !!at && people.length > 0;
  return (
    <div {...part('comments', 'composer', parts, 'relative grid gap-2')}>
      <textarea
        ref={ref}
        autoFocus={autoFocus}
        value={text}
        rows={Math.min(8, Math.max(2, text.split('\n').length))}
        placeholder={t('el.comments.placeholder')}
        aria-label={t('el.comments.write')}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${pick}` : undefined}
        onChange={(e) => {
          setText(e.target.value);
          watch(e.target.value, e.target.selectionStart);
        }}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === 'ArrowDown') return (e.preventDefault(), setPick((i) => (i + 1) % people.length));
            if (e.key === 'ArrowUp') return (e.preventDefault(), setPick((i) => (i - 1 + people.length) % people.length));
            if (e.key === 'Enter' || e.key === 'Tab') return (e.preventDefault(), put(people[pick]));
            if (e.key === 'Escape') return (e.preventDefault(), setAt(null));
          }
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) (e.preventDefault(), void send());
          if (e.key === 'Escape' && onCancel) onCancel();
        }}
        className="w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm leading-relaxed outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
      />
      {open && (
        <ul id={listId} role="listbox" aria-label={t('el.comments.mention')} {...part('comments', 'people', parts, 'absolute left-2 top-full z-30 mt-1 w-64 overflow-hidden rounded-xl border border-border bg-popover py-1 shadow-lg')}>
          {people.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === pick}
              onMouseDown={(e) => (e.preventDefault(), put(p))}
              className={cn('flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm', i === pick ? 'bg-muted' : 'hover:bg-muted/60')}
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-soft text-[10px] font-semibold text-primary">{initials(p.name)}</span>
              {p.name}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <AtSign className="h-3 w-3" aria-hidden /> {t('el.comments.hint')}
        </span>
        <span className="flex gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="h-8 rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground">
              {t('common.cancel')}
            </button>
          )}
          <button type="button" onClick={() => void send()} disabled={busy || !text.trim()} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
            {submitLabel}
          </button>
        </span>
      </div>
    </div>
  );
}

export interface CommentsProps extends ElBase {
  /** the record's entity (the compiler fills it in from the record) */
  entity: string;
  /** the record (a row of the page), or its id */
  record?: { id?: unknown } | string | null;
  title?: string;
}

export function ElComments({ v, variant = 'threaded', studio, parts, className, entity, record: row, title }: CommentsProps) {
  const record = typeof row === 'string' ? row : row?.id ? String(row.id) : undefined;
  const qc = useQueryClient();
  const key = ['comments', entity, record];
  const q = useQuery({ queryKey: key, queryFn: () => api.thread(entity, record!), enabled: !!record });
  useLive(record ? `entity:${entity}` : null, () => void qc.invalidateQueries({ queryKey: key }));
  const [replyTo, setReplyTo] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [openResolved, setOpenResolved] = React.useState(false);
  void v;
  const refresh = () => qc.invalidateQueries({ queryKey: key });
  if (!record) return null;
  if (q.isLoading) return <div {...part('comments', 'root', parts, cn('h-24 animate-pulse rounded-xl bg-muted', className))} data-studio={studio} aria-busy />;
  if (q.error) return <p role="alert" className="text-sm text-danger">{errorMessage(q.error)}</p>;
  const rows = q.data?.data ?? [];
  const tops = rows.filter((r) => !r.parentId);
  const replies = (id: string) => rows.filter((r) => r.parentId === id);
  const margin = variant === 'margin';
  const flat = variant === 'flat';
  const open = margin && !openResolved ? tops.filter((r) => !r.resolvedAt) : tops;
  const hidden = tops.length - open.length;

  const one = (c: CommentRow, reply = false) => (
    <article key={c.id} aria-label={t('el.comments.by', { name: c.author })} {...part('comments', reply ? 'reply' : 'comment', parts, cn('group relative flex gap-3', margin && 'gap-2.5'), c.resolvedAt ? 'resolved' : undefined)}>
      <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary', margin || reply ? 'h-7 w-7 text-[10px]' : 'h-9 w-9 text-xs')}>
        {initials(c.author || '?')}
      </span>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm font-semibold">{c.author}</span>
          <time dateTime={c.createdAt} title={formatDateTime(c.createdAt)} className="text-xs text-muted-foreground">
            {timeAgo(c.createdAt)}
          </time>
          {c.editedAt && <span className="text-xs text-muted-foreground">· {t('el.comments.edited')}</span>}
          {c.resolvedAt && !reply && (
            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">
              <Check className="h-3 w-3" aria-hidden /> {t('el.comments.resolved')}
            </span>
          )}
        </header>
        {editing === c.id ? (
          <div className="mt-1.5">
            <Composer
              entity={entity}
              record={record}
              initial={c.body}
              autoFocus
              parts={parts}
              submitLabel={t('el.comments.save')}
              onCancel={() => setEditing(null)}
              onSend={async (body) => {
                await api.edit(c.id, body);
                setEditing(null);
                await refresh();
              }}
            />
          </div>
        ) : c.removed ? (
          <p className="text-sm italic text-muted-foreground">{t('el.comments.removed')}</p>
        ) : (
          <div {...part('comments', 'body', parts, 'mt-0.5')}>
            <Body text={c.body} />
          </div>
        )}
        {!c.removed && editing !== c.id && (
          <div className="mt-1 flex items-center gap-3 text-xs">
            {!reply && q.data?.canWrite && !flat && (
              <button type="button" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)} className="inline-flex items-center gap-1 rounded font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                <CornerDownRight className="h-3.5 w-3.5" aria-hidden /> {t('el.comments.reply')}
              </button>
            )}
            {!reply && (c.mine || q.data?.canModerate) && (
              <button type="button" onClick={() => void api.resolve(c.id, !c.resolvedAt).then(refresh)} className="inline-flex items-center gap-1 rounded font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                {c.resolvedAt ? <RotateCcw className="h-3.5 w-3.5" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
                {c.resolvedAt ? t('el.comments.reopen') : t('el.comments.resolve')}
              </button>
            )}
            {(c.canEdit || c.mine || q.data?.canModerate) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" aria-label={t('el.comments.more', { name: c.author })} className="ml-auto rounded p-0.5 text-muted-foreground opacity-60 outline-none hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100">
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {c.canEdit && (
                    <DropdownMenuItem onSelect={() => setEditing(c.id)}>
                      <Pencil className="mr-2 h-4 w-4" aria-hidden /> {t('el.comments.edit')}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    className="text-danger"
                    onSelect={async () => {
                      try {
                        await api.remove(c.id);
                        await refresh();
                      } catch (err) {
                        toast.error(errorMessage(err));
                      }
                    }}
                  >
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden /> {t('el.comments.remove')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        )}
      </div>
    </article>
  );

  const list = flat ? [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : null;
  return (
    <section aria-label={title ?? t('el.comments.title')} {...part('comments', 'root', parts, cn('grid gap-4', margin && 'gap-3 rounded-2xl border border-border bg-card p-4', className))} data-studio={studio}>
      <header className="flex items-center justify-between gap-2">
        <h3 {...part('comments', 'title', parts, cn('flex items-center gap-2 font-semibold', margin ? 'text-sm' : 'text-base'))}>
          <MessageSquare className="h-4 w-4 text-muted-foreground" aria-hidden />
          {title ?? t('el.comments.title')}
          <span className="text-sm font-normal text-muted-foreground">{rows.filter((r) => !r.removed).length}</span>
        </h3>
        {margin && hidden > 0 && (
          <button type="button" onClick={() => setOpenResolved((x) => !x)} className="text-xs font-medium text-primary hover:underline">
            {openResolved ? t('el.comments.hideResolved') : tn('el.comments.showResolved', hidden)}
          </button>
        )}
      </header>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{t('el.comments.empty')}</p>}
      {list ? (
        <div {...part('comments', 'list', parts, 'grid gap-4')}>{list.map((c) => one(c, !!c.parentId))}</div>
      ) : (
        <div {...part('comments', 'list', parts, 'grid gap-5')}>
          {open.map((c) => (
            <div key={c.id} {...part('comments', 'thread', parts, 'grid gap-3')}>
              {one(c)}
              {(replies(c.id).length > 0 || replyTo === c.id) && (
                <div {...part('comments', 'replies', parts, cn('grid gap-3 border-s-2 border-border', margin ? 'ms-3 ps-3' : 'ms-4 ps-5'))}>
                  {replies(c.id).map((r) => one(r, true))}
                  {replyTo === c.id && (
                    <Composer
                      entity={entity}
                      record={record}
                      autoFocus
                      parts={parts}
                      submitLabel={t('el.comments.reply')}
                      onCancel={() => setReplyTo(null)}
                      onSend={async (body) => {
                        await api.add(entity, record, body, c.id);
                        setReplyTo(null);
                        await refresh();
                      }}
                    />
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {q.data?.canWrite && (
        <Composer
          entity={entity}
          record={record}
          parts={parts}
          submitLabel={t('el.comments.send')}
          onSend={async (body) => {
            await api.add(entity, record, body);
            await refresh();
          }}
        />
      )}
    </section>
  );
}
