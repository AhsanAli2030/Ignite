/**
 * The files Studio writes into a site from its plan and look (agents never touch them): colours and type as CSS
 * variables, the fonts, the site's config, its forms, and the layout that carries the plan's revision. Changing the
 * look or the navigation means generating these again, which is how a change to them reaches every page at once.
 */
import { createHash } from 'node:crypto';
import path from 'node:path';
import type { PlanPage, PlanSection, SiteAsset, SiteBrief, SiteLook, SitePalette, SitePlan } from 'studio-shared';
import { markTokens, siteAssetsSource } from 'studio-shared';
import { FONTS, type FontDef } from '../../../../tools/modctl/src/app/fonts.ts';
import { copyFonts, localFontDecl } from '../../../../tools/modctl/src/app/font-files.ts';

const SCALE = {
  calm: { display: 'clamp(2.25rem, 4vw + 1rem, 3.75rem)', title: 'clamp(1.625rem, 2vw + 1rem, 2.25rem)', lede: 'clamp(1.0625rem, 0.4vw + 1rem, 1.25rem)' },
  editorial: { display: 'clamp(2.75rem, 6vw + 1rem, 5.5rem)', title: 'clamp(1.75rem, 2.5vw + 1rem, 2.75rem)', lede: 'clamp(1.125rem, 0.5vw + 1rem, 1.375rem)' },
  display: { display: 'clamp(3.25rem, 9vw + 0.5rem, 8.5rem)', title: 'clamp(2rem, 3.5vw + 1rem, 3.5rem)', lede: 'clamp(1.125rem, 0.75vw + 1rem, 1.5rem)' },
} as const;

const colours = (p: SitePalette) => [
  `--canvas: ${p.canvas};`, `--surface: ${p.surface};`, `--ink: ${p.ink};`, `--muted: ${p.muted};`,
  `--accent: ${p.accent};`, `--accent-ink: ${p.accentInk};`, `--rule: ${p.rule};`,
  ...Object.entries(markTokens(p)).map(([k, v]) => `${k}: ${v};`),
].map((l) => `  ${l}`).join('\n');

/** Relative luminance of a #rgb or #rrggbb colour (0 black to 1 white); 0.5 for anything else. */
function luminance(hex: string): number {
  const h = hex.trim().replace(/^#/, '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h.slice(0, 6);
  if (!/^[0-9a-f]{6}$/i.test(full)) return 0.5;
  const [r, g, b] = [0, 2, 4].map((i) => { const v = parseInt(full.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The cinema tone's pair: the darker of canvas and ink behind a clip, the lighter on it, whichever way the palette runs. */
const cinema = (p: SitePalette) => {
  const [dark, light] = luminance(p.canvas) <= luminance(p.ink) ? [p.canvas, p.ink] : [p.ink, p.canvas];
  return `  --cine-dark: ${dark};\n  --cine-light: ${light};`;
};

export function tokensCss(look: SiteLook): string {
  const s = SCALE[look.type.scale];
  const button = look.shape.buttons === 'pill' ? '999px' : look.shape.buttons === 'square' ? '0px' : `${Math.max(6, look.shape.radius)}px`;
  const root = `:root {\n${colours(look.palette.light)}\n${cinema(look.palette.light)}\n  --radius-site-value: ${look.shape.radius}px;\n  --radius-button-value: ${button};\n  --type-display: ${s.display};\n  --type-title: ${s.title};\n  --type-lede: ${s.lede};\n}\n`;
  const dark = look.palette.dark ? `\n@media (prefers-color-scheme: dark) {\n  :root {\n${`${colours(look.palette.dark)}\n${cinema(look.palette.dark)}`.replace(/^/gm, '  ')}\n  }\n}\n` : '';
  return `/* Written by Studio from the site's look. */\n${root}${dark}`;
}

/** The look's heading and body fonts, as the catalog has them (Inter for a name it doesn't know). */
export function siteFontDefs(look: SiteLook): { h: FontDef; b: FontDef } {
  const def = (k: string): FontDef => (FONTS as Record<string, FontDef>)[k] ?? (FONTS as Record<string, FontDef>).inter;
  return { h: def(look.type.heading), b: def(look.type.body) };
}

/**
 * `src/site/fonts.ts`. With `root` (the site's folder) and both fonts in Studio's store (font-files.ts `prepareFonts`, run before the site is written):
 * the files copied into `src/site/fonts/` and loaded with `next/font/local`, so the site never asks Google while it compiles. Else `next/font/google`.
 */
export function fontsSource(look: SiteLook, root?: string): string {
  const { h, b } = siteFontDefs(look);
  if (root) {
    const dir = path.join(root, 'src', 'site', 'fonts'), from = path.join(root, 'src', 'site');
    const hs = copyFonts(h.google, dir, from), bs = copyFonts(b.google, dir, from);
    if (hs && bs) {
      return `// Written by Studio from the site's look: its fonts, downloaded once and served by the site itself (tools/modctl/src/app/font-files.ts).
import localFont from 'next/font/local';

${localFontDecl('fontHeading', hs, '--font-heading-face', h.generic, true)}${localFontDecl('fontBody', bs, '--font-body-face', b.generic, true)}`;
    }
  }
  const names = [...new Set([h.google, b.google])].join(', ');
  const opts = (d: FontDef, v: string) => `{ subsets: ['latin'], variable: '${v}', display: 'swap'${d.weight ? `, weight: ${JSON.stringify(d.weight)}` : ''} }`;
  return `// Written by Studio from the site's look.\nimport { ${names} } from 'next/font/google';\n\nexport const fontHeading = ${h.google}(${opts(h, '--font-heading-face')});\nexport const fontBody = ${b.google}(${opts(b, '--font-body-face')});\n`;
}

const hrefOf = (plan: SitePlan, l: { page?: string; href?: string }) => l.href ?? plan.pages.find((p) => p.key === l.page)?.path ?? '/';

export function configSource(plan: SitePlan, look: SiteLook, brief: SiteBrief): string {
  const link = (l: { label: string; page?: string; href?: string }) => ({ label: l.label, href: hrefOf(plan, l) });
  const site = {
    name: brief.site.name,
    description: brief.seo.description || brief.site.oneLiner,
    url: '',
    locale: brief.site.locale,
    nav: { links: plan.nav.links.map(link), cta: plan.nav.cta ? link(plan.nav.cta) : null },
    footer: {
      columns: plan.footer.columns.map((c) => ({ title: c.title, links: c.links.map(link) })),
      note: plan.footer.note,
      ...(plan.footer.hours?.length ? { hours: plan.footer.hours } : {}),
      ...(plan.footer.action ? { action: link(plan.footer.action) } : {}),
    },
    contact: { email: brief.contact.email, phone: brief.contact.phone, address: brief.contact.address, socials: brief.contact.socials },
    logo: look.logo.mode === 'image' && look.logo.asset ? { mode: 'image', asset: look.logo.asset } : { mode: 'wordmark' },
    pages: plan.pages.map((p) => ({ path: p.path, title: p.title })),
    motion: { smoothScroll: look.motion.smoothScroll, personality: look.motion.personality },
    darkMode: !!look.palette.dark,
    shape: { radius: look.shape.radius },
  };
  return `// Written by Studio from the site's plan.\nimport type { SiteConfig } from '@/kit/types';\n\nexport const site: SiteConfig = ${JSON.stringify(site, null, 2)};\n`;
}

/** What the browser may see of the forms (never where they send). */
export function formsSource(plan: SitePlan): string {
  const forms = Object.fromEntries(plan.forms.map((f) => [f.key, { key: f.key, title: f.title, fields: f.fields, success: f.success || 'Thank you. We’ll be in touch soon.' }]));
  return `// Written by Studio from the site's plan.\nimport type { SiteFormDef } from '@/kit/types';\n\nexport const forms: Record<string, SiteFormDef> = ${JSON.stringify(forms, null, 2)};\n`;
}

/** Where each form sends: read only on the server. */
export function formRoutesSource(plan: SitePlan): string {
  return `// Written by Studio from the site's plan. Server only: this never reaches the browser.\nexport const formRoutes: Record<string, string> = ${JSON.stringify(Object.fromEntries(plan.forms.map((f) => [f.key, f.sendTo])), null, 2)};\n`;
}

/* ---------- pages and stubs: the site runs, and reads, before anything is written ---------- */

/** Marks a file no writer has replaced yet. */
export const STUB_MARK = '@studio-stub';

/** A section's component name: "at-a-glance" → AtAGlance. */
export const componentName = (id: string) => id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('') || 'Section';
export const sectionFile = (pageKey: string, id: string) => `src/sections/${pageKey}/${id}.tsx`;

/**
 * The plan's revision: the plan file as parsed from disk and written again as JSON (not its bytes, not a schema-parsed
 * copy), hashed. The API computes the same from the same file (readSitePlan, studio/api/src/studio/site/site-disk.ts).
 */
export const planRevision = (planFileText: string) => createHash('sha1').update(JSON.stringify(JSON.parse(planFileText))).digest('hex').slice(0, 12);

/**
 * Where the site shows its revision (`data-studio-rev`): one inert wrapper over every page, written from the plan file
 * by every build and change run. Not on each route's wrappers: an agent rewrites routes and writes new ones, and a
 * change to the plan (a page, the menu) leaves every other route behind with a value that is no longer true.
 */
export const PAGES_LAYOUT = 'src/app/(pages)/layout.tsx';
export function pagesLayoutSource(rev: string): string {
  return `// Written by Studio from the plan: its revision, so a mark in this site is only read against the plan it came from.\nimport type { ReactNode } from 'react';\n\nexport default function PagesLayout({ children }: { children: ReactNode }) {\n  return (\n    <div data-studio-rev=${JSON.stringify(rev)} className="contents">\n      {children}\n    </div>\n  );\n}\n`;
}

/** A page's route: its metadata from the plan, its sections in order, each marked so a check can find it. */
export function pageRouteSource(page: PlanPage): string {
  const imports = page.sections.map((s) => `import { ${componentName(s.id)} } from '@/sections/${page.key}/${s.id}';`).join('\n');
  const body = page.sections.map((s) => `      <div data-section="${s.id}" className="contents"><${componentName(s.id)} /></div>`).join('\n');
  // the plan's SEO title is the whole title; a page's plain title gets the site's name from the layout
  const title = page.seo.title ? `{ absolute: ${JSON.stringify(page.seo.title)} }` : JSON.stringify(page.title);
  const meta = `export const metadata: Metadata = {\n  title: ${title},\n  description: ${JSON.stringify(page.seo.description)},\n};`;
  return `// Written by Studio from the plan: this page's sections, in order.\nimport type { Metadata } from 'next';\n${imports}\n\n${meta}\n\nexport default function Page() {\n  return (\n    <>\n${body}\n    </>\n  );\n}\n`;
}

/** A page whose words aren't planned yet (the one run): its title over a placeholder, until its sections arrive. */
export function pagePlaceholderSource(page: Pick<PlanPage, 'title'>): string {
  return `// ${STUB_MARK}: this page's words are being planned.\nimport type { Metadata } from 'next';\nimport { SectionPlaceholder } from '@/kit/internal/placeholder';\n\nexport const metadata: Metadata = { title: ${JSON.stringify(page.title)} };\n\nexport default function Page() {\n  return <SectionPlaceholder kind="hero" heading={${JSON.stringify(page.title)}} />;\n}\n`;
}

export function sectionStubSource(s: PlanSection): string {
  return `// ${STUB_MARK}: a skeleton until this section's writer finishes.\nimport { SectionPlaceholder } from '@/kit/internal/placeholder';\n\nexport function ${componentName(s.id)}() {\n  return <SectionPlaceholder kind={${JSON.stringify(s.kind)}} heading={${JSON.stringify(s.heading)}} tone={${JSON.stringify(s.tone)}} />;\n}\n`;
}

export function headerStubSource(): string {
  return `// ${STUB_MARK}: a plain header until its writer finishes.\nimport { Logo } from '@/kit';\n\nexport function Header() {\n  return (\n    <header className="border-b border-rule px-[var(--gutter)] py-5">\n      <Logo />\n    </header>\n  );\n}\n`;
}

/** `form`: the site's variety card footer form, when it has one: then even the stub is the kit's footer in that form. */
export function footerStubSource(form?: string): string {
  if (form) return `// ${STUB_MARK}: the kit's footer, unstyled, until its writer finishes.\nimport { SiteFooter } from '@/kit';\n\nexport function Footer() {\n  return <SiteFooter form="${form}" />;\n}\n`;
  return `// ${STUB_MARK}: a plain footer until its writer finishes.\nimport { site } from '@/site/config';\n\nexport function Footer() {\n  return <footer className="border-t border-rule px-[var(--gutter)] py-10 text-muted">{site.name}</footer>;\n}\n`;
}

/** Every generated file, by its path in the site. */
export function generated(plan: SitePlan, look: SiteLook, brief: SiteBrief, assets: SiteAsset[], rev: string, root?: string): Record<string, string> {
  return {
    [PAGES_LAYOUT]: pagesLayoutSource(rev),
    'src/site/tokens.css': tokensCss(look),
    'src/site/fonts.ts': fontsSource(look, root),
    'src/site/config.ts': configSource(plan, look, brief),
    'src/site/forms.ts': formsSource(plan),
    'src/site/form-routes.ts': formRoutesSource(plan),
    'src/site/assets.ts': siteAssetsSource(assets),
  };
}
