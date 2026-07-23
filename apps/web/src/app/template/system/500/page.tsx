import { ServerCrash } from 'lucide-react';

import { StatusPage } from '@/components/system/status-page';

export default function ServerErrorDemoPage() {
    return (
        <StatusPage
            code="500"
            icon={ServerCrash}
            title="Something went wrong"
            message="An unexpected error occurred on our servers. We've been notified and are working on it. Please try again in a moment."
            primaryHref="/template/dashboard"
            primaryLabel="Try again"
            secondaryHref="/template/dashboard"
            secondaryLabel="Contact support"
        />
    );
}
