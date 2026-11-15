'use client';

/**
 * P1: the dev Mailbox (`/dev/mailbox`) — every email the app sent through its Outbox, as the person it went to reads
 * it. Until a real email provider is plugged in, this is where the mail arrives. A person reads their own mail; an
 * admin reads everyone's (the API decides). A message is shown as sent (its HTML, sanitised on the server, in a frame
 * that runs no scripts), and its links open the app's own pages.
 */
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftIcon, InboxIcon, MailIcon, RefreshCwIcon } from 'lucide-react';
import { AuthProvider } from '@/components/auth';
import { cn } from '@/lib/utils';
import { api, errorMessage, type Mail } from './api';
import { formatDateTime, timeAgo } from './format';
import { Gate } from './layouts';
import { SPEC } from './spec';
import { t } from './text';

const TONE: Record<Mail['status'], string> = {
  sent: 'bg-success-soft text-success',
  queued: 'bg-warning-soft text-warning',
  failed: 'bg-danger-soft text-danger',
};

function Status({ status }: { status: Mail['status'] }) {
  const word = status === 'sent' ? t('mailbox.status.sent') : status === 'queued' ? t('mailbox.status.queued') : t('mailbox.status.failed');
  return <span className={cn('inline-flex h-5 items-center rounded-full px-2 text-[11px] font-medium', TONE[status])}>{word}</span>;
}

/** The message as sent: its HTML in a frame with no scripts; links open in the app (the frame's base is the app). */
function MailFrame({ mail }: { mail: Mail }) {
  const ref = React.useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = React.useState(320);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base href="${origin}/" target="_top"><style>body{margin:0;padding:24px;font:15px/1.6 system-ui,sans-serif;color:#1f2328;background:#fff;word-wrap:break-word}img{max-width:100%;height:auto}a{color:#2563eb}</style></head><body>${mail.html ?? ''}</body></html>`;
  return (
    <iframe
      ref={ref}
      title={mail.subject}
      srcDoc={doc}
      sandbox="allow-same-origin allow-top-navigation-by-user-activation allow-popups"
      onLoad={() => {
        const h = ref.current?.contentDocument?.documentElement.scrollHeight;
        if (h) setHeight(Math.min(Math.max(h, 160), 2400));
      }}
      style={{ height }}
      className="w-full rounded-xl border border-border bg-white"
    />
  );
}

function Reader({ id, onBack }: { id: string; onBack: () => void }) {
  const [plain, setPlain] = React.useState(false);
  const q = useQuery({ queryKey: ['mailbox', 'one', id], queryFn: () => api.mail(id) });
  if (q.isLoading) {
    return (
      <div className="grid gap-3" aria-busy>
        <div className="h-7 w-2/3 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-1/3 animate-pulse rounded-md bg-muted" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    );
  }
  if (q.error || !q.data) return <p className="text-sm text-danger">{errorMessage(q.error, t('mailbox.loadFailed'))}</p>;
  const m = q.data;
  return (
    <article className="grid gap-4" aria-labelledby="mail-subject">
      <button type="button" onClick={onBack} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground lg:hidden">
        <ArrowLeftIcon aria-hidden className="size-4" />
        {t('mailbox.back')}
      </button>
      <header className="grid gap-2">
        <h2 id="mail-subject" className="ds-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          {m.subject}
        </h2>
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <div className="flex gap-1.5">
            <dt>{t('mailbox.to')}</dt>
            <dd className="font-medium text-foreground">{m.to}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>{t('mailbox.at')}</dt>
            <dd>{formatDateTime(m.sentAt ?? m.createdAt)}</dd>
          </div>
          <dd>
            <Status status={m.status} />
          </dd>
        </dl>
        {m.status === 'failed' && m.error ? <p className="text-sm text-danger">{m.error}</p> : null}
      </header>
      <div role="tablist" aria-label={t('mailbox.view')} className="inline-flex w-fit rounded-lg border border-border p-0.5 text-sm">
        {[false, true].map((asText) => (
          <button
            key={String(asText)}
            type="button"
            role="tab"
            aria-selected={plain === asText}
            onClick={() => setPlain(asText)}
            className="rounded-md px-3 py-1 text-muted-foreground aria-selected:bg-muted aria-selected:font-medium aria-selected:text-foreground"
          >
            {asText ? t('mailbox.asText') : t('mailbox.asSent')}
          </button>
        ))}
      </div>
      {plain || !m.html ? <pre className="whitespace-pre-wrap rounded-xl border border-border bg-card p-5 font-sans text-sm leading-relaxed text-foreground">{m.text}</pre> : <MailFrame mail={m} />}
    </article>
  );
}

function Mailbox() {
  const list = useQuery({ queryKey: ['mailbox', 'list'], queryFn: () => api.mailbox({ limit: 100 }), refetchInterval: 15_000 });
  const mail = list.data?.data ?? [];
  const [open, setOpen] = React.useState<string>();
  const chosen = open ?? mail[0]?.id;
  const brand = SPEC.app.title;
  return (
    <main className="mx-auto grid w-full max-w-6xl gap-6 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">{brand}</p>
          <h1 className="ds-display text-3xl font-semibold tracking-tight text-foreground">{t('mailbox.title')}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t('mailbox.lead')}</p>
        </div>
        <button
          type="button"
          onClick={() => list.refetch()}
          disabled={list.isFetching}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60"
        >
          <RefreshCwIcon aria-hidden className={cn('size-4', list.isFetching && 'animate-spin')} />
          {t('mailbox.refresh')}
        </button>
      </header>
      {list.isLoading ? (
        <div className="grid gap-2" aria-busy>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : list.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorMessage(list.error, t('mailbox.loadFailed'))}
        </p>
      ) : !mail.length ? (
        <div className="grid place-items-center gap-2 rounded-2xl border border-dashed border-border px-6 py-20 text-center">
          <InboxIcon aria-hidden className="size-8 text-muted-foreground" />
          <p className="font-medium text-foreground">{t('mailbox.empty')}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t('mailbox.emptyHint')}</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
          <ul aria-label={t('mailbox.title')} className={cn('grid content-start gap-1.5', open && 'hidden lg:grid')}>
            {mail.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => setOpen(m.id)}
                  aria-current={m.id === chosen ? 'true' : undefined}
                  className="grid w-full gap-1 rounded-xl border border-transparent px-3.5 py-3 text-start transition hover:bg-muted aria-[current=true]:border-border aria-[current=true]:bg-card"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-foreground">{m.subject}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(m.createdAt)}</span>
                  </span>
                  <span className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                      <MailIcon aria-hidden className="size-3.5 shrink-0" />
                      <span className="truncate">{m.to}</span>
                    </span>
                    <Status status={m.status} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className={cn(!open && 'hidden lg:block')}>{chosen ? <Reader key={chosen} id={chosen} onBack={() => setOpen(undefined)} /> : null}</div>
        </div>
      )}
    </main>
  );
}

/** The page: for anyone signed in (what they see is theirs; an admin sees all). */
export function DevMailbox() {
  return (
    <AuthProvider>
      <Gate roles={SPEC.roles.map((r) => r.name)}>
        <Mailbox />
      </Gate>
    </AuthProvider>
  );
}
