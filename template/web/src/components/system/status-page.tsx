import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface StatusPageProps {
    code?: string;
    icon: LucideIcon;
    title: string;
    message: string;
    primaryHref?: string;
    primaryLabel?: string;
    secondaryHref?: string;
    secondaryLabel?: string;
}

export function StatusPage({
    code,
    icon: Icon,
    title,
    message,
    primaryHref,
    primaryLabel,
    secondaryHref,
    secondaryLabel,
}: StatusPageProps) {
    return (
        <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center gap-4">
            <div className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Icon className="size-8" />
            </div>

            {code ? (
                <p className="font-mono text-5xl font-bold tracking-tight text-foreground">{code}</p>
            ) : null}

            <h1 className="text-2xl font-semibold text-foreground">{title}</h1>

            <p className="max-w-md text-center text-muted-foreground">{message}</p>

            {(primaryHref || secondaryHref) && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                    {primaryHref ? (
                        <Button asChild>
                            <Link href={primaryHref}>{primaryLabel ?? 'Continue'}</Link>
                        </Button>
                    ) : null}
                    {secondaryHref ? (
                        <Button asChild variant="outline">
                            <Link href={secondaryHref}>{secondaryLabel ?? 'Go back'}</Link>
                        </Button>
                    ) : null}
                </div>
            )}
        </div>
    );
}
