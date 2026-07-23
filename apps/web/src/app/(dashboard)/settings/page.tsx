/**
 * Settings Page
 * Single source of truth for appearance, layout, and account preferences.
 */

'use client';

import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { Sun, Moon, Monitor, Palette, Type, PanelLeft, PanelTop, LogOut, Check } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useLayoutStore, useAuthStore } from '@/lib/stores';
import { themePresets, themePresetKeys, fontOptions, fontOptionKeys } from '@/config';
import { cn } from '@/lib/utils';

const themeModes = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
] as const;

const layoutModes = [
  { value: 'vertical', label: 'Sidebar', icon: PanelLeft },
  { value: 'horizontal', label: 'Top navigation', icon: PanelTop },
] as const;

export default function SettingsPage() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { layoutMode, setLayoutMode, colorTheme, setColorTheme, fontTheme, setFontTheme, hasHydrated } =
    useLayoutStore();
  const { user, logout } = useAuthStore();

  // next-themes returns undefined until the client hydrates; gate on the
  // store's hydration flag so the active card highlights correctly instead
  // of flashing unselected.
  const activeTheme = hasHydrated ? theme : undefined;

  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || 'GT';
  const roleLabel = user?.roles?.includes('ADMIN') ? 'Admin' : user?.roles?.length ? 'Member' : 'Guest';

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground">Manage appearance, layout, and your account.</p>
      </div>

      {/* Appearance */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Palette className="h-4 w-4 text-muted-foreground" />
            Appearance
          </CardTitle>
          <CardDescription>Set the theme mode, accent palette, and typeface.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Theme mode */}
          <Setting label="Theme mode" hint="Applies instantly across the app.">
            <div className="grid grid-cols-3 gap-3">
              {themeModes.map((mode) => {
                const active = activeTheme === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setTheme(mode.value)}
                    aria-pressed={active}
                    className={cn(
                      'flex flex-col items-center gap-2 rounded-lg border p-4 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active
                        ? 'border-primary bg-primary/5 text-foreground'
                        : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    <mode.icon className="h-5 w-5" />
                    <span className="font-medium">{mode.label}</span>
                  </button>
                );
              })}
            </div>
          </Setting>

          {/* Color preset */}
          <Setting label="Color theme" hint="Sets the primary accent used throughout.">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {themePresetKeys.map((key) => {
                const preset = themePresets[key];
                const swatch = preset.styles.light.primary;
                const active = colorTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setColorTheme(key)}
                    aria-pressed={active}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
                    )}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/10 dark:border-white/15"
                      style={{ background: swatch.startsWith('var(') ? undefined : swatch }}
                    />
                    <span className="flex-1 truncate text-left font-medium">{preset.label}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                  </button>
                );
              })}
            </div>
          </Setting>

          {/* Font */}
          <Setting label="Typeface" hint="Changes the app's primary font." icon={Type}>
            <div className="flex flex-wrap gap-2">
              {fontOptionKeys.map((key) => {
                const active = fontTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFontTheme(key)}
                    aria-pressed={active}
                    style={{ fontFamily: fontOptions[key].fontFamily }}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'border-primary bg-primary/5 text-foreground' : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                    )}
                  >
                    {fontOptions[key].label}
                  </button>
                );
              })}
            </div>
          </Setting>
        </CardContent>
      </Card>

      {/* Layout */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <PanelLeft className="h-4 w-4 text-muted-foreground" />
            Navigation layout
          </CardTitle>
          <CardDescription>Choose where the main navigation lives.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3">
            {layoutModes.map((mode) => {
              const active = layoutMode === mode.value;
              return (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => setLayoutMode(mode.value)}
                  aria-pressed={active}
                  className={cn(
                    'flex flex-col items-center gap-3 rounded-lg border p-4 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    active ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent'
                  )}
                >
                  {mode.value === 'vertical' ? (
                    <div className="flex h-14 w-24 overflow-hidden rounded border bg-muted/40">
                      <div className="w-6 border-r bg-muted" />
                      <div className="flex-1 p-1.5">
                        <div className="h-1.5 w-3/4 rounded-full bg-muted" />
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-14 w-24 flex-col overflow-hidden rounded border bg-muted/40">
                      <div className="h-4 border-b bg-muted" />
                      <div className="flex-1 p-1.5">
                        <div className="h-1.5 w-3/4 rounded-full bg-muted" />
                      </div>
                    </div>
                  )}
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <mode.icon className="h-3.5 w-3.5" />
                    {mode.label}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Account */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Account</CardTitle>
          <CardDescription>You&apos;re signed in to this workspace.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate font-medium">{user?.fullName || 'Guest'}</p>
                <Badge variant="secondary" className="text-[10px]">
                  {roleLabel}
                </Badge>
              </div>
              <p className="truncate text-sm text-muted-foreground">{user?.email || '—'}</p>
            </div>
            <Button variant="outline" onClick={handleLogout} className="gap-2">
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Setting({
  label,
  hint,
  icon: Icon,
  children,
}: {
  label: string;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2.5">
      <div>
        <p className="flex items-center gap-1.5 text-sm font-medium">
          {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}
          {label}
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
