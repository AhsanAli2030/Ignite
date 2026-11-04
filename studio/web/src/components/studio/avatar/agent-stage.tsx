'use client';

/** The avatar with one sentence beside it: what Studio is doing right now. `children`: what sits under the sentence. */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { AgentAvatar } from './agent-avatar';
import type { Activity } from './activity';

export function AgentStage({ activity, size = 72, children, className, large }: { activity: Activity; size?: number; children?: ReactNode; className?: string; large?: boolean }) {
  return (
    <div className={cn('flex items-center gap-3 sm:gap-5', className)}>
      <AgentAvatar state={activity.state} size={size} />
      <div className="min-w-0 flex-1">
        <p role="status" aria-live="polite" className={cn('studio-display text-pretty', large ? 'text-[1.5rem] leading-[1.2] sm:text-[2rem]' : 'text-[1.1875rem] leading-snug sm:text-[1.375rem]')}>{activity.text}</p>
        {children}
      </div>
    </div>
  );
}
