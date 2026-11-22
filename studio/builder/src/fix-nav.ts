/**
 * Areas whose header row holds more links than a header does (tools/modctl/src/app/views/chrome-lint.ts: HEADER_LINKS_MAX), and the
 * repair: the same blocks as a side menu, with the phone's menu bar below md. Nothing but the arrangement changes: the brand, the
 * menu, the account control, the bell and the theme switch are the app's own.
 *
 *   bun studio/builder/src/fix-nav.ts --all            list every spec with such an area
 *   bun studio/builder/src/fix-nav.ts <app> [<app>…]   list these
 *   bun studio/builder/src/fix-nav.ts <app> --fix      convert them in specs/<app>/<app>.manifest.json (then app:gen it)
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const { planApp } = (await import(`${ROOT}/tools/modctl/src/app/pipeline.ts`)) as {
  planApp: (app: string) => { diagnostics?: { errors: { where: string; message: string }[] } };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Json = any;

const found = (n: unknown, el: string): Json[] => {
  const out: Json[] = [];
  const walk = (x: unknown) => {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if ((x as Json).el === el) out.push(x);
    Object.values(x).forEach(walk);
  };
  walk(n);
  return out;
};

/** The surface's chrome as a side menu, from the blocks its header row was made of. Null when it is not a header row of links. */
export function toSideMenu(chrome: Json): Json | null {
  const header = chrome?.header;
  if (!Array.isArray(header) || header.some((n: Json) => n.el === 'sideBar' || n.el === 'siteHeader')) return null;
  const [nav] = found(header, 'navLinks');
  if (!nav) return null;
  const [brand] = found(header, 'brand');
  const [mobile] = found(header, 'mobileNav');
  const [account] = found(header, 'accountMenu');
  const [bell] = found(header, 'bell');
  const [theme] = found(header, 'themeToggle');
  const label = typeof nav.label === 'string' ? nav.label : 'Menu';
  const list = { ...nav, variant: 'list', label, class: 'mt-6' };
  const foot = [account, bell, theme].filter(Boolean);
  const { main, ...rest } = chrome;
  return {
    ...rest,
    // the page sits beside the side menu: `main` keeps what it was, without a height of its own
    main: typeof main === 'string' ? main.split(/\s+/).filter((c) => c && !/^min-h-/.test(c)).concat('min-w-0').join(' ') : 'min-w-0',
    header: [
      {
        el: 'sideBar', variant: 'toggle', label,
        children: [
          ...(brand ? [brand] : []),
          list,
          { el: 'div', class: 'mt-auto flex items-center gap-2 border-t border-border pt-4', children: foot },
        ],
      },
      {
        el: 'div', class: 'md:hidden flex items-center justify-between gap-3 border-b border-border px-4 py-2.5',
        children: [
          // the phone's bar is narrow: a short word on the menu button, the name without its small line, controls that don't shrink
          { ...(mobile ?? { el: 'mobileNav', ...(nav.menu ? { menu: nav.menu } : { links: nav.links }), theme: true }), label: 'Menu', class: 'shrink-0' },
          ...(brand ? [{ ...brand, label: undefined, class: 'min-w-0 flex-1 justify-center' }] : [{ el: 'div', class: 'flex-1' }]),
          { el: 'div', class: 'flex shrink-0 items-center gap-1', children: [bell, account].filter(Boolean) },
        ],
      },
    ],
  };
}

function breaking(app: string): { surface: string; message: string }[] {
  try {
    const plan = planApp(app);
    return (plan.diagnostics?.errors ?? [])
      .filter((e) => /in this header row, and a header holds at most/.test(e.message))
      .map((e) => ({ surface: /\/surfaces\/([^/]+)\/chrome/.exec(e.where)?.[1] ?? '?', message: e.message }));
  } catch {
    return [];
  }
}

const args = process.argv.slice(2);
const fix = args.includes('--fix');
const apps = args.includes('--all')
  ? readdirSync(path.join(ROOT, 'specs')).sort().filter((n) => existsSync(path.join(ROOT, 'specs', n, `${n}.manifest.json`)))
  : args.filter((a) => !a.startsWith('--'));

let any = 0;
for (const app of apps) {
  const hits = breaking(app);
  if (!hits.length) continue;
  any++;
  console.log(`${app}: ${hits.map((h) => `${h.surface} (${/sees (\d+) links/.exec(h.message)?.[1]} links for ${/: (\S+) sees/.exec(h.message)?.[1]})`).join(', ')}`);
  if (!fix) continue;
  const file = path.join(ROOT, 'specs', app, `${app}.manifest.json`);
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  for (const h of hits) {
    const surface = manifest.frontend.surfaces[h.surface];
    const next = toSideMenu(surface?.chrome);
    if (next) {
      surface.chrome = next;
      console.log(`  → ${h.surface}: a side menu`);
    } else console.log(`  ! ${h.surface}: not a header row of links this tool knows; change it by hand`);
  }
  writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
}
console.log(any ? `\n${any} spec(s) ${fix ? 'changed: run app:check and app:gen on each' : 'have an area over the limit (add --fix to convert one)'}` : '\nno area is over the limit');
