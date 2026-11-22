/**
 * Text lint for the UI kit: every word a person reads must come from the manifest's `text`
 * (through t()/tn()/tr(), with defaults in runtime/web/text-defaults.ts), not from a literal.
 *
 *   bun test/app/text-lint.ts            fail on any user-facing literal left in tools/modctl/runtime/web
 *   bun test/app/text-lint.ts --list     print every hit (inventory), exit 0
 *
 * Flags: JSX text with letters; text attributes (aria-*, placeholder, title, alt, label, description,
 * heading) holding literals;
 * literal arguments of toast.*() and confirm(); literals a JSX expression renders directly (also as
 * a ?: branch or the right side of ?? / ||). It also checks that every t()/tn()/tr() key exists in
 * TEXT_DEFAULTS and that every default is used. A deliberate literal is marked `text-lint-ignore` in
 * a comment on its line, the line above, or the doc comment of the function holding it (brand marks,
 * input masks, symbols).
 */
import { join } from 'node:path';
import { Node, Project, SyntaxKind } from 'ts-morph';
import { TEXT_DEFAULTS } from '../../runtime/web/text-defaults';

const WEB = join(import.meta.dir, '..', '..', 'runtime', 'web');
const LIST = process.argv.includes('--list');
const TEXT_ATTR = /^(aria-label|aria-description|aria-roledescription|aria-valuetext|aria-placeholder|placeholder|title|alt|label|description|heading|subheading|subtitle)$/;
const TOAST = /^(toast(\.(success|error|info|warning|message))?|window\.confirm|confirm)$/;

const project = new Project({ skipAddingFilesFromTsConfig: true, compilerOptions: { jsx: 1 } });
const files = project.addSourceFilesAtPaths([join(WEB, '*.ts'), join(WEB, '*.tsx'), join(WEB, 'engines', '**', '*.ts'), join(WEB, 'engines', '**', '*.tsx')]).filter((f) => !/^text(-defaults(-[a-z-]+)?)?\.ts$/.test(f.getBaseName()));

interface Hit {
  file: string;
  line: number;
  text: string;
}
const hits: Hit[] = [];
const used = new Set<string>();
const families = new Set<string>();
const unknown: Hit[] = [];

const ignored = (n: Node) => {
  const sf = n.getSourceFile();
  const lines = sf.getFullText().split('\n');
  const ln = n.getStartLineNumber();
  if ([lines[ln - 1], lines[ln - 2]].some((l) => l?.includes('text-lint-ignore'))) return true;
  const fn = n.getFirstAncestor((a) => Node.isFunctionDeclaration(a) || Node.isVariableStatement(a));
  return !!fn?.getLeadingCommentRanges().some((c) => c.getText().includes('text-lint-ignore'));
};
const hasWords = (s: string) => /[A-Za-z]{2,}/.test(s.replace(/&[a-z]+;/g, ''));
const hit = (n: Node, text: string) => {
  if (!ignored(n)) hits.push({ file: n.getSourceFile().getBaseName(), line: n.getStartLineNumber(), text: text.replace(/\s+/g, ' ').trim().slice(0, 90) });
};

/** The string literals an expression can evaluate to directly (through ?:, ??, ||, parentheses). */
function literalsOf(e: Node | undefined): Node[] {
  if (!e) return [];
  if (Node.isStringLiteral(e) || Node.isNoSubstitutionTemplateLiteral(e) || Node.isTemplateExpression(e)) return [e];
  if (Node.isParenthesizedExpression(e)) return literalsOf(e.getExpression());
  if (Node.isConditionalExpression(e)) return [...literalsOf(e.getWhenTrue()), ...literalsOf(e.getWhenFalse())];
  if (Node.isBinaryExpression(e) && ['??', '||'].includes(e.getOperatorToken().getText())) return literalsOf(e.getRight());
  if (Node.isJsxExpression(e)) return literalsOf(e.getExpression());
  return [];
}
/** The words a literal shows: a template's literal parts only (`· ${x}` shows none of its own). */
const textOf = (n: Node): string =>
  Node.isTemplateExpression(n)
    ? [n.getHead().getLiteralText(), ...n.getTemplateSpans().map((s) => s.getLiteral().getLiteralText())].join(' ')
    : ((n as any).getLiteralText?.() ?? n.getText());

for (const sf of files) {
  // a key built in a template anywhere (`account.event.${e.kind}`, then passed to t()) names its family
  for (const te of sf.getDescendantsOfKind(SyntaxKind.TemplateExpression)) {
    const head = te.getHead().getLiteralText();
    if (head.endsWith('.') && Object.keys(TEXT_DEFAULTS).some((k) => k.startsWith(head))) families.add(head);
  }
  sf.forEachDescendant((n) => {
    if (Node.isJsxText(n)) {
      const t = n.getText().trim();
      if (hasWords(t)) hit(n, t);
      return;
    }
    if (Node.isJsxAttribute(n)) {
      const name = n.getNameNode().getText();
      if (TEXT_ATTR.test(name)) for (const l of literalsOf(n.getInitializer())) if (hasWords(textOf(l))) hit(l, `${name}=${textOf(l)}`);
      return;
    }
    if (Node.isJsxExpression(n) && !Node.isJsxAttribute(n.getParent())) {
      // a <style> element's CSS is not text
      const el = n.getFirstAncestor((p) => Node.isJsxElement(p));
      if (el && Node.isJsxElement(el) && el.getOpeningElement().getTagNameNode().getText() === 'style') return;
      for (const l of literalsOf(n.getExpression())) if (hasWords(textOf(l))) hit(l, textOf(l));
      return;
    }
    if (Node.isCallExpression(n)) {
      const callee = n.getExpression().getText();
      if (TOAST.test(callee)) for (const l of literalsOf(n.getArguments()[0])) if (hasWords(textOf(l))) hit(l, `${callee}(${textOf(l)})`);
      if (/^(t|tn|tr)$/.test(callee)) {
        // a key composed from a family (`el.job.status.${run.status}`) uses every key of the family
        let arg = n.getArguments()[0];
        while (arg && Node.isAsExpression(arg)) arg = arg.getExpression();
        if (arg && Node.isTemplateExpression(arg)) {
          const head = arg.getHead().getLiteralText();
          if (head.endsWith('.')) families.add(head);
        }
        // the key may be chosen by ?: — every branch counts
        for (const k of literalsOf(n.getArguments()[0])) {
          if (!Node.isStringLiteral(k)) continue;
          used.add(k.getLiteralText());
          if (!(k.getLiteralText() in TEXT_DEFAULTS)) unknown.push({ file: sf.getBaseName(), line: n.getStartLineNumber(), text: k.getLiteralText() });
        }
      }
    }
  });
}

const unusedKeys = Object.keys(TEXT_DEFAULTS).filter((k) => !used.has(k) && ![...families].some((f) => k.startsWith(f)));

if (LIST) {
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.text}`);
  console.log(`\n${hits.length} literal(s)`);
  process.exit(0);
}
let failed = false;
for (const h of hits) console.log(`  ✗ ${h.file}:${h.line}  "${h.text}" — use t() with a key in text-defaults.ts`);
for (const u of unknown) console.log(`  ✗ ${u.file}:${u.line}  unknown text key "${u.text}"`);
for (const k of unusedKeys) console.log(`  ✗ text-defaults.ts: "${k}" is never used by the kit`);
failed = hits.length > 0 || unknown.length > 0 || unusedKeys.length > 0;
console.log(`\n${failed ? '✗' : '✓'} text lint: ${hits.length} literal(s), ${unknown.length} unknown key(s), ${unusedKeys.length} unused key(s); ${Object.keys(TEXT_DEFAULTS).length} keys`);
process.exit(failed ? 1 : 0);
