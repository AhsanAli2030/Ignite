/**
 * The compiler, kept warm: a TypeScript LanguageService over one site (or over the kit, for pieces written in the
 * Plan), so a file's type errors come back in the same tool call that saved it, before it reaches the site. The first
 * check loads the types (a few seconds, so warm it in the background); after that a file takes a fraction of a second.
 *
 * `LiveTypes` runs in the caller's thread (the Plan's pieces, the librarian, a change). The Build's writers share one through
 * `LiveTypesClient`: the same service in a worker thread (live-types-worker.ts), so twelve writers' checks never hold the
 * process's other work; if the thread can't start or dies, the client checks in this thread instead.
 */
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import path from 'node:path';
import { KIT_DIR } from './common.ts';
import { log } from '../events.ts';

type TS = typeof import('typescript');
const ts = createRequire(path.join(KIT_DIR, 'package.json'))('typescript') as TS;

/** A type error of the whole site, as the final pass reads one (typecheck.ts `TscError`'s shape). */
export type LiveError = { file: string; line: number; message: string };

export class LiveTypes {
  private overlay = new Map<string, { text: string; version: number }>();
  private service: import('typescript').LanguageService;
  private roots: string[];
  private seq = 0;
  private options: import('typescript').CompilerOptions;

  constructor(private readonly root: string) {
    const parsed = this.parse();
    this.roots = parsed.roots;
    this.options = { ...parsed.options, noEmit: true, incremental: false, skipLibCheck: true };
    const host: import('typescript').LanguageServiceHost = {
      getCompilationSettings: () => this.options,
      getScriptFileNames: () => [...new Set([...this.roots, ...this.overlay.keys()])],
      getScriptVersion: (f) => {
        const o = this.overlay.get(f);
        if (o) return `o${o.version}`;
        if (f.includes('/node_modules/')) return '0';
        try { return String(statSync(f).mtimeMs); } catch { return 'x'; }
      },
      getScriptSnapshot: (f) => {
        const o = this.overlay.get(f);
        const text = o ? o.text : ts.sys.readFile(f);
        return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
      },
      getCurrentDirectory: () => root,
      getDefaultLibFileName: (o) => ts.getDefaultLibFilePath(o),
      fileExists: (f) => this.overlay.has(f) || ts.sys.fileExists(f),
      readFile: (f) => this.overlay.get(f)?.text ?? ts.sys.readFile(f),
      readDirectory: ts.sys.readDirectory,
      directoryExists: ts.sys.directoryExists,
      getDirectories: ts.sys.getDirectories,
      realpath: ts.sys.realpath,
    };
    this.service = ts.createLanguageService(host, ts.createDocumentRegistry());
  }

  /** The site's own files as its tsconfig names them now (pages are added while it is built), never Next's generated ones or a package's. */
  private parse() {
    const config = ts.readConfigFile(path.join(this.root, 'tsconfig.json'), ts.sys.readFile).config;
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, this.root);
    return { roots: parsed.fileNames.filter((f) => !f.includes('/.next/') && !f.includes('/node_modules/')), options: parsed.options };
  }

  /** Loads the program, so the first real check is quick. */
  warm() {
    try { this.service.getProgram(); } catch { /* the first check will say */ }
  }

  /**
   * The problems in one file with this text. The text stays visible to other checks (`forget` drops it), so a piece
   * can import another piece that is only in memory.
   */
  check(rel: string, code: string): string[] {
    const abs = path.join(this.root, rel);
    this.overlay.set(abs, { text: code, version: ++this.seq });
    const found = [...this.service.getSyntacticDiagnostics(abs), ...this.service.getSemanticDiagnostics(abs)];
    return found.slice(0, 12).map((d) => {
      const line = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
      return `${line ? `line ${line}: ` : ''}${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 400)}`;
    });
  }

  forget(rel: string) {
    this.overlay.delete(path.join(this.root, rel));
  }

  /**
   * Every type error of the site's own files as they are on disk now (the final pass's types gate: the warm service, seconds where a cold `tsc` takes
   * a minute). Its files are read again first: pages and sections added while the site was built are checked too.
   */
  checkAll(): LiveError[] {
    this.overlay.clear();
    this.roots = this.parse().roots;
    const out: LiveError[] = [];
    const program = this.service.getProgram();
    for (const f of this.roots) {
      const sf = program?.getSourceFile(f);
      for (const d of [...this.service.getSyntacticDiagnostics(f), ...this.service.getSemanticDiagnostics(f)]) {
        const line = sf && d.start !== undefined ? sf.getLineAndCharacterOfPosition(d.start).line + 1 : 0;
        out.push({ file: f, line, message: ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 400) });
      }
    }
    return out;
  }
}

/** A file's syntax errors, read in this thread in a few milliseconds (no program, no types): what a writer hears at once; its types come after. */
export function syntaxErrors(rel: string, code: string): string[] {
  const sf = ts.createSourceFile(rel, code, ts.ScriptTarget.Latest, false, /x$/.test(rel) ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = (sf as unknown as { parseDiagnostics?: import('typescript').Diagnostic[] }).parseDiagnostics ?? [];
  return found.slice(0, 8).map((d) => `${d.start !== undefined ? `line ${sf.getLineAndCharacterOfPosition(d.start).line + 1}: ` : ''}${ts.flattenDiagnosticMessageText(d.messageText, ' ').slice(0, 300)}`);
}

/** One of the Build's compilers: `LiveTypes` in a worker thread, answering in order; in this thread when the worker can't be had. */
class TypesThread {
  private worker: Worker | null = null;
  private local: LiveTypes | null = null;
  private seq = 0;
  private asked = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private ready: Promise<void>;

  constructor(private readonly root: string) {
    try {
      this.worker = new Worker(new URL('./live-types-worker.ts', import.meta.url).href);
      this.worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; error?: string; errors?: string[]; all?: LiveError[] }>) => {
        const a = this.asked.get(e.data.id);
        if (!a) return;
        this.asked.delete(e.data.id);
        if (e.data.ok) a.resolve(e.data); else a.reject(new Error(e.data.error ?? 'the type check failed'));
      };
      this.worker.onerror = (e) => this.fallBack(`the type checker's thread stopped: ${e.message}`);
      this.ready = this.ask({ op: 'init', root }).then(() => undefined, (e: Error) => this.fallBack(e.message));
    } catch (e) {
      this.ready = Promise.resolve(this.fallBack((e as Error).message));
    }
  }

  /** From now on in this thread: what was asked of the thread is asked again here. */
  private fallBack(why: string) {
    if (this.local) return;
    log(`types: checked in the build's own thread (${why})`);
    this.worker?.terminate();
    this.worker = null;
    this.local = new LiveTypes(this.root);
    for (const [id, a] of this.asked) { this.asked.delete(id); a.reject(new Error('again')); }
  }

  private ask(m: Record<string, unknown>): Promise<any> {
    if (!this.worker) return Promise.reject(new Error('again'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => { this.asked.set(id, { resolve, reject }); this.worker!.postMessage({ ...m, id }); });
  }

  warm() { void this.ready.then(() => (this.worker ? this.ask({ op: 'warm' }) : this.local?.warm())).catch(() => undefined); }

  /** The problems in one file with this text (the text is not kept: the file on disk is the next check's). */
  /** How many checks it has been asked for and not answered yet. */
  get load() { return this.asked.size; }

  async check(rel: string, code: string): Promise<string[]> {
    await this.ready;
    if (this.worker) {
      try { return (await this.ask({ op: 'check', rel, code })).errors as string[]; } catch (e) { if ((e as Error).message !== 'again') this.fallBack((e as Error).message); }
    }
    const errors = this.local!.check(rel, code);
    this.local!.forget(rel);
    return errors;
  }

  /** Every type error of the site as it is on disk now. */
  async checkAll(): Promise<LiveError[]> {
    await this.ready;
    if (this.worker) {
      try { return (await this.ask({ op: 'checkAll' })).all as LiveError[]; } catch (e) { if ((e as Error).message !== 'again') this.fallBack((e as Error).message); }
    }
    return this.local!.checkAll();
  }

  close() { this.worker?.terminate(); this.worker = null; }
}

/**
 * The Build's live compiler: a few `TypesThread`s over the same site, each check sent to the least busy (`STUDIO_TYPE_THREADS`, 2 by default). One thread
 * answered every writer in order, and with sixteen writers a section waited 5 to 19 s at Checking behind the others' checks (2026-12-04, 10 ahead of it),
 * so the page showed its sections late and together. Each thread holds the site's program (a few hundred MB).
 */
export class LiveTypesClient {
  private threads: TypesThread[];

  constructor(root: string, n = Math.max(1, Math.min(4, Number(process.env.STUDIO_TYPE_THREADS) || 2))) {
    this.threads = Array.from({ length: n }, () => new TypesThread(root));
  }

  warm() { for (const t of this.threads) t.warm(); }

  /** The problems in one file with this text, from the least busy thread; how long it took is logged when it waited (build.log). */
  async check(rel: string, code: string): Promise<string[]> {
    const t = this.threads.reduce((a, b) => (b.load < a.load ? b : a));
    const from = Date.now(), ahead = t.load;
    const errors = await t.check(rel, code);
    const ms = Date.now() - from;
    if (ms >= 1500 || ahead >= 3) log(`types: ${rel} checked in ${(ms / 1000).toFixed(1)} s, ${ahead} ahead of it (${this.threads.length} threads)`);
    return errors;
  }

  /** Every type error of the site as it is on disk now (one thread reads it all). */
  checkAll(): Promise<LiveError[]> { return this.threads.reduce((a, b) => (b.load < a.load ? b : a)).checkAll(); }

  close() { for (const t of this.threads) t.close(); }
}
