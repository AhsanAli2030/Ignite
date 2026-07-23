'use client';

import * as React from 'react';
import { Check, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Feature = { label: string; included: boolean };

type Plan = {
    name: string;
    blurb: string;
    monthly: number;
    annual: number; // effective monthly price when billed annually (~2 months free)
    cta: string;
    highlighted?: boolean;
    features: Feature[];
};

const plans: Plan[] = [
    {
        name: 'Starter',
        blurb: 'Everything you need to launch your first project.',
        monthly: 0,
        annual: 0,
        cta: 'Get started',
        features: [
            { label: '1 project', included: true },
            { label: 'Up to 3 team members', included: true },
            { label: 'Community support', included: true },
            { label: 'Advanced analytics', included: false },
            { label: 'Custom domains', included: false },
            { label: 'SSO & SAML', included: false },
        ],
    },
    {
        name: 'Pro',
        blurb: 'For growing teams that need more power and control.',
        monthly: 29,
        annual: 24,
        cta: 'Start free trial',
        highlighted: true,
        features: [
            { label: 'Unlimited projects', included: true },
            { label: 'Up to 20 team members', included: true },
            { label: 'Priority email support', included: true },
            { label: 'Advanced analytics', included: true },
            { label: 'Custom domains', included: true },
            { label: 'SSO & SAML', included: false },
        ],
    },
    {
        name: 'Enterprise',
        blurb: 'Advanced security and support for large organizations.',
        monthly: 99,
        annual: 82,
        cta: 'Contact sales',
        features: [
            { label: 'Unlimited projects', included: true },
            { label: 'Unlimited team members', included: true },
            { label: 'Dedicated support manager', included: true },
            { label: 'Advanced analytics', included: true },
            { label: 'Custom domains', included: true },
            { label: 'SSO & SAML', included: true },
        ],
    },
];

export default function PricingPage() {
    const [annual, setAnnual] = React.useState(false);

    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · PRICING</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Pricing</h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Simple, transparent plans that scale with your team.
                </p>
            </div>

            {/* Billing toggle */}
            <div className="mb-8 flex items-center justify-center gap-2">
                <div className="inline-flex items-center rounded-full border border-border bg-muted p-1">
                    <button
                        type="button"
                        onClick={() => setAnnual(false)}
                        className={cn(
                            'rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                            !annual
                                ? 'bg-card text-foreground shadow-[var(--shadow-sm)]'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        Monthly
                    </button>
                    <button
                        type="button"
                        onClick={() => setAnnual(true)}
                        className={cn(
                            'flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                            annual
                                ? 'bg-card text-foreground shadow-[var(--shadow-sm)]'
                                : 'text-muted-foreground hover:text-foreground'
                        )}
                    >
                        Annual
                        <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-success">
                            2 months free
                        </span>
                    </button>
                </div>
            </div>

            {/* Plan cards */}
            <div className="grid gap-6 md:grid-cols-3">
                {plans.map((plan) => {
                    const price = annual ? plan.annual : plan.monthly;
                    return (
                        <Card
                            key={plan.name}
                            className={cn(
                                'relative gap-0 overflow-hidden py-0',
                                plan.highlighted && 'border-primary shadow-[var(--shadow-lift)]'
                            )}
                        >
                            {plan.highlighted && (
                                <div className="absolute right-4 top-4">
                                    <Badge>Most popular</Badge>
                                </div>
                            )}
                            <CardHeader
                                className={cn(
                                    'flex flex-col gap-2 border-b border-border p-6',
                                    plan.highlighted && 'bg-primary-soft'
                                )}
                            >
                                <h2 className="text-lg font-semibold">{plan.name}</h2>
                                <div className="flex items-baseline gap-1">
                                    <span className="text-4xl font-bold tracking-tight">${price}</span>
                                    <span className="text-sm text-muted-foreground">
                                        {price === 0 ? 'forever' : '/mo'}
                                    </span>
                                </div>
                                {annual && price > 0 && (
                                    <p className="text-xs text-muted-foreground">Billed annually</p>
                                )}
                                <p className="mt-1 text-sm text-muted-foreground">{plan.blurb}</p>
                            </CardHeader>
                            <CardContent className="flex-1 p-6">
                                <ul className="space-y-3">
                                    {plan.features.map((feature) => (
                                        <li key={feature.label} className="flex items-start gap-2 text-sm">
                                            {feature.included ? (
                                                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                                            ) : (
                                                <X className="mt-0.5 size-4 shrink-0 text-faint" />
                                            )}
                                            <span
                                                className={cn(
                                                    feature.included ? 'text-foreground' : 'text-muted-foreground'
                                                )}
                                            >
                                                {feature.label}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            </CardContent>
                            <CardFooter className="p-6 pt-0">
                                <Button
                                    variant={plan.highlighted ? 'default' : 'outline'}
                                    className="w-full"
                                >
                                    {plan.cta}
                                </Button>
                            </CardFooter>
                        </Card>
                    );
                })}
            </div>
        </div>
    );
}
