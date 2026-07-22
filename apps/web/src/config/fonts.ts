/**
 * Font Configuration
 * Centralized font options for the theme selector
 * Font instances are defined in layout.tsx using next/font/google
 */

export interface FontConfig {
  /** Display label */
  label: string;
  /** CSS variable name (set by next/font in layout.tsx) */
  variable: string;
  /** CSS font-family value for runtime application */
  fontFamily: string;
}

/**
 * Available font options
 * The variable names must match those defined in layout.tsx
 */
export const fontOptions: Record<string, FontConfig> = {
  'modern-sans': {
    label: 'Modern Sans',
    variable: '--font-modern-sans',
    fontFamily: 'Manrope, Inter, "Avenir Next", "Helvetica Neue", Arial, sans-serif',
  },
  'serif-display': {
    label: 'Serif Display',
    variable: '--font-serif-display',
    fontFamily: '"Iowan Old Style", "Palatino Linotype", "Book Antiqua", Georgia, serif',
  },
  inter: {
    label: 'Inter',
    variable: '--font-inter',
    fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
  },
  manrope: {
    label: 'Manrope',
    variable: '--font-manrope',
    fontFamily: 'Manrope, Inter, "Helvetica Neue", Arial, sans-serif',
  },
  'plus-jakarta': {
    label: 'Plus Jakarta',
    variable: '--font-plus-jakarta',
    fontFamily: '"Plus Jakarta Sans", Inter, "Helvetica Neue", Arial, sans-serif',
  },
  roboto: {
    label: 'Roboto',
    variable: '--font-roboto',
    fontFamily: 'Roboto, "Helvetica Neue", Arial, sans-serif',
  },
  geist: {
    label: 'Geist',
    variable: '--font-geist-sans',
    fontFamily: 'Inter, "Helvetica Neue", Arial, sans-serif',
  },
  system: {
    label: 'System',
    variable: '--font-system',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  'design-system': {
    label: 'Design System',
    variable: '--font-primary',
    fontFamily: 'var(--font-primary), var(--font-geist-sans)',
  },
};

export type FontThemeKey = keyof typeof fontOptions;

/** Get all font option keys */
export const fontOptionKeys = Object.keys(fontOptions) as FontThemeKey[];

/** Get font family value for a given font key */
export function getFontFamily(fontKey: FontThemeKey): string {
  return fontOptions[fontKey]?.fontFamily || fontOptions['modern-sans'].fontFamily;
}
