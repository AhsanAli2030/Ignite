'use client';

import * as React from 'react';
import { ChevronDown, LifeBuoy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

type QA = { q: string; a: string };
type Category = { title: string; items: QA[] };

const categories: Category[] = [
    {
        title: 'Billing',
        items: [
            {
                q: 'How does billing work?',
                a: 'You are billed at the start of each cycle based on the plan you select. Monthly plans renew every 30 days, and annual plans are charged once per year at a discount equivalent to two free months.',
            },
            {
                q: 'Can I change plans at any time?',
                a: 'Yes. Upgrades take effect immediately and are prorated for the remainder of your current cycle. Downgrades take effect at the start of your next billing period.',
            },
            {
                q: 'Do you offer refunds?',
                a: 'We offer a 14-day money-back guarantee on all paid plans. Contact support within 14 days of your purchase and we will issue a full refund, no questions asked.',
            },
        ],
    },
    {
        title: 'Account',
        items: [
            {
                q: 'How do I invite team members?',
                a: 'Open Settings, go to the Team tab, and enter the email addresses of the people you want to invite. They will receive an email invitation to join your workspace.',
            },
            {
                q: 'Can I transfer ownership of my workspace?',
                a: 'Yes. From the Team settings, promote another member to Owner. Only the current owner can transfer ownership, and each workspace must always have exactly one owner.',
            },
            {
                q: 'How do I delete my account?',
                a: 'You can permanently delete your account from the Danger Zone in your account settings. This action is irreversible and removes all associated data after a 30-day grace period.',
            },
        ],
    },
    {
        title: 'Technical',
        items: [
            {
                q: 'Do you have an API?',
                a: 'Yes. All paid plans include full REST API access with generous rate limits. API keys can be generated and rotated from the Developer section of your settings.',
            },
            {
                q: 'Is my data encrypted?',
                a: 'All data is encrypted in transit using TLS 1.3 and at rest using AES-256. We undergo regular third-party security audits to ensure your data stays protected.',
            },
        ],
    },
];

function FaqItem({ item }: { item: QA }) {
    const [open, setOpen] = React.useState(false);

    return (
        <Collapsible
            open={open}
            onOpenChange={setOpen}
            className="border-b border-border last:border-b-0"
        >
            <CollapsibleTrigger className="flex w-full items-center justify-between gap-4 py-4 text-left text-sm font-medium transition-colors hover:text-primary">
                <span>{item.q}</span>
                <ChevronDown
                    className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
                        open && 'rotate-180'
                    )}
                />
            </CollapsibleTrigger>
            <CollapsibleContent>
                <p className="pb-4 pr-8 text-sm text-muted-foreground">{item.a}</p>
            </CollapsibleContent>
        </Collapsible>
    );
}

export default function FaqPage() {
    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · SUPPORT</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Frequently asked questions</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Answers to the questions we hear most often.
                </p>
            </div>

            <div className="mx-auto max-w-3xl space-y-8">
                {categories.map((category) => (
                    <section key={category.title}>
                        <h2 className="mb-1 font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                            {category.title}
                        </h2>
                        <Card className="gap-0 py-0">
                            <CardContent className="px-5 py-0">
                                {category.items.map((item) => (
                                    <FaqItem key={item.q} item={item} />
                                ))}
                            </CardContent>
                        </Card>
                    </section>
                ))}

                {/* Still need help */}
                <Card className="items-center gap-4 border-border-strong bg-card-raised py-6 text-center">
                    <CardContent className="flex flex-col items-center gap-4">
                        <div className="flex size-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                            <LifeBuoy className="size-5" />
                        </div>
                        <div className="space-y-1">
                            <p className="text-sm font-semibold">Still need help?</p>
                            <p className="text-sm text-muted-foreground">
                                Our support team typically replies within a few hours.
                            </p>
                        </div>
                        <Button>Contact support</Button>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
