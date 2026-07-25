import { Wrench } from 'lucide-react';

import { StatusPage } from '@/components/system/status-page';

export default function MaintenancePage() {
    return (
        <StatusPage
            icon={Wrench}
            title="Down for maintenance"
            message="We're performing some scheduled maintenance to make things better. We'll be back up and running shortly. Thanks for your patience."
            primaryHref="/template/dashboard"
            primaryLabel="Check status"
        />
    );
}
