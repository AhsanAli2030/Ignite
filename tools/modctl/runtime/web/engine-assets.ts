/**
 * Files an engine loads at run time (the emoji picker's data, the barcode reader's WebAssembly), served by the app
 * itself from its own packages: a generated app never reaches out to a CDN. Only these files, read from where the
 * package is installed; anything else is a 404.
 *
 *   GET /engine-assets/emojibase-data/<locale>/data.json | messages.json
 *   GET /engine-assets/zxing-wasm/zxing_reader.wasm
 */
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const req = createRequire(join(process.cwd(), 'package.json'));

function packageDir(name: string, from?: string): string | null {
  try {
    return dirname((from ? createRequire(from) : req).resolve(`${name}/package.json`));
  } catch {
    return null;
  }
}

export async function engineAssetResponse(path: string[]): Promise<Response> {
  const [pkg, ...rest] = path;
  const nope = new Response('Not found', { status: 404 });
  let file: string | null = null;
  let type = 'application/json';
  if (pkg === 'emojibase-data' && rest.length === 2 && /^[a-z]{2}(-[a-z]{2,4})?$/.test(rest[0]) && /^(data|messages)\.json$/.test(rest[1])) {
    const dir = packageDir('emojibase-data');
    if (dir) file = join(dir, rest[0], rest[1]);
  } else if (pkg === 'zxing-wasm' && rest.length === 1 && /^zxing_(reader|full)\.wasm$/.test(rest[0])) {
    // zxing-wasm comes with barcode-detector: found from there
    const bd = packageDir('barcode-detector');
    const dir = packageDir('zxing-wasm', bd ? join(bd, 'package.json') : undefined) ?? packageDir('zxing-wasm');
    if (dir) file = join(dir, 'dist', rest[0].includes('reader') ? 'reader' : 'full', rest[0]);
    type = 'application/wasm';
  }
  if (!file) return nope;
  try {
    const body = await readFile(file);
    return new Response(new Uint8Array(body), { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' } });
  } catch {
    return nope;
  }
}
