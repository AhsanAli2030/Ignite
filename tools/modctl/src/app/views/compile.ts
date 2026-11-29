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
import { calculationInputs } from '../behaviour-lint';
import { expandRoles, humanize, kebab, rolesOf, serverMade, type AppModel, type EntityModel, type FieldModel } from '../model';
import { ViewChildrenSchema, type BlockSpec, type InputField, type PageSpec } from '../schema';
import { textFor } from '../text';
import type { ChromeSpec, ClassIf, FieldOverride, FormAction, Initial, OnDone, ParamFragment, RunAction, ViewChild, ViewCond, ViewNode, ViewSource, ViewTo, WizardStep } from './types';
import { twJoin } from './tw';
import { CHROME_BLOCKS, FRAMES, HEADER_LINKS_MAX, SIDE_MENU_ADVICE, TABS_LINKS_MAX, handRolledRail, offsetMain, presetLayout, type FrameSpec } from './chrome-lint';
import { WIDGETS, type Prop as WidgetProp, type WidgetEl, type WidgetSpec } from './widgets';

/** The look of a form's submit button that has none of its own: the same as the kit's own form button (`el-field.tsx`). */
const SUBMIT_LOOK = 'ds-shape inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60';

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
  /** a query form's list input (an entity enum with `multiple`): the value is a list */
  multiple?: boolean;
  /** V2: an entity field of a richer type (or a many-to-many list): what the shared control needs, as JS (KindInfo) */
  rich?: string;
  /** what `$form.<input>` reads as, when the kind alone doesn't say (a decimal, a list) */
  scalar?: string;
}

/** The kit's own button looks (`el-field.tsx`), for a submit or back button written with no class. */
const BUTTON_SUBMIT = 'ds-shape inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60';
/** A button's own classes that give it a look of its own: a fill, a border, an underline, a named style or the kit's classes. */
const LOOKS_STYLED = /(^|\s)(@|bg-|border|underline|ds-|btn|button)/;
const BUTTON_BACK = 'ds-shape inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background px-5 text-sm font-medium text-foreground transition hover:bg-muted';

interface FormCtx {
  handle: 'f' | 'w';
  /** where `$form.<input>` reads from when not the form's own values (`x` inside its submit and required checks) */
  values?: string;
  /** V15/V20: a field's conditions, as JS reading the values at FORM_VALUES */
  conds?: Map<string, { when?: string; requiredWhen?: string }>;
  /** V2: the record an edit form changes (its files are checked against it), as JS */
  record?: string;
  /** V2: fields the form names that were refused already (no second "not an input" for them) */
  refused?: Set<string>;
  /** every input any of the form's actions takes, by name */
  inputs: Map<string, InputInfo>;
  /** inputs bound so far, in order, with the wizard step they sit in */
  bound: { name: string; step: number }[];
  /** wizard: current step index while compiling a step */
  step: number;
  /** wizard: the steps holding a submit button (a step with its own children goes on only through one) */
  submits?: Set<number>;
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
  /** the direct children of a node with `motion: "stagger"`: each is one of its items */
  staggerItem?: boolean;
  page?: PageSpec;
  /** fragments being expanded (cycle check) */
  using: string[];
}

/** A view page's container by its `layout`, unless the design gives its own (design.page). */
const PAGE_SHELL = {
  wide: 'mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8',
  narrow: 'mx-auto w-full max-w-3xl px-4 py-10 sm:px-6',
};

/**
 * `accent` in an app's own classes is its brand accent (design.colors.accent). The kit's `accent` utility is
 * its hover surface — the same colour as `muted` — so `bg-accent`, `text-accent/80` or `hover:border-accent` in a
 * view, a named style or an element preset compile to the brand accent, `--ds-accent`, instead of turning pale.
 */
const ACCENT_TOKEN = /^((?:[a-z0-9-]+:)*)(bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|divide|caret|placeholder|shadow)-accent(\/\d+)?$/;
const ACCENT_COLOR = new Set(['bg', 'fill', 'stroke', 'from', 'via', 'to']); // utilities whose value is only ever a colour
/** `text-display`, `text-title` and `text-lede`: the type that follows the screen (design.css), by name in a view. */
const TYPE_SIZE = /(?:^|\s|:)text-(?:display|title|lede)(?:\s|$)/;
const TYPE_FEEL: Record<'display' | 'title' | 'lede', [string, string]> = { display: ['1.02', '-0.025em'], title: ['1.12', '-0.015em'], lede: ['1.45', ''] };
function brandAccent(classes: string): string {
  if (TYPE_SIZE.test(classes)) classes = classes.replace(/(^|\s)((?:[a-z0-9-]+:)*)text-(display|title|lede)(?=\s|$)/g, (_m, gap: string, v: string, size: 'display' | 'title' | 'lede') => {
    const [lead, track] = TYPE_FEEL[size];
    return `${gap}${v}text-[length:var(--type-${size})] ${v}leading-[${lead}]${track ? ` ${v}tracking-[${track}]` : ''}`;
  });
  if (!classes.includes('accent')) return classes;
  return classes
    .split(/(\s+)/)
    .map((tok) => {
      const m = ACCENT_TOKEN.exec(tok);
      return m ? `${m[1]}${m[2]}-[${ACCENT_COLOR.has(m[2]) ? '' : 'color:'}var(--ds-accent)]${m[3] ?? ''}` : tok;
    })
    .join('');
}

/**
 * The palette's foreground utilities are kebab-case (`text-muted-foreground`, FORMAT §4.7), but the keys the look is written in
 * are camelCase (`mutedForeground`), and the model carries one into a class now and then. `text-primaryForeground` is no utility,
 * so the text keeps the inherited colour: a dark label on a blue button. Every class string is spelled right here, whatever is around
 * the utility: variants (plain, `data-[state=on]:`, `[&_svg]:`, `[&:hover]:`), an important mark (`!text-…` or `text-…!`), an opacity
 * (`/80`, `/[.8]`), a side or an offset (`border-b-`, `ring-offset-`). The key stays a lower-case word, so `text-sidebarPrimaryForeground` and
 * `text-xForegroundy` are left as written.
 */
const CAMEL_FOREGROUND = /^(!?(?:bg|text|border(?:-[xytblrse])?|ring(?:-offset)?|outline|fill|stroke|from|via|to|decoration|divide|caret|placeholder|shadow|accent)-)([a-z]+)Foreground((?:\/(?:[\w.]+|\[[^\]]*\]|\([^)]*\)))?!?)$/;
/** Where a class token's utility starts: after the last `:` outside brackets (a variant such as `has-[:checked]:` has its own). */
function utilityAt(tok: string): number {
  let depth = 0, at = 0;
  for (let i = 0; i < tok.length; i++) {
    const c = tok[i];
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    else if (c === ':' && depth === 0) at = i + 1;
  }
  return at;
}
export function paletteCase(classes: string): string {
  if (!classes.includes('Foreground')) return classes;
  return classes.split(/(\s+)/).map((tok) => {
    const at = utilityAt(tok);
    return tok.slice(0, at) + tok.slice(at).replace(CAMEL_FOREGROUND, '$1$2-foreground$3');
  }).join('');
}

/** Path roots a view may not rebind (each `as`, fragment params). */
/** Roots a spec's own names (fragment params, `as`, `let`) may not take. `state` isn't one: a local `state` (a board column's workflow state) simply hides the page's `$state` inside it. */
const RESERVED_ROOTS = ['page', 'params', 'query', 'user', 'form', 'wizard', 'auth', 'now', 'result'];
const PHRASING = new Set(['span', 'strong', 'em', 'small', 's', 'time', 'code', 'br', 'label']);
const INLINE_PARENT = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'span', 'label', 'strong', 'em', 'small', 's', 'time', 'code', 'summary']);
const VOID = new Set(['hr', 'br']);
/** What can move as a whole: blocks, never a table's parts, inline text or a form's controls. */
const MOTION_TAGS = new Set(['section', 'div', 'article', 'aside', 'header', 'footer', 'nav', 'main', 'figure', 'ul', 'ol', 'li', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'dl']);
/** For public and customer pages only: a working screen doesn't perform. */
const PUBLIC_ONLY = new Set(['splitText', 'marquee', 'countUp', 'imageReveal', 'pattern', 'grain', 'gradientField', 'imageCompare', 'shaderField', 'featureGrid', 'ctaBand', 'priceTable', 'compareTable', 'testimonials', 'teamGrid', 'logoWall', 'timeline']);
const SCALAR_KINDS: Record<string, InputInfo['kind']> = { string: 'string', text: 'text', int: 'int', money: 'money', boolean: 'boolean', date: 'date', datetime: 'datetime', enum: 'enum' };

/** Stands for a form's values in a compiled condition, until it is known whether render (f.values) or submit (x) reads it. */
const FORM_VALUES = '__FORM_VALUES__';
const q = (s: string) => JSON.stringify(s);
const pascal = (s: string) => s.replace(/(^|[-_ ])([a-z0-9])/g, (_, __, c: string) => c.toUpperCase()).replace(/[^A-Za-z0-9]/g, '');
const indent = (lines: string[], n = 1) => lines.map((l) => (l ? `${'  '.repeat(n)}${l}` : l));
const identOk = (s: string) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s);
const prop = (k: string) => (identOk(k) ? k : q(k));
/** A JS object literal from its keys and values, each key once (a Map can't hold one twice); undefined when empty. */
const objectOf = (parts: Map<string, string>) => (parts.size ? `{ ${[...parts].map(([k, js]) => `${prop(k)}: ${js}`).join(', ')} }` : undefined);

/** What compiling one widget learns along the way (for its cross-prop checks). */
interface WidgetCtx {
  f: ViewFile;
  scope: Scope;
  where: string;
  el: WidgetEl;
  formUsed: boolean;
  rowScope?: Scope;
  rowAs?: string;
  /** entity sources by prop name */
  sources?: Record<string, { entity: EntityModel; public: boolean }>;
  /** record-valued props by name: their entity */
  rows?: Record<string, EntityModel>;
  /** action props by name: their inputs */
  runs?: Record<string, Map<string, InputInfo>>;
}

const prop_ = (k: string) => (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(k) ? k : JSON.stringify(k));

/** The fastest `live` of any list over each table in these nodes. */
function liveByEntity(nodes: unknown): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const { source, live } = n as { source?: { entity?: string }; live?: number };
    if (typeof live === 'number' && source?.entity) out.set(source.entity, Math.min(out.get(source.entity) ?? live, live));
    Object.values(n).forEach(walk);
  };
  walk(nodes);
  return out;
}

/** One generated file: its imports, module constants and components. */
class ViewFile {
  readonly kit = new Set<string>();
  readonly kitTypes = new Set<string>();
  /** kit elements by module (runtime/web/el-<module>.tsx): one import each, so a page loads only what it uses */
  readonly els = new Map<string, Set<string>>();
  readonly icons = new Set<string>();
  readonly consts: string[] = [];
  readonly components: string[] = [];
  readonly blocks: Json[] = [];
  /** How often this page's lists refresh, by table: a count beside a live list keeps up with it. */
  liveFor = new Map<string, number>();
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
    for (const [mod, names] of [...this.els].sort(([a], [b]) => a.localeCompare(b))) lines.push(`import { ${[...names].sort().join(', ')} } from '@/appkit/el-${mod}';`);
    lines.push('');
    for (const c of this.consts) lines.push(c, '');
    for (const c of [...head, ...this.components]) lines.push(c, '');
    return `${lines.join('\n').replace(/\n+$/, '')}\n`;
  }
}


/** What the browser proof calls an action: a procedure's name, or "workflow.action". */
function actionKey(a: unknown): string | undefined {
  if (!a || typeof a !== 'object') return undefined;
  const x = a as { procedure?: string; transition?: string };
  return x.procedure ?? x.transition;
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

  // ── named styles ───────────────────────────────────────────────────────────

  /**
   * A class string with its `@name` tokens replaced by the design's named styles (frontend.design.styles), which
   * may use other styles. Tailwind's own `@container` and `@sm:` style variants are left alone.
   */
  styleClass(value: string, where: string, stack: string[] = []): string {
    value = paletteCase(brandAccent(value));
    if (!value.includes('@')) return value;
    const styles = this.model.frontend.design?.styles ?? {};
    // each style's classes, in place; then later classes win where they clash with earlier ones (tailwind-merge)
    const segments = value
      .split(/\s+/)
      .filter(Boolean)
      .map((tok) => {
        if (!tok.startsWith('@') || tok.includes(':') || tok.includes('/') || tok.startsWith('@container')) return tok;
        const name = tok.slice(1);
        const style = styles[name];
        if (style === undefined) {
          const known = Object.keys(styles);
          this.d.error(where, known.length ? `unknown style "${tok}"${suggest(name, known)} (frontend.design.styles)` : `"${tok}" names a style, but frontend.design.styles defines none`);
          return '';
        }
        if (stack.includes(name)) {
          this.d.error(`${this.W}#/frontend/design/styles/${name}`, `style "@${name}" uses itself (${[...stack, name].map((s) => `@${s}`).join(' → ')})`);
          return '';
        }
        return this.styleClass(style, `${this.W}#/frontend/design/styles/${name}`, [...stack, name]);
      })
      .filter(Boolean);
    return twJoin(...segments);
  }

  /** A view tree with every class string's named styles expanded: `class`, `main`, `classIf` keys, `parts` values. */
  styled<T>(tree: T, where: string): T {
    const walk = (x: unknown, at: string): unknown => {
      if (Array.isArray(x)) return x.map((v, i) => walk(v, `${at}/${i}`));
      if (!x || typeof x !== 'object') return x;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
        if ((k === 'class' || k === 'main') && typeof v === 'string') out[k] = this.styleClass(v, `${at}/${k}`);
        else if (k === 'classIf' && v && typeof v === 'object' && !Array.isArray(v)) {
          out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([c, cond]) => [this.styleClass(c, `${at}/classIf`), cond]));
        } else if (k === 'parts' && v && typeof v === 'object' && !Array.isArray(v)) {
          out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([p, c]) => [p, typeof c === 'string' ? this.styleClass(c, `${at}/parts/${p}`) : c]));
        } else out[k] = walk(v, `${at}/${k}`);
      }
      return out;
    };
    return walk(tree, where) as T;
  }

  // ── chrome blocks seen together ────────────────────────────────────────────

  /**
   * A header's (or footer's) chrome blocks as one group: a `mobileNav` with no links of its own takes the group's
   * `navLinks` (so they are written once), and links hidden on phones need a way in there. Mutates the styled tree.
   */
  headerGroup(tree: unknown, where: string, surface?: string): void {
    const navs: { node: Json; at: string; inSide: boolean }[] = [];
    const mobiles: Json[] = [];
    let drawer = false;
    const walk = (n: unknown, at: string, inMobile: boolean, inSide: boolean): void => {
      if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${at}/${i}`, inMobile, inSide));
      if (!n || typeof n !== 'object') return;
      const o = n as Json;
      if (o.el === 'navLinks' && !inMobile) navs.push({ node: o, at, inSide });
      if (o.el === 'mobileNav') mobiles.push(o);
      // a tabBar is on phones too (along the bottom): it carries the area's sections there
      if (o.el === 'siteHeader' || (o.el === 'menu' && o.kind === 'drawer') || o.el === 'tabBar') drawer = true;
      for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') walk(v, `${at}/${k}`, inMobile || o.el === 'mobileNav', inSide || o.el === 'sideBar');
    };
    walk(tree, where, false, false);
    const eff = navs.map((x) => ({ ...x, e: this.withPreset(x.node) }));
    const seen = new Set<string>();
    const links = eff
      .flatMap((x) => (Array.isArray(x.e.links) ? (x.e.links as Json[]) : []))
      .filter((l) => {
        const k = `${JSON.stringify(l?.to)}|${l?.label}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    const menu = eff.find((x) => typeof x.e.menu === 'string')?.e.menu;
    for (const m of mobiles) {
      const me = this.withPreset(m);
      if (me.links !== undefined || me.menu !== undefined) continue;
      if (links.length) m.links = links;
      else if (menu) m.menu = menu;
    }
    const labels = new Map<string, string>();
    for (const x of eff) {
      // a sideBar is hidden on phones, and its links with it
      const phone = x.inSide ? 'hide' : (x.e.phone ?? (x.e.variant === 'list' ? 'show' : 'hide'));
      if (phone === 'hide' && !mobiles.length && !drawer) {
        this.d.error(
          x.at,
          x.inSide
            ? 'a sideBar is hidden on phones: put a `mobileNav` in this header (it takes the sideBar\'s links), in a bar shown below md'
            : 'on phones these links are hidden (phone: "hide", the default for a row): put a `mobileNav` in this header (it takes these links), or set phone: "scroll" | "show"',
        );
      }
      if (surface && !x.inSide && x.e.variant !== 'list') this.headerFits(x.e, x.at, surface);
      const label = typeof x.e.label === 'string' ? x.e.label : x.e.menu ? '#section' : '#main';
      if (labels.has(label)) this.d.warn(x.at, `two navLinks here have the same name (also ${labels.get(label)!.split('#')[1]}): give each its own \`label\``);
      else labels.set(label, x.at);
    }
  }

  /**
   * A row of links in a header holds a handful. How many does each person who can see this area get? Staff and customer areas
   * with more than HEADER_LINKS_MAX for anyone are side menus; a public area's header just warns (the row folds the rest into
   * a "More" menu, and a side menu isn't how a public site is laid out).
   */
  private headerFits(nav: Json, at: string, surfaceId: string): void {
    const surface = this.model.frontend.surfaces[surfaceId];
    if (!surface) return;
    const open = surface.access === 'public';
    const roles = open ? [''] : rolesOf(this.model, surface.access);
    const can = (expr: unknown, role: string): boolean => {
      if (typeof expr === 'string' ? !expr : !Array.isArray(expr) || !expr.length) return true;
      return role !== '' && (typeof expr === 'string' ? expandRoles(expr, this.model.groups) : (expr as string[])).includes(role);
    };
    const count = (role: string): number => {
      if (typeof nav.menu === 'string') {
        const sections = (this.model.frontend.menus ?? {})[nav.menu] ?? [];
        return sections.filter((s) => can(s.roles, role)).reduce((n, s) => n + s.items.filter((i) => can(i.roles, role)).length, 0);
      }
      return (Array.isArray(nav.links) ? (nav.links as Json[]) : []).filter((l) => can(l.roles, role)).length;
    };
    let worst = { role: '', n: 0 };
    for (const r of roles) {
      const n = count(r);
      if (n > worst.n) worst = { role: r, n };
    }
    // a frame that holds fewer (a narrow column) says so; a row of tabs holds a few more
    const frameMost = (FRAMES as Record<string, FrameSpec>)[(surface.chrome as { frame?: string } | undefined)?.frame ?? '']?.links ?? Infinity;
    const most = Math.min(nav.variant === 'tabs' ? TABS_LINKS_MAX : HEADER_LINKS_MAX, frameMost);
    if (worst.n <= most) return;
    const who = open ? 'a visitor' : worst.role;
    const msg = `${surfaceId}: ${who} sees ${worst.n} links in this ${nav.variant === 'tabs' ? 'row of tabs' : 'header row'}, and it holds at most ${most}`;
    if (open) this.d.warn(at, `${msg}: the rest go into a "More" menu; fewer links read better`);
    else this.d.error(at, `${msg}: ${SIDE_MENU_ADVICE}`);
  }

  /** Each outermost `header` / `headerBar` of a page's view is a header group (a gallery of headers, a page's own bar). */
  pageHeaders(tree: unknown, where: string): void {
    const walk = (n: unknown, at: string): void => {
      if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${at}/${i}`));
      if (!n || typeof n !== 'object') return;
      const o = n as Json;
      if (o.el === 'header' || o.el === 'headerBar') return this.headerGroup(o, at);
      for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') walk(v, `${at}/${k}`);
    };
    walk(tree, where);
  }

  /**
   * What a surface's chrome must still give people, whatever it looks like: a way to their account and to sign
   * out where they are signed in, a way to sign in on the public site, and the footer data the manifest sets.
   */
  chromeChecks(): void {
    const fe = this.model.frontend;
    // presets apply to every area's chrome, and each area arranges its own: layout belongs on the use
    const presets = (fe.design?.elements ?? {}) as Record<string, Json>;
    for (const b of CHROME_BLOCKS) {
      const p = presets[b];
      if (!p) continue;
      const layout = [...presetLayout(p.class), ...presetLayout(p.parts?.root)];
      if (layout.length) {
        this.d.warn(
          `${this.W}#/frontend/design/elements/${b}`,
          `chrome blocks are arranged per area, so their presets carry type and colour only: move ${layout.slice(0, 4).map((c) => `\`${c}\``).join(', ')} onto the ${b} where it is used`,
        );
      }
    }
    const views = (fe.views ?? {}) as Record<string, Json>;
    const collect = (n: unknown, out: Json[], seen: Set<string>): Json[] => {
      if (Array.isArray(n)) n.forEach((x) => collect(x, out, seen));
      else if (n && typeof n === 'object') {
        const o = n as Json;
        if (typeof o.el === 'string') out.push(o);
        if (o.el === 'use' && typeof o.view === 'string' && !seen.has(o.view)) {
          seen.add(o.view);
          const frag = views[o.view];
          collect(Array.isArray(frag) ? frag : frag?.children, out, seen);
        }
        for (const v of Object.values(o)) if (v && typeof v === 'object') collect(v, out, seen);
      }
      return out;
    };
    const signIn = fe.auth?.signInPage;
    const gated = Object.values(fe.surfaces).some((s) => s.access !== 'public');
    const chromes = Object.entries(fe.surfaces).filter(([, s]) => s.chrome);
    let anyFooter = false;
    let siteFooter = false;
    const used = new Set<string>();
    for (const [id, s] of chromes) {
      const at = `${this.W}#/frontend/surfaces/${id}/chrome`;
      const header = collect(s.chrome!.header ?? [], [], new Set());
      const footer = collect(s.chrome!.footer ?? [], [], new Set());
      const all = [...header, ...footer];
      for (const n of all) used.add(n.el);
      if (s.chrome!.footer?.length) anyFooter = true;
      if (all.some((n) => n.el === 'siteFooter')) siteFooter = true;
      const account = all.some(
        (n) =>
          n.el === 'accountMenu' ||
          (n.el === 'siteHeader' && n.account) ||
          (n.el === 'mobileNav' && n.account !== false) ||
          (n.el === 'button' && n.action === 'signOut'),
      );
      if (s.access !== 'public' && !account && !all.some((n) => n.el === 'tabBar' && n.account !== false)) this.d.warn(at, "people signed in here can't reach their account or sign out: add an `accountMenu` (navbar.account) or a `mobileNav`");
      // a dualSide is hidden on phones, like a sideBar: its sections need a way in there
      if (all.some((n) => n.el === 'dualSide') && !all.some((n) => n.el === 'mobileNav' || n.el === 'tabBar')) this.d.error(at, 'a dualSide is hidden on phones: put a `mobileNav` (menu: its menu) in a bar shown below md, or a `tabBar`');
      this.frameChecks(id, s.chrome!, header, at);
      if (s.access === 'public' && gated && signIn && !account) {
        const toSignIn = (to: unknown) => to === signIn || (to && typeof to === 'object' && (to as Json).page === signIn);
        const link = all.some((n) => (n.el === 'a' && toSignIn(n.to)) || (n.el === 'siteHeader' && JSON.stringify(n.actions ?? []).includes(`"${signIn}"`)));
        if (!link) this.d.warn(at, "visitors can't find sign-in here: add an `accountMenu`, or a link to the sign-in page");
      }
    }
    if (anyFooter && !siteFooter) {
      const at = `${this.W}#/frontend/footer`;
      if (fe.footer?.social?.length && !used.has('socialLinks')) this.d.warn(`${at}/social`, 'footer.social is set but no footer draws it: add a `socialLinks`');
      if (fe.footer?.columns?.length && !used.has('footerLinks')) this.d.warn(`${at}/columns`, 'footer.columns is set but no footer draws them: add a `footerLinks`');
    }
  }

  /**
   * An area that names its frame (`chrome.frame`) is drawn as that frame: the blocks the frame is made of are there (at
   * the top level of the header for the side and bottom bars, with the variant the frame means), and none it never has.
   * A launcher frame's home is the page of tiles people start from.
   */
  private frameChecks(surfaceId: string, ch: ChromeSpec, header: Json[], at: string): void {
    if (!ch.frame) return;
    const f = (FRAMES as Record<string, FrameSpec>)[ch.frame];
    if (!f) return;
    const top = ((ch.header ?? []) as unknown[]).filter((n): n is Json => !!n && typeof n === 'object');
    const TOP = new Set(['sideBar', 'dualSide', 'tabBar']);
    const variantOf = (n: Json): string => {
      const v = this.withPreset(n).variant;
      return typeof v === 'string' ? v : ((WIDGETS as Record<string, WidgetSpec>)[n.el]?.variants[0] ?? '');
    };
    for (const need of f.needs) {
      const pool = TOP.has(need.el) ? top : header;
      const hits = pool.filter((n) => n.el === need.el);
      const ok = hits.some((n) => (!need.variant || need.variant.includes(variantOf(n))) && (!need.show || this.withPreset(n).show === need.show));
      if (ok) continue;
      const how = [need.variant ? `variant ${need.variant.map((v) => `"${v}"`).join(' or ')}` : '', need.show ? `show "${need.show}"` : ''].filter(Boolean).join(', ');
      this.d.error(`${at}/frame`, `a "${ch.frame}" frame (${f.about}) has a \`${need.el}\`${how ? ` (${how})` : ''}${TOP.has(need.el) ? ' at the top level of its header' : ' in its header'}${hits.length ? `: this one is "${variantOf(hits[0])}"` : ''}`);
    }
    for (const el of f.never) if (header.some((n) => n.el === el)) this.d.error(`${at}/frame`, `a "${ch.frame}" frame (${f.about}) has no \`${el}\`: that is another frame`);
    if (ch.frame === 'launcher') {
      const s = this.model.frontend.surfaces[surfaceId];
      const home = this.model.frontend.pages.find((p) => p.id === s?.home);
      if (home && !JSON.stringify(home.view ?? home.blocks ?? []).includes('"launcher"')) this.d.error(`${at}/frame`, `a "launcher" frame starts from a page of its sections: put a \`launcher\` on its home page "${home.id}"`);
    }
  }

  // ── keeping specs small ────────────────────────────────────────────────────

  /**
   * Markup that re-creates what the kit already draws: a warning each (the first few, then a count), naming the
   * element or key to use instead. A spec that says *what* a thing is costs a fraction of one that draws it.
   */
  lintMarkup(): void {
    const fe = this.model.frontend;
    const hits = new Map<string, string[]>();
    const hit = (kind: string, where: string) => {
      if (!hits.has(kind)) hits.set(kind, []);
      hits.get(kind)!.push(where);
    };
    const els = (n: Json) => (Array.isArray(n?.children) ? (n.children as Json[]) : []).filter((c) => c && typeof c === 'object');
    const walk = (n: Json, at: string, chrome: boolean) => {
      if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${at}/${i}`, chrome));
      if (!n || typeof n !== 'object') return;
      const kids = els(n);
      if (n.el === 'details' && kids.some((k) => k.el === 'summary')) hit('accordion', at);
      if (n.el === 'label' && kids.some((k) => k.el === 'input')) hit('field', at);
      if (n.el === 'table') hit('dataTable', at);
      if (chrome && n.el === 'menu' && JSON.stringify(n).includes('"signOut"')) hit('accountMenu', at);
      else if (chrome && n.el === 'menu' && n.kind === 'drawer') hit('mobileNav', at);
      if (chrome && kids.filter((k) => k.el === 'a' && k.to !== undefined).length >= 3) hit('navLinks', at);
      if (chrome && n.el !== 'sideBar' && handRolledRail(n.class)) hit('sideBar', at);
      // a sideBar's own markup is the kit's to lay out
      if (n.el === 'sideBar') return;
      for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') walk(v, `${at}/${k}`, chrome);
    };
    for (const p of fe.pages) {
      if (!p.view) continue;
      const at = `${this.W}#/frontend/pages/${p.id}/view`;
      walk(p.view, at, false);
      const first = p.view[0] as Json;
      const words = typeof first?.class === 'string' ? first.class.split(/\s+/) : [];
      if (p.view.length === 1 && words.includes('mx-auto') && words.some((w: string) => w.startsWith('max-w-'))) hit('layout', `${at}/0`);
      const top = els(p.view.length === 1 && first?.el && !['form', 'wizard', 'each'].includes(first.el) ? first : { children: p.view });
      if (top.length >= 2 && top.some((k) => k.el === 'h1') && top.slice(0, 3).every((k) => ['p', 'h1', 'header', 'div'].includes(k.el)) && JSON.stringify(top.slice(0, 2)).includes('uppercase')) hit('pageHeader', `${at}/0`);
    }
    for (const [id, s] of Object.entries(fe.surfaces)) {
      if (!s.chrome) continue;
      walk(s.chrome, `${this.W}#/frontend/surfaces/${id}/chrome`, true);
      if (offsetMain(s.chrome.main)) hit('sideBarMain', `${this.W}#/frontend/surfaces/${id}/chrome/main`);
    }
    walk(fe.views ?? {}, `${this.W}#/frontend/views`, false);
    const advice: Record<string, string> = {
      accordion: 'a `details`/`summary` FAQ is the `accordion` element (items: [{ title, children }])',
      field: 'a `label` around an `input` is a `field` (or a form with no children, which draws them all)',
      dataTable: 'a hand-built `table` is the `dataTable` element (source, columns, to)',
      accountMenu: 'a hand-built account menu is the `accountMenu` element (navbar.account\'s links by role, sign out and the theme, behind a trigger you choose: a face, a name, words, an icon or a button; a dropdown or a sheet)',
      mobileNav: 'a hand-built phone drawer is the `mobileNav` element (the header\'s links, the account and the theme, in a sheet that closes on navigation)',
      navLinks: 'a row of hand-built links is the `navLinks` element (the current page marked, hidden or scrolling on phones, a menus key with its badges)',
      sideBar: 'a hand-built side rail (fixed or sticky at full height, or a width that changes on hover) is the `sideBar` block: it keeps the page beside it, hides its labels while collapsed instead of cutting them off, and opens opaque and on top — on hover and on keyboard focus',
      sideBarMain: 'the page needs no offset for a side rail: the `sideBar` block keeps the page beside it, in the page\'s flow',
      layout: 'a page wrapped in its own container takes `layout: "wide" | "narrow"` (design.page) and `class`',
      pageHeader: 'an eyebrow, title and lead at the top of a page is the `pageHeader` element (its title is the page\'s)',
    };
    for (const [kind, where] of hits) {
      this.d.warn(where[0], `${advice[kind]}${where.length > 1 ? ` — ${where.length} places (also ${where.slice(1, 3).map((w) => w.split('#')[1]).join(', ')}${where.length > 3 ? ', …' : ''})` : ''}`);
    }
    // the same class string pasted again and again belongs in design.styles
    const seen = new Map<string, { n: number; at: string }>();
    const count = (n: Json, at: string): void => {
      if (Array.isArray(n)) return n.forEach((x, i) => count(x, `${at}/${i}`));
      if (!n || typeof n !== 'object') return;
      if (typeof n.class === 'string' && n.class.length >= 40 && !n.class.includes('@')) {
        const s = seen.get(n.class) ?? { n: 0, at };
        s.n++;
        seen.set(n.class, s);
      }
      for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') count(v, `${at}/${k}`);
    };
    count(fe.pages.map((p) => p.view ?? []), `${this.W}#/frontend/pages`);
    count(fe.views ?? {}, `${this.W}#/frontend/views`);
    const repeated = [...seen].filter(([, s]) => s.n >= 5).sort((a, b) => b[0].length * b[1].n - a[0].length * a[1].n);
    if (repeated.length) {
      const bytes = repeated.reduce((t, [c, s]) => t + c.length * (s.n - 1), 0);
      this.d.warn(
        `${this.W}#/frontend/design/styles`,
        `${repeated.length} class string(s) are pasted 5+ times (${Math.round(bytes / 1024)}K): name each once in design.styles and use "@name" — the most costly: "${repeated[0][0].slice(0, 70)}${repeated[0][0].length > 70 ? '…' : ''}" ×${repeated[0][1].n}`,
      );
    }
  }

  // ── entry points ───────────────────────────────────────────────────────────

  page(p: PageSpec): { file: string; route: string; blocks: Json[] } {
    const where = `${this.W}#/frontend/pages/${p.id}`;
    if (p.view) repeatedHeaderText(p.view as Json, `${where}/view`, this.d);
    const fe = this.model.frontend;
    if (p.content) this.d.error(where, 'a page has `view` or `content`, not both');
    if (p.header) this.d.error(`${where}/header`, 'a view page puts its heading in its view: { "el": "pageHeader", "eyebrow": …, "lead": … } (the title is the page\'s) — `header` is for block pages');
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
    const view = this.styled(p.view ?? [], `${where}/view`);
    f.liveFor = liveByEntity(view);
    this.pageHeaders(view, `${where}/view`);
    let body = this.children(f, view, scope, `${where}/view`);
    // `layout: wide | narrow`: the design's page container (design.page), with the page's own `class`
    // the container is always centred and full width (a design's page class that names only its size, 'max-w-6xl
    // px-4', left a page's content stuck to the left of its centred header: QA 2026-11-29); a design that places it
    // itself (ms-*, mx-*) keeps its own
    const design = fe.design?.page?.[p.layout as 'wide' | 'narrow'];
    const centred = (c: string) => (/(^|\s)(m[sxe]?-|ml-|mr-)/.test(c) ? c : `mx-auto w-full ${c}`);
    const shell = p.layout === 'wide' || p.layout === 'narrow' ? this.styleClass(design !== undefined ? centred(design) : PAGE_SHELL[p.layout], `${this.W}#/frontend/design/page/${p.layout}`) : undefined;
    const box = twJoin(shell, p.class !== undefined ? this.styleClass(p.class, `${where}/class`) : undefined);
    if (box) body = wrap('div', [`className=${q(box)}`], body);
    for (const k of ['usePage', 'PageLoading', 'PageProblem']) f.kit.add(k);
    const name = `${pascal(p.id)}View`;
    // a page for only some of its area's roles (or with roles on a public area) is gated in its route, before it loads
    // anything: anyone else goes to their own landing page. An area's own gate covers a page open to all its roles.
    const gated = !!pageRoles?.length && (!access || access.some((r) => !pageRoles.includes(r)));
    const content = fragment(body);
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
      ...(gated ? ["import { Gate } from '@/appkit';"] : []),
      `import { ${name} } from '@/app-gen/views/pages/${p.id}';`,
      '',
      ...(title ? [`export const metadata: Metadata = { title: ${q(title)} };`, ''] : []),
      'export default async function Page({ params }: { params: Promise<Record<string, string>> }) {',
      '  return (',
      '    <Suspense>',
      ...(gated ? [`      <Gate roles={${arr(pageRoles!)}}>`, `        <${name} params={await params} />`, '      </Gate>'] : [`      <${name} params={await params} />`]),
      '    </Suspense>',
      '  );',
      '}',
      '',
    ].join('\n');
    return { file: f.source([root]), route, blocks: f.blocks };
  }

  chrome(surfaceId: string, spec: ChromeSpec): { file: string; layout: string; name: string } {
    const where = `${this.W}#/frontend/surfaces/${surfaceId}/chrome`;
    const ch = this.styled(spec, where);
    if (ch.header?.length) this.headerGroup(ch.header, `${where}/header`, surfaceId);
    if (ch.footer?.length) this.headerGroup(ch.footer, `${where}/footer`);
    const surface = this.model.frontend.surfaces[surfaceId];
    const access = surface.access !== 'public' ? this.deps.roles(surface.access, `${this.W}#/frontend/surfaces/${surfaceId}/access`) : undefined;
    const f = new ViewFile(this, where);
    const base = (): Scope => ({ vars: new Map(), props: [], wizard: false, chrome: true, roles: access, inline: false, interactive: false, using: [] });
    const name = `${pascal(surfaceId)}Chrome`;
    const part = (key: 'header' | 'footer' | 'side', nodes: ViewChild[], at: string, index?: number[]) => {
      if (!nodes.length) return undefined;
      const body = this.children(f, nodes, base(), at, index);
      const fn = `${pascal(surfaceId)}${key === 'header' ? 'Header' : key === 'side' ? 'Side' : 'Footer'}`;
      f.components.push([`function ${fn}() {`, `  const v = useChrome(${q(surfaceId)});`, '  return (', ...indent(fragment(body), 2), '  );', '}'].join('\n'));
      return fn;
    };
    // a top-level sideBar, dualSide or tabBar sits beside the rest of the frame, in its flow: the page and the footer are
    // never under it, and nothing has to be offset to make room for it (a tabBar along the bottom is fixed, and the page
    // is padded by the room it says it takes, --frame-bottom)
    const headerNodes = (ch.header ?? []) as ViewChild[];
    const SIDE = new Set(['sideBar', 'dualSide', 'tabBar']);
    const isSide = (n: ViewChild) => !!n && typeof n === 'object' && SIDE.has((n as { el?: string }).el ?? '');
    const sideNodes = headerNodes.filter(isSide);
    // each node keeps its place in the manifest's header (the side nodes are taken out of it), so its mark is right
    const placed = (sides: boolean) => headerNodes.flatMap((n, i) => (isSide(n) === sides ? [i] : []));
    const side = sideNodes.length ? part('side', sideNodes, `${where}/header`, placed(true)) : undefined;
    const bottom = sideNodes.some((n) => (n as { el?: string }).el === 'tabBar');
    const header = part('header', side ? headerNodes.filter((n) => !isSide(n)) : headerNodes, `${where}/header`, side ? placed(false) : undefined);
    const frameSpec = ch.frame ? (FRAMES as Record<string, FrameSpec>)[ch.frame] : undefined;
    const mainCls = twJoin(ch.main, frameSpec?.main, bottom ? 'pb-[var(--frame-bottom,0px)]' : undefined);
    const frameAttr = ch.frame ? ` data-frame=${q(ch.frame)}` : '';
    const dock = this.dockChat(surface.access, access, ch);
    const footer = part('footer', [...((ch.footer ?? []) as ViewChild[]), ...(dock ? [dock] : [])], `${where}/footer`);
    for (const k of ['useChrome', 'useBare', 'SurfaceGuard']) f.kit.add(k);
    const frame = side
      ? [
          `<div${cls(twJoin(ch.class, 'md:flex md:flex-row'))}${frameAttr}>`,
          `  <${side} />`,
          '  <div className="flex min-w-0 flex-1 flex-col">',
          ...(header ? [`    <${header} />`] : []),
          `    <main${cls(twJoin(mainCls, 'flex-1'))}>{children}</main>`,
          ...(footer ? [`    <${footer} />`] : []),
          '  </div>',
          '</div>',
        ]
      : [
          `<div${cls(ch.class)}${frameAttr}>`,
          ...(header ? [`  <${header} />`] : []),
          `  <main${cls(mainCls)}>{children}</main>`,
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

  /**
   * An app whose look chose the docked chat (`design.elements.chat.variant: "dock"`) has it in the corner of every
   * signed-in area its people can talk in, the unread count on its button, unless the area's chrome places a chat
   * itself: the dock is a launcher on every page, and a messages page alone left it on one.
   */
  private dockChat(surfaceAccess: string, access: string[] | undefined, ch: ChromeSpec): ViewChild | undefined {
    const c = this.model.chat;
    const preset = (this.model.frontend.design?.elements as Record<string, { variant?: unknown } | undefined> | undefined)?.chat;
    if (!c || preset?.variant !== 'dock' || surfaceAccess === 'public') return undefined;
    if (JSON.stringify([ch.header ?? [], ch.footer ?? []]).includes('"el":"chat"')) return undefined;
    // anyone can be in a record's conversation; otherwise only the roles the chat lets talk
    const talk = new Set([...c.direct.flatMap((d) => [...d.a, ...d.b]), ...c.groups, ...c.records.flatMap((r) => r.staff)]);
    return c.records.length || !access || access.some((r) => talk.has(r)) ? ({ el: 'chat', variant: 'dock' } as ViewChild) : undefined;
  }

  /** The 404 page: the manifest's own markup if it has one, inside the public surface's chrome. */
  notFound(view: ViewChild[] | undefined, chrome: { surface: string; name: string } | undefined): { file?: string; route: string } {
    const where = `${this.W}#/frontend/notFound`;
    const title = textFor('page.notFound.title', this.model.frontend.text ?? {}, { brand: this.model.frontend.brand.name }, this.model.locale);
    let file: string | undefined;
    if (view) {
      const f = new ViewFile(this, where);
      const scope: Scope = { vars: new Map(), props: [], wizard: false, chrome: true, roles: undefined, inline: false, interactive: false, using: [] };
      const body = this.children(f, this.styled(view, where), scope, where);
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

  /** `at`: where each of `kids` sits in the manifest's list, when the list was filtered before (a chrome header without its side bar). */
  children(f: ViewFile, kids: ViewChild[], scope: Scope, where: string, at?: number[]): string[] {
    const out: string[] = [];
    // two words side by side ({strong: name}{span: specialty}) are two words: JSX joins elements on separate lines with
    // no space, so "Jonas Khan" and "Neurological" read "Jonas KhanNeurological" (QA 2026-11-29). A space between two
    // inline word elements is what HTML would give; in a flex or grid parent a lone space is ignored, so gaps don't change
    const INLINE = new Set(['span', 'strong', 'em', 'b', 'i', 'small', 'mark', 'code', 'time', 'abbr']);
    const inline = (k: ViewChild | undefined) => !!k && typeof k === 'object' && INLINE.has((k as { el?: string }).el ?? '');
    kids.forEach((k, i) => {
      if (i > 0 && inline(kids[i - 1]) && inline(k)) out.push(`{' '}`);
      out.push(...(typeof k === 'string' ? [this.text(f, k, scope, `${where}/${at?.[i] ?? i}`)] : this.node(f, k, scope, `${where}/${at?.[i] ?? i}`)));
    });
    return out;
  }

  /** A node's address in the manifest, relative to `frontend` (`pages/<id>/view/0/children/2`): what Studio reads off its element. */
  mark(where: string): string {
    return where.slice(where.indexOf('#/frontend/') + '#/frontend/'.length);
  }

  /** The mark of a node's own element, as an attribute (inert: it styles nothing and does nothing). */
  studio(where: string): string {
    return `data-studio=${q(this.mark(where))}`;
  }

  /** The mark of a kit element or runtime component, as the `studio` prop it puts on its root element (`mark` is a prop of the chart). */
  markProp(where: string): string {
    return `studio=${q(this.mark(where))}`;
  }

  /** text + children of a node, as JSX child lines */
  content(f: ViewFile, n: { text?: string; children?: ViewChild[] }, scope: Scope, where: string): string[] {
    if (n.text !== undefined && n.children?.length) this.d.error(where, 'give `text` or `children`, not both');
    if (n.text !== undefined) return [this.text(f, n.text, scope, `${where}/text`)];
    return this.children(f, n.children ?? [], scope, `${where}/children`);
  }

  node(f: ViewFile, n: ViewNode, scope: Scope, where: string): string[] {
    // V9: values worked out here, read by the node itself (its `when` too) and everything inside it
    const lets = (n as { let?: Record<string, unknown> }).let;
    const at = lets ? this.letScope(f, lets, scope, `${where}/let`) : scope;
    if (n.el === 'use') return this.guard(f, n, at, where, (s) => this.use(f, n, s, where));
    return this.guard(f, n, at, where, (s) => this.element(f, n, s, where));
  }

  /** V9: `let`: each name a value of the expression language, in order (a later one may read an earlier one). */
  letScope(f: ViewFile, lets: Record<string, unknown>, scope: Scope, where: string): Scope {
    const vars = new Map(scope.vars);
    for (const [name, e] of Object.entries(lets)) {
      if (RESERVED_ROOTS.includes(name)) {
        this.d.error(`${where}/${name}`, `"${name}" is a reserved name ($${name}); pick another`);
        continue;
      }
      vars.set(name, this.vexpr(f, e, { ...scope, vars }, `${where}/${name}`));
    }
    return { ...scope, vars };
  }

  /**
   * V9: an expression worked out in the browser, with the server's names and meanings (vx in the views runtime). What
   * only the server can know (rows it hasn't sent, a new code, the app's code functions) is refused with where it belongs.
   */
  vexpr(f: ViewFile, e: unknown, scope: Scope, where: string): Bound {
    const S = (t: string): Ty => ({ k: 'scalar', t });
    const none: Bound = { js: 'undefined', ty: { k: 'any' } };
    if (e === null) return { js: 'null', ty: { k: 'any' } };
    if (typeof e === 'number') return { js: String(e), ty: S(Number.isInteger(e) ? 'int' : 'decimal') };
    if (typeof e === 'boolean') return { js: String(e), ty: S('boolean') };
    if (typeof e === 'string') {
      if (e === '$now') return { js: 'v.now', ty: S('datetime') };
      if (e.startsWith('$settings.')) {
        this.d.error(where, '$settings is read on the server: show it from a procedure answer or the public settings');
        return none;
      }
      if (e.startsWith('$')) return this.path(f, e, scope, where) ?? none;
      return { js: q(e), ty: S('string') };
    }
    if (!e || typeof e !== 'object' || Array.isArray(e)) {
      this.d.error(where, 'a value: a number, text, true/false, null, a $path or an operation ({ "add": [...] })');
      return none;
    }
    const o = e as Record<string, unknown>;
    const op = Object.keys(o)[0];
    const w = `${where}/${op}`;
    const one = (x: unknown, i?: number) => this.vexpr(f, x, scope, i === undefined ? w : `${w}/${i}`);
    const many = (x: unknown) => (Array.isArray(x) ? x : [x]).map((y, i) => one(y, i));
    const tyOf = (bs: Bound[]): Ty => {
      const ts = bs.map((b) => (b.ty.k === 'scalar' ? b.ty.t : 'any'));
      if (ts.every((t) => t === 'money')) return S('money');
      if (ts.some((t) => t === 'decimal' || t === 'money')) return S('decimal');
      return ts.every((t) => t === 'int') ? S('int') : S('decimal');
    };
    const call = (fn: string, args: string[], ty: Ty): Bound => {
      f.kit.add('vx');
      return { js: `vx.${fn}(${args.join(', ')})`, ty };
    };
    const server = (why: string): Bound => {
      this.d.error(w, why);
      return none;
    };
    // the aggregates over a list the page holds ($page.order.lines): { count: list } / { sum: list, field }
    const listAgg = (list: unknown, field?: unknown): Bound | undefined => {
      if (typeof list !== 'string' || !list.startsWith('$')) return undefined;
      if (o.where !== undefined) return server('a condition on the rows is worked out on the server: give the page a read (L16) or a procedure answer');
      const b = this.path(f, list, scope, w);
      if (!b) return none;
      if (b.ty.k !== 'list' && b.ty.k !== 'any') return server(`${list} is not a list the page holds`);
      return { js: b.js, ty: b.ty };
    };
    switch (op) {
      case 'lit':
        return { js: JSON.stringify(o.lit), ty: { k: 'any' } };
      case 'fmt':
        return { js: this.attrText(f, String(o.fmt), scope, w), ty: S('string') };
      case 'add': {
        const bs = many(o.add);
        return call('add', bs.map((b) => b.js), tyOf(bs));
      }
      case 'sub':
      case 'mul': {
        const bs = many(o[op]);
        if (bs.length !== 2) return server(`"${op}" takes two values`);
        return call(op, bs.map((b) => b.js), op === 'mul' ? (tyOf(bs).k === 'scalar' && (tyOf(bs) as { t: string }).t === 'int' ? S('int') : S('decimal')) : tyOf(bs));
      }
      case 'div':
      case 'mod': {
        const bs = many(o[op]);
        if (bs.length !== 2) return server(`"${op}" takes two values`);
        return call(op, bs.map((b) => b.js), op === 'div' ? S('decimal') : tyOf(bs));
      }
      case 'neg':
      case 'abs': {
        const b = one(o[op]);
        return call(op, [b.js], tyOf([b]));
      }
      case 'floor':
      case 'ceil':
        return call(op, [one(o[op]).js], S('int'));
      case 'round': {
        const bs = many(o.round);
        const places = Array.isArray(o.round) && o.round.length > 1 ? o.round[1] : 0;
        return call('round', bs.map((b) => b.js), places === 0 ? S('int') : S('decimal'));
      }
      case 'min':
      case 'max': {
        if ('field' in o) {
          const l = listAgg(o[op], o.field);
          return l ? call(op === 'min' ? 'least' : 'most', [l.js, q(String(o.field))], { k: 'any' }) : server(`"${op}" over rows names a list the page holds`);
        }
        const bs = many(o[op]);
        return call(op, bs.map((b) => b.js), tyOf(bs));
      }
      case 'coalesce': {
        const bs = many(o.coalesce);
        return call('coalesce', bs.map((b) => b.js), bs[0]?.ty ?? { k: 'any' });
      }
      case 'mulDiv': {
        const bs = many(o.mulDiv);
        if (bs.length !== 3) return server('"mulDiv" takes three values: a × b ÷ c');
        return call('mulDiv', [...bs.map((b) => b.js), q(String(o.round ?? 'halfUp'))], bs[0].ty.k === 'scalar' && bs[0].ty.t === 'money' ? S('money') : S('int'));
      }
      case 'if': {
        const then = one(o.then);
        const otherwise = one(o.else);
        return { js: `(${this.pred(f, o.if as Record<string, unknown>, scope, `${w}`)} ? ${then.js} : ${otherwise.js})`, ty: then.ty };
      }
      case 'upper':
      case 'lower':
      case 'trim':
      case 'slugify':
        return call(op, [one(o[op]).js], S('string'));
      case 'len':
        return call('len', [one(o.len).js], S('int'));
      case 'concat':
        return call('concat', many(o.concat).map((b) => b.js), S('string'));
      case 'slice':
      case 'replace':
      case 'pad':
        return call(op, many(o[op]).map((b) => b.js), S('string'));
      case 'days': {
        const bs = many(o.days);
        if (bs.length !== 2) return server('"days" counts between two dates');
        return call('days', bs.map((b) => b.js), S('int'));
      }
      case 'startOf':
      case 'endOf':
      case 'part':
      case 'diff': {
        const args = Array.isArray(o[op]) ? (o[op] as unknown[]) : [];
        const unit = args[args.length - 1];
        if (typeof unit !== 'string') return server(`"${op}" ends with its unit`);
        const bs = args.slice(0, -1).map((x, i) => one(x, i));
        return call(op, [...bs.map((b) => b.js), q(unit)], op === 'part' || op === 'diff' ? S('int') : S('datetime'));
      }
      case 'shift': {
        const args = Array.isArray(o.shift) ? (o.shift as unknown[]) : [];
        if (typeof args[1] !== 'string' || !/^-?P/.test(args[1])) return server('"shift" in a view moves by an ISO duration ("P1D", "-PT2H")');
        return call('shift', [one(args[0], 0).js, q(args[1])], S('datetime'));
      }
      case 'count':
      case 'exists': {
        const l = listAgg(o[op]);
        return l ? call(op, [l.js], S(op === 'count' ? 'int' : 'boolean')) : server(`"${op}" names a list the page holds ($page.order.lines)`);
      }
      case 'sum':
      case 'avg': {
        const l = listAgg(o[op], o.field);
        if (!l) return server(`"${op}" names a list the page holds and its field`);
        return call(op, [l.js, q(String(o.field ?? ''))], op === 'avg' ? S('decimal') : { k: 'any' });
      }
      case 'random':
      case 'uuid':
      case 'code':
        return server(`"${op}" is made by the server (a value shown on a page would change on every render): make it in a workflow step`);
      case 'call':
        return server("an app's code functions run on the server: return the value from a procedure");
      default:
        return server(`unknown operation "${op}"`);
    }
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
    // nothing to show comes from a node the compiler has already reported
    if (!lines.length) return [];
    if (lines.length === 1) return [`{${test} ? ${unbrace(lines[0])} : null}`];
    return [`{${test} ? (`, ...indent(oneNode(lines)), ') : null}'];
  }

  use(f: ViewFile, n: Extract<ViewNode, { el: 'use' }>, scope: Scope, where: string): string[] {
    const name = n.view;
    const frag = this.model.frontend.views?.[name] as ViewChild[] | ParamFragment | undefined;
    if (!frag) {
      this.d.error(`${where}/view`, `unknown view fragment "${name}"${suggest(name, Object.keys(this.model.frontend.views ?? {}))}`);
      return [];
    }
    if (scope.using.includes(name)) {
      this.d.error(`${where}/view`, `view fragment "${name}" includes itself (${[...scope.using, name].join(' → ')})`);
      return [];
    }
    const at = `${this.W}#/frontend/views/${name}`;
    const inner: Scope = { ...scope, using: [...scope.using, name] };
    if (Array.isArray(frag)) {
      if (n.with) this.d.error(`${where}/with`, `view fragment "${name}" takes no params (give it \`params\`)`);
      return this.children(f, this.styled(frag, at), inner, at);
    }
    // params: a $path becomes an alias inside the fragment; a literal is written into its strings as {@name}
    const given = n.with ?? {};
    for (const k of Object.keys(given)) if (!(k in frag.params)) this.d.error(`${where}/with/${k}`, `view fragment "${name}" has no param "${k}"${suggest(k, Object.keys(frag.params))}`);
    const literals: Record<string, string> = {};
    const vars = new Map(inner.vars);
    for (const [k, spec] of Object.entries(frag.params)) {
      if (RESERVED_ROOTS.includes(k)) this.d.error(`${at}/params/${k}`, `"${k}" is a reserved name ($${k}); pick another param name`);
      const v = given[k] ?? spec.default;
      if (v === undefined) {
        this.d.error(`${where}/with`, `view fragment "${name}" needs param "${k}"`);
        continue;
      }
      if (typeof v === 'string' && v.startsWith('$') && !v.includes('{')) {
        const b = this.path(f, v, scope, `${where}/with/${k}`);
        if (b) vars.set(k, b);
      } else literals[k] = String(v);
    }
    const sub = (x: unknown): unknown => {
      if (typeof x === 'string') {
        return x.replace(/\{@([A-Za-z][A-Za-z0-9_]*)\}/g, (m, p: string) => {
          if (p in literals) return literals[p];
          this.d.error(at, `"{@${p}}" is not a literal param of "${name}"${suggest(p, Object.keys(literals))}`);
          return m;
        });
      }
      if (Array.isArray(x)) return x.map(sub);
      if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, sub(v)]));
      return x;
    };
    const parsed = ViewChildrenSchema.safeParse(sub(frag.children));
    if (!parsed.success) {
      for (const issue of parsed.error.issues.slice(0, 5)) this.d.error(`${at}/children/${issue.path.join('/')}`, `${issue.message} (with this use's params: ${where})`);
      return [];
    }
    return this.children(f, this.styled(parsed.data, `${at}/children`), { ...inner, vars }, `${at}/children`);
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
        if (n.el in WIDGETS) return this.widget(f, n as Extract<ViewNode, { el: WidgetEl }>, scope, where);
        return this.html(f, n as Extract<ViewNode, { el: string }> & { el: string }, scope, where);
    }
  }

  html(f: ViewFile, n: Extract<ViewNode, { el: string }> & { el: string; id?: string; label?: string; for?: string }, scope: Scope, where: string): string[] {
    const tag = n.el;
    this.contentModel(tag, scope, where);
    const motion = (n as { motion?: 'reveal' | 'stagger' }).motion;
    const inner: Scope = {
      ...scope,
      inline: scope.inline || INLINE_PARENT.has(tag),
      table: tag === 'thead' || tag === 'tbody' ? 'group' : tag === 'tr' ? 'row' : tag === 'td' || tag === 'th' ? undefined : scope.table,
      staggerItem: motion === 'stagger',
    };
    if (motion) {
      if (!MOTION_TAGS.has(tag)) this.d.error(`${where}/motion`, `\`motion\` goes on a block (a section, a div, a list, a heading), not a <${tag}>`);
      if (scope.inline) this.d.error(`${where}/motion`, '`motion` can\'t be used inside text or a link');
      if (this.inConsole(scope)) this.d.error(`${where}/motion`, '`motion` is for public and customer pages: a working screen doesn\'t perform');
    }
    const attrs: string[] = [];
    // markup drawn from a shared fragment says which fragment drew it
    if (scope.using.length) attrs.push(`data-view=${q(scope.using.at(-1)!)}`);
    if (n.id) attrs.push(`id=${q(n.id)}`);
    if (n.for !== undefined) {
      if (tag !== 'label') this.d.error(`${where}/for`, '`for` belongs on a label');
      else if (!scope.form) this.d.error(`${where}/for`, 'a label `for` an input sits in the same form or wizard');
      else attrs.push(`htmlFor={${scope.form.handle}.id(${q(n.for)})}`);
    }
    if (n.label !== undefined) attrs.push(`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`);
    attrs.push(this.studio(where), ...this.className(f, n.class, n.classIf, scope, where));
    if (VOID.has(tag)) {
      if (n.text !== undefined || n.children?.length) this.d.error(where, `<${tag}> takes no content`);
      return [`<${tag}${spaced(attrs)} />`];
    }
    // the node itself becomes the moving one: no wrapper, so the layout around it stays as written
    const mover = motion === 'reveal' ? 'ElReveal' : motion === 'stagger' ? 'ElStagger' : scope.staggerItem ? 'ElStaggerItem' : null;
    if (mover) {
      if (!f.els.has('motion')) f.els.set('motion', new Set());
      f.els.get('motion')!.add(mover);
      return wrap(mover, [`as=${q(tag)}`, ...attrs], this.content(f, n, inner, where));
    }
    return wrap(tag, attrs, this.content(f, n, inner, where));
  }

  /** Is this node on a page of a staff area? */
  inConsole(scope: Scope): boolean {
    const surface = scope.page ? this.model.frontend.surfaces[scope.page.surface] : undefined;
    return surface?.layout === 'console';
  }

  contentModel(tag: string, scope: Scope, where: string): void {
    if (scope.inline && !PHRASING.has(tag)) this.d.error(where, `<${tag}> can't sit inside text (a <p>, heading, <span>, link or button holds only inline elements such as span, strong, em, small, time, code, br, img, icon)`);
    if ((tag === 'td' || tag === 'th') && scope.table !== 'row') this.d.error(where, `<${tag}> belongs in a <tr>`);
    if (tag === 'tr' && scope.table !== 'group') this.d.error(where, '<tr> belongs in a <thead> or <tbody>');
  }

  img(f: ViewFile, n: Extract<ViewNode, { el: 'img' }>, scope: Scope, where: string): string[] {
    if (!n.src.includes('{') && !/^(https:\/\/|\/|unsplash:[A-Za-z0-9_-]+$)/.test(n.src)) this.d.error(`${where}/src`, 'an image src is unsplash:<photo id>, an https:// URL, a /path, or a template');
    // every src goes through the kit's resolver: a short reference becomes a URL, a resizable photo gets its width
    // a src that is one value ("{$p.photo}") goes to the resolver as it is: an uploaded file or a list of photos is an
    // object, and text of it is "[object Object]" (QA 2026-11-29: a league's post photos and a cabin's map cards 404'd)
    const whole = /^\{\s*(?:raw:)?(\$[\w.]+)\s*\}$/.exec(n.src);
    const raw = whole ? this.path(f, whole[1], scope, `${where}/src`) : undefined;
    const src = raw ? raw.js : this.attrText(f, n.src, scope, `${where}/src`);
    f.kit.add('imageUrl');
    // a src from a record can be empty (a row with no picture): no `src=""` (the browser fetches the page again and React says so in the
    // console), no broken-picture box; the frame keeps its size, filled with the muted colour, and says nothing to a screen reader
    const dynamic = n.src.includes('{');
    const attrs = [`src={imageUrl(${src}${n.width ? `, ${n.width}` : ''})${dynamic ? ' || undefined' : ''}}`];
    if (n.width) {
      f.kit.add('imageSet');
      attrs.push(`srcSet={imageSet(${src}, ${n.width})}`, `sizes=${q(`${n.width}px`)}`);
    }
    const alt = this.attrText(f, n.alt ?? '', scope, `${where}/alt`);
    attrs.push(dynamic ? `alt={imageUrl(${src}) ? ${alt} : ''}` : `alt={${alt}}`);
    if (dynamic) attrs.push(`style={imageUrl(${src}) ? undefined : { background: 'var(--muted)' }}`);
    attrs.push(n.eager ? 'loading="eager"' : 'loading="lazy"');
    attrs.push(this.studio(where), ...this.className(f, n.class, n.classIf, scope, where));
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
      const attrs = [`href=${q(n.href)}`, ...(n.newTab ? ['target="_blank"', 'rel="noopener noreferrer"'] : []), ...(n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : []), this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)];
      return wrap('a', attrs, kids);
    }
    if (n.to === undefined) {
      this.d.error(where, 'a link needs `to` (a page) or `href`');
      return [];
    }
    f.kit.add('ViewLink');
    const { href, next } = this.to(f, n.to, scope, `${where}/to`);
    const attrs = [`href={${href}}`, ...(n.exact ? ['exact'] : []), ...(next ? ['next'] : []), ...label, this.markProp(where), ...this.className(f, n.class, n.classIf, scope, where)];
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
    return [`<${n.icon}Icon ${[...label, this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)].join(' ')} />`];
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
    // a block with no class has no element of its own, so no mark; inside it BlockView's index is not the manifest's
    const tag = n.class ? `<div ${this.studio(where)}${cls(n.class)}>` : undefined;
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
      this.markProp(where),
      ...(n.class ? [`className=${q(n.class)}`] : []),
      ...(n.panel.class ? [`panelClassName=${q(n.panel.class)}`] : []),
      `trigger={<>${trigger.map((l) => l.trim()).join('')}</>}`,
    ];
    return wrap('ViewMenu', attrs, panel);
  }

  // ── kit elements (widgets) ────────────────────────────────────────────────

  /**
   * A kit element: its props checked and compiled by the widget's spec (./widgets.ts), drawn by the kit's
   * component (runtime/web/el-<module>.tsx) with the view context, the form it binds to and per-part classes.
   */
  /**
   * A use with the app's defaults for its element (frontend.design.elements.<el>) under it: the use's own variant
   * and props win; part and root classes add up, the use's last (so they win where they clash).
   */
  withPreset(n: Record<string, unknown>): Record<string, unknown> {
    const presets = this.model.frontend.design?.elements as Record<string, Record<string, unknown> | undefined> | undefined;
    const preset = presets?.[String(n.el)];
    if (!preset) return n;
    const at = `${this.W}#/frontend/design/elements/${String(n.el)}`;
    const { parts: presetParts, class: presetClass, ...defaults } = preset;
    const join = (...xs: unknown[]) => twJoin(...xs.filter((x): x is string => typeof x === 'string')) || undefined;
    // a look's settings (a zoom, a density) go with the variant it chose: a use that picks another variant keeps the
    // look's colours and shapes (parts, class) but not those settings
    const otherVariant = typeof n.variant === 'string' && typeof defaults.variant === 'string' && n.variant !== defaults.variant;
    const out: Record<string, unknown> = otherVariant ? { ...n } : { ...defaults, ...n };
    if (typeof presetClass === 'string') out.class = join(this.styleClass(presetClass, `${at}/class`), n.class);
    if (presetParts && typeof presetParts === 'object') {
      const merged: Record<string, string> = {};
      for (const [k, c] of Object.entries(presetParts as Record<string, string>)) merged[k] = this.styleClass(c, `${at}/parts/${k}`);
      // the use's own classes win over the preset everywhere — on the root too: the kit merges `parts.root` after
      // `class`, so the preset's root classes the use's class overrides are dropped here (a preset's bg-transparent
      // must not wipe a use's bg-background)
      if (merged.root && typeof n.class === 'string' && n.class.trim()) {
        const kept = new Set(twJoin(merged.root, n.class).split(/\s+/));
        merged.root = merged.root.split(/\s+/).filter((c) => c && kept.has(c)).join(' ');
        if (!merged.root) delete merged.root;
      }
      for (const [k, c] of Object.entries((n.parts as Record<string, string> | undefined) ?? {})) merged[k] = join(merged[k], c) ?? '';
      out.parts = merged;
    }
    return out;
  }

  /**
   * What a field shows for one of its form's inputs, as a JS object: the action's kind, label, bounds and options for
   * it, under what the manifest says (label, hint, control type …).
   */
  fieldInfo(f: ViewFile, info: InputInfo, o: FieldOverride, scope: Scope, where: string, record?: string): string {
    const label = o.label !== undefined ? this.attrText(f, o.label, scope, `${where}/label`) : q(info.label);
    const parts = [`name: ${q(info.name)}`, `kind: ${q(info.kind)}`, `label: ${label}`];
    // V15/V20: shown and required while their conditions hold (compiled once, read here from the form's values)
    const c = scope.form?.conds?.get(info.name);
    const here = (js: string) => js.split(FORM_VALUES).join(`${scope.form?.handle ?? 'f'}.values`);
    if (c?.requiredWhen) parts.push(`required: ${here(c.requiredWhen)}`);
    else if (info.required) parts.push('required: true');
    if (c?.when) parts.push(`hidden: !(${here(c.when)})`);
    // V6: a record to pick (searchable; narrowed by the picker's own condition); V4: a richer kind's shared control
    if (o.where !== undefined && info.kind !== 'ref') this.d.error(`${where}/where`, `"where" narrows the rows a record picker offers; "${info.name}" is not one`);
    if (info.kind === 'ref') {
      const target = info.entity ? this.model.entity.get(info.entity) : undefined;
      if (o.where !== undefined && target) {
        for (const k of Object.keys(o.where)) if (!target.field.has(k) && k !== 'state' && k !== 'id') this.d.error(`${where}/where/${k}`, `${target.name} has no field "${k}"${suggest(k, target.field.keys())}`);
      }
      parts.push(`field: { name: ${q(info.name)}, label: ${label}, type: "relation", target: ${q(info.entity ?? '')}${o.where !== undefined ? `, where: ${JSON.stringify(o.where)}` : ''}${o.placeholder !== undefined ? `, placeholder: ${this.attrText(f, o.placeholder, scope, `${where}/placeholder`)}` : ''} }`);
    } else if (info.rich) parts.push(`field: ${info.rich.slice(0, -1)}, label: ${label}${record ? `, recordId: ${record}?.id` : ''}${o.placeholder !== undefined ? `, placeholder: ${this.attrText(f, o.placeholder, scope, `${where}/placeholder`)}` : ''} }`);
    if (info.min !== undefined) parts.push(`min: ${info.min}`);
    if (info.max !== undefined) parts.push(`max: ${info.max}`);
    if (info.kind === 'enum') parts.push(`options: ${this.enumOptions(f, info, info.name)}`);
    if (o.type !== undefined) {
      const fit: Record<string, InputInfo['kind'][]> = { text: ['string', 'text'], textarea: ['string', 'text'], select: ['enum'], pills: ['enum'], tel: ['string'], url: ['string'] };
      if (!fit[o.type].includes(info.kind)) this.d.error(`${where}/type`, `a ${o.type} doesn't fit "${info.name}" (${info.kind})`);
      parts.push(`type: ${q(o.type)}`);
    }
    if (o.hint !== undefined) parts.push(`hint: ${this.attrText(f, o.hint, scope, `${where}/hint`)}`);
    if (o.placeholder !== undefined) parts.push(`placeholder: ${this.attrText(f, o.placeholder, scope, `${where}/placeholder`)}`);
    if (o.rows !== undefined) parts.push(`rows: ${o.rows}`);
    if (o.autoComplete !== undefined) parts.push(`autoComplete: ${q(o.autoComplete)}`);
    if (o.wide) parts.push('wide: true');
    return `{ ${parts.join(', ')} }`;
  }

  /** `{ "el": "field", "name": … }`: one input of the enclosing form, drawn by the kit. */
  fieldWidget(f: ViewFile, node: Record<string, unknown>, scope: Scope, where: string): string[] {
    const form = scope.form;
    if (!form) {
      this.d.error(where, 'a field sits in a form or wizard (it draws one of its inputs)');
      return [];
    }
    const name = String(node.name ?? '');
    const info = form.inputs.get(name);
    if (!info) {
      this.d.error(`${where}/name`, `"${name}" is not an input of this form${suggest(name, form.inputs.keys())} (inputs: ${[...form.inputs.keys()].join(', ') || 'none'})`);
      return [];
    }
    form.bound.push({ name, step: form.step });
    const attrs = ['v={v}', `form={${form.handle}}`, `info={${this.fieldInfo(f, info, node as unknown as FieldOverride, scope, where, form.record)}}`];
    if (node.variant !== undefined) attrs.push(`variant=${q(String(node.variant))}`);
    if (node.parts !== undefined) attrs.push(`parts={${JSON.stringify(node.parts)}}`);
    attrs.push(this.markProp(where), ...this.className(f, node.class as string | undefined, (node as { classIf?: ClassIf }).classIf, scope, where));
    if (!f.els.has('field')) f.els.set('field', new Set());
    f.els.get('field')!.add('ElField');
    return [`<ElField ${attrs.join(' ')} />`];
  }

  /**
   * A form with no markup: a field for each input of its action (or of `fields`, in order), its error line and its
   * submit button, drawn by the kit in the app's look for fields (design.elements.field).
   */
  autoFields(
    f: ViewFile,
    n: { initial?: Initial; fields?: (string | FieldOverride)[]; submit?: string; columns?: 1 | 2 },
    inputs: Map<string, InputInfo>,
    recordInput: string | undefined,
    submitDefault: string,
    form: FormCtx,
    scope: Scope,
    where: string,
    record?: string,
    extra?: string[],
  ): string[] {
    const given = new Set(Object.keys(n.initial ?? {}));
    // a record the form is about (an initial ref, the row it acts on) is context, not something to ask for
    const names: (string | FieldOverride)[] = n.fields ?? [...inputs.values()].filter((i) => i.name !== recordInput && !(i.kind === 'ref' && given.has(i.name))).map((i) => i.name);
    const infos: string[] = [];
    for (const [i, spec] of names.entries()) {
      const o: FieldOverride = typeof spec === 'string' ? { name: spec } : spec;
      const w = n.fields ? `${where}/fields/${i}` : where;
      const info = inputs.get(o.name);
      if (!info) {
        if (!form.refused?.has(o.name)) this.d.error(w, `"${o.name}" is not an input of this form${suggest(o.name, inputs.keys())} (inputs: ${[...inputs.keys()].join(', ') || 'none'})`);
        continue;
      }
      form.bound.push({ name: o.name, step: form.step });
      this.fieldConds(f, o, form, scope, w);
      infos.push(this.fieldInfo(f, info, o, scope, w, record));
    }
    const preset = this.withPreset({ el: 'field' });
    const attrs = ['v={v}', `form={${form.handle}}`, `fields={[${infos.join(', ')}]}`, `submit={${n.submit !== undefined ? this.attrText(f, n.submit, scope, `${where}/submit`) : q(submitDefault)}}`];
    if (n.columns === 2) attrs.push('columns={2}');
    if (extra) attrs.push(...extra);
    if (preset.variant !== undefined) attrs.push(`variant=${q(String(preset.variant))}`);
    if (preset.parts !== undefined) attrs.push(`parts={${JSON.stringify(preset.parts)}}`);
    if (!f.els.has('field')) f.els.set('field', new Set());
    f.els.get('field')!.add('ElFormFields');
    return [`<ElFormFields ${attrs.join(' ')} />`];
  }

  /** The record a facts or feature list reads its fields from: a $path to a row, with its entity. */
  recordOf(f: ViewFile, raw: unknown, scope: Scope, where: string): { path: string; entity: EntityModel } | undefined {
    if (typeof raw !== 'string' || !raw.startsWith('$')) {
      this.d.error(where, 'the record is a $path to a row ("$page.listing")');
      return undefined;
    }
    const b = this.path(f, raw, scope, where);
    if (!b) return undefined;
    if (b.ty.k !== 'row' && b.ty.k !== 'rel') {
      this.d.error(where, `${raw} is not a record`);
      return undefined;
    }
    return { path: raw, entity: b.ty.entity };
  }

  /** `facts` with `record` + `fields`: each field as a fact, its label from the model and its value formatted by type. */
  factsItems(f: ViewFile, node: Record<string, unknown>, scope: Scope, where: string): Record<string, unknown> {
    if (node.fields === undefined) {
      if (node.record !== undefined) this.d.error(`${where}/record`, 'a facts `record` goes with its `fields`');
      return node;
    }
    const rec = this.recordOf(f, node.record, scope, `${where}/record`);
    if (!rec) return { ...node, fields: undefined, record: undefined };
    const fromFields = (node.fields as string[]).flatMap((name, i) => {
      const fm = rec.entity.field.get(name);
      if (!fm && name !== 'state') {
        this.d.error(`${where}/fields/${i}`, `${rec.entity.name} has no field "${name}"${suggest(name, rec.entity.field.keys())}`);
        return [];
      }
      if (fm?.type === 'secret') {
        this.d.error(`${where}/fields/${i}`, `${rec.entity.name}.${name} is a secret: it is never read back`);
        return [];
      }
      // a file, a list, a point, rich text, a link …: drawn by its kind (a thumbnail, chips, a link), not as plain text
      const rich = !!fm && (['file', 'list', 'geo', 'json'].includes(fm.type) || (fm.type === 'relation' && !!fm.many) || ['richtext', 'markdown', 'color', 'url', 'email', 'phone'].includes(fm.kind ?? ''));
      if (rich) return [{ label: this.deps.fieldLabel(rec.entity, name), value: '', raw: `${rec.path}.${name}`, field: `${rec.entity.name}.${name}`, row: rec.path }];
      // facts.edit: a plain value the person may change goes in place (never what the server keeps or works out)
      const editable = node.edit === true && !!fm && !fm.system && !fm.derived && ['string', 'text', 'int', 'money', 'decimal', 'boolean', 'date', 'enum'].includes(fm.type) && !fm.kind;
      if (editable) return [{ label: this.deps.fieldLabel(rec.entity, name), value: `{${rec.path}.${name}}`, edit: `${rec.entity.name}.${name}`, row: rec.path }];
      return [{ label: this.deps.fieldLabel(rec.entity, name), value: `{${rec.path}.${name}}` }];
    });
    if (node.edit === true && !rec.entity.api.update.length) this.d.error(`${where}/edit`, `${rec.entity.name} can't be changed through its API (api.update): nothing could be edited in place`);
    const { fields: _fields, record: _record, edit: _edit, ...rest } = node;
    return { ...rest, items: [...fromFields, ...((node.items as unknown[]) ?? [])] };
  }

  /** `featureList`: each boolean field of the record, with its label and icon (frontend.labels), shown when true. */
  featureListWidget(f: ViewFile, node: Record<string, unknown>, scope: Scope, where: string): string[] {
    const rec = this.recordOf(f, node.record, scope, `${where}/record`);
    if (!rec) return [];
    if (node.fields === undefined && node.groups === undefined) this.d.error(where, 'a featureList lists its `fields` (or `groups` of them)');
    const icons = this.model.frontend.labels?.icons ?? {};
    const b = this.path(f, rec.path, scope, `${where}/record`);
    const item = (name: string, w: string) => {
      const fm = rec.entity.field.get(name);
      if (!fm) {
        this.d.error(w, `${rec.entity.name} has no field "${name}"${suggest(name, rec.entity.field.keys())}`);
        return undefined;
      }
      if (fm.type !== 'boolean') this.d.error(w, `${rec.entity.name}.${name} is ${fm.type}; a featureList shows boolean fields`);
      const icon = icons[`${rec.entity.name}.${name}`];
      if (icon) f.icons.add(icon);
      return `{ label: ${q(this.deps.fieldLabel(rec.entity, name))}${icon ? `, icon: ${icon}Icon` : ''}, on: ${b?.js ?? 'undefined'}?.${name} }`;
    };
    const groups: string[] = [];
    if (Array.isArray(node.fields)) groups.push(`{ title: "", items: [${(node.fields as string[]).map((x, i) => item(x, `${where}/fields/${i}`)).filter(Boolean).join(', ')}] }`);
    for (const [gi, g] of ((node.groups as { title: string; fields: string[] }[] | undefined) ?? []).entries()) {
      const title = this.attrText(f, g.title, scope, `${where}/groups/${gi}/title`);
      groups.push(`{ title: ${title}, items: [${g.fields.map((x, i) => item(x, `${where}/groups/${gi}/fields/${i}`)).filter(Boolean).join(', ')}] }`);
    }
    const attrs = ['v={v}', `groups={[${groups.join(', ')}]}`];
    if (node.limit !== undefined) attrs.push(`limit={${Number(node.limit)}}`);
    if (node.columns !== undefined) attrs.push(`columns={${Number(node.columns)}}`);
    // the count is the element's to fill in, so the words are taken as written ({count}), not as a template
    if (node.showAll !== undefined) attrs.push(`showAll={${q(String(node.showAll))}}`);
    if (node.title !== undefined) attrs.push(`title={${this.attrText(f, String(node.title), scope, `${where}/title`)}}`);
    if (node.variant !== undefined) attrs.push(`variant=${q(String(node.variant))}`);
    if (node.parts !== undefined) attrs.push(`parts={${JSON.stringify(node.parts)}}`);
    attrs.push(this.markProp(where), ...this.className(f, node.class as string | undefined, (node as { classIf?: ClassIf }).classIf, scope, where));
    if (!f.els.has('facts')) f.els.set('facts', new Set());
    f.els.get('facts')!.add('ElFeatureList');
    return [`<ElFeatureList ${attrs.join(' ')} />`];
  }

  widget(f: ViewFile, n: Extract<ViewNode, { el: WidgetEl }>, scope: Scope, where: string): string[] {
    const spec: WidgetSpec = WIDGETS[n.el];
    // an old variant that meant a setting (the calendar's `popover`) is that setting, under the look the app chose
    const unalias = (x: Record<string, unknown>) => {
      const a = typeof x.variant === 'string' ? spec.aliases?.[x.variant] : undefined;
      if (!a) return x;
      const { variant: _old, ...rest } = x;
      return { ...a, ...rest };
    };
    let node = unalias(this.withPreset(unalias(n as Record<string, unknown>)));
    if (n.el === 'field') return this.fieldWidget(f, node, scope, where);
    if (n.el === 'featureList') return this.featureListWidget(f, node, scope, where);
    if (n.el === 'facts') node = this.factsItems(f, node, scope, where);
    // a docked chat floats in the corner from an area's chrome (on every page); written in a page it is that page's own
    // panel: a messages page whose app drew the dock showed nothing but a button in the corner
    if (n.el === 'chat' && node.place === undefined) node = { ...node, place: scope.chrome ? 'corner' : 'inline' };
    // a page's heading is the page's title unless it says otherwise
    if (n.el === 'pageHeader' && node.title === undefined) {
      if (scope.page) node = { ...node, title: scope.page.title };
      else this.d.error(where, 'a pageHeader outside a page needs a "title"');
    }
    // a filters choice section takes its enum (and whether several may be picked) from the page's query param
    if (n.el === 'filters' && Array.isArray(node.sections)) {
      const page = this.model.frontend.pages.find((p) => p.id === node.page);
      node = {
        ...node,
        sections: (node.sections as Record<string, unknown>[]).map((sec) => {
          const decl = sec.kind === 'choice' && typeof sec.param === 'string' ? page?.query?.[sec.param] : undefined;
          return decl && typeof decl === 'object' ? { of: decl.of, multiple: !!decl.multiple, ...sec } : sec;
        }),
      };
    }
    // a drawing is one <svg>: inline content, as at home in a line of text, a link or a button as an icon is
    const inlineOk = ['avatar', 'avatars', 'rating', 'countdown', 'brand', 'themeToggle', 'bell', 'accountMenu', 'countUp', 'drawing'].includes(n.el) || !!spec.inline;
    if (scope.inline && !inlineOk) this.d.error(where, `a ${n.el} can't sit inside text`);
    if (scope.interactive && !['avatar', 'avatars', 'rating', 'countdown', 'meter', 'drawing'].includes(n.el) && !spec.inline) this.d.error(where, `a ${n.el} inside a link or a button`);
    if (spec.form === 'required' && !scope.form) this.d.error(where, `a ${n.el} sits in a form or wizard (its values are the form's inputs)`);
    const ctx: WidgetCtx = { f, scope, where, el: n.el, formUsed: false };
    // a row alias for per-row templates: the rows come from `source`, or a list / row in scope
    const rowAs = typeof node.as === 'string' ? node.as : 'p';
    if (Object.values(spec.props).some((p) => ['rowText', 'rowValue', 'rowTo'].includes(p.kind.k))) {
      let item: Ty | undefined;
      if (node.source && typeof node.source === 'object') {
        const src = node.source as ViewSource;
        const e = 'read' in src ? this.model.reads.get(src.read)?.rows : this.model.entity.get(src.entity);
        if (e) item = { k: 'row', entity: e, public: 'read' in src ? false : !!src.public, detail: false };
      } else {
        const listPath = (node.items ?? node.points) as unknown;
        if (typeof listPath === 'string' && listPath.startsWith('$')) {
          const b = this.path(f, listPath, scope, `${where}/${node.items !== undefined ? 'items' : 'points'}`);
          if (b) item = b.ty.k === 'list' ? b.ty.item : b.ty;
        }
      }
      if (item) {
        if (RESERVED_ROOTS.includes(rowAs)) this.d.error(`${where}/as`, `"${rowAs}" is a reserved name; pick another \`as\``);
        const vars = new Map(scope.vars);
        vars.set(rowAs, { js: `$${rowAs}`, ty: item.k === 'rel' ? { k: 'row', entity: item.entity, public: item.public, detail: false } : item });
        ctx.rowScope = { ...scope, vars };
        ctx.rowAs = rowAs;
      }
    }
    const attrs: string[] = ['v={v}'];
    let children: string[] = [];
    for (const [name, prop] of Object.entries(spec.props)) {
      const raw = node[name];
      const w = `${where}/${name}`;
      // the row alias is the compiler's: the element gets the row functions it names
      if (name === 'as') continue;
      if (raw === undefined) {
        if (prop.required) this.d.error(where, `a ${n.el} needs "${name}" (${prop.doc})`);
        continue;
      }
      if (name === 'children' && prop.kind.k === 'slot') {
        children = this.children(f, raw as ViewChild[], { ...scope, inline: false }, w);
        continue;
      }
      if (name === 'name' && (prop.kind.k === 'text' || prop.kind.k === 'rowText')) {
        attrs.push(`personName={${this.widgetProp(ctx, prop, raw, w)}}`);
        continue;
      }
      attrs.push(`${name}={${this.widgetProp(ctx, prop, raw, w)}}`);
    }
    if (node.variant !== undefined) attrs.push(`variant=${q(String(node.variant))}`);
    if (node.parts !== undefined) attrs.push(`parts={${JSON.stringify(node.parts)}}`);
    if (ctx.formUsed && scope.form) attrs.push(`form={${scope.form.handle}}`);
    if (n.el === 'steps' && scope.wizard) attrs.push('wizard={w}');
    if (n.el === 'steps' && !scope.wizard && node.items === undefined) this.d.error(where, 'a steps outside a wizard lists its `items` (and `current`)');
    // a state is worded by its workflow's labels: the status pill (a card's, a table's status columns) gets its name
    const stateProp = n.el === 'status' ? 'value' : n.el === 'card' ? 'status' : undefined;
    if (stateProp && typeof node[stateProp] === 'string' && (node[stateProp] as string).startsWith('$')) {
      const raw = node[stateProp] as string;
      const b = this.path(f, raw, scope, `${where}/${stateProp}`);
      const e = b?.ty.k === 'scalar' && b.ty.t === 'state' ? b.ty.entity : undefined;
      if (b && !e) this.d.error(`${where}/${stateProp}`, `${raw} is not a workflow state (a status shows a record's "state")`);
      if (e?.workflow) attrs.push(`workflow=${q(e.workflow)}`);
    }
    // U4–U9, A9, A1: the account and workspace elements stand on their backends
    if ((n.el === 'accountSettings' || n.el === 'sessions' || n.el === 'userAdmin') && !this.model.auth) this.d.error(where, `${n.el} needs accounts: add \`backend.auth\` (true is enough)`);
    if ((n.el === 'workspaceSwitcher' || n.el === 'members') && !this.model.tenancy) this.d.error(where, `${n.el} needs workspaces: add \`backend.tenancy\``);
    if (n.el === 'chat') {
      const c = this.model.chat;
      if (!c) this.d.error(where, 'this app has no chat: add `backend.chat` (who may talk to whom)');
      const e = ctx.rows?.record;
      if (e) {
        if (c && !c.records.some((r) => r.entity === e.name)) this.d.error(`${where}/record`, `${e.name} has no chat: add { "entity": "${e.name}", "members": [...] } to backend.chat.records`);
        attrs.push(`entity=${q(e.name)}`);
      }
      if (node.place !== undefined && node.variant !== 'dock') this.d.warn(`${where}/place`, '`place` is for the dock variant');
    }
    if (n.el === 'board') {
      const e = ctx.sources?.source?.entity;
      if (e) {
        const enumField = (name: unknown) => typeof name === 'string' && e.field.get(name)?.type === 'enum';
        if (node.by !== undefined && !enumField(node.by)) this.d.error(`${where}/by`, `${e.name}.${String(node.by)} is not an enum field: its values are the columns`);
        if (node.by === undefined && !e.workflow) this.d.error(where, `${e.name} has no workflow: say which enum field the columns are (\`by\`)`);
        const keys = node.by !== undefined ? (e.field.get(String(node.by))?.values ?? []) : (e.states ?? []);
        for (const [i, c] of ((node.columns as string[] | undefined) ?? []).entries()) if (!keys.includes(c)) this.d.error(`${where}/columns/${i}`, `"${c}" is not one of ${keys.join(', ')}`);
        if (node.tag !== undefined && !enumField(node.tag)) this.d.error(`${where}/tag`, `${e.name}.${String(node.tag)} is not an enum field`);
        if (node.lanes !== undefined && !e.field.get(String(node.lanes))) this.d.error(`${where}/lanes`, `${e.name} has no field "${String(node.lanes)}"`);
        if (node.variant === 'swimlanes' && node.lanes === undefined) this.d.error(where, 'swimlanes need `lanes`: the field that groups the cards');
        for (const k of Object.keys((node.wip as Record<string, unknown> | undefined) ?? {})) if (!keys.includes(k)) this.d.error(`${where}/wip/${k}`, `"${k}" is not a column`);
        if (!e.ui.rank) this.d.warn(where, `${e.name} keeps no hand-made order, so cards can move between columns but not up or down: add "ui": { "rank": true }`);
      }
    }
    if (n.el === 'gantt') {
      const e = ctx.sources?.source?.entity;
      if (e) {
        const dateField = (name: unknown, key: string) => {
          if (name === undefined) return;
          const f = e.field.get(String(name));
          if (!f || !['date', 'datetime'].includes(f.type)) this.d.error(`${where}/${key}`, `${e.name}.${String(name)} is not a date field`);
        };
        dateField(node.start, 'start');
        dateField(node.end, 'end');
        if (node.group !== undefined && !e.field.get(String(node.group))) this.d.error(`${where}/group`, `${e.name} has no field "${String(node.group)}"`);
        if (node.variant === 'lanes' && node.group === undefined) this.d.error(where, 'lanes need `group`: the field that names each lane');
        if (node.color !== undefined && e.field.get(String(node.color))?.type !== 'enum') this.d.error(`${where}/color`, `${e.name}.${String(node.color)} is not an enum field`);
        const l = node.links as { entity?: string; from?: string; to?: string } | undefined;
        if (l?.entity) {
          const le = this.model.entity.get(l.entity);
          if (!le) this.d.error(`${where}/links/entity`, `unknown entity "${l.entity}"`);
          else
            for (const k of ['from', 'to'] as const) {
              const f = le.field.get(String(l[k]));
              if (!f || f.type !== 'relation' || f.target !== e.name) this.d.error(`${where}/links/${k}`, `${le.name}.${String(l[k])} must be a relation to ${e.name}`);
            }
          if (le && !le.acyclic.length) this.d.warn(`${where}/links`, `${le.name} doesn't refuse loops: add { "acyclic": { "from": "${l.from}", "to": "${l.to}" } } to its invariants`);
        }
      }
    }
    if (n.el === 'attachments') {
      // the record's entity, so the element knows its rules and the API what the files belong to
      const fromRow = ctx.rows?.record;
      const named = typeof node.entity === 'string' ? this.model.entity.get(node.entity) : undefined;
      if (typeof node.entity === 'string' && !named) this.d.error(`${where}/entity`, `unknown entity "${node.entity}"`);
      const e = named ?? fromRow;
      if (!node.record && !node.name) this.d.error(where, 'attachments show a `record`\'s files, or carry a create form\'s files in `name`');
      if (node.name && !node.record && !node.entity) this.d.error(where, 'in a create form, say which entity the new record is (`entity`)');
      if (e && !e.attachments) this.d.error(where, `${e.name} takes no files: give it "attachments" (FORMAT.md, entities)`);
      if (e && !named) attrs.push(`entity=${q(e.name)}`);
    }
    if (n.el === 'importWizard') {
      const e = typeof node.entity === 'string' ? this.model.entity.get(node.entity) : undefined;
      if (!e) this.d.error(`${where}/entity`, `unknown entity "${String(node.entity)}"`);
      else if (!e.import) this.d.error(`${where}/entity`, `${e.name} can't be imported: give it "import": true (or a key)`);
    }
    if (n.el === 'timeTracker') {
      // the entry's date, its minutes, what it is for, whose it is and its note, from the entity's fields
      const e = typeof node.entity === 'string' ? this.model.entity.get(node.entity) : undefined;
      if (!e) this.d.error(`${where}/entity`, `unknown entity "${String(node.entity)}"`);
      else {
        const rec = ctx.rows?.record;
        const date = e.fields.find((x) => x.type === 'date' && !x.system);
        const minutes = e.fields.find((x) => x.type === 'int' && /^(minutes|mins|duration)$/i.test(x.name)) ?? e.fields.find((x) => x.kind === 'duration');
        const tenant = this.model.tenancy?.entity;
        const rels = e.fields.filter((x) => x.type === 'relation' && !x.many && !x.system && x.target !== tenant);
        const forField = rec ? rels.find((x) => x.target === rec.name) : rels.find((x) => !x.external && x.target !== 'User');
        const person = rels.find((x) => x.external || x.target === 'User');
        const note = e.fields.find((x) => (x.type === 'string' || x.type === 'text') && /^(note|notes|description|what)$/.test(x.name));
        if (!date) this.d.error(`${where}/entity`, `${e.name} has no date field: an entry needs the day it was on`);
        if (!minutes) this.d.error(`${where}/entity`, `${e.name} has no "minutes" (int) or duration field: an entry needs how long it took`);
        if (rec && !forField) this.d.error(`${where}/record`, `${e.name} has no relation to ${rec.name}: an entry can't say what it was for`);
        if (!rec && node.variant !== 'timesheet') this.d.error(where, 'a bar or card times a `record` (a task); the timesheet needs none');
        if (!e.api.create.length) this.d.error(`${where}/entity`, `nobody may create ${e.name}: give it "create" in its api`);
        if (date && minutes) {
          const spec = { date: date.name, minutes: minutes.name, unit: minutes.kind === 'duration' ? 'seconds' : 'minutes', ...(forField ? { for: forField.name, forKey: forField.fk } : {}), ...(person ? { person: person.name, personKey: person.fk } : {}), ...(note ? { note: note.name } : {}) };
          attrs.push(`fields={${JSON.stringify(spec)}}`);
        }
      }
    }
    if (n.el === 'rowActions') {
      const e = ctx.rows?.record;
      if (e) attrs.push(`entity=${q(e.name)}`);
      if (e && node.edit === true && !e.api.update.length) this.d.error(`${where}/edit`, `nobody may update ${e.name}`);
      if (e && node.delete === true && !e.api.delete.length) this.d.error(`${where}/delete`, `nobody may delete ${e.name}`);
    }
    if (n.el === 'jobProgress') {
      const jm = typeof node.job === 'string' ? this.model.jobs.get(node.job) : undefined;
      if (!jm) this.d.error(`${where}/job`, `no job "${String(node.job)}"${suggest(String(node.job), this.model.jobs.keys())} (a workflow of kind "job")`);
      else {
        attrs.push(`jobLabel=${q(jm.label)}`);
        const given = node.input && typeof node.input === 'object' ? Object.keys(node.input as object) : [];
        for (const [k, inp] of Object.entries(jm.input)) if ((inp as { required?: boolean }).required && !given.includes(k)) this.d.error(`${where}/input`, `the job ${jm.name} needs "${k}": give it in "input"`);
        for (const k of given) if (!(k in jm.input)) this.d.error(`${where}/input/${k}`, `the job ${jm.name} takes no "${k}"${suggest(k, Object.keys(jm.input))}`);
      }
    }
    if (n.el === 'splitView') {
      const kids = Array.isArray(n.children) ? n.children.length : 0;
      if (kids !== 2) this.d.error(where, `a splitView has two children, the list then the chosen record (it has ${kids})`);
      // the chosen record is a page load read from the address
      const m = typeof node.record === 'string' ? /^\$page\.(\w+)$/.exec(node.record) : null;
      const load = m && scope.page ? (scope.page as { load?: Record<string, { by?: Record<string, unknown> }> }).load?.[m[1]] : undefined;
      if (m && scope.page && Object.values(load?.by ?? {})[0] !== `$query.${String(node.param)}`) this.d.error(`${where}/record`, `the page loads "${m[1]}" by { "id": "$query.${String(node.param)}" } so the choice in the address opens it`);
    }
    if (n.el === 'activityLog') {
      const e = ctx.rows?.record;
      if (e && !e.auditLog && !e.workflow && !e.comments) this.d.error(where, `${e.name} keeps no story: give it "audit": "log" (changes), a workflow, or comments`);
      if (e) attrs.push(`entity=${q(e.name)}`);
    }
    if (n.el === 'comments') {
      // the record's entity: the API's path and its rules
      const e = ctx.rows?.record;
      if (e && !e.comments) this.d.error(where, `${e.name} has no comments: give it "comments": true`);
      if (e) attrs.push(`entity=${q(e.name)}`);
    }
    if (n.el === 'scanner' && typeof n.input === 'string' && scope.form) {
      // a scanned code is text: a record input needs the field the code is found by
      const info = scope.form.inputs.get(n.input);
      if (info?.kind === 'ref') {
        if (typeof n.lookup !== 'string') this.d.error(`${where}/input`, `"${n.input}" picks a ${info.entity ?? 'record'}, but a scan reads a code: add "lookup": "<the ${info.entity ?? 'record'} field the code holds, e.g. reference>"`);
        else if (info.entity) {
          const te = this.model.entity.get(info.entity);
          if (te && !te.field.has(n.lookup)) this.d.error(`${where}/lookup`, `${info.entity} has no field "${n.lookup}"`);
          attrs.push(`lookupEntity=${q(info.entity)}`);
        }
      } else if (typeof n.lookup === 'string') this.d.error(`${where}/lookup`, '"lookup" is for an input that picks a record');
    }
    if (n.el === 'schedule') {
      const e = ctx.sources?.source?.entity;
      if (e?.workflow) attrs.push(`workflow=${q(e.workflow)}`);
    }
    // a whole record is read with `facts` and its fields; keyValue is for a json value, and would show ids and stamps
    if (n.el === 'keyValue' && typeof n.value === 'string' && /^\$(page|row|item)\.[A-Za-z]\w*$/.test(n.value)) this.d.warn(`${where}/value`, `keyValue shows a json value; to show a record use { "el": "facts", "record": ${JSON.stringify(n.value)}, "fields": [ … ] }`);
    // a record's field, read (prose, keyValue) or changed in place (fileInput, richText): the field's kind decides
    if (n.el === 'fileInput' || n.el === 'richText' || n.el === 'prose' || n.el === 'keyValue' || spec.binds) {
      const e = ctx.rows?.record;
      const fieldName = typeof node.field === 'string' ? node.field : undefined;
      const want: Record<string, { ok: (fm: FieldModel) => boolean; what: string }> = {
        fileInput: { ok: (fm) => fm.type === 'file' || (fm.type === 'list' && fm.of === 'file'), what: 'a file field ("image", "file", "signature", "image[]")' },
        richText: { ok: (fm) => fm.kind === 'richtext', what: 'a richtext field' },
        prose: { ok: (fm) => fm.type === 'text' || fm.type === 'string', what: 'a text field (richtext, markdown or plain text)' },
        keyValue: { ok: (fm) => fm.type === 'json', what: 'a json field' },
      };
      // a family element says what it binds in its spec (widgets-kit.ts `binds`)
      if (spec.binds && !want[n.el]) {
        const b = spec.binds;
        want[n.el] = {
          ok: (fm) => !!(b.types?.includes(fm.type) || (fm.kind && b.kinds?.includes(fm.kind)) || (fm.type === 'list' && fm.of && b.lists?.includes(fm.kind ?? fm.of))),
          what: b.what,
        };
      }
      const edits = n.el === 'fileInput' || n.el === 'richText' || !!spec.binds?.edits;
      if (fieldName === undefined && (n.el === 'fileInput' || n.el === 'richText' || (spec.binds && spec.props.field?.required))) {
        /* `field` is required: the generic check said so */
      } else if (fieldName !== undefined && node.value !== undefined) this.d.error(where, `a ${n.el} shows a record's \`field\` or a \`value\`, not both`);
      else if (fieldName !== undefined && !e) this.d.error(`${where}/record`, `a ${n.el}'s field is on a record: say which ("record": "$page.x")`);
      else if (fieldName !== undefined && node.input !== undefined) this.d.error(where, `a ${n.el} keeps a record's \`field\` or fills a form \`input\`, not both`);
      else if (fieldName === undefined && node.value === undefined && !(spec.props.input && node.input !== undefined)) this.d.error(where, `a ${n.el} shows a record's \`field\` (with \`record\`) or a \`value\``);
      else if (e && fieldName !== undefined) {
        const fm = e.field.get(fieldName);
        if (!fm) this.d.error(`${where}/field`, `${e.name} has no field "${fieldName}"${suggest(fieldName, e.field.keys())}`);
        else if (!want[n.el].ok(fm)) this.d.error(`${where}/field`, `${e.name}.${fieldName} is ${fm.kind ?? fm.type}; a ${n.el} takes ${want[n.el].what}`);
        else {
          const info = { name: fm.name, label: this.deps.fieldLabel(e, fm.name), type: fm.type, ...(fm.kind ? { kind: fm.kind } : {}), ...(fm.of ? { of: fm.of } : {}), entity: e.name };
          attrs.push(`entity=${q(e.name)}`, `info={${JSON.stringify(info)}}`);
          // a change in place needs a way to save it
          if (edits && node.readOnly !== true && !e.api.update.length) this.d.error(where, `nobody may update ${e.name}, so a ${n.el} can't save: add "update" to its api, or set "readOnly": true`);
        }
      }
    }
    // the record's entity, so the element needn't be told it (reactions on a post, the zone a map draws)
    if ((n.el === 'reactions' && node.entity === undefined) || (n.el === 'map' && node.draw === 'area')) {
      const e = ctx.rows?.record;
      if (e) attrs.push(`entity=${q(e.name)}`);
      else if (n.el === 'reactions') this.d.error(where, 'a reactions element names its `record` (a row in scope) or its `entity`');
    }
    if (n.el === 'dataTable') {
      const e = ctx.sources?.source?.entity;
      if (e?.workflow) attrs.push(`workflow=${q(e.workflow)}`);
      for (const [i, c] of ((node.columns as Record<string, unknown>[] | undefined) ?? []).entries()) {
        if ((c.value === undefined) === (c.status === undefined)) this.d.error(`${where}/columns/${i}`, 'a column shows a `value` (a template) or a `status` (a state field), one of the two');
        if (typeof c.status === 'string' && e && c.status !== `$${ctx.rowAs ?? 'p'}.state`) this.d.error(`${where}/columns/${i}/status`, `a status column shows the row's state: "$${ctx.rowAs ?? 'p'}.state"`);
        // the professional tier names fields of the rows' entity
        if (e && typeof c.sort === 'string' && !['createdAt', 'updatedAt', 'state'].includes(c.sort) && !e.field.get(c.sort)) this.d.error(`${where}/columns/${i}/sort`, `${e.name} has no field "${c.sort}" to sort by${suggest(c.sort, e.field.keys())}`);
        if (e && typeof c.total === 'string' && c.total !== 'count') {
          const [kind, fname] = c.total.split(':');
          const tf = e.field.get(fname ?? '');
          if (kind !== 'sum' || !tf || !['int', 'money', 'decimal'].includes(tf.type)) this.d.error(`${where}/columns/${i}/total`, `"count", or "sum:<a number field of ${e.name}>"`);
        }
        if (e && typeof c.edit === 'string') {
          const ef = e.field.get(c.edit);
          if (!ef || !['enum', 'boolean', 'string', 'text', 'int', 'money', 'decimal', 'date', 'percent'].includes(ef.type) || ef.many) this.d.error(`${where}/columns/${i}/edit`, `${e.name}.${c.edit} can't be changed in a cell (a choice, yes/no, text, a number or a day can)`);
          else if (ef.system || !e.api.update.length) this.d.error(`${where}/columns/${i}/edit`, `${e.name}.${c.edit} is not changed by people (${ef.system ? 'the server keeps it' : `nobody may update ${e.name}`})`);
        }
      }
      if (e) {
        for (const [i, name] of ((node.filters as string[] | undefined) ?? []).entries()) {
          const ff = e.field.get(name);
          if (!(name === 'state' && e.workflow) && (!ff || !['enum', 'boolean'].includes(ff.type) || ff.many)) this.d.error(`${where}/filters/${i}`, `${e.name}.${name} is not a choice or yes/no field to filter by`);
        }
        for (const [i, b] of ((node.bulk as Record<string, unknown>[] | undefined) ?? []).entries()) {
          const ways = ['field', 'transition', 'delete'].filter((k) => b[k] !== undefined && b[k] !== false);
          if (ways.length !== 1) this.d.error(`${where}/bulk/${i}`, 'a bulk action sets a `field` (to `value`), makes a `transition`, or `delete`s: one of them');
          if (typeof b.transition === 'string' && !this.model.workflows.some((w) => w.subject === e.name && w.transition.has(b.transition as string))) this.d.error(`${where}/bulk/${i}/transition`, `${e.name} has no move "${b.transition}"`);
          if (typeof b.field === 'string') {
            const bf = e.field.get(b.field);
            if (!bf || bf.system) this.d.error(`${where}/bulk/${i}/field`, `${e.name}.${b.field} is not a field people set`);
            else if (bf.type === 'enum' && !bf.values?.includes(String(b.value))) this.d.error(`${where}/bulk/${i}/value`, `"${b.value}" is not one of ${bf.values?.join(', ')}`);
          }
          if (b.delete && !e.api.delete.length) this.d.error(`${where}/bulk/${i}`, `nobody may delete ${e.name}`);
        }
        if (node.bulk && !node.select) this.d.error(`${where}/bulk`, 'bulk actions work on chosen rows: add "select": true');
        const ra = node.rowActions as string[] | undefined;
        if (ra?.includes('edit') && !e.api.update.length) this.d.error(`${where}/rowActions`, `nobody may update ${e.name}`);
        if (ra?.includes('delete') && !e.api.delete.length) this.d.error(`${where}/rowActions`, `nobody may delete ${e.name}`);
        if (node.views && !this.model.auth) this.d.error(`${where}/views`, 'saved views keep what each person saved: they need accounts (backend.auth)');
      }
    }
    this.widgetChecks(ctx, node);
    attrs.push(this.markProp(where), ...this.className(f, node.class as string | undefined, n.classIf, scope, where));
    if (!f.els.has(spec.module)) f.els.set(spec.module, new Set());
    f.els.get(spec.module)!.add(spec.component);
    if (scope.staggerItem) {
      if (!f.els.has('motion')) f.els.set('motion', new Set());
      f.els.get('motion')!.add('ElStaggerItem');
      return wrap('ElStaggerItem', ['as="div"'], wrap(spec.component, attrs, children));
    }
    return wrap(spec.component, attrs, children);
  }

  /** One widget prop → a JS expression, by its kind. */
  widgetProp(ctx: WidgetCtx, prop: WidgetProp, raw: unknown, w: string): string {
    const { f, scope } = ctx;
    const k = prop.kind;
    switch (k.k) {
      case 'lit':
        return JSON.stringify(raw);
      case 'text':
        return this.attrText(f, String(raw), scope, w);
      case 'record':
        return JSON.stringify(raw);
      case 'icon':
        f.icons.add(String(raw));
        return `${String(raw)}Icon`;
      case 'roles':
        return arr(this.deps.roles(String(raw), w) ?? []);
      case 'field': {
        // a field of the element's rows (the `source` prop compiled before it) or of its record
        const name = String(raw);
        const e = k.of === 'record' ? ctx.rows?.record : ctx.sources?.[k.of ?? 'source']?.entity;
        if (!e) {
          this.d.error(w, `"${name}" names a field of the ${ctx.el}'s ${k.of === 'record' ? 'record' : 'rows'}: give it its ${k.of === 'record' ? '`record`' : `\`${k.of ?? 'source'}\``} first`);
          return q(name);
        }
        const fm = e.field.get(name);
        const builtIn = ['id', 'createdAt', 'updatedAt', ...(e.workflow ? ['state'] : [])].includes(name);
        if (!fm && !builtIn) this.d.error(w, `${e.name} has no field "${name}"${suggest(name, e.field.keys())}`);
        else if (fm && (k.types || k.kinds) && !(k.types?.includes(fm.type) || (fm.kind && k.kinds?.includes(fm.kind)))) {
          this.d.error(w, `${e.name}.${name} is ${fm.kind ?? fm.type}; this takes ${[...(k.types ?? []), ...(k.kinds ?? [])].join(', ')}`);
        }
        return q(name);
      }
      case 'value':
        return this.widgetValue(ctx, raw, k.ty, scope, w);
      case 'input': {
        const form = scope.form;
        if (!form) {
          this.d.error(w, `"${String(raw)}" names a form input, but this ${ctx.el} is not in a form or wizard`);
          return q(String(raw));
        }
        const info = form.inputs.get(String(raw));
        if (!info) this.d.error(w, `"${String(raw)}" is not an input of this form${suggest(String(raw), form.inputs.keys())} (inputs: ${[...form.inputs.keys()].join(', ') || 'none'})`);
        else if (k.kinds && !k.kinds.includes(info.kind)) this.d.error(w, `"${String(raw)}" is ${info.kind === 'ref' ? `a ${info.entity ?? 'record'}` : `a ${info.kind}`}; a ${ctx.el} sets ${k.kinds.join(' or ')}`);
        form.bound.push({ name: String(raw), step: form.step });
        ctx.formUsed = true;
        return q(String(raw));
      }
      case 'source': {
        const src = this.source(f, raw as ViewSource, scope, w);
        ctx.sources ??= {};
        if (src) ctx.sources[w.split('/').pop()!] = { entity: src.entity, public: src.public };
        return src?.obj ?? 'undefined';
      }
      case 'to':
        return this.to(f, raw as ViewTo, scope, w).href;
      case 'run': {
        const a = raw as RunAction;
        const r = this.runAction(f, a, scope, w);
        if (!r) return 'undefined';
        ctx.runs ??= {};
        ctx.runs[w.split('/').pop()!] = r.inputs;
        return `{ spec: ${r.spec}, record: ${r.record ?? 'null'} }`;
      }
      case 'slot': {
        const isTrigger = w.endsWith('/trigger');
        const kids = this.children(f, raw as ViewChild[], { ...scope, inline: isTrigger, interactive: isTrigger || scope.interactive }, w);
        return kids.length ? `<>${kids.map((l) => l.trim()).join('')}</>` : 'null';
      }
      case 'rowText':
      case 'rowValue':
      case 'rowTo': {
        if (!ctx.rowScope || !ctx.rowAs) {
          this.d.error(w, `per-row values need the ${ctx.el}'s rows (a \`source\`, or a list in scope)`);
          return 'undefined';
        }
        const a = ctx.rowAs;
        let body: string;
        if (k.k === 'rowText') body = this.attrText(f, String(raw), ctx.rowScope, w);
        else if (k.k === 'rowTo') body = this.to(f, raw as ViewTo, ctx.rowScope, w).href;
        else body = this.widgetValue(ctx, raw, 'any', ctx.rowScope, w);
        f.kitTypes.add('ViewRow');
        return `($${a}: ViewRow) => ${body}`;
      }
      case 'table':
        return JSON.stringify(raw);
      case 'items': {
        if (!Array.isArray(raw)) return '[]';
        const rows = raw.map((item, i) => this.widgetObject(ctx, k.of, item as Record<string, unknown>, `${w}/${i}`));
        return `[${rows.join(', ')}]`;
      }
      case 'object':
        return this.widgetObject(ctx, k.of, raw as Record<string, unknown>, w);
    }
  }

  widgetObject(ctx: WidgetCtx, of: Record<string, WidgetProp>, obj: Record<string, unknown>, w: string): string {
    const parts: string[] = [];
    for (const [name, prop] of Object.entries(of)) {
      const raw = obj?.[name];
      if (raw === undefined) {
        if (prop.required) this.d.error(w, `needs "${name}" (${prop.doc})`);
        continue;
      }
      parts.push(`${prop_(name)}: ${this.widgetProp(ctx, prop, raw, `${w}/${name}`)}`);
    }
    return `{ ${parts.join(', ')} }`;
  }

  /** A value prop: a $path (typed), a template, or a literal. */
  widgetValue(ctx: WidgetCtx, raw: unknown, ty: string | undefined, scope: Scope, w: string): string {
    const { f } = ctx;
    if (typeof raw === 'string' && raw.startsWith('$') && !raw.includes('{') && !raw.includes(' ')) {
      if (raw === '$now') return 'v.now';
      const b = this.path(f, raw, scope, w);
      if (!b) return 'undefined';
      const t = b.ty;
      const scalar = t.k === 'scalar' ? t.t : undefined;
      const bad = (want: string) => this.d.error(w, `${raw} is ${t.k === 'scalar' ? `a ${scalar}` : t.k === 'list' ? 'a list' : t.k === 'row' || t.k === 'rel' ? `a ${t.entity.name}` : 'not a value'}; this takes ${want}`);
      if (ty === 'number' && t.k !== 'any' && !(t.k === 'scalar' && ['int', 'money', 'any'].includes(scalar!))) bad('a number');
      if ((ty === 'date' || ty === 'datetime') && t.k !== 'any' && !(t.k === 'scalar' && ['date', 'datetime', 'string'].includes(scalar!))) bad('a date');
      if (ty === 'boolean' && t.k !== 'any' && !(t.k === 'scalar' && scalar === 'boolean')) bad('true / false');
      if (ty === 'row' && !['row', 'rel', 'any'].includes(t.k)) bad('a record');
      if (ty === 'list' && !['list', 'any'].includes(t.k)) bad('a list');
      if (ty === 'string' && t.k !== 'any' && !(t.k === 'scalar')) bad('text');
      if (ty === 'row' || ty === 'list' || ty === 'any') {
        if (t.k === 'row' || t.k === 'rel') {
          ctx.rows ??= {};
          ctx.rows[w.split('/').pop()!] = t.entity;
        }
        return b.js;
      }
      return b.js;
    }
    if (typeof raw === 'string' && raw.includes('{')) return this.attrText(f, raw, scope, w);
    if (ty === 'number' && typeof raw !== 'number' && raw !== null) this.d.error(w, `${JSON.stringify(raw)} is not a number`);
    return JSON.stringify(raw);
  }

  /** What a widget's generic props can't say: the rows and fields it binds must exist and fit. */
  widgetChecks(ctx: WidgetCtx, node: Record<string, unknown>): void {
    const { where } = ctx;
    if ((PUBLIC_ONLY.has(ctx.el) || WIDGETS[ctx.el as WidgetEl]?.publicOnly) && this.inConsole(ctx.scope)) this.d.error(where, `a ${ctx.el} is for public and customer pages: a working screen doesn't perform`);
    const entityOf = (name: unknown, w: string) => {
      const e = this.model.entity.get(String(name));
      if (!e) this.d.error(w, `unknown entity "${String(name)}"${suggest(String(name), this.model.entity.keys())}`);
      return e;
    };
    const fieldOf = (e: EntityModel | undefined, name: unknown, w: string, types?: string[]) => {
      if (!e || name === undefined) return undefined;
      const fm = e.field.get(String(name));
      if (!fm) {
        this.d.error(w, `${e.name} has no field "${String(name)}"${suggest(String(name), e.field.keys())}`);
        return undefined;
      }
      if (types && !types.includes(fm.type)) this.d.error(w, `${e.name}.${fm.name} is ${fm.type}; this needs ${types.join(' or ')}`);
      return fm;
    };
    const srcEntity = (key: string) => ctx.sources?.[key]?.entity;
    switch (ctx.el) {
      case 'siteHeader': {
        const menus = this.model.frontend.menus ?? {};
        if (typeof node.tabs === 'string' && !(node.tabs in menus)) this.d.error(`${where}/tabs`, `unknown menu "${node.tabs}"${suggest(node.tabs, Object.keys(menus))} (frontend.menus)`);
        if (node.bell && !this.model.frontend.navbar.notifications) this.d.error(`${where}/bell`, 'the bell opens frontend.navbar.notifications.page; set navbar.notifications');
        if (node.account) {
          const acct = this.model.frontend.navbar.account;
          if (!acct.signedOut.length && !Object.keys(acct.byRole).length) this.d.warn(`${where}/account`, 'frontend.navbar.account has no links: the menu only signs out');
        }
        break;
      }
      case 'siteFooter': {
        for (const [ci, c] of ((node.columns as { lines?: Record<string, unknown>[] }[] | undefined) ?? []).entries()) {
          for (const [li, l] of (c.lines ?? []).entries()) {
            const w = `${where}/columns/${ci}/lines/${li}`;
            if (l.to !== undefined && l.href !== undefined) this.d.error(w, 'a line links to a page (`to`) or outside the app (`href`), not both');
            if (typeof l.href === 'string' && !/^(https:\/\/|mailto:|tel:)/.test(l.href)) this.d.error(`${w}/href`, 'href is for https://, mailto: or tel: links — use `to` for the app\'s own pages');
          }
        }
        break;
      }
      case 'navLinks':
      case 'mobileNav': {
        const menus = this.model.frontend.menus ?? {};
        if (typeof node.menu === 'string' && !(node.menu in menus)) this.d.error(`${where}/menu`, `unknown menu "${node.menu}"${suggest(node.menu, Object.keys(menus))} (frontend.menus)`);
        if (node.links !== undefined && node.menu !== undefined) this.d.error(where, `a ${ctx.el} shows \`links\` or a \`menu\`, not both`);
        if (ctx.el === 'navLinks' && node.links === undefined && node.menu === undefined) this.d.error(where, 'a navLinks lists `links` or names a frontend.menus key (`menu`)');
        if (ctx.el === 'mobileNav' && node.links === undefined && node.menu === undefined && node.account === false && !node.actions && !node.notes && !node.children && !node.theme) {
          this.d.error(where, 'this mobileNav has nothing in it: put a navLinks in its header, or give it links, a menu or actions');
        }
        break;
      }
      case 'accountMenu': {
        if (node.side !== undefined && node.panel !== 'sheet') this.d.error(`${where}/side`, '`side` is where a sheet comes from: set panel: "sheet"');
        if (node.icon !== undefined && !['icon', 'pill'].includes(String(node.variant ?? 'face'))) this.d.warn(`${where}/icon`, 'the icon shows on an `icon` or `pill` trigger only');
        const acct = this.model.frontend.navbar.account;
        if (!acct.signedOut.length && !Object.keys(acct.byRole).length) this.d.warn(where, 'frontend.navbar.account has no links: the menu only signs out');
        break;
      }
      case 'bell':
        if (!this.model.frontend.navbar.notifications) this.d.error(where, 'the bell opens frontend.navbar.notifications.page; set navbar.notifications');
        break;
      case 'footerLinks': {
        if (node.columns === undefined && !this.model.frontend.footer?.columns?.length) this.d.error(where, 'footerLinks draws frontend.footer.columns: set them, or give it `columns`');
        for (const [ci, c] of ((node.columns as { lines?: Record<string, unknown>[] }[] | undefined) ?? []).entries()) {
          for (const [li, l] of (c.lines ?? []).entries()) {
            const w = `${where}/columns/${ci}/lines/${li}`;
            if (l.to !== undefined && l.href !== undefined) this.d.error(w, 'a line links to a page (`to`) or outside the app (`href`), not both');
            if (typeof l.href === 'string' && !/^(https:\/\/|mailto:|tel:)/.test(l.href)) this.d.error(`${w}/href`, 'href is for https://, mailto: or tel: links — use `to` for the app\'s own pages');
          }
        }
        break;
      }
      case 'socialLinks':
        if (!this.model.frontend.footer?.social?.length) this.d.error(where, 'socialLinks draws frontend.footer.social: set it');
        break;
      case 'smallPrint':
        if (node.payments && !this.model.frontend.footer?.payments?.length) this.d.error(`${where}/payments`, 'payments draws frontend.footer.payments: set them');
        break;
      case 'toggle': {
        const e = entityOf(node.entity, `${where}/entity`);
        const fm = fieldOf(e, node.field, `${where}/field`, ['relation']);
        const target = ctx.rows?.target;
        if (fm && target && fm.target !== target.name) this.d.error(`${where}/target`, `${e!.name}.${fm.name} links to ${fm.target}, not ${target.name}`);
        if (e) {
          const roles = ctx.scope.roles;
          if (!e.api.create.length || !e.api.delete.length) this.d.error(`${where}/entity`, `${e.name} needs api.create and api.delete for the viewer's role (a toggle adds and removes rows)`);
          if (roles && !roles.some((r) => e.api.create.includes(r))) this.d.warn(where, `none of the roles that see this (${roles.join(', ')}) may create ${e.name}; visitors are sent to sign in`);
        }
        break;
      }
      case 'thread': {
        const e = entityOf(node.entity, `${where}/entity`);
        const fm = fieldOf(e, node.field, `${where}/field`, ['relation']);
        const conv = ctx.rows?.conversation;
        if (fm && conv && fm.target !== conv.name) this.d.error(`${where}/field`, `${e!.name}.${fm.name} links to ${fm.target}, not ${conv.name}`);
        fieldOf(e, node.body ?? 'body', `${where}/body`, ['text', 'string']);
        fieldOf(e, node.sender ?? 'sender', `${where}/sender`, ['enum', 'string']);
        if (node.time !== undefined) fieldOf(e, node.time, `${where}/time`, ['datetime']);
        const send = ctx.runs?.send;
        const bodyInput = String(node.body ?? 'body');
        if (send && !send.has(bodyInput)) this.d.error(`${where}/send`, `the send action takes no "${bodyInput}" input (it takes: ${[...send.keys()].join(', ') || 'none'})`);
        const qr = node.quickReplies as Record<string, string> | undefined;
        if (qr) {
          const qe = entityOf(qr.entity, `${where}/quickReplies/entity`);
          fieldOf(qe, qr.title, `${where}/quickReplies/title`);
          fieldOf(qe, qr.body, `${where}/quickReplies/body`);
          if (qr.sort !== undefined) {
            const [field, dir = 'asc'] = qr.sort.split(':');
            fieldOf(qe, field, `${where}/quickReplies/sort`);
            if (dir !== 'asc' && dir !== 'desc') this.d.error(`${where}/quickReplies/sort`, `sort is "field:asc" or "field:desc", not "${qr.sort}"`);
          }
        }
        break;
      }
      case 'map':
      case 'avatars': {
        const e = srcEntity('source') ?? ctx.rows?.points ?? (ctx.rowScope?.vars.get(ctx.rowAs ?? '')?.ty as { entity?: EntityModel } | undefined)?.entity;
        if (ctx.el === 'map') {
          // a map of places names their lat / lng fields; a map that picks a spot needs no places
          const ends = node.ends as { pickup?: string[]; dropoff?: string[] } | undefined;
          if (ends) {
            if (node.lat !== undefined || node.lng !== undefined) this.d.error(`${where}/ends`, 'a map of trips has `ends`, not `lat` and `lng`');
            for (const k of ['pickup', 'dropoff'] as const) {
              const pair = ends[k] ?? [];
              if (pair.length !== 2) this.d.error(`${where}/ends/${k}`, `${k} is two fields: [latitude, longitude]`);
              pair.forEach((fieldName, i) => fieldOf(e, fieldName, `${where}/ends/${k}/${i}`, ['int']));
            }
          } else if (node.geo !== undefined) {
            // a place whose position is one geo field ({ lat, lng }): `geo`, never lat / lng over it
            if (node.lat !== undefined || node.lng !== undefined) this.d.error(`${where}/geo`, 'a map names its places\' `geo` field, or their `lat` and `lng` fields, not both');
            if (node.bounds !== undefined) this.d.error(`${where}/bounds`, '"search as I move the map" (`bounds`) filters by int `lat` and `lng` fields; a map over a `geo` field has no `bounds`');
            fieldOf(e, node.geo, `${where}/geo`, ['geo']);
          } else if ((node.source || node.points || !node.pick) && !((node.areas !== undefined || node.draw === 'area') && node.lat === undefined && node.lng === undefined)) {
            // a geo field named (or reached into) as lat / lng: say the one way that works
            const geoOf = (v: unknown) => (e && typeof v === 'string' ? [...e.field.values()].find((f) => f.type === 'geo' && (v === f.name || v.replace(/^\$\w+\./, '').split('.')[0] === f.name)) : undefined);
            const geo = geoOf(node.lat) ?? geoOf(node.lng) ?? (node.lat === undefined && node.lng === undefined && e ? [...e.field.values()].find((f) => f.type === 'geo') : undefined);
            if (geo) this.d.error(`${where}/${node.lat !== undefined ? 'lat' : 'geo'}`, `${e!.name}.${geo.name} is a geo field: show it with \`geo: "${geo.name}"\` (no \`lat\` / \`lng\`)`);
            else {
              if (node.lat === undefined || node.lng === undefined) this.d.error(where, 'a map of places names their `lat` and `lng` fields (or one `geo` field)');
              fieldOf(e, node.lat, `${where}/lat`, ['int']);
              fieldOf(e, node.lng, `${where}/lng`, ['int']);
            }
          }
          if (!node.source && !node.points && !node.pick && node.draw !== 'area') this.d.error(where, 'a map shows a `source` or `points`, picks a spot (`pick`) or draws a zone (`draw: "area"`)');
          if (node.draw === 'area' && !((node.record !== undefined && node.field !== undefined) || node.input !== undefined)) this.d.error(where, 'a drawing map keeps the zone in a record\'s `field` (with `record`) or a form `input`');
          const starts = (node.pick as { starts?: { lat?: number; lng?: number }[] } | undefined)?.starts ?? [];
          starts.forEach((st, i) => {
            if (typeof st.lat === 'number' && Math.abs(st.lat) > 85) this.d.error(`${where}/pick/starts/${i}/lat`, 'a latitude is between -85 and 85');
            if (typeof st.lng === 'number' && Math.abs(st.lng) > 180) this.d.error(`${where}/pick/starts/${i}/lng`, 'a longitude is between -180 and 180');
          });
        } else if (!node.source && !node.items) this.d.error(where, 'an avatars group shows a `source` or `items`');
        break;
      }
      case 'schedule': {
        const e = srcEntity('source');
        const lanes = srcEntity('laneSource');
        const off = srcEntity('away');
        fieldOf(e, node.start, `${where}/start`, ['datetime']);
        fieldOf(e, node.end, `${where}/end`, ['datetime']);
        if (node.resource !== undefined) {
          const link = fieldOf(e, node.resource, `${where}/resource`, ['relation']);
          if (!node.laneSource) this.d.error(`${where}/resource`, 'a schedule with `resource` also names the `laneSource` (who or what can be booked)');
          else if (link && lanes && link.target !== lanes.name) this.d.error(`${where}/resource`, `${e?.name}.${link.name} links to ${link.target}, but the laneSource is ${lanes.name}`);
        } else if (node.laneSource) this.d.error(`${where}/laneSource`, 'a schedule with a `laneSource` names the `resource` link that puts each booking in a row');
        fieldOf(lanes, node.laneTitle ?? 'name', `${where}/laneTitle`, ['string']);
        fieldOf(lanes, node.laneNote, `${where}/laneNote`, ['string', 'enum']);
        if (node.away !== undefined) {
          if (!node.awayStart || !node.awayEnd) this.d.error(`${where}/away`, 'time `away` says its `awayStart` and `awayEnd` fields');
          fieldOf(off, node.awayStart, `${where}/awayStart`, ['datetime']);
          fieldOf(off, node.awayEnd, `${where}/awayEnd`, ['datetime']);
          if (node.awayLane !== undefined) {
            const link = fieldOf(off, node.awayLane, `${where}/awayLane`, ['relation']);
            if (link && lanes && link.target !== lanes.name) this.d.error(`${where}/awayLane`, `${off?.name}.${link.name} links to ${link.target}, but the laneSource is ${lanes.name}`);
          }
        }
        const open = Number(node.open ?? 7);
        const close = Number(node.close ?? 21);
        if (!(open >= 0 && close <= 24 && open < close)) this.d.error(`${where}/open`, '`open` and `close` are hours of the day, open before close (0 to 24)');
        break;
      }
      case 'chart': {
        const e = srcEntity('source');
        if (node.type === undefined) {
          for (const need of ['source', 'field', 'date']) if (node[need] === undefined) this.d.error(where, `a chart with no \`type\` needs "${need}"`);
          if (node.group !== undefined || node.rows !== undefined) this.d.error(where, '`group` and `rows` go with a `type`');
        } else if (node.rows === undefined) {
          if (node.source === undefined) this.d.error(where, 'a chart with a `type` draws `rows`, or a `source` with a `group` or a `date`');
          else if (node.group === undefined && node.date === undefined) this.d.error(where, 'a chart with a `type` over a `source` names the `group` that makes its categories or the `date` that places its rows');
        }
        if (node.field !== undefined && node.field !== 'count') fieldOf(e, node.field, `${where}/field`, ['int', 'money']);
        if (node.date !== undefined) fieldOf(e, node.date, `${where}/date`, ['date', 'datetime']);
        if (node.group !== undefined && node.group !== 'state') fieldOf(e, node.group, `${where}/group`);
        break;
      }
      case 'featureGrid':
      case 'priceTable':
      case 'testimonials':
      case 'teamGrid':
      case 'timeline': {
        if ((node.items === undefined) === (node.source === undefined)) this.d.error(where, `a ${ctx.el} lists its \`items\` or draws them from a \`source\`, not both`);
        if (node.source !== undefined && node.item === undefined) this.d.error(where, 'with a `source`, `item` says what each record shows');
        break;
      }
      case 'figures': {
        for (const [i, it] of ((node.items as Record<string, unknown>[] | undefined) ?? []).entries()) {
          const w = `${where}/items/${i}`;
          if ((it.entity === undefined) === (it.value === undefined)) this.d.error(w, 'a figure reads an `entity` or shows a `value`');
          if (it.entity === undefined) continue;
          const e = entityOf(it.entity, `${w}/entity`);
          // counts come from the signed-in summary: a visitor's read answers 401, and the app sends them to sign in
          // (QA 2026-11-28: a league's public home redirected every visitor to /sign-in)
          const surface = ctx.scope.page ? this.model.frontend.surfaces[ctx.scope.page.surface] : undefined;
          const forVisitors = surface?.access === 'public' && !(ctx.scope.page?.roles ?? []).length && !ctx.scope.chrome;
          if (e && forVisitors) this.d.error(`${w}/entity`, `visitors can't read ${e.name} counts, so this sends everyone to sign in: on a public page a figure shows a \`value\` (or move the figures to a signed-in page)`);
          const metric = String(it.metric ?? 'total');
          const m = /^(?:total|(sum|avg)\.(\w+)|by\.(\w+)(?:\.(\w+))?)$/.exec(metric);
          if (!m) this.d.error(`${w}/metric`, `"${metric}" isn't a metric: total, sum.<field>, avg.<field>, by.<field> or by.<field>.<VALUE>`);
          else if (m[2]) fieldOf(e, m[2], `${w}/metric`, ['int', 'money']);
          else if (m[3] && m[3] !== 'state') fieldOf(e, m[3], `${w}/metric`);
          if (it.compare && (it.period === undefined || it.period === 'all')) this.d.error(`${w}/compare`, 'comparing needs a `period` other than all');
        }
        break;
      }
      case 'drawing': {
        if (typeof node.viewBox === 'string' && !/^-?[\d.]+[ ,]+-?[\d.]+[ ,]+[\d.]+[ ,]+[\d.]+$/.test(node.viewBox)) this.d.error(`${where}/viewBox`, 'a viewBox is four numbers: "0 0 width height"');
        const NEEDS: Record<string, string[]> = { rect: ['x', 'y', 'width', 'height'], circle: ['cx', 'cy', 'r'], ellipse: ['cx', 'cy', 'rx', 'ry'], line: ['x1', 'y1', 'x2', 'y2'], path: ['d'], polyline: ['points'], polygon: ['points'], text: ['x', 'y', 'text'] };
        for (const [i, it] of ((node.shapes as Record<string, unknown>[] | undefined) ?? []).entries()) {
          const w = `${where}/shapes/${i}`;
          for (const need of NEEDS[String(it.kind)] ?? []) if (it[need] === undefined) this.d.error(w, `a ${String(it.kind)} needs "${need}"`);
          if (typeof it.d === 'string' && !/^[MmLlHhVvCcSsQqTtAaZz\d\s,.\-]+$/.test(it.d)) this.d.error(`${w}/d`, 'a path holds only path commands and numbers');
          if (typeof it.points === 'string' && !/^[\d\s,.\-]+$/.test(it.points)) this.d.error(`${w}/points`, 'points are numbers');
        }
        break;
      }
      case 'combobox': {
        const e = srcEntity('source');
        if (node.source && node.field === undefined) this.d.error(where, 'a combobox over a `source` names the `field` it suggests');
        fieldOf(e, node.field, `${where}/field`, ['string', 'enum']);
        if (node.hint !== undefined) fieldOf(e, node.hint, `${where}/hint`, ['string', 'enum']);
        if (!node.source && !node.options) this.d.error(where, 'a combobox suggests `options` or values from a `source`');
        break;
      }
      case 'range': {
        if (node.histogram) fieldOf(srcEntity('histogram'), node.field, `${where}/field`, ['int', 'money']);
        const b = node.bounds as number[] | undefined;
        if (b && (b.length !== 2 || b[0] >= b[1])) this.d.error(`${where}/bounds`, 'bounds are [lowest, highest]');
        break;
      }
      case 'calendar': {
        const mode = (node.mode as string | undefined) ?? 'picker';
        if (mode === 'picker' && node.from !== undefined) this.d.error(`${where}/from`, 'a picker sets one date (`name`); a range sets `from` and `to`');
        if (mode === 'range' && ctx.scope.form && (node.from === undefined || node.to === undefined)) this.d.error(where, 'a range calendar in a form sets `from` and `to`');
        if (mode === 'picker' && ctx.scope.form && node.name === undefined) this.d.error(where, 'a picker in a form sets `name`');
        const listing = ctx.rows?.listing;
        const stay = this.model.stay;
        if (listing && stay && listing.name !== stay.resource.entity) this.d.error(`${where}/listing`, `${listing.name} is not the stay resource (${stay.resource.entity})`);
        if (node.listing !== undefined && !stay) this.d.error(`${where}/listing`, 'availability comes from a stay capability (a workflow file with kind "stay")');
        if (mode === 'host') {
          if (node.listing === undefined) this.d.error(where, 'the host calendar edits a `listing`');
          for (const [key, need] of [['block', ['from']], ['open', ['from']], ['price', ['from', 'price']]] as const) {
            const ins = ctx.runs?.[key];
            if (ins) for (const k of need) if (!ins.has(k)) this.d.error(`${where}/${key}`, `the ${key} action needs an input named "${k}" (it takes: ${[...ins.keys()].join(', ') || 'none'})`);
          }
          if (typeof node.bookingPage === 'string') {
            // a booked night opens its booking: a page whose one path param is the booking's id
            const pages = this.model.frontend.pages;
            const target = pages.find((p) => p.id === node.bookingPage);
            const params = target ? [...target.path.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]) : [];
            if (!target) this.d.error(`${where}/bookingPage`, `unknown page "${node.bookingPage}"${suggest(node.bookingPage, pages.map((p) => p.id))}`);
            else if (params.length !== 1) this.d.error(`${where}/bookingPage`, `page "${target.id}" (${target.path}) must take one param: the booking's id`);
          }
        } else if (node.block || node.open || node.price || node.bookingPage) this.d.error(where, 'block / open / price / bookingPage belong to the host calendar (mode "host")');
        break;
      }
      case 'locationReporter':
        // where a driver is goes to the dispatch capability's position endpoint: without it every report is a 404
        // (a demo stand-in, `demoLat` + `demoLng`, as the gallery shows it, only says what it would send)
        if (!this.model.dispatch && (node.demoLat === undefined || node.demoLng === undefined)) this.d.error(where, 'a locationReporter sends where a driver is to the dispatch capability: give the app `backend.capabilities.dispatch`, or leave the live map to the drivers\' saved positions');
        break;
      case 'formRenderer': {
        // the answers are kept on a record of `create`: its json field, its link to the form's record, its score
        const e = node.create !== undefined ? entityOf(node.create, `${where}/create`) : undefined;
        if (e) {
          fieldOf(e, node.answers ?? 'answers', `${where}/answers`, ['json']);
          if (node.link !== undefined) fieldOf(e, node.link, `${where}/link`, ['relation']);
          if (node.score !== undefined) fieldOf(e, node.score, `${where}/score`, ['int']);
          if (!e.api.create.length) this.d.error(`${where}/create`, `nobody may create ${e.name}, so answers can't be kept: add "create" to its api`);
          // the answers a person gives are a json value; a "form" field holds a form's questions, and refuses answers (QA 2026-11-27)
          const answers = e.field.get(String(node.answers ?? 'answers'));
          if (answers?.kind === 'form') this.d.behaviour(`${where}/answers`, 'quiz-not-scored', `${e.name}.${answers.name} is a form definition (questions), so every set of answers is refused: make it a plain json field ("json")`);
          // a quiz scores itself on the server: a computed { "score": [<the form>, <the answers>] }, never a number the student sends
          if (node.mode === 'quiz') {
            // the score named here, or the record's own computed score (the server works it out either way)
            const score = node.score !== undefined ? e.field.get(String(node.score)) : e.fields.find((f) => /^(score|points|result|mark)$/.test(f.name) && f.derived?.kind === 'computed');
            const scored = score?.derived?.kind === 'computed' && /"score"/.test(JSON.stringify(score.derived.expr));
            if (!scored) this.d.behaviour(`${where}/score`, 'quiz-not-scored', `a quiz scores itself, so ${e.name} needs a score the server works out: "score": { "type": "int", "computed": { "score": ["$row.<link>.<form field>", "$row.${answers?.name ?? 'answers'}"] } }, named in this formRenderer's "score"`);
          }
        }
        break;
      }
      case 'priceSummary':
      case 'reviewSummary':
        if (ctx.el === 'priceSummary') {
          if (!node.record && !node.listing) this.d.error(where, 'a price summary quotes a `listing` (live) or shows a `record`');
          if (node.listing && !this.model.stay) this.d.error(`${where}/listing`, 'a live quote needs the stay capability');
        }
        break;
      case 'searchBar':
      case 'filters': {
        const page = this.model.frontend.pages.find((p) => p.id === node.page);
        if (!page) {
          this.d.error(`${where}/page`, `unknown page "${String(node.page)}"${suggest(String(node.page), this.model.frontend.pages.map((p) => p.id))}`);
          break;
        }
        const decl = page.query ?? {};
        const need = (param: unknown, w: string, kinds?: string[]) => {
          if (param === undefined) return;
          const d = decl[String(param)];
          if (d === undefined) this.d.error(w, `page "${page.id}" declares no query param "${String(param)}"${suggest(String(param), Object.keys(decl))} (add it to its \`query\`)`);
          else if (kinds) {
            const kind = typeof d === 'string' ? d : 'enum';
            if (!kinds.includes(kind)) this.d.error(w, `"${String(param)}" is a ${kind} param; this needs ${kinds.join(' or ')}`);
          }
        };
        if (ctx.el === 'searchBar') {
          const wh = node.where as Record<string, unknown> | undefined;
          const dt = node.dates as Record<string, unknown> | undefined;
          const gu = node.guests as { param?: string; rows?: { param?: string }[] } | undefined;
          need(wh?.param, `${where}/where/param`, ['string']);
          need(dt?.from, `${where}/dates/from`, ['date']);
          need(dt?.to, `${where}/dates/to`, ['date']);
          need(gu?.param, `${where}/guests/param`, ['int']);
          gu?.rows?.forEach((r, i) => need(r.param, `${where}/guests/rows/${i}/param`, ['int']));
          if (!wh && !dt && !gu) this.d.error(where, 'a search bar asks for at least one of where, dates and guests');
        } else {
          (node.sections as Record<string, unknown>[] | undefined)?.forEach((sec, i) => {
            const w = `${where}/sections/${i}`;
            if (sec.kind === 'range') {
              need(sec.min, `${w}/min`, ['int', 'money']);
              need(sec.max, `${w}/max`, ['int', 'money']);
              if (!sec.min || !sec.max || !sec.bounds) this.d.error(w, 'a range section has min, max and bounds');
            } else if (sec.kind === 'choice') {
              need(sec.param, `${w}/param`);
              if (!sec.param) this.d.error(w, 'a choice section has a param (an enum query param)');
              // its options come from the param's enum: a plain "string" param gives none, and the page crashed looking up an
              // entity with no name (QA 2026-11-29: a brand-guides page never rendered)
              const pd = typeof sec.param === 'string' ? decl[sec.param] : undefined;
              if (pd !== undefined && (typeof pd !== 'object' || !(pd as { of?: string }).of)) this.d.error(`${w}/param`, `"${String(sec.param)}" is a ${typeof pd === 'string' ? pd : 'plain'} param: a choice section lists an enum's values, so declare it { "of": "Entity.enumField" } in the page's query`);
            } else {
              const ps = sec.params as { param?: string }[] | undefined;
              if (!ps?.length) this.d.error(w, `a ${String(sec.kind)} section lists its params`);
              ps?.forEach((pp, j) => need(pp.param, `${w}/params/${j}/param`, sec.kind === 'counters' ? ['int'] : ['boolean']));
            }
          });
        }
        break;
      }
    }
  }

  // ── data ──────────────────────────────────────────────────────────────────

  each(f: ViewFile, n: Extract<ViewNode, { el: 'each' }>, scope: Scope, where: string): string[] {
    const tag = n.tag ?? (n.class || n.classIf ? 'div' : undefined);
    if (tag) this.contentModel(tag, scope, where);
    if (n.text !== undefined) this.d.error(`${where}/text`, 'an each repeats its `children`');
    const classes = this.className(f, n.class, n.classIf, scope, where);
    // an each with no tag (and no class) draws no element of its own, so it has no mark
    const wrapAttrs = [this.studio(where), ...classes];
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
      if (n.live !== undefined) this.d.error(`${where}/live`, '`live` refetches an entity source');
      if (n.scroll !== undefined) this.d.error(`${where}/scroll`, '`scroll` keeps an entity list at its end');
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
    if (n.live !== undefined) src.obj = `${src.obj.slice(0, -2)}, live: ${n.live} }`;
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
    let body: string[];
    if (n.scroll === 'end') {
      // a thread: the kit keeps the box scrolled to its newest row unless the reader scrolled up
      f.kit.add('ViewScroll');
      body = wrap('ViewScroll', [this.markProp(where), ...classes, 'watch={list.rows.length}'], mapLines);
    } else body = tag ? wrap(tag, wrapAttrs, mapLines) : fragment(mapLines);
    f.kit.add('useViewList');
    const hooks = [`const list = useViewList(${src.obj});`];
    const early: string[] = [];
    // in a table, a message about the rows has to be a row: a <div> can't stand there
    const message = (el: string) => (group ? `<${tag}><tr><td colSpan={99}>${el}</td></tr></${tag}>` : scope.table === 'group' ? `<tr><td colSpan={99}>${el}</td></tr>` : scope.table === 'row' ? `<td>${el}</td>` : el);
    if (n.loading?.length) early.push('if (list.loading) return (', ...indent(fragment(slot(n.loading, `${where}/loading`))), ');');
    else {
      f.kit.add('ListLoading');
      early.push(`if (list.loading) return ${message('<ListLoading />')};`);
    }
    f.kit.add('ListProblem');
    early.push(`if (list.error) return ${message('<ListProblem error={list.error} />')};`);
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
      const live = f.liveFor.get(src.entity.name);
      hook = `const n = useStat(${live ? `${src.obj.slice(0, -2)}, live: ${live} }` : src.obj}, ${q(metric)});`;
    }
    f.kit.add('fmt');
    const early = [n.hideZero ? 'if (!n) return null;' : 'if (n === undefined) return null;'];
    const body = [`<span${spaced([this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)])}>{fmt.${money ? 'money' : 'number'}(n)}</span>`];
    return [this.component(f, n.name ?? 'stat', scope, [hook], early, body)];
  }

  /** A query source, validated against what the API can list and filter. */
  source(f: ViewFile, s: ViewSource, scope: Scope, where: string, stat = false): { obj: string; entity: EntityModel; public: boolean } | undefined {
    if ('read' in s) return this.readSource(f, s, scope, where, stat);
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
    if (s.query) {
      const params = this.listParams(e, pub);
      const qs: string[] = [];
      for (const [k, raw] of Object.entries(s.query)) {
        const w = `${where}/query/${k}`;
        if (!params.has(k)) {
          this.d.error(w, `${e.name} ${pub ? 'public ' : ''}lists take no "${k}" param${suggest(k, params.keys())} (they take: ${[...params.keys()].join(', ') || 'none'})`);
          continue;
        }
        let js: string;
        if (typeof raw === 'string' && raw.startsWith('$')) {
          const b = this.path(f, raw, scope, w);
          js = b ? (b.ty.k === 'row' || b.ty.k === 'rel' ? `${b.js}?.id` : b.js) : 'undefined';
        } else js = JSON.stringify(raw);
        qs.push(`${prop(k)}: ${js}`);
      }
      if (qs.length) parts.push(`query: { ${qs.join(', ')} }`);
    }
    return { obj: `{ ${parts.join(', ')} }`, entity: e, public: pub };
  }

  /** A named read: its rows come typed as a read-only entity, so the same field checks apply to them. */
  readSource(f: ViewFile, s: Extract<ViewSource, { read: string }>, scope: Scope, where: string, stat: boolean): { obj: string; entity: EntityModel; public: boolean } | undefined {
    const r = this.model.reads.get(s.read);
    if (!r) {
      this.d.error(`${where}/read`, `unknown read "${s.read}"${suggest(s.read, this.model.reads.keys())}${this.model.reads.size ? '' : ' (this app has no capability that adds reads)'}`);
      return undefined;
    }
    if (stat) this.d.error(where, 'a stat counts rows of a table; a read works out its own rows');
    if (!r.public) {
      if (scope.roles === undefined) this.d.error(where, `anyone can see this, but ${r.name} needs a signed-in viewer: limit the node with \`roles\``);
      else {
        const blocked = scope.roles.filter((x) => !r.roles.includes(x));
        if (blocked.length) this.d.error(where, `${blocked.join(', ')} can see this but may not run ${r.name} (${r.roles.join(', ') || 'nobody'})`);
      }
    }
    const given = s.input ?? {};
    const inputs: string[] = [];
    for (const [k, raw] of Object.entries(given)) {
      if (!r.input[k]) {
        this.d.error(`${where}/input/${k}`, `${r.name} takes no "${k}"${suggest(k, Object.keys(r.input))} (it takes: ${Object.keys(r.input).join(', ')})`);
        continue;
      }
      let js: string;
      if (typeof raw === 'string' && raw.startsWith('$')) {
        const b = this.path(f, raw, scope, `${where}/input/${k}`);
        js = b ? (b.ty.k === 'row' || b.ty.k === 'rel' ? `${b.js}?.id` : b.js) : 'undefined';
      } else js = JSON.stringify(raw);
      inputs.push(`${prop(k)}: ${js}`);
    }
    const required = Object.entries(r.input).filter(([, i]) => i.required).map(([k]) => k);
    for (const k of required) if (given[k] === undefined) this.d.error(`${where}/input`, `${r.name} needs "${k}"`);
    return { obj: `{ entity: ${q(r.name)}, read: { name: ${q(r.name)}, public: ${r.public}, input: { ${inputs.join(', ')} }, required: ${arr(required)} } }`, entity: r.rows, public: false };
  }

  /** The params an entity's list (or public list) takes from a view: declared filters, facets, search, paging. */
  listParams(e: EntityModel, pub: boolean): Map<string, string> {
    const out = new Map<string, string>([['page', 'int'], ['sort', 'string']]);
    if (pub ? e.ui.public.some((x) => ['string', 'text'].includes(e.field.get(x)?.type ?? '')) : e.ui.search.length) out.set('q', 'string');
    for (const fm of e.fields) {
      if (fm.type !== 'enum' && fm.type !== 'boolean') continue;
      if (pub && !e.ui.public.includes(fm.name)) continue;
      out.set(fm.name, fm.type);
    }
    for (const [param, spec] of Object.entries(e.ui.filters)) {
      if (pub && !e.ui.public.includes(spec.field)) continue;
      out.set(param, e.field.get(spec.field)?.type ?? 'string');
    }
    for (const [param, type] of this.stayParams(e)) out.set(param, type);
    return out;
  }

  /** A stay resource's availability params (the `stay` capability), when this entity is one. */
  stayParams(e: EntityModel): [string, string][] {
    if (this.model.stay?.resource.entity !== e.name) return [];
    return [
      ['checkIn', 'date'],
      ['checkOut', 'date'],
      ['guests', 'int'],
    ];
  }

  // ── actions, forms, wizards ────────────────────────────────────────────────

  button(f: ViewFile, n: Extract<ViewNode, { el: 'button' }>, scope: Scope, where: string): string[] {
    if (scope.interactive) this.d.error(where, 'a button inside a link or a button');
    const inner: Scope = { ...scope, inline: true, interactive: true };
    const kids = this.content(f, n, inner, where);
    const label = n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : [];
    // a form's own submit (or a wizard's back) with no class of its own is drawn as the kit draws its buttons: never bare text
    // (a class that only places or sizes it, `w-full` or `mt-4`, still leaves it bare: no fill, border, underline or named style)
    const bare = !n.classIf?.length && (n.action === 'submit' || n.action === 'back') && !LOOKS_STYLED.test(n.class ?? '');
    const preset = n.action === 'back' ? BUTTON_BACK : BUTTON_SUBMIT;
    const classes = [this.studio(where), ...(bare ? ['data-slot="button"', `className=${q([preset, n.class?.trim()].filter(Boolean).join(' '))}`] : this.className(f, n.class, n.classIf, scope, where))];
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
      if (a === 'submit' && h === 'w') (form.submits ??= new Set()).add(form.step);
      if (a === 'back') return wrap('button', ['type="button"', `onClick={${h === 'w' ? 'w.back' : 'undefined'}}`, `disabled={${h}.pending}`, ...label, ...classes], kids);
      // a submit button the page gave no look of its own is drawn as the kit's form button, never as bare text
      const look = n.class || n.classIf?.length ? classes : [this.studio(where), `className=${q(SUBMIT_LOOK)}`, 'data-slot="button"'];
      return wrap('button', ['type="submit"', `disabled={${h}.pending}`, `aria-busy={${h}.pending}`, ...label, ...look], pendingKids(`${h}.pending`));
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
    if ('fill' in a) {
      // a quick reply: put text into one of the form's inputs
      const form = scope.form;
      if (!form) {
        this.d.error(`${where}/action`, 'a "fill" button sits in a form or wizard');
        return [];
      }
      if (!form.inputs.has(a.fill)) this.d.error(`${where}/action/fill`, `"${a.fill}" is not an input of this form${suggest(a.fill, form.inputs.keys())}`);
      const text = this.attrText(f, a.text, scope, `${where}/action/text`);
      return wrap('button', ['type="button"', `onClick={() => ${form.handle}.set(${q(a.fill)}, ${text})}`, ...label, ...classes], kids);
    }
    if ('toggle' in a || 'set' in a) {
      // V1: the page's own state, nothing sent anywhere
      const decl = scope.page?.state;
      if (!decl) {
        this.d.error(`${where}/action`, 'this page remembers nothing: give it "state" (its values and their starts)');
        return [];
      }
      if ('toggle' in a) {
        if (!(a.toggle in decl)) this.d.error(`${where}/action/toggle`, `the page's state has no "${a.toggle}"${suggest(a.toggle, Object.keys(decl))}`);
        else if (typeof decl[a.toggle] !== 'boolean') this.d.error(`${where}/action/toggle`, `"${a.toggle}" starts as ${JSON.stringify(decl[a.toggle])}: only a yes/no value toggles`);
        const pressed = [`aria-pressed={!!v.state?.${a.toggle}}`];
        return wrap('button', ['type="button"', `onClick={() => v.setState?.({ ${a.toggle}: !v.state?.${a.toggle} })}`, ...pressed, ...label, ...classes], kids);
      }
      const parts: string[] = [];
      for (const [k, val] of Object.entries(a.set)) {
        if (!(k in decl)) {
          this.d.error(`${where}/action/set/${k}`, `the page's state has no "${k}"${suggest(k, Object.keys(decl))}`);
          continue;
        }
        if (typeof val === 'string' && val.startsWith('$')) {
          const b = this.path(f, val, scope, `${where}/action/set/${k}`);
          parts.push(`${prop(k)}: ${b?.js ?? 'undefined'}`);
        } else parts.push(`${prop(k)}: ${JSON.stringify(val)}`);
      }
      return wrap('button', ['type="button"', `onClick={() => v.setState?.({ ${parts.join(', ')} })}`, ...label, ...classes], kids);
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
    this.offer(a, 'button', scope);
    if (run.inputs.size && !run.dialogOk) this.d.error(`${where}/action`, `${run.title} needs input (${[...run.inputs.keys()].join(', ')}): use a form`);
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`, this.resultKeys(a));
    f.kit.add('useRun');
    const hooks = [`const run = useRun(${run.spec}${done ? `, ${done.obj}` : ''});`];
    const rec = run.record ?? 'null';
    const disable = n.unavailable === 'disable';
    const early = disable ? [] : [`if (!run.allowed(${rec})) return null;`];
    const btn = wrap(
      'button',
      ['type="button"', `data-cc-action=${q(actionKey(a)!)}`, `data-cc-record={${rec === 'null' ? 'undefined' : `${rec}?.id`}}`, `onClick={() => run.start(${rec})}`, `disabled={run.pending${disable ? ` || !run.allowed(${rec})` : ''}}`, 'aria-busy={run.pending}', ...label, ...classes],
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

  /** A number the action's calculation reads, which this form never asks for: the sum works with nothing and shows the same answer every time. */
  warnUnasked(a: FormAction | undefined, bound: { name: string }[], where: string): void {
    if (!a || 'auth' in a || 'query' in a) return;
    const [wfName, action] = 'transition' in a ? a.transition.split('.') : [];
    const act = 'procedure' in a ? this.model.procedure.get(a.procedure) : this.model.workflow.get(wfName)?.transition.get(action);
    if (!act) return;
    const steps = 'steps' in act ? act.steps : act.effects;
    for (const name of calculationInputs(act.input as Record<string, { type: string; required?: boolean }>, steps)) {
      if (!bound.some((b) => b.name === name)) this.d.behaviour(where, 'unasked-input', `no form asks for "${name}", which this action's calculation reads: it will always work it out with nothing`);
    }
  }

  /** Which page offers which action, for the browser proof: a test can't use what no screen offers. */
  readonly offers: { action: string; page: string; path: string; kind: 'form' | 'wizard' | 'button'; roles?: string[] }[] = [];

  offer(a: FormAction | undefined, kind: 'form' | 'wizard' | 'button', scope: Scope): void {
    const action = actionKey(a);
    if (!action || !scope.page) return;
    if (!this.offers.some((o) => o.action === action && o.page === scope.page!.id && o.kind === kind)) this.offers.push({ action, page: scope.page.id, path: scope.page.path, kind, roles: scope.roles });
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

  /** A search form's inputs: the target page's declared query params. */
  queryInputs(page: string, where: string): { inputs: Map<string, InputInfo>; target: PageSpec } | undefined {
    const target = this.model.frontend.pages.find((p) => p.id === page);
    if (!target) {
      this.d.error(`${where}/query`, `unknown page "${page}"${suggest(page, this.model.frontend.pages.map((p) => p.id))}`);
      return undefined;
    }
    if (!target.query || !Object.keys(target.query).length) {
      this.d.error(`${where}/query`, `page "${page}" declares no \`query\` params for a search form to fill`);
      return undefined;
    }
    const inputs = new Map<string, InputInfo>();
    for (const [name, decl] of Object.entries(target.query)) {
      const label = humanize(name);
      if (typeof decl === 'string') {
        const kind = (decl === 'string' ? 'string' : decl) as InputInfo['kind'];
        inputs.set(name, { name, label, kind, required: false });
        continue;
      }
      const [en, fn] = decl.of.split('.');
      const values = this.model.entity.get(en)?.field.get(fn)?.values;
      if (!values) {
        this.d.error(`${this.W}#/frontend/pages/${page}/query/${name}`, `"${decl.of}" is not an enum field`);
        continue;
      }
      inputs.set(name, { name, label, kind: 'enum', required: false, values, enumLabels: this.deps.enumLabels(en, fn, values), multiple: !!decl.multiple });
    }
    return { inputs, target };
  }

  /** The inputs of a form action (auth or run). */
  formInputs(f: ViewFile, a: FormAction, scope: Scope, where: string) {
    const text = this.model.frontend.text ?? {};
    if ('query' in a) {
      const qi = this.queryInputs(a.query, where);
      return { inputs: qi?.inputs ?? new Map<string, InputInfo>(), query: qi?.target, call: () => '' };
    }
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
    f.kit.add('useRun');
    return {
      inputs,
      run,
      call: (x: string, hook: string, form?: FormCtx) =>
        `${hook}.run(${run.record ?? 'null'}, { ${keys.map((k) => `${prop(k)}: ${this.sent(x, k, inputs, form)}`).join(', ')} }${run.note !== 'none' ? `, ${x}.note ?? null` : ''})`,
    };
  }

  /** An input's value as sent: a picked row by its id; nothing while its field is hidden (V15). */
  sent(x: string, k: string, inputs: Map<string, InputInfo>, form?: FormCtx): string {
    const v = inputs.get(k)?.kind === 'ref' ? `${x}.${k}?.id ?? ${x}.${k}` : `${x}.${k}`;
    const when = form?.conds?.get(k)?.when;
    return when ? `(${when.split(FORM_VALUES).join(x)}) ? ${v} : undefined` : v;
  }

  /** V2: the entity a record form or wizard makes (`create`), or the record it changes (`edit`, a $path to one). */
  recordTarget(f: ViewFile, create: string | undefined, edit: string | undefined, scope: Scope, where: string): { e: EntityModel; mode: 'create' | 'edit'; rec?: string } | undefined {
    if (create !== undefined) {
      const e = this.model.entity.get(create);
      if (!e) {
        this.d.error(`${where}/create`, `unknown entity "${create}"${suggest(create, this.model.entity.keys())}`);
        return undefined;
      }
      if (e.expose === 'none') {
        this.d.error(`${where}/create`, `${e.name} has no API of its own (expose: "none"): its rows are made by workflows`);
        return undefined;
      }
      return { e, mode: 'create' };
    }
    const b = this.path(f, edit!, scope, `${where}/edit`);
    if (!b) return undefined;
    if (b.ty.k !== 'row') {
      this.d.error(`${where}/edit`, `${edit} is not a record the page holds (load one: "$page.task")`);
      return undefined;
    }
    if (b.ty.public) {
      this.d.error(`${where}/edit`, `${edit} is read from the public API: a visitor can't change it`);
      return undefined;
    }
    if (b.ty.entity.expose === 'none') {
      this.d.error(`${where}/edit`, `${b.ty.entity.name} has no API of its own (expose: "none")`);
      return undefined;
    }
    return { e: b.ty.entity, mode: 'edit', rec: b.js };
  }

  /**
   * V2: the fields of a record the people on this page may set, as a form's inputs — `names` when the form lists
   * them (each must be settable), else the entity's form fields (those they can't set are left out). The server fills
   * an owner (a patient booking for themselves) and works out slugs, codes and kept values.
   */
  recordInputs(e: EntityModel, mode: 'create' | 'edit', scope: Scope, where: string, names?: { name: string; where: string }[], refused?: Set<string>): Map<string, InputInfo> {
    const out = new Map<string, InputInfo>();
    const allowed = e.api[mode === 'create' ? 'create' : 'update'];
    if (scope.roles && !scope.roles.some((r) => allowed.includes(r))) {
      this.d.warn(where, `none of the roles that see this (${scope.roles.join(', ')}) may ${mode === 'create' ? 'create' : 'change'} a ${e.name} (${allowed.join(', ') || 'nobody'})`);
    }
    const writers = scope.roles ? scope.roles.filter((r) => allowed.includes(r)) : allowed;
    // a relation every writer here owns through: the server fills it with their own record
    const owned = (fm: FieldModel) => fm.type === 'relation' && writers.length > 0 && writers.every((r) => e.scopes.get(r)?.via === fm.name);
    for (const { name, where: w } of names ?? e.ui.form.map((x) => ({ name: x, where }))) {
      const fm = e.field.get(name);
      if (!fm) {
        this.d.error(w, `${e.name} has no field "${name}"${suggest(name, e.field.keys())}`);
        continue;
      }
      const refuse = (why: string) => {
        refused?.add(name);
        if (names) this.d.error(w, `${e.name}.${name} ${why}`);
      };
      if (fm.derived) refuse('is worked out by the server: it can be shown, not typed');
      else if (fm.system) refuse('is set by the server');
      else if (owned(fm)) refuse(`is filled by the server: whoever ${mode === 'create' ? 'makes' : 'changes'} it here is its own ${fm.target}`);
      else if (fm.edit && writers.length && !writers.some((r) => fm.edit!.includes(r))) refuse(`may be set only by ${fm.edit.join(', ')}`);
      else out.set(name, this.recordInput(e, fm, mode));
    }
    return out;
  }

  /**
   * V5: a child list as one input of its parent's form: the child's own fields as the columns of a repeater (never the
   * relation back to the parent, nor what the server keeps), and, when a kept amount is one field times another, its
   * preview per row and the total under them.
   */
  rowsInput(parent: EntityModel, c: { key: string; entity: string; field: string }): InputInfo {
    const child = this.model.entity.get(c.entity)!;
    const cols = child.fields.filter((f) => f.name !== c.field && !f.system && !f.derived && !(f.type === 'relation' && f.many) && !['json', 'file', 'geo', 'secret', 'list'].includes(f.type));
    const fields = cols.map((f) => {
      const info = this.recordInput(child, f, 'create');
      return {
        name: f.type === 'relation' ? f.fk! : f.name,
        label: info.label,
        type: f.type,
        ...(f.kind ? { kind: f.kind } : {}),
        ...(f.values ? { values: f.values } : {}),
        ...(f.target ? { target: f.target } : {}),
        ...(f.scale !== undefined ? { scale: f.scale } : {}),
        ...(info.required ? { required: true } : {}),
        entity: child.name,
      };
    });
    // a kept amount that is one field times another (quantity × unit price): shown as it is typed
    let preview: { label: string; a: string; b: string; money: boolean } | undefined;
    for (const f of child.fields) {
      const expr = f.derived?.kind === 'computed' ? (f.derived.expr as unknown) : undefined;
      const mul = (x: unknown): string[] | undefined => {
        const o = x as Record<string, unknown> | undefined;
        if (o && Array.isArray(o.mul) && o.mul.length === 2 && o.mul.every((v) => typeof v === 'string' && /^\$row\.\w+$/.test(v))) return (o.mul as string[]).map((v) => v.slice(5));
        if (o && Array.isArray(o.round)) return mul(o.round[0]);
        return undefined;
      };
      const m = mul(expr);
      if (m && m.every((n) => cols.some((x) => x.name === n))) preview = { label: this.deps.fieldLabel(child, f.name), a: m[0], b: m[1], money: f.type === 'money' || cols.some((x) => m.includes(x.name) && x.type === 'money') };
    }
    const label = this.model.frontend.labels?.entities?.[child.name]?.plural ?? humanize(c.key);
    // (the field's label is added where the control is drawn)
    // what one row is called: the child's name without its parent's ("InvoiceLine" of an Invoice is a line)
    const single = this.model.frontend.labels?.entities?.[child.name]?.name ?? humanize(child.name.startsWith(parent.name) && child.name !== parent.name ? child.name.slice(parent.name.length) : child.name);
    const noun = single.toLowerCase();
    const rich = { name: c.key, type: 'json', entity: parent.name, rows: { entity: child.name, noun, fields, ...(preview ? { preview } : {}) } };
    return { name: c.key, label, kind: 'string', required: false, rich: JSON.stringify(rich), scalar: 'any' };
  }

  /** One field of a record as a form input: the kind of control, its label, and whether it must be filled. */
  recordInput(e: EntityModel, fm: FieldModel, mode: 'create' | 'edit'): InputInfo {
    const label = this.deps.fieldLabel(e, fm.name);
    const must = fm.type !== 'boolean' && !fm.optional && !serverMade(fm) && !(mode === 'edit' && fm.type === 'secret');
    const base = { name: fm.name, label, required: must && (mode === 'edit' || fm.default === undefined) };
    if (fm.type === 'relation' && !fm.many) return { ...base, kind: 'ref', entity: fm.target };
    if (fm.type === 'enum') return { ...base, kind: 'enum', values: fm.values, enumLabels: this.deps.enumLabels(e.name, fm.name, fm.values ?? []) };
    const plain: Record<string, InputInfo['kind']> = { int: 'int', money: 'money', boolean: 'boolean', date: 'date', datetime: 'datetime', string: 'string', text: 'text' };
    if (!fm.kind && plain[fm.type]) return { ...base, kind: plain[fm.type] };
    if (fm.type === 'string' && fm.kind === 'email') return { ...base, kind: 'email' };
    // the richer types: drawn by the shared controls (V4), typed for conditions by what they hold
    const k = {
      name: fm.name,
      type: fm.type,
      ...(fm.kind ? { kind: fm.kind } : {}),
      ...(fm.of ? { of: fm.of } : {}),
      ...(fm.many ? { many: true } : {}),
      ...(fm.scale !== undefined ? { scale: fm.scale } : {}),
      ...(fm.values ? { values: fm.values } : {}),
      ...(fm.target ? { target: fm.target } : {}),
      entity: e.name,
    };
    const scalar = fm.type === 'decimal' ? 'decimal' : fm.type === 'int' ? 'int' : ['list', 'json', 'file', 'geo', 'relation'].includes(fm.type) ? 'any' : fm.type;
    return { ...base, kind: 'string', rich: JSON.stringify(k), scalar };
  }

  /**
   * A record form's starting values: an edit starts from the record's own, a new record from its fields' defaults
   * (a priority that starts at Medium); the form's `initial` (`given`, from initialParts) sets others and wins over
   * both. Written as one object with each key once: `{ ...own, ...initial }` wrote a key twice whenever `initial`
   * set a field with a default (or any field of an edit), which TypeScript refuses (TS2783).
   */
  recordStart(e: EntityModel, inputs: Map<string, InputInfo>, rec: string | undefined, given: Map<string, string>): string | undefined {
    const start = new Map<string, string>();
    for (const k of inputs.keys()) {
      if (rec) start.set(k, `${rec}?.${k}`);
      else {
        const d = e.field.get(k)?.default;
        if (d !== undefined) start.set(k, JSON.stringify(d));
      }
    }
    for (const [k, js] of given) start.set(k, js);
    return objectOf(start);
  }

  /** V2: a form that makes a record (`create: "Task"`) or changes one (`edit: "$page.task"`), drawn by the kit. */
  recordForm(f: ViewFile, n: Extract<ViewNode, { el: 'form' }>, scope: Scope, where: string): string[] {
    const target = this.recordTarget(f, n.create, n.edit, scope, where);
    if (!target) return [];
    const { e, mode, rec } = target;
    const auto = n.text === undefined && !n.children?.length;
    if (!auto && (n.fields || n.submit !== undefined || n.columns)) this.d.error(where, '`fields`, `submit` and `columns` are for a form with no children (it draws its own fields)');
    const listedAll = auto ? n.fields?.map((x, i) => ({ name: typeof x === 'string' ? x : x.name, where: `${where}/fields/${i}` })) : undefined;
    // V5: a child list written with the record (an invoice's lines) is a field of its own: rows to add, change, remove
    const childKeys = new Set((e.children ?? []).map((c) => c.key));
    const listed = listedAll?.filter((x) => !childKeys.has(x.name));
    const refused = new Set<string>();
    const inputs = this.recordInputs(e, mode, scope, where, listed, refused);
    if (auto) {
      for (const c of e.children ?? []) {
        if (listedAll && !listedAll.some((x) => x.name === c.key)) continue;
        inputs.set(c.key, this.rowsInput(e, c));
      }
    }
    const form: FormCtx = { handle: 'f', inputs, bound: [], step: 0, record: rec, refused };
    const inner: Scope = { ...scope, form, props: [...scope.props.filter((p) => p.name !== 'f'), { name: 'f', type: 'ViewForm' }] };
    const text = this.model.frontend.text ?? {};
    const brand = this.model.frontend.brand.name;
    const entityLabel = this.model.frontend.labels?.entities?.[e.name]?.name ?? humanize(e.name);
    const submitDefault = mode === 'create' ? textFor('form.create', text, { entity: entityLabel, brand }, this.model.locale) : textFor('form.saveChanges', text, { brand }, this.model.locale);
    const kids = auto ? this.autoFields(f, n, inputs, undefined, submitDefault, form, inner, where, rec) : this.content(f, n, inner, where);
    const given = this.initialParts(f, n.initial, inputs, scope, `${where}/initial`, form);
    const start = this.recordStart(e, inputs, rec, given);
    if (mode === 'create') {
      for (const m of [...inputs.values()].filter((i) => i.required && !form.bound.some((b) => b.name === i.name))) this.d.error(where, `the form never asks for "${m.name}" (${m.label}), which a new ${e.name} needs`);
    }
    const required = this.requiredMap(form.bound.map((b) => b.name), inputs, f, form);
    // after saving, `$result` is the record (its id, to open it)
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`, ['id', ...e.fields.map((x) => x.name)]);
    const body = `{ ${[...new Set(form.bound.map((b) => b.name))].map((k) => `${prop(k)}: ${this.sent('x', k, inputs, form)}`).join(', ')} }`;
    f.kit.add('useSave');
    f.kit.add('useViewForm');
    f.kitTypes.add('ViewForm');
    const hooks = [
      `const save = useSave(${q(e.name)}${mode === 'edit' ? `, { edit: true${e.version ? ', versioned: true' : ''} }` : ''});`,
      `const f = useViewForm({ required: ${required}, submit: (x) => save.save(${rec ?? 'null'}, ${body}), say: save.wording${done ? `, done: ${done.obj}` : ''}${start ? `, initial: ${start}` : ''}${rec ? `, resetKey: ${rec}?.id` : ''} });`,
    ];
    const markup = wrap('form', ['onSubmit={f.submit}', 'noValidate', `data-cc-${mode}=${q(e.name)}`, this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)], kids);
    return [this.component(f, n.name ?? (mode === 'create' ? `new${e.name}` : `edit${e.name}`), scope, hooks, [], markup)];
  }

  form(f: ViewFile, n: Extract<ViewNode, { el: 'form' }>, scope: Scope, where: string): string[] {
    if (scope.form) this.d.error(where, 'a form inside a form or wizard');
    if (scope.inline) this.d.error(where, "a form can't sit inside text");
    const does = [n.action !== undefined, n.create !== undefined, n.edit !== undefined].filter(Boolean).length;
    if (does !== 1) {
      this.d.error(where, does ? 'a form does one thing: an `action`, `create` (a new record) or `edit` (a record)' : 'a form says what it does: an `action`, `create: "<Entity>"` or `edit: "$page.<record>"`');
      if (!does) return [];
    }
    if (n.action === undefined) return this.recordForm(f, n, scope, where);
    const act = this.formInputs(f, n.action, scope, `${where}/action`);
    const form: FormCtx = { handle: 'f', inputs: act.inputs, bound: [], step: 0 };
    const inner: Scope = { ...scope, form, props: [...scope.props.filter((p) => p.name !== 'f'), { name: 'f', type: 'ViewForm' }] };
    const words = (key: 'auth.signIn.submit' | 'auth.register.submit' | 'shell.search') => textFor(key, this.model.frontend.text ?? {}, { brand: this.model.frontend.brand.name }, this.model.locale);
    const submitDefault = 'query' in n.action ? words('shell.search') : 'auth' in n.action ? words(n.action.auth === 'register' ? 'auth.register.submit' : 'auth.signIn.submit') : (act.run?.title ?? '');
    // no markup of its own: the kit draws a field for each input, the error line and the submit button
    const auto = n.text === undefined && !n.children?.length;
    if (!auto && (n.fields || n.submit !== undefined || n.columns)) this.d.error(where, '`fields`, `submit` and `columns` are for a form with no children (it draws its own fields)');
    const kids = auto ? this.autoFields(f, n, act.inputs, act.run?.recordInput, submitDefault, form, inner, where) : this.content(f, n, inner, where);
    // values given up front (`initial`) count as asked for: a booking form takes its dates from the URL
    const initial = this.initialObj(f, n.initial, act.inputs, scope, `${where}/initial`, form, 'query' in act && act.query?.id === scope.page?.id ? act.query : undefined);
    const missing = [...act.inputs.values()].filter((i) => i.required && !form.bound.some((b) => b.name === i.name));
    for (const m of missing) this.d.error(where, `the form never asks for "${m.name}" (${m.label}), which ${'auth' in n.action ? (n.action.auth === 'register' ? 'registration' : 'sign-in') : 'this action'} requires`);
    this.warnUnasked(n.action, form.bound, where);
    const required = this.requiredMap(form.bound.map((b) => b.name), act.inputs, f, form);
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`, this.resultKeys(n.action));
    const hooks: string[] = [];
    let submit: string;
    if ('query' in n.action) {
      // a search form: its values become the target page's query string
      if (n.onDone) this.d.error(`${where}/onDone`, 'a search form goes to its page; it has no onDone');
      f.kit.add('useQuerySubmit');
      const kinds = [...act.inputs.values()].map((i) => `${prop(i.name)}: ${q(i.multiple ? 'list' : i.kind)}`);
      // a target with route params (/book/[slug]): its path is filled from data
      const target = this.deps.pages.get(n.action.query);
      const given = n.action.params ?? {};
      for (const seg of target?.params ?? []) if (given[seg] === undefined) this.d.error(`${where}/action/params`, `page "${n.action.query}" (${target!.path}) needs params.${seg}`);
      for (const k of Object.keys(given)) if (target && !target.params.includes(k)) this.d.error(`${where}/action/params/${k}`, `page "${n.action.query}" (${target.path}) has no [${k}] segment`);
      const ps = Object.entries(given).map(([k, x]) => `${prop(k)}: ${x.startsWith('$') && !x.includes('{') ? (this.path(f, x, scope, `${where}/action/params/${k}`)?.js ?? 'undefined') : this.attrText(f, x, scope, `${where}/action/params/${k}`)}`);
      hooks.push(`const go = useQuerySubmit(${q(n.action.query)}, { ${kinds.join(', ')} }${ps.length ? `, { ${ps.join(', ')} }` : ''});`);
      f.kit.add('useViewForm');
      f.kitTypes.add('ViewForm');
      hooks.push(`const f = useViewForm({ required: {}, submit: go${initial ? `, initial: ${initial}` : ''} });`);
      const body = wrap('form', ['onSubmit={f.submit}', 'noValidate', 'role="search"', this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)], kids);
      return [this.component(f, n.name ?? 'search', scope, hooks, [], body)];
    }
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
      submit = `(x) => ${act.call('x', 'run', form)}`;
    }
    f.kit.add('useViewForm');
    f.kitTypes.add('ViewForm');
    const say = 'auth' in n.action ? '' : ', say: run.wording';
    hooks.push(`const f = useViewForm({ required: ${required}, submit: ${submit}${say}${done && !('auth' in n.action) ? `, done: ${done.obj}` : ''}${initial ? `, initial: ${initial}` : ''} });`);
    if (!('auth' in n.action)) this.offer(n.action, 'form', scope);
    // a sign-in or sign-up form too: the browser proof signs up through it, as a new person would (QA 2026-11-29)
    else if (scope.page) {
      const au = n.action as { auth: unknown; route?: unknown };
      const key = `auth.${String(au.auth)}${au.route ? `:${String(au.route)}` : ''}`;
      if (!this.offers.some((o) => o.action === key && o.page === scope.page!.id)) this.offers.push({ action: key, page: scope.page.id, path: scope.page.path, kind: 'form', roles: scope.roles });
    }
    // the record a form acts on may be one of its own inputs (`x.plan` inside submit): outside submit that is the form's value
    const marked = act.run?.record?.replace(/^x\b/, 'f.values');
    const hook = actionKey(n.action) ? [`data-cc-action=${q(actionKey(n.action)!)}`, ...(marked ? [`data-cc-record={${marked}?.id}`] : [])] : [];
    const body = wrap('form', ['onSubmit={f.submit}', 'noValidate', ...hook, this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)], kids);
    return [this.component(f, n.name ?? ('auth' in n.action ? n.action.auth : 'form'), scope, hooks, [], body)];
  }

  wizard(f: ViewFile, n: Extract<ViewNode, { el: 'wizard' }>, scope: Scope, where: string): string[] {
    if (scope.form) this.d.error(where, 'a wizard inside a form or wizard');
    if (n.create !== undefined && n.edit !== undefined) this.d.error(where, 'a wizard makes a record (`create`) or changes one (`edit`), not both');
    // V14: a wizard that makes or changes a record saves it when its last step is done
    const target = n.create !== undefined || n.edit !== undefined ? this.recordTarget(f, n.create, n.edit, scope, where) : undefined;
    // every input any step's action takes
    const inputs = new Map<string, InputInfo>();
    const refused = new Set<string>();
    const acts = n.steps.map((st, i) => (st.run ? this.formInputs(f, st.run, scope, `${where}/steps/${i}/run`) : undefined));
    for (const a of acts) for (const [k, v] of a?.inputs ?? []) if (!inputs.has(k)) inputs.set(k, v);
    if (target) {
      // the fields the steps list, and the entity's form fields for a step that holds its own `field`s
      const listed = n.steps.flatMap((st, i) => (st.fields ?? []).map((x, j) => ({ name: typeof x === 'string' ? x : x.name, where: `${where}/steps/${i}/fields/${j}` })));
      if (n.steps.some((st) => st.children?.length)) for (const [k, v] of this.recordInputs(target.e, target.mode, scope, where)) if (!inputs.has(k)) inputs.set(k, v);
      for (const [k, v] of this.recordInputs(target.e, target.mode, scope, where, listed, refused)) if (!inputs.has(k)) inputs.set(k, v);
      const last = n.steps[n.steps.length - 1];
      if (last.run) this.d.error(`${where}/steps/${n.steps.length - 1}/run`, `the last step saves the ${target.e.name}; it can't also run an action`);
    }
    const form: FormCtx = { handle: 'w', inputs, bound: [], step: 0, record: target?.rec, refused };
    const inner: Scope = { ...scope, form, wizard: true, props: [...scope.props.filter((p) => p.name !== 'w'), { name: 'w', type: 'ViewWizard' }] };
    const header = n.header ? this.children(f, n.header, inner, `${where}/header`) : [];
    const text = this.model.frontend.text ?? {};
    const brand = this.model.frontend.brand.name;
    const say = (key: 'common.continue' | 'form.saveChanges') => textFor(key, text, { brand }, this.model.locale);
    const finishWords = target
      ? target.mode === 'create'
        ? textFor('form.create', text, { entity: this.model.frontend.labels?.entities?.[target.e.name]?.name ?? humanize(target.e.name), brand }, this.model.locale)
        : say('form.saveChanges')
      : say('common.continue');
    const stepBodies = n.steps.map((st, i) => {
      form.step = i;
      const w = `${where}/steps/${i}`;
      if (st.run && 'query' in st.run) this.d.error(`${w}/run`, 'a wizard step runs an action or signs in; a search is a form');
      if (st.fields) {
        if (!target) this.d.error(`${w}/fields`, 'a step lists `fields` in a wizard that makes or changes a record (`create` / `edit`); otherwise it holds its own fields');
        if (st.children?.length) this.d.error(w, 'a step lists `fields` (drawn by the kit) or holds its own children, not both');
        const extra = [...(i > 0 ? ['back={w.back}'] : []), ...(n.draft ? ['draft={w}'] : [])];
        return this.autoFields(f, { fields: st.fields }, inputs, undefined, i === n.steps.length - 1 ? finishWords : say('common.continue'), form, inner, w, target?.rec, extra);
      }
      if (!st.children) {
        this.d.error(w, target ? 'a step lists its `fields` (or holds its own children)' : 'a step holds its children');
        return [];
      }
      const body = this.children(f, st.children, inner, `${w}/children`);
      // a step drawn by hand goes on only through a submit button inside it: without one the person would be stuck on it,
      // so the kit draws the step's own Back and Continue (the writer is told, to place them itself next time)
      if (form.submits?.has(i)) return body;
      this.d.warn(`${w}/children`, `step "${st.id}" holds its own children but no {"el":"button","action":"submit"}: the kit adds Back and Continue at its end`);
      const back = i > 0 ? wrap('button', ['type="button"', 'onClick={w.back}', 'disabled={w.pending}', 'data-slot="button"', `className=${q(BUTTON_BACK)}`], [`{${q(textFor('common.back', text, { brand }, this.model.locale))}}`]) : [];
      const next = wrap('button', ['type="submit"', 'disabled={w.pending}', 'aria-busy={w.pending}', 'data-slot="button"', `className=${q(BUTTON_SUBMIT)}`], [`{${q(i === n.steps.length - 1 ? finishWords : say('common.continue'))}}`]);
      return [...body, ...wrap('div', ['className="flex flex-wrap justify-end gap-2 pt-4"', 'data-cc-step-buttons'], [...back, ...next])];
    });
    const given = this.initialParts(f, n.initial, inputs, scope, `${where}/initial`, form);
    const start = target ? this.recordStart(target.e, inputs, target.rec, given) : objectOf(given);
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
    if (target?.mode === 'create') {
      for (const inp of inputs.values()) if (inp.required && !form.bound.some((b) => b.name === inp.name)) this.d.error(where, `no step asks for "${inp.name}" (${inp.label}), which a new ${target.e.name} needs`);
    }
    n.steps.forEach((st, i) => this.warnUnasked(st.run, form.bound, `${where}/steps/${i}/run`));
    // each step requires the inputs it holds that its own or any later step's action needs (a record: all it needs)
    const hooks: string[] = [];
    if (target) {
      f.kit.add('useSave');
      hooks.push(`const save = useSave(${q(target.e.name)}${target.mode === 'edit' ? `, { edit: true${target.e.version ? ', versioned: true' : ''} }` : ''});`);
    }
    acts.forEach((a, i) => {
      if (!a || !n.steps[i].run) return;
      const run = n.steps[i].run!;
      if ('auth' in run) {
        const route = 'route' in a && a.route ? `, route: ${q(a.route)}` : '';
        hooks.push(run.auth === 'register' ? `const register = useRegister(v, { stay: true${route} });` : 'const signIn = useSignIn(v);');
      }
      else hooks.push(`const run${i} = useRun(${a.run?.spec ?? '{ procedure: "" }'});`);
    });
    // a field asked only on branches is sent only while one of them is taken (the answers changed since)
    const branchJs = n.steps.map((st, i) => (st.when !== undefined ? this.cond(f, st.when, { ...inner, form: { ...form, values: FORM_VALUES } }, `${where}/steps/${i}/when`) : undefined));
    for (const name of new Set(form.bound.map((b) => b.name))) {
      const at = [...new Set(form.bound.filter((b) => b.name === name).map((b) => b.step))];
      if (!at.every((i) => branchJs[i])) continue;
      const taken = at.map((i) => `(${branchJs[i]})`).join(' || ');
      const c = (form.conds ??= new Map()).get(name);
      form.conds.set(name, { ...c, when: c?.when ? `(${c.when}) && (${taken})` : taken });
    }
    const body = `{ ${[...new Set(form.bound.map((b) => b.name))].filter((k) => inputs.has(k)).map((k) => `${prop(k)}: ${this.sent('x', k, inputs, form)}`).join(', ')} }`;
    const steps = n.steps.map((st, i) => {
      const mine = form.bound.filter((b) => b.step === i).map((b) => b.name);
      const need = new Map<string, InputInfo>(target ? inputs : []);
      acts.forEach((a, j) => {
        if (j < i || !a || !n.steps[j].run) return;
        for (const [k, v] of a.inputs) if (!need.has(k) || (v.required && !need.get(k)!.required)) need.set(k, v);
      });
      const required = this.requiredMap(mine, need, f, form);
      const auth = !!st.run && 'auth' in st.run;
      const saves = !!target && i === n.steps.length - 1 && !st.run;
      const run = st.run ? (auth ? `(x) => ${acts[i]!.call('x', '')}` : `(x) => ${acts[i]!.call('x', `run${i}`, form)}`) : saves ? `(x) => save.save(${target!.rec ?? 'null'}, ${body})` : undefined;
      const said = st.run && !auth ? `, say: run${i}.wording` : saves ? ', say: save.wording' : '';
      // V14: a branch: taken only while its condition holds of the answers so far
      let when = '';
      if (branchJs[i]) {
        f.kitTypes.add('ViewRow');
        when = `, when: (x: ViewRow) => ${branchJs[i]!.split(FORM_VALUES).join('x')}`;
        if (i === 0 && !n.initial) this.d.warn(`${where}/steps/${i}/when`, 'the first step has no answers to branch on yet');
      }
      return `      { id: ${q(st.id)}, title: ${q(st.title)}${st.skip ? `, skip: "signedIn"` : ''}, required: ${required}${run ? `, run: ${run}` : ''}${said}${when} },`;
    });
    // `$result` after the wizard: the response of its last step that runs a procedure (or the record it saved)
    const lastRun = [...n.steps].reverse().find((st) => st.run && 'procedure' in st.run)?.run;
    const done = this.onDone(f, n.onDone, scope, `${where}/onDone`, target ? ['id', ...target.e.fields.map((x) => x.name)] : this.resultKeys(lastRun));
    f.kit.add('useWizard');
    f.kit.add('PageLoading');
    f.kitTypes.add('ViewWizard');
    const opts = [
      ...(done ? [`    onDone: ${done.obj},`] : []),
      ...(start ? [`    initial: ${start},`] : []),
      // V14: the answers kept in this browser, by page and wizard; the step in the URL
      ...(n.draft ? [`    draft: ${q(`${scope.page?.id ?? 'page'}:${n.name ?? 'wizard'}`)},`] : []),
      ...(n.param ? [`    param: ${q(n.param)},`] : []),
      ...(target?.rec ? [`    resetKey: ${target.rec}?.id,`] : []),
    ];
    if (n.param && scope.page?.query?.[n.param] !== undefined) this.d.error(`${where}/param`, `the page already reads "${n.param}" from its URL (its query): pick another name for the step`);
    hooks.push([`const w = useWizard(v, {`, '    steps: [', ...steps, '    ],', ...opts, '  });'].join('\n'));
    const stepLines: string[] = [];
    n.steps.forEach((st, i) => {
      stepLines.push(`{w.step === ${i + 1} ? (`, ...indent(wrap('form', ['onSubmit={w.submit}', 'noValidate', ...(st.class ? [`className=${q(st.class)}`] : [])], stepBodies[i])), ') : null}');
    });
    // the action a wizard ends in is the last step that runs one
    const ends = [...n.steps].reverse().find((st) => st.run && !('auth' in st.run) && !('query' in st.run))?.run;
    if (ends) this.offer(ends as FormAction, 'wizard', scope);
    const marks = [...(ends ? [`data-cc-action=${q(actionKey(ends)!)}`] : []), ...(target ? [`data-cc-${target.mode}=${q(target.e.name)}`] : [])];
    const markup = wrap('div', [...marks, this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)], [...header, ...stepLines]);
    return [this.component(f, n.name ?? 'wizard', scope, hooks, ['if (!w.ready) return <PageLoading />;'], markup)];
  }

  /**
   * What must be filled before a form (or a wizard step) goes on, with each field's label. A field shown only while a
   * condition holds (V15), or required only while one does (V20), makes it a function of the answers (`x`).
   */
  requiredMap(names: string[], inputs: Map<string, InputInfo>, f?: ViewFile, form?: FormCtx): string {
    const parts: string[] = [];
    let dynamic = false;
    for (const k of [...new Set(names)]) {
      const info = inputs.get(k);
      if (!info) continue;
      const c = form?.conds?.get(k);
      const req = c?.requiredWhen ?? (info.required ? 'true' : undefined);
      if (!req) continue;
      const test = [c?.when, req === 'true' ? undefined : req].filter(Boolean).map((js) => `(${js!.split(FORM_VALUES).join('x')})`);
      if (test.length) {
        dynamic = true;
        parts.push(`...(${test.join(' && ')} ? { ${prop(k)}: ${q(info.label)} } : {})`);
      } else parts.push(`${prop(k)}: ${q(info.label)}`);
    }
    const obj = `{ ${parts.join(', ')} }`.replace('{  }', '{}');
    if (!dynamic) return obj;
    f?.kitTypes.add('ViewRow');
    return `(x: ViewRow) => (${obj})`;
  }

  /** V15/V20: a drawn field's `when` and `requiredWhen`, compiled once against the form's values (read later as f.values or x). */
  fieldConds(f: ViewFile, o: FieldOverride, form: FormCtx, scope: Scope, where: string): void {
    if (o.when === undefined && o.requiredWhen === undefined) return;
    const inner: Scope = { ...scope, form: { ...form, values: FORM_VALUES } };
    const c = { when: o.when !== undefined ? this.cond(f, o.when, inner, `${where}/when`) : undefined, requiredWhen: o.requiredWhen !== undefined ? this.cond(f, o.requiredWhen, inner, `${where}/requiredWhen`) : undefined };
    if (o.requiredWhen !== undefined && form.inputs.get(o.name)?.required) this.d.warn(`${where}/requiredWhen`, `"${o.name}" is always required here; requiredWhen changes nothing`);
    for (const [k, js] of Object.entries(c)) if (js && !js.includes(FORM_VALUES)) this.d.warn(`${where}/${k}`, `this condition never reads the form ($form.<input>), so it never changes while the form is filled in`);
    (form.conds ??= new Map()).set(o.name, c);
  }

  /** The keys of a procedure action's response (`ok`, `message` and its `returns`), for `$result` in its onDone. */
  resultKeys(a: FormAction | RunAction | undefined): string[] | undefined {
    if (!a || !('procedure' in a)) return undefined;
    const p = this.model.procedure.get(a.procedure);
    return p ? ['ok', 'message', ...Object.keys(p.returns ?? {})] : undefined;
  }

  onDone(f: ViewFile, d: OnDone | undefined, scope: Scope, where: string, result?: string[]): { obj: string; href?: string } | undefined {
    if (!d) return undefined;
    // `$result.<key>` in the link or the toast: worked out from the action's response (a new record's slug, its name)
    const usesResult = d.to !== undefined && JSON.stringify(d.to).includes('$result');
    const toastUses = d.toast !== undefined && d.toast.includes('$result');
    if (usesResult && !result) this.d.error(`${where}/to`, '$result is the response of a procedure or a saved record: only its onDone reads it');
    if (toastUses && !result) this.d.error(`${where}/toast`, '$result is the response of a procedure or a saved record: only its onDone reads it');
    const inner: Scope = result ? { ...scope, vars: new Map([...scope.vars, ['result', { js: 'r', ty: { k: 'obj', fields: Object.fromEntries(result.map((k) => [k, { k: 'any' } as Ty])) } }]]) } : scope;
    let href = d.to !== undefined ? this.to(f, d.to, usesResult ? inner : scope, `${where}/to`).href : undefined;
    if (href && usesResult && result) {
      f.kitTypes.add('ViewRow');
      href = `(r: ViewRow) => ${href}`;
    }
    const parts: string[] = [];
    if (href) parts.push(`href: ${href}`);
    if (d.toast !== undefined) {
      const text = this.attrText(f, d.toast, toastUses ? inner : scope, `${where}/toast`);
      if (toastUses && result) f.kitTypes.add('ViewRow');
      parts.push(`toast: ${toastUses && result ? `(r: ViewRow) => ${text}` : text}`);
    }
    return { obj: `{ ${parts.join(', ')} }`, href };
  }

  /**
   * A form's starting values: `initial` ($paths or literals, each an input of the form), and for a search form on
   * its own page, the page's current query. Each counts as bound (asked for). Returns a JS object, or undefined.
   */
  initialObj(f: ViewFile, initial: Initial | undefined, inputs: Map<string, InputInfo>, scope: Scope, where: string, form: FormCtx, ownQuery?: PageSpec): string | undefined {
    return objectOf(this.initialParts(f, initial, inputs, scope, where, form, ownQuery));
  }

  /** The starting values themselves, by input (see initialObj): a record form merges them with its own (recordStart). */
  initialParts(f: ViewFile, initial: Initial | undefined, inputs: Map<string, InputInfo>, scope: Scope, where: string, form: FormCtx, ownQuery?: PageSpec): Map<string, string> {
    const parts = new Map<string, string>();
    if (ownQuery) {
      for (const name of inputs.keys()) {
        const b = this.path(f, `$query.${name}`, scope, where);
        if (b) parts.set(name, b.js);
      }
    }
    for (const [k, raw] of Object.entries(initial ?? {})) {
      const info = inputs.get(k);
      if (!info) {
        this.d.error(`${where}/${k}`, `"${k}" is not an input of this form${suggest(k, inputs.keys())}`);
        continue;
      }
      let js: string;
      if (typeof raw === 'string' && raw.startsWith('$') && !raw.includes('{')) {
        const b = this.path(f, raw, scope, `${where}/${k}`);
        if (!b) continue;
        js = info.kind !== 'ref' && (b.ty.k === 'row' || b.ty.k === 'rel') ? `${b.js}?.id` : b.js;
      } else if (typeof raw === 'string' && raw.includes('{')) js = this.attrText(f, raw, scope, `${where}/${k}`);
      else js = JSON.stringify(raw);
      parts.set(k, js);
    }
    for (const k of parts.keys()) form.bound.push({ name: k, step: -1 });
    return parts;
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
    const classes = [this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)];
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
    // money is typed in the currency's units and held in cents (bounds are the server's to word)
    if (kind === 'number' && info.kind === 'money') return [`<input type="text" {...${h}.money(${q(n.name)})}${spaced([...ph, ...aria, ...classes])} />`];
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

  /**
   * A choice, with its own field error under it (QA 2026-11-29: a wizard's "Choose your therapist" step refused
   * Continue with nothing picked and said nothing, because a choice drew no error and had no id to take the focus).
   */
  choice(f: ViewFile, n: Extract<ViewNode, { el: 'choice' }>, scope: Scope, where: string): string[] {
    const body = this.choiceBody(f, n, scope, where);
    const form = scope.form;
    if (!form || !body.length || !form.inputs.get(n.name)) return body;
    const h = form.handle;
    const name = q(n.name);
    return [
      `<div id={${h}.id(${name})} tabIndex={-1} aria-invalid={${h}.errors?.[${name}] ? true : undefined} className="outline-none">`,
      ...indent(body),
      `  {${h}.errors?.[${name}] ? <p role="alert" className="mt-2 text-sm text-destructive">{${h}.errors[${name}]}</p> : null}`,
      '</div>',
    ];
  }

  choiceBody(f: ViewFile, n: Extract<ViewNode, { el: 'choice' }>, scope: Scope, where: string): string[] {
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
    // several values: checkboxes over a list input (a search form's `multiple` enum)
    const many = !!n.multiple;
    if (many && !info.multiple) this.d.error(`${where}/multiple`, `"${n.name}" holds one value; \`multiple\` needs a list input (a query param { of, multiple: true })`);
    if (!many && info.multiple) this.d.error(where, `"${n.name}" is a list: give the choice \`multiple: true\``);
    const group = [many ? 'role="group"' : 'role="radiogroup"', ...(n.label !== undefined ? [`aria-label={${this.attrText(f, n.label, scope, `${where}/label`)}}`] : []), this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)];
    const option = (alias: string, valueJs: string, keyJs: string, inner: Scope) => {
      const kids = this.children(f, n.option.children, { ...inner, interactive: true }, `${where}/option/children`);
      return wrap('div', [`key={${keyJs}}`, `data-cc-input=${q(n.name)}`, `data-cc-value={${keyJs}}`, `{...${h}.${many ? 'toggle' : 'option'}(${q(n.name)}, ${valueJs})}`, ...this.className(f, n.option.class, n.option.classIf, inner, `${where}/option`)], kids);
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
    // a read's rows can stand for a real entity: each ride type, with its price for this trip
    const picks = ('read' in n.source ? this.model.reads.get(n.source.read)?.identifies : undefined) ?? src.entity.name;
    if (info.entity && info.entity !== picks) this.d.error(`${where}/source`, `"${n.name}" picks a ${info.entity}, not a ${picks}`);
    info.entity ??= picks;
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
    return [`{${h}.error ? <p role="alert"${spaced([this.studio(where), ...this.className(f, n.class, n.classIf, scope, where)])}>{${h}.error}</p> : null}`];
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
    if (RESERVED_ROOTS.includes(alias)) this.d.error(where, `"${alias}" is a reserved name; pick another \`as\``);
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
        // a declared param is typed (and read as its type); any other is the raw string
        const decl = scope.page!.query?.[seg];
        if (decl === undefined) {
          cur = { js: `v.query[${q(seg)}]`, ty: { k: 'scalar', t: 'string' } };
          break;
        }
        f.kit.add('qv');
        if (typeof decl === 'string') {
          cur = { js: `qv(v, ${q(seg)}, ${q(decl)})`, ty: { k: 'scalar', t: decl } };
          break;
        }
        const [en, fn] = decl.of.split('.');
        const e = this.model.entity.get(en);
        if (!e?.field.get(fn)?.values) {
          this.d.error(where, `query param "${seg}" is { of: "${decl.of}" }, which is not an enum field`);
          return undefined;
        }
        cur = decl.multiple ? { js: `qv(v, ${q(seg)}, "list")`, ty: { k: 'any' } } : { js: `v.query[${q(seg)}]`, ty: { k: 'scalar', t: 'enum', entity: e, field: fn } };
        break;
      }
      case 'result': {
        const b = scope.vars.get('result');
        if (!b) {
          this.d.error(where, "$result is an action's result: only in that action's onDone");
          return undefined;
        }
        cur = b;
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
        const ty: Ty =
          info.kind === 'ref' ? (e ? { k: 'row', entity: e, public: true, detail: false } : { k: 'any' }) : info.scalar === 'any' ? { k: 'any' } : { k: 'scalar', t: info.scalar ?? (info.kind === 'email' || info.kind === 'password' ? 'string' : info.kind) };
        cur = { js: `${form.values ?? `${form.handle}.values`}.${seg}`, ty };
        break;
      }
      case 'wizard': {
        if (!scope.wizard) {
          this.d.error(where, '$wizard is only inside a wizard');
          return undefined;
        }
        const seg = segs.shift() ?? '';
        // where the visitor is among the steps taken (a branch passed over isn't counted)
        if (seg === 'step' || seg === 'count') cur = { js: seg === 'step' ? 'w.position' : 'w.count', ty: { k: 'scalar', t: 'int' } };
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
      case 'state': {
        // a name the spec gave here (a fragment's `state` param, an `each` over states) hides the page's state
        const local = scope.vars.get('state');
        if (local) {
          cur = local;
          break;
        }
        // V1: what the page remembers while open (`state` on the page), typed by each value's start
        const seg = segs.shift() ?? '';
        const decl = scope.page?.state;
        if (!decl || !(seg in decl)) {
          this.d.error(where, decl ? `the page's state has no "${seg}"${suggest(seg, Object.keys(decl))}` : '$state needs the page to say what it remembers: "state": { "open": false }');
          return undefined;
        }
        const init = decl[seg];
        const t = typeof init === 'boolean' ? 'boolean' : typeof init === 'number' ? (Number.isInteger(init) ? 'int' : 'decimal') : typeof init === 'string' ? 'string' : undefined;
        cur = { js: `v.state?.${seg}`, ty: t ? { k: 'scalar', t } : { k: 'any' } };
        break;
      }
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
      // a person's account: their name, never more (and never on a public page)
      if (fm.external && !pub) return { k: 'obj', fields: { id: { k: 'scalar', t: 'string' }, firstName: { k: 'scalar', t: 'string' }, lastName: { k: 'scalar', t: 'string' } }, key: 'id' };
      if (!target || fm.external) {
        this.d.error(where, `${e.name}.${seg} links to a user account, which ${pub ? 'a public page' : 'views'} can't read`);
        return undefined;
      }
      // D11: a many-to-many field is a list of the other rows (each carries its name)
      if (fm.many) return { k: 'list', item: { k: 'rel', entity: target, public: pub }, key: 'id' };
      return { k: 'rel', entity: target, public: pub };
    }
    if (fm.type === 'secret') {
      this.d.error(where, `${e.name}.${seg} is a secret: it is never read back`);
      return undefined;
    }
    return this.richTy(e, seg, fm) ?? this.scalarTy(e, seg, fm);
  }

  /** The richer types as views read them: a file, a point or an address is an object of parts; a list, its items. */
  richTy(e: EntityModel, seg: string, fm: FieldModel): Ty | undefined {
    const s = (t: string): Ty => ({ k: 'scalar', t });
    const file: Ty = { k: 'obj', fields: { url: s('string'), name: s('string'), size: s('int'), mime: s('string'), width: s('int'), height: s('int') }, key: 'url' };
    if (fm.type === 'file') return file;
    if (fm.type === 'geo') return { k: 'obj', fields: { lat: s('decimal'), lng: s('decimal') } };
    if (fm.kind === 'address') return { k: 'obj', fields: { line1: s('string'), line2: s('string'), city: s('string'), region: s('string'), postcode: s('string'), country: s('string') } };
    if (fm.type === 'json') return { k: 'any' };
    if (fm.type === 'list') {
      if (fm.of === 'file') return { k: 'list', item: file, key: 'url' };
      return { k: 'list', item: fm.of === 'enum' ? { k: 'scalar', t: 'enum', entity: e, field: seg } : s(fm.of === 'int' ? 'int' : 'string'), key: '' };
    }
    return undefined;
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
    // {$path}, {fmt:$path}, and {plural:$n|# night|# nights} (forms by the locale's plural rules; # is the number)
    const re = /\{(?:([a-z]+):)?(\$[A-Za-z][A-Za-z0-9_.]*)((?:\|[^{}|]*)*)\}/g;
    let last = 0;
    for (const m of tpl.matchAll(re)) {
      if (m.index! > last) out.push(this.literal(tpl.slice(last, m.index), where));
      const b = this.path(f, m[2], scope, where);
      let code = '""';
      if (m[1] === 'plural') code = b ? this.plural(f, b, m[3], where) : '""';
      else {
        if (m[3]) this.d.error(where, `"${m[0]}": only {plural:$n|one|other} takes forms after "|"`);
        code = b ? this.format(f, b, m[1], where) : '""';
      }
      out.push(code);
      last = m.index! + m[0].length;
      // a percent already reads "70%": a "%" written after it would show twice (QA 2026-11-28: "0%%")
      if (code.startsWith('fmt.percent(') && tpl[last] === '%') last++;
    }
    if (last < tpl.length) out.push(this.literal(tpl.slice(last), where));
    return out;
  }

  /** `{plural:$n|one|other}` (or `|zero|one|other`, `|one|few|many|other`…): the form for the number, `#` replaced by it. */
  plural(f: ViewFile, b: Bound, forms: string, where: string): string {
    const list = forms.split('|').slice(1);
    if (b.ty.k === 'scalar' && !['int', 'money', 'any'].includes(b.ty.t)) this.d.error(where, `plural forms count a number, not a ${b.ty.t}`);
    const names = list.length === 2 ? ['one', 'other'] : list.length === 3 ? ['zero', 'one', 'other'] : list.length === 6 ? ['zero', 'one', 'two', 'few', 'many', 'other'] : [];
    if (!names.length) {
      this.d.error(where, 'plural forms are |one|other, |zero|one|other, or |zero|one|two|few|many|other');
      return '""';
    }
    f.kit.add('fmt');
    return `fmt.plural(${b.js}, { ${names.map((k, i) => `${k}: ${q(list[i])}`).join(', ')} })`;
  }

  literal(s: string, where: string): string {
    if (/[{}]/.test(s)) this.d.error(where, `"${s}" has a brace that is not a placeholder (write {$path} or {fmt:$path})`);
    return q(s);
  }

  /** A path's value as display text, by its type or an explicit formatter. */
  format(f: ViewFile, b: Bound, fmtName: string | undefined, where: string): string {
    f.kit.add('fmt');
    const ty = b.ty;
    // the server's template formats (L13) read the same here: decimal, percent, duration (seconds), clock ("14:30")
    const explicit: Record<string, string> = {
      money: 'money',
      date: 'date',
      datetime: 'datetime',
      time: 'time',
      weekday: 'weekday',
      day: 'day',
      month: 'month',
      number: 'number',
      relative: 'relative',
      raw: 'text',
      decimal: 'decimal',
      percent: 'percent',
      duration: 'duration',
      clock: 'clock',
    };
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
    // a list of plain values (labels, weekdays) reads as a list ("Mon, Wed and Fri")
    if (ty.k === 'list' && ty.item.k === 'scalar') {
      const it = ty.item;
      return it.t === 'enum' && it.entity ? `fmt.list(${b.js}, (x) => fmt.enum(${q(it.entity.name)}, ${q(it.field!)}, x))` : `fmt.list(${b.js})`;
    }
    if (ty.k === 'list' && ty.item.k === 'rel') return `fmt.list(${b.js}, (x) => fmt.label(x, ${q(ty.item.entity.name)}))`;
    if (ty.k === 'list' || ty.k === 'obj' || ty.k === 'day') {
      this.d.error(where, "a list or a group can't be shown as text — pick one of its fields");
      return '""';
    }
    if (ty.k === 'any') return `fmt.text(${b.js})`;
    // what a field means decides how it reads (a percent, a duration, a time of day)
    const fm = ty.entity && ty.field ? ty.entity.field.get(ty.field) : undefined;
    if (fm?.kind === 'percent') return `fmt.percent(${b.js})`;
    if (fm?.kind === 'duration') return `fmt.duration(${b.js})`;
    if (fm?.kind === 'time') return `fmt.clock(${b.js})`;
    if (fm?.kind === 'richtext' || fm?.kind === 'markdown') return `fmt.plain(${b.js})`;
    switch (ty.t) {
      case 'money':
        return `fmt.money(${b.js})`;
      case 'int':
        return `fmt.number(${b.js})`;
      case 'decimal':
        return `fmt.decimal(${b.js}${fm?.scale !== undefined ? `, ${fm.scale}` : ''})`;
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
    const numeric = ty.k === 'scalar' && (ty.t === 'int' || ty.t === 'money' || ty.t === 'decimal');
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
/** Lines that are one JSX element stay as they are; an expression (a list with an empty state) or several siblings need a fragment to sit in a conditional. */
function oneNode(lines: string[]): string[] {
  const depth = (l: string) => l.length - l.trimStart().length;
  const opens = /^<([A-Za-z][\w.]*)/.exec(lines[0].trimStart());
  const closes = opens && lines.at(-1)!.trimStart() === `</${opens[1]}>`;
  const siblings = lines.slice(1, -1).some((l) => depth(l) === depth(lines[0]));
  return closes && !siblings ? lines : ['<>', ...indent(lines), '</>'];
}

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
/** A sentence the page header already says, written again under it (QA 2026-11-28: "Keep contact details current" twice). */
function repeatedHeaderText(view: Json, where: string, d: Diagnostics): void {
  const said = new Set<string>();
  const nodes: { n: Record<string, unknown>; at: string }[] = [];
  const walk = (n: unknown, at: string) => {
    if (Array.isArray(n)) return n.forEach((x, i) => walk(x, `${at}/${i}`));
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (o.el === 'pageHeader') for (const k of ['title', 'lead', 'eyebrow']) if (typeof o[k] === 'string' && (o[k] as string).trim().length > 12) said.add((o[k] as string).trim().toLowerCase());
    if (typeof o.el === 'string' && o.el !== 'pageHeader' && typeof o.text === 'string') nodes.push({ n: o, at });
    if (o.children) walk(o.children, `${at}/children`);
  };
  walk(view, where);
  for (const { n, at } of nodes) if (said.has((n.text as string).trim().toLowerCase())) d.warn(`${at}/text`, `"${n.text}" is already the page header's text: say something else here, or leave it out`);
}

export function compileViews(model: AppModel, d: Diagnostics, deps: ViewDeps): ViewOutput {
  const c = new Compiler(model, d, deps);
  c.lintMarkup();
  c.chromeChecks();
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
  files.push({ path: 'web/src/app-gen/proof-map.json', contents: `${JSON.stringify(c.offers, null, 1)}\n` });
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
