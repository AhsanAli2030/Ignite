import { CheckCircle2, Inbox, SearchX, TriangleAlert, type LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type EmptyState = {
    icon: LucideIcon;
    iconClassName?: string;
    title: string;
    description: string;
    cta: string;
    ctaVariant?: 'default' | 'outline';
};

const states: EmptyState[] = [
    {
        icon: Inbox,
        title: 'No projects yet',
        description: 'Create your first project to start organizing work and inviting your team.',
        cta: 'Create project',
    },
    {
        icon: SearchX,
        title: 'No results for “forecast”',
        description: 'We couldn’t find anything matching your search. Try a different term or clear the filters.',
        cta: 'Clear filters',
        ctaVariant: 'outline',
    },
    {
        icon: TriangleAlert,
        iconClassName: 'text-danger',
        title: 'Couldn’t load data',
        description: 'Something went wrong while fetching this content. Check your connection and try again.',
        cta: 'Retry',
        ctaVariant: 'outline',
    },
    {
        icon: CheckCircle2,
        iconClassName: 'text-success',
        title: 'You’re all caught up',
        description: 'No pending tasks or notifications. Enjoy the calm — we’ll let you know when something needs you.',
        cta: 'View archive',
        ctaVariant: 'outline',
    },
];

export default function EmptyStatesPage() {
    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · PATTERNS</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Empty states</h1>
                <p className="mt-1 text-sm text-muted-foreground">No-data, no-results, and onboarding patterns.</p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                {states.map((state) => (
                    <Card key={state.title}>
                        <CardContent className="flex flex-col items-center px-6 py-10 text-center">
                            <span className="flex size-14 items-center justify-center rounded-full bg-muted">
                                <state.icon className={cn('size-6 text-muted-foreground', state.iconClassName)} />
                            </span>
                            <h2 className="mt-4 text-base font-semibold tracking-tight">{state.title}</h2>
                            <p className="mt-1 max-w-xs text-sm text-muted-foreground">{state.description}</p>
                            <Button variant={state.ctaVariant ?? 'default'} className="mt-5">
                                {state.cta}
                            </Button>
                        </CardContent>
                    </Card>
                ))}
            </div>
        </div>
    );
}
