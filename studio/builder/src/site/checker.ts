/**
 * One file an agent wrote, checked in milliseconds before it is written: where it may live, that it parses, what it
 * imports (only what a site has, with names that exist), what it may never do, and the server/client rules Next.js
 * only reports at build time. What has one right answer is repaired here and the agent told; the rest goes back to
 * the agent as sentences it can act on.
 *
 *   bun studio/builder/src/site/checker.ts --self-test
 */
import type { Style } from 'studio-shared';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { KIT_DIR } from './common.ts';

declare const Bun: { Transpiler: new (o: { loader: 'ts' | 'tsx' }) => { transformSync(code: string): string } };

/** A rule of this site's design family: code it may not contain, or (`must`) has to contain. */
export type DesignRule = { re: RegExp; why: string; files?: RegExp; must?: boolean };
export type CheckCtx = {
  kitNames: Set<string>; lucideNames: Set<string>; assetKeys: Set<string>; design?: DesignRule[];
  /** The kit's heavy parts the site uses (brief.experience): each one's pieces exist only on a site that uses it. */
  styles?: Style[];
  /** A cinematic site's clips, by key (`video:<key>`). */
  videoKeys?: Set<string>;
  /** A WebGL (or 3D parallax) site's 3D models, by key (`model:<key>`). */
  modelKeys?: Set<string>;
  /** A 3D parallax site's prepared photos, by key (`scene:<key>`). */
  sceneKeys?: Set<string>;
  /** The ids the plan gives the page a route file is, in order, asked each time (a change adds pages); undefined for a file that is no plan page's route. */
  sectionIds?: (rel: string) => string[] | undefined;
};

/** Each style's own kit pieces: on a site without that style they don't exist, as before. */
export const STYLE_KIT: Record<Style, string[]> = {
  cinematic: [
    'BackgroundVideo', 'VideoBand', 'ParallaxLayers', 'ScrollVideo', 'SiteVideos', 'SiteVideo',
    'Film', 'TitleKnockout', 'VideoPortal', 'FilmActs', 'FilmAct', 'VideoMosaic', 'SplitReel', 'SplitSide', 'ReelGallery', 'ReelItem', 'Showreel', 'VideoWords', 'CreditsRoll', 'Credit',
  ],
  depth: [
    'DepthScene', 'DepthDolly', 'TiltReveal', 'CardStack3D', 'Carousel3D', 'Type3D', 'DepthFloor',
    'Landscape', 'LandscapeKind', 'PartsBreakdown', 'BreakdownPart', 'BreakdownItem', 'ScrollTurn', 'PhotoDepth', 'SubjectTitle', 'ZoomThrough', 'ShutterReveal', 'PhotoShatter', 'DepthTrack', 'InfiniteZoom', 'SplitScroll', 'Atmosphere', 'AtmosphereKind',
    'Scenery', 'SitePictures', 'SitePicture', 'SiteModelPart',
  ],
  webgl: [
    'Scene3D', 'Model3D', 'SceneSection', 'SiteModels', 'SiteModel', 'Scene3DPreset', 'SiteModelLook', 'SiteModelHotspot',
    'ProductViewer', 'ProductHero', 'ProductLineup', 'LineupItem', 'Configurator3D', 'ConfigPart', 'ConfigColor', 'ModelTour', 'ExplodedView', 'Compare3D', 'CompareItem', 'MaterialStudy', 'MaterialSample',
  ],
};
export const CINEMATIC_KIT = STYLE_KIT.cinematic;
/** What a check needs to know of the site's style: given by checkOptions in style.ts. */
export type CheckOptions = { styles?: Style[]; videoKeys?: string[]; modelKeys?: string[]; sceneKeys?: string[] };
export type CheckResult = { ok: boolean; reasons: string[]; fixed: string[]; code: string };

const MAX_BYTES = 80_000;

/** The kit's public names, from the explicit export lines of src/kit/index.ts. */
export function kitExports(): Set<string> {
  const src = readFileSync(path.join(KIT_DIR, 'src', 'kit', 'index.ts'), 'utf8');
  const names = new Set<string>();
  for (const m of src.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}\s+from/g)) for (const n of m[1].split(',')) names.add(n.trim().split(/\s+as\s+/).pop()!.trim());
  names.delete('');
  return names;
}

/** `opts.styles`: the site's styles, which are what make their pieces available (and only theirs). */
export async function loadCheckContext(assetKeys: string[], opts: CheckOptions = {}): Promise<CheckCtx> {
  const lucide = await import(path.join(KIT_DIR, 'node_modules', 'lucide-react'));
  const kitNames = kitExports();
  const styles = opts.styles ?? [];
  // a name two styles share (none today) stays when either is chosen
  const kept = new Set(styles.flatMap((s) => STYLE_KIT[s]));
  for (const [s, names] of Object.entries(STYLE_KIT) as [Style, string[]][]) if (!styles.includes(s)) for (const n of names) if (!kept.has(n)) kitNames.delete(n);
  return {
    kitNames, lucideNames: new Set(Object.keys(lucide)), assetKeys: new Set(assetKeys), styles,
    ...(styles.includes('cinematic') ? { videoKeys: new Set(opts.videoKeys ?? []) } : {}),
    ...(styles.includes('webgl') || styles.includes('depth') ? { modelKeys: new Set(opts.modelKeys ?? []) } : {}),
    ...(styles.includes('depth') ? { sceneKeys: new Set(opts.sceneKeys ?? []) } : {}),
  };
}

/** Where an agent may write. Everything else in a site belongs to the kit or to Studio. */
const WRITABLE = [
  /^src\/app\/\(pages\)\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)*page\.tsx$/,
  /^src\/sections\/[a-zA-Z0-9-]+\/[a-zA-Z0-9-]+\.tsx?$/,
  /^src\/components\/[a-zA-Z0-9-]+\.tsx?$/,
  /^src\/site\/chrome\/[a-z-]+\.tsx$/,
];

export function pathProblem(rel: string): string | null {
  if (rel.includes('..') || path.isAbsolute(rel)) return `"${rel}" isn't a path inside the site`;
  if (rel === 'src/components/studio-bridge.tsx' || rel === 'src/components/studio-point.ts') return 'That file belongs to the kit.';
  if (!WRITABLE.some((r) => r.test(rel))) return `You can't write "${rel}". Pages are src/app/(pages)/<route>/page.tsx, sections src/sections/<page>/<name>.tsx, shared pieces src/components/<name>.tsx, the header and footer src/site/chrome/*.tsx. The kit, styles and config are off limits.`;
  return null;
}

const ALLOWED = new Set(['react', 'next', 'next/link', 'next/image', 'next/navigation', 'motion/react', 'lucide-react', '@/kit', '@/site/config', '@/site/credits', 'clsx']);
const ALLOWED_PREFIX = ['@/sections/', '@/components/', '@/site/chrome/'];
const CLIENT_HOOK = /\buse(?:State|Effect|LayoutEffect|Ref|Memo|Callback|Reducer|Context|Transition|DeferredValue|Id|Scroll|Transform|InView|MotionValue|MotionValueEvent|MotionTemplate|Spring|Animation|Animate|AnimationFrame|Velocity|ReducedMotion|Pathname|Router|SearchParams|Params)\s*[(<]/;
const HANDLER = /\bon(?:Click|Change|Submit|Input|Focus|Blur|Key(?:Down|Up|Press)|Mouse(?:Enter|Leave|Move|Down|Up|Over|Out)|Pointer(?:Enter|Leave|Move|Down|Up)|Touch(?:Start|Move|End)|Wheel|Scroll|Load|Error|Drag\w*)=\{/;
const USE_CLIENT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*['"]use client['"]/;
const SERVER_ONLY = new Set(['Chart', 'ChartBlock']);
const BANS: [RegExp, string][] = [
  [/dangerouslySetInnerHTML/, 'dangerouslySetInnerHTML is off limits'],
  [/lorem ipsum/i, 'no placeholder text: use the plan\'s words'],
];
const PALETTE = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline|decoration|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;
const RAW_COLOUR_CLASS = /\b(?:bg|text|border|from|to|via|ring|fill|stroke)-\[#[0-9a-fA-F]{3,8}\]/;

/** A section's wrapper in a route: data-section="id", in any of the ways JSX writes a string. */
const wrapsSection = (code: string, id: string) => new RegExp(`data-section\\s*=\\s*\\{?\\s*["'\`]${id}["'\`]`).test(code);
/** Names code may never reach, wherever they appear as code. Words in strings and JSX text are the site's own. */
const FORBIDDEN: Record<string, string> = {
  eval: 'eval is off limits', Function: 'new Function is off limits', require: 'require is off limits',
  process: "process.env is off limits: a site's settings live in @/site/config", global: 'global is off limits', globalThis: 'globalThis is off limits', Bun: 'Bun is off limits', Reflect: 'Reflect is off limits', WebAssembly: 'WebAssembly is off limits',
  fetch: 'no network calls: forms go through <SiteForm>, and the content is in the code', XMLHttpRequest: 'no network calls', WebSocket: 'no network calls', EventSource: 'no network calls', RTCPeerConnection: 'no network calls', Worker: 'no workers', SharedWorker: 'no workers',
  localStorage: 'no stored data', sessionStorage: 'no stored data', indexedDB: 'no stored data', navigator: 'navigator is off limits', location: 'use next/link or next/navigation to move between pages',
};
const FORBIDDEN_MEMBER: Record<string, string> = { cookie: 'no cookies', sendBeacon: 'no network calls', location: FORBIDDEN.location, localStorage: FORBIDDEN.localStorage, sessionStorage: FORBIDDEN.localStorage, navigator: FORBIDDEN.navigator, fetch: FORBIDDEN.fetch, eval: FORBIDDEN.eval };
const FORBIDDEN_TAG: Record<string, string> = {
  script: 'no <script> tags', img: 'use <Photo> or <ImageReveal> from @/kit instead of <img>', iframe: 'use <MapEmbed> from @/kit instead of <iframe>',
  form: 'forms go through <SiteForm> from @/kit', input: 'forms go through <SiteForm> from @/kit', select: 'forms go through <SiteForm> from @/kit', textarea: 'forms go through <SiteForm> from @/kit',
  object: 'no embedded objects', embed: 'no embedded objects', base: 'no <base>', meta: 'metadata goes in the page\'s export', link: 'use next/link', style: 'style with the kit\'s tokens',
};

type TS = typeof import('typescript');
let tsLib: TS | null = null;
const ts = () => (tsLib ??= createRequire(path.join(KIT_DIR, 'package.json'))('typescript') as TS);

/** Walks the code itself, so a word in a string or in the page's text is never mistaken for it. */
function codeProblems(code: string, rel: string, cinematic = false): string[] {
  const t = ts();
  const out: string[] = [];
  const file = t.createSourceFile(rel, code, t.ScriptTarget.Latest, true, rel.endsWith('.ts') ? t.ScriptKind.TS : t.ScriptKind.TSX);
  const walk = (n: import('typescript').Node) => {
    if (t.isCallExpression(n) && n.expression.kind === t.SyntaxKind.ImportKeyword) out.push('dynamic import() is off limits');
    if (t.isMetaProperty(n)) out.push('import.meta is off limits');
    if (t.isIdentifier(n) && Object.prototype.hasOwnProperty.call(FORBIDDEN, n.text)) {
      // `{ location: x }`, `obj.location`, `const location = …` only name something; the value side is still walked
      if ((n.parent as { name?: unknown }).name !== n) out.push(FORBIDDEN[n.text]);
    }
    if (t.isPropertyAccessExpression(n) && Object.prototype.hasOwnProperty.call(FORBIDDEN_MEMBER, n.name.text)) out.push(FORBIDDEN_MEMBER[n.name.text]);
    if (t.isElementAccessExpression(n) && t.isIdentifier(n.expression) && ['window', 'document', 'self'].includes(n.expression.text)) out.push(`computed access on ${n.expression.text} is off limits`);
    if ((t.isJsxOpeningElement(n) || t.isJsxSelfClosingElement(n)) && t.isIdentifier(n.tagName) && Object.prototype.hasOwnProperty.call(FORBIDDEN_TAG, n.tagName.text)) out.push(FORBIDDEN_TAG[n.tagName.text]);
    if (cinematic && (t.isJsxOpeningElement(n) || t.isJsxSelfClosingElement(n)) && t.isIdentifier(n.tagName) && n.tagName.text === 'video') out.push('use <BackgroundVideo>, <VideoBand> or <ScrollVideo> from @/kit instead of <video>');
    if (cinematic && (t.isJsxOpeningElement(n) || t.isJsxSelfClosingElement(n)) && t.isIdentifier(n.tagName) && n.tagName.text === 'canvas') out.push('a clip is drawn by the kit\'s pieces (VideoMosaic, ScrollVideo …), never on a canvas of your own');
    if ((t.isStringLiteral(n) || t.isNoSubstitutionTemplateLiteral(n)) && /^\s*javascript:/i.test(n.text)) out.push('javascript: links are off limits');
    t.forEachChild(n, walk);
  };
  walk(file);
  return out;
}

function needsClient(code: string, imports: string[]) {
  return CLIENT_HOOK.test(code) || HANDLER.test(code) || imports.includes('motion/react');
}

function namedImports(code: string, from: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`import\\s+(?:type\\s+)?(?:[\\w$]+\\s*,\\s*)?\\{([^}]*)\\}\\s*from\\s*['"]${from.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&')}['"]`, 'g');
  for (const m of code.matchAll(re)) for (const n of m[1].split(',')) { const name = n.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim(); if (name) out.push(name); }
  return out;
}

/** The repairs with one right answer. */
export function autofix(rel: string, source: string): { code: string; fixed: string[] } {
  let code = source;
  const fixed: string[] = [];
  const swap = (re: RegExp, to: string, say: string) => { if (re.test(code)) { code = code.replace(re, to); fixed.push(say); } };
  swap(/from\s+['"]framer-motion['"]/g, "from 'motion/react'", 'imported motion from "motion/react", not framer-motion');
  swap(/from\s+['"]motion['"]/g, "from 'motion/react'", 'imported motion from "motion/react"');
  swap(/from\s+['"]@\/kit\/[\w/-]+['"]/g, "from '@/kit'", 'imported from "@/kit" (the only public path)');
  swap(/https:\/\/images\.unsplash\.com\/photo-([A-Za-z0-9-]+)(?:\?[^'"`\s)]*)?/g, 'unsplash:$1', 'wrote the Unsplash picture as unsplash:<id>');
  const isPage = rel.endsWith('/page.tsx');
  if (!isPage && !USE_CLIENT.test(code) && needsClient(code, importsOf(code))) {
    code = `'use client';\n\n${code}`;
    fixed.push("added 'use client' (the file uses hooks, handlers or motion)");
  }
  return { code, fixed };
}

function importsOf(code: string): string[] {
  return [...code.matchAll(/(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

export function checkFile(rel: string, source: string, ctx: CheckCtx): CheckResult {
  const reasons: string[] = [];
  const where = pathProblem(rel);
  if (where) return { ok: false, reasons: [where], fixed: [], code: source };
  if (Buffer.byteLength(source) > MAX_BYTES) return { ok: false, reasons: [`The file is over ${MAX_BYTES / 1000} KB: split it into smaller sections.`], fixed: [], code: source };
  const { code, fixed } = autofix(rel, source);

  try {
    new Bun.Transpiler({ loader: rel.endsWith('.ts') ? 'ts' : 'tsx' }).transformSync(code);
  } catch (e) {
    const m = (e as { errors?: { message?: string; position?: { line?: number } }[] }).errors?.[0];
    return { ok: false, reasons: [`It doesn't parse: ${m?.message ?? (e as Error).message}${m?.position?.line ? ` (line ${m.position.line})` : ''}`], fixed, code };
  }

  const imports = importsOf(code);
  for (const i of imports) {
    if (i.startsWith('./') || i.startsWith('../')) {
      if (rel.startsWith('src/sections/') || rel.startsWith('src/components/')) {
        const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), i));
        if (!resolved.startsWith('src/sections/') && !resolved.startsWith('src/components/')) reasons.push(`"${i}" reaches outside the sections: import from @/kit or @/site/config`);
      } else reasons.push(`Use the @/ path instead of "${i}"`);
    } else if (!ALLOWED.has(i) && !ALLOWED_PREFIX.some((p) => i.startsWith(p))) {
      reasons.push(`"${i}" isn't available in a site. You have: @/kit, @/site/config, motion/react, lucide-react, next/link, next/image, next/navigation, react, @/sections/*, @/components/*`);
    }
  }
  for (const n of namedImports(code, '@/kit')) if (!ctx.kitNames.has(n)) reasons.push(`The kit has no "${n}". It has: ${[...ctx.kitNames].sort().join(', ')}`);
  for (const n of namedImports(code, 'lucide-react')) if (!ctx.lucideNames.has(n)) reasons.push(`lucide-react has no icon "${n}"`);

  // comments may mention anything
  const live = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  for (const [re, why] of BANS) if (re.test(live)) reasons.push(why);
  // a weekday beside a date must be that date's weekday (QA 2026-11-29: a gallery's talks on "Thursday 11 Dec" — a Friday)
  for (const w of weekdayMismatches(live)) reasons.push(w);
  // a table wider than a phone (min-w-[640px]) with nothing scrolling it pushes the whole page sideways (QA 2026-11-29)
  if (/<table\b[^>]*min-w-\[/.test(live) && !/overflow-x-(auto|scroll)/.test(live)) reasons.push('A table with a min-w-[…] is wider than a phone: put it in <div className="overflow-x-auto"> so it scrolls on its own, not the page');
  const styles = ctx.styles ?? [];
  reasons.push(...codeProblems(code, rel, styles.includes('cinematic')));
  const pal = PALETTE.exec(live);
  if (pal) reasons.push(`"${pal[0]}" is a stock colour: use the site's tokens (bg-canvas, bg-surface, text-ink, text-muted, border-rule, bg-accent, text-accent-ink)`);
  const raw = RAW_COLOUR_CLASS.exec(live);
  if (raw) reasons.push(`"${raw[0]}" hard-codes a colour: use the site's tokens, so the look can change`);
  for (const r of ctx.design ?? []) if ((!r.files || r.files.test(rel)) && r.re.test(live) !== !!r.must) reasons.push(r.why);

  for (const m of live.matchAll(/asset:([a-z][a-z0-9-]*)/g)) if (!ctx.assetKeys.has(m[1])) reasons.push(`There is no upload "${m[1]}". The uploads are: ${[...ctx.assetKeys].join(', ') || 'none'}`);
  if (ctx.videoKeys) for (const m of live.matchAll(/['"`]video:([a-z][a-z0-9-]*)/g)) if (!ctx.videoKeys.has(m[1])) reasons.push(`There is no clip "video:${m[1]}". The clips are: ${[...ctx.videoKeys].map((k) => `video:${k}`).join(', ') || 'none'}`);
  if (ctx.modelKeys) for (const m of live.matchAll(/['"`]model:([a-z][a-z0-9-]*)/g)) if (!ctx.modelKeys.has(m[1])) reasons.push(`There is no 3D model "model:${m[1]}". The models are: ${[...ctx.modelKeys].map((k) => `model:${k}`).join(', ') || 'none'}`);
  if (ctx.sceneKeys) for (const m of live.matchAll(/['"`]scene:([a-z][a-z0-9-]*)/g)) if (!ctx.sceneKeys.has(m[1])) reasons.push(`There is no prepared photo "scene:${m[1]}". The prepared photos are: ${[...ctx.sceneKeys].map((k) => `scene:${k}`).join(', ') || 'none'}`);
  // a model on a parallax site is pictures of it: it is never drawn live there, unless the site is 3D WebGL too
  if (styles.includes('depth') && !styles.includes('webgl') && /<(?:Model3D|ProductViewer|ProductHero)\b/.test(live)) reasons.push('A 3D parallax site has no live 3D: show a model through PartsBreakdown or ScrollTurn');
  // the pieces that set their own (cinema) tone already make their words light: the canvas colour there is the dark one
  if (styles.length && /<(?:VideoBand|ParallaxLayers|ScrollVideo|DepthScene|DepthDolly|SceneSection|SubjectTitle|ZoomThrough|InfiniteZoom|Showreel|TitleKnockout|VideoPortal|FilmActs|VideoWords|CreditsRoll)\b/.test(live) && /\btext-canvas\b/.test(live)) reasons.push('On the cinema-tone pieces (VideoBand, Showreel, TitleKnockout, VideoPortal, FilmActs, ScrollVideo, VideoWords, CreditsRoll, ParallaxLayers, DepthScene, DepthDolly, SubjectTitle, ZoomThrough, InfiniteZoom, SceneSection) the words are already light: use text-ink and text-muted, or no colour class, never text-canvas');
  // three.js is only ever reached through the kit's sealed pieces
  if (/from\s+['"](?:three|@react-three\/[\w-]+)(?:\/[^'"]*)?['"]/.test(code)) reasons.push('three.js is drawn by the kit: use its pieces from @/kit (Scene3D, ProductViewer, ProductLineup …)');
  if (/\.html?['"]/.test(live) && /href=/.test(live)) reasons.push('Links go to the site\'s routes, not .html files');

  const client = USE_CLIENT.test(code);
  // a chart's layout code and font metrics are megabytes that must stay on the server, where it draws the picture
  if (client) for (const n of namedImports(code, '@/kit')) if (SERVER_ONLY.has(n)) reasons.push(`<${n}> is drawn on the server, and this file has 'use client': put it in a server component and pass it in as children.`);
  if (rel.endsWith('/page.tsx')) {
    if (client) reasons.push("A page.tsx can't be a client component (it exports metadata). Move what needs 'use client' into a section.");
    else if (needsClient(code, imports)) reasons.push("This page uses hooks, handlers or motion directly. Move that into a section with 'use client'; a page only composes sections.");
    if (!/export\s+const\s+metadata\b|export\s+(?:async\s+)?function\s+generateMetadata\b/.test(code)) reasons.push('A page exports its metadata: export const metadata = { title, description } from the plan\'s seo.');
    if (!/export\s+default\b/.test(code)) reasons.push('A page needs a default export.');
    const lost = (ctx.sectionIds?.(rel) ?? []).filter((id) => !wrapsSection(live, id));
    if (lost.length) reasons.push(`This page no longer renders the plan's section${lost.length > 1 ? 's' : ''} ${lost.map((id) => `"${id}"`).join(', ')}. Every section of the plan stays in its page's route, wrapped as <div data-section="${lost[0]}" className="contents"><Component /></div>, so a note on the site can find it. Put ${lost.length > 1 ? 'them' : 'it'} back; to hide a section, keep its wrapper and make the section render nothing.`);
  } else if (client && /export\s+const\s+metadata\b/.test(code)) {
    reasons.push("A client component can't export metadata.");
  }
  if (!/\bexport\b/.test(code)) reasons.push('The file exports nothing.');
  return { ok: !reasons.length, reasons: [...new Set(reasons)], fixed, code };
}

/**
 * The kit pieces a section's plan builds it with (its `kit`) that its file doesn't import from `@/kit` and use. The section writer is
 * sent back once with these (build-run.ts); a second time the file stands as it is.
 */
export function missingKit(code: string, names: readonly string[]): string[] {
  const imported = new Set(namedImports(code, '@/kit'));
  // used means named outside its import, in code: comments and the import lines don't count
  const live = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1').replace(/(?:^|\n)\s*import\s[^;]*?from\s*['"][^'"]+['"];?/g, '\n');
  return names.filter((n) => !imported.has(n) || !new RegExp(`\\b${n}\\b`).test(live));
}

/** The kit's ready-made sections: they lay out their own heading and items (src/kit/blocks/Frame.tsx). */
const READY_MADE = ['ChartBlock', 'CompareTable', 'ContactBlock', 'CtaBand', 'DataTable', 'FaqList', 'FeatureList', 'GalleryGrid', 'LogoWall', 'MapBlock', 'PriceTable', 'StatsBand', 'TeamGrid', 'Testimonials', 'Timeline'];
/** Grid layout in a class string: columns and where a thing is placed in them. */
const GRID_LAYOUT = /(?:^|[\s'"`:])(?:[a-z0-9]+:)*(?:grid-cols-(?:[2-9]|1[0-2]|\[)|col-(?:start|end|span)-|row-(?:start|end|span)-|grid-rows-)/;

/**
 * A ready-made section given grid layout through its `classes`: its heading and its items are inside wrappers of its own, so a grid on `inner`
 * puts each wrapper in one narrow column and a column class on `heading` or `title` places nothing (fairmeadow and ashworth, 2026-11-27: testimonials and
 * headings one word wide). Its classes carry type, colour and spacing; its layout is its `head`, `width` and `variant`.
 */
export function blockLayoutProblems(code: string): string[] {
  const out: string[] = [];
  for (const name of READY_MADE) {
    const re = new RegExp(`<${name}\\b[\\s\\S]*?classes=\\{\\{([\\s\\S]*?)\\}\\}`, 'g');
    for (const m of code.matchAll(re)) {
      const bad = [...new Set((m[1].match(/[\w:\-[\]]*(?:grid-cols-(?:[2-9]|1[0-2]|\[)|col-(?:start|end|span)-|row-(?:start|end|span)-|grid-rows-)[\w\-[\]]*/g) ?? []))];
      if (bad.length && GRID_LAYOUT.test(m[1])) out.push(`<${name}> is a ready-made section that lays out its own heading and items, so grid classes in its \`classes\` (${bad.slice(0, 4).join(', ')}) squeeze them into one narrow column: take them out. Its classes carry type, colour and spacing only; for the heading beside the items use head="side", for a narrower band width="narrow", and its variant for how the items sit.`);
    }
  }
  return out;
}

/* ---------- self-test ---------- */

function selfTest() {
  const ctx: CheckCtx = { kitNames: new Set(['Reveal', 'Photo', 'Chart']), lucideNames: new Set(['ArrowRight']), assetKeys: new Set(['logo']) };
  const sec = 'src/sections/home/hero.tsx';
  const page = 'src/app/(pages)/page.tsx';
  const good = "import { Reveal } from '@/kit';\nexport function Hero() { return <Reveal><h1 className=\"text-display text-ink\">Hi</h1></Reveal>; }\n";
  const cases: [string, string, string, 'ok' | 'bad' | 'fixed', string?][] = [
    ['a section with kit imports', sec, good, 'ok'],
    ['a page with metadata', page, "import { Hero } from '@/sections/home/hero';\nexport const metadata = { title: 'x' };\nexport default function Page() { return <Hero />; }\n", 'ok'],
    ['a nested route', 'src/app/(pages)/our-work/page.tsx', "export const metadata = { title: 'x' };\nexport default function P() { return <div />; }\n", 'ok'],
    ['the header', 'src/site/chrome/header.tsx', "import { site } from '@/site/config';\nexport function Header() { return <header>{site.name}</header>; }\n", 'ok'],
    ['writes the kit', 'src/kit/Reveal.tsx', good, 'bad', "can't write"],
    ['writes config', 'src/site/config.ts', good, 'bad', "can't write"],
    ['escapes', '../../etc/passwd.tsx', good, 'bad', "isn't a path"],
    ['syntax error', sec, 'export function Hero() { return <div>; }', 'bad', "doesn't parse"],
    ['unknown package', sec, "import x from 'gsap';\nexport const a = x;\n", 'bad', "isn't available"],
    ['unknown kit name', sec, "import { Sparkle } from '@/kit';\nexport const a = Sparkle;\n", 'bad', 'no "Sparkle"'],
    ['unknown icon', sec, "import { Nope } from 'lucide-react';\nexport const a = Nope;\n", 'bad', 'no icon'],
    ['server secrets', sec, "import { formRoutes } from '@/site/form-routes';\nexport const a = formRoutes;\n", 'bad', "isn't available"],
    ['node module', sec, "import fs from 'node:fs';\nexport const a = fs;\n", 'bad', "isn't available"],
    ['img', sec, 'export const A = () => <img src="/x.png" alt="" />;\n', 'bad', '<Photo>'],
    ['html injection', sec, 'export const A = () => <div dangerouslySetInnerHTML={{ __html: "x" }} />;\n', 'bad', 'dangerouslySetInnerHTML'],
    ['process.env', sec, 'export const a = process.env.X;\n', 'bad', 'process.env'],
    ['fetch', sec, "export const a = () => fetch('/x');\n", 'bad', 'network'],
    ['stock colour', sec, 'export const A = () => <div className="bg-blue-500" />;\n', 'bad', 'stock colour'],
    ['raw colour', sec, 'export const A = () => <div className="bg-[#fff000]" />;\n', 'bad', 'hard-codes'],
    ['unknown upload', sec, 'export const a = "asset:photo9";\n', 'bad', 'no upload'],
    ['known upload', sec, 'export const a = "asset:logo";\n', 'ok'],
    ['page as client', page, "'use client';\nexport const metadata = {};\nexport default function P() { return null; }\n", 'bad', "can't be a client"],
    ['page with hooks', page, "import { useState } from 'react';\nexport const metadata = {};\nexport default function P() { useState(0); return null; }\n", 'bad', 'Move that into a section'],
    ['page without metadata', page, 'export default function P() { return null; }\n', 'bad', 'metadata'],
    ['hook without directive', sec, "import { useState } from 'react';\nexport function A() { const [x] = useState(0); return <div>{x}</div>; }\n", 'fixed', "'use client'"],
    ['handler without directive', sec, 'export function A() { return <button onClick={() => 1}>x</button>; }\n', 'fixed', "'use client'"],
    ['framer-motion', sec, "import { motion } from 'framer-motion';\nexport const A = () => <motion.div />;\n", 'fixed', 'motion/react'],
    ['deep kit import', sec, "import { Reveal } from '@/kit/Reveal';\nexport const A = () => <Reveal>x</Reveal>;\n", 'fixed', '"@/kit"'],
    ['unsplash url', sec, 'export const a = "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=800";\n', 'fixed', 'unsplash:'],
    ['words about a process, in the text', sec, 'export const A = () => <p className="text-ink">Our process: we fetch( the beans; location and cookie policy.</p>;\n', 'ok'],
    ['a string with those words', sec, 'export const a = "process.env fetch(x) <img src> <script>";\n', 'ok'],
    ['dynamic import', sec, "export const a = () => import('node:fs');\n", 'bad', 'dynamic import'],
    ['require', sec, "export const a = require('fs');\n", 'bad', 'require'],
    ['global object', sec, 'export const a = globalThis;\n', 'bad', 'globalThis'],
    ['websocket', sec, "export const a = () => new WebSocket('ws://x');\n", 'bad', 'network'],
    ['window.fetch', sec, "export const a = () => window.fetch('/x');\n", 'bad', 'network'],
    ['computed window', sec, "export const a = () => window['fe' + 'tch'];\n", 'bad', 'computed access'],
    ['a raw form', sec, 'export const A = () => <form action="https://x.example"><input name="p" /></form>;\n', 'bad', 'SiteForm'],
    ['javascript link', sec, 'export const A = () => <a href="javascript:alert(1)">x</a>;\n', 'bad', 'javascript:'],
    ['cookie', sec, 'export const a = () => document.cookie;\n', 'bad', 'cookies'],
    ['comment mentions', sec, '// never fetch( or process.env here\nexport const a = 1;\n', 'ok'],
    ['a chart in a client file', sec, "'use client';\nimport { Chart } from '@/kit';\nexport const A = () => <Chart type=\"bars\" />;\n", 'bad', 'drawn on the server'],
  ];
  const designed: CheckCtx = { ...ctx, design: [
    { re: /\bborder-(?:t|b|rule)\b/, why: 'This family has no hairlines.' },
    { re: /text-display/, why: 'This family\'s footer is tidy.', files: /chrome\/footer/ },
    { re: /text-center/, why: 'This family is centred.', files: /^src\/sections\//, must: true },
  ] };
  const ruled = 'export const A = () => <div className="text-center border-t border-rule" />;\n';
  const designCases: [string, string, string, boolean, string?][] = [
    ['a refused device', sec, ruled, false, 'no hairlines'],
    ['a rule for one file only', 'src/site/chrome/header.tsx', 'export const Header = () => <div className="text-display" />;\n', true],
    ['the same rule on its file', 'src/site/chrome/footer.tsx', 'export const Footer = () => <div className="text-display" />;\n', false, 'tidy'],
    ['something a section must have', sec, 'export const A = () => <div />;\n', false, 'centred'],
    ['a section that has it', sec, 'export const A = () => <div className="text-center" />;\n', true],
  ];
  let failed = 0;
  for (const [name, rel, code, want, needle] of designCases) {
    const r = checkFile(rel, code, designed);
    if (r.ok !== want || (needle && !r.reasons.join(' ').includes(needle))) { failed++; console.log(`FAIL ${name}: ok=${r.ok} ${r.reasons.join(' | ')}`); }
  }
  for (const [name, rel, code, want, needle] of cases) {
    const r = checkFile(rel, code, ctx);
    const text = [...r.reasons, ...r.fixed].join(' | ');
    const pass = (want === 'bad' ? !r.ok : r.ok) && (want !== 'fixed' || r.fixed.length > 0) && (!needle || text.includes(needle));
    if (!pass) { failed++; console.log(`FAIL ${name}: ok=${r.ok} ${text}`); }
  }
  // a cinematic site: its pieces and its clips, and no raw <video>; any other site is exactly as it was
  const cine: CheckCtx = { ...ctx, kitNames: new Set([...ctx.kitNames, 'VideoBand']), styles: ['cinematic'], videoKeys: new Set(['hero']) };
  const cineMore: CheckCtx = { ...cine, kitNames: new Set([...cine.kitNames, 'Showreel', 'FilmActs', 'TitleKnockout']) };
  const gl: CheckCtx = { ...ctx, kitNames: new Set([...ctx.kitNames, 'Model3D', 'Scene3D', 'ProductViewer', 'ProductLineup']), styles: ['webgl'], modelKeys: new Set(['chair', 'shoe']) };
  const depth: CheckCtx = { ...ctx, kitNames: new Set([...ctx.kitNames, 'Landscape', 'SubjectTitle', 'PhotoDepth', 'PartsBreakdown']), styles: ['depth'], modelKeys: new Set(['camera']), sceneKeys: new Set(['portrait']) };
  // Premium contexts, built the way loadCheckContext builds them: the union of the site's parts' pieces and media
  const allKit = [...ctx.kitNames];
  const premium = (styles: Style[]): CheckCtx => ({
    ...ctx, styles,
    kitNames: new Set([...allKit, ...styles.flatMap((s) => STYLE_KIT[s])]),
    ...(styles.includes('cinematic') ? { videoKeys: new Set(['hero']) } : {}),
    ...(styles.includes('webgl') || styles.includes('depth') ? { modelKeys: new Set(['camera']) } : {}),
    ...(styles.includes('depth') ? { sceneKeys: new Set(['portrait']) } : {}),
  });
  const all3 = premium(['cinematic', 'depth', 'webgl']), depthGl = premium(['depth', 'webgl']), cineDepth = premium(['cinematic', 'depth']), cineGl = premium(['cinematic', 'webgl']);
  const cineCases: [string, CheckCtx, string, boolean, string?][] = [
    ['a chosen clip', cine, "import { VideoBand } from '@/kit';\nexport const A = () => <VideoBand src=\"video:hero\"><h1>Hi</h1></VideoBand>;\n", true],
    ['a clip not chosen', cine, "import { VideoBand } from '@/kit';\nexport const A = () => <VideoBand src=\"video:sea\"><h1>Hi</h1></VideoBand>;\n", false, 'no clip'],
    ['a raw video on a cinematic site', cine, 'export const A = () => <video src="/x.mp4" />;\n', false, 'BackgroundVideo'],
    ['a showreel on a chosen clip', cineMore, "import { Showreel } from '@/kit';\nexport const A = () => <Showreel src=\"video:hero\"><h1>Hi</h1></Showreel>;\n", true],
    ['acts naming a clip not chosen', cineMore, "import { FilmActs } from '@/kit';\nexport const A = () => <FilmActs acts={[{ title: 'I', media: 'video:sea' }]} />;\n", false, 'no clip'],
    ['a canvas on a cinematic site', cineMore, 'export const A = () => <canvas />;\n', false, 'never on a canvas'],
    ['dark words on a showreel', cineMore, "import { Showreel } from '@/kit';\nexport const A = () => <Showreel src=\"video:hero\"><h1 className=\"text-canvas\">Hi</h1></Showreel>;\n", false, 'never text-canvas'],
    ['a cinematic piece on another site', ctx, "import { TitleKnockout } from '@/kit';\nexport const A = () => <TitleKnockout src=\"video:hero\" word=\"Hi\" />;\n", false, 'The kit has no "TitleKnockout"'],
    ['a cinematic piece on another site', ctx, "import { VideoBand } from '@/kit';\nexport const A = () => <VideoBand src=\"video:hero\" />;\n", false, 'The kit has no "VideoBand"'],
    ['a raw video elsewhere, as before', ctx, 'export const A = () => <video src="/x.mp4" />;\n', true],
    ['a chosen model', gl, "import { Model3D } from '@/kit';\nexport const A = () => <Model3D src=\"model:chair\" />;\n", true],
    ['a model not chosen', gl, "import { Model3D } from '@/kit';\nexport const A = () => <Model3D src=\"model:sofa\" />;\n", false, 'no 3D model'],
    ['three.js imported directly', gl, "import { Mesh } from 'three';\nexport const A = () => null;\nexport const m = Mesh;\n", false, 'drawn by the kit'],
    ['a WebGL piece on another site', ctx, "import { Scene3D } from '@/kit';\nexport const A = () => <Scene3D preset=\"blob\" />;\n", false, 'The kit has no "Scene3D"'],
    ['a raw video on a WebGL site, as before', gl, 'export const A = () => <video src="/x.mp4" />;\n', true],
    ['a viewer on a chosen model', gl, "import { ProductViewer } from '@/kit';\nexport const A = () => <ProductViewer model=\"model:shoe\" look=\"Street\" />;\n", true],
    ['a lineup naming a model not chosen', gl, "import { ProductLineup } from '@/kit';\nexport const A = () => <ProductLineup items={[{ model: 'model:shoe', title: 'A' }, { model: 'model:boot', title: 'B' }]} />;\n", false, 'no 3D model'],
    ['a showroom piece on another site', ctx, "import { ProductViewer } from '@/kit';\nexport const A = () => <ProductViewer model=\"model:shoe\" />;\n", false, 'The kit has no "ProductViewer"'],
    ['dark words on the cinema tone', gl, "import { SceneSection } from '@/kit';\nexport const A = () => <SceneSection preset=\"blob\"><h2 className=\"text-canvas\">Hi</h2></SceneSection>;\n", false, 'never text-canvas'],
    // a 3D parallax site: its own pieces, its prepared photos and its taken-apart models; never live 3D
    ['a drawn world on a depth site', depth, "import { Landscape } from '@/kit';\nexport const A = () => <Landscape kind=\"mountains\"><h1>Hi</h1></Landscape>;\n", true],
    ['a prepared photo', depth, "import { SubjectTitle } from '@/kit';\nexport const A = () => <SubjectTitle scene=\"scene:portrait\" title=\"Jo\" />;\n", true],
    ['a photo not prepared', depth, "import { PhotoDepth } from '@/kit';\nexport const A = () => <PhotoDepth scene=\"scene:harbour\" />;\n", false, 'no prepared photo'],
    ['a chosen model taken apart', depth, "import { PartsBreakdown } from '@/kit';\nexport const A = () => <PartsBreakdown model=\"model:camera\" items={[{ title: 'Lens', part: 1 }]} />;\n", true],
    ['a model not chosen, taken apart', depth, "import { PartsBreakdown } from '@/kit';\nexport const A = () => <PartsBreakdown model=\"model:kettle\" items={[]} />;\n", false, 'no 3D model'],
    ['live 3D on a depth site', depth, "import { ProductViewer } from '@/kit';\nexport const A = () => <ProductViewer model=\"model:camera\" />;\n", false, 'The kit has no "ProductViewer"'],
    ['a depth piece on another site', ctx, "import { Landscape } from '@/kit';\nexport const A = () => <Landscape kind=\"sea\" />;\n", false, 'The kit has no "Landscape"'],
    ['dark words on a subject title', depth, "import { SubjectTitle } from '@/kit';\nexport const A = () => <SubjectTitle scene=\"scene:portrait\" title=\"Jo\"><p className=\"text-canvas\">Hi</p></SubjectTitle>;\n", false, 'never text-canvas'],
    // a Premium site: every part's pieces and media together, each part's own rules still in force
    ['film, depth and live 3D on one premium site', all3, "import { Showreel, PartsBreakdown, ProductViewer } from '@/kit';\nexport const A = () => <><Showreel src=\"video:hero\"><h1>Hi</h1></Showreel><PartsBreakdown model=\"model:camera\" items={[]} /><ProductViewer model=\"model:camera\" /></>;\n", true],
    ['live 3D on depth + webgl', depthGl, "import { ProductViewer } from '@/kit';\nexport const A = () => <ProductViewer model=\"model:camera\" />;\n", true],
    ['a model taken apart on depth + webgl', depthGl, "import { PartsBreakdown } from '@/kit';\nexport const A = () => <PartsBreakdown model=\"model:camera\" items={[]} />;\n", true],
    ['a clip beside a drawn world', cineDepth, "import { VideoBand, Landscape } from '@/kit';\nexport const A = () => <><VideoBand src=\"video:hero\"><h1>Hi</h1></VideoBand><Landscape kind=\"sea\" /></>;\n", true],
    ['live 3D on cinematic + depth (no WebGL)', cineDepth, "import { Model3D } from '@/kit';\nexport const A = () => <Model3D src=\"model:camera\" />;\n", false, 'no live 3D'],
    ['a WebGL piece on cinematic + depth', cineDepth, "import { ProductViewer } from '@/kit';\nexport const A = () => <ProductViewer model=\"model:camera\" />;\n", false, 'The kit has no "ProductViewer"'],
    ['a depth piece on cinematic + webgl', cineGl, "import { Landscape } from '@/kit';\nexport const A = () => <Landscape kind=\"sea\" />;\n", false, 'The kit has no "Landscape"'],
    ['a raw video on cinematic + webgl', cineGl, 'export const A = () => <video src="/x.mp4" />;\n', false, 'BackgroundVideo'],
    ['a clip not chosen on a premium site', all3, "import { VideoBand } from '@/kit';\nexport const A = () => <VideoBand src=\"video:sea\"><h1>Hi</h1></VideoBand>;\n", false, 'no clip'],
    ['a photo not prepared on a premium site', all3, "import { PhotoDepth } from '@/kit';\nexport const A = () => <PhotoDepth scene=\"scene:harbour\" />;\n", false, 'no prepared photo'],
    ['dark words on a premium film', all3, "import { Showreel } from '@/kit';\nexport const A = () => <Showreel src=\"video:hero\"><h1 className=\"text-canvas\">Hi</h1></Showreel>;\n", false, 'never text-canvas'],
  ];
  for (const [name, c, code, want, needle] of cineCases) {
    const r = checkFile(sec, code, c);
    if (r.ok !== want || (needle && !r.reasons.join(' ').includes(needle))) { failed++; console.log(`FAIL ${name}: ok=${r.ok} ${r.reasons.join(' | ')}`); }
  }
  // a section's plan names its kit pieces: imported and used, or sent back once
  const kitCases: [string, string, string[], string[]][] = [
    ['imported and used', "import { Lightbox, Section } from '@/kit';\nexport const A = () => <Section><Lightbox photos={[]} /></Section>;\n", ['Lightbox'], []],
    ['imported, never used', "import { Lightbox, Section } from '@/kit';\nexport const A = () => <Section />;\n", ['Lightbox'], ['Lightbox']],
    ['used only in a comment', "import { Section } from '@/kit';\n// a Lightbox would be nice\nexport const A = () => <Section />;\n", ['Lightbox'], ['Lightbox']],
    ['one of two missing', "import { PriceTable } from '@/kit';\nexport const A = () => <PriceTable items={[]} />;\n", ['PriceTable', 'Tabs'], ['Tabs']],
    ['named but not from the kit', "import { Tabs } from '@/components/tabs';\nexport const A = () => <Tabs />;\n", ['Tabs'], ['Tabs']],
  ];
  for (const [name, code, names, want] of kitCases) {
    const got = missingKit(code, names);
    if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL kit: ${name}: ${JSON.stringify(got)}`); }
  }
  const total = cases.length + designCases.length + cineCases.length + kitCases.length;
  console.log(failed ? `${failed} of ${total} failed` : `all ${total} passed`);
  process.exit(failed ? 1 : 0);
}

if (import.meta.main && process.argv.includes('--self-test')) selfTest();

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/**
 * "Thursday 11 Dec", "Thu, 11 December", "Thursday, December 11": the date read as its next occurrence (this year or the
 * next, the way an upcoming event is written), with an explicit year when one follows; a weekday that isn't that date's
 * is refused with the right one.
 */
export function weekdayMismatches(text: string, today = new Date()): string[] {
  const out: string[] = [];
  const day = '(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*';
  const mon = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
  const patterns = [new RegExp(`\\b${day},?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\s+${mon}\\.?(?:,?\\s+(\\d{4}))?`, 'gi'), new RegExp(`\\b${day},?\\s+${mon}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, 'gi')];
  for (const [n, re] of patterns.entries()) {
    for (const m of text.matchAll(re)) {
      const wd = DAYS.findIndex((d) => d.startsWith(m[1].toLowerCase().slice(0, 3)));
      const dd = Number(n === 0 ? m[2] : m[3]);
      const mm = MONTHS.indexOf((n === 0 ? m[3] : m[2]).toLowerCase().slice(0, 3));
      if (wd < 0 || mm < 0 || dd < 1 || dd > 31) continue;
      let year = m[4] ? Number(m[4]) : today.getUTCFullYear();
      if (!m[4] && Date.UTC(year, mm, dd) < Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()) - 86_400_000) year++;
      const d = new Date(Date.UTC(year, mm, dd));
      if (d.getUTCMonth() !== mm) continue;
      if (d.getUTCDay() !== wd) out.push(`"${m[0]}": ${dd} ${MONTHS[mm]} ${year} is a ${DAYS[d.getUTCDay()][0].toUpperCase()}${DAYS[d.getUTCDay()].slice(1)}, not a ${DAYS[wd][0].toUpperCase()}${DAYS[wd].slice(1)}: fix the day or the date`);
    }
  }
  return [...new Set(out)];
}
