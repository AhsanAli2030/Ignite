'use client';

import { useState } from 'react';
import { Check } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const STEPS = ['Account', 'Profile', 'Review'] as const;

type FormValues = {
    email: string;
    password: string;
    name: string;
    company: string;
    role: string;
};

const ROLE_LABELS: Record<string, string> = {
    engineer: 'Engineer',
    designer: 'Designer',
    manager: 'Manager',
    founder: 'Founder',
};

export default function FormWizardPage() {
    const [step, setStep] = useState(0);
    const [values, setValues] = useState<FormValues>({
        email: '',
        password: '',
        name: '',
        company: '',
        role: '',
    });

    const set = (key: keyof FormValues) => (v: string) =>
        setValues((prev) => ({ ...prev, [key]: v }));

    const progress = ((step + 1) / STEPS.length) * 100;
    const isLast = step === STEPS.length - 1;

    return (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">
                    FORMS · WIZARD
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                    Multi-step form
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Guide users through a task one focused step at a time.
                </p>
            </div>

            <Card>
                <CardContent className="pt-6">
                    {/* Stepper */}
                    <div className="mb-6">
                        <div className="flex items-center">
                            {STEPS.map((label, i) => {
                                const state =
                                    i < step ? 'complete' : i === step ? 'current' : 'upcoming';
                                return (
                                    <div
                                        key={label}
                                        className={cn(
                                            'flex items-center',
                                            i < STEPS.length - 1 && 'flex-1',
                                        )}
                                    >
                                        <div className="flex flex-col items-center gap-2">
                                            <div
                                                className={cn(
                                                    'flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold transition-colors',
                                                    state === 'current' &&
                                                        'bg-primary text-primary-foreground',
                                                    state === 'complete' && 'bg-success text-white',
                                                    state === 'upcoming' &&
                                                        'bg-muted text-muted-foreground',
                                                )}
                                            >
                                                {state === 'complete' ? (
                                                    <Check className="h-4 w-4" />
                                                ) : (
                                                    i + 1
                                                )}
                                            </div>
                                            <span
                                                className={cn(
                                                    'text-xs font-medium',
                                                    state === 'upcoming'
                                                        ? 'text-muted-foreground'
                                                        : 'text-foreground',
                                                )}
                                            >
                                                {label}
                                            </span>
                                        </div>
                                        {i < STEPS.length - 1 && (
                                            <div
                                                className={cn(
                                                    'mx-2 mb-6 h-0.5 flex-1 rounded-full transition-colors',
                                                    i < step ? 'bg-success' : 'bg-border',
                                                )}
                                            />
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                        <Progress value={progress} className="mt-4" />
                    </div>

                    {/* Step body */}
                    {step === 0 && (
                        <div className="grid gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="email">Email</Label>
                                <Input
                                    id="email"
                                    type="email"
                                    placeholder="you@example.com"
                                    value={values.email}
                                    onChange={(e) => set('email')(e.target.value)}
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="password">Password</Label>
                                <Input
                                    id="password"
                                    type="password"
                                    placeholder="••••••••"
                                    value={values.password}
                                    onChange={(e) => set('password')(e.target.value)}
                                />
                            </div>
                        </div>
                    )}

                    {step === 1 && (
                        <div className="grid gap-4">
                            <div className="grid gap-2">
                                <Label htmlFor="name">Full name</Label>
                                <Input
                                    id="name"
                                    placeholder="Ada Lovelace"
                                    value={values.name}
                                    onChange={(e) => set('name')(e.target.value)}
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label htmlFor="company">Company</Label>
                                <Input
                                    id="company"
                                    placeholder="Acme Inc."
                                    value={values.company}
                                    onChange={(e) => set('company')(e.target.value)}
                                />
                            </div>
                            <div className="grid gap-2">
                                <Label>Role</Label>
                                <Select value={values.role} onValueChange={set('role')}>
                                    <SelectTrigger>
                                        <SelectValue placeholder="Select a role" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {Object.entries(ROLE_LABELS).map(([value, label]) => (
                                            <SelectItem key={value} value={value}>
                                                {label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                    )}

                    {step === 2 && (
                        <div className="rounded-lg border border-border bg-muted/40 p-4">
                            <h3 className="mb-3 text-sm font-semibold">Review your details</h3>
                            <dl className="grid gap-3 sm:grid-cols-2">
                                {[
                                    ['Email', values.email],
                                    ['Password', values.password ? '••••••••' : ''],
                                    ['Full name', values.name],
                                    ['Company', values.company],
                                    ['Role', values.role ? ROLE_LABELS[values.role] : ''],
                                ].map(([label, value]) => (
                                    <div key={label as string}>
                                        <dt className="text-xs font-medium uppercase tracking-wide text-faint">
                                            {label}
                                        </dt>
                                        <dd className="mt-0.5 text-sm text-foreground">
                                            {value || (
                                                <span className="text-muted-foreground">
                                                    Not provided
                                                </span>
                                            )}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    )}
                </CardContent>

                <CardFooter className="justify-between border-t border-border pt-6">
                    <Button
                        variant="outline"
                        disabled={step === 0}
                        onClick={() => setStep((s) => Math.max(0, s - 1))}
                    >
                        Back
                    </Button>
                    <Button
                        onClick={() =>
                            isLast ? undefined : setStep((s) => Math.min(STEPS.length - 1, s + 1))
                        }
                    >
                        {isLast ? 'Finish' : 'Next'}
                    </Button>
                </CardFooter>
            </Card>
        </div>
    );
}
