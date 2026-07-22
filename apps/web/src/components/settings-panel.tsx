/**
 * Settings Panel & Trigger
 * Floating settings panel with premium design and persistent trigger
 */

'use client';

import { Laptop, Moon, Palette, Settings2, Sun } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useLayoutStore } from '@/lib/stores';
import { themePresets, themePresetKeys, type ThemePresetKey } from '@/config';
import { fontOptions, type FontThemeKey } from '@/config/fonts';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';
import { useSyncExternalStore } from 'react';
import { appConfig } from '@/lib/app-config';

/**
 * Floating trigger button for the settings panel
 */
export function FloatingSettingsTrigger() {
  const { toggleSettingsPanel, showSettingsTrigger, settingsPanelOpen, hasHydrated } = useLayoutStore();

  if (!hasHydrated || !showSettingsTrigger) return null;

  return (
    <Button
      type="button"
      onClick={toggleSettingsPanel}
      size="icon"
      aria-label={settingsPanelOpen ? 'Close settings panel' : 'Open settings panel'}
      aria-pressed={settingsPanelOpen}
      className={cn(
        'fixed bottom-5 right-5 z-[80] h-12 w-12 rounded-full border border-border/70 bg-background/95 text-foreground shadow-[0_18px_50px_rgba(0,0,0,0.18)] backdrop-blur-sm transition-all hover:scale-105 hover:shadow-[0_22px_60px_rgba(0,0,0,0.22)] md:bottom-6 md:right-6',
        settingsPanelOpen && 'scale-95 bg-primary text-primary-foreground border-primary'
      )}
    >
      <Settings2 className={cn('h-5 w-5 transition-transform', settingsPanelOpen && 'rotate-45')} />
      <span className="sr-only">Open Settings</span>
    </Button>
  );
}

/**
 * Main Settings Panel Component
 */
export function SettingsPanel() {
  const {
    layoutMode,
    setLayoutMode,
    hasHydrated,
    settingsPanelOpen,
    setSettingsPanelOpen,
    colorTheme,
    setColorTheme,
    fontTheme,
    setFontTheme,
  } = useLayoutStore();
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => undefined,
    () => true,
    () => false
  );
  const showLayoutControls = appConfig.capabilities.hasDashboardLayout;

  if (!mounted || !hasHydrated) return null;

  return (
    <Sheet open={settingsPanelOpen} onOpenChange={setSettingsPanelOpen}>
      <SheetContent className="flex min-h-0 w-[400px] flex-col gap-0 overflow-hidden border-l border-border/70 bg-background/95 px-0 backdrop-blur-sm sm:max-w-[420px]">
        <SheetHeader className="border-b border-border/70 px-6 py-6 pb-6">
          <SheetTitle className="flex items-center gap-2 text-xl">
            <Palette className="h-5 w-5 text-primary" />
            Customize Experience
          </SheetTitle>
          <SheetDescription>
            Adjust theme, typography{showLayoutControls ? ', and layout' : ''} without leaving the page.
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          <div className="px-6 py-6 pb-10">
            {showLayoutControls ? (
              <Tabs defaultValue="appearance" className="w-full">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="appearance">Appearance</TabsTrigger>
                  <TabsTrigger value="layout">Layout</TabsTrigger>
                </TabsList>

                <TabsContent value="appearance" className="mt-6">
                  <AppearanceSettings
                    theme={theme}
                    colorTheme={colorTheme}
                    setTheme={setTheme}
                    setColorTheme={setColorTheme}
                    fontTheme={fontTheme}
                    setFontTheme={setFontTheme}
                  />
                </TabsContent>

                <TabsContent value="layout" className="mt-6">
                  <LayoutSettings
                    layoutMode={layoutMode}
                    setLayoutMode={setLayoutMode}
                  />
                </TabsContent>
              </Tabs>
            ) : (
              <AppearanceSettings
                theme={theme}
                colorTheme={colorTheme}
                setTheme={setTheme}
                setColorTheme={setColorTheme}
                fontTheme={fontTheme}
                setFontTheme={setFontTheme}
              />
            )}
          </div>
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}

// Helper Components

function AppearanceSettings({
  theme,
  colorTheme,
  setTheme,
  setColorTheme,
  fontTheme,
  setFontTheme,
}: {
  theme?: string;
  colorTheme: ThemePresetKey;
  setTheme: (theme: string) => void;
  setColorTheme: (theme: ThemePresetKey) => void;
  fontTheme: FontThemeKey;
  setFontTheme: (font: FontThemeKey) => void;
}) {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-base font-medium">Theme Mode</Label>
          <span className="mr-1 text-xs text-muted-foreground">
            {theme === 'system' ? 'System Default' : theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-3 px-2">
          <ThemeModeOption
            value="light"
            current={theme}
            onClick={() => setTheme('light')}
            icon={Sun}
            label="Light"
          />
          <ThemeModeOption
            value="dark"
            current={theme}
            onClick={() => setTheme('dark')}
            icon={Moon}
            label="Dark"
          />
          <ThemeModeOption
            value="system"
            current={theme}
            onClick={() => setTheme('system')}
            icon={Laptop}
            label="System"
          />
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-base font-medium">Color Theme</Label>
          <span className="mr-1 text-xs text-muted-foreground">
            {themePresets[colorTheme]?.label ?? 'Default'}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3 px-2">
          {themePresetKeys.map((presetKey) => (
            <ThemePreviewCard
              key={presetKey}
              presetKey={presetKey}
              isActive={colorTheme === presetKey}
              onClick={() => setColorTheme(presetKey)}
              themeMode={theme as 'light' | 'dark' | 'system'}
            />
          ))}
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-base font-medium">Typography</Label>
          <span className="mr-1 text-xs text-muted-foreground">{fontOptions[fontTheme]?.label ?? 'Inter'}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 px-2">
          {(Object.keys(fontOptions) as FontThemeKey[]).map((fontKey) => (
            <FontOption
              key={fontKey}
              fontKey={fontKey}
              current={fontTheme}
              onClick={() => setFontTheme(fontKey)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function LayoutSettings({
  layoutMode,
  setLayoutMode,
}: {
  layoutMode: string;
  setLayoutMode: (mode: 'vertical' | 'horizontal') => void;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Label className="text-base font-medium">Navigation Structure</Label>
        <div className="grid grid-cols-2 gap-4 px-2">
          <LayoutOption
            value="vertical"
            current={layoutMode}
            onClick={() => setLayoutMode('vertical')}
            label="Sidebar"
          >
            <div className="flex h-16 w-24 rounded border bg-muted/50">
              <div className="w-6 border-r bg-muted" />
              <div className="flex-1" />
            </div>
          </LayoutOption>

          <LayoutOption
            value="horizontal"
            current={layoutMode}
            onClick={() => setLayoutMode('horizontal')}
            label="Top Nav"
          >
            <div className="flex h-16 w-24 flex-col rounded border bg-muted/50">
              <div className="h-4 border-b bg-muted" />
              <div className="flex-1" />
            </div>
          </LayoutOption>
        </div>
      </div>
    </div>
  );
}

function ThemeModeOption({
  value,
  current,
  onClick,
  icon: Icon,
  label,
}: {
  value: string;
  current?: string;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  const isSelected = current === value;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border p-4 transition-all hover:bg-accent hover:text-accent-foreground',
        isSelected ? 'border-primary ring-2 ring-primary ring-offset-2' : 'border-border'
      )}
    >
      <Icon className="h-6 w-6" />
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}

/**
 * Rich Theme Preview Card
 * Renders a mini-UI using the theme's colors
 */
function ThemePreviewCard({
  presetKey,
  isActive,
  onClick,
  themeMode,
}: {
  presetKey: ThemePresetKey;
  isActive: boolean;
  onClick: () => void;
  themeMode: 'light' | 'dark' | 'system';
}) {
  const preset = themePresets[presetKey];
  const mode =
    themeMode === 'system'
      ? typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : themeMode;

  const styles = preset.styles[mode ?? 'light'];

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={cn(
        'relative flex flex-col overflow-hidden rounded-xl border transition-all hover:shadow-md',
        isActive ? 'border-primary ring-2 ring-primary ring-offset-2' : 'border-border hover:border-primary/50'
      )}
    >
      <div
        className="flex h-24 w-full flex-col gap-2 p-3 text-left"
        style={
          {
            '--background': styles.background,
            '--foreground': styles.foreground,
            '--primary': styles.primary,
            '--primary-foreground': styles['primary-foreground'],
            '--muted': styles.muted,
            '--muted-foreground': styles['muted-foreground'],
            '--card': styles.card,
            '--card-foreground': styles['card-foreground'],
            '--border': styles.border,
            '--radius': styles.radius,
            backgroundColor: 'var(--background)',
            color: 'var(--foreground)',
          } as React.CSSProperties
        }
      >
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-md bg-primary flex items-center justify-center shrink-0">
            <div className="h-3 w-3 rounded-full bg-primary-foreground" />
          </div>
          <div className="h-2 w-16 rounded-full bg-muted-foreground/20" />
        </div>
        <div className="flex gap-2 mt-auto">
          <div className="h-2 w-8 rounded-full bg-primary/20" />
          <div className="h-2 w-12 rounded-full bg-muted-foreground/20" />
        </div>
      </div>
      <div className="flex items-center justify-between border-t bg-muted/30 px-3 py-2">
        <span className="text-xs font-medium">{preset.label}</span>
        {isActive && <div className="h-2 w-2 rounded-full bg-primary" />}
      </div>
    </button>
  );
}

function FontOption({
  fontKey,
  current,
  onClick,
}: {
  fontKey: FontThemeKey;
  current: FontThemeKey;
  onClick: () => void;
}) {
  const font = fontOptions[fontKey];
  const isSelected = current === fontKey;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={cn(
        'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-all hover:bg-accent',
        isSelected ? 'border-primary ring-2 ring-primary ring-offset-2' : 'border-border'
      )}
      style={{
        fontFamily: font.fontFamily,
      }}
    >
      <span className="text-lg font-medium leading-none">Ag</span>
      <span className="text-xs text-muted-foreground" style={{ fontFamily: 'inherit' }}>
        {font.label}
      </span>
    </button>
  );
}

function LayoutOption({
  value,
  current,
  onClick,
  label,
  children,
}: {
  value: string;
  current: string;
  onClick: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const isSelected = current === value;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={cn(
        'flex cursor-pointer flex-col items-center gap-3 rounded-lg border p-4 hover:bg-accent',
        isSelected ? 'border-primary ring-2 ring-primary ring-offset-2' : 'border-border'
      )}
    >
      {children}
      <span className="text-sm font-medium">{label}</span>
    </button>
  );
}
