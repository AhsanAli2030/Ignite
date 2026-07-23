'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ComposeInput, Email, MailView, PatchEmailInput } from '@/lib/mock/email/schema';
import { ComposeDialog } from './compose-dialog';
import { FolderRail } from './folder-rail';
import { MessageList } from './message-list';
import { ReadingPane } from './reading-pane';

const KEY = ['email'] as const;

async function fetchEmails(): Promise<Email[]> {
  const res = await fetch('/api/mock/email');
  if (!res.ok) throw new Error('Failed to load mail');
  return res.json();
}

function inView(email: Email, view: MailView): boolean {
  if (view === 'starred') return email.starred;
  return email.folder === view;
}

export function EmailView() {
  const queryClient = useQueryClient();
  const { data: emails = [] } = useQuery({ queryKey: KEY, queryFn: fetchEmails });

  const [view, setView] = React.useState<MailView>('inbox');
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [composeOpen, setComposeOpen] = React.useState(false);

  const patch = useMutation({
    mutationFn: async (input: PatchEmailInput): Promise<Email[]> => {
      const res = await fetch('/api/mock/email', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const prev = queryClient.getQueryData<Email[]>(KEY);
      if (prev) {
        queryClient.setQueryData<Email[]>(
          KEY,
          prev.map((e) => (e.id === input.id ? { ...e, ...input } : e))
        );
      }
      return { prev };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(KEY, ctx.prev);
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  const compose = useMutation({
    mutationFn: async (input: ComposeInput): Promise<Email[]> => {
      const res = await fetch('/api/mock/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  const filtered = emails.filter((e) => inView(e, view));

  const counts = React.useMemo(() => {
    return {
      inbox: emails.filter((e) => e.folder === 'inbox' && !e.read).length,
      starred: emails.filter((e) => e.starred).length,
      sent: emails.filter((e) => e.folder === 'sent').length,
      drafts: emails.filter((e) => e.folder === 'drafts').length,
      trash: emails.filter((e) => e.folder === 'trash').length,
    } satisfies Record<MailView, number>;
  }, [emails]);

  const selectFolder = (next: MailView) => {
    setView(next);
    setSelectedId(null);
  };

  const openEmail = (id: string) => {
    setSelectedId(id);
    const email = emails.find((e) => e.id === id);
    if (email && !email.read) patch.mutate({ id, read: true });
  };

  const selected = emails.find((e) => e.id === selectedId && inView(e, view));

  return (
    <div className="grid h-full grid-cols-1 overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-sm)] md:grid-cols-[200px_minmax(0,1fr)] lg:grid-cols-[200px_320px_minmax(0,1fr)]">
      <FolderRail view={view} counts={counts} onSelect={selectFolder} onCompose={() => setComposeOpen(true)} />

      <MessageList
        emails={filtered}
        selectedId={selected?.id ?? null}
        onSelect={openEmail}
        onToggleStar={(id, starred) => patch.mutate({ id, starred })}
      />

      <div className="hidden lg:block">
        <ReadingPane
          email={selected}
          onToggleStar={(id, starred) => patch.mutate({ id, starred })}
          onReply={(email, body) =>
            compose.mutate({ to: email.from.email, subject: `Re: ${email.subject}`, body })
          }
        />
      </div>

      <ComposeDialog open={composeOpen} onOpenChange={setComposeOpen} onSend={(input) => compose.mutate(input)} />
    </div>
  );
}
