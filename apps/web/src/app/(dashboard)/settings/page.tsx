/**
 * Settings Page
 * User preferences and application settings
 */

'use client';

import { Settings, Monitor, Layout, Palette, Bell, Shield } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { useLayoutStore, useAuthStore } from '@/lib/stores';
import { useTheme } from 'next-themes';

export default function SettingsPage() {
  const { layoutMode, setLayoutMode, showSettingsTrigger, setShowSettingsTrigger } = useLayoutStore();
  const { theme, setTheme } = useTheme();
  const { user } = useAuthStore();

  return (
    <div className="container max-w-4xl space-y-8 p-6">
      {/* Header */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Settings className="h-6 w-6" />
          <h1 className="text-2xl font-bold">Settings</h1>
        </div>
        <p className="text-muted-foreground">Manage your preferences and application settings.</p>
      </div>

      <Separator />

      {/* Appearance Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Palette className="h-5 w-5" />
            Appearance
          </CardTitle>
          <CardDescription>Customize how the application looks and feels.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Theme */}
          <div className="space-y-3">
            <Label className="text-base">Theme</Label>
            <RadioGroup value={theme} onValueChange={setTheme} className="grid grid-cols-3 gap-4">
              <Label
                htmlFor="light"
                className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-4 hover:bg-accent [&:has([data-state=checked])]:border-primary"
              >
                <RadioGroupItem value="light" id="light" className="sr-only" />
                <Monitor className="h-6 w-6" />
                <span className="text-sm font-medium">Light</span>
              </Label>
              <Label
                htmlFor="dark"
                className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-4 hover:bg-accent [&:has([data-state=checked])]:border-primary"
              >
                <RadioGroupItem value="dark" id="dark" className="sr-only" />
                <Monitor className="h-6 w-6" />
                <span className="text-sm font-medium">Dark</span>
              </Label>
              <Label
                htmlFor="system"
                className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border p-4 hover:bg-accent [&:has([data-state=checked])]:border-primary"
              >
                <RadioGroupItem value="system" id="system" className="sr-only" />
                <Monitor className="h-6 w-6" />
                <span className="text-sm font-medium">System</span>
              </Label>
            </RadioGroup>
          </div>

          <Separator />

          {/* Layout Mode */}
          <div className="space-y-3">
            <Label className="text-base">Navigation Layout</Label>
            <RadioGroup
              value={layoutMode}
              onValueChange={(value) => setLayoutMode(value as 'vertical' | 'horizontal')}
              className="grid grid-cols-2 gap-4"
            >
              <Label
                htmlFor="vertical"
                className="flex cursor-pointer flex-col items-center gap-3 rounded-lg border p-4 hover:bg-accent [&:has([data-state=checked])]:border-primary"
              >
                <RadioGroupItem value="vertical" id="vertical" className="sr-only" />
                <div className="flex h-16 w-24 rounded border bg-muted/50">
                  <div className="w-6 border-r bg-muted" />
                  <div className="flex-1" />
                </div>
                <span className="text-sm font-medium">Sidebar</span>
              </Label>
              <Label
                htmlFor="horizontal"
                className="flex cursor-pointer flex-col items-center gap-3 rounded-lg border p-4 hover:bg-accent [&:has([data-state=checked])]:border-primary"
              >
                <RadioGroupItem value="horizontal" id="horizontal" className="sr-only" />
                <div className="flex h-16 w-24 flex-col rounded border bg-muted/50">
                  <div className="h-4 border-b bg-muted" />
                  <div className="flex-1" />
                </div>
                <span className="text-sm font-medium">Top Navigation</span>
              </Label>
            </RadioGroup>
          </div>

          <Separator />

          {/* Interface Settings */}
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Floating Settings Button</Label>
              <p className="text-sm text-muted-foreground">
                Show a floating button to quickly access settings from any page.
              </p>
            </div>
            <Switch checked={showSettingsTrigger} onCheckedChange={setShowSettingsTrigger} />
          </div>
        </CardContent>
      </Card>

      {/* Notifications Section */}
      {/* <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5" />
            Notifications
          </CardTitle>
          <CardDescription>Configure how you receive notifications.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Email Notifications</Label>
              <p className="text-sm text-muted-foreground">Receive email updates about your account.</p>
            </div>
            <Switch defaultChecked />
          </div>
          <Separator />
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label className="text-base">Push Notifications</Label>
              <p className="text-sm text-muted-foreground">Receive push notifications in your browser.</p>
            </div>
            <Switch />
          </div>
        </CardContent>
      </Card> */}

      {/* Account Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5" />
            Account
          </CardTitle>
          <CardDescription>Manage your account information and security.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted">
              <span className="text-xl font-medium">
                {user?.firstName?.[0]}
                {user?.lastName?.[0]}
              </span>
            </div>
            <div>
              <p className="font-medium">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="text-sm text-muted-foreground">{user?.email}</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
