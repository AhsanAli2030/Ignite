/**
 * The font keys the generator accepts for design.typography (tools/modctl/src/app/fonts.ts, FONTS),
 * read live so the Interviewer and the Builder never propose a font the compiler rejects.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export function supportedFonts(root: string): string[] {
  const file = path.join(root, 'tools', 'modctl', 'src', 'app', 'fonts.ts');
  if (!existsSync(file)) return [];
  const src = readFileSync(file, 'utf8');
  const start = src.indexOf('export const FONTS');
  const body = start === -1 ? src : src.slice(start);
  return [...body.matchAll(/^ {2}'?([a-z][a-z0-9-]*)'?: \{/gm)].map((m) => m[1]);
}
