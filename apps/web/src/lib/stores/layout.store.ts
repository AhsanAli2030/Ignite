/**
 * Layout Store
 * Zustand store for layout preferences
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { ThemePresetKey } from '@/config/theme-presets';
import type { FontThemeKey } from '@/config/fonts';

/** Layout mode options */
export type LayoutMode = 'vertical' | 'horizontal';

/** Sidebar state options */
export type SidebarState = 'expanded' | 'collapsed';

interface LayoutState {
  /** Current layout mode */
  layoutMode: LayoutMode;
  /** Sidebar collapsed state (for vertical layout) */
  sidebarState: SidebarState;
  /** Whether the store has hydrated from localStorage */
  hasHydrated: boolean;
  /** Settings panel open state */
  settingsPanelOpen: boolean;
  /** Whether to show the floating settings trigger */
  showSettingsTrigger: boolean;
  /** Current color theme preset */
  colorTheme: ThemePresetKey;
  /** Current font theme */
  fontTheme: FontThemeKey;
}

interface LayoutActions {
  /** Set layout mode */
  setLayoutMode: (mode: LayoutMode) => void;
  /** Toggle layout mode */
  toggleLayoutMode: () => void;
  /** Set sidebar state */
  setSidebarState: (state: SidebarState) => void;
  /** Toggle sidebar */
  toggleSidebar: () => void;
  /** Set hydration state */
  setHasHydrated: (state: boolean) => void;
  /** Set settings panel open state */
  setSettingsPanelOpen: (open: boolean) => void;
  /** Toggle settings panel */
  toggleSettingsPanel: () => void;
  /** Set show settings trigger */
  setShowSettingsTrigger: (show: boolean) => void;
  /** Set color theme preset */
  setColorTheme: (theme: ThemePresetKey) => void;
  /** Set font theme */
  setFontTheme: (font: FontThemeKey) => void;
}

type LayoutStore = LayoutState & LayoutActions;

export const useLayoutStore = create<LayoutStore>()(
  persist(
    (set, get) => ({
      layoutMode: 'vertical',
      sidebarState: 'expanded',
      hasHydrated: false,
      settingsPanelOpen: false,
      showSettingsTrigger: true,
      colorTheme: 'default',
      fontTheme: 'inter',

      setLayoutMode: (mode) => set({ layoutMode: mode }),

      toggleLayoutMode: () =>
        set({ layoutMode: get().layoutMode === 'vertical' ? 'horizontal' : 'vertical' }),

      setSidebarState: (state) => set({ sidebarState: state }),

      toggleSidebar: () =>
        set({ sidebarState: get().sidebarState === 'expanded' ? 'collapsed' : 'expanded' }),

      setHasHydrated: (state) => set({ hasHydrated: state }),

      setSettingsPanelOpen: (open) => set({ settingsPanelOpen: open }),

      toggleSettingsPanel: () => set({ settingsPanelOpen: !get().settingsPanelOpen }),

      setShowSettingsTrigger: (show) => set({ showSettingsTrigger: show }),

      setColorTheme: (theme) => set({ colorTheme: theme }),
      setFontTheme: (font) => set({ fontTheme: font }),
    }),
    {
      name: 'layout-storage',
      partialize: (state) => ({
        layoutMode: state.layoutMode,
        sidebarState: state.sidebarState,
        showSettingsTrigger: state.showSettingsTrigger,
        colorTheme: state.colorTheme,
        fontTheme: state.fontTheme,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
