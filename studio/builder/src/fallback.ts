/**
 * The last rung of "never stop": when a page still fails after its fixers and a fresh rewrite, the build puts a
 * simpler working version in its place — built from kit blocks for its kind, so it draws itself in the app's look —
 * and carries on. Each is flagged `simplified` on the Build page with a one-click "Redesign it". An area's header and
 * footer get the same treatment, composed from the chrome blocks (never siteHeader/siteFooter, which the build
 * refuses). Candidates come simplest-last: the caller checks each and keeps the first that passes; the last one (a
 * page of words) always does.
 */
import type { ScreenPage, ScreensPlan } from 'studio-shared';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
type Json = any;

const base = (p: ScreenPage) => ({ id: p.id, surface: p.surface, path: p.path, title: p.title, ...(p.roles ? { roles: p.roles } : {}) });
const param = (p: ScreenPage) => /\[([A-Za-z][A-Za-z0-9]*)\]/.exec(p.path)?.[1];

/** The record page of an entity in the same area (where a list's rows lead). */
function recordPageOf(plan: ScreensPlan, p: ScreenPage): string | undefined {
  return plan.pages.find((x) => x.surface === p.surface && x.entity === p.entity && x.kind === 'record' && x.id !== p.id)?.id;
}

/** Simpler working versions of a page, best first; the last (its title and what it is for) always passes. */
export function fallbackPages(p: ScreenPage, plan: ScreensPlan, m: Json): unknown[] {
  const out: unknown[] = [];
  const entity = p.entity && (m?.backend?.entities ?? []).some((e: { model: string }) => e.model === p.entity) ? p.entity : undefined;
  const id = param(p);
  const words = { ...base(p), content: [{ type: 'richText', markdown: `## ${p.title}\n\n${p.about}` }] };
  if (p.id === plan.auth?.signInPage) {
    out.push({
      ...base(p), layout: 'auth',
      view: [
        { el: 'h1', text: p.title },
        { el: 'form', action: { auth: 'signIn' } },
      ],
    });
  } else if (p.id === plan.auth?.registerPage) {
    out.push({ ...base(p), layout: 'auth', view: [{ el: 'h1', text: p.title }, { el: 'form', action: { auth: 'register' } }] });
    // an app with no sign-up workflow: what the page is for, and the way in
    const signIn = plan.pages.find((x) => x.id === plan.auth?.signInPage);
    if (signIn) out.push({ ...base(p), layout: 'auth', view: [{ el: 'h1', text: p.title }, { el: 'p', class: 'text-muted-foreground', text: p.about }, { el: 'a', to: signIn.id, text: signIn.title }] });
  } else if (p.kind === 'list' && entity) {
    const to = recordPageOf(plan, p);
    out.push({ ...base(p), content: [{ type: 'table', entity, search: true, ...(to ? { rowLink: { page: to } } : {}) }] });
    out.push({ ...base(p), content: [{ type: 'table', entity }] });
  } else if (p.kind === 'record' && entity && id) {
    out.push({ ...base(p), load: { r: { entity, by: { [id]: `$param.${id}` } } }, content: [{ type: 'record', record: 'r' }] });
  } else if (p.kind === 'form' && entity) {
    out.push(
      id
        ? { ...base(p), load: { r: { entity, by: { [id]: `$param.${id}` } } }, content: [{ type: 'form', entity, mode: 'edit', record: 'r' }] }
        : { ...base(p), content: [{ type: 'form', entity, mode: 'create' }] },
    );
  } else if (p.kind === 'dashboard') {
    const listed = [...new Set(plan.pages.filter((x) => x.surface === p.surface && x.entity).map((x) => x.entity!))].slice(0, 4);
    out.push({ ...base(p), content: [{ type: 'welcome', heading: p.title, text: p.about }, ...listed.map((e) => ({ type: 'kpi', entity: e, metric: 'total' }))] });
    out.push({ ...base(p), content: [{ type: 'welcome', heading: p.title, text: p.about }] });
  } else if (p.kind === 'inbox') {
    out.push({ ...base(p), content: [{ type: 'notifications' }] });
  }
  out.push(words);
  return out;
}

/** A signed-in area's chrome in its frame (chrome-lint.ts FRAMES), plain, from the chrome blocks and the area's menu. */
function framedChrome(frame: string, menu: string): unknown {
  const face = { el: 'accountMenu', variant: 'face' };
  const phone = { el: 'headerBar', class: 'border-b border-border md:hidden', children: [{ el: 'div', class: 'flex h-14 items-center gap-3 px-4', children: [{ el: 'mobileNav', menu }, { el: 'brand', variant: 'mark' }, { el: 'div', class: 'ms-auto', children: [face] }] }] };
  const bar = (kids: unknown[], cls = 'mx-auto flex h-14 w-full max-w-7xl items-center gap-4 px-4 sm:px-6') => ({ el: 'headerBar', class: 'border-b border-border', children: [{ el: 'div', class: cls, children: kids }] });
  const base = { frame, class: 'flex min-h-svh flex-col bg-background text-foreground', main: 'flex-1' };
  switch (frame) {
    case 'rail':
    case 'sidebar':
      return { ...base, header: [{ el: 'sideBar', variant: frame === 'rail' ? 'rail' : 'toggle', children: [{ el: 'brand' }, { el: 'navLinks', variant: 'list', menu, class: 'flex-1' }, { el: 'div', class: 'grid gap-2 border-t border-border pt-4', children: [{ el: 'accountMenu', variant: 'name' }] }] }, phone, ...(frame === 'rail' ? [{ el: 'headerBar', class: 'border-b border-border max-md:hidden', children: [{ el: 'div', class: 'flex h-12 items-center px-6', children: [{ el: 'breadcrumbs' }] }] }] : [])] };
    case 'dual':
      return { ...base, header: [{ el: 'dualSide', menu, children: [{ el: 'themeToggle' }, { ...face, align: 'start' }] }, phone] };
    case 'topbar':
      return { ...base, header: [bar([{ el: 'mobileNav', menu }, { el: 'brand' }, { el: 'navLinks', variant: 'underline', menu }, { el: 'div', class: 'ms-auto flex items-center gap-2', children: [{ el: 'themeToggle' }, face] }])] };
    case 'tabs':
      return { ...base, header: [{ el: 'headerBar', class: 'border-b border-border', children: [{ el: 'div', class: 'mx-auto flex h-14 w-full max-w-7xl items-center gap-4 px-4 sm:px-6', children: [{ el: 'brand' }, { el: 'div', class: 'ms-auto', children: [{ el: 'accountMenu', variant: 'name' }] }] }, { el: 'div', class: 'mx-auto w-full max-w-7xl px-4 sm:px-6', children: [{ el: 'navLinks', variant: 'tabs', menu, phone: 'scroll' }] }] }] };
    case 'dock':
    case 'tabbar':
      return { ...base, header: [{ el: 'tabBar', variant: frame === 'dock' ? 'floating' : 'side', menu }, bar([{ el: 'brand' }, { el: 'breadcrumbs', variant: 'slash', class: 'max-sm:hidden' }, { el: 'div', class: 'ms-auto', children: [{ el: 'themeToggle' }] }], 'flex h-14 items-center gap-3 px-4 sm:px-6')] };
    case 'column':
      return { ...base, header: [{ el: 'headerBar', variant: 'static', children: [{ el: 'div', class: 'relative mx-auto grid w-full max-w-3xl justify-items-center gap-4 px-4 pb-2 pt-8', children: [{ el: 'brand', variant: 'stacked' }, { el: 'navLinks', variant: 'pill', menu, phone: 'scroll' }, { el: 'div', class: 'absolute end-4 top-4', children: [{ el: 'accountMenu', variant: 'text' }] }] }] }] };
    case 'launcher':
    case 'drawer':
    default:
      // a launcher needs its home page of tiles, which a fallback can't promise: the drawer holds the same menu
      return { ...base, frame: 'drawer', header: [bar([{ el: 'mobileNav', menu, show: 'always', label: 'Menu' }, { el: 'brand' }, { el: 'div', class: 'ms-auto', children: [face] }], 'flex h-14 items-center gap-3 px-4')] };
  }
}

/** A plain working header (and footer) for an area, composed from the chrome blocks; a signed-in area in its `frame`. */
export function fallbackChrome(surface: string, plan: ScreensPlan, frame?: string): unknown {
  const s = (plan.surfaces as Record<string, { layout?: string; access?: unknown; menu?: string }>)[surface] ?? {};
  const links = plan.pages
    .filter((x) => x.surface === surface && !x.path.includes('[') && x.kind !== 'auth' && x.id !== plan.auth?.signInPage && x.id !== plan.auth?.registerPage)
    .slice(0, 6)
    .map((x) => ({ label: x.title, to: x.id }));
  const nav = s.menu ? { menu: s.menu } : links.length ? { links } : null;
  if (frame && s.menu && s.access !== 'public') return framedChrome(frame, s.menu);
  if (s.layout === 'console' || s.layout === 'account') {
    return {
      class: 'min-h-svh bg-background text-foreground',
      header: [
        {
          el: 'sideBar', variant: 'open',
          children: [
            { el: 'brand' },
            ...(nav ? [{ el: 'navLinks', variant: 'list', ...nav, class: 'flex-1' }] : [{ el: 'div', class: 'flex-1' }]),
            { el: 'div', class: 'grid gap-2 border-t border-border pt-4', children: [{ el: 'themeToggle', variant: 'text' }, { el: 'accountMenu', variant: 'name' }] },
          ],
        },
        {
          el: 'headerBar', class: 'border-b border-border md:hidden',
          children: [{ el: 'div', class: 'flex h-14 items-center gap-3 px-4', children: [{ el: 'mobileNav' }, { el: 'brand' }, { el: 'div', class: 'ms-auto', children: [{ el: 'accountMenu', variant: 'icon' }] }] }],
        },
      ],
    };
  }
  return {
    class: 'flex min-h-svh flex-col bg-background text-foreground',
    main: 'flex-1',
    header: [
      {
        el: 'headerBar', class: 'border-b border-border',
        children: [
          {
            el: 'div', class: 'mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6',
            children: [
              { el: 'mobileNav' },
              { el: 'brand' },
              ...(nav ? [{ el: 'navLinks', ...nav, class: 'min-w-0' }] : []),
              { el: 'div', class: 'ms-auto flex items-center gap-1', children: [{ el: 'themeToggle' }, { el: 'accountMenu', variant: 'text', signedOut: 'links' }] },
            ],
          },
        ],
      },
    ],
    footer: [{ el: 'footer', class: 'border-t border-border', children: [{ el: 'smallPrint', class: 'mx-auto w-full max-w-6xl px-4 py-6 sm:px-6' }] }],
  };
}
