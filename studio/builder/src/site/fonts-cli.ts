/**
 * Moves a website (or every website on this machine) to the fonts it serves itself (font-files.ts): its look's two fonts downloaded into Studio's store,
 * copied into `src/site/fonts/`, and `src/site/fonts.ts` written with `next/font/local`. A running preview picks the new file up on its own; the page no
 * longer asks Turbopack's Google-font loader for anything, so a stylesheet it cached from Google (the `/l/font?kit=…&…` addresses that broke a site with
 * "next/font/google queries have exactly one entry") is never read again.
 *
 *   bun studio/builder/src/site/fonts-cli.ts <slug> [<slug> …]
 *   bun studio/builder/src/site/fonts-cli.ts --all
 *
 * Run from the repo's root. A site whose fonts can't be downloaded keeps its file as it was.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { siteLookSchema } from 'studio-shared';
import { prepareFonts } from '../../../../tools/modctl/src/app/font-files.ts';
import { ROOT, siteDir, specDir, writeAtomic } from './common.ts';
import { fontsSource, siteFontDefs } from './generate.ts';

const args = process.argv.slice(2);
const slugs = args.includes('--all') ? readdirSync(path.join(ROOT, 'gen-sites')).filter((s) => existsSync(path.join(siteDir(s), 'src', 'site', 'fonts.ts'))) : args;
if (!slugs.length) { console.error('usage: fonts-cli.ts <slug> … | --all'); process.exit(2); }

let failed = 0;
for (const slug of slugs) {
  const file = path.join(siteDir(slug), 'src', 'site', 'fonts.ts');
  const lookFile = path.join(specDir(slug), 'look.json');
  if (!existsSync(file) || !existsSync(lookFile)) { console.log(`- ${slug}: no site or no look, left alone`); continue; }
  const look = siteLookSchema.safeParse(JSON.parse(readFileSync(lookFile, 'utf8')));
  if (!look.success) { console.log(`- ${slug}: its look doesn't read, left alone`); failed++; continue; }
  const f = siteFontDefs(look.data);
  await prepareFonts([f.h, f.b], (l) => console.log(`  ${l}`));
  const text = fontsSource(look.data, siteDir(slug));
  if (!text.includes('next/font/local')) { console.log(`✗ ${slug}: its fonts couldn't be downloaded, left on Google`); failed++; continue; }
  if (readFileSync(file, 'utf8') !== text) writeAtomic(file, text);
  console.log(`✓ ${slug}: ${f.h.google.replace(/_/g, ' ')} and ${f.b.google.replace(/_/g, ' ')}, served by the site itself`);
}
process.exit(failed ? 1 : 0);
