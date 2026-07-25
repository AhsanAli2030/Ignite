import { ShieldOff } from 'lucide-react';

import { StatusPage } from '@/components/system/status-page';

export default function ForbiddenDemoPage() {
    return (
        <StatusPage
            code="403"
            icon={ShieldOff}
            title="Access denied"
            message="You don't have permission to view this page. If you believe this is a mistake, contact your administrator."
            primaryHref="/template/dashboard"
            primaryLabel="Back to dashboard"
        />
    );
}
