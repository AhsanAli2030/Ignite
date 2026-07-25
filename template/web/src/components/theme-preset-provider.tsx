/**
 * Theme Preset Provider
 * Wrapper component that applies theme preset CSS variables
 */

'use client';

import { useThemePreset } from '@/lib/hooks/use-theme-preset';

interface ThemePresetProviderProps {
  children: React.ReactNode;
}

/**
 * Provider that applies theme preset CSS variables
 * Mount once at app root to enable theme switching
 */
export function ThemePresetProvider({ children }: ThemePresetProviderProps) {
  useThemePreset();
  return <>{children}</>;
}
