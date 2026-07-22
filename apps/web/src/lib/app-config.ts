/**
 * Application Configuration
 * PLACEHOLDER - This file will be overwritten during generation
 * with values from frontend-manifest
 */

/**
 * Application metadata
 */
export const appConfig = {
  /** Application name */
  name: 'CodeCraft',

  /** Application version */
  version: '1.0.0',

  /** Application description */
  description:
    'A premium starter kit for building modern, scalable web applications with a focus on developer experience and performance.',

  /** SEO metadata */
  metadata: {
    title: 'CodeCraft',
    description:
      'A premium starter kit for building modern, scalable web applications with a focus on developer experience and performance.',
  },

  /** Theme settings */
  theme: {
    preset: 'default',
    font: 'inter',
  },

  /** Layout capabilities used by shared UI */
  capabilities: {
    hasDashboardLayout: true,
    hasPublicLayout: true,
    hasAuthLayout: true,
  },
} as const;

/** Type for app config */
export type AppConfig = typeof appConfig;
