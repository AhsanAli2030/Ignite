/**
 * What the Build page shows while Claude writes the manifest: each page as soon as its JSON is
 * complete — even mid-Write, from the streamed tool input — and the look (frontend.design) once that
 * block closes. Then, after every Write or Edit, the file on disk is diffed against what was announced,
 * so Edits, removals and late changes show too. Emits studio-shared `build.page` / `build.design`.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { designTokens as tokensOf, fontFamilies, sketchOf, type DesignBlock, type DesignTokens, type Sketch } from 'studio-shared';
import { emit } from './events.ts';

/* ---------- decoding a streamed Write ---------- */

/**
 * The `content` string of a Write tool input that is still arriving (`{"file_path": "…", "content": "…`),
 * unescaped as far as it is complete.
 */
export function decodeContent(input: string): string {
  return decodeKey(input, 'content');
}

/** A string field of a tool input still arriving (`content` of a Write, `new_string` of an Edit). */
export function decodeKey(input: string, key: string): string {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(input);
  if (!m) return '';
  let out = '';
  for (let i = m.index + m[0].length; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') break;
    if (ch !== '\\') { out += ch; continue; }
    const nx = input[i + 1];
    if (nx === undefined) break;
    if (nx === 'u') {
      const hex = input.slice(i + 2, i + 6);
      if (hex.length < 4) break;
      out += String.fromCharCode(parseInt(hex, 16));
      i += 5;
      continue;
    }
    out += ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' } as Record<string, string>)[nx] ?? nx;
    i++;
  }
  return out;
}

/* ---------- a tolerant scan of a manifest being written ---------- */

type Frame = { type: 'obj' | 'arr'; start: number; path: (string | number)[]; expectKey: boolean; key?: string; index: number };
export type Scan = {
  pages: Record<string, unknown>[];
  design?: Record<string, unknown>;
  views?: Record<string, unknown>;
  /** The page being written right now. */
  open?: { id?: string; title?: string };
  /** True while inside frontend.design. */
  inDesign: boolean;
};

const at = (p: (string | number)[], ...want: (string | number | '*')[]) => p.length === want.length && want.every((w, i) => w === '*' || w === p[i]);

/** Finds the complete pages, design and views of a manifest that may stop anywhere. */
export function scanManifest(text: string): Scan {
  const out: Scan = { pages: [], inDesign: false };
  const stack: Frame[] = [];
  let inStr = false;
  let esc = false;
  let strStart = -1;
  const valuePath = (): (string | number)[] => {
    const f = stack[stack.length - 1];
    if (!f) return [];
    return f.type === 'obj' ? [...f.path, f.key ?? '?'] : [...f.path, f.index];
  };
  const valueDone = () => {
    const f = stack[stack.length - 1];
    if (f?.type === 'obj') { f.expectKey = false; }
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') {
        inStr = false;
        const f = stack[stack.length - 1];
        if (f?.type === 'obj' && f.expectKey) f.key = text.slice(strStart + 1, i);
      }
      continue;
    }
    if (ch === '"') { inStr = true; strStart = i; continue; }
    if (ch === '{' || ch === '[') {
      stack.push({ type: ch === '{' ? 'obj' : 'arr', start: i, path: valuePath(), expectKey: ch === '{', index: 0 });
      continue;
    }
    if (ch === '}' || ch === ']') {
      const f = stack.pop();
      if (!f) continue;
      if (f.type === 'obj') {
        if (at(f.path, 'frontend', 'pages', '*') || at(f.path, 'frontend', 'design') || at(f.path, 'frontend', 'views')) {
          try {
            const v = JSON.parse(text.slice(f.start, i + 1)) as Record<string, unknown>;
            if (f.path[1] === 'pages') out.pages.push(v);
            else if (f.path[1] === 'design') out.design = v;
            else out.views = v;
          } catch { /* not valid yet */ }
        }
      }
      valueDone();
      continue;
    }
    if (ch === ':') { const f = stack[stack.length - 1]; if (f?.type === 'obj') f.expectKey = false; continue; }
    if (ch === ',') {
      const f = stack[stack.length - 1];
      if (f?.type === 'obj') f.expectKey = true;
      else if (f) f.index++;
    }
  }
  // what is still open: the current page, or the design block
  for (const f of stack) {
    if (f.type === 'obj' && at(f.path, 'frontend', 'design')) out.inDesign = true;
    if (f.type === 'obj' && at(f.path, 'frontend', 'pages', '*')) {
      const head = text.slice(f.start, f.start + 600);
      out.open = { id: /"id"\s*:\s*"([^"]+)"/.exec(head)?.[1], title: /"title"\s*:\s*"([^"]+)"/.exec(head)?.[1] };
    }
  }
  return out;
}

/**
 * Pages inside a fragment of the manifest (the `new_string` of an Edit): every complete object that is
 * a page — it has an `id`, a `/path`, and a title or surface — and the page still being written.
 */
export function scanFragment(text: string): { pages: Record<string, unknown>[]; open?: { id?: string; title?: string } } {
  const pages: Record<string, unknown>[] = [];
  const starts: number[] = [];
  let inStr = false;
  let esc = false;
  const looksLikePage = (head: string) => /"id"\s*:\s*"[^"]+"/.test(head) && /"path"\s*:\s*"\//.test(head);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') starts.push(i);
    else if (ch === '}') {
      const start = starts.pop();
      if (start === undefined || !looksLikePage(text.slice(start, start + 400))) continue;
      try {
        const v = JSON.parse(text.slice(start, i + 1)) as Record<string, unknown>;
        if (typeof v.id === 'string' && typeof v.path === 'string' && (typeof v.title === 'string' || typeof v.surface === 'string')) pages.push(v);
      } catch { /* not a whole object */ }
    }
  }
  // the outermost open object that is a page is the one being written
  for (const st of starts) {
    const head = text.slice(st, st + 400);
    if (looksLikePage(head)) return { pages, open: { id: /"id"\s*:\s*"([^"]+)"/.exec(head)?.[1], title: /"title"\s*:\s*"([^"]+)"/.exec(head)?.[1] } };
  }
  return { pages };
}

/* ---------- announcing ---------- */

let families: Record<string, string> | null = null;
/** The generator's font list, read once ("bricolage" → "Bricolage Grotesque"). */
function familiesOf(root: string): Record<string, string> {
  if (!families) {
    const f = path.join(root, 'tools', 'modctl', 'src', 'app', 'fonts.ts');
    families = existsSync(f) ? fontFamilies(readFileSync(f, 'utf8')) : {};
  }
  return families;
}

export function designTokens(root: string, design: DesignBlock, theme?: { font?: string }): DesignTokens {
  return tokensOf(design, theme, familiesOf(root));
}

/** A page's title as people read it: templates out ("Return {$page.r.number}" → "Return"), else its id in words. */
export function pageTitle(title: unknown, id: string): string {
  const t = typeof title === 'string' ? title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').replace(/[\s·:—-]+$/, '').trim() : '';
  return t || id.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

const hash = (v: unknown) => {
  const s = JSON.stringify(v);
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `${s.length}:${h}`;
};

/** Keeps what the Build page has been told, and tells it only what changed. */
export class PageAnnouncer {
  private pages = new Map<string, string>(); // id → hash of what was announced
  private design = '';
  private lastActivity = '';
  private lastActivityAt = 0;
  /** The latest design and views seen, for sketching pages that arrive in fragments. */
  private ctx: { design?: Record<string, unknown>; views?: Record<string, unknown> } = {};

  /**
   * `exact`: a page counts as changed when any of its JSON changes (a change to a running app: a new
   * headline is a changed page), not only when its sketch does (a build: the shape of each page).
   */
  constructor(private readonly root: string, private readonly opts: { exact?: boolean } = {}) {}

  private summarize(p: Record<string, unknown>, ctx: { design?: Record<string, unknown>; views?: Record<string, unknown> }) {
    const id = typeof p.id === 'string' ? p.id : null;
    if (!id) return null;
    const sketch: Sketch[] = sketchOf(p, { design: ctx.design as { styles?: Record<string, string> }, views: ctx.views });
    const summary = {
      id,
      title: pageTitle(p.title, id),
      path: typeof p.path === 'string' ? p.path : undefined,
      surface: typeof p.surface === 'string' ? p.surface : undefined,
      roles: typeof p.roles === 'string' ? p.roles : undefined,
      kind: Array.isArray(p.view) ? ('view' as const) : ('blocks' as const),
      sketch,
    };
    return { summary, h: hash(this.opts.exact ? [summary, p] : summary) };
  }

  private announce(p: Record<string, unknown>, ctx: { design?: Record<string, unknown>; views?: Record<string, unknown> }) {
    const s = this.summarize(p, ctx);
    if (!s || this.pages.get(s.summary.id) === s.h) return;
    this.pages.set(s.summary.id, s.h);
    emit({ type: 'build.page', op: 'put', ...s.summary });
  }

  private announceDesign(design: Record<string, unknown> | undefined, theme?: { font?: string }) {
    if (!design) return;
    const tokens = designTokens(this.root, design as DesignBlock, theme);
    const h = hash(tokens);
    if (h === this.design) return;
    this.design = h;
    emit({ type: 'build.design', design: tokens });
  }

  /**
   * Takes the manifest on disk as already announced, without a word: a change to a running app then
   * reports only the pages (and the look) it really touches.
   */
  prime(file: string) {
    let m: any;
    try { m = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
    const fe = m?.frontend;
    if (!fe) return;
    this.ctx = { design: fe.design, views: fe.views };
    if (fe.design) this.design = hash(designTokens(this.root, fe.design, fe.theme));
    for (const p of fe.pages ?? []) {
      const s = this.summarize(p, this.ctx);
      if (s) this.pages.set(s.summary.id, s.h);
    }
  }

  private activity(text: string) {
    if (text === this.lastActivity && Date.now() - this.lastActivityAt < 20_000) return;
    this.lastActivity = text;
    this.lastActivityAt = Date.now();
    emit({ type: 'activity', text });
  }

  /** A manifest Write still streaming: the pages finished so far, and what is being written now. */
  fromStream(content: string) {
    const s = scanManifest(content);
    if (s.design) this.ctx.design = s.design;
    if (s.views) this.ctx.views = s.views;
    // a change waits for the file on disk (fromDisk) to say what changed: a half-written page is no answer
    if (!this.opts.exact) {
      this.announceDesign(s.design);
      for (const p of s.pages) this.announce(p, s);
    }
    if (s.inDesign) this.activity(this.opts.exact ? 'Changing the colours and type' : 'Choosing colours and type');
    else if (s.open?.id) this.activity(`${this.opts.exact ? 'Changing' : 'Designing'} the ${pageTitle(s.open.title, s.open.id)} page`);
  }

  /** An Edit still streaming: the pages it adds or changes, as each one is complete. */
  fromFragment(text: string) {
    const f = scanFragment(text);
    if (!this.opts.exact) for (const p of f.pages) this.announce(p, this.ctx);
    if (f.open?.id) this.activity(`${this.opts.exact ? 'Changing' : 'Designing'} the ${pageTitle(f.open.title, f.open.id)} page`);
    // an Edit that writes the look (a build writes it first): it shows once the file is saved
    else if (!f.pages.length && /"(?:design|colors|typography)"\s*:/.test(text)) this.activity(this.opts.exact ? 'Changing the colours and type' : 'Choosing colours and type');
  }

  /** True once the design block has been seen (the opening minutes are planning, before it). */
  get hasDesign() {
    return !!this.design;
  }

  /** How many pages have been announced. */
  get pageCount() {
    return this.pages.size;
  }

  /** The manifest on disk after a Write or Edit: new and changed pages, removed pages, the design. */
  fromDisk(file: string) {
    let m: any;
    try { m = JSON.parse(readFileSync(file, 'utf8')); } catch { return; }
    const fe = m?.frontend;
    if (!fe) return;
    this.ctx = { design: fe.design, views: fe.views };
    this.announceDesign(fe.design, fe.theme);
    const ids = new Set<string>();
    for (const p of fe.pages ?? []) {
      if (typeof p?.id === 'string') ids.add(p.id);
      this.announce(p, { design: fe.design, views: fe.views });
    }
    for (const id of [...this.pages.keys()]) {
      if (ids.has(id)) continue;
      this.pages.delete(id);
      emit({ type: 'build.page', op: 'remove', id });
    }
  }

  say(text: string) {
    this.activity(text);
  }
}
