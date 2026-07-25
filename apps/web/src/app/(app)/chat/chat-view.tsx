'use client';

import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ChatState, SendMessageInput } from '@/lib/mock/chat/schema';
import { ConversationList } from './conversation-list';
import { MessageThread } from './message-thread';

const KEY = ['chat'] as const;

async function fetchChat(): Promise<ChatState> {
  const res = await fetch('/api/mock/chat');
  if (!res.ok) throw new Error('Failed to load chat');
  return res.json();
}

export function ChatView() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: fetchChat });
  const [activeId, setActiveId] = React.useState<string | null>(null);

  // Default to the first conversation once data arrives.
  React.useEffect(() => {
    if (!activeId && data?.conversations.length) {
      setActiveId(data.conversations[0].id);
    }
  }, [data, activeId]);

  const send = useMutation({
    mutationFn: async (input: SendMessageInput): Promise<ChatState> => {
      const res = await fetch('/api/mock/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      return res.json();
    },
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const prev = queryClient.getQueryData<ChatState>(KEY);
      if (prev) {
        const optimistic: ChatState = {
          conversations: prev.conversations.map((c) =>
            c.id === input.conversationId ? { ...c, lastMessage: input.body, unread: 0 } : c
          ),
          messages: [
            ...prev.messages,
            {
              id: `optimistic-${prev.messages.length}`,
              conversationId: input.conversationId,
              fromMe: true,
              body: input.body,
              time: '',
              day: 'Today',
            },
          ],
        };
        queryClient.setQueryData<ChatState>(KEY, optimistic);
      }
      return { prev };
    },
    onError: (_e, _input, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(KEY, ctx.prev);
    },
    onSuccess: (server) => queryClient.setQueryData(KEY, server),
  });

  // Clear unread locally when opening a conversation.
  const selectConversation = (id: string) => {
    setActiveId(id);
    const prev = queryClient.getQueryData<ChatState>(KEY);
    if (prev) {
      queryClient.setQueryData<ChatState>(KEY, {
        ...prev,
        conversations: prev.conversations.map((c) => (c.id === id ? { ...c, unread: 0 } : c)),
      });
    }
  };

  if (isLoading || !data) {
    return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>;
  }

  const active = data.conversations.find((c) => c.id === activeId);
  const threadMessages = data.messages.filter((m) => m.conversationId === activeId);

  return (
    <div className="grid h-full grid-cols-1 overflow-hidden rounded-xl border border-border bg-card shadow-[var(--shadow-sm)] lg:grid-cols-[320px_1fr]">
      <div className="hidden lg:block">
        <ConversationList conversations={data.conversations} activeId={activeId} onSelect={selectConversation} />
      </div>
      <MessageThread conversation={active} messages={threadMessages} onSend={(body) => active && send.mutate({ conversationId: active.id, body })} />
    </div>
  );
}
