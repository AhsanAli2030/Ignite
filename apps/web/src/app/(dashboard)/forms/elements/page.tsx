'use client';

import { useState } from 'react';
import { Search } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';

const NOTIFY_OPTIONS = [
    { id: 'product', label: 'Product updates' },
    { id: 'security', label: 'Security alerts' },
    { id: 'marketing', label: 'Marketing emails' },
];

function Section({
    title,
    children,
    className,
}: {
    title: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <Card className={className}>
            <CardHeader className="pb-0">
                <CardTitle className="text-sm font-semibold">{title}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">{children}</CardContent>
        </Card>
    );
}

export default function FormElementsPage() {
    const [notify, setNotify] = useState<string[]>(['product']);
    const [plan, setPlan] = useState('starter');
    const [enabled, setEnabled] = useState(true);

    function toggleNotify(id: string, checked: boolean) {
        setNotify((prev) =>
            checked ? [...prev, id] : prev.filter((x) => x !== id),
        );
    }

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · CONTROLS
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Form elements
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Every basic control and its states, built on shadcn primitives.
                </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
                <Section title="Text input">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-name">Full name</Label>
                        <Input id="fe-name" placeholder="Ada Lovelace" />
                    </div>
                </Section>

                <Section title="Input with icon">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-search">Search</Label>
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                id="fe-search"
                                className="pl-9"
                                placeholder="Search projects…"
                            />
                        </div>
                    </div>
                </Section>

                <Section title="Textarea" className="sm:col-span-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-bio">Bio</Label>
                        <Textarea
                            id="fe-bio"
                            rows={3}
                            placeholder="A few words about yourself…"
                        />
                    </div>
                </Section>

                <Section title="Select">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-plan">Plan</Label>
                        <Select value={plan} onValueChange={setPlan}>
                            <SelectTrigger id="fe-plan" className="w-full">
                                <SelectValue placeholder="Choose a plan" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="starter">Starter</SelectItem>
                                <SelectItem value="pro">Pro</SelectItem>
                                <SelectItem value="enterprise">Enterprise</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>
                </Section>

                <Section title="Switch">
                    <div className="flex items-center justify-between">
                        <Label htmlFor="fe-switch" className="cursor-pointer">
                            Enable notifications
                        </Label>
                        <Switch
                            id="fe-switch"
                            checked={enabled}
                            onCheckedChange={setEnabled}
                        />
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Currently {enabled ? 'on' : 'off'}.
                    </p>
                </Section>

                <Section title="Checkbox group">
                    {NOTIFY_OPTIONS.map((opt) => (
                        <div key={opt.id} className="flex items-center gap-2">
                            <Checkbox
                                id={`fe-${opt.id}`}
                                checked={notify.includes(opt.id)}
                                onCheckedChange={(c) =>
                                    toggleNotify(opt.id, c === true)
                                }
                            />
                            <Label
                                htmlFor={`fe-${opt.id}`}
                                className="cursor-pointer font-normal"
                            >
                                {opt.label}
                            </Label>
                        </div>
                    ))}
                </Section>

                <Section title="Radio group">
                    <RadioGroup value={plan} onValueChange={setPlan} className="gap-3">
                        {[
                            { v: 'starter', l: 'Starter' },
                            { v: 'pro', l: 'Pro' },
                            { v: 'enterprise', l: 'Enterprise' },
                        ].map((o) => (
                            <div key={o.v} className="flex items-center gap-2">
                                <RadioGroupItem value={o.v} id={`fe-r-${o.v}`} />
                                <Label
                                    htmlFor={`fe-r-${o.v}`}
                                    className="cursor-pointer font-normal"
                                >
                                    {o.l}
                                </Label>
                            </div>
                        ))}
                    </RadioGroup>
                </Section>

                <Section title="Disabled">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-disabled">Workspace ID</Label>
                        <Input id="fe-disabled" value="ws_a1b2c3" disabled readOnly />
                        <p className="text-xs text-muted-foreground">
                            Read-only, cannot be edited.
                        </p>
                    </div>
                </Section>

                <Section title="Error state">
                    <div className="space-y-1.5">
                        <Label htmlFor="fe-error">Email</Label>
                        <Input id="fe-error" defaultValue="not-an-email" aria-invalid />
                        <p className="text-xs text-danger">
                            Please enter a valid email address.
                        </p>
                    </div>
                </Section>
            </div>
        </div>
    );
}
