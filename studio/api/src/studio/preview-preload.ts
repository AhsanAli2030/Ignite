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

/** `AuthUser` in a value import's braces made type-only (`{ AuthUser, CurrentUser }` → `{ type AuthUser, CurrentUser }`), in any order and over lines. */
export function typeOnlyAuthUser(src: string): string {
  if (!src.includes('AuthUser')) return src;
  return src.replace(/\bimport(\s+[\w$]+\s*,)?\s*\{([^}]*)\}(\s*from\s*['"][^'"]+['"])/g, (all, def: string | undefined, names: string, from: string) => {
    const marked = names.replace(/(^|,)(\s*)AuthUser(\s*)(?=,|$)/g, '$1$2type AuthUser$3');
    return marked === names ? all : `import${def ?? ''} {${marked}}${from}`;
  });
}

declare const Bun: { plugin(p: { name: string; setup(build: { onLoad(o: { filter: RegExp }, cb: (a: { path: string }) => Promise<{ contents: string; loader: 'ts' }>): void }): void }): void; file(p: string): { text(): Promise<string> } } | undefined;

if (typeof Bun !== 'undefined') {
  const src = `${process.cwd().replace(/\/$/, '')}/src/`;
  const esc = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  Bun.plugin({
    name: 'studio-preview-auth-user',
    setup(build) {
      build.onLoad({ filter: new RegExp(`^${esc}.*\\.ts$`) }, async ({ path }) => ({ contents: typeOnlyAuthUser(await Bun!.file(path).text()), loader: 'ts' }));
    },
  });
}
