'use client';

/**
 * The agents of a Spec job or a build, side by side: what each one is (and which model), its state, and the
 * line it last said. A working lane pulses while the job is live.
 */
import type { ComponentType } from 'react';
import type { LaneState } from 'studio-shared';
import { cn } from '@/lib/utils';
import { laneAvatar } from './avatar/activity';
import { AgentAvatar } from './avatar/agent-avatar';

export type AgentLane = { key: string; label: string; who: string; icon?: ComponentType<{ className?: string }>; state: LaneState; text?: string };

/** `avatars`: a working lane shows the agent at it (websites only). */
export function AgentLanes({ lanes, live, label, className, avatars }: { lanes: AgentLane[]; live: boolean; label: string; className?: string; avatars?: boolean }) {
  return (
    <ol className={cn('grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3', className)} aria-label={label}>
      {lanes.map(({ key, label: name, who, icon: Icon, state, text }) => {
        const working = state === 'working' && live;
        const pose = avatars && working ? laneAvatar(key, state) : null;
        return (
          <li key={key} className={cn('min-w-0 rounded-lg border px-3.5 py-3 transition-colors duration-500', working ? 'border-primary/40 bg-primary/[0.04]' : state === 'failed' ? 'border-danger/40' : 'border-border bg-card')}>
            <div className="flex items-center gap-2">
              {pose ? <AgentAvatar state={pose} size={28} className="-my-1.5 -ml-1 [--av-paper:var(--card)]" /> : (
                <>
                  <span className="relative flex size-1.5 shrink-0">
                    {working && <span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" />}
                    <span className={cn('relative size-1.5 rounded-full', working ? 'bg-primary' : state === 'done' ? 'bg-success' : state === 'failed' ? 'bg-danger' : 'bg-faint')} />
                  </span>
                  {Icon && <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                </>
              )}
              <span className="truncate text-sm text-foreground">{name}</span>
              <span className="ml-auto shrink-0 text-[0.6875rem] text-faint">{who}</span>
            </div>
            <p className={cn('mt-1.5 truncate text-meta', state === 'failed' ? 'text-danger' : 'text-muted-foreground')} title={text}>
              {text?.replace(/ · \d+ notes?$/, '') ?? (state === 'waiting' ? 'Waiting' : state === 'done' ? 'Done' : '…')}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
