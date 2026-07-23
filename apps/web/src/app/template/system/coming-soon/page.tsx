import { Rocket } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function ComingSoonPage() {
    return (
        <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center gap-4">
            <div className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Rocket className="size-8" />
            </div>

            <h1 className="text-2xl font-semibold text-foreground">Coming soon</h1>

            <p className="max-w-md text-center text-muted-foreground">
                We're putting the finishing touches on this feature. Leave your email and we'll let
                you know the moment it goes live.
            </p>

            <div className="mt-2 flex w-full max-w-sm flex-col gap-2 sm:flex-row">
                <Input type="email" placeholder="you@example.com" aria-label="Email address" />
                <Button type="button">Notify me</Button>
            </div>
        </div>
    );
}
