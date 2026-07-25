import * as React from 'react';
import {
    CreditCard,
    GitBranch,
    GitMerge,
    MessageSquare,
    Rocket,
    ShieldCheck,
    UserPlus,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type EventType = 'primary' | 'success' | 'info' | 'warning';

type TimelineEvent = {
    icon: LucideIcon;
    type: EventType;
    title: string;
    description: string;
    actor: string;
    time: string;
};

type DayGroup = { label: string; events: TimelineEvent[] };

const dotColor: Record<EventType, string> = {
    primary: 'bg-primary',
    success: 'bg-success',
    info: 'bg-info',
    warning: 'bg-warning',
};

const iconColor: Record<EventType, string> = {
    primary: 'text-primary',
    success: 'text-success',
    info: 'text-info',
    warning: 'text-warning',
};

const groups: DayGroup[] = [
    {
        label: 'Today',
        events: [
            {
                icon: Rocket,
                type: 'success',
                title: 'Deployed v2.4.0 to production',
                description: 'Release pipeline finished with all checks green.',
                actor: 'Ava Chen',
                time: '09:42',
            },
            {
                icon: GitMerge,
                type: 'primary',
                title: 'Merged pull request #482',
                description: 'Refactor billing service and add annual plan support.',
                actor: 'Marcus Lee',
                time: '08:15',
            },
            {
                icon: UserPlus,
                type: 'info',
                title: 'Invited a new team member',
                description: 'priya@acme.dev was added with the Editor role.',
                actor: 'Ava Chen',
                time: '07:58',
            },
            {
                icon: ShieldCheck,
                type: 'warning',
                title: 'Enabled two-factor authentication',
                description: 'Workspace now requires 2FA for all admin accounts.',
                actor: 'System',
                time: '07:30',
            },
        ],
    },
    {
        label: 'Yesterday',
        events: [
            {
                icon: CreditCard,
                type: 'success',
                title: 'Upgraded to the Pro plan',
                description: 'Annual billing activated, next renewal in 12 months.',
                actor: 'Marcus Lee',
                time: '18:04',
            },
            {
                icon: GitBranch,
                type: 'primary',
                title: 'Opened pull request #482',
                description: 'Draft opened for review across the platform team.',
                actor: 'Marcus Lee',
                time: '16:20',
            },
            {
                icon: MessageSquare,
                type: 'info',
                title: 'Commented on issue #391',
                description: 'Left feedback on the proposed caching strategy.',
                actor: 'Priya Nair',
                time: '14:47',
            },
            {
                icon: Users,
                type: 'warning',
                title: 'Updated team permissions',
                description: 'Viewer role can no longer export raw analytics.',
                actor: 'Ava Chen',
                time: '11:12',
            },
        ],
    },
];

export default function TimelinePage() {
    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · ACTIVITY</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Timeline</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    A chronological log of recent workspace activity.
                </p>
            </div>

            <div className="mx-auto max-w-3xl space-y-8">
                {groups.map((group) => (
                    <section key={group.label}>
                        <h2 className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                            {group.label}
                        </h2>
                        <div className="relative pl-8">
                            {/* connecting rail */}
                            <div
                                className="absolute left-[11px] top-1 bottom-1 w-px bg-border"
                                aria-hidden
                            />
                            <ol className="space-y-4">
                                {group.events.map((event, i) => {
                                    const Icon = event.icon;
                                    return (
                                        <li key={i} className="relative">
                                            {/* dot */}
                                            <span
                                                className={cn(
                                                    'absolute -left-[26px] top-4 size-2.5 rounded-full ring-4 ring-background',
                                                    dotColor[event.type]
                                                )}
                                                aria-hidden
                                            />
                                            <div className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-sm)]">
                                                <div className="flex items-start gap-3">
                                                    <div
                                                        className={cn(
                                                            'flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted',
                                                            iconColor[event.type]
                                                        )}
                                                    >
                                                        <Icon className="size-4" />
                                                    </div>
                                                    <div className="min-w-0 flex-1">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <p className="text-sm font-medium">{event.title}</p>
                                                            <span className="shrink-0 font-mono text-xs text-faint">
                                                                {event.time}
                                                            </span>
                                                        </div>
                                                        <p className="mt-0.5 text-sm text-muted-foreground">
                                                            {event.description}
                                                        </p>
                                                        <p className="mt-2 text-xs text-muted-foreground">
                                                            {event.actor}
                                                        </p>
                                                    </div>
                                                </div>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        </div>
                    </section>
                ))}
            </div>
        </div>
    );
}
