/**
 * Suppress a single known-benign React 19 dev warning from next-themes.
 *
 * next-themes (0.4.6, the latest) injects an inline <script> via
 * dangerouslySetInnerHTML so the correct light/dark class is set before first
 * paint (avoiding a flash of the wrong theme). React 19 logs a console.error
 * for ANY <script> rendered inside a component tree:
 *
 *   "Encountered a script tag while rendering React component. Scripts inside
 *    React components are never executed when rendering on the client…"
 *
 * The warning is harmless here: the script runs during SSR (which is the only
 * time it needs to) and the theme works correctly. But React's dev overlay
 * counts it as an issue on every page. This filters out ONLY that exact
 * message; every other console.error passes through untouched.
 *
 * Scope: development only (React strips this warning from production builds,
 * so there is nothing to suppress there). Remove this file once next-themes
 * ships a React 19-compatible script injection and the warning stops.
 */

const SIGNATURE = 'Encountered a script tag while rendering React component';

declare global {
  var __ndThemeWarningPatched: boolean | undefined;
}

if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'production' && !globalThis.__ndThemeWarningPatched) {
  globalThis.__ndThemeWarningPatched = true;

  const original = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].includes(SIGNATURE)) {
      return;
    }
    original(...args);
  };
}

export {};
