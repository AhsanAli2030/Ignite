/**
 * The compiler, kept warm: a TypeScript LanguageService over one site (or over the kit, for pieces written in the
 * Plan), so a file's type errors come back in the same tool call that saved it, before it reaches the site. The first
 * check loads the types (a few seconds, so warm it in the background); after that a file takes a fraction of a second.
 */
import { createRequire } from 'node:module';
import { statSync } from 'node:fs';
import path from 'node:path';
import { KIT_DIR } from './common.ts';

type TS = typeof import('typescript');
const ts = createRequire(path.join(KIT_DIR, 'package.json'))('typescript') as TS;

export class LiveTypes {
  private overlay = new Map<string, { text: string; version: number }>();
  private service: import('typescript').LanguageService;
  private roots: string[];
  private seq = 0;

  constructor(private readonly root: string) {
    const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile).config;
    const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
    this.roots = parsed.fileNames.filter((f) => !f.includes('/.next/') && !f.includes('/node_modules/'));
    const options = { ...parsed.options, noEmit: true, incremental: false, skipLibCheck: true };
    const host: import('typescript').LanguageServiceHost = {
      getCompilationSettings: () => options,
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
}
