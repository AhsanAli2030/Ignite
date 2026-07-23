/**
 * Dashboard Page
 * Main dashboard with stats and quick actions
 */

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayoutDashboard, Users, FileText, Package, Activity, Zap } from 'lucide-react';

const stats = [
    {
        title: 'Total Users',
        value: '1,234',
        icon: Users,
        description: '+12% from last month',
        accent: {
            border: 'border-t-chart-1',
            chip: 'bg-chart-1/10 dark:bg-chart-1/15',
            icon: 'text-chart-1',
            caption: 'text-chart-1',
        },
    },
    {
        title: 'Active Sessions',
        value: '456',
        icon: LayoutDashboard,
        description: 'Currently online',
        accent: {
            border: 'border-t-chart-2',
            chip: 'bg-chart-2/10 dark:bg-chart-2/15',
            icon: 'text-chart-2',
            caption: 'text-chart-2',
        },
    },
    {
        title: 'Content Items',
        value: '789',
        icon: FileText,
        description: '+5 new today',
        accent: {
            border: 'border-t-chart-3',
            chip: 'bg-chart-3/10 dark:bg-chart-3/15',
            icon: 'text-chart-3',
            caption: 'text-chart-3',
        },
    },
    {
        title: 'Products',
        value: '56',
        icon: Package,
        description: '3 pending review',
        accent: {
            border: 'border-t-chart-4',
            chip: 'bg-chart-4/10 dark:bg-chart-4/15',
            icon: 'text-chart-4',
            caption: 'text-chart-4',
        },
    },
];

export default function DashboardPage() {
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-3xl font-bold">Dashboard</h1>
                <p className="text-muted-foreground">Welcome back! Here&apos;s an overview of your application.</p>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                {stats.map((stat) => (
                    <Card
                        key={stat.title}
                        className={`border-t-4 ${stat.accent.border} shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0`}
                    >
                        <CardHeader className="pb-2">
                            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${stat.accent.chip}`}>
                                <stat.icon className={`h-5 w-5 ${stat.accent.icon}`} />
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-1.5">
                            <div className="font-mono text-3xl font-semibold tracking-tight">{stat.value}</div>
                            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{stat.title}</p>
                            <p className={`text-xs font-medium ${stat.accent.caption}`}>{stat.description}</p>
                        </CardContent>
                    </Card>
                ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
                <Card className="shadow-sm">
                    <CardHeader>
                        <div className="flex items-center gap-2">
                            <Activity className="h-4 w-4 text-muted-foreground" />
                            <CardTitle>Recent Activity</CardTitle>
                        </div>
                        <CardDescription>Your latest actions and updates</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <p className="text-sm text-muted-foreground">No recent activity to display.</p>
                    </CardContent>
                </Card>
                <Card className="shadow-sm">
                    <CardHeader>
                        <div className="flex items-center gap-2">
                            <Zap className="h-4 w-4 text-muted-foreground" />
                            <CardTitle>Quick Actions</CardTitle>
                        </div>
                        <CardDescription>Frequently used shortcuts</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <p className="text-sm text-muted-foreground">Configure your quick actions in settings.</p>
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}
