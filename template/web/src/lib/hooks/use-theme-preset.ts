/**
 * Theme Preset Hook
 * Applies CSS variables based on selected theme preset, font, and light/dark mode
 */

'use client';

import { useEffect } from 'react';
import { useTheme } from 'next-themes';
import { useLayoutStore } from '@/lib/stores';
import { themePresets, type ThemeStyles, type ThemePresetKey } from '@/config/theme-presets';
import { getFontFamily, type FontThemeKey } from '@/config/fonts';

/**
 * Apply theme color styles to document root
 * Uses hex colors directly - browsers accept hex format alongside oklch
 */
function applyColorStyles(styles: ThemeStyles): void {
  const root = document.documentElement;

  const colorVars = [
    'background',
    'foreground',
    'card',
    'card-foreground',
    'popover',
    'popover-foreground',
    'primary',
    'primary-foreground',
    'secondary',
    'secondary-foreground',
    'muted',
    'muted-foreground',
    'accent',
    'accent-foreground',
    'destructive',
    'destructive-foreground',
    'border',
    'input',
    'ring',
    'chart-1',
    'chart-2',
    'chart-3',
    'chart-4',
    'chart-5',
    'sidebar',
    'sidebar-foreground',
    'sidebar-primary',
    'sidebar-primary-foreground',
    'sidebar-accent',
    'sidebar-accent-foreground',
    'sidebar-border',
    'sidebar-ring',
  ] as const;

  for (const varName of colorVars) {
    const value = styles[varName];
    if (value) {
      root.style.setProperty(`--${varName}`, value);
    }
  }

  // Radius
  if (styles.radius) {
    root.style.setProperty('--radius', styles.radius);
  }
}

/**
 * Clear all custom color styles from document root
 */
function clearColorStyles(): void {
  const root = document.documentElement;

  const colorVars = [
    'background',
    'foreground',
    'card',
    'card-foreground',
    'popover',
    'popover-foreground',
    'primary',
    'primary-foreground',
    'secondary',
    'secondary-foreground',
    'muted',
    'muted-foreground',
    'accent',
    'accent-foreground',
    'destructive',
    'destructive-foreground',
    'border',
    'input',
    'ring',
    'chart-1',
    'chart-2',
    'chart-3',
    'chart-4',
    'chart-5',
    'sidebar',
    'sidebar-foreground',
    'sidebar-primary',
    'sidebar-primary-foreground',
    'sidebar-accent',
    'sidebar-accent-foreground',
    'sidebar-border',
    'sidebar-ring',
    'radius',
  ];

  for (const varName of colorVars) {
    root.style.removeProperty(`--${varName}`);
  }
}

/**
 * Apply font to body element directly.
 * This bypasses Tailwind's @theme inline which sets --font-sans at build time.
 */
function applyFont(fontKey: FontThemeKey): void {
  const root = document.documentElement;
  const body = document.body;

  if (fontKey === 'design-system') {
    const fontFamily = 'var(--font-primary), var(--font-geist-sans)';
    root.style.setProperty('--font-geist-sans', 'var(--font-primary)');
    root.style.setProperty('--font-sans', 'var(--font-primary), var(--font-geist-sans)');
    body.style.fontFamily = fontFamily;
    return;
  }

  const fontFamily = getFontFamily(fontKey);
  root.style.setProperty('--font-geist-sans', fontFamily);
  root.style.setProperty('--font-sans', fontFamily);
  body.style.fontFamily = fontFamily;
}

/**
 * Hook that applies theme preset CSS variables
 * Call this once in your app layout via ThemePresetProvider
 */
export function useThemePreset(): void {
  const { colorTheme, fontTheme } = useLayoutStore();
  const { resolvedTheme } = useTheme();

  // Apply font changes - directly to body element
  useEffect(() => {
    applyFont(fontTheme as FontThemeKey);
  }, [fontTheme]);

  // Apply color theme changes
  useEffect(() => {
    if (!resolvedTheme) return;

    // Default and design-system themes - clear custom styles
    // so that CSS file variables (globals.css / globals.design-system.css) take effect
    if (colorTheme === 'default' || colorTheme === 'design-system') {
      clearColorStyles();
      return;
    }

    const preset = themePresets[colorTheme as ThemePresetKey];
    if (!preset) return;

    const mode = resolvedTheme === 'dark' ? 'dark' : 'light';
    const styles = preset.styles[mode];

    applyColorStyles(styles);
  }, [colorTheme, resolvedTheme]);
}
