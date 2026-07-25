'use client';

import * as React from 'react';
import { Send } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import type { Conversation, Message } from '@/lib/mock/chat/schema';

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export function MessageThread({
  conversation,
  messages,
  onSend,
}: {
  conversation: Conversation | undefined;
  messages: Message[];
  onSend: (body: string) => void;
}) {
  const [draft, setDraft] = React.useState('');
  const endRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length, conversation?.id]);

  if (!conversation) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Select a conversation
      </div>
    );
  }

  const submit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setDraft('');
  };

  let lastDay: string | null = null;

  return (
    <div className="flex h-full flex-col">
      {/* header */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <div className="relative">
          <Avatar className="h-9 w-9">
            <AvatarFallback className="bg-card-raised text-xs font-semibold text-muted-foreground">
              {initials(conversation.name)}
            </AvatarFallback>
          </Avatar>
          {conversation.online && (
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-success" />
          )}
        </div>
        <div>
          <p className="text-sm font-semibold">{conversation.name}</p>
          <p className="text-xs text-muted-foreground">{conversation.online ? 'Online' : 'Offline'}</p>
        </div>
      </div>

      {/* messages */}
      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-1 p-4">
          {messages.map((m) => {
            const showDivider = m.day !== lastDay;
            lastDay = m.day;
            return (
              <React.Fragment key={m.id}>
                {showDivider && (
                  <div className="my-3 flex items-center gap-3">
                    <span className="h-px flex-1 bg-border" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{m.day}</span>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                )}
                <div className={cn('flex', m.fromMe ? 'justify-end' : 'justify-start')}>
                  <div
                    className={cn(
                      'max-w-[75%] rounded-2xl px-3.5 py-2 text-sm',
                      m.fromMe
                        ? 'rounded-br-sm bg-primary text-primary-foreground'
                        : 'rounded-bl-sm border border-border bg-card'
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p className={cn('mt-1 text-right font-mono text-[10px]', m.fromMe ? 'text-primary-foreground/70' : 'text-faint')}>
                      {m.time}
                    </p>
                  </div>
                </div>
              </React.Fragment>
            );
          })}
          <div ref={endRef} />
        </div>
      </ScrollArea>

      {/* composer */}
      <div className="flex items-center gap-2 border-t border-border p-3">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), submit())}
          placeholder={`Message ${conversation.name}…`}
          className="h-10"
        />
        <Button size="icon" className="h-10 w-10 shrink-0" aria-label="Send" onClick={submit} disabled={!draft.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
