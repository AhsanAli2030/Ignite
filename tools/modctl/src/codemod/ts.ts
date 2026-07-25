/**
 * ts-morph helpers shared by the code appliers. Each applier opens the target
 * file in its own project (via `openFile`), mutates the AST, and saves — so
 * edits are syntactic and survive reformatting, unlike text/sed patches.
 */
import { Project, QuoteKind, IndentationText, SyntaxKind } from 'ts-morph';
import type { SourceFile, ArrayLiteralExpression } from 'ts-morph';

/** Open one file in its own project, matching its quote + indent style. */
export function openFile(path: string): { project: Project; sf: SourceFile } {
  const project = new Project({
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    manipulationSettings: { indentationText: IndentationText.TwoSpaces },
  });
  const sf = project.addSourceFileAtPath(path);
  // Match the file's dominant import-quote style so added imports don't churn it.
  const text = sf.getFullText();
  const single = (text.match(/from '/g) ?? []).length;
  const double = (text.match(/from "/g) ?? []).length;
  project.manipulationSettings.set({ quoteKind: double > single ? QuoteKind.Double : QuoteKind.Single });
  return { project, sf };
}

/** Idempotently ensure `import { name } from 'from'` is present. */
export function ensureImport(sf: SourceFile, spec: { name: string; from: string }): void {
  const decl = sf.getImportDeclaration((d) => d.getModuleSpecifierValue() === spec.from);
  if (decl) {
    if (!decl.getNamedImports().some((n) => n.getName() === spec.name)) decl.addNamedImport(spec.name);
    return;
  }
  sf.addImportDeclaration({ moduleSpecifier: spec.from, namedImports: [spec.name] });
}

/** Remove a named import; drop the whole declaration when it becomes empty. */
export function removeImport(sf: SourceFile, name: string, from: string): void {
  const decl = sf.getImportDeclaration((d) => d.getModuleSpecifierValue() === from);
  if (!decl) return;
  const named = decl.getNamedImports().find((n) => n.getName() === name);
  if (!named) return;
  const soleImport =
    decl.getNamedImports().length === 1 && !decl.getDefaultImport() && !decl.getNamespaceImport();
  if (!soleImport) {
    named.remove();
    return;
  }
  // Drop the whole declaration. ts-morph's `.remove()` over-eagerly swallows a
  // following blank line (drifting it to EOF); splice exactly `import …;\n` so
  // the gap between the import block and the rest of the file is preserved.
  const start = decl.getStart();
  let end = decl.getEnd();
  const text = sf.getFullText();
  if (text[end] === '\r') end += 1;
  if (text[end] === '\n') end += 1;
  sf.replaceText([start, end], '');
}

/** The array literal of a property in the `@Module({...})` decorator (e.g. `imports`). */
export function getModuleDecoratorArray(sf: SourceFile, prop: string): ArrayLiteralExpression {
  const cls = sf.getClasses().find((c) => c.getDecorator('Module'));
  const arg = cls?.getDecorator('Module')?.getArguments()[0]?.asKind(SyntaxKind.ObjectLiteralExpression);
  const assignment = arg?.getProperty(prop)?.asKind(SyntaxKind.PropertyAssignment);
  const arr = assignment?.getInitializer()?.asKind(SyntaxKind.ArrayLiteralExpression);
  if (!arr) throw new Error(`@Module ${prop}[] not found in ${sf.getFilePath()}`);
  return arr;
}

/** The array literal initializing an exported `const name = [...]`. */
export function getExportedArray(sf: SourceFile, name: string): ArrayLiteralExpression {
  const decl = sf.getVariableDeclaration(name);
  const arr = decl?.getInitializer()?.asKind(SyntaxKind.ArrayLiteralExpression);
  if (!arr) throw new Error(`exported array ${name} not found in ${sf.getFilePath()}`);
  return arr;
}
