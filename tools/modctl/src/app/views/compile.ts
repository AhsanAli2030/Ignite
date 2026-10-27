/**
 * App-owned views → the app's own TSX.
 *
 * A page with `view` (and a surface with `chrome`) is compiled here into code that belongs to the
 * app: web/src/app-gen/views/pages/<page>.tsx and web/src/app-gen/views/chrome/<surface>.tsx, plus a
 * one-line server route / layout. The tree is validated on the way (errors at file#/pointer, with
 * suggestions) and nothing is emitted while there are errors.
 *
 * The rules that keep the output correct:
 *  - templates (`{$s.startsAt}`) are compiled to typed expressions at generation time; the type of
 *    the path picks the formatter (money, dates, enum and state labels, relation labels);
 *  - a node that needs a React hook (a data list, a stat, a form, a wizard, an action button) becomes
 *    its own local component, so hooks never sit in loops or conditions;
 *  - every path is checked against the data the API really returns (public rows: `ui.public` only;
 *    relations: their label fields only; one relation hop);
 *  - output is deterministic: components in document order, sorted imports, fixed attribute order.
 */
import type { Diagnostics } from '../diagnostics';
import { suggest } from '../diagnostics';
import { humanize, kebab, type AppModel, type EntityModel, type FieldModel } from '../model';
import type { BlockSpec, InputField, PageSpec } from '../schema';
import { textFor } from '../text';
import type { ChromeSpec, ClassIf, FormAction, OnDone, RunAction, ViewChild, ViewCond, ViewNode, ViewSource, ViewTo, WizardStep } from './types';

type Json = any;

export interface ViewDeps {
  pages: Map<string, { surface: string; path: string; params: string[] }>;
  /** A role expression → its roles (undefined: anyone, signed in or not). */
  roles(expr: string | undefined, where: string): string[] | undefined;
  /** A kit block embedded in a view: validated like a page block, returned as SPEC stores it. */
  block(b: string | BlockSpec, page: PageSpec, where: string): Json | undefined;
  fieldLabel(e: EntityModel, field: string): string;
  enumLabels(entity: string, field: string, values: string[]): Record<string, string>;
}

export interface ViewOutput {
  files: { path: string; contents: string }[];
  /** per view page: the kit blocks it embeds, in document order (SPEC.pages[id].blocks) */
  blocks: Map<string, Json[]>;
}

// ── types the compiler tracks for every path ──────────────────────────────────

type Ty =
  | { k: 'row'; entity: EntityModel; public: boolean; detail: boolean }
  | { k: 'rel'; entity: EntityModel; public: boolean }
  | { k: 'scalar'; t: string; entity?: EntityModel; field?: string }
  | { k: 'list'; item: Ty; key: string }
  | { k: 'obj'; fields: Record<string, Ty>; key?: string }
  | { k: 'day' }
  | { k: 'any' };

interface Bound {
  js: string;
  ty: Ty;
}

interface InputInfo {
  name: string;
  label: string;
  /** the input spec (procedure / transition), or a field type for auth & registration */
  kind: 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'ref' | 'card' | 'email' | 'password';
  required: boolean;
  values?: string[];
  enumLabels?: Record<string, string>;
  entity?: string;
  /** an int input's bounds (the number field's min / max) */
  min?: number;
  max?: number;
}

interface FormCtx {
  handle: 'f' | 'w';
  /** every input any of the form's actions takes, by name */
  inputs: Map<string, InputInfo>;
  /** inputs bound so far, in order, with the wizard step they sit in */
  bound: { name: string; step: number }[];
  /** wizard: current step index while compiling a step */
  step: number;
}

interface Scope {
  vars: Map<string, Bound>;
  /** child components receive these props (besides v), in order */
  props: { name: string; type: string }[];
  form?: FormCtx;
  wizard: boolean;
  chrome: boolean;
  /** who can see this node; undefined = anyone, signed in or not */
  roles: string[] | undefined;
  /** inside phrasing content (p, span, button, a, h1…): only inline elements allowed */
  inline: boolean;
  /** inside a link or a button: no nested links, buttons or inputs */
  interactive: boolean;
  /** inside a table row group / row (content model) */
  table?: 'group' | 'row';
  page?: PageSpec;
  /** fragments being expanded (cycle check) */
  using: string[];
}

const PHRASING = new Set(['span', 'strong', 'em', 'small', 's', 'time', 'code', 'br', 'label']);
const INLINE_PARENT = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'label', 'strong', 'em', 'small', 's', 'time', 'code', 'summary']);
const VOID = new Set(['hr', 'br']);
const SCALAR_KINDS: Record<string, InputInfo['kind']> = { string: 'string', text: 'text', int: 'int', money: 'money', boolean: 'boolean', date: 'date', datetime: 'datetime', enum: 'enum' };

const q = (s: string) => JSON.stringify(s);
const pascal = (s: string) => s.replace(/(^|[-_ ])([a-z0-9])/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');
const indent = (lines: string[], n = 1) => lines.map((l) => (l ? `${'  '.repeat(n)}${l}` : l));
const identOk = (s: string) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
const prop = (k: string) => (identOk(k) ? k : q(k));

/** One generated file: its imports, module constants and components. */
class ViewFile {
  readonly kit = new Set<string>();
  readonly kitTypes = new Set<string>();
  readonly icons = new Set<string>();
  readonly consts: string[] = [];
  readonly components: string[] = [];
  readonly blocks: Json[] = [];
  private n = 0;
  constructor(
    readonly c: Compiler,
    readonly where: string,
  ) {}

  name(hint: string): string {
    return `${pascal(hint) || 'Part'}_${++this.n}`;
  }

  /** Imports, constants, then components: the file body (the writer adds the banner). */
  source(head: string[]): string {
    const lines = ["'use client';", '/* eslint-disable @next/next/no-img-element */', '', "import * as React from 'react';"];
    if (this.icons.size) lines.push(`import { ${[...this.icons].sort().map((i) => `${i}Icon`).join(', ')} } from 'lucide-react';`);
    const named = [...[...this.kit].sort(), ...[...this.kitTypes].sort().map((x) => `type ${x}`)];
    if (named.length) lines.push(`import { ${named.join(', ')} } from '@/appkit/view-runtime';`);
    lines.push('');
    for (const c of this.consts) lines.push(c, '');
    for (const c of [...head, ...this.components]) lines.push(c, '');
    return `${lines.join('\n').replace(/\n+$/, '')}\n`;
  }
}

class Compiler {
  readonly W: string;
  constructor(
    readonly model: AppModel,
    readonly d: Diagnostics,
    readonly deps: ViewDeps,
  ) {
    this.W = model.manifestFile;
  }

  // ── entry points ───────────────────────────────────────────────────────────

  page(p: PageSpec): { file: string; route: string; blocks: Json[] } {
    const where = `${this.W}#/frontend/pages/${p.id}`;
    const fe = this.model.frontend;
    if (p.content) this.d.error(where, 'a page has `view` or `content`, not both');
    if (p.header) this.d.error(`${where}/header`, 'a view page writes its own heading — `header` is for block pages');
    if (p.aside) this.d.error(`${where}/aside`, 'a view page draws its own layout — `aside` is for block pages');
    const f = new ViewFile(this, where);
    const surface = fe.surfaces[p.surface];
    const access = surface && surface.access !== 'public' ? this.deps.roles(surface.access, `${where}/surface`) : undefined;
    const pageRoles = this.deps.roles(p.roles, `${where}/roles`);
    const scope: Scope = {
      vars: new Map(),
      props: [],
      wizard: false,
      chrome: false,
      roles: pageRoles ?? access,
      inline: false,
      interactive: false,
      page: p,
      using: [],
    };
    const body = this.children(f, p.view ?? [], scope, `${where}/view`);
    for (const k of ['usePage', 'PageLoading', 'PageProblem']) f.kit.add(k);
    const name = `${pascal(p.id)}View`;
    // a public surface's page limited to some roles is gated here (a gated surface gates in its layout)
    const gate = pageRoles && surface?.access === 'public';
    if (gate) f.kit.add('Gate');
    const content = gate ? [`<Gate roles={${arr(pageRoles!)}}>`, ...indent(fragment(body)), '</Gate>'] : fragment(body);
    const root = [
      `export function ${name}({ params }: { params: Record<string, string> }) {`,
      `  const v = usePage(${q(p.id)}, params);`,
      '  if (v.loading) return <PageLoading />;',
      '  if (v.error) return <PageProblem error={v.error} />;',
      '  return (',
      ...indent(content, 2),
      '  );',
      '}',
    ].join('\n');
    const title = p.title.includes('{') ? undefined : p.title;
    const route = [
      ...(title ? ["import type { Metadata } from 'next';"] : []),
      "import { Suspense } from 'react';",
      `import { ${name} } from '@/app-gen/views/pages/${p.id}';`,
      '',
      ...(title ? [`export const metadata: Metadata = { title: ${q(title)} };`, ''] : []),
      'export default async function Page({ params }: { params: Promise<Record<string, string>> }) {',
      '  return (',
      '    <Suspense>',
      `      <${name} params={await params} />`,
      '    </Suspense>',
      '  );',
      '}',
      '',
    ].join('\n');
    return { file: f.source([root]), route, blocks: f.blocks };
  }

  chrome(surfaceId: string, ch: ChromeSpec): { file: string; layout: string; name: string } {
    const where = `${this.W}#/frontend/surfaces/${surfaceId}/chrome`;
    const surface = this.model.frontend.surfaces[surfaceId];
    const access = surface.access !== 'public' ? this.deps.roles(surface.access, `${this.W}#/frontend/surfaces/${surfaceId}/access`) : undefined;
    const f = new ViewFile(this, where);
    const base = (): Scope => ({ vars: new Map(), props: [], wizard: false, chrome: true, roles: access, inline: false, interactive: false, using: [] });
    const name = `${pascal(surfaceId)}Chrome`;
    const part = (key: 'header' | 'footer') => {
      if (!ch[key]?.length) return undefined;
      const body = this.children(f, ch[key]!, base(), `${where}/${key}`);
      const fn = `${pascal(surfaceId)}${key === 'header' ? 'Header' : 'Footer'}`;
      f.components.push([`function ${fn}() {`, `  const v = useChrome(${q(surfaceId)});`, '  return (', ...indent(fragment(body), 2), '  );', '}'].join('\n'));
      return fn;
    };
    const header = part('header');
    const footer = part('footer');
    for (const k of ['useChrome', 'useBare', 'SurfaceGuard']) f.kit.add(k);
    const frame = [
      `<div${cls(ch.class)}>`,
      ...(header ? [`  <${header} />`] : []),
      `  <main${cls(ch.main)}>{children}</main>`,
      ...(footer ? [`  <${footer} />`] : []),
      '</div>',
    ];
    const root = [
      `export function ${name}({ children }: { children: React.ReactNode }) {`,
      '  const bare = useBare();',
      '  return (',
      `    <SurfaceGuard surface=${q(surfaceId)}>`,
      '      {bare ? (',
      '        children',
      '      ) : (',
      ...indent(frame, 4),
      '      )}',
      '    </SurfaceGuard>',
      '  );',
      '}',
    ].join('\n');
    const layout = [
      `import { ${name} } from '@/app-gen/views/chrome/${surfaceId}';`,
      '',
      'export default function Layout({ children }: { children: React.ReactNode }) {',
      `  return <${name}>{children}</${name}>;`,
      '}',
      '',
    ].join('\n');
    return { file: f.source([root]), layout, name };
  }

  /** The 404 page: the manifest's own markup if it has one, inside the public surface's chrome. */
  notFound(view: ViewChild[] | undefined, chrome: { surface: string; name: string } | undefined): { file?: string; route: string } {
    const where = `${this.W}#/frontend/notFound`;
    const title = textFor('page.notFound.title', this.model.frontend.text ?? {}, { brand: this.model.frontend.brand.name }, this.model.locale);
    let file: string | undefined;
    if (view) {
      const f = new ViewFile(this, where);
      const scope: Scope = { vars: new Map(), props: [], wizard: false, chrome: true, roles: undefined, inline: false, interactive: false, using: [] };
      const body = this.children(f, view, scope, where);
      f.kit.add('useChrome');
      f.components.unshift(
        [
          'export function NotFoundView() {',
          `  const v = useChrome(${q(chrome?.surface ?? '')});`,
          '  return (',
          ...indent(fragment(body), 2),
          '  );',
          '}',
        ].join('\n'),
      );
      file = f.source([]);
    }
    const inner = view ? '<NotFoundView />' : '<NotFoundBody />';
    const route = [
      "import type { Metadata } from 'next';",
      "import { Suspense } from 'react';",
      ...(view ? ["import { NotFoundView } from '@/app-gen/views/pages/_not-found';"] : ["import { NotFoundBody } from '@/appkit/view-runtime';"]),
      ...(chrome ? [`import { ${chrome.name} } from '@/app-gen/views/chrome/${chrome.surface}';`] : []),
      '',
      `export const metadata: Metadata = { title: ${q(title)} };`,
      '',
      'export default function NotFound() {',
      '  return (',
      '    <Suspense>',
      chrome ? `      <${chrome.name}>${inner}</${chrome.name}>` : `      ${inner}`,
      '    </Suspense>',
      '  );',
      '}',
      '',
    ].join('\n');
    return { file, route };
  }

  // ── nodes ──────────────────────────────────────────────────────────────────

  children(f: ViewFile, kids: ViewChild[], scope: Scope, where: string): string[] {
    const out: string[] = [];
    kids.forEach((k, i) => out.push(...(typeof k === 'string' ? [this.text(f, k, scope, `${where}/${i}`)] : this.node(f, k, scope, `${where}/${i}`))));
    return out;
  }

  /** text + children of a node, as JSX child lines */
  content(f: ViewFile, n: { text?: string; children?: ViewChild[] }, scope: Scope, where: string): string[] {
    if (n.text !== undefined && n.children?.length) this.d.error(where, 'give `text` or `children`, not both');
    if (n.text !== undefined) return [this.text(f, n.text, scope, `${where}/text`)];
    return this.children(f, n.children ?? [], scope, `${where}/children`);
  }

  node(f: ViewFile, n: ViewNode, scope: Scope, where: string): string[] {
    if (n.el === 'use') return this.guard(f, n, scope, where, (s) => this.use(f, n.view, s, where));
    return this.guard(f, n, scope, where, (s) => this.element(f, n, s, where));
  }

  /** `roles` and `when` around a node (a conditional render), with the narrower audience inside. */
  guard(f: ViewFile, n: { when?: ViewCond; roles?: string }, scope: Scope, where: string, build: (s: Scope) => string[]): string[] {
    const roles = n.roles !== undefined ? this.deps.roles(n.roles, `${where}/roles`) : undefined;
    const inner: Scope = roles ? { ...scope, roles } : scope;
    const tests: string[] = [];
    if (roles) {
      f.kit.add('can');
      tests.push(`can(v, ${arr(roles)})`);
    }
    if (n.when !== undefined) tests.push(this.cond(f, n.when, scope, `${where}/when`));
    const lines = build(inner);
    if (!tests.length) return lines;
    const test = tests.join(' && ');
    if (lines.length === 1) return [`{${test} ? ${unbrace(lines[0])} : null}`];
    return [`{${test} ? (`, ...indent(lines), ') : null}'];
  }

  use(f: ViewFile, name: string, scope: Scope, where: string): string[] {
    const frag = this.model.frontend.views?.[name];
    if (!frag) {
      this.d.error(`${where}/view`, `unknown view fragment "${name}"${suggest(name, Object.keys(this.model.frontend.views ?? {}))}`);
      return [];
    }
    if (scope.using.includes(name)) {
      this.d.error(`${where}/view`, `view fragment "${name}" includes itself (${[...scope.using, name].join(' → ')})`);
      return [];
    }
    return this.children(f, frag, { ...scope, using: [...scope.using, name] }, `${this.W}#/frontend/views/${name}`);
  }

  element(f: ViewFile, n: Exclude<ViewNode, { el: 'use' }>, scope: Scope, where: string): string[] {
    switch (n.el) {
      case 'img':
        return this.img(f, n, scope, where);
      case 'a':
        return this.link(f, n, scope, where);
      case 'icon':
        return this.icon(f, n, scope, where);
      case 'each':
        return this.each(f, n, scope, where);
      case 'stat':
        return this.stat(f, n, scope, where);
      case 'button':
        return this.button(f, n, scope, where);
      case 'form':
        return this.form(f, n, scope, where);
      case 'input':
        return this.input(f, n, scope, where);
      case 'choice':
        return this.choice(f, n, scope, where);
      case 'error':
        return this.errorLine(f, n, scope, where);
      case 'wizard':
        return this.wizard(f, n, scope, where);
      case 'menu':
        return this.menu(f, n, scope, where);
      case 'block':
        return this.block(f, n, scope, where);
      default:
        return this.html(f, n, scope, where);
    }
  }

  html(f: ViewFile, n: Extract<ViewNode, { el: string }> & { el: string; id?: string; label?: string; for?: string }, scope: Scope, where: string): string[] {
    const tag = n.el;
    this.contentModel(tag, scope, where);
    const inner: Scope = {
      ...scope,
      inline: scope.inline || INLINE_PARENT.has(tag),
      table: tag === 'thead' || tag === 'tbody' ? 'group' : tag === 'tr' ? 'row' : tag === 'td' || tag === 'th' ? undefined : scope.table,
    };
    const attrs: string[] = [];
    if (n.id) attrs.push(`id=${q(n.id)}`);
    if (n.for !== undefined) {
      if (tag !== 'label') this.d.error(`${where}/for`, '`for` belongs on a label');
      else if (!scope.form) this.d.error(`${where}/for`, 'a label `for` an input sits in the same form or wizard');
      else attrs.push(`htmlFor={${scope.form.handle}.id(${q(n.for)})}`);
    }
    if (n.label !== undefined) attrs.push(`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`);
    attrs.push(...this.className(f, n.class, n.classIf, scope, where));
    if (VOID.has(tag)) {
      if (n.text !== undefined || n.children?.length) this.d.error(where, `<${tag}> takes no content`);
      return [`<${tag}${spaced(attrs)} />`];
    }
    return wrap(tag, attrs, this.content(f, n, inner, where));
  }

  contentModel(tag: string, scope: Scope, where: string): void {
    if (scope.inline && !PHRASING.has(tag)) this.d.error(where, `<${tag}> can't sit inside text (a <p>, heading, <span>, link or button holds only inline elements such as span, strong, em, small, time, code, br, img, icon)`);
    if ((tag === 'td' || tag === 'th') && scope.table !== 'row') this.d.error(where, `<${tag}> belongs in a <tr>`);
    if (tag === 'tr' && scope.table !== 'group') this.d.error(where, '<tr> belongs in a <thead> or <tbody>');
  }

  img(f: ViewFile, n: Extract<ViewNode, { el: 'img' }>, scope: Scope, where: string): string[] {
    if (!n.src.includes('{') && !/^(https:\/\/|\/)/.test(n.src)) this.d.error(`${where}/src`, 'an image src is an https:// URL, a /path, or a template');
    const attrs = [`src={${this.attrText(f, n.src, scope, `${where}/src`)}}`, `alt={${this.attrText(f, n.alt ?? '', scope, `${where}/alt`)}}`];
    attrs.push(n.eager ? 'loading="eager"' : 'loading="lazy"');
    attrs.push(...this.className(f, n.class, n.classIf, scope, where));
    if (n.text !== undefined || n.children?.length) this.d.error(where, '<img> takes no content');
    return [`<img ${attrs.join(' ')} />`];
  }

  link(f: ViewFile, n: Extract<ViewNode, { el: 'a' }>, scope: Scope, where: string): string[] {
    if (scope.interactive) this.d.error(where, 'a link inside a link or a button');
    const inner: Scope = { ...scope, inline: true, interactive: true };
    const kids = this.content(f, n, inner, where);
    const label = n.label !== undefined ? [`label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : [];
    if (n.href !== undefined) {
      if (n.to !== undefined) this.d.error(where, 'give `to` (a page) or `href` (outside the app), not both');
      if (!/^(https:\/\/|mailto:|tel:|#)/.test(n.href)) this.d.error(`${where}/href`, 'href is for https://, mailto:, tel: or #anchor links — use `to` for the app\'s own pages');
      const attrs = [`href=${q(n.href)}`, ...(n.newTab ? ['target="_blank"', 'rel="noopener noreferrer"'] : []), ...(n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : []), ...this.className(f, n.class, n.classIf, scope, where)];
      return wrap('a', attrs, kids);
    }
    if (n.to === undefined) {
      this.d.error(where, 'a link needs `to` (a page) or `href`');
      return [];
    }
    f.kit.add('ViewLink');
    const { href, next } = this.to(f, n.to, scope, `${where}/to`);
    const attrs = [`href={${href}}`, ...(n.exact ? ['exact'] : []), ...(next ? ['next'] : []), ...label, ...this.className(f, n.class, n.classIf, scope, where)];
    return wrap('ViewLink', attrs, kids);
  }

  /** A page link → a JS string expression for its URL. */
  to(f: ViewFile, to: ViewTo, scope: Scope, where: string): { href: string; next: boolean } {
    const t = typeof to === 'string' ? { page: to } : to;
    const target = this.deps.pages.get(t.page);
    if (!target) {
      this.d.error(where, `unknown page "${t.page}"${suggest(t.page, this.deps.pages.keys())}`);
      return { href: q('/'), next: false };
    }
    const params = t.params ?? {};
    for (const seg of target.params) if (params[seg] === undefined) this.d.error(where, `page "${t.page}" (${target.path}) needs params.${seg}`);
    for (const k of Object.keys(params)) if (!target.params.includes(k)) this.d.error(`${where}/params/${k}`, `page "${t.page}" (${target.path}) has no [${k}] segment`);
    const dyn = Object.values(params).some((x) => x.includes('{') || x.startsWith('$')) || Object.values(t.query ?? {}).some((x) => x.includes('{') || x.startsWith('$'));
    if (!dyn) {
      let path = target.path;
      for (const [k, x] of Object.entries(params)) path = path.replace(`[${k}]`, encodeURIComponent(x));
      const qs = new URLSearchParams(t.query ?? {}).toString();
      return { href: q(qs ? `${path}?${qs}` : path), next: !!t.next };
    }
    f.kit.add('pathTo');
    const value = (x: string, w: string) => (x.startsWith('$') && !x.includes('{') ? `${this.path(f, x, scope, w)?.js ?? 'undefined'}` : this.attrText(f, x, scope, w));
    const ps = Object.entries(params).map(([k, x]) => `${prop(k)}: ${value(x, `${where}/params/${k}`)}`);
    const qs = Object.entries(t.query ?? {}).map(([k, x]) => `${prop(k)}: ${value(x, `${where}/query/${k}`)}`);
    return { href: `pathTo(${q(t.page)}, { ${ps.join(', ')} }${qs.length ? `, { ${qs.join(', ')} }` : ''})`, next: !!t.next };
  }

  icon(f: ViewFile, n: Extract<ViewNode, { el: 'icon' }>, scope: Scope, where: string): string[] {
    f.icons.add(n.icon);
    if (n.text !== undefined || n.children?.length) this.d.error(where, 'an icon takes no content (put text beside it)');
    const label = n.label !== undefined ? [`role="img"`, `aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : ['aria-hidden'];
    return [`<${n.icon}Icon ${[...label, ...this.className(f, n.class, n.classIf, scope, where)].join(' ')} />`];
  }

  block(f: ViewFile, n: Extract<ViewNode, { el: 'block' }>, scope: Scope, where: string): string[] {
    if (scope.chrome || !scope.page) {
      this.d.error(where, 'kit blocks belong in pages, not in a surface chrome');
      return [];
    }
    if (scope.inline) this.d.error(where, "a block can't sit inside text");
    const spec = this.deps.block(n.block, scope.page, `${where}/block`);
    if (!spec) return [];
    const index = f.blocks.length;
    f.blocks.push(spec);
    f.kit.add('BlockView');
    const tag = n.class ? `<div${cls(n.class)}>` : undefined;
    const line = `<BlockView v={v} index={${index}} />`;
    return tag ? [tag, `  ${line}`, '</div>'] : [line];
  }

  menu(f: ViewFile, n: Extract<ViewNode, { el: 'menu' }>, scope: Scope, where: string): string[] {
    f.kit.add('ViewMenu');
    if (scope.interactive) this.d.error(where, 'a menu inside a link or a button');
    const trigger = this.children(f, n.trigger, { ...scope, inline: true, interactive: true }, `${where}/trigger`);
    const panel = this.children(f, n.panel.children, { ...scope, inline: false }, `${where}/panel/children`);
    const attrs = [
      ...(n.kind === 'drawer' ? ['kind="drawer"'] : []),
      ...(n.side ? [`side=${q(n.side)}`] : []),
      `label={${this.attrText(f, n.label, scope, `${where}/label`)}}`,
      ...(n.class ? [`className=${q(n.class)}`] : []),
      ...(n.panel.class ? [`panelClassName=${q(n.panel.class)}`] : []),
      `trigger={<>${trigger.map((l) => l.trim()).join('')}</>}`,
    ];
    return wrap('ViewMenu', attrs, panel);
  }

  // ── data ──────────────────────────────────────────────────────────────────

  each(f: ViewFile, n: Extract<ViewNode, { el: 'each' }>, scope: Scope, where: string): string[] {
    const tag = n.tag ?? (n.class || n.classIf ? 'div' : undefined);
    if (tag) this.contentModel(tag, scope, where);
    if (n.text !== undefined) this.d.error(`${where}/text`, 'an each repeats its `children`');
    const wrapAttrs = this.className(f, n.class, n.classIf, scope, where);
    // a tbody / thead each repeats table rows; its empty and loading slots are rows too, in the same tag
    const group = tag === 'tbody' || tag === 'thead';
    const rows: Scope = group ? { ...scope, table: 'group' } : scope;
    const slot = (nodes: ViewChild[], w: string) => {
      const kids = this.children(f, nodes, rows, w);
      return group ? wrap(tag!, wrapAttrs, kids) : kids;
    };
    const itemScope = (item: Ty, js: string): Scope => this.bind(rows, n.as, { js: `$${n.as}`, ty: item }, where, js);
    // an in-scope list: a plain .map
    if (typeof n.source === 'string') {
      const list = this.path(f, n.source, scope, `${where}/source`);
      if (!list) return [];
      if (list.ty.k !== 'list') {
        this.d.error(`${where}/source`, `${n.source} is not a list`);
        return [];
      }
      if (n.groupBy) this.d.error(`${where}/groupBy`, 'groupBy works on an entity source');
      const inner = itemScope(list.ty.item, '');
      const kids = this.children(f, n.children ?? [], inner, `${where}/children`);
      // a page record's include list is untyped data: name its rows
      const typed = list.js.startsWith('v.page') ? ': ViewRow' : '';
      if (typed) f.kitTypes.add('ViewRow');
      const map = [`{(${list.js} ?? []).map(($${n.as}${typed}) => (`, `  <React.Fragment key={$${n.as}.${list.ty.key}}>`, ...indent(kids, 2), '  </React.Fragment>', '))}'];
      const body = tag ? wrap(tag, wrapAttrs, map) : map;
      if (!n.empty?.length) return body;
      const empty = slot(n.empty, `${where}/empty`);
      return [`{(${list.js} ?? []).length === 0 ? (`, ...indent(fragment(empty)), ') : (', ...indent(fragment(body)), ')}'];
    }
    // an entity query: its own component with the list hook
    const src = this.source(f, n.source, scope, `${where}/source`);
    if (!src) return [];
    const rowTy: Ty = { k: 'row', entity: src.entity, public: src.public, detail: false };
    let mapLines: string[];
    if (n.groupBy) {
      const gf = n.groupBy.day;
      const fty = this.fieldTy(src.entity, gf, src.public, `${where}/groupBy/day`);
      if (fty && !(fty.k === 'scalar' && (fty.t === 'date' || fty.t === 'datetime'))) this.d.error(`${where}/groupBy/day`, `${src.entity.name}.${gf} is not a date`);
      f.kit.add('byDay');
      f.kitTypes.add('ViewDay');
      const inner = this.bind(rows, n.as, { js: `$${n.as}`, ty: { k: 'day' } }, where, '', { entity: src.entity, public: src.public });
      const kids = this.children(f, n.children ?? [], inner, `${where}/children`);
      mapLines = [`{byDay(list.rows, ${q(gf)}).map(($${n.as}) => (`, `  <React.Fragment key={$${n.as}.key}>`, ...indent(kids, 2), '  </React.Fragment>', '))}'];
    } else {
      const inner = itemScope(rowTy, '');
      const kids = this.children(f, n.children ?? [], inner, `${where}/children`);
      mapLines = ['{list.rows.map(($' + n.as + ') => (', `  <React.Fragment key={$${n.as}.id}>`, ...indent(kids, 2), '  </React.Fragment>', '))}'];
    }
    const body = tag ? wrap(tag, wrapAttrs, mapLines) : fragment(mapLines);
    f.kit.add('useViewList');
    const hooks = [`const list = useViewList(${src.obj});`];
    const early: string[] = [];
    if (n.loading?.length) early.push('if (list.loading) return (', ...indent(fragment(slot(n.loading, `${where}/loading`))), ');');
    else {
      f.kit.add('ListLoading');
      early.push('if (list.loading) return <ListLoading />;');
    }
    f.kit.add('ListProblem');
    early.push('if (list.error) return <ListProblem error={list.error} />;');
    if (n.empty?.length) early.push('if (list.rows.length === 0) return (', ...indent(fragment(slot(n.empty, `${where}/empty`))), ');');
    else early.push('if (list.rows.length === 0) return null;');
    return [this.component(f, n.name ?? `${n.as}List`, scope, hooks, early, body)];
  }

  stat(f: ViewFile, n: Extract<ViewNode, { el: 'stat' }>, scope: Scope, where: string): string[] {
    if (n.text !== undefined || n.children?.length) this.d.error(where, 'a stat shows its number; put labels beside it');
    let hook: string;
    let money = false;
    if (n.source === 'notifications') {
      if (scope.roles === undefined) this.d.error(where, 'unread notifications need a signed-in viewer: give this node `roles` or `when: "signedIn"`');
      f.kit.add('useUnread');
      hook = 'const n = useUnread();';
    } else {
      const src = this.source(f, n.source, scope, `${where}/source`, true);
      if (!src) return [];
      const metric = n.metric ?? 'total';
      if (metric !== 'total') {
        if (src.public) this.d.error(`${where}/metric`, 'a public stat counts rows (total)');
        const field = metric.split('.')[1];
        const fm = src.entity.field.get(field);
        if (!fm || (fm.type !== 'int' && fm.type !== 'money')) this.d.error(`${where}/metric`, `${src.entity.name}.${field} is not a number field${suggest(field, src.entity.fields.filter((x) => x.type === 'int' || x.type === 'money').map((x) => x.name))}`);
        money = fm?.type === 'money';
      }
      f.kit.add('useStat');
      hook = `const n = useStat(${src.obj}, ${q(metric)});`;
    }
    f.kit.add('fmt');
    const early = [n.hideZero ? 'if (!n) return null;' : 'if (n === undefined) return null;'];
    const body = [`<span${spaced(this.className(f, n.class, n.classIf, scope, where))}>{fmt.${money ? 'money' : 'number'}(n)}</span>`];
    return [this.component(f, n.name ?? 'stat', scope, [hook], early, body)];
  }

  /** A query source, validated against what the API can list and filter. */
  source(f: ViewFile, s: ViewSource, scope: Scope, where: string, stat = false): { obj: string; entity: EntityModel; public: boolean } | undefined {
    const e = this.model.entity.get(s.entity);
    if (!e) {
      this.d.error(`${where}/entity`, `unknown entity "${s.entity}"${suggest(s.entity, this.model.entity.keys())}`);
      return undefined;
    }
    const pub = !!s.public;
    if (pub && !e.ui.public.length) this.d.error(`${where}/public`, `${e.name} has no public fields (ui.public)`);
    if (!pub) {
      if (scope.roles === undefined) {
        this.d.error(where, `anyone can see this, but ${e.name} rows come from the signed-in API: use "public": true (ui.public fields), or limit the node with \`roles\``);
      } else {
        const blocked = scope.roles.filter((r) => !e.api.list.includes(r));
        if (blocked.length) this.d.error(where, `${blocked.join(', ')} can see this but may not list ${e.name} (api.list: ${e.api.list.join(', ') || 'nobody'})`);
      }
    }
    const parts: string[] = [`entity: ${q(e.name)}`];
    if (pub) parts.push('public: true');
    if (s.filter?.state?.length) {
      if (pub) this.d.error(`${where}/filter/state`, `public lists can't filter by state — restrict the public rows with ${e.name}.publicWhere`);
      if (!e.workflow) this.d.error(`${where}/filter/state`, `${e.name} has no workflow state`);
      for (const [i, st] of s.filter.state.entries()) if (e.states && !e.states.includes(st)) this.d.error(`${where}/filter/state/${i}`, `"${st}" is not a ${e.name} state${suggest(st, e.states)}`);
      parts.push(`state: ${arr(s.filter.state)}`);
    }
    const where_: string[] = [];
    for (const [k, raw] of Object.entries(s.filter?.where ?? {})) {
      const w = `${where}/filter/where/${k}`;
      const fm = e.field.get(k);
      if (!fm) {
        this.d.error(w, `${e.name} has no field "${k}"${suggest(k, e.field.keys())}`);
        continue;
      }
      if (!['enum', 'boolean', 'relation'].includes(fm.type)) this.d.error(w, `lists filter on enum, boolean or relation fields; ${e.name}.${k} is ${fm.type}`);
      if (pub && !e.ui.public.includes(k)) this.d.error(w, `${e.name}.${k} is not public (ui.public)`);
      let js: string;
      if (typeof raw === 'string' && raw.startsWith('$')) {
        const b = this.path(f, raw, scope, w);
        js = b ? (b.ty.k === 'row' || b.ty.k === 'rel' ? `${b.js}?.id` : b.js) : 'undefined';
      } else {
        if (fm.type === 'enum' && !fm.values!.includes(String(raw))) this.d.error(w, `"${raw}" is not one of ${fm.values!.join(', ')}`);
        js = JSON.stringify(raw);
      }
      where_.push(`${prop(k)}: ${js}`);
    }
    if (where_.length) parts.push(`where: { ${where_.join(', ')} }`);
    if (s.sort) {
      const [field] = s.sort.split(':');
      const sortable = pub
        ? ['createdAt', ...e.ui.public.filter((x) => !['text', 'relation'].includes(e.field.get(x)?.type ?? ''))]
        : ['createdAt', 'updatedAt', ...(e.workflow ? ['state'] : []), ...e.fields.filter((x) => x.type !== 'text').map((x) => x.name)];
      if (!sortable.includes(field)) this.d.error(`${where}/sort`, `${e.name} can't be sorted by "${field}" here${suggest(field, sortable)}`);
      parts.push(`sort: ${q(s.sort)}`);
    }
    if (s.limit) parts.push(`limit: ${s.limit}`);
    if (s.range) {
      const df = e.ui.dateField;
      if (!df) this.d.error(`${where}/range`, `${e.name} has no ui.dateField for a date range`);
      else if (pub && !e.ui.public.includes(df)) this.d.error(`${where}/range`, `${e.name}.${df} (its ui.dateField) is not public`);
      let from = 'undefined';
      if (s.range.from !== undefined && s.range.from !== 'today') {
        const b = this.path(f, s.range.from, scope, `${where}/range/from`);
        from = b?.js ?? 'undefined';
      }
      parts.push(`range: { from: ${from}, days: ${s.range.days} }`);
    }
    if (s.period) {
      if (!stat) this.d.error(`${where}/period`, '`period` is for stats; lists take a `range`');
      parts.push(`period: ${q(s.period)}`);
    }
    return { obj: `{ ${parts.join(', ')} }`, entity: e, public: pub };
  }

  // ── actions, forms, wizards ────────────────────────────────────────────────

  button(f: ViewFile, n: Extract<ViewNode, { el: 'button' }>, scope: Scope, where: string): string[] {
    if (scope.interactive) this.d.error(where, 'a button inside a link or a button');
    const inner: Scope = { ...scope, inline: true, interactive: true };
    const kids = this.content(f, n, inner, where);
    const label = n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : [];
    const classes = this.className(f, n.class, n.classIf, scope, where);
    const pendingKids = (busy: string) =>
      n.pendingText === undefined
        ? kids
        : kids.length === 1
          ? [`{${busy} ? ${q(n.pendingText)} : ${unbrace(kids[0])}}`]
          : [`{${busy} ? ${q(n.pendingText)} : (`, ...indent(fragment(kids)), ')}'];
    const a = n.action;
    if (a === 'submit' || a === 'back') {
      const form = scope.form;
      if (!form) {
        this.d.error(`${where}/action`, `a "${a}" button sits in a form or wizard`);
        return [];
      }
      if (a === 'back' && form.handle !== 'w') this.d.error(`${where}/action`, 'a "back" button belongs in a wizard');
      const h = form.handle;
      if (a === 'back') return wrap('button', ['type="button"', `onClick={${h === 'w' ? 'w.back' : 'undefined'}}`, `disabled={${h}.pending}`, ...label, ...classes], kids);
      return wrap('button', ['type="submit"', `disabled={${h}.pending}`, `aria-busy={${h}.pending}`, ...label, ...classes], pendingKids(`${h}.pending`));
    }
    if (a === 'signOut') {
      f.kit.add('useSignOut');
      const body = wrap('button', ['type="button"', 'onClick={() => void signOut()}', ...label, ...classes], kids);
      return [this.component(f, n.name ?? 'signOut', scope, ['const signOut = useSignOut();'], [], body)];
    }
    if (a === 'toggleTheme') {
      f.kit.add('useThemeToggle');
      const body = wrap('button', ['type="button"', 'onClick={toggle}', ...label, ...classes], kids);
      return [this.component(f, n.name ?? 'theme', scope, ['const toggle = useThemeToggle();'], [], body)];
    }
    if ('signInAs' in a) {
      const acct = this.path(f, a.signInAs, scope, `${where}/action/signInAs`);
      if (acct && !(acct.ty.k === 'obj' && acct.ty.key === 'email')) this.d.error(`${where}/action/signInAs`, `${a.signInAs} is not a demo account (each over "$auth.demoAccounts")`);
      f.kit.add('useSignInAs');
      const body = wrap(
        'button',
        ['type="button"', `onClick={() => demo.start(${acct?.js ?? 'undefined'}?.email, ${acct?.js ?? 'undefined'}?.password)}`, 'disabled={demo.pending}', 'aria-busy={demo.pending}', ...label, ...classes],
        pendingKids('demo.pending'),
      );
      return [this.component(f, n.name ?? 'demoSignIn', scope, ['const demo = useSignInAs(v);'], [], body)];
    }
    // a procedure or transition on a record
    const run = this.runAction(f, a, scope, `${where}/action`);
    if (!run) return [];
    if (run.inputs.size && !run.dialogOk) this.d.error(`${where}/action`, `${run.title} needs input (${[...run.inputs.keys()].join(', ')}): use a form`);
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`);
    f.kit.add('useRun');
    const hooks = [`const run = useRun(${run.spec}${done ? `, ${done.obj}` : ''});`];
    const rec = run.record ?? 'null';
    const disable = n.unavailable === 'disable';
    const early = disable ? [] : [`if (!run.allowed(${rec})) return null;`];
    const btn = wrap(
      'button',
      ['type="button"', `onClick={() => run.start(${rec})}`, `disabled={run.pending${disable ? ` || !run.allowed(${rec})` : ''}}`, 'aria-busy={run.pending}', ...label, ...classes],
      pendingKids('run.pending'),
    );
    return [this.component(f, n.name ?? run.name, scope, hooks, early, ['<>', ...indent(btn), '  {run.dialog}', '</>'])];
  }

  /** A procedure or transition: its spec for useRun, the record expression, and its inputs. */
  runAction(
    f: ViewFile,
    a: RunAction,
    scope: Scope,
    where: string,
    inForm = false,
  ): { spec: string; record?: string; recordInput?: string; name: string; title: string; inputs: Map<string, InputInfo>; dialogOk: boolean; note: 'none' | 'optional' | 'required' } | undefined {
    const chosen = a.record?.startsWith('$form.') ? a.record.slice(6) : undefined;
    const recordOf = (path: string | undefined, entity: string | undefined) => {
      if (!path) return undefined;
      if (path.startsWith('$form.')) {
        if (!inForm) {
          this.d.error(`${where}/record`, '$form.<input> is the record of a form or wizard action (a button acts on a row: "$s")');
          return undefined;
        }
        return `x.${path.slice(6)}`;
      }
      const b = this.path(f, path, scope, `${where}/record`);
      if (!b) return undefined;
      const ent = b.ty.k === 'row' || b.ty.k === 'rel' ? b.ty.entity.name : undefined;
      if (entity && ent && ent !== entity) this.d.error(`${where}/record`, `${path} is a ${ent}, but this action runs on ${entity}`);
      if (!ent) this.d.error(`${where}/record`, `${path} is not a record`);
      return b.js;
    };
    if ('procedure' in a) {
      const p = this.model.procedure.get(a.procedure);
      if (!p) {
        this.d.error(`${where}/procedure`, `unknown procedure "${a.procedure}"${suggest(a.procedure, this.model.procedure.keys())}`);
        return undefined;
      }
      if (p.subject && !a.record) this.d.error(`${where}/record`, `${p.name} runs on a ${p.subject}: give "record"`);
      if (!p.subject && a.record) this.d.error(`${where}/record`, `${p.name} is a collection procedure (no record)`);
      this.audience(p.roles, scope, `${p.label}`, where);
      const inputs = this.inputsOf(p.input);
      if (chosen) inputs.set(chosen, { name: chosen, label: humanize(chosen), kind: 'ref', required: true, entity: p.subject });
      return {
        spec: `{ procedure: ${q(p.name)} }`,
        record: recordOf(a.record, p.subject),
        recordInput: chosen,
        name: p.name,
        title: p.label,
        inputs,
        dialogOk: true,
        note: 'none',
      };
    }
    const [wfName, action] = a.transition.split('.');
    const wf = this.model.workflow.get(wfName);
    if (!wf) {
      this.d.error(`${where}/transition`, `unknown workflow "${wfName}"${suggest(wfName, this.model.workflow.keys())}`);
      return undefined;
    }
    const t = wf.transitions.find((x) => x.action === action);
    if (!t) {
      this.d.error(`${where}/transition`, `${wfName} has no transition "${action}"${suggest(action, wf.transitions.map((x) => x.action))}`);
      return undefined;
    }
    if (!t.http) this.d.error(`${where}/transition`, `${wfName}.${action} is system-only (no role may run it)`);
    this.audience(t.roles, scope, t.label, where);
    const inputs = this.inputsOf(t.input);
    if (chosen) inputs.set(chosen, { name: chosen, label: humanize(chosen), kind: 'ref', required: true, entity: wf.subject });
    return {
      spec: `{ transition: ${q(a.transition)} }`,
      record: recordOf(a.record, wf.subject),
      recordInput: chosen,
      name: action,
      title: t.label,
      inputs,
      dialogOk: true,
      note: t.note,
    };
  }

  /** Warn when nobody who can see an action may run it. */
  audience(allowed: string[], scope: Scope, label: string, where: string): void {
    if (scope.roles && !scope.roles.some((r) => allowed.includes(r))) this.d.warn(where, `none of the roles that see this (${scope.roles.join(', ')}) may run "${label}" (${allowed.join(', ')})`);
  }

  inputsOf(input: Record<string, InputField>): Map<string, InputInfo> {
    const out = new Map<string, InputInfo>();
    for (const [name, spec] of Object.entries(input)) {
      const label = spec.label ?? humanize(name);
      if (spec.type === 'card') out.set(name, { name, label, kind: 'card', required: true });
      else if (spec.type === 'ref') out.set(name, { name, label, kind: 'ref', required: !!spec.required, entity: spec.entity });
      else if (spec.type === 'enum') out.set(name, { name, label, kind: 'enum', required: !!spec.required, values: spec.values });
      else if (spec.type === 'enumOf') {
        // an entity field's enum: its values, and the app's labels for them
        const [entity, field] = spec.of.split('.');
        const values = this.model.entity.get(entity)?.field.get(field)?.values;
        if (values) out.set(name, { name, label, kind: 'enum', required: !!spec.required, values, enumLabels: this.deps.enumLabels(entity, field, values) });
        else out.set(name, { name, label, kind: 'string', required: false });
      } else if (spec.type === 'lines') out.set(name, { name, label, kind: 'string', required: false });
      else if (spec.type === 'int') out.set(name, { name, label, kind: 'int', required: !!spec.required, min: spec.min, max: spec.max });
      else out.set(name, { name, label, kind: spec.type, required: 'required' in spec ? !!spec.required : false });
    }
    return out;
  }

  /** The inputs of a form action (auth or run). */
  formInputs(f: ViewFile, a: FormAction, scope: Scope, where: string) {
    const text = this.model.frontend.text ?? {};
    const say = (key: 'auth.email' | 'auth.password') => textFor(key, text, { brand: this.model.frontend.brand.name }, this.model.locale);
    if ('auth' in a) {
      const inputs = new Map<string, InputInfo>([
        ['email', { name: 'email', label: say('auth.email'), kind: 'email', required: true }],
        ['password', { name: 'password', label: say('auth.password'), kind: 'password', required: true }],
      ]);
      if (a.registration !== undefined && a.auth !== 'register') this.d.error(`${where}/registration`, 'only a register form names a "registration"');
      if (a.auth === 'register') {
        const regs = this.model.registrations;
        const reg = a.registration === undefined ? this.model.registration : regs.find((r) => r.name === a.registration);
        if (!reg) {
          if (a.registration === undefined || !regs.length) this.d.error(`${where}/auth`, 'registering needs a "registration" workflow file');
          else this.d.error(`${where}/registration`, `unknown registration "${a.registration}"${suggest(a.registration, regs.map((r) => r.name))} (registrations: ${regs.map((r) => r.name).join(', ')})`);
          return { inputs, call: () => '' };
        }
        const pe = this.model.entity.get(reg.principal);
        for (const [name, spec] of Object.entries(reg.fields)) {
          const fm = pe?.field.get(name);
          const kind = fm ? (SCALAR_KINDS[fm.type] ?? 'string') : 'string';
          inputs.set(name, {
            name,
            label: pe ? this.deps.fieldLabel(pe, name) : humanize(name),
            kind,
            required: !!spec.required,
            values: fm?.values,
            enumLabels: fm?.type === 'enum' && pe ? this.deps.enumLabels(pe.name, name, fm.values!) : undefined,
          });
        }
        const keys = [...inputs.keys()];
        f.kit.add('useRegister');
        // the default sign-up posts to account/register; another one to account/register/<route>
        const route = reg !== this.model.registration ? kebab(reg.name) : undefined;
        return { inputs, hookName: 'register', route, call: (x: string) => `register({ ${keys.map((k) => `${prop(k)}: ${x}.${k}`).join(', ')} })` };
      }
      f.kit.add('useSignIn');
      return { inputs, hookName: 'signIn', call: (x: string) => `signIn(${x}.email, ${x}.password)` };
    }
    const run = this.runAction(f, a, scope, where, true);
    if (!run) return { inputs: new Map<string, InputInfo>(), call: () => '' };
    const inputs = run.inputs;
    if (run.note !== 'none') inputs.set('note', { name: 'note', label: humanize('note'), kind: 'text', required: run.note === 'required' });
    // the chosen record is sent as the action's row, not in its input
    const keys = [...inputs.keys()].filter((k) => k !== 'note' && k !== run.recordInput);
    const value = (x: string, k: string) => (inputs.get(k)?.kind === 'ref' ? `${x}.${k}?.id ?? ${x}.${k}` : `${x}.${k}`);
    f.kit.add('useRun');
    return {
      inputs,
      run,
      call: (x: string, hook: string) =>
        `${hook}.run(${run.record ?? 'null'}, { ${keys.map((k) => `${prop(k)}: ${value(x, k)}`).join(', ')} }${run.note !== 'none' ? `, ${x}.note ?? null` : ''})`,
    };
  }

  form(f: ViewFile, n: Extract<ViewNode, { el: 'form' }>, scope: Scope, where: string): string[] {
    if (scope.form) this.d.error(where, 'a form inside a form or wizard');
    if (scope.inline) this.d.error(where, "a form can't sit inside text");
    const act = this.formInputs(f, n.action, scope, `${where}/action`);
    const form: FormCtx = { handle: 'f', inputs: act.inputs, bound: [], step: 0 };
    const inner: Scope = { ...scope, form, props: [...scope.props.filter((p) => p.name !== 'f'), { name: 'f', type: 'ViewForm' }] };
    const kids = this.content(f, n, inner, where);
    const missing = [...act.inputs.values()].filter((i) => i.required && !form.bound.some((b) => b.name === i.name));
    for (const m of missing) this.d.error(where, `the form never asks for "${m.name}" (${m.label}), which ${'auth' in n.action ? (n.action.auth === 'register' ? 'registration' : 'sign-in') : 'this action'} requires`);
    const required = this.requiredMap(form.bound.map((b) => b.name), act.inputs);
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`);
    const hooks: string[] = [];
    let submit: string;
    if ('auth' in n.action) {
      if (n.action.auth === 'register') {
        const route = 'route' in act ? act.route : undefined;
        const opts = [...(done ? [done.obj.slice(2, -2)] : []), ...(route ? [`route: ${q(route)}`] : [])].filter(Boolean);
        hooks.push(`const register = useRegister(v${opts.length ? `, { ${opts.join(', ')} }` : done ? `, ${done.obj}` : ''});`);
      }
      else hooks.push(`const signIn = useSignIn(v${done?.href ? `, { href: ${done.href} }` : ''});`);
      submit = `(x) => ${act.call('x', '')}`;
    } else {
      hooks.push(`const run = useRun(${act.run?.spec ?? '{ procedure: "" }'});`);
      submit = `(x) => ${act.call('x', 'run')}`;
    }
    f.kit.add('useViewForm');
    f.kitTypes.add('ViewForm');
    const say = 'auth' in n.action ? '' : ', say: run.wording';
    hooks.push(`const f = useViewForm({ required: ${required}, submit: ${submit}${say}${done && !('auth' in n.action) ? `, done: ${done.obj}` : ''} });`);
    const body = wrap('form', ['onSubmit={f.submit}', 'noValidate', ...this.className(f, n.class, n.classIf, scope, where)], kids);
    return [this.component(f, n.name ?? ('auth' in n.action ? n.action.auth : 'form'), scope, hooks, [], body)];
  }

  wizard(f: ViewFile, n: Extract<ViewNode, { el: 'wizard' }>, scope: Scope, where: string): string[] {
    if (scope.form) this.d.error(where, 'a wizard inside a form or wizard');
    // every input any step's action takes
    const inputs = new Map<string, InputInfo>();
    const acts = n.steps.map((st, i) => (st.run ? this.formInputs(f, st.run, scope, `${where}/steps/${i}/run`) : undefined));
    for (const a of acts) for (const [k, v] of a?.inputs ?? []) if (!inputs.has(k)) inputs.set(k, v);
    const form: FormCtx = { handle: 'w', inputs, bound: [], step: 0 };
    const inner: Scope = { ...scope, form, wizard: true, props: [...scope.props.filter((p) => p.name !== 'w'), { name: 'w', type: 'ViewWizard' }] };
    const header = n.header ? this.children(f, n.header, inner, `${where}/header`) : [];
    const stepBodies = n.steps.map((st, i) => {
      form.step = i;
      return this.children(f, st.children, inner, `${where}/steps/${i}/children`);
    });
    // coverage: each run's required inputs are asked for at or before its step
    n.steps.forEach((st, i) => {
      const a = acts[i];
      if (!a) return;
      for (const inp of a.inputs.values()) {
        if (inp.required && !form.bound.some((b) => b.name === inp.name && b.step <= i)) {
          this.d.error(`${where}/steps/${i}/run`, `step "${st.id}" runs an action that needs "${inp.name}" (${inp.label}), but no step up to here asks for it`);
        }
      }
    });
    // each step requires the inputs it holds that its own or any later step's action needs
    const hooks: string[] = [];
    acts.forEach((a, i) => {
      if (!a || !n.steps[i].run) return;
      const run = n.steps[i].run!;
      if ('auth' in run) {
        const route = 'route' in a && a.route ? `, route: ${q(a.route)}` : '';
        hooks.push(run.auth === 'register' ? `const register = useRegister(v, { stay: true${route} });` : 'const signIn = useSignIn(v);');
      }
      else hooks.push(`const run${i} = useRun(${a.run?.spec ?? '{ procedure: "" }'});`);
    });
    const steps = n.steps.map((st, i) => {
      const mine = form.bound.filter((b) => b.step === i).map((b) => b.name);
      const need = new Map<string, InputInfo>();
      acts.forEach((a, j) => {
        if (j < i || !a || !n.steps[j].run) return;
        for (const [k, v] of a.inputs) if (!need.has(k) || (v.required && !need.get(k)!.required)) need.set(k, v);
      });
      const required = this.requiredMap(mine, need);
      const auth = !!st.run && 'auth' in st.run;
      const run = st.run ? (auth ? `(x) => ${acts[i]!.call('x', '')}` : `(x) => ${acts[i]!.call('x', `run${i}`)}`) : undefined;
      const say = st.run && !auth ? `, say: run${i}.wording` : '';
      return `      { id: ${q(st.id)}, title: ${q(st.title)}${st.skip ? `, skip: "signedIn"` : ''}, required: ${required}${run ? `, run: ${run}` : ''}${say} },`;
    });
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`);
    f.kit.add('useWizard');
    f.kit.add('PageLoading');
    f.kitTypes.add('ViewWizard');
    hooks.push([`const w = useWizard(v, {`, '    steps: [', ...steps, '    ],', ...(done ? [`    onDone: ${done.obj},`] : []), '  });'].join('\n'));
    const stepLines: string[] = [];
    n.steps.forEach((st, i) => {
      stepLines.push(`{w.step === ${i + 1} ? (`, ...indent(wrap('form', ['onSubmit={w.submit}', 'noValidate', ...(st.class ? [`className=${q(st.class)}`] : [])], stepBodies[i])), ') : null}');
    });
    const body = wrap('div', this.className(f, n.class, n.classIf, scope, where), [...header, ...stepLines]);
    return [this.component(f, n.name ?? 'wizard', scope, hooks, ['if (!w.ready) return <PageLoading />;'], body)];
  }

  requiredMap(names: string[], inputs: Map<string, InputInfo>): string {
    const parts = [...new Set(names)].filter((k) => inputs.get(k)?.required).map((k) => `${prop(k)}: ${q(inputs.get(k)!.label)}`);
    return `{ ${parts.join(', ')} }`.replace('{  }', '{}');
  }

  onDone(f: ViewFile, d: OnDone | undefined, scope: Scope, where: string): { obj: string; href?: string } | undefined {
    if (!d) return undefined;
    const href = d.to !== undefined ? this.to(f, d.to, scope, `${where}/to`).href : undefined;
    const parts: string[] = [];
    if (href) parts.push(`href: ${href}`);
    if (d.toast !== undefined) parts.push(`toast: ${this.attrText(f, d.toast, scope, `${where}/toast`)}`);
    return { obj: `{ ${parts.join(', ')} }`, href };
  }

  input(f: ViewFile, n: Extract<ViewNode, { el: 'input' }>, scope: Scope, where: string): string[] {
    const form = scope.form;
    if (!form) {
      this.d.error(where, 'an input sits in a form or wizard');
      return [];
    }
    if (scope.interactive) this.d.error(where, 'an input inside a link or a button');
    const info = form.inputs.get(n.name);
    if (!info) {
      this.d.error(`${where}/name`, `"${n.name}" is not an input of this form's action${suggest(n.name, form.inputs.keys())} (inputs: ${[...form.inputs.keys()].join(', ') || 'none'})`);
      return [];
    }
    form.bound.push({ name: n.name, step: form.step });
    const h = form.handle;
    const classes = this.className(f, n.class, n.classIf, scope, where);
    const ph = n.placeholder !== undefined ? [`placeholder={${this.attrText(f, n.placeholder, scope, `${where}/placeholder`)}}`] : [];
    const aria = [...(n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : []), ...(info.required ? ['aria-required'] : [])];
    const auto = n.autoComplete ? [`autoComplete=${q(n.autoComplete)}`] : [];
    if (info.kind === 'card') {
      if (!n.part) {
        this.d.error(`${where}/part`, 'a card input names its part: number, expiry, cvc or name');
        return [];
      }
      return [`<input {...${h}.card(${q(n.name)}, ${q(n.part)})}${spaced([...ph, ...aria, ...classes])} />`];
    }
    if (n.part) this.d.error(`${where}/part`, '`part` is for card inputs');
    if (info.kind === 'ref') this.d.error(where, `"${n.name}" picks a ${info.entity ?? 'record'}: use a choice over it`);
    const kind = n.type ?? defaultType(info);
    const fit: Record<string, InputInfo['kind'][]> = {
      text: ['string', 'text'], email: ['string', 'email'], password: ['password', 'string'], tel: ['string'], url: ['string'],
      textarea: ['text', 'string'], select: ['enum'], checkbox: ['boolean'], number: ['int', 'money'], date: ['date'], datetime: ['datetime'],
    };
    if (!fit[kind]?.includes(info.kind)) this.d.error(`${where}/type`, `type "${kind}" doesn't fit "${n.name}" (${info.kind})`);
    if (kind === 'textarea') return [`<textarea {...${h}.input(${q(n.name)})}${spaced([...(n.rows ? [`rows={${n.rows}}`] : []), ...ph, ...aria, ...classes])} />`];
    if (kind === 'select') {
      const opts = this.enumOptions(f, info, n.name);
      return [`<select {...${h}.input(${q(n.name)})}${spaced([...aria, ...classes])}>`, '  <option value="" />', `  {${opts}.map((o) => (`, '    <option key={o.value} value={o.value}>', '      {o.label}', '    </option>', '  ))}', '</select>'];
    }
    if (kind === 'checkbox') return [`<input type="checkbox" {...${h}.checkbox(${q(n.name)})}${spaced([...aria, ...classes])} />`];
    if (kind === 'number') {
      const bounds = [...(info.min !== undefined ? [`min={${info.min}}`] : []), ...(info.max !== undefined ? [`max={${info.max}}`] : [])];
      return [`<input type="number" {...${h}.number(${q(n.name)})}${spaced([...bounds, ...ph, ...aria, ...classes])} />`];
    }
    if (kind === 'datetime') return [`<input type="datetime-local" {...${h}.datetime(${q(n.name)})}${spaced([...aria, ...classes])} />`];
    const autoDefault = info.kind === 'email' ? ['autoComplete="email"'] : info.kind === 'password' ? [`autoComplete=${q(form.inputs.size > 2 ? 'new-password' : 'current-password')}`] : [];
    return [`<input type=${q(kind)} {...${h}.input(${q(n.name)})}${spaced([...(auto.length ? auto : autoDefault), ...ph, ...aria, ...classes])} />`];
  }

  /** A module constant with an enum input's options (value + manifest label). */
  enumOptions(f: ViewFile, info: InputInfo, name: string): string {
    const id = `${name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase()}_OPTIONS`;
    if (!f.consts.some((c) => c.startsWith(`const ${id} `))) {
      const labels = info.enumLabels ?? {};
      f.consts.push(`const ${id} = [${(info.values ?? []).map((v) => `{ value: ${q(v)}, label: ${q(labels[v] ?? humanize(v))} }`).join(', ')}] as const;`);
    }
    return id;
  }

  choice(f: ViewFile, n: Extract<ViewNode, { el: 'choice' }>, scope: Scope, where: string): string[] {
    const form = scope.form;
    if (!form) {
      this.d.error(where, 'a choice sits in a form or wizard');
      return [];
    }
    const info = form.inputs.get(n.name);
    if (!info) {
      this.d.error(`${where}/name`, `"${n.name}" is not an input of this form's action${suggest(n.name, form.inputs.keys())}`);
      return [];
    }
    form.bound.push({ name: n.name, step: form.step });
    const h = form.handle;
    const group = ['role="radiogroup"', ...(n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : []), ...this.className(f, n.class, n.classIf, scope, where)];
    const option = (alias: string, valueJs: string, keyJs: string, inner: Scope) => {
      const kids = this.children(f, n.option.children, { ...inner, interactive: true }, `${where}/option/children`);
      return wrap('div', [`key={${keyJs}}`, `{...${h}.option(${q(n.name)}, ${valueJs})}`, ...this.className(f, n.option.class, n.option.classIf, inner, `${where}/option`)], kids);
    };
    if (n.source === undefined) {
      if (info.kind !== 'enum') {
        this.d.error(`${where}/source`, `"${n.name}" is not an enum: give the choice a source`);
        return [];
      }
      const opts = this.enumOptions(f, info, n.name);
      const inner = this.bind(scope, n.as, { js: `$${n.as}`, ty: { k: 'obj', fields: { value: { k: 'scalar', t: 'string' }, label: { k: 'scalar', t: 'string' } }, key: 'value' } }, where, '');
      return wrap('div', group, [`{${opts}.map(($${n.as}) => (`, ...indent(option(n.as, `$${n.as}.value`, `$${n.as}.value`, inner)), '))}']);
    }
    if (info.kind !== 'ref') this.d.error(`${where}/source`, `"${n.name}" takes ${info.kind === 'enum' ? 'its enum values (drop the source)' : `a ${info.kind}`}`);
    if (typeof n.source === 'string') {
      const list = this.path(f, n.source, scope, `${where}/source`);
      if (!list || list.ty.k !== 'list') {
        this.d.error(`${where}/source`, `${n.source} is not a list`);
        return [];
      }
      const inner = this.bind(scope, n.as, { js: `$${n.as}`, ty: list.ty.item }, where, '');
      const typed = list.js.startsWith('v.page') ? ': ViewRow' : '';
      if (typed) f.kitTypes.add('ViewRow');
      return wrap('div', group, [`{(${list.js} ?? []).map(($${n.as}${typed}) => (`, ...indent(option(n.as, `$${n.as}`, `$${n.as}.${list.ty.key}`, inner)), '))}']);
    }
    const src = this.source(f, n.source, scope, `${where}/source`);
    if (!src) return [];
    if (info.entity && info.entity !== src.entity.name) this.d.error(`${where}/source`, `"${n.name}" picks a ${info.entity}, not a ${src.entity.name}`);
    info.entity ??= src.entity.name;
    const inner = this.bind(scope, n.as, { js: `$${n.as}`, ty: { k: 'row', entity: src.entity, public: src.public, detail: false } }, where, '');
    f.kit.add('useViewList');
    f.kit.add('ListLoading');
    f.kit.add('ListProblem');
    const body = wrap('div', group, ['{list.rows.map(($' + n.as + ') => (', ...indent(option(n.as, `$${n.as}`, `$${n.as}.id`, inner)), '))}']);
    return [this.component(f, n.name, scope, [`const list = useViewList(${src.obj});`], ['if (list.loading) return <ListLoading />;', 'if (list.error) return <ListProblem error={list.error} />;'], body)];
  }

  errorLine(f: ViewFile, n: Extract<ViewNode, { el: 'error' }>, scope: Scope, where: string): string[] {
    if (!scope.form) {
      this.d.error(where, 'an error line sits in a form or wizard');
      return [];
    }
    const h = scope.form.handle;
    return [`{${h}.error ? <p role="alert"${spaced(this.className(f, n.class, n.classIf, scope, where))}>{${h}.error}</p> : null}`];
  }

  // ── components ─────────────────────────────────────────────────────────────

  /** A local component holding hooks; returns the JSX line that renders it. */
  component(f: ViewFile, hint: string, scope: Scope, hooks: string[], early: string[], body: string[]): string {
    const name = f.name(hint);
    f.kitTypes.add('ViewCtx');
    const props = [{ name: 'v', type: 'ViewCtx' }, ...scope.props];
    for (const p of props) if (p.type.startsWith('View')) f.kitTypes.add(p.type);
    const sig = `{ ${props.map((p) => p.name).join(', ')} }: { ${props.map((p) => `${p.name}: ${p.type}`).join('; ')} }`;
    f.components.push(
      [`function ${name}(${sig}) {`, ...indent(hooks), ...indent(early), '  return (', ...indent(fragment(body), 2), '  );', '}'].join('\n'),
    );
    return `<${name} ${props.map((p) => `${p.name}={${p.name}}`).join(' ')} />`;
  }

  /** A new alias in scope (an each item, a choice option), passed on to child components. */
  bind(scope: Scope, alias: string, b: Bound, where: string, _js: string, group?: { entity: EntityModel; public: boolean }): Scope {
    if (['page', 'params', 'query', 'user', 'form', 'wizard', 'auth', 'now'].includes(alias)) this.d.error(where, `"${alias}" is a reserved name; pick another \`as\``);
    if (scope.vars.has(alias)) this.d.error(where, `"$${alias}" is already in use here; pick another \`as\``);
    const vars = new Map(scope.vars);
    const ty: Ty = group ? { k: 'obj', fields: { key: { k: 'scalar', t: 'string' }, date: { k: 'scalar', t: 'datetime' }, items: { k: 'list', item: { k: 'row', entity: group.entity, public: group.public, detail: false }, key: 'id' } } } : b.ty;
    vars.set(alias, { js: `$${alias}`, ty });
    const type = ty.k === 'obj' && group ? 'ViewDay' : 'ViewRow';
    return { ...scope, vars, props: [...scope.props.filter((p) => p.name !== `$${alias}`), { name: `$${alias}`, type }] };
  }

  // ── paths, templates, conditions ───────────────────────────────────────────

  /** `$root.a.b` → its JS expression and type, or undefined (reported). */
  path(f: ViewFile, path: string, scope: Scope, where: string): Bound | undefined {
    const segs = path.slice(1).split('.');
    const root = segs.shift()!;
    let cur: Bound | undefined;
    const pageOnly = () => {
      if (scope.chrome || !scope.page) {
        this.d.error(where, `$${root} is a page's — a surface chrome has $user and $auth only`);
        return true;
      }
      return false;
    };
    switch (root) {
      case 'page': {
        if (pageOnly()) return undefined;
        const alias = segs.shift();
        const l = alias ? scope.page!.load?.[alias] : undefined;
        if (!alias || !l) {
          this.d.error(where, `"${alias ?? ''}" is not loaded by this page${suggest(alias ?? '', Object.keys(scope.page!.load ?? {}))} (add it to "load")`);
          return undefined;
        }
        const name = 'principal' in l ? l.principal : l.entity;
        const e = this.model.entity.get(name);
        if (!e) return undefined;
        const detail = 'principal' in l ? !!l.detail : true;
        cur = { js: `v.page.${alias}`, ty: { k: 'row', entity: e, public: 'source' in l && l.source === 'public', detail } };
        break;
      }
      case 'params': {
        if (pageOnly()) return undefined;
        const seg = segs.shift() ?? '';
        const target = this.deps.pages.get(scope.page!.id);
        if (!target?.params.includes(seg)) this.d.error(where, `this page's path (${scope.page!.path}) has no [${seg}]`);
        cur = { js: `v.params.${seg}`, ty: { k: 'scalar', t: 'string' } };
        break;
      }
      case 'query': {
        if (pageOnly()) return undefined;
        const seg = segs.shift() ?? '';
        cur = { js: `v.query[${q(seg)}]`, ty: { k: 'scalar', t: 'string' } };
        break;
      }
      case 'user': {
        const seg = segs.shift() ?? '';
        const fields: Record<string, string> = { id: 'string', email: 'string', firstName: 'string', lastName: 'string', fullName: 'string' };
        if (!fields[seg]) {
          this.d.error(where, `$user has id, email, firstName, lastName and fullName${suggest(seg, Object.keys(fields))}`);
          return undefined;
        }
        cur = { js: `v.user?.${seg}`, ty: { k: 'scalar', t: 'string' } };
        break;
      }
      case 'form': {
        const form = scope.form;
        const seg = segs.shift() ?? '';
        if (!form) {
          this.d.error(where, '$form is only inside a form or wizard');
          return undefined;
        }
        const info = form.inputs.get(seg);
        if (!info) {
          this.d.error(where, `"${seg}" is not an input of this form${suggest(seg, form.inputs.keys())}`);
          return undefined;
        }
        const e = info.entity ? this.model.entity.get(info.entity) : undefined;
        const ty: Ty = info.kind === 'ref' ? (e ? { k: 'row', entity: e, public: true, detail: false } : { k: 'any' }) : { k: 'scalar', t: info.kind === 'email' || info.kind === 'password' ? 'string' : info.kind };
        cur = { js: `${form.handle}.values.${seg}`, ty };
        break;
      }
      case 'wizard': {
        if (!scope.wizard) {
          this.d.error(where, '$wizard is only inside a wizard');
          return undefined;
        }
        const seg = segs.shift() ?? '';
        if (seg === 'step' || seg === 'count') cur = { js: `w.${seg}`, ty: { k: 'scalar', t: 'int' } };
        else if (seg === 'steps') {
          const step: Ty = { k: 'obj', fields: { id: { k: 'scalar', t: 'string' }, title: { k: 'scalar', t: 'string' }, index: { k: 'scalar', t: 'int' }, state: { k: 'scalar', t: 'string' } }, key: 'id' };
          cur = { js: 'w.steps', ty: { k: 'list', item: step, key: 'id' } };
        } else {
          this.d.error(where, `$wizard has step, count and steps${suggest(seg, ['step', 'count', 'steps'])}`);
          return undefined;
        }
        break;
      }
      case 'now':
        cur = { js: 'v.now', ty: { k: 'scalar', t: 'datetime' } };
        break;
      case 'auth': {
        const seg = segs.shift() ?? '';
        if (seg !== 'demoAccounts') {
          this.d.error(where, '$auth has demoAccounts');
          return undefined;
        }
        f.kit.add('SPEC');
        const s = (t: string): Ty => ({ k: 'scalar', t });
        const item: Ty = { k: 'obj', fields: { label: s('string'), email: s('string'), password: s('string'), icon: s('string'), description: s('string') }, key: 'email' };
        cur = { js: 'SPEC.auth.demoAccounts', ty: { k: 'list', item, key: 'email' } };
        break;
      }
      default: {
        const b = scope.vars.get(root);
        if (!b) {
          this.d.error(where, `unknown $${root}${suggest(root, [...scope.vars.keys(), 'page', 'params', 'query', 'user', 'form', 'wizard', 'auth'])}`);
          return undefined;
        }
        cur = b;
      }
    }
    let hops = 0;
    for (const seg of segs) {
      const next = this.step(cur!, seg, where, hops);
      if (!next) return undefined;
      if (cur!.ty.k === 'rel') hops++;
      cur = next;
    }
    return cur;
  }

  /** One `.seg` of a path. */
  step(cur: Bound, seg: string, where: string, hops: number): Bound | undefined {
    const ty = cur.ty;
    const js = `${cur.js}?.${seg}`;
    if (ty.k === 'obj') {
      const t = ty.fields[seg];
      if (!t) {
        this.d.error(where, `no "${seg}" here${suggest(seg, Object.keys(ty.fields))} (has ${Object.keys(ty.fields).join(', ')})`);
        return undefined;
      }
      return { js, ty: t };
    }
    if (ty.k === 'day') return undefined;
    if (ty.k === 'list' || ty.k === 'scalar' || ty.k === 'any') {
      if (ty.k !== 'any') this.d.error(where, `can't read "${seg}" of a ${ty.k === 'list' ? 'list' : 'value'}`);
      return ty.k === 'any' ? { js, ty } : undefined;
    }
    const e = ty.entity;
    if (ty.k === 'rel') {
      if (hops >= 1) {
        this.d.error(where, `at most one relation hop (copy the value onto ${e.name} or load it)`);
        return undefined;
      }
      const allowed = ty.public ? (e.ui.public.length ? e.ui.public : e.label) : e.label.filter((x) => x !== 'id');
      if (seg !== 'id' && !allowed.includes(seg)) {
        this.d.error(where, `a related ${e.name} carries only ${['id', ...allowed].join(', ')}${suggest(seg, allowed)}`);
        return undefined;
      }
      return { js, ty: seg === 'id' ? { k: 'scalar', t: 'string' } : this.scalarTy(e, seg) };
    }
    // a row
    const t = this.fieldTy(e, seg, ty.public, where, ty.detail);
    return t ? { js, ty: t } : undefined;
  }

  /** The type of a row's field (or include list), honouring what a public row carries. */
  fieldTy(e: EntityModel, seg: string, pub: boolean, where: string, detail = false): Ty | undefined {
    if (seg === 'id') return { k: 'scalar', t: 'string' };
    if (seg === 'createdAt' || seg === 'updatedAt') {
      if (pub && seg === 'updatedAt') this.d.error(where, `${e.name}.updatedAt is not public`);
      return { k: 'scalar', t: 'datetime' };
    }
    if (seg === 'state' && e.workflow) {
      if (pub && !e.ui.public.includes('state')) this.d.error(where, `${e.name}.state is not public (add "state" to ui.public)`);
      return { k: 'scalar', t: 'state', entity: e, field: 'state' };
    }
    const inc = e.detailInclude[seg];
    if (inc && !e.field.get(seg)?.type.startsWith('rel')) {
      if (!detail) this.d.error(where, `${e.name}.${seg} is a detail include: only a page \`load\` (detail) carries it`);
      const fwd = e.field.get(seg);
      const inv = e.inverses.find((i) => i.name === seg);
      const child = this.model.entity.get(fwd?.type === 'relation' ? fwd.target! : (inv?.source ?? ''));
      if (!child) return undefined;
      return { k: 'list', item: { k: 'row', entity: child, public: pub, detail: false }, key: 'id' };
    }
    const fm = e.field.get(seg);
    if (!fm) {
      this.d.error(where, `${e.name} has no field "${seg}"${suggest(seg, [...e.field.keys(), ...Object.keys(e.detailInclude)])}`);
      return undefined;
    }
    if (pub && !e.ui.public.includes(seg)) this.d.error(where, `${e.name}.${seg} is not public (ui.public) — a public list or page can't show it`);
    if (fm.type === 'relation') {
      const target = this.model.entity.get(fm.target!);
      if (!target || fm.external) {
        this.d.error(where, `${e.name}.${seg} links to a user account, which views can't read`);
        return undefined;
      }
      return { k: 'rel', entity: target, public: pub };
    }
    return this.scalarTy(e, seg, fm);
  }

  scalarTy(e: EntityModel, seg: string, fm: FieldModel | undefined = e.field.get(seg)): Ty {
    return { k: 'scalar', t: fm?.type ?? 'string', entity: e, field: seg };
  }

  /** A template as JSX children on one line: literals as {"…"}, placeholders as formatted expressions. */
  text(f: ViewFile, tpl: string, scope: Scope, where: string): string {
    const parts = this.template(f, tpl, scope, where);
    return parts.map((p) => `{${p}}`).join('') || '{""}';
  }

  /** A template as a JS string expression (attributes). */
  attrText(f: ViewFile, tpl: string, scope: Scope, where: string): string {
    const parts = this.template(f, tpl, scope, where);
    if (!parts.length) return '""';
    return parts.length === 1 && parts[0].startsWith('"') ? parts[0] : parts.join(' + ');
  }

  template(f: ViewFile, tpl: string, scope: Scope, where: string): string[] {
    const out: string[] = [];
    const re = /\{(?:([a-z]+):)?(\$[A-Za-z][A-Za-z0-9_.]*)\}/g;
    let last = 0;
    for (const m of tpl.matchAll(re)) {
      if (m.index! > last) out.push(this.literal(tpl.slice(last, m.index), where));
      const b = this.path(f, m[2], scope, where);
      out.push(b ? this.format(f, b, m[1], where) : '""');
      last = m.index! + m[0].length;
    }
    if (last < tpl.length) out.push(this.literal(tpl.slice(last), where));
    return out;
  }

  literal(s: string, where: string): string {
    if (/[{}]/.test(s)) this.d.error(where, `"${s}" has a brace that is not a placeholder (write {$path} or {fmt:$path})`);
    return q(s);
  }

  /** A path's value as display text, by its type or an explicit formatter. */
  format(f: ViewFile, b: Bound, fmtName: string | undefined, where: string): string {
    f.kit.add('fmt');
    const ty = b.ty;
    const explicit: Record<string, string> = { money: 'money', date: 'date', datetime: 'datetime', time: 'time', weekday: 'weekday', day: 'day', month: 'month', number: 'number', relative: 'relative', raw: 'text' };
    if (fmtName) {
      if (!explicit[fmtName]) {
        this.d.error(where, `unknown formatter "${fmtName}:"${suggest(fmtName, Object.keys(explicit))}`);
        return '""';
      }
      const dateish = ['date', 'datetime', 'time', 'weekday', 'day', 'month', 'relative'].includes(fmtName);
      if (dateish && ty.k === 'scalar' && !['date', 'datetime', 'string', 'any'].includes(ty.t)) this.d.error(where, `"${fmtName}:" formats a date, not a ${ty.t}`);
      // a date-only field stays a calendar date; a moment shows in the viewer's time zone
      if (fmtName === 'date' && ty.k === 'scalar' && ty.t === 'date') return `fmt.dateOnly(${b.js})`;
      return `fmt.${explicit[fmtName]}(${b.js})`;
    }
    if (ty.k === 'rel' || ty.k === 'row') return `fmt.label(${b.js}, ${q(ty.entity.name)})`;
    if (ty.k === 'list' || ty.k === 'obj' || ty.k === 'day') {
      this.d.error(where, "a list or a group can't be shown as text — pick one of its fields");
      return '""';
    }
    if (ty.k === 'any') return `fmt.text(${b.js})`;
    switch (ty.t) {
      case 'money':
        return `fmt.money(${b.js})`;
      case 'int':
        return `fmt.number(${b.js})`;
      case 'date':
        return `fmt.dateOnly(${b.js})`;
      case 'datetime':
        return `fmt.datetime(${b.js})`;
      case 'boolean':
        return `fmt.bool(${b.js})`;
      case 'enum':
        return ty.entity ? `fmt.enum(${q(ty.entity.name)}, ${q(ty.field!)}, ${b.js})` : `fmt.text(${b.js})`;
      case 'state':
        return `fmt.state(${q(ty.entity!.workflow!)}, ${b.js}, v.audience)`;
      default:
        return `fmt.text(${b.js})`;
    }
  }

  /** `class` + `classIf` → a className attribute. */
  className(f: ViewFile, base: string | undefined, conds: ClassIf[] | undefined, scope: Scope, where: string): string[] {
    if (!conds?.length) return base ? [`className=${q(base)}`] : [];
    f.kit.add('cn');
    const parts = [...(base ? [q(base)] : []), ...conds.map((c, i) => `${this.cond(f, c.when, scope, `${where}/classIf/${i}/when`)} && ${q(c.class)}`)];
    return [`className={cn(${parts.join(', ')})}`];
  }

  /** A condition → a JS boolean expression. */
  cond(f: ViewFile, c: ViewCond, scope: Scope, where: string): string {
    if (c === 'signedIn') return '!!v.user';
    if (c === 'signedOut') return 'v.user === null';
    return this.pred(f, c, scope, where);
  }

  pred(f: ViewFile, p: Record<string, unknown>, scope: Scope, where: string): string {
    const parts: string[] = [];
    for (const [k, val] of Object.entries(p)) {
      const w = `${where}/${k}`;
      if (k === 'all' || k === 'any') {
        const inner = (Array.isArray(val) ? val : []).map((x, i) => this.pred(f, x as Record<string, unknown>, scope, `${w}/${i}`));
        parts.push(`(${inner.join(k === 'all' ? ' && ' : ' || ') || 'true'})`);
      } else if (k === 'not') parts.push(`!(${this.pred(f, val as Record<string, unknown>, scope, w)})`);
      else if (k === 'signedIn') parts.push(val ? '!!v.user' : 'v.user === null');
      else if (k.startsWith('$')) {
        const left = this.path(f, k, scope, w);
        if (left) parts.push(this.compare(f, left, val, scope, w));
      } else this.d.error(w, `a condition key is a $path, "signedIn", or all / any / not (got "${k}")`);
    }
    return parts.length > 1 ? parts.join(' && ') : (parts[0] ?? 'true');
  }

  compare(f: ViewFile, left: Bound, val: unknown, scope: Scope, where: string): string {
    if (Array.isArray(val)) return this.op(f, left, 'in', val, scope, where);
    if (val && typeof val === 'object') {
      const ops = Object.entries(val as Record<string, unknown>);
      const known = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'in', 'nin', 'isNull'];
      const out = ops.map(([op, raw]) => {
        if (!known.includes(op)) {
          this.d.error(`${where}/${op}`, `unknown operator "${op}"${suggest(op, known)}`);
          return 'true';
        }
        return this.op(f, left, op, raw, scope, `${where}/${op}`);
      });
      return out.length > 1 ? `(${out.join(' && ')})` : (out[0] ?? 'true');
    }
    return this.op(f, left, 'eq', val, scope, where);
  }

  op(f: ViewFile, left: Bound, op: string, raw: unknown, scope: Scope, where: string): string {
    const ty = left.ty;
    const lhs = ty.k === 'row' || ty.k === 'rel' ? `${left.js}?.id` : left.js;
    if (op === 'isNull') return raw ? `(${left.js} == null)` : `(${left.js} != null)`;
    if (op === 'in' || op === 'nin') {
      const vals = (Array.isArray(raw) ? raw : [raw]).map((x) => this.value(f, ty, x, scope, where));
      const test = `[${vals.join(', ')}].includes(${lhs} as never)`;
      return op === 'in' ? test : `!${test}`;
    }
    const numeric = ty.k === 'scalar' && (ty.t === 'int' || ty.t === 'money');
    const dated = ty.k === 'scalar' && (ty.t === 'date' || ty.t === 'datetime');
    const rhs = this.value(f, ty, raw, scope, where);
    const sym: Record<string, string> = { eq: '===', ne: '!==', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    if (numeric) {
      f.kit.add('num');
      return `num(${lhs}) ${sym[op]} num(${rhs})`;
    }
    if (dated) {
      f.kit.add('ts');
      return `ts(${lhs}) ${sym[op]} ts(${rhs})`;
    }
    if (op !== 'eq' && op !== 'ne') this.d.error(where, `"${op}" compares numbers or dates`);
    return `${lhs} ${sym[op] ?? '==='} ${rhs}`;
  }

  /** A condition operand: a literal (checked against enum and state values) or a $path / $now. */
  value(f: ViewFile, ty: Ty, raw: unknown, scope: Scope, where: string): string {
    // the client's clock, never the server's: see ViewCtx.now
    if (raw === '$now') return 'v.now';
    if (typeof raw === 'string' && raw.startsWith('$')) {
      const b = this.path(f, raw, scope, where);
      if (!b) return 'undefined';
      return b.ty.k === 'row' || b.ty.k === 'rel' ? `${b.js}?.id` : b.js;
    }
    if (ty.k === 'scalar' && (ty.t === 'enum' || ty.t === 'state') && ty.entity) {
      const allowed = ty.t === 'state' ? (ty.entity.states ?? []) : (ty.entity.field.get(ty.field!)?.values ?? []);
      if (!allowed.includes(String(raw))) this.d.error(where, `"${raw}" is not a ${ty.entity.name}.${ty.field}${suggest(String(raw), allowed)}`);
    }
    return JSON.stringify(raw);
  }
}

// ── small printing helpers ────────────────────────────────────────────────────

function arr(xs: readonly string[]): string {
  return `[${xs.map(q).join(', ')}]`;
}

function cls(c: string | undefined): string {
  return c ? ` className=${q(c)}` : '';
}

function spaced(attrs: string[]): string {
  return attrs.length ? ` ${attrs.join(' ')}` : '';
}

/** `<tag …>` with its child lines (one line when the content is a single short line). */
function wrap(tag: string, attrs: string[], kids: string[]): string[] {
  const open = `<${tag}${spaced(attrs)}`;
  if (!kids.length) return [`${open} />`];
  if (kids.length === 1 && !kids[0].includes('\n') && open.length + kids[0].length + tag.length < 140) return [`${open}>${kids[0]}</${tag}>`];
  return [`${open}>`, ...indent(kids), `</${tag}>`];
}

/** Child lines as one JSX expression (a fragment when there are several). */
function fragment(lines: string[]): string[] {
  if (!lines.length) return ['null'];
  const first = lines[0];
  const element = first.startsWith('<') && !first.startsWith('<>');
  const single =
    element &&
    (lines.length === 1 || (lines.slice(1, -1).every((l) => l === '' || l.startsWith(' ')) && lines[lines.length - 1].startsWith('</')));
  return single ? lines : ['<>', ...indent(lines), '</>'];
}

/** `{expr}` child → `expr` (for a ?: branch or a prop). */
function unbrace(line: string): string {
  return line.startsWith('{') && line.endsWith('}') && !line.startsWith('{"') ? line.slice(1, -1) : line.startsWith('{"') ? `<>${line}</>` : line;
}

function defaultType(info: InputInfo): string {
  switch (info.kind) {
    case 'email':
      return 'email';
    case 'password':
      return 'password';
    case 'text':
      return 'textarea';
    case 'int':
    case 'money':
      return 'number';
    case 'boolean':
      return 'checkbox';
    case 'enum':
      return 'select';
    case 'date':
      return 'date';
    case 'datetime':
      return 'datetime';
    default:
      return 'text';
  }
}

/** Compile every view page, surface chrome and the 404 view of the app. */
export function compileViews(model: AppModel, d: Diagnostics, deps: ViewDeps): ViewOutput {
  const c = new Compiler(model, d, deps);
  const fe = model.frontend;
  const files: { path: string; contents: string }[] = [];
  const blocks = new Map<string, Json[]>();
  const route = (surface: string, path: string) => {
    const segs = path.split('/').filter(Boolean);
    return `web/src/app/(${surface})/${segs.length ? `${segs.join('/')}/` : ''}page.tsx`;
  };
  for (const p of fe.pages) {
    if (!p.view) continue;
    const out = c.page(p);
    blocks.set(p.id, out.blocks);
    files.push({ path: route(p.surface, p.path), contents: out.route }, { path: `web/src/app-gen/views/pages/${p.id}.tsx`, contents: out.file });
  }
  let publicChrome: { surface: string; name: string } | undefined;
  for (const [id, s] of Object.entries(fe.surfaces)) {
    if (!s.chrome) continue;
    const out = c.chrome(id, s.chrome);
    files.push({ path: `web/src/app/(${id})/layout.tsx`, contents: out.layout }, { path: `web/src/app-gen/views/chrome/${id}.tsx`, contents: out.file });
    if (s.access === 'public' && s.layout === 'storefront' && !publicChrome) publicChrome = { surface: id, name: out.name };
  }
  if (fe.notFound || publicChrome) {
    const nf = c.notFound(fe.notFound, publicChrome);
    files.push({ path: 'web/src/app/not-found.tsx', contents: nf.route });
    if (nf.file) files.push({ path: 'web/src/app-gen/views/pages/_not-found.tsx', contents: nf.file });
  }
  // fragments nobody uses
  const used = JSON.stringify([fe.pages.map((p) => p.view), Object.values(fe.surfaces).map((s) => s.chrome), fe.notFound, fe.views]);
  for (const name of Object.keys(fe.views ?? {})) {
    if (!used.includes(`"view":"${name}"`)) d.warn(`${model.manifestFile}#/frontend/views/${name}`, `view fragment "${name}" is never used`);
  }
  return { files, blocks };
}
