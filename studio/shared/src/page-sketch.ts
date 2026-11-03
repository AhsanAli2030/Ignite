/**
 * A page's sketch: its layout as a small tree of parts (a header, a hero, a grid of cards, a table …)
 * with the real headings, button labels and photos, so the Build page can draw each page in the app's
 * own colours while it is being built — before the app runs. Read from a manifest page (FORMAT.md §4.3):
 * a block page (`header` + `content`, §4.4) or a view page (`view`, §4.9, `@name` styles resolved).
 * Small on purpose: at most 60 parts, 5 levels deep.
 */

export type SketchKind =
  | 'nav' | 'footer' | 'header' | 'hero' | 'heading' | 'text' | 'image' | 'button' | 'kpis' | 'stats' | 'table' | 'chart'
  | 'cards' | 'form' | 'list' | 'calendar' | 'board' | 'tabs' | 'facts' | 'timeline' | 'gallery' | 'map' | 'grid' | 'row'
  | 'section' | 'progress' | 'banner' | 'features' | 'cta' | 'product' | 'cart' | 'auth' | 'empty' | 'search' | 'thread'
  | 'diagram' | 'logos';

export type Sketch = {
  k: SketchKind;
  /** How many: columns of a grid or table, cards, fields, KPIs … */
  n?: number;
  /** Real words: a heading, a button label. */
  t?: string;
  /** A photo (https), for images and heroes. */
  src?: string;
  /** Heading level, 1–3. */
  level?: number;
  /** Width in twelfths, for side-by-side blocks. */
  span?: number;
  tone?: 'primary' | 'muted' | 'dark';
  c?: Sketch[];
};

type Node = { el?: string; text?: unknown; children?: unknown; class?: unknown; [k: string]: unknown };
type Ctx = { styles: Record<string, string>; views: Record<string, unknown>; budget: number };

const MAX_NODES = 60;
const MAX_DEPTH = 5;

/** Real words, trimmed; a label that is only a template (`{$a.label}`) has none to show. */
function short(v: unknown, n = 60): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.replace(/\{[^}]*\}/g, '…').replace(/\s+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(t) ? t.slice(0, n) : undefined;
}

/** `unsplash:<id>` or an https URL → a small https image; anything else (templates) → none. */
function photo(src: unknown): string | undefined {
  if (typeof src !== 'string') return undefined;
  if (src.startsWith('unsplash:')) return `https://images.unsplash.com/photo-${src.slice(9)}?auto=format&fit=crop&w=640&q=55`;
  if (/^https:\/\/[^{}\s]+$/.test(src)) return src;
  return undefined;
}

/** A class string with its `@name` styles expanded. */
function classOf(node: Node, ctx: Ctx): string {
  const raw = typeof node.class === 'string' ? node.class : '';
  return raw.replace(/@([\w-]+)/g, (_, k: string) => ctx.styles[k] ?? '');
}

function toneOf(cls: string): Sketch['tone'] {
  if (/\bbg-primary\b|\bbg-accent\b/.test(cls)) return 'primary';
  if (/\bbg-foreground\b|\bbg-black\b|\bbg-neutral-9|\bbg-zinc-9|\bbg-slate-9/.test(cls)) return 'dark';
  if (/\bbg-(muted|card|secondary)\b/.test(cls)) return 'muted';
  return undefined;
}

const kids = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/* ---------- view pages ---------- */

const WIDGET: Record<string, (n: Node) => Sketch> = {
  pageHeader: (n) => ({ k: 'header', t: short(n.title), n: kids(n.actions).length }),
  siteHeader: () => ({ k: 'nav' }),
  siteFooter: () => ({ k: 'footer' }),
  headerBar: () => ({ k: 'nav' }),
  navLinks: () => ({ k: 'nav' }),
  footerLinks: () => ({ k: 'footer' }),
  facts: (n) => ({ k: 'facts', n: Math.min(6, kids(n.items ?? n.facts).length || 4) }),
  featureList: (n) => ({ k: 'features', n: Math.min(6, kids(n.items).length || 3) }),
  emptyState: (n) => ({ k: 'empty', t: short(n.title) }),
  dataTable: (n) => ({ k: 'table', n: Math.min(6, kids(n.columns).length || 4) }),
  tabs: (n) => ({ k: 'tabs', n: Math.min(6, kids(n.tabs ?? n.items).length || 3) }),
  accordion: (n) => ({ k: 'list', n: Math.min(5, kids(n.items).length || 3) }),
  steps: (n) => ({ k: 'progress', n: Math.min(6, kids(n.steps ?? n.items).length || 4) }),
  calendar: () => ({ k: 'calendar' }),
  rail: () => ({ k: 'cards', n: 4 }),
  gallery: (n) => ({ k: 'gallery', src: photo(kids(n.images)[0]) }),
  map: () => ({ k: 'map' }),
  searchBar: () => ({ k: 'search' }),
  filters: () => ({ k: 'search' }),
  priceSummary: () => ({ k: 'facts', n: 3 }),
  reviewSummary: () => ({ k: 'stats', n: 3 }),
  thread: () => ({ k: 'thread' }),
  chart: (n) => ({ k: 'chart', t: short(n.kind, 10) }),
  stat: () => ({ k: 'stats', n: 1 }),
  kpi: () => ({ k: 'kpis', n: 1 }),
  meter: () => ({ k: 'progress', n: 1 }),
  combobox: () => ({ k: 'form', n: 1 }),
  range: () => ({ k: 'form', n: 1 }),
  field: () => ({ k: 'form', n: 1 }),
};

const SKIP = new Set(['brand', 'accountMenu', 'themeToggle', 'mobileNav', 'bell', 'socialLinks', 'smallPrint', 'icon', 'avatar', 'avatars', 'status', 'rating', 'countdown', 'pagination', 'dialog', 'counter', 'toggle', 'br', 'hr', 'svg']);

function textOf(node: Node): string {
  if (typeof node.text === 'string') return node.text;
  return kids(node.children).map((c) => (typeof c === 'string' ? c : c && typeof c === 'object' ? textOf(c as Node) : '')).join(' ');
}

function viewNode(raw: unknown, depth: number, ctx: Ctx): Sketch | null {
  if (ctx.budget <= 0) return null;
  if (typeof raw === 'string') return raw.trim().length > 2 ? { k: 'text', n: 1 } : null;
  if (!raw || typeof raw !== 'object') return null;
  const node = raw as Node;
  const el = String(node.el ?? '');
  if (SKIP.has(el)) return null;
  const cls = classOf(node, ctx);
  const tone = toneOf(cls);
  ctx.budget--;

  if (el === 'use' && typeof node.view === 'string') {
    const nodes = kids(ctx.views[node.view]);
    return depth < MAX_DEPTH ? container(nodes, depth + 1, ctx, 'section', tone) : { k: 'section' };
  }
  if (WIDGET[el]) return { ...WIDGET[el](node), ...(tone ? { tone } : {}) };
  if (/^h[1-6]$/.test(el)) return { k: 'heading', level: Math.min(3, Number(el[1])), t: short(textOf(node)) };
  if (el === 'p' || el === 'blockquote') return { k: 'text', n: Math.max(1, Math.min(3, Math.round(textOf(node).length / 90))) };
  if (el === 'img' || el === 'picture') return { k: 'image', src: photo(node.src) };
  if (el === 'button' || (el === 'a' && /\b(bg-|rounded|px-\d|btn|button)\b/.test(cls))) {
    return { k: 'button', t: short(node.label ?? textOf(node), 28), ...(tone ? { tone } : {}) };
  }
  if (el === 'form') return { k: 'form', n: Math.max(2, Math.min(6, countFields(node))) };
  if (el === 'input' || el === 'select' || el === 'textarea') return { k: 'form', n: 1 };
  if (el === 'a' || el === 'span' || el === 'strong' || el === 'em' || el === 'small' || el === 'label' || el === 'time') {
    return textOf(node).trim() ? { k: 'text', n: 1 } : null;
  }

  // a container: grid, row or section, by its classes
  const nodes = kids(node.children);
  if (!nodes.length) return tone ? { k: 'section', tone } : null;
  if (depth >= MAX_DEPTH) return { k: 'section', n: nodes.length, ...(tone ? { tone } : {}) };
  const cols = [...cls.matchAll(/grid-cols-(\d+)/g)].map((m) => Number(m[1]));
  const kind: SketchKind = cols.length ? 'grid' : /\bflex\b/.test(cls) && !/\bflex-col\b/.test(cls) ? 'row' : el === 'nav' ? 'nav' : el === 'footer' ? 'footer' : 'section';
  const s = container(nodes, depth + 1, ctx, kind, tone);
  if (s && kind === 'grid') s.n = Math.max(...cols);
  return s;
}

function countFields(node: Node): number {
  let n = 0;
  const walk = (v: unknown) => {
    if (!v || typeof v !== 'object') return;
    const x = v as Node;
    if (['input', 'select', 'textarea', 'field'].includes(String(x.el))) n++;
    kids(x.children).forEach(walk);
  };
  walk(node);
  return n;
}

/** Children folded into one part; a lone child stands for its container, runs of text become one. */
function container(nodes: unknown[], depth: number, ctx: Ctx, kind: SketchKind, tone?: Sketch['tone']): Sketch | null {
  const c: Sketch[] = [];
  for (const n of nodes) {
    const s = viewNode(n, depth, ctx);
    if (!s) continue;
    const prev = c[c.length - 1];
    if (prev && s.k === 'text' && prev.k === 'text') prev.n = Math.min(4, (prev.n ?? 1) + (s.n ?? 1));
    else if (prev && s.k === 'form' && prev.k === 'form') prev.n = Math.min(6, (prev.n ?? 1) + (s.n ?? 1));
    else if (prev && s.k === 'button' && prev.k === 'button' && c.length > 1) continue;
    else c.push(s);
  }
  if (!c.length) return tone ? { k: 'section', tone } : null;
  if (c.length === 1 && (kind === 'section' || kind === 'row') && !tone) return c[0];
  return { k: kind, c, ...(tone ? { tone } : {}) };
}

/* ---------- block pages ---------- */

type Block = { type?: string; span?: number; [k: string]: unknown };

function block(b: Block): Sketch {
  const len = (v: unknown, d: number, max = 6) => Math.min(max, kids(v).length || d);
  switch (b.type) {
    case 'hero': return { k: 'hero', t: short(b.heading), src: photo(b.imageUrl) };
    case 'banner': return { k: 'banner', t: short(b.text) };
    case 'richText': return { k: 'text', n: 3 };
    case 'categoryTiles': return { k: 'cards', n: 4 };
    case 'productGrid': return { k: 'cards', n: 8 };
    case 'productDetail': return { k: 'product' };
    case 'reviews': case 'testimonials': return { k: 'cards', n: 3 };
    case 'cart': return { k: 'cart' };
    case 'payment': return { k: 'form', n: 3 };
    case 'authForm': return { k: 'auth' };
    case 'features': return { k: 'features', n: len(b.items, 3) };
    case 'promo': return { k: 'row', c: [{ k: 'image', src: photo(b.image) }, { k: 'section', c: [{ k: 'heading', level: 2, t: short(b.heading) }, { k: 'text', n: 2 }, { k: 'button', t: short((b.cta as { label?: string })?.label, 24) }] }] };
    case 'brandStrip': return { k: 'logos', n: 5 };
    case 'cta': return { k: 'cta', t: short(b.heading), tone: b.tone === 'dark' ? 'dark' : 'primary' };
    case 'welcome': return { k: 'stats', n: len(b.stats, 3, 4), t: short(b.heading) };
    case 'progress': return { k: 'progress', n: len(b.path, 4) };
    case 'table': case 'crud': case 'related': case 'staffUsers':
      return b.tabs ? { k: 'section', c: [{ k: 'tabs', n: len(b.tabs, 3) }, { k: 'table', n: len(b.columns, 4) }] } : { k: 'table', n: len(b.columns, 4) };
    case 'cards': return { k: 'cards', n: 4 };
    case 'record': return { k: 'facts', n: 6 };
    case 'form': case 'procedureForm': return { k: 'form', n: len(b.fields, 4) };
    case 'kpi': return { k: 'kpis', n: 1, t: short(b.title, 24) };
    case 'chart': return { k: 'chart', t: short(b.kind, 10) };
    case 'stats': return { k: 'stats', n: 4 };
    case 'queue': case 'notifications': return { k: 'list', n: 4 };
    case 'diagram': case 'erd': return { k: 'diagram' };
    case 'workflowActions': return { k: 'button', t: 'Actions' };
    case 'timeline': return { k: 'timeline' };
    default: return { k: 'section' };
  }
}

/** Blocks laid out as the generator does: side by side while their spans fit in twelve. */
function blocks(content: Block[]): Sketch[] {
  const out: Sketch[] = [];
  let row: Sketch[] = [];
  let used = 0;
  const flush = () => {
    if (row.length === 1) out.push({ ...row[0], span: undefined });
    else if (row.length) out.push({ k: 'row', c: row });
    row = [];
    used = 0;
  };
  for (const b of content.slice(0, 24)) {
    const span = typeof b.span === 'number' && b.span > 0 && b.span < 12 ? b.span : 12;
    const s = { ...block(b), span };
    // KPIs side by side are one strip
    const prev = row[row.length - 1];
    if (prev && prev.k === 'kpis' && s.k === 'kpis') { prev.n = (prev.n ?? 1) + 1; prev.span = (prev.span ?? 3) + span; used += span; continue; }
    if (used + span > 12) flush();
    row.push(s);
    used += span;
    if (used >= 12) flush();
  }
  flush();
  return out;
}

/* ---------- the page ---------- */

export type SketchSource = {
  design?: { styles?: Record<string, string> } | null;
  views?: Record<string, unknown> | null;
};

export function sketchOf(page: Record<string, unknown>, src: SketchSource = {}): Sketch[] {
  const ctx: Ctx = { styles: src.design?.styles ?? {}, views: (src.views as Record<string, unknown>) ?? {}, budget: MAX_NODES };
  try {
    if (Array.isArray(page.view)) {
      const s = container(page.view, 1, ctx, 'section');
      return s ? (s.k === 'section' && s.c && !s.tone ? s.c : [s]) : [];
    }
    const out: Sketch[] = [];
    const h = page.header as { title?: unknown; eyebrow?: unknown; actions?: unknown } | undefined;
    out.push({ k: 'header', t: short(page.title ?? h?.title), n: kids(h?.actions).length });
    if (Array.isArray(page.content)) out.push(...blocks(page.content as Block[]));
    else if (Array.isArray(page.blocks)) out.push(...blocks(page.blocks as Block[]));
    return out;
  } catch {
    return [{ k: 'section' }];
  }
}

/** How many parts a sketch has (for tests and budgets). */
export function sketchSize(xs: Sketch[]): number {
  return xs.reduce((a, s) => a + 1 + sketchSize(s.c ?? []), 0);
}
