import { MapPinOff } from 'lucide-react';

import { StatusPage } from '@/components/system/status-page';

export default function NotFoundDemoPage() {
    return (
        <StatusPage
            code="404"
            icon={MapPinOff}
            title="Page not found"
            message="The page you are looking for doesn't exist or may have been moved. Check the URL or head back to your dashboard."
            primaryHref="/template/dashboard"
            primaryLabel="Back to dashboard"
            secondaryHref="/template/dashboard"
            secondaryLabel="Go back"
        />
    );
}
