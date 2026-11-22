/**
 * Open-source engines a kit element or a field type needs (MIT/Apache only, checked 2026-11-13). Each one names the
 * packages it adds to a generated app's web or API, and a generated app gets only the engines its spec uses: an app
 * with no rich text never installs a sanitiser or an editor. Packages modctl adds are recorded in the package.json
 * under `codecraft.kitPackages`, so a later generation removes only what it added itself.
 *
 * A web engine's code lives in `runtime/web/engines/<name>/` and is copied into an app only when it uses it; kit code
 * reaches it through the generated `@/app-gen/engines` registry and `<Engine name=…>` (runtime/web/engine.tsx), which
 * loads it in the browser the first time a page draws it.
 *
 *   engine     → packages                                   used by
 *   sanitize   → sanitize-html (API)                         richtext / markdown fields (cleaned when written)
 *   markdown   → marked (API)                                markdown fields (rendered when written)
 *   tiptap     → @tiptap/react, core, pm, starter-kit (web)  the `richText` element and richtext fields' control
 *   sheets     → exceljs (API)                                imports read XLSX files (CSV needs nothing)
 *   codemirror → codemirror + languages (web)                `codeEditor`, `source` fields' control
 *   pdfjs      → pdfjs-dist (web)                             `pdfViewer`, `pdf` fields shown in place
 *   qr         → uqr (web)                                    `qrCode`
 *   barcode    → jsbarcode (web)                              `barcode`, `labels`
 *   scan       → barcode-detector (web, zxing-wasm inside)    `scanner` where the browser has no BarcodeDetector
 *   colour     → react-colorful (web)                         `colorPicker`, `color` fields' control
 *   crop       → react-easy-crop (web)                        `fileInput` with `crop`
 *   emoji      → frimousse (web)                              `emojiPicker`, `reactions`
 *   layout     → @dagrejs/dagre (web)                         `tree` as an org chart
 */
import type { AppModel } from './model';

export interface Engine {
  /** packages the web app needs, name → version range */
  web?: Record<string, string>;
  /** packages the API needs */
  api?: Record<string, string>;
  /** dev-only type packages for the API */
  apiTypes?: Record<string, string>;
  licence: 'MIT' | 'Apache-2.0' | 'ISC' | 'BSD-2-Clause';
  /** what it is for, in one line */
  why: string;
}

export const ENGINES: Record<string, Engine> = {
  sanitize: { api: { 'sanitize-html': '^2.18.2' }, apiTypes: { '@types/sanitize-html': '^2.16.2' }, licence: 'MIT', why: 'rich text is cleaned on the server before it is stored' },
  markdown: { api: { marked: '^18.2.0' }, licence: 'MIT', why: 'markdown is turned into clean HTML when it is written' },
  sheets: { api: { exceljs: '^4.4.0' }, licence: 'MIT', why: 'imports read XLSX spreadsheets (P14)' },
  tiptap: {
    web: { '@tiptap/react': '^3.34.0', '@tiptap/core': '^3.34.0', '@tiptap/pm': '^3.34.0', '@tiptap/starter-kit': '^3.34.0', '@tiptap/extensions': '^3.34.0' },
    licence: 'MIT',
    why: 'the rich text editor (richText element, richtext fields)',
  },
  codemirror: {
    web: {
      codemirror: '^6.0.2',
      '@codemirror/view': '^6.43.0',
      '@codemirror/state': '^6.7.0',
      '@codemirror/language': '^6.12.0',
      '@codemirror/lang-javascript': '^6.2.4',
      '@codemirror/lang-python': '^6.2.1',
      '@codemirror/lang-sql': '^6.10.0',
      '@codemirror/lang-html': '^6.4.11',
      '@codemirror/lang-css': '^6.3.1',
      '@codemirror/lang-json': '^6.0.2',
    },
    licence: 'MIT',
    why: 'the code editor with highlighting (codeEditor element, source fields)',
  },
  pdfjs: { web: { 'pdfjs-dist': '~6.4.299' }, licence: 'Apache-2.0', why: 'PDFs drawn in the page, page by page (pdfViewer)' },
  qr: { web: { uqr: '^0.1.3' }, licence: 'MIT', why: 'QR codes drawn in the page, never by an outside service (qrCode)' },
  barcode: { web: { jsbarcode: '^3.12.1' }, licence: 'MIT', why: 'barcodes for labels and tickets (barcode, labels)' },
  scan: { web: { 'barcode-detector': '~3.2.0' }, licence: 'MIT', why: 'reading QR codes and barcodes with the camera where the browser can\'t (scanner)' },
  colour: { web: { 'react-colorful': '^5.6.1' }, licence: 'MIT', why: 'the colour picker (colorPicker, color fields)' },
  crop: { web: { 'react-easy-crop': '~6.2.4' }, licence: 'MIT', why: 'cropping a picture before it is kept (fileInput crop)' },
  emoji: { web: { frimousse: '^0.4.0', 'emojibase-data': '^16.0.3' }, licence: 'MIT', why: 'the emoji picker (emojiPicker, reactions); its data is served by the app' },
  layout: { web: { '@dagrejs/dagre': '^3.1.0' }, licence: 'MIT', why: 'laying out an org chart or a tree as boxes and lines (tree)' },
};

/** Which elements need which web engines (an element not listed needs none). */
const ELEMENT_ENGINES: Record<string, string[]> = {
  richText: ['tiptap'],
  codeEditor: ['codemirror'],
  pdfViewer: ['pdfjs'],
  qrCode: ['qr'],
  barcode: ['barcode'],
  labels: ['barcode', 'qr'],
  scanner: ['scan'],
  colorPicker: ['colour'],
  emojiPicker: ['emoji'],
  reactions: ['emoji'],
  tree: ['layout'],
};
/** Which field kinds' controls need which engines. */
const KIND_ENGINES: Record<string, string[]> = { richtext: ['tiptap'], source: ['codemirror'], color: ['colour'], pdf: ['pdfjs'] };

/** The engines an app's web needs: from its fields (a rich text field's control) and the elements its views use. */
export function webEngines(model: AppModel): string[] {
  const out = new Set<string>();
  for (const e of model.entities) for (const f of e.fields) for (const name of KIND_ENGINES[f.kind ?? ''] ?? []) out.add(name);
  const views = JSON.stringify(model.manifest.frontend ?? {});
  for (const [el, names] of Object.entries(ELEMENT_ENGINES)) if (new RegExp(`"el"\\s*:\\s*"${el}"`).test(views)) names.forEach((n) => out.add(n));
  // a fileInput that crops
  if (/"el"\s*:\s*"fileInput"[^}]*"crop"/.test(views)) out.add('crop');
  return [...out].sort();
}

/** The web packages those engines bring. */
export function webPackages(engines: string[]): Record<string, string> {
  const deps: Record<string, string> = {};
  for (const name of engines) Object.assign(deps, ENGINES[name]?.web ?? {});
  return deps;
}

/** The engines an app's spec needs on the API side. */
export function apiEngines(model: AppModel): string[] {
  const out = new Set<string>();
  for (const e of model.entities) {
    for (const f of e.fields) {
      if (f.kind === 'richtext' || f.kind === 'markdown') out.add('sanitize');
      if (f.kind === 'markdown') out.add('markdown');
    }
    if (e.import) out.add('sheets');
  }
  return [...out].sort();
}

/** The API packages (and their type packages) those engines bring. */
export function apiPackages(engines: string[]): { deps: Record<string, string>; devDeps: Record<string, string> } {
  const deps: Record<string, string> = {};
  const devDeps: Record<string, string> = {};
  for (const name of engines) {
    Object.assign(deps, ENGINES[name]?.api ?? {});
    Object.assign(devDeps, ENGINES[name]?.apiTypes ?? {});
  }
  return { deps, devDeps };
}
