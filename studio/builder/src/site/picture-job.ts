/**
 * One photo prepared for depth in a process of its own (picture-source.ts `preparePictureFor`): the cut-out and depth models hold the process they run in
 * for minutes at a time, so in the Plan's own process every page planner beside them stopped (2026-12-02: one photo held the process 133 s at a stretch).
 *   bun picture-job.ts <input file> <dir> <width>  →  <dir>/picture.meta.json and <dir>/picture.sheet.png
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pictureSheet, preparePicture } from './picture-studio.ts';

const [input, dir, width] = process.argv.slice(2);
if (!input || !dir) { console.error('usage: bun picture-job.ts <input> <dir> [width]'); process.exit(2); }
const meta = await preparePicture(readFileSync(input), dir, { width: Number(width) || 2000 });
writeFileSync(path.join(dir, 'picture.sheet.png'), await pictureSheet(dir));
writeFileSync(path.join(dir, 'picture.meta.json'), JSON.stringify(meta));
process.exit(0);
