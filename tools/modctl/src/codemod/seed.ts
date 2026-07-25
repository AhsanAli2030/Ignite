/**
 * seed pin: add / remove a `await seedX(prisma);` call at the end of `main()`
 * in `seed.ts` plus its import. Idempotent both ways (matched whitespace-insensitively).
 */
import { SyntaxKind } from 'ts-morph';
import type { SourceFile } from 'ts-morph';
import type { SeedPin } from '../types';
import { ensureImport, removeImport } from './ts';

const norm = (s: string): string => s.replace(/\s+/g, '');

export function applySeed(sf: SourceFile, pin: SeedPin): void {
  const main = sf.getFunction('main');
  if (!main) throw new Error(`main() not found in ${sf.getFilePath()}`);
  const body = main.getBody()?.asKind(SyntaxKind.Block);
  if (!body) throw new Error(`main() has no block body in ${sf.getFilePath()}`);
  if (body.getStatements().some((s) => norm(s.getText()) === norm(pin.call))) return;
  ensureImport(sf, { name: pin.name, from: pin.from });
  main.addStatements(pin.call);
}

export function revertSeed(sf: SourceFile, pin: SeedPin): void {
  const main = sf.getFunction('main');
  const body = main?.getBody()?.asKind(SyntaxKind.Block);
  const stmt = body?.getStatements().find((s) => norm(s.getText()) === norm(pin.call));
  if (stmt) stmt.remove();
  removeImport(sf, pin.name, pin.from);
}
