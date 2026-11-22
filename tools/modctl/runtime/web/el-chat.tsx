'use client';

/**
 * chat: conversations between people (`backend.chat`): the person's inbox, or one record's conversation (`record`).
 *
 * Four layouts with their own shape:
 *   split    the conversations beside the open one;
 *   stacked  one column: the conversations, then one of them with a way back;
 *   rail     a rail of faces, the conversation, and a column with its people and the files sent in it;
 *   dock     a button in the corner with the unread count that opens a panel (or, `place: "inline"`, the opened panel itself, messenger-sized).
 * Messages read as bubbles, as lines (a name and the words, all to one side) or as cards.
 *
 * Newest messages first, older ones as you scroll up; sent at once and kept once however often they are retried;
 * replies, edits for a while, removal, reactions; "seen by"; who is typing; files with their own progress; a direct
 * conversation or a group started from the people the app lets you reach. With calls on, a voice or video call (up to four
 * people) and screen sharing start from the conversation's header.
 */
import * as React from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, CheckCheck, Download, FileText, Loader2, MessageSquarePlus, MessagesSquare, MoreHorizontal, Paperclip, Pencil, Phone, Reply, Search, Send, Trash2, Users, Video, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { sizeText } from './el-attachments';
import { heightOf, initials, part, tintOf, type ElBase } from './el-kit';
import { timeAgo } from './format';
import { liveStatus, useLive, useLiveStatus } from './live';
import { SPEC } from './spec';
import { t, tn } from './text';
import { locale, type ViewRow } from './view-hooks';
import { useCalls } from './el-call';

export interface ChatProps extends ElBase {
  /** one record's conversation (its people, and staff who may see it) */
  record?: ViewRow | null;
  /** the record's entity (filled in from `record`) */
  entity?: string;
  messages?: 'bubbles' | 'lines' | 'cards';
  title?: string;
  place?: 'corner' | 'inline';
  height?: string;
}

interface Conv {
  id: string;
  kind: string;
  title: string | null;
  members: { id: string; name: string; role: string | null; staff?: boolean }[];
  last: { body: string | null; kind: string; senderId: string | null; senderName: string | null; deleted: boolean } | null;
  lastMessageAt: string;
  unread: number;
}
interface Msg {
  id: string;
  kind: 'TEXT' | 'SYSTEM' | 'CALL';
  senderId: string | null;
  senderName: string | null;
  body: string | null;
  meta: any;
  deleted: boolean;
  editedAt: string | null;
  createdAt: string;
  clientId: string | null;
  replyTo: { id: string; body: string | null; senderName: string | null } | null;
  reactions: { emoji: string; count: number; mine: boolean; names: string[] }[];
  files: { id: string; name: string; size: number; kind: string; mime: string }[];
  pending?: 'sending' | 'failed';
}

const EL = 'chat';
const QUICK = ['👍', '❤️', '😂', '🎉', '😮', '🙏'];
const GROUP_MS = 5 * 60_000;
const fileUrl = (id: string, download = false) => `/api/attachments/${encodeURIComponent(id)}${download ? '?download=1' : ''}`;

function Face({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('flex shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-foreground', tintOf(name || '?'), className ?? 'size-9')} aria-hidden>
      {initials(name || '?')}
    </span>
  );
}

const dayOf = (iso: string) => new Date(iso).toDateString();
function dayHeading(iso: string): string {
  const d = new Date(iso);
  const diff = Math.round((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (diff === 0) return t('el.chat.today');
  if (diff === 1) return t('el.chat.yesterday');
  return d.toLocaleDateString(locale(), { weekday: 'long', month: 'long', day: 'numeric' });
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' });

export function ElChat(props: ChatProps) {
  const { v, variant = 'split', studio, parts, className, record, entity, messages: style = variant === 'stacked' || variant === 'rail' ? 'lines' : 'bubbles', title, place = 'corner', height } = props;
  const [open, setOpen] = React.useState<string | null>(null);
  // a notification opens its conversation: ?c=<id>
  React.useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('c');
    if (c) setOpen(c);
  }, []);
  const [docked, setDocked] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const [details, setDetails] = React.useState(true);
  const recordMode = !!record?.id && !!entity;
  const me = v.user?.id;
  const unread = useQuery({ queryKey: ['chat-unread'], queryFn: () => api.chatUnread(), enabled: !!me && !!SPEC.chat });

  // with room for the conversation beside the list, the newest one opens by itself
  const rootRef = React.useRef<HTMLDivElement>(null);
  const first = useQuery({ queryKey: ['chat', 'rail'], queryFn: () => api.chatList({}), enabled: !!me && !!SPEC.chat && !recordMode && (variant === 'split' || variant === 'rail') });
  React.useEffect(() => {
    if (open || recordMode || !(variant === 'split' || variant === 'rail')) return;
    const id = first.data?.data?.[0]?.id;
    const wide = (rootRef.current?.clientWidth ?? 0) >= 768 || variant === 'rail';
    if (id && wide) setOpen(id);
  }, [first.data, open, recordMode, variant]);

  // a record's conversation is found (or made) by the record
  const forRecord = useQuery({ queryKey: ['chat', 'record', entity, record?.id], queryFn: () => api.chatForRecord(entity!, String(record!.id)), enabled: recordMode && !!me, retry: false });
  const current = recordMode ? (forRecord.data?.id ?? null) : open;

  if (!SPEC.chat || !me) return null;

  const list = !recordMode && <ConversationList v={v} parts={parts} selected={current} onPick={setOpen} onNew={() => setStarting(true)} compact={variant === 'rail'} title={title} />;
  const thread = current ? (
    <Thread key={current} v={v} parts={parts} id={current} style={style} onBack={recordMode ? undefined : variant === 'split' ? () => setOpen(null) : () => setOpen(null)} backAlways={variant === 'stacked' || variant === 'dock'} details={variant === 'rail' ? details : undefined} onDetails={variant === 'rail' ? () => setDetails((x) => !x) : undefined} />
  ) : recordMode && forRecord.isError ? (
    <p className="m-auto p-6 text-center text-sm text-muted-foreground">{t('el.chat.noAccess')}</p>
  ) : (
    <div {...part(EL, 'empty', parts, 'm-auto flex flex-col items-center gap-3 p-8 text-center')}>
      <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
        <MessagesSquare className="size-6" aria-hidden />
      </span>
      <p className="text-sm font-medium text-foreground">{t('el.chat.pick')}</p>
      <button type="button" onClick={() => setStarting(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
        <MessageSquarePlus className="size-4" aria-hidden />
        {t('el.chat.new')}
      </button>
    </div>
  );
  const newChat = starting && <NewConversation onClose={() => setStarting(false)} onOpen={(id) => (setOpen(id), setStarting(false))} />;
  const sized = heightOf(height, 'h-[36rem]');
  const h = sized.cls;

  if (variant === 'dock') {
    const n = unread.data?.total ?? 0;
    const panel = (
      <div {...part(EL, 'panel', parts, cn('flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-xl', place === 'inline' ? cn('w-full max-w-md', h) :'h-[min(34rem,calc(100vh-7rem))] w-[min(24rem,calc(100vw-2rem))]'))} style={place === 'inline' ? sized.style : undefined} role="dialog" aria-label={title ?? t('el.chat.title')}>
        {current || recordMode ? thread : list}
      </div>
    );
    if (place === 'inline') return (
      <div {...part(EL, 'root', parts, cn('@container', className))} data-studio={studio} data-variant={variant}>
        {panel}
        {newChat}
      </div>
    );
    return (
      <div {...part(EL, 'root', parts, cn('fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3', className))} data-studio={studio} data-variant={variant}>
        {docked && panel}
        <button type="button" onClick={() => setDocked((x) => !x)} aria-expanded={docked} {...part(EL, 'launcher', parts, 'relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 motion-reduce:transition-none')} aria-label={n ? tn('el.chat.launcherUnread', n) : t('el.chat.title')}>
          {docked ? <X className="size-6" aria-hidden /> : <MessagesSquare className="size-6" aria-hidden />}
          {!docked && n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] font-bold text-white ring-2 ring-background">{n > 99 ? '99+' : n}</span>}
        </button>
        {newChat}
      </div>
    );
  }

  if (variant === 'stacked' || recordMode) {
    return (
      <div {...part(EL, 'root', parts, cn('@container flex flex-col overflow-hidden rounded-2xl border border-border bg-card text-card-foreground', h, className))} data-studio={studio} style={sized.style} data-variant={variant}>
        {current ? thread : list}
        {newChat}
      </div>
    );
  }

  if (variant === 'rail') {
    return (
      <div ref={rootRef} {...part(EL, 'root', parts, cn('@container grid overflow-hidden rounded-2xl border border-border bg-card text-card-foreground', h, className), current ? 'open' : undefined)} data-studio={studio} style={{ gridTemplateColumns: 'auto 1fr', ...sized.style }} data-variant={variant}>
        <Rail v={v} parts={parts} selected={current} onPick={setOpen} onNew={() => setStarting(true)} />
        <div className="flex min-w-0">
          <div className="flex min-w-0 flex-1 flex-col">{thread}</div>
          {current && details && <Details id={current} parts={parts} />}
        </div>
        {newChat}
      </div>
    );
  }

  // split: the list beside the conversation once there is room (a container query: the grid sits inside the container)
  return (
    <div ref={rootRef} {...part(EL, 'root', parts, cn('@container overflow-hidden rounded-2xl border border-border bg-card text-card-foreground', h, className), current ? 'open' : undefined)} data-studio={studio} style={sized.style} data-variant={variant}>
      <div className="grid h-full @3xl:grid-cols-[20rem_1fr]">
        <div className={cn('min-h-0 border-border @3xl:flex @3xl:flex-col @3xl:border-r', current ? 'hidden' : 'flex flex-col')}>{list}</div>
        <div className={cn('min-h-0 min-w-0 flex-col', current ? 'flex' : 'hidden @3xl:flex')}>{thread}</div>
      </div>
      {newChat}
    </div>
  );
}

// ── the conversations ───────────────────────────────────────────────────────

function ConversationList({ v, parts, selected, onPick, onNew, title }: { v: ElBase['v']; parts?: Record<string, string>; selected: string | null; onPick: (id: string) => void; onNew: () => void; compact?: boolean; title?: string }) {
  const [q, setQ] = React.useState('');
  const convs = useInfiniteQuery({
    queryKey: ['chat', 'list', q],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.chatList({ q: q || undefined, before: pageParam ?? undefined }),
    getNextPageParam: (l) => l.next,
    refetchInterval: () => (liveStatus() === 'open' ? 120_000 : 15_000),
  });
  const qc = useQueryClient();
  useLive('chat:*', () => void qc.invalidateQueries({ queryKey: ['chat', 'list'] }));
  const rows = (convs.data?.pages.flatMap((p) => p.data) ?? []) as Conv[];
  const me = v.user?.id;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div {...part(EL, 'listHeader', parts, 'flex items-center gap-2 border-b border-border px-4 py-3')}>
        <h2 className="mr-auto text-base font-semibold text-foreground">{title ?? t('el.chat.title')}</h2>
        <button type="button" onClick={onNew} {...part(EL, 'new', parts, 'rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.chat.new')} title={t('el.chat.new')}>
          <MessageSquarePlus className="size-5" aria-hidden />
        </button>
      </div>
      <div className="px-3 py-2">
        <label className="flex items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-sm">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('el.chat.search')} aria-label={t('el.chat.search')} className="w-full bg-transparent outline-none placeholder:text-muted-foreground" />
        </label>
      </div>
      <ul {...part(EL, 'list', parts, 'min-h-0 flex-1 overflow-y-auto px-2 pb-2')} aria-label={t('el.chat.title')}>
        {convs.isLoading && (
          <li className="flex justify-center py-8">
            <Loader2 className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
          </li>
        )}
        {!convs.isLoading && !rows.length && <li className="px-3 py-10 text-center text-sm text-muted-foreground">{q ? t('el.chat.noMatch') : t('el.chat.none')}</li>}
        {rows.map((c) => {
          const name = c.title ?? t('el.chat.untitled');
          const other = c.members.find((m) => m.id !== me);
          const lastText = c.last ? (c.last.deleted ? t('el.chat.removedShort') : c.last.kind === 'CALL' ? (c.last.body ?? t('el.chat.callShort')) : `${c.last.senderId === me ? `${t('el.chat.you')}: ` : c.kind !== 'DIRECT' && c.last.senderName ? `${c.last.senderName.split(' ')[0]}: ` : ''}${c.last.body ?? '📎'}`) : '';
          const on = selected === c.id;
          return (
            <li key={c.id}>
              <button type="button" onClick={() => onPick(c.id)} aria-current={on ? 'true' : undefined} {...part(EL, 'conversation', parts, cn('flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors', on ? 'bg-card shadow-sm ring-1 ring-border' : 'hover:bg-muted'), c.unread ? 'unread' : on ? 'active' : undefined)}>
                {c.kind === 'GROUP' ? (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Users className="size-4" aria-hidden />
                  </span>
                ) : (
                  <Face name={c.kind === 'RECORD' ? name : (other?.name ?? name)} className="size-10" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span title={name} className={cn('truncate text-sm text-foreground', c.unread ? 'font-semibold' : 'font-medium')}>{name}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{timeAgo(c.lastMessageAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span title={lastText} className={cn('truncate text-xs', c.unread ? 'text-foreground' : 'text-muted-foreground')}>{lastText}</span>
                    {c.unread > 0 && <span {...part(EL, 'unread', parts, 'ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground')}>{c.unread}</span>}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {convs.hasNextPage && (
          <li className="flex justify-center py-2">
            <button type="button" onClick={() => void convs.fetchNextPage()} className="text-xs font-medium text-primary hover:underline">
              {t('el.chat.older')}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}

function Rail({ v, parts, selected, onPick, onNew }: { v: ElBase['v']; parts?: Record<string, string>; selected: string | null; onPick: (id: string) => void; onNew: () => void }) {
  const convs = useQuery({ queryKey: ['chat', 'rail'], queryFn: () => api.chatList({}), refetchInterval: () => (liveStatus() === 'open' ? 120_000 : 15_000) });
  const qc = useQueryClient();
  useLive('chat:*', () => void qc.invalidateQueries({ queryKey: ['chat', 'rail'] }));
  const me = v.user?.id;
  return (
    <nav {...part(EL, 'rail', parts, 'flex w-[4.5rem] flex-col items-center gap-2 overflow-y-auto border-r border-border bg-muted/50 py-3')} aria-label={t('el.chat.title')}>
      <button type="button" onClick={onNew} className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground hover:bg-primary/90" aria-label={t('el.chat.new')} title={t('el.chat.new')}>
        <MessageSquarePlus className="size-5" aria-hidden />
      </button>
      <span className="my-1 h-px w-8 bg-border" aria-hidden />
      {((convs.data?.data ?? []) as Conv[]).map((c) => {
        const name = c.title ?? t('el.chat.untitled');
        const other = c.members.find((m) => m.id !== me);
        const on = selected === c.id;
        return (
          <button key={c.id} type="button" onClick={() => onPick(c.id)} aria-current={on ? 'true' : undefined} aria-label={`${name}${c.unread ? `, ${tn('el.chat.unreadCount', c.unread)}` : ''}`} title={name} className="relative">
            <span className={cn('absolute -left-3 top-1/2 h-0 w-1 -translate-y-1/2 rounded-r-full bg-[var(--sel,var(--foreground))] transition-all motion-reduce:transition-none', on ? 'h-8' : c.unread ? 'h-2' : '')} aria-hidden />
            {c.kind === 'GROUP' ? (
              <span className={cn('flex size-11 items-center justify-center bg-background text-muted-foreground transition-[border-radius] motion-reduce:transition-none', on ? 'rounded-xl' : 'rounded-full')}>
                <Users className="size-4" aria-hidden />
              </span>
            ) : (
              <Face name={c.kind === 'RECORD' ? name : (other?.name ?? name)} className={cn('size-11 transition-[border-radius] motion-reduce:transition-none', on ? '!rounded-xl' : '')} />
            )}
            {c.unread > 0 && <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white ring-2 ring-muted">{c.unread}</span>}
          </button>
        );
      })}
    </nav>
  );
}

function Details({ id, parts }: { id: string; parts?: Record<string, string> }) {
  const d = useQuery({ queryKey: ['chat', 'detail', id], queryFn: () => api.chatDetail(id) });
  const files = useQuery({ queryKey: ['chat', 'files', id], queryFn: () => api.chatFiles(id) });
  return (
    <aside {...part(EL, 'details', parts, 'hidden w-64 shrink-0 flex-col gap-5 overflow-y-auto border-l border-border p-4 @4xl:flex')} aria-label={t('el.chat.details')}>
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tn('el.chat.people', d.data?.members?.length ?? 0)}</h3>
        <ul className="flex flex-col gap-2">
          {(d.data?.members ?? []).map((m: any) => (
            <li key={m.id} className="flex items-center gap-2.5">
              <span className="relative">
                <Face name={m.name} className="size-8" />
                <span className={cn('absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-card', m.online ? 'bg-success' : 'bg-muted-foreground/40')} aria-hidden />
              </span>
              <span className="min-w-0">
                <span title={m.name} className="block truncate text-sm font-medium text-foreground">{m.name}</span>
                <span className="block text-xs text-muted-foreground">{m.online ? t('el.chat.online') : t('el.chat.away')}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t('el.chat.sharedFiles')}</h3>
        {!files.data?.length && <p className="text-xs text-muted-foreground">{t('el.chat.noFiles')}</p>}
        <ul className="grid grid-cols-3 gap-1.5">
          {(files.data ?? []).map((f: any) =>
            f.kind === 'image' ? (
              <li key={f.id}>
                <a href={fileUrl(f.id)} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-md bg-muted" title={f.name}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={fileUrl(f.id)} alt={f.name} className="size-full object-cover" loading="lazy" />
                </a>
              </li>
            ) : (
              <li key={f.id} className="col-span-3">
                <a href={fileUrl(f.id, true)} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted">
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span title={f.name} className="truncate">{f.name}</span>
                </a>
              </li>
            ),
          )}
        </ul>
      </section>
    </aside>
  );
}

// ── one conversation ────────────────────────────────────────────────────────

function Thread({ v, parts, id, style, onBack, backAlways, details, onDetails }: { v: ElBase['v']; parts?: Record<string, string>; id: string; style: 'bubbles' | 'lines' | 'cards'; onBack?: () => void; backAlways?: boolean; details?: boolean; onDetails?: () => void }) {
  const qc = useQueryClient();
  const me = v.user!.id;
  const live = useLiveStatus();
  const calls = useCalls();
  const detail = useQuery({ queryKey: ['chat', 'detail', id], queryFn: () => api.chatDetail(id), retry: false });
  const pages = useInfiniteQuery({
    queryKey: ['chat', 'messages', id],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => api.chatMessages(id, { before: pageParam ?? undefined }),
    getNextPageParam: (l) => (l.more ? l.cursor : null),
    refetchInterval: () => (liveStatus() === 'open' ? false : 8_000),
  });
  const [mine, setMine] = React.useState<Msg[]>([]);
  const [typing, setTyping] = React.useState<Record<string, { name: string; until: number }>>({});
  const [reply, setReply] = React.useState<Msg | null>(null);
  const [editing, setEditing] = React.useState<Msg | null>(null);
  const [say, setSay] = React.useState('');
  const logRef = React.useRef<HTMLDivElement>(null);
  const atBottom = React.useRef(true);
  const [newer, setNewer] = React.useState(false);

  useLive(`chat:${id}`, (m) => {
    if (m.type === 'chat.typing' && m.data?.userId !== me) {
      setTyping((t0) => ({ ...t0, [m.data.userId]: { name: m.data.name, until: Date.now() + 5000 } }));
      return;
    }
    if (m.type === 'chat.message' || m.type === 'chat.updated') {
      void qc.invalidateQueries({ queryKey: ['chat', 'messages', id] });
      if (m.type === 'chat.message' && m.data?.senderId !== me) {
        setTyping((t0) => {
          const x = { ...t0 };
          delete x[m.data?.senderId];
          return x;
        });
        if (!atBottom.current) setNewer(true);
      }
    }
    if (m.type === 'chat.read' || m.type === 'chat.conversation') void qc.invalidateQueries({ queryKey: ['chat', 'detail', id] });
  });
  React.useEffect(() => {
    const timer = setInterval(() => setTyping((t0) => Object.fromEntries(Object.entries(t0).filter(([, x]) => x.until > Date.now()))), 1500);
    return () => clearInterval(timer);
  }, []);

  const server = React.useMemo(() => [...(pages.data?.pages ?? [])].reverse().flatMap((p) => p.data as Msg[]), [pages.data]);
  // messages still on their way, until the server's copy (the same clientId) arrives
  const shown = React.useMemo(() => [...server, ...mine.filter((p) => !server.some((s) => s.clientId === p.clientId))], [server, mine]);
  const newest = server[server.length - 1];

  // reading: the newest message, once it is in view with the tab in front
  React.useEffect(() => {
    if (!newest || newest.senderId === me) return;
    const mark = () => {
      if (document.visibilityState === 'visible' && atBottom.current) {
        void api.chatRead(id, newest.id).then(() => {
          void qc.invalidateQueries({ queryKey: ['chat-unread'] });
          void qc.invalidateQueries({ queryKey: ['chat', 'list'] });
        });
      }
    };
    const timer = setTimeout(mark, 600);
    document.addEventListener('visibilitychange', mark);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', mark);
    };
  }, [newest?.id, id, me, qc]);

  // keep the newest in view unless the person has scrolled up to read
  React.useLayoutEffect(() => {
    const el = logRef.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [shown.length]);
  const onScroll = () => {
    const el = logRef.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    if (atBottom.current) setNewer(false);
    if (el.scrollTop < 80 && pages.hasNextPage && !pages.isFetchingNextPage) {
      const before = el.scrollHeight;
      void pages.fetchNextPage().then(() => requestAnimationFrame(() => (el.scrollTop = el.scrollHeight - before + el.scrollTop)));
    }
  };

  const send = async (text: string, attachmentIds: string[], files: Msg['files']) => {
    const clientId = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
    const draft: Msg = { id: clientId, kind: 'TEXT', senderId: me, senderName: v.user!.fullName, body: text || null, meta: null, deleted: false, editedAt: null, createdAt: new Date().toISOString(), clientId, replyTo: reply ? { id: reply.id, body: reply.body, senderName: reply.senderName } : null, reactions: [], files, pending: 'sending' };
    setMine((m) => [...m, draft]);
    atBottom.current = true;
    const replyTo = reply?.id;
    setReply(null);
    const go = async (): Promise<void> => {
      try {
        await api.chatSend(id, { body: text || undefined, replyTo, clientId, attachmentIds });
        await qc.invalidateQueries({ queryKey: ['chat', 'messages', id] });
        setMine((m) => m.filter((x) => x.clientId !== clientId));
        void qc.invalidateQueries({ queryKey: ['chat', 'list'] });
      } catch (err) {
        setMine((m) => m.map((x) => (x.clientId === clientId ? { ...x, pending: 'failed' } : x)));
        setSay(errorMessage(err));
      }
    };
    retryOf.current.set(clientId, () => (setMine((m) => m.map((x) => (x.clientId === clientId ? { ...x, pending: 'sending' } : x))), go()));
    await go();
  };
  const retryOf = React.useRef(new Map<string, () => Promise<void>>());

  const seenBy = (m: Msg) => (detail.data?.members ?? []).filter((x: any) => x.id !== me && x.lastReadAt && new Date(x.lastReadAt) >= new Date(m.createdAt)).map((x: any) => x.name.split(' ')[0]);
  const lastMine = [...shown].reverse().find((m) => m.senderId === me && !m.pending);
  const typers = Object.values(typing).map((x) => x.name.split(' ')[0]);
  const name = detail.data?.title ?? '';
  const others = (detail.data?.members ?? []).filter((m: any) => m.id !== me);
  const online = others.some((m: any) => m.online);
  const canCall = !!SPEC.chat?.calls && live === 'open' && !!calls;

  if (detail.isError) return <p className="m-auto p-6 text-center text-sm text-muted-foreground">{t('el.chat.noAccess')}</p>;

  return (
    <div {...part(EL, 'thread', parts, 'flex min-h-0 min-w-0 flex-1 flex-col')} data-style={style}>
      <header {...part(EL, 'header', parts, 'flex items-center gap-3 border-b border-border px-4 py-3')}>
        {onBack && (
          <button type="button" onClick={onBack} className={cn('-ml-2 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground', !backAlways && '@3xl:hidden')} aria-label={t('el.chat.back')}>
            <ArrowLeft className="size-5" aria-hidden />
          </button>
        )}
        {detail.data?.kind === 'GROUP' ? (
          <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Users className="size-4" aria-hidden />
          </span>
        ) : (
          <span className="relative">
            <Face name={detail.data?.kind === 'RECORD' ? name : (others[0]?.name ?? name)} />
            {detail.data?.kind === 'DIRECT' && <span className={cn('absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-card', online ? 'bg-success' : 'bg-muted-foreground/40')} aria-hidden />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h3 title={name} {...part(EL, 'title', parts, 'truncate text-sm font-semibold text-foreground')}>{name || '…'}</h3>
          <p className="truncate text-xs text-muted-foreground">{typers.length ? tn('el.chat.typing', typers.length, { names: typers.join(', ') }) : detail.data?.kind === 'DIRECT' ? (online ? t('el.chat.online') : t('el.chat.away')) : tn('el.chat.people', detail.data?.members?.length ?? 0)}</p>
        </div>
        {canCall && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => calls!.start(id, false)} {...part(EL, 'call', parts, 'rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.chat.voiceCall')} title={t('el.chat.voiceCall')}>
              <Phone className="size-[18px]" aria-hidden />
            </button>
            {SPEC.chat?.calls?.video && (
              <button type="button" onClick={() => calls!.start(id, true)} {...part(EL, 'call', parts, 'rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.chat.videoCall')} title={t('el.chat.videoCall')}>
                <Video className="size-[18px]" aria-hidden />
              </button>
            )}
          </div>
        )}
        {onDetails && (
          <button type="button" onClick={onDetails} aria-pressed={!!details} className="hidden rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground @4xl:block" aria-label={t('el.chat.details')}>
            <Users className="size-[18px]" aria-hidden />
          </button>
        )}
      </header>
      <div ref={logRef} onScroll={onScroll} role="log" aria-live="polite" aria-label={t('el.chat.messages')} {...part(EL, 'log', parts, cn('relative min-h-0 flex-1 overflow-y-auto px-4 py-4', style === 'lines' ? 'space-y-0.5' : 'space-y-1'))}>
        {pages.isFetchingNextPage && (
          <div className="flex justify-center py-2">
            <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
          </div>
        )}
        {pages.isLoading && (
          <div className="flex justify-center py-10">
            <Loader2 className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />
          </div>
        )}
        {!pages.isLoading && !shown.length && <p className="py-10 text-center text-sm text-muted-foreground">{t('el.chat.first')}</p>}
        {shown.map((m, i) => {
          const prev = shown[i - 1];
          const newDay = !prev || dayOf(prev.createdAt) !== dayOf(m.createdAt);
          const grouped = !newDay && prev && prev.senderId === m.senderId && prev.kind === m.kind && m.kind === 'TEXT' && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < GROUP_MS;
          return (
            <React.Fragment key={m.clientId && m.pending ? m.clientId : m.id}>
              {newDay && (
                <div {...part(EL, 'day', parts, 'my-3 flex items-center gap-3 text-[11px] font-medium text-muted-foreground')}>
                  <span className="h-px flex-1 bg-border" />
                  {dayHeading(m.createdAt)}
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <Message v={v} parts={parts} m={m} mine={m.senderId === me} grouped={!!grouped} style={style} seen={lastMine?.id === m.id ? seenBy(m) : undefined} onReply={() => setReply(m)} onEdit={() => setEditing(m)} onRetry={() => void retryOf.current.get(m.clientId!)?.()} />
            </React.Fragment>
          );
        })}
      </div>
      {newer && (
        <button
          type="button"
          onClick={() => {
            const el = logRef.current;
            if (el) el.scrollTop = el.scrollHeight;
            setNewer(false);
          }}
          className="mx-auto -mt-10 mb-2 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground shadow-md"
        >
          {t('el.chat.newer')}
        </button>
      )}
      <Composer id={id} parts={parts} reply={reply} onCancelReply={() => setReply(null)} editing={editing} onCancelEdit={() => setEditing(null)} onSend={send} onEdited={() => (setEditing(null), void qc.invalidateQueries({ queryKey: ['chat', 'messages', id] }))} />
      <p className="sr-only" aria-live="assertive">
        {say}
      </p>
    </div>
  );
}

function Message({ v, parts, m, mine, grouped, style, seen, onReply, onEdit, onRetry }: { v: ElBase['v']; parts?: Record<string, string>; m: Msg; mine: boolean; grouped: boolean; style: 'bubbles' | 'lines' | 'cards'; seen?: string[]; onReply: () => void; onEdit: () => void; onRetry: () => void }) {
  const qc = useQueryClient();
  void v;
  if (m.kind === 'SYSTEM' || m.kind === 'CALL') {
    return (
      <div {...part(EL, 'system', parts, 'my-2 flex justify-center')}>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-foreground">
          {m.kind === 'CALL' && (m.meta?.video ? <Video className="size-3.5" aria-hidden /> : <Phone className="size-3.5" aria-hidden />)}
          {m.body}
          <span>· {clock(m.createdAt)}</span>
        </span>
      </div>
    );
  }
  const react = async (emoji: string, on: boolean) => {
    try {
      await api.chatReact(m.id, emoji, on);
      void qc.invalidateQueries({ queryKey: ['chat', 'messages'] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const remove = async () => {
    try {
      await api.chatDelete(m.id);
      void qc.invalidateQueries({ queryKey: ['chat', 'messages'] });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const canEdit = mine && !m.pending && !m.deleted && Date.now() - new Date(m.createdAt).getTime() < 15 * 60_000;
  const bubbles = style === 'bubbles';
  const right = bubbles && mine;
  const body = m.deleted ? (
    <p className="text-sm italic text-muted-foreground">{t('el.chat.removed')}</p>
  ) : (
    <>
      {m.replyTo && (
        <div {...part(EL, 'quote', parts, cn('mb-1 border-l-2 pl-2 text-xs', right ? 'border-primary-foreground/60 text-primary-foreground' : 'border-primary/60 text-foreground'))}>
          <span className="font-semibold">{m.replyTo.senderName}</span> {m.replyTo.body ?? t('el.chat.removedShort')}
        </div>
      )}
      {m.body && <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{m.body}</p>}
      {m.files.length > 0 && (
        <div className={cn('mt-1.5 flex flex-wrap gap-1.5', right && 'justify-end')}>
          {m.files.map((f) =>
            f.kind === 'image' ? (
              <a key={f.id} href={fileUrl(f.id)} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg" title={f.name}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(f.id)} alt={f.name} loading="lazy" className="max-h-48 max-w-[16rem] object-cover" />
              </a>
            ) : (
              <a key={f.id} href={fileUrl(f.id, true)} className={cn('inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs', right ? 'bg-primary-foreground/15' : 'bg-muted')}>
                <FileText className="size-4 shrink-0" aria-hidden />
                <span title={f.name} className="max-w-[12rem] truncate font-medium">{f.name}</span>
                <span className="opacity-70">{sizeText(f.size)}</span>
                <Download className="size-3.5 opacity-70" aria-hidden />
              </a>
            ),
          )}
        </div>
      )}
    </>
  );
  const tools = !m.pending && !m.deleted && (
    <div className={cn('absolute -top-3 z-10 hidden items-center gap-0.5 rounded-lg border border-border bg-popover p-0.5 shadow-sm group-hover:flex group-focus-within:flex', right ? 'left-0' : 'right-2')}>
      {QUICK.slice(0, 3).map((e) => (
        <button key={e} type="button" onClick={() => void react(e, !m.reactions.find((r) => r.emoji === e)?.mine)} className="rounded-md px-1 py-0.5 text-sm hover:bg-muted" aria-label={t('el.chat.react', { emoji: e })}>
          {e}
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t('el.chat.more')}>
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={right ? 'start' : 'end'}>
          <DropdownMenuItem onSelect={onReply}>
            <Reply className="size-4" aria-hidden />
            {t('el.chat.reply')}
          </DropdownMenuItem>
          <div className="flex gap-0.5 px-1 py-1">
            {QUICK.map((e) => (
              <button key={e} type="button" onClick={() => void react(e, !m.reactions.find((r) => r.emoji === e)?.mine)} className="rounded px-1 text-base hover:bg-muted" aria-label={t('el.chat.react', { emoji: e })}>
                {e}
              </button>
            ))}
          </div>
          {canEdit && (
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil className="size-4" aria-hidden />
              {t('el.chat.edit')}
            </DropdownMenuItem>
          )}
          {mine && !m.pending && (
            <DropdownMenuItem onSelect={() => void remove()} className="text-danger focus:text-danger">
              <Trash2 className="size-4" aria-hidden />
              {t('el.chat.remove')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
  const reactions = m.reactions.length > 0 && (
    <div className={cn('mt-1 flex flex-wrap gap-1', right && 'justify-end')}>
      {m.reactions.map((r) => (
        <button key={r.emoji} type="button" onClick={() => void react(r.emoji, !r.mine)} aria-pressed={r.mine} title={r.names.join(', ')} {...part(EL, 'reaction', parts, cn('inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs', r.mine ? 'border-primary bg-primary-soft text-foreground' : 'border-border bg-background text-foreground'))}>
          <span>{r.emoji}</span>
          <span className="tabular-nums">{r.count}</span>
        </button>
      ))}
    </div>
  );
  const status = mine && (m.pending === 'failed' ? (
    <button type="button" onClick={onRetry} className="text-xs font-medium text-danger hover:underline">
      {t('el.chat.failed')}
    </button>
  ) : m.pending === 'sending' ? (
    <span className="text-[11px] text-muted-foreground">{t('el.chat.sending')}</span>
  ) : seen?.length ? (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
      <CheckCheck className="size-3.5 text-primary" aria-hidden />
      {t('el.chat.seenBy', { names: seen.join(', ') })}
    </span>
  ) : null);
  const meta = <span className="text-[11px] text-muted-foreground">{clock(m.createdAt)}{m.editedAt ? ` · ${t('el.chat.edited')}` : ''}</span>;

  if (style === 'lines' || style === 'cards') {
    return (
      <div {...part(EL, 'message', parts, cn('group relative flex gap-3 rounded-lg px-2 transition-colors hover:bg-muted/40', grouped ? 'py-0.5' : 'pt-2 pb-0.5', style === 'cards' && 'my-1.5 border border-border bg-background p-3 hover:bg-background'), m.pending ?? (mine ? 'mine' : undefined))}>
        <div className="w-9 shrink-0">{!grouped || style === 'cards' ? <Face name={m.senderName ?? '?'} /> : <span className="hidden pt-0.5 text-[10px] text-muted-foreground group-hover:block">{clock(m.createdAt)}</span>}</div>
        <div className="min-w-0 flex-1">
          {(!grouped || style === 'cards') && (
            <div className="flex items-baseline gap-2">
              <span {...part(EL, 'sender', parts, 'text-sm font-semibold text-foreground')}>{m.senderName}</span>
              {meta}
            </div>
          )}
          <div className="text-foreground">{body}</div>
          {reactions}
          {status && <div className="mt-0.5">{status}</div>}
        </div>
        {tools}
      </div>
    );
  }
  return (
    <div {...part(EL, 'message', parts, cn('group relative flex flex-col', right ? 'items-end' : 'items-start', grouped ? 'mt-0.5' : 'mt-3'), m.pending ?? (mine ? 'mine' : undefined))}>
      {!grouped && !mine && <span {...part(EL, 'sender', parts, 'mb-0.5 px-3 text-xs font-medium text-muted-foreground')}>{m.senderName}</span>}
      <div className="relative max-w-[min(80%,34rem)]">
        <div {...part(EL, 'bubble', parts, cn('rounded-2xl px-3.5 py-2', right ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-muted text-foreground', m.pending === 'sending' && 'opacity-70', m.pending === 'failed' && 'ring-2 ring-danger'))}>{body}</div>
        {tools}
      </div>
      {reactions}
      <div className={cn('mt-0.5 flex items-center gap-2 px-1', right && 'flex-row-reverse')}>
        {meta}
        {status}
      </div>
    </div>
  );
}

function Composer({ id, parts, reply, onCancelReply, editing, onCancelEdit, onSend, onEdited }: { id: string; parts?: Record<string, string>; reply: Msg | null; onCancelReply: () => void; editing: Msg | null; onCancelEdit: () => void; onSend: (text: string, ids: string[], files: Msg['files']) => Promise<void>; onEdited: () => void }) {
  const [text, setText] = React.useState('');
  const [files, setFiles] = React.useState<{ key: string; name: string; size: number; progress: number; id?: string; kind?: string; mime?: string; error?: string }[]>([]);
  const area = React.useRef<HTMLTextAreaElement>(null);
  const pick = React.useRef<HTMLInputElement>(null);
  const lastTyping = React.useRef(0);
  React.useEffect(() => {
    if (editing) {
      setText(editing.body ?? '');
      area.current?.focus();
    }
  }, [editing]);
  React.useEffect(() => {
    if (reply) area.current?.focus();
  }, [reply]);
  React.useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text]);

  const upload = (list: FileList | File[]) => {
    const rules = SPEC.chat?.files;
    if (!rules?.accept.length) return;
    for (const file of [...list].slice(0, 10)) {
      if (file.size > rules.maxMb * 1024 * 1024) {
        toast.error(t('el.files.tooBig', { name: file.name, mb: rules.maxMb }));
        continue;
      }
      const key = `${file.name}-${Date.now()}-${Math.random()}`;
      setFiles((f) => [...f, { key, name: file.name, size: file.size, progress: 0 }]);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${process.env.NEXT_PUBLIC_API_URL ?? ''}/apis/v1/attachments?chat=${encodeURIComponent(id)}`);
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => e.lengthComputable && setFiles((f) => f.map((x) => (x.key === key ? { ...x, progress: e.loaded / e.total } : x)));
      xhr.onload = () => {
        let body: any = null;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* not JSON */
        }
        setFiles((f) => f.map((x) => (x.key === key ? (xhr.status < 300 ? { ...x, progress: 1, id: body.id, kind: body.kind, mime: body.mime } : { ...x, error: body?.message ?? t('el.files.failed') }) : x)));
      };
      xhr.onerror = () => setFiles((f) => f.map((x) => (x.key === key ? { ...x, error: t('el.files.offline') } : x)));
      const fd = new FormData();
      fd.append('file', file);
      xhr.send(fd);
    }
  };

  const ready = files.every((f) => f.id || f.error);
  const submit = async () => {
    const body = text.trim();
    if (editing) {
      if (!body) return;
      try {
        await api.chatEdit(editing.id, body);
        setText('');
        onEdited();
      } catch (err) {
        toast.error(errorMessage(err));
      }
      return;
    }
    const sent = files.filter((f) => f.id);
    if (!body && !sent.length) return;
    if (!ready) return toast(t('el.chat.waitFiles'));
    setText('');
    setFiles([]);
    await onSend(body, sent.map((f) => f.id!), sent.map((f) => ({ id: f.id!, name: f.name, size: f.size, kind: f.kind ?? 'other', mime: f.mime ?? '' })));
  };

  return (
    <div {...part(EL, 'composer', parts, 'border-t border-border p-3')} onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()} onDrop={(e) => (e.preventDefault(), e.dataTransfer.files?.length && upload(e.dataTransfer.files))}>
      {(reply || editing) && (
        <div className="mb-2 flex items-center gap-2 rounded-lg bg-muted px-3 py-1.5 text-xs">
          {editing ? <Pencil className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /> : <Reply className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
          <span className="min-w-0 flex-1 truncate">
            {editing ? t('el.chat.editing') : <><span className="font-semibold">{reply!.senderName}</span> {reply!.body}</>}
          </span>
          <button type="button" onClick={() => (editing ? (onCancelEdit(), setText('')) : onCancelReply())} className="rounded p-0.5 hover:bg-background" aria-label={t('el.chat.cancel')}>
            <X className="size-3.5" aria-hidden />
          </button>
        </div>
      )}
      {files.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {files.map((f) => (
            <li key={f.key} className={cn('relative inline-flex items-center gap-1.5 overflow-hidden rounded-md border px-2 py-1 text-xs', f.error ? 'border-danger/50 text-danger' : 'border-border')}>
              {f.id ? <Paperclip className="size-3.5" aria-hidden /> : f.error ? <X className="size-3.5" aria-hidden /> : <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
              <span className="max-w-[10rem] truncate">{f.error ?? f.name}</span>
              <button type="button" onClick={() => setFiles((x) => x.filter((y) => y.key !== f.key))} className="rounded p-0.5 hover:bg-muted" aria-label={t('el.files.remove', { name: f.name })}>
                <X className="size-3" aria-hidden />
              </button>
              {!f.id && !f.error && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" style={{ width: `${f.progress * 100}%` }} aria-hidden />}
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-end gap-2">
        {!!SPEC.chat?.files.accept.length && !editing && (
          <>
            <button type="button" onClick={() => pick.current?.click()} {...part(EL, 'attach', parts, 'rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.files.add')} title={t('el.files.add')}>
              <Paperclip className="size-5" aria-hidden />
            </button>
            <input ref={pick} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => (e.target.files && upload(e.target.files), (e.target.value = ''))} />
          </>
        )}
        <textarea
          ref={area}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (Date.now() - lastTyping.current > 2500 && e.target.value) {
              lastTyping.current = Date.now();
              void api.chatTyping(id).catch(() => undefined);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
            if (e.key === 'Escape' && (reply || editing)) (editing ? (onCancelEdit(), setText('')) : onCancelReply());
          }}
          onPaste={(e) => e.clipboardData.files.length && (e.preventDefault(), upload(e.clipboardData.files))}
          placeholder={t('el.chat.placeholder')}
          aria-label={t('el.chat.placeholder')}
          {...part(EL, 'input', parts, 'max-h-40 min-h-10 flex-1 resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring')}
        />
        <button type="button" onClick={() => void submit()} disabled={!text.trim() && !files.some((f) => f.id)} {...part(EL, 'send', parts, 'flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40')} aria-label={editing ? t('el.chat.save') : t('el.chat.send')}>
          {editing ? <CheckCheck className="size-4" aria-hidden /> : <Send className="size-4" aria-hidden />}
        </button>
      </div>
    </div>
  );
}

function NewConversation({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const [q, setQ] = React.useState('');
  const [chosen, setChosen] = React.useState<{ id: string; name: string }[]>([]);
  const [title, setTitle] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const roles = SPEC.chat?.groups ?? [];
  const people = useQuery({ queryKey: ['chat', 'people', q], queryFn: () => api.chatPeople(q || undefined) });
  const group = chosen.length > 1;
  const go = async () => {
    if (!chosen.length) return;
    setBusy(true);
    try {
      const res = group ? await api.chatStart({ kind: 'group', userIds: chosen.map((c) => c.id), title: title || undefined }) : await api.chatStart({ kind: 'direct', userId: chosen[0].id });
      onOpen(res.id);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md gap-4">
        <DialogTitle>{t('el.chat.new')}</DialogTitle>
        {chosen.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {chosen.map((c) => (
              <span key={c.id} className="inline-flex items-center gap-1 rounded-full bg-primary-soft py-0.5 pl-2.5 pr-1 text-sm text-primary">
                {c.name}
                <button type="button" onClick={() => setChosen((x) => x.filter((y) => y.id !== c.id))} className="rounded-full p-0.5 hover:bg-background/60" aria-label={t('el.chat.unpick', { name: c.name })}>
                  <X className="size-3.5" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}
        {group && <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('el.chat.groupName')} aria-label={t('el.chat.groupName')} className="rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />}
        <label className="flex items-center gap-2 rounded-lg border border-input px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-ring">
          <Search className="size-4 text-muted-foreground" aria-hidden />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('el.chat.findPeople')} aria-label={t('el.chat.findPeople')} className="w-full bg-transparent outline-none" />
        </label>
        <ul className="-mx-2 max-h-72 overflow-y-auto">
          {(people.data ?? []).map((p) => {
            const on = chosen.some((c) => c.id === p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setChosen((x) => (on ? x.filter((y) => y.id !== p.id) : roles.length || !x.length ? [...x, { id: p.id, name: p.name }] : [{ id: p.id, name: p.name }]))}
                  className={cn('flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted', on && 'bg-primary-soft')}
                >
                  <Face name={p.name} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                  {on && <CheckCheck className="size-4 text-primary" aria-hidden />}
                </button>
              </li>
            );
          })}
          {people.data && !people.data.length && <li className="px-2 py-6 text-center text-sm text-muted-foreground">{t('el.chat.noPeople')}</li>}
        </ul>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted">
            {t('el.chat.cancel')}
          </button>
          <button type="button" disabled={!chosen.length || busy} onClick={() => void go()} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
            {busy && <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />}
            {group ? t('el.chat.startGroup') : t('el.chat.start')}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

