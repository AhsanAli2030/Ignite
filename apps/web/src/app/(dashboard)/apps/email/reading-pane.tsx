'use client';

import * as React from 'react';
import { Send, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import type { Email } from '@/lib/mock/email/schema';

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

export function ReadingPane({
  email,
  onToggleStar,
  onReply,
}: {
  email: Email | undefined;
  onToggleStar: (id: string, starred: boolean) => void;
  onReply: (email: Email, body: string) => void;
}) {
  const [reply, setReply] = React.useState('');

  React.useEffect(() => {
    setReply('');
  }, [email?.id]);

  if (!email) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Select a message to read
      </div>
    );
  }

  const send = () => {
    const trimmed = reply.trim();
    if (!trimmed) return;
    onReply(email, trimmed);
    setReply('');
  };

  return (
    <div className="flex h-full flex-col">
      {/* header */}
      <div className="flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight">{email.subject}</h2>
          <div className="mt-2 flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card-raised text-[11px] font-semibold text-muted-foreground">
              {initials(email.from.name)}
            </div>
            <div className="min-w-0 text-sm">
              <span className="font-medium text-foreground">{email.from.name}</span>{' '}
              <span className="text-muted-foreground">&lt;{email.from.email}&gt;</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-faint">{email.time}</span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={email.starred ? 'Unstar' : 'Star'}
            onClick={() => onToggleStar(email.id, !email.starred)}
          >
            <Star className={cn('h-4 w-4', email.starred && 'fill-amber-400 text-amber-400')} />
          </Button>
        </div>
      </div>

      <Separator />

      {/* body */}
      <div className="flex-1 overflow-y-auto px-5 py-5">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{email.body}</p>
      </div>

      {/* reply bar */}
      <div className="flex items-center gap-2 border-t border-border p-3">
        <Input
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), send())}
          placeholder={`Reply to ${email.from.name}…`}
          className="h-10"
        />
        <Button size="icon" className="h-10 w-10 shrink-0" aria-label="Send reply" onClick={send} disabled={!reply.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
