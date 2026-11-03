/**
 * A screenshot of a running app's first page, through the system Chrome (playwright-core, no browser
 * download): the project's thumbnail, and the picture on the Build page once a build is ready.
 *
 *   bun studio/builder/src/snap.ts --url http://localhost:5110 --out studio-data/thumbs/x.png
 */
import { launch, newContext, shoot } from './shoot.ts';

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function one(url: string, out: string) {
  const b = await launch();
  try {
    await shoot(await newContext(b), url, out);
    console.log(JSON.stringify({ ok: true, out }));
  } finally {
    await b.close();
  }
}

const url = arg('url');
const out = arg('out');
if (url && out) await one(url, out);
else {
  console.error('usage: snap.ts --url <url> --out <file.png>');
  process.exit(2);
}
