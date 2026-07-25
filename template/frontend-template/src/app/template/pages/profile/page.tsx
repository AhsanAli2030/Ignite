'use client';

import { CalendarDays, Mail, MapPin, Phone } from 'lucide-react';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const stats = [
    { label: 'Posts', value: '128' },
    { label: 'Followers', value: '4,204' },
    { label: 'Following', value: '312' },
];

const details = [
    { icon: Mail, label: 'Email', value: 'maya.chen@example.com' },
    { icon: Phone, label: 'Phone', value: '+1 (415) 555-0193' },
    { icon: CalendarDays, label: 'Joined', value: 'March 2023' },
];

const activity = [
    { action: 'Published a new post', target: 'Designing resilient systems', time: '2h ago' },
    { action: 'Commented on', target: 'Weekly design review', time: '5h ago' },
    { action: 'Updated profile picture', target: '', time: 'Yesterday' },
    { action: 'Joined the team', target: 'Platform Engineering', time: '3 days ago' },
];

const settings = [
    { id: 'email-notifications', label: 'Email notifications', description: 'Receive updates about your account activity.', defaultChecked: true },
    { id: 'weekly-digest', label: 'Weekly digest', description: 'A summary of your activity every Monday.', defaultChecked: false },
    { id: 'mentions', label: 'Mention alerts', description: 'Notify me when someone mentions me.', defaultChecked: true },
];

export default function ProfilePage() {
    return (
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            <div className="mb-6">
                <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">PAGES · PROFILE</p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Profile</h1>
                <p className="mt-1 text-sm text-muted-foreground">User profile with overview, activity, and settings tabs.</p>
            </div>

            <Card className="overflow-hidden py-0">
                <div className="h-24 bg-primary-soft" />
                <CardContent className="px-6 pb-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                            <Avatar className="-mt-12 size-24 border-4 border-card shadow-[var(--shadow-sm)]">
                                <AvatarFallback className="bg-primary text-xl font-semibold text-primary-foreground">MC</AvatarFallback>
                            </Avatar>
                            <div className="pb-1">
                                <h2 className="text-xl font-semibold tracking-tight">Maya Chen</h2>
                                <p className="text-sm text-muted-foreground">Principal Product Designer</p>
                                <p className="mt-1 flex items-center gap-1 text-sm text-faint">
                                    <MapPin className="size-3.5" />
                                    San Francisco, CA
                                </p>
                            </div>
                        </div>
                        <Button className="shrink-0">Edit profile</Button>
                    </div>

                    <div className="mt-6 grid grid-cols-3 gap-3">
                        {stats.map((stat) => (
                            <div key={stat.label} className="rounded-lg bg-muted px-4 py-3 text-center">
                                <p className="text-lg font-semibold tracking-tight">{stat.value}</p>
                                <p className="text-xs text-muted-foreground">{stat.label}</p>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>

            <Tabs defaultValue="overview" className="mt-6 gap-4">
                <TabsList>
                    <TabsTrigger value="overview">Overview</TabsTrigger>
                    <TabsTrigger value="activity">Activity</TabsTrigger>
                    <TabsTrigger value="settings">Settings</TabsTrigger>
                </TabsList>

                <TabsContent value="overview" className="grid gap-4 md:grid-cols-2">
                    <Card>
                        <CardHeader>
                            <CardTitle>About</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-sm leading-relaxed text-muted-foreground">
                                Product designer focused on complex, data-heavy interfaces. I lead the design systems
                                practice and care about accessibility, motion, and shipping fast without losing craft.
                            </p>
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle>Details</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {details.map((detail, index) => (
                                <div key={detail.label}>
                                    <div className="flex items-center justify-between gap-4 text-sm">
                                        <span className="flex items-center gap-2 text-muted-foreground">
                                            <detail.icon className="size-4 text-faint" />
                                            {detail.label}
                                        </span>
                                        <span className="font-medium">{detail.value}</span>
                                    </div>
                                    {index < details.length - 1 && <Separator className="mt-3" />}
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="activity">
                    <Card>
                        <CardHeader>
                            <CardTitle>Recent activity</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {activity.map((item, index) => (
                                <div key={index} className="flex items-start gap-3">
                                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                                    <div className="flex-1">
                                        <p className="text-sm">
                                            {item.action}
                                            {item.target && <span className="font-medium"> {item.target}</span>}
                                        </p>
                                        <p className="text-xs text-faint">{item.time}</p>
                                    </div>
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="settings">
                    <Card>
                        <CardHeader>
                            <CardTitle>Notification settings</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {settings.map((setting) => (
                                <div key={setting.id} className="flex items-center justify-between gap-4">
                                    <div className="space-y-0.5">
                                        <Label htmlFor={setting.id} className="text-sm font-medium">
                                            {setting.label}
                                        </Label>
                                        <p className="text-xs text-muted-foreground">{setting.description}</p>
                                    </div>
                                    <Switch id={setting.id} defaultChecked={setting.defaultChecked} />
                                </div>
                            ))}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
