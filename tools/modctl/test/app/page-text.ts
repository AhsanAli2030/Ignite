/**
 * What a page must never show, used by the app crawl (test/app/crawl.ts): words that mean a value went missing, and the console lines that are
 * only noise.
 */

/** Visible text that means a value went missing: [pattern, what to call it]. */
export const BAD_TEXT: [RegExp, string][] = [
  [/\bNaN\b/, 'NaN'],
  [/Invalid Date/, 'Invalid Date'],
  [/\[object Object\]/, '[object Object]'],
  [/\bundefined\b/, 'undefined'],
  // what the kit shows when the API failed: the data never came
  [/Internal server error/i, 'Internal server error'],
  [/^Something went wrong$/m, 'Something went wrong'],
];

/** Console errors that are not the page's fault (every failed fetch is also logged; dev-server chatter). */
export const CONSOLE_NOISE = /Failed to load resource|Download the React DevTools|\[HMR\]|\[Fast Refresh\]/;
