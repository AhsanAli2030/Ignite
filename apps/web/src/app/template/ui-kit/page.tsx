'use client';

import * as React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Info,
  Mail,
  Plus,
  Search,
  XCircle,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';

const avatarDataUri =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6366f1"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><circle cx="32" cy="26" r="12" fill="#ffffff" opacity="0.9"/><rect x="14" y="42" width="36" height="24" rx="12" fill="#ffffff" opacity="0.9"/></svg>',
  );

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function UiKitPage() {
  const [progress, setProgress] = React.useState(66);

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">DESIGN · UI KIT</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">UI kit</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The canonical reference for shadcn primitives on the reconciled token system.
        </p>
      </div>

      <div className="grid gap-6">
        {/* Buttons */}
        <Section title="Buttons" description="Variants, sizes, states, and icons.">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button>Default</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="link">Link</Button>
              <Button variant="destructive">Destructive</Button>
            </div>
            <Separator />
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm">Small</Button>
              <Button size="default">Default</Button>
              <Button size="lg">Large</Button>
              <Button size="icon" aria-label="Add">
                <Plus />
              </Button>
              <Button disabled>Disabled</Button>
              <Button variant="outline">
                <Download /> Export
              </Button>
              <Button>
                Continue <ArrowRight />
              </Button>
            </div>
          </div>
        </Section>

        {/* Badges */}
        <Section title="Badges" description="Core variants and semantic soft tones.">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Destructive</Badge>
            </div>
            <Separator />
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="border-transparent bg-success-soft text-success">Success</Badge>
              <Badge className="border-transparent bg-warning-soft text-warning">Warning</Badge>
              <Badge className="border-transparent bg-danger-soft text-danger">Danger</Badge>
              <Badge className="border-transparent bg-info-soft text-info">Info</Badge>
              <Badge className="border-transparent bg-primary-soft text-primary">Primary</Badge>
            </div>
          </div>
        </Section>

        {/* Avatars */}
        <Section title="Avatars" description="Image with fallback, initials, and sizes.">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar>
              <AvatarImage src={avatarDataUri} alt="User" />
              <AvatarFallback>AB</AvatarFallback>
            </Avatar>
            <Avatar>
              <AvatarFallback className="bg-primary-soft text-primary">DW</AvatarFallback>
            </Avatar>
            <Avatar className="size-10">
              <AvatarFallback className="bg-success-soft text-success">SR</AvatarFallback>
            </Avatar>
            <Avatar className="size-12">
              <AvatarFallback className="bg-info-soft text-info">ML</AvatarFallback>
            </Avatar>
          </div>
        </Section>

        {/* Alerts */}
        <Section title="Alerts" description="Contextual messages with icons.">
          <div className="flex flex-col gap-3">
            <Alert>
              <Info />
              <AlertTitle>Heads up</AlertTitle>
              <AlertDescription>A new dashboard layout is available in settings.</AlertDescription>
            </Alert>
            <Alert className="border-success/40 text-success [&>svg]:text-success">
              <CheckCircle2 />
              <AlertTitle>Payment received</AlertTitle>
              <AlertDescription className="text-muted-foreground">
                Your invoice #1042 has been marked as paid.
              </AlertDescription>
            </Alert>
            <Alert className="border-warning/40 text-warning [&>svg]:text-warning">
              <AlertTriangle />
              <AlertTitle>Usage nearing limit</AlertTitle>
              <AlertDescription className="text-muted-foreground">
                You have used 86% of your monthly API quota.
              </AlertDescription>
            </Alert>
            <Alert variant="destructive">
              <XCircle />
              <AlertTitle>Something went wrong</AlertTitle>
              <AlertDescription>We could not process your last request.</AlertDescription>
            </Alert>
          </div>
        </Section>

        {/* Inputs */}
        <Section title="Inputs" description="Text fields, disabled, and with icon.">
          <div className="grid max-w-md gap-3">
            <Input placeholder="Default input" />
            <Input placeholder="Disabled input" disabled />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <Input placeholder="Search..." className="pl-9" />
            </div>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
              <Input type="email" placeholder="you@company.com" className="pl-9" />
            </div>
          </div>
        </Section>

        {/* Progress */}
        <Section title="Progress" description="Determinate progress bars.">
          <div className="flex flex-col gap-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Storage used</span>
                <span className="font-mono">{progress}%</span>
              </div>
              <Progress value={progress} />
              <div className="flex gap-2 pt-1">
                <Button variant="outline" size="sm" onClick={() => setProgress((p) => Math.max(0, p - 10))}>
                  -10%
                </Button>
                <Button variant="outline" size="sm" onClick={() => setProgress((p) => Math.min(100, p + 10))}>
                  +10%
                </Button>
              </div>
            </div>
            <Progress value={32} />
            <Progress value={88} />
          </div>
        </Section>

        {/* Switches & Checkboxes */}
        <Section title="Switches & checkboxes" description="Toggle and selection controls.">
          <div className="grid gap-6 sm:grid-cols-2">
            <div className="flex flex-col gap-4">
              <label className="flex items-center justify-between gap-4">
                <span className="text-sm">Email notifications</span>
                <Switch defaultChecked />
              </label>
              <label className="flex items-center justify-between gap-4">
                <span className="text-sm">Weekly digest</span>
                <Switch />
              </label>
              <label className="flex items-center justify-between gap-4 opacity-50">
                <span className="text-sm">Beta features</span>
                <Switch disabled />
              </label>
            </div>
            <div className="flex flex-col gap-4">
              <label className="flex items-center gap-3 text-sm">
                <Checkbox defaultChecked /> Accept terms of service
              </label>
              <label className="flex items-center gap-3 text-sm">
                <Checkbox /> Subscribe to newsletter
              </label>
              <label className="flex items-center gap-3 text-sm opacity-50">
                <Checkbox disabled /> Unavailable option
              </label>
            </div>
          </div>
        </Section>

        {/* Tabs */}
        <Section title="Tabs" description="Segmented navigation between panels.">
          <Tabs defaultValue="overview" className="w-full">
            <TabsList>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="settings">Settings</TabsTrigger>
            </TabsList>
            <TabsContent value="overview" className="pt-3 text-sm text-muted-foreground">
              A high-level summary of your workspace metrics and recent trends.
            </TabsContent>
            <TabsContent value="activity" className="pt-3 text-sm text-muted-foreground">
              A chronological feed of deploys, merges, and billing events.
            </TabsContent>
            <TabsContent value="settings" className="pt-3 text-sm text-muted-foreground">
              Manage members, integrations, and workspace preferences.
            </TabsContent>
          </Tabs>
        </Section>

        {/* Tooltips */}
        <Section title="Tooltips" description="Hover the buttons to reveal contextual hints.">
          <div className="flex flex-wrap items-center gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline">Hover me</Button>
              </TooltipTrigger>
              <TooltipContent>Extra context appears here</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Download">
                  <Download />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Download report</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Badge className={cn('cursor-default border-transparent bg-info-soft text-info')}>
                  Info
                </Badge>
              </TooltipTrigger>
              <TooltipContent>Badges can carry tooltips too</TooltipContent>
            </Tooltip>
          </div>
        </Section>
      </div>
    </div>
  );
}
