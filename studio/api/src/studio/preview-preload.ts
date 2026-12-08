/**
 * Loaded into a generated app's API when a preview runs it under Bun (`bun --preload <this> --watch src/main.ts`, preview.service.ts), in place of
 * `nest start --watch`, which type-checks the whole API before it boots (20–89 s measured) and boots again only on zero type errors. Bun boots the
 * same API in 1–7 s, with the decorators and their metadata as tsc emits them (it honours the API's tsconfig), but for one thing: `AuthUser` is an
 * interface the generated controllers import as a value (`import { AuthUser, CurrentUser } from '…/current-user.decorator'`, then
 * `@CurrentUser() user: AuthUser`). tsc drops a name that is only a type; Bun keeps the import, the parameter's metadata reads an export that
 * doesn't exist, and the API stops at boot. So the import is made type-only here, as the file is loaded: the app's own files stay as written, and
 * `bun run dev` by hand is unchanged.
 *
 * Only the API's own source is read (its `src`, under the folder it was started in); everything else loads as Bun would load it.
 */

import { readFileSync } from 'node:fs';

/** `AuthUser` in a value import's braces made type-only (`{ AuthUser, CurrentUser }` → `{ type AuthUser, CurrentUser }`), in any order and over lines. */
export function typeOnlyAuthUser(src: string): string {
  if (!src.includes('AuthUser')) return src;
  return src.replace(/\bimport(\s+[\w$]+\s*,)?\s*\{([^}]*)\}(\s*from\s*['"][^'"]+['"])/g, (all, def: string | undefined, names: string, from: string) => {
    const marked = names.replace(/(^|,)(\s*)AuthUser(\s*)(?=,|$)/g, '$1$2type AuthUser$3');
    return marked === names ? all : `import${def ?? ''} {${marked}}${from}`;
  });
}

/**
 * A session cookie as a framed page can keep it. A preview in a build sandbox is framed by Studio from another site (`e2b.app`), where
 * a `SameSite=Lax` cookie is never stored: nobody could sign in to the app in the App tab, and Studio could not sign its frame in as a
 * demo person. `None; Secure; Partitioned` is kept there (and in a tab of its own, and by the checks that open it as localhost).
 */
export function framedCookie(c: string): string {
  let out = /;\s*SameSite=/i.test(c) ? c.replace(/;\s*SameSite=\w+/i, '; SameSite=None') : `${c}; SameSite=None`;
  if (!/;\s*Secure\b/i.test(out)) out += '; Secure';
  if (!/;\s*Partitioned\b/i.test(out)) out += '; Partitioned';
  return out;
}

// AUTH_COOKIE_FRAMED (set for a sandbox's preview, preview.service.ts): every cookie the API sets goes out that way
if (process.env.AUTH_COOKIE_FRAMED === '1') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const http = require('node:http') as typeof import('node:http');
  const proto = http.ServerResponse.prototype as unknown as { setHeader(name: string, value: unknown): unknown };
  const set = proto.setHeader;
  proto.setHeader = function (name: string, value: unknown) {
    if (String(name).toLowerCase() === 'set-cookie') value = Array.isArray(value) ? value.map((v) => framedCookie(String(v))) : framedCookie(String(value));
    return set.call(this, name, value);
  };
}

declare const Bun: { plugin(p: { name: string; setup(build: { onLoad(o: { filter: RegExp }, cb: (a: { path: string }) => { contents: string; loader: 'ts' }): void }): void }): void; file(p: string): { text(): Promise<string> } } | undefined;

if (typeof Bun !== 'undefined') {
  const src = `${process.cwd().replace(/\/$/, '')}/src/`;
  const esc = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  Bun.plugin({
    name: 'studio-preview-auth-user',
    setup(build) {
      // read synchronously: a file loaded by an async onLoad is an "async module" to Bun, and the API's `require()` of one (the file database's
      // adapter, loaded only for a pglite: app) stops it at boot (2026-12-01: every file-database app fell back to nest, ~90 s slower)
      build.onLoad({ filter: new RegExp(`^${esc}.*\\.ts$`) }, ({ path }) => ({ contents: typeOnlyAuthUser(readFileSync(path, 'utf8')), loader: 'ts' }));
    },
  });
}
