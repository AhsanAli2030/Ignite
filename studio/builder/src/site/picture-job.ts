/**
 * Photos prepared for depth in a process of its own (picture-source.ts `preparePictureFor`): the cut-out and depth models hold the process they run in
 * for many seconds at a time, so in the Plan's own process every page planner beside them stopped (2026-12-02: one photo held it 133 s at a stretch).
 * One process serves the whole Plan: its models load once (14 s of a photo's 23 s), started as a depth site's Plan begins (`warmPictures`).
 * Lines in on stdin, `{ id, input, dir, width }` (or `{ id, warm: true }`); lines out, `{ id, ok, error? }`; it writes `<dir>/picture.meta.json` and
 * `<dir>/picture.sheet.png`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { pictureSheet, preparePicture, warmModels } from './picture-studio.ts';

type Ask = { id: number; warm?: boolean; input?: string; dir?: string; width?: number };
const say = (x: unknown) => process.stdout.write(`${JSON.stringify(x)}\n`);
let chain = Promise.resolve();
createInterface({ input: process.stdin }).on('line', (line) => {
  let ask: Ask;
  try { ask = JSON.parse(line) as Ask; } catch { return; }
  // one at a time: the models are one process's, and two at once only share its cores
  chain = chain.then(async () => {
    try {
      if (ask.warm) await warmModels();
      else {
        const meta = await preparePicture(readFileSync(ask.input!), ask.dir!, { width: ask.width || 2000 });
        writeFileSync(path.join(ask.dir!, 'picture.sheet.png'), await pictureSheet(ask.dir!));
        writeFileSync(path.join(ask.dir!, 'picture.meta.json'), JSON.stringify(meta));
      }
      say({ id: ask.id, ok: true });
    } catch (e) {
      say({ id: ask.id, ok: false, error: (e as Error).message.slice(0, 300) });
    }
  });
}).on('close', () => process.exit(0));
