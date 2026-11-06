import { test as base, expect, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export { expect };

const API_ORIGIN = 'http://127.0.0.1:3299'; // NEXT_PUBLIC_API_URL in playwright.config.ts: nothing listens there
const OUT = path.join(import.meta.dirname, 'out');
const SCREENS = path.join(import.meta.dirname, '..', '..', 'design', 'screens');

/** The shape lib/stores/auth.store.ts persists (zustand persist: partialize + version 0). */
const AUTH_STORAGE = {
  state: {
    user: { id: 'e2e-admin', email: 'admin@codecraft.dev', firstName: 'Admin', lastName: 'User', fullName: 'Admin User', roles: ['ADMIN'] },
    isAuthenticated: true,
  },
  version: 0,
};

export type ArtifactOptions = {
  theme?: 'dark' | 'light';
  /** Simple or Technical, as the artifact's top bar toggle. */
  view?: 'simple' | 'technical';
  /** Screen state some artifacts read from the URL hash, e.g. 'ready' for interview-v2.html#ready. */
  hash?: string;
  /** Screen state some artifacts read from the query, e.g. 'at=0' for building.html?at=0 (a frozen moment of the build). */
  query?: string;
  /** File name under out/ (without .artifact.png) when one screen is shot more than once; defaults to the screen's name. */
  as?: string;
  /** Done on the screen before the shot (open a menu, scroll to a part). */
  act?: (screen: Page) => Promise<void>;
};

export const test = base.extend<{
  /** false: no persisted user, for the sign-in screen. */
  signedIn: boolean;
  artifact: (name: string, options?: ArtifactOptions) => Promise<string>;
}>({
  signedIn: [true, { option: true }],

  page: async ({ page, signedIn }, provide) => {
    if (signedIn) await page.addInitScript((value) => localStorage.setItem('auth-storage', value), JSON.stringify(AUTH_STORAGE));
    await provide(page);
  },

  // Renders studio/design/screens/<name>.html at the page's viewport and writes out/<as ?? name>.artifact.png.
  artifact: async ({ browser, page }, provide) => {
    await provide(async (name, { theme = 'dark', view = 'simple', hash = '', query = '', as = name, act } = {}) => {
      const context = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
      try {
        const shell = await context.newPage();
        // design/screens/shell.js reads these two keys on load.
        await shell.addInitScript(([t, v]) => {
          localStorage.setItem('studio-screens-theme', t);
          localStorage.setItem('studio-screens-view', v);
        }, [theme, view]);
        await shell.goto(pathToFileURL(path.join(SCREENS, `${name}.html`)).href + (query ? `?${query}` : '') + (hash ? `#${hash}` : ''));
        await shell.evaluate(() => document.fonts.ready);
        if (act) await act(shell);
        mkdirSync(OUT, { recursive: true });
        const file = path.join(OUT, `${as}.artifact.png`);
        await shell.screenshot({ path: file });
        return file;
      } finally {
        await context.close();
      }
    });
  },
});

/**
 * Console errors and uncaught exceptions of the page from now on. The harness's API is unreachable on purpose
 * (playwright.config.ts) and Chromium reports every refused connection to it as a console error
 * ("Failed to load resource: net::ERR_CONNECTION_REFUSED"), so failed loads of that origin are not counted.
 */
export function consoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && !m.location().url.startsWith(API_ORIGIN) && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Writes out/<name>.png of the page as it is. */
export async function shot(page: Page, name: string): Promise<string> {
  mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}
