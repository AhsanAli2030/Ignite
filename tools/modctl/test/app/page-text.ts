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

/**
 * Asset loads that failed: a web-origin answer of 400 or more (a missing `_next` chunk, image or font) or a request that
 * never finished. `CONSOLE_NOISE` drops the browser's own "Failed to load resource" line, so without this a page whose
 * script chunk 404s looks clean. API calls are left to each tester's own `response` listener; a request the page
 * cancelled itself (navigation, aborted fetch) is not a failure.
 */
export function watchAssets(p: any, web: string, api: string, add: (what: string) => void) {
  const origin = new URL(web).origin;
  p.on('response', (r: any) => {
    const u: string = r.url();
    if (u.startsWith(api) || !u.startsWith(origin) || r.status() < 400) return;
    add(`${r.request().resourceType()} ${u.slice(origin.length).split('?')[0]} → ${r.status()}`);
  });
  p.on('requestfailed', (r: any) => {
    const u: string = r.url();
    const why: string = r.failure()?.errorText ?? '';
    if (u.startsWith(api) || /ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(why)) return;
    if (!u.startsWith(origin) && r.resourceType() !== 'script' && r.resourceType() !== 'stylesheet') return;
    add(`${r.resourceType()} ${u.split('?')[0].slice(0, 160)} failed: ${why}`);
  });
}
